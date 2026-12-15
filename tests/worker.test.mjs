// The results service, run against an in-memory SQLite copy of the database (never the live one).
// The database starts as it was before December 2026, then gets the migrations, as the live one does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/src/index.js';

const OLD_SCHEMA = `
CREATE TABLE results (
  date TEXT NOT NULL, player_id TEXT NOT NULL, score INTEGER NOT NULL,
  s1 INTEGER, s2 INTEGER, s3 INTEGER, s4 INTEGER, created_at INTEGER NOT NULL, arm TEXT,
  PRIMARY KEY (date, player_id));`;
const MIGRATIONS = ['migrations-2026-12-10.sql', 'migrations-2026-12-10b.sql', 'migrations-2026-12-15.sql']
  .map((f) => readFileSync(new URL(`../worker/${f}`, import.meta.url), 'utf8'));

// just enough of Cloudflare D1's API for the worker
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(OLD_SCHEMA);
  db.prepare("INSERT INTO results (date, player_id, score, s1, s2, s3, s4, created_at, arm) VALUES ('2026-12-14', 'old', 50, 50, 50, 50, 50, 1, 'blue')").run();
  MIGRATIONS.forEach((m) => db.exec(m));
  return {
    raw: db,
    prepare: (sql) => ({
      bind: (...a) => ({
        run: async () => db.prepare(sql).run(...a),
        first: async () => db.prepare(sql).get(...a),
        all: async () => ({ results: db.prepare(sql).all(...a) }),
      }),
    }),
  };
}

const post = async (env, body) => {
  const r = await worker.fetch(new Request('https://x/api/result', { method: 'POST', body: JSON.stringify(body) }), env);
  return { status: r.status, body: await r.json() };
};
const pct = async (env, date, score) => (await worker.fetch(new Request(`https://x/api/percentile?date=${date}&score=${score}`), env)).json();
const row = (env, date, id) => env.DB.raw.prepare('SELECT * FROM results WHERE date = ? AND player_id = ?').get(date, id);
const extra = { easy: false, version: '0.32', seconds: 41 };

test('a four-answer play saves its guesses, true values, version and time', async () => {
  const env = { DB: d1() };
  const r = await post(env, { date: '2026-12-14', playerId: 'a', score: 70, scores: [60, 70, 80, 90], arm: 'orange',
    guesses: [12.345678, 30, 7, 1500], values: [10, 33, 8, 1723], ...extra });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { percentile: 100, players: 2 });   // better than the old row's 50
  const x = row(env, '2026-12-14', 'a');
  assert.deepEqual([x.s1, x.s2, x.s3, x.s4, x.s5], [60, 70, 80, 90, null]);
  assert.deepEqual([x.g1, x.g2, x.g3, x.g4, x.g5], [12.35, 30, 7, 1500, null]);
  assert.deepEqual([x.t1, x.t2, x.t3, x.t4, x.t5], [10, 33, 8, 1723, null]);
  assert.deepEqual([x.easy, x.version, x.seconds, x.arm], [0, '0.32', 41, 'orange']);
  // the old row is still there, with the new fields empty
  const o = row(env, '2026-12-14', 'old');
  assert.deepEqual([o.score, o.s5, o.g1, o.t1, o.easy, o.version, o.seconds], [50, null, null, null, null, null, null]);
});

test('a five-answer play saves all five and returns a percentile', async () => {
  const env = { DB: d1() };
  await post(env, { date: '2026-12-16', playerId: 'a', score: 40, scores: [40, 40, 40, 40, 40] });   // an older game: no new fields
  const r = await post(env, { date: '2026-12-16', playerId: 'b', score: 70, scores: [60, 70, 80, 90, 50],
    guesses: [70, 60, 50, 40, 30], values: [78, 70, 69, 64, 46], ...extra });
  assert.deepEqual(r.body, { percentile: 100, players: 2 });
  const x = row(env, '2026-12-16', 'b');
  assert.deepEqual([x.s5, x.g5, x.t5], [50, 30, 46]);
  const a = row(env, '2026-12-16', 'a');
  assert.deepEqual([a.g1, a.easy, a.version], [null, null, null]);
});

test('Easy plays are saved but left out of everyone\'s comparison', async () => {
  const env = { DB: d1() };
  await post(env, { date: '2026-12-15', playerId: 'a', score: 50, scores: [50, 50, 50, 50], ...extra });
  await post(env, { date: '2026-12-15', playerId: 'b', score: 80, scores: [80, 80, 80, 80], ...extra });
  const before = await pct(env, '2026-12-15', 60);
  const e = await post(env, { date: '2026-12-15', playerId: 'easy', score: 99, scores: [99, 99, 99, 99],
    guesses: [1, 2, 3, 4], values: [1, 2, 3, 4], ...extra, easy: true });
  assert.equal(e.status, 200);
  assert.equal(e.body.percentile, null);                        // no "better than X%" for Easy
  assert.equal(row(env, '2026-12-15', 'easy').easy, 1);
  assert.deepEqual(await pct(env, '2026-12-15', 60), before);   // normal percentiles unchanged
  assert.deepEqual(before, { percentile: 100, players: 2 });   // the formula as before: lower / (players - 1)
});

test('bad guesses are left empty rather than refusing the score', async () => {
  const env = { DB: d1() };
  const r = await post(env, { date: '2026-12-14', playerId: 'a', score: 70, scores: [60, 70, 80, 90],
    guesses: [1, 2, 3], values: [1, 2, 'x', 4], easy: 'yes', version: 7, seconds: -5 });
  assert.equal(r.status, 200);
  const x = row(env, '2026-12-14', 'a');
  assert.deepEqual([x.g1, x.t1, x.easy, x.version, x.seconds], [null, null, null, null, 0]);
});

test('three or six answers are refused', async () => {
  const env = { DB: d1() };
  for (const scores of [[1, 2, 3], [1, 2, 3, 4, 5, 6]]) {
    const r = await post(env, { date: '2026-12-16', playerId: 'a', score: 50, scores });
    assert.equal(r.status, 400);
  }
  assert.equal(row(env, '2026-12-16', 'a'), undefined);
});

// Product events (v0.52)
const event = async (env, body) => {
  const r = await worker.fetch(new Request('https://x/api/event', { method: 'POST', body: JSON.stringify(body) }), env);
  return { status: r.status, body: await r.json() };
};
const events = (env) => env.DB.raw.prepare('SELECT * FROM events ORDER BY id').all();

test('a product event is kept with its puzzle date, detail, source and version', async () => {
  const env = { DB: d1() };
  const r = await event(env, { playerId: 'a', event: 'shared', date: '2026-12-14', detail: { method: 'copied', arm: 'blue' },
    src: 'Share', version: '0.52', tester: false });
  assert.deepEqual(r, { status: 200, body: { ok: true } });
  const [x] = events(env);
  assert.equal(x.event, 'shared');
  assert.equal(x.date, '2026-12-14');
  assert.deepEqual(JSON.parse(x.detail), { method: 'copied', arm: 'blue' });
  assert.equal(x.src, 'share');
  assert.equal(x.version, '0.52');
  assert.equal(x.tester, 0);
  assert.match(x.day, /^\d{4}-\d{2}-\d{2}$/);
});

test('unknown events, missing players and oversized detail are not stored as sent', async () => {
  const env = { DB: d1() };
  assert.equal((await event(env, { playerId: 'a', event: 'made_up' })).status, 400);
  assert.equal((await event(env, { event: 'shared' })).status, 400);
  assert.equal((await event(env, { playerId: 'a', event: 'returned', date: 'yesterday', detail: { x: 'y'.repeat(400) }, tester: true })).status, 200);
  const all = events(env);
  assert.equal(all.length, 1);
  assert.equal(all[0].date, null);
  assert.equal(all[0].detail, null);
  assert.equal(all[0].tester, 1);
});
