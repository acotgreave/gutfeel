// The playgutfeel.com teaser worker, against an in-memory SQLite copy of its database (never the live one).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../teaser/src/index.js';

const SCHEMA = readFileSync(new URL('../teaser/schema.sql', import.meta.url), 'utf8');
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  return {
    raw: db,
    prepare: (sql) => ({
      bind: (...a) => ({
        run: async () => ({ meta: { changes: db.prepare(sql).run(...a).changes } }),
        all: async () => ({ results: db.prepare(sql).all(...a) }),
        first: async () => db.prepare(sql).get(...a),
      }),
    }),
  };
}
const ASSETS = { fetch: async (req) => new Response(`asset ${new URL(req.url).pathname}`) };
const fresh = (extra = {}) => ({ DB: d1(), ASSETS, ...extra });
const signup = (env, body, headers = {}) => worker.fetch(new Request('https://playgutfeel.com/api/signup', {
  method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }), env);
const rows = (env) => env.DB.raw.prepare('SELECT * FROM signups').all();
const ok = { t: 5000 };

test('a sign-up is stored, and signing up again keeps one row with the new choices', async () => {
  const env = fresh();
  let r = await signup(env, { email: ' Someone@Example.com ', launch: true, tester: false, src: 'LinkedIn', ...ok });
  assert.deepEqual(await r.json(), { ok: true });
  r = await signup(env, { email: 'someone@example.com', launch: false, tester: true, src: 'instagram', ...ok });
  assert.equal(r.status, 200);
  const all = rows(env);
  assert.equal(all.length, 1);
  assert.deepEqual([all[0].email, all[0].launch, all[0].tester, all[0].source, all[0].consent], ['someone@example.com', 0, 1, 'linkedin', 'v2']);
  assert.ok(all[0].updated_at >= all[0].created_at);
});

test('at least one box, and a real-looking email', async () => {
  const env = fresh();
  assert.deepEqual(await (await signup(env, { email: 'a@b.com', launch: false, tester: false, ...ok })).json(), { error: 'choice' });
  assert.deepEqual(await (await signup(env, { email: 'not an email', launch: true, ...ok })).json(), { error: 'email' });
  assert.equal(rows(env).length, 0);
});

test('the honeypot and a too-fast form are thanked but not stored', async () => {
  const env = fresh();
  assert.deepEqual(await (await signup(env, { email: 'bot@spam.com', launch: true, website: 'http://spam', ...ok })).json(), { ok: true });
  assert.deepEqual(await (await signup(env, { email: 'bot@spam.com', launch: true, t: 200 })).json(), { ok: true });
  assert.equal(rows(env).length, 0);
});

test('the rate limit turns people away with "busy"', async () => {
  const env = fresh({ SIGNUP_LIMIT: { limit: async () => ({ success: false }) } });
  const r = await signup(env, { email: 'a@b.com', launch: true, ...ok });
  assert.equal(r.status, 429);
  assert.equal(rows(env).length, 0);
});

test('a plain form post (no JavaScript) works and redirects back', async () => {
  const env = fresh();
  const body = new URLSearchParams({ email: 'form@example.com', tester: '1' });
  const r = await worker.fetch(new Request('https://playgutfeel.com/api/signup', { method: 'POST', body }), env);
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), 'https://playgutfeel.com/?thanks=1');
  assert.equal(rows(env)[0].tester, 1);
});

test('source falls back to the in-app browser', async () => {
  const env = fresh();
  await signup(env, { email: 'li@example.com', launch: true, ...ok }, { 'user-agent': 'Mozilla/5.0 (iPhone) [LinkedInApp]' });
  assert.equal(rows(env)[0].source, 'linkedin-app');
});

// ----- admin: a real RSA-signed Access token, with the certs endpoint faked -----
const TEAM = 'gutfeel', AUD = 'aud123', ADMIN = 'andy@example.com';
const keys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'k1' };
const b64 = (buf) => Buffer.from(buf).toString('base64url');
async function token(claims) {
  const h = b64(JSON.stringify({ alg: 'RS256', kid: 'k1' }));
  const p = b64(JSON.stringify({ iss: `https://${TEAM}.cloudflareaccess.com`, aud: [AUD], exp: Date.now() / 1000 + 600, ...claims }));
  const s = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${b64(s)}`;
}
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, ...rest) => (String(url).endsWith('/cdn-cgi/access/certs') ? new Response(JSON.stringify({ keys: [jwk] })) : realFetch(url, ...rest));
const adminEnv = () => fresh({ ACCESS_TEAM: TEAM, ACCESS_AUD: AUD, ADMIN_EMAIL: ADMIN });
const admin = async (env, path, claims, init = {}) => worker.fetch(new Request(`https://playgutfeel.com${path}`,
  { ...init, headers: { ...(init.headers || {}), ...(claims ? { 'cf-access-jwt-assertion': await token(claims) } : {}) } }), env);

test('admin refuses no token, someone else, a wrong audience and a bad signature', async () => {
  const env = adminEnv();
  assert.equal((await admin(env, '/admin/', null)).status, 403);
  assert.equal((await admin(env, '/admin/api/signups', { email: 'someone@else.com' })).status, 403);
  assert.equal((await admin(env, '/admin/api/signups', { email: ADMIN, aud: ['other'] })).status, 403);
  const forged = (await token({ email: ADMIN })).slice(0, -6) + 'AAAAAA';
  const r = await worker.fetch(new Request('https://playgutfeel.com/admin/api/signups', { headers: { 'cf-access-jwt-assertion': forged } }), env);
  assert.equal(r.status, 403);
  assert.equal((await admin(fresh({ ACCESS_TEAM: TEAM, ACCESS_AUD: AUD }), '/admin/api/signups', { email: ADMIN })).status, 403);  // no ADMIN_EMAIL set
});

test('admin lists, filters, exports and deletes', async () => {
  const env = adminEnv();
  await signup(env, { email: 'launch@example.com', launch: true, ...ok });
  await signup(env, { email: '=cmd@example.com', launch: true, tester: true, ...ok });
  const me = { email: 'Andy@Example.com' };
  assert.equal(await (await admin(env, '/admin/', me)).text(), 'asset /admin/');
  assert.equal((await (await admin(env, '/admin/api/signups', me)).json()).signups.length, 2);
  const testers = (await (await admin(env, '/admin/api/signups?tester=1', me)).json()).signups;
  assert.deepEqual(testers.map((s) => s.email), ['=cmd@example.com']);
  const csv = await admin(env, '/admin/api/signups.csv?launch=1', me);
  assert.match(csv.headers.get('content-disposition'), /attachment; filename="gutfeel-signups-\d{4}-\d{2}-\d{2}\.csv"/);
  const lines = (await csv.text()).trim().split('\r\n');
  assert.equal(lines[0], 'email,launch,tester,source,created_at,updated_at,consent,unsubscribe_url');
  assert.equal(lines.length, 3);
  assert.ok(lines.some((l) => l.startsWith(`"'=cmd@example.com","yes","yes","direct"`)));  // formula guard
  assert.ok(lines.every((l, i) => i === 0 || /,"https:\/\/playgutfeel\.com\/unsubscribe\?t=[0-9a-f]{32}"$/.test(l)));
  assert.equal((await (await admin(env, '/admin/api/signups', me)).json()).signups[0].token, undefined);  // codes only in the export
  // delete needs the page's header
  assert.equal((await admin(env, '/admin/api/signups?email=launch@example.com', me, { method: 'DELETE' })).status, 400);
  const del = await admin(env, '/admin/api/signups?email=launch@example.com', me, { method: 'DELETE', headers: { 'x-gutfeel-admin': '1' } });
  assert.deepEqual(await del.json(), { deleted: 1 });
  assert.deepEqual(rows(env).map((r) => r.email), ['=cmd@example.com']);
});

test('www goes to the bare domain', async () => {
  const r = await worker.fetch(new Request('https://www.playgutfeel.com/privacy?x=1'), fresh());
  assert.equal(r.status, 301);
  assert.equal(r.headers.get('location'), 'https://playgutfeel.com/privacy?x=1');
});

// ----- unsubscribe links -----
const unsub = (env, t, init) => worker.fetch(new Request(`https://playgutfeel.com/unsubscribe${t === null ? '' : `?t=${t}`}`, init), env);

test('every sign-up gets its own code, kept when they sign up again', async () => {
  const env = fresh();
  await signup(env, { email: 'a@example.com', launch: true, ...ok });
  await signup(env, { email: 'b@example.com', launch: true, ...ok });
  const [a1, b] = rows(env).map((r) => r.token);
  assert.match(a1, /^[0-9a-f]{32}$/);
  assert.notEqual(a1, b);
  await signup(env, { email: 'a@example.com', tester: true, ...ok });
  assert.equal(rows(env).find((r) => r.email === 'a@example.com').token, a1);
});

test('the link asks first, shows only a masked address, and a visit alone removes nobody', async () => {
  const env = fresh();
  await signup(env, { email: 'someone@example.com', launch: true, ...ok });
  const t = rows(env)[0].token;
  const r = await unsub(env, t);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /s•••@example\.com/);
  assert.doesNotMatch(html, /someone@/);
  assert.match(html, new RegExp(`<form method="post" action="/unsubscribe\\?t=${t}">`));
  assert.equal(rows(env).length, 1);
});

test('the button removes them; a used, wrong or missing code says the link is not working', async () => {
  const env = fresh();
  await signup(env, { email: 'someone@example.com', launch: true, ...ok });
  await signup(env, { email: 'other@example.com', launch: true, ...ok });
  const t = rows(env).find((r) => r.email === 'someone@example.com').token;
  const r = await unsub(env, t, { method: 'POST' });
  assert.equal(r.status, 200);
  assert.match(await r.text(), /You're off the list/);
  assert.deepEqual(rows(env).map((x) => x.email), ['other@example.com']);
  assert.equal((await unsub(env, t)).status, 404);
  assert.equal((await unsub(env, 'f'.repeat(32))).status, 404);
  assert.equal((await unsub(env, '<script>')).status, 404);
  assert.equal((await unsub(env, null)).status, 404);
  // posting a code that isn't there changes nothing and gives the same answer
  assert.equal((await unsub(env, 'a'.repeat(32), { method: 'POST' })).status, 200);
  assert.equal(rows(env).length, 1);
});

test("a mail app's one-click unsubscribe (List-Unsubscribe-Post) works", async () => {
  const env = fresh();
  await signup(env, { email: 'someone@example.com', launch: true, ...ok });
  const t = rows(env)[0].token;
  const r = await unsub(env, t, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' });
  assert.equal(r.status, 200);
  assert.equal(rows(env).length, 0);
});

test('the migration gives older rows a code', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE signups (email TEXT PRIMARY KEY, launch INTEGER NOT NULL, tester INTEGER NOT NULL, source TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, consent TEXT)`);
  db.exec("INSERT INTO signups VALUES ('old@example.com', 1, 0, 'direct', 'x', 'x', 'v1'), ('old2@example.com', 0, 1, 'direct', 'x', 'x', 'v2')");
  db.exec(readFileSync(new URL('../teaser/migrations-2026-12-11.sql', import.meta.url), 'utf8'));
  const tokens = db.prepare('SELECT token FROM signups').all().map((r) => r.token);
  assert.ok(tokens.every((t) => /^[0-9a-f]{32}$/.test(t)));
  assert.notEqual(tokens[0], tokens[1]);
});
