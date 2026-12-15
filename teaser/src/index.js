// playgutfeel.com: the pre-launch teaser. A Cloudflare Worker with static assets (public/) and its own
// D1 database (gutfeel-signups, EU jurisdiction), kept apart from the game and its results service.
//
// POST /api/signup                 { email, launch, tester, src?, ref?, website?, t? }  (JSON or a plain form post)
// GET  /admin                      the admin hub: sign-ups, results, puzzles, questions
//                                  (Cloudflare Access, then this worker checks the Access token)
// GET  /admin/api/signups          ?launch=1|0&tester=1|0   -> { signups: [...] }
// GET  /admin/api/signups.csv      same filters, as a CSV download
// DELETE /admin/api/signups?email= removes one person (unsubscribes and deletion requests)
// GET  /admin/api/results          a summary of the game's results (D1 gutfeel, binding GAME, read only; Easy left out)
// GET  /admin/api/questions        the question bank on GitHub (main): upcoming days, days left, the checker's report
// GET  /play/...                  the game itself (the repo's root files, copied in by scripts/assemble_site.mjs
//                                  before a deploy), with its own content rules: it may talk to the results service
// GET  /unsubscribe?t=CODE         asks "Unsubscribe a•••@example.com?" with one button
// POST /unsubscribe?t=CODE         removes them (the button, or a mail app's one-click List-Unsubscribe-Post)
//
// Each person's code is random (not made from their email), so a link names nobody and can't be guessed.
// A plain visit never unsubscribes: mail scanners open links to check them, and would unsubscribe people.

import { checkBank, parseCsv } from '../../scripts/check_questions.mjs';

const CONSENT = 'v2';  // the wording on the page when they signed up; bump it if the wording changes
// v1 (11 Dec 2026): "Tell me when Gutfeel launches" / "I'd like to test puzzles before launch"
// v2 (11 Dec 2026): "Tell me when Gutfeel launches" / "I'd like to be a user tester"
const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});

// Where a sign-up came from: ?src= / ?utm_source= on the page, else the in-app browser, else the referring site.
function sourceOf(given, ref, ua) {
  const clean = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40);
  if (clean(given)) return clean(given);
  if (/LinkedInApp/i.test(ua)) return 'linkedin-app';
  if (/Instagram/i.test(ua)) return 'instagram-app';
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'facebook-app';
  try { const h = new URL(ref).hostname.replace(/^www\./, ''); if (h && h !== 'playgutfeel.com') return clean(h); } catch { /* no referrer */ }
  return 'direct';
}

async function signup(req, env) {
  const form = !(req.headers.get('content-type') || '').includes('application/json');
  let b;
  try {
    b = form ? Object.fromEntries(await req.formData()) : await req.json();
  } catch { return json({ error: 'bad request' }, 400); }
  // a plain form post (no JavaScript) goes back to the page, which shows the thanks or the problem
  const done = (ok, error) => form
    ? Response.redirect(new URL(ok ? '/?thanks=1' : `/?error=${error}`, req.url).toString(), 303)
    : json(ok ? { ok: true } : { error }, ok ? 200 : 400);

  // Spam guard 1: the honeypot field people never see, and a form sent too fast to have been typed.
  // Bots get the same thanks as people, and nothing is stored.
  if (b.website || (b.t !== undefined && Number(b.t) < 1500)) return done(true);

  // Spam guard 2: a few sign-ups a minute from one address at most (Workers rate limiting; the address is not kept).
  const ip = req.headers.get('cf-connecting-ip') || 'unknown';
  if (env.SIGNUP_LIMIT) {
    const { success } = await env.SIGNUP_LIMIT.limit({ key: ip });
    if (!success) return form ? done(false, 'busy') : json({ error: 'busy' }, 429);
  }

  const email = String(b.email || '').trim().toLowerCase();
  const yes = (v) => v === true || v === 'on' || v === '1' || v === 1 || v === 'yes';
  const launch = yes(b.launch) ? 1 : 0, tester = yes(b.tester) ? 1 : 0;
  if (email.length > 254 || !EMAIL.test(email)) return done(false, 'email');
  if (!launch && !tester) return done(false, 'choice');

  const now = new Date().toISOString();
  const source = sourceOf(b.src, b.ref || req.headers.get('referer'), req.headers.get('user-agent') || '');
  // One row per email: signing up again keeps the first date and source and updates the choices.
  // The answer is the same whether or not the email was already on the list.
  await env.DB.prepare(
    `INSERT INTO signups (email, launch, tester, source, created_at, updated_at, consent, token)
     VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6, ?7)
     ON CONFLICT(email) DO UPDATE SET launch = excluded.launch, tester = excluded.tester,
       updated_at = excluded.updated_at, consent = excluded.consent, token = COALESCE(signups.token, excluded.token)`
  ).bind(email, launch, tester, source, now, CONSENT, newToken()).run();
  return done(true);
}

// ----- unsubscribe -----

// 16 random bytes as 32 hex characters, the same shape the migration gives older rows
const newToken = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
const validToken = (t) => /^[0-9a-f]{32}$/.test(t || '');
// a•••@example.com: enough for people to know it's them, without spelling out the address
const masked = (e) => { const [u, d] = e.split('@'); return `${u.slice(0, 1)}•••@${d}`; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function page(title, body, status = 200) {
  const html = `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>${esc(title)} · Gutfeel</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/style.css">
</head>
<body>
<img class="bg" src="/bg.svg" alt="">
<div class="wash"></div>
<main class="page">
  <header class="head"><a class="logo logolink" href="/">gutfeel</a></header>
  <section class="card unsub">${body}</section>
</main>
</body>
</html>`;
  return new Response(html, { status, headers: {
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex',
    'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'none'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  } });
}

const CONTACT = '<a href="mailto:andy@howtospeakdata.com">andy@howtospeakdata.com</a>';
const notFound = () => page('Unsubscribe', `<h1>This link isn't working</h1>
  <p>You may already be off the list, or the link may be incomplete. To be sure, email ${CONTACT} and we'll take you off.</p>`, 404);

async function unsubscribe(req, env, url) {
  const t = url.searchParams.get('t') || '';
  if (req.method === 'GET') {
    if (!validToken(t)) return notFound();
    const row = await env.DB.prepare('SELECT email FROM signups WHERE token = ?1').bind(t).first();
    if (!row) return notFound();
    return page('Unsubscribe', `<h1>Unsubscribe from Gutfeel emails?</h1>
  <p>This takes <strong>${esc(masked(row.email))}</strong> off the list: no launch news and no tester invitations.</p>
  <form method="post" action="/unsubscribe?t=${t}"><button class="btn" type="submit">Unsubscribe</button></form>
  <p class="small">Changed your mind? Just close this page.</p>`);
  }
  if (req.method === 'POST') {
    // the button, or a mail app's one-click unsubscribe (RFC 8058): either way the row goes, and the answer is
    // the same whether or not the code was on the list
    if (validToken(t)) await env.DB.prepare('DELETE FROM signups WHERE token = ?1').bind(t).run();
    return page('Unsubscribed', `<h1>You're off the list</h1>
  <p>We've deleted your email address, so we won't email you about Gutfeel again.</p>
  <p class="small">Unsubscribed by mistake? <a href="/">Sign up again</a>.</p>`);
  }
  return new Response('Use GET or POST.', { status: 405 });
}

// ----- admin -----

const b64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const text = (s) => new TextDecoder().decode(b64url(s));

// Cloudflare Access sits in front of /admin. This checks its signed token as well, so the list stays
// locked to ADMIN_EMAIL even if the Access policy were ever loosened or removed.
async function adminEmail(req, env) {
  // wrangler dev only: DEV_ADMIN lives in .dev.vars, which is never deployed. Never set it on the live worker.
  if (env.DEV_ADMIN === '1') return 'dev@localhost';
  const token = req.headers.get('cf-access-jwt-assertion');
  if (!token || !env.ACCESS_TEAM || !env.ACCESS_AUD || !env.ADMIN_EMAIL) return null;
  try {
    const [h, p, s] = token.split('.');
    const header = JSON.parse(text(h)), payload = JSON.parse(text(p));
    const issuer = `https://${env.ACCESS_TEAM}.cloudflareaccess.com`;
    const certs = await fetch(`${issuer}/cdn-cgi/access/certs`, { cf: { cacheTtl: 3600 } }).then((r) => r.json());
    const jwk = certs.keys.find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(s), new TextEncoder().encode(`${h}.${p}`));
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!ok || payload.iss !== issuer || !aud.includes(env.ACCESS_AUD) || payload.exp * 1000 < Date.now()) return null;
    const email = String(payload.email || '').toLowerCase();
    return email === env.ADMIN_EMAIL.toLowerCase() ? email : null;
  } catch { return null; }
}

async function list(env, url) {
  const where = [], args = [];
  for (const k of ['launch', 'tester']) {
    const v = url.searchParams.get(k);
    if (v === '1' || v === '0') { args.push(Number(v)); where.push(`${k} = ?${args.length}`); }
  }
  const sql = `SELECT email, launch, tester, source, created_at, updated_at, consent, token FROM signups
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC`;
  return (await env.DB.prepare(sql).bind(...args).all()).results;
}

// CSV cells: quoted, and a leading = + - @ made harmless so a spreadsheet never runs one as a formula
const cell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

// ----- admin: the game's results (read only) -----

// GAME is the game's own D1 database (gutfeel). The admin only ever reads it: every query goes through here.
const readGame = (env, sql) => {
  if (!/^\s*SELECT\b/i.test(sql) || /;\s*\S/.test(sql)) throw new Error('read only');
  return env.GAME.prepare(sql);
};
const NORMAL = 'easy IS NOT 1';  // Easy plays (numbers shown) are left out, as they are from percentiles
const POS = [1, 2, 3, 4, 5];
// over / under: a guess above or below the true value; ratio: guess / true. Only rows from v0.32 have g and t.
const sumOf = (cond) => POS.map((i) => `COALESCE(${cond(i)}, 0)`).join(' + ');
const has = (i) => `g${i} IS NOT NULL AND t${i} > 0`;

async function results(env) {
  if (!env.GAME) return json({ error: 'The GAME database binding is missing from wrangler.toml.' }, 503);
  const days = (await readGame(env, `SELECT date, COUNT(*) AS plays, AVG(score) AS score,
      ${POS.map((i) => `AVG(s${i}) AS s${i}`).join(', ')},
      AVG(seconds) AS seconds,
      SUM(${sumOf((i) => `(${has(i)} AND g${i} > t${i})`)}) AS over,
      SUM(${sumOf((i) => `(${has(i)} AND g${i} < t${i})`)}) AS under,
      SUM(${sumOf((i) => `CASE WHEN ${has(i)} THEN g${i} / t${i} END`)}) AS ratio_sum,
      SUM(${sumOf((i) => `(${has(i)})`)}) AS guesses
    FROM results WHERE ${NORMAL} GROUP BY date ORDER BY date`).all()).results;
  const easy = (await readGame(env, 'SELECT date, COUNT(*) AS plays FROM results WHERE easy = 1 GROUP BY date').all()).results;
  const players = await readGame(env, `SELECT COUNT(DISTINCT player_id) AS players, COUNT(*) AS plays FROM results WHERE ${NORMAL}`).first();
  const names = (await readGame(env, 'SELECT name, COUNT(*) AS votes FROM feedback WHERE name IS NOT NULL GROUP BY name ORDER BY votes DESC').all()).results;
  const ratings = (await readGame(env, 'SELECT rating, COUNT(*) AS n FROM feedback GROUP BY rating ORDER BY n DESC').all()).results;
  // the feedback itself, without the player id
  const feedback = (await readGame(env, `SELECT rating, comment, name, days, version, created_at FROM feedback
    ORDER BY created_at DESC LIMIT 500`).all()).results;
  const easyBy = Object.fromEntries(easy.map((e) => [e.date, e.plays]));
  return json({ days: days.map((d) => ({ ...d, easy: easyBy[d.date] || 0 })), players: players?.players || 0,
    plays: players?.plays || 0, names, ratings, feedback });
}

// ----- admin: the question bank, read from GitHub (editing stays on GitHub, where the checks run) -----

const REPO = 'acotgreave/gutfeel';
const CSV_URL = `https://raw.githubusercontent.com/${REPO}/main/data/questions.csv`;
const RUNS_URL = `https://api.github.com/repos/${REPO}/actions/workflows/rebuild-puzzles.yml/runs?per_page=1&branch=main`;
const londonToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

async function questions(env, url) {
  const today = /^\d{4}-\d\d-\d\d$/.test(url.searchParams.get('today') || '') ? url.searchParams.get('today') : londonToday();
  const res = await fetch(CSV_URL, { cf: { cacheTtl: 60 } });
  if (!res.ok) return json({ error: `GitHub answered ${res.status} for questions.csv` }, 502);
  const csv = await res.text();
  const { errors, warnings, days } = checkBank(csv, { today });
  // the rows of each day from today on, for reading through
  const { rows } = parseCsv(csv);
  const ahead = days.filter((d) => d.date >= today).map((d) => ({
    ...d,
    rows: rows.filter((r) => r.date === d.date).map((r) => ({ item: r.item, role: r.role, answer: r.answer, unit: r.unit,
      then: r.then, subtitle: r.subtitle, source: r.source, notes: r.notes, footnote: r.footnote || '', about: r.about || '' })),
  }));
  const last = days.at(-1)?.date || null;
  const daysLeft = last ? Math.round((Date.parse(last) - Date.parse(today)) / 864e5) : 0;
  let run = null;
  try {
    const r = await fetch(RUNS_URL, { headers: { 'user-agent': 'gutfeel-admin', accept: 'application/vnd.github+json' }, cf: { cacheTtl: 60 } });
    const w = r.ok ? (await r.json()).workflow_runs?.[0] : null;
    if (w) run = { status: w.status, conclusion: w.conclusion, url: w.html_url, created_at: w.created_at, title: w.display_title };
  } catch { /* the run is a nice-to-have */ }
  return json({ today, last, daysLeft, total: days.length, errors, warnings, days: ahead, run,
    editUrl: `https://github.com/${REPO}/edit/main/data/questions.csv`,
    runsUrl: `https://github.com/${REPO}/actions/workflows/rebuild-puzzles.yml` });
}

// The hub page reads the live game's puzzle files from /play on this site; nothing from outside is allowed in.
const ADMIN_CSP = `default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`;

// The game lives under /play. It talks to the results service, and sets a few styles from its scripts.
// The scoring explorer is one self-contained page, so its own script and styles are allowed there only.
const RESULTS_API = 'https://gutfeel-api.howtospeakdata.workers.dev';   // keep in step with apiBase in js/config.js
const gameCsp = (inlineScript) => `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'${inlineScript ? " 'unsafe-inline'" : ''}; font-src 'self'; connect-src 'self' ${RESULTS_API}; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`;
const isGame = (path) => path === '/play' || path.startsWith('/play/');

async function game(req, env, url) {
  const res = await env.ASSETS.fetch(req);
  const out = new Response(res.body, res);
  out.headers.set('content-security-policy', gameCsp(url.pathname.startsWith('/play/scoringexplored')));
  // puzzles and scripts change with every release: always check for a newer copy, as the game expects
  if (!/\.(woff2|svg|jpg|png)$/.test(url.pathname)) out.headers.set('cache-control', 'no-cache');
  return out;
}

async function admin(req, env, url) {
  if (!(await adminEmail(req, env))) return new Response('Not allowed.', { status: 403, headers: { 'cache-control': 'no-store' } });
  const path = url.pathname;
  if (path === '/admin/api/signups' && req.method === 'GET') {
    return json({ signups: (await list(env, url)).map(({ token, ...s }) => s) });
  }
  if (path === '/admin/api/signups.csv' && req.method === 'GET') {
    const rows = await list(env, url);
    // unsubscribe_url: put it in every email (as the link, and as List-Unsubscribe if the mail tool allows)
    const cols = ['email', 'launch', 'tester', 'source', 'created_at', 'updated_at', 'consent', 'unsubscribe_url'];
    const yn = (r, c) => (c === 'launch' || c === 'tester' ? (r[c] ? 'yes' : 'no')
      : c === 'unsubscribe_url' ? (r.token ? `${url.origin}/unsubscribe?t=${r.token}` : '') : r[c]);
    const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => cell(yn(r, c))).join(','))].join('\r\n') + '\r\n';
    return new Response(csv, { headers: {
      'content-type': 'text/csv; charset=utf-8', 'cache-control': 'no-store',
      'content-disposition': `attachment; filename="gutfeel-signups-${new Date().toISOString().slice(0, 10)}.csv"`,
    } });
  }
  if (path === '/admin/api/results' && req.method === 'GET') return results(env);
  if (path === '/admin/api/questions' && req.method === 'GET') return questions(env, url);
  if (path === '/admin/api/signups' && req.method === 'DELETE') {
    // the page adds this header; another site can't send it without a CORS preflight this worker never allows
    if (req.headers.get('x-gutfeel-admin') !== '1') return json({ error: 'bad request' }, 400);
    const email = String(url.searchParams.get('email') || '').trim().toLowerCase();
    const r = await env.DB.prepare('DELETE FROM signups WHERE email = ?1').bind(email).run();
    return json({ deleted: r.meta.changes || 0 });
  }
  if (!path.startsWith('/admin/api/')) {  // the page and its script and styles
    const res = await env.ASSETS.fetch(req);
    const out = new Response(res.body, res);
    out.headers.set('cache-control', 'no-store');
    out.headers.set('content-security-policy', ADMIN_CSP);
    return out;
  }
  return new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.hostname.startsWith('www.')) { url.hostname = url.hostname.slice(4); return Response.redirect(url.toString(), 301); }
    if (url.pathname === '/api/signup') {
      if (req.method !== 'POST') return json({ error: 'use POST' }, 405);
      return signup(req, env);
    }
    if (url.pathname === '/unsubscribe') return unsubscribe(req, env, url);
    if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) return admin(req, env, url);
    if (isGame(url.pathname)) return game(req, env, url);
    return env.ASSETS.fetch(req);
  },
};
