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
  assert.deepEqual([all[0].email, all[0].launch, all[0].tester, all[0].source, all[0].consent], ['someone@example.com', 0, 1, 'linkedin', 'v1']);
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
  assert.equal(lines[0], 'email,launch,tester,source,created_at,updated_at,consent');
  assert.equal(lines.length, 3);
  assert.ok(lines.some((l) => l.startsWith(`"'=cmd@example.com","yes","yes","direct"`)));  // formula guard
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
