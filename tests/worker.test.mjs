// The results service, run against a small in-memory stand-in for D1 (never the live database).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/src/index.js';

function fakeDB() {
  const rows = [];
  return {
    rows,
    prepare(sql) {
      return {
        bind(...a) {
          return {
            async run() {
              if (!sql.startsWith('INSERT OR IGNORE INTO results')) throw new Error('unexpected: ' + sql);
              const cols = sql.match(/\(([^)]+)\) VALUES/)[1].split(',').map((c) => c.trim());
              const row = Object.fromEntries(cols.map((c, i) => [c, a[i]]));
              if (!rows.some((r) => r.date === row.date && r.player_id === row.player_id)) rows.push(row);
            },
            async first() {
              const [date, score] = a;
              const day = rows.filter((r) => r.date === date);
              return { players: day.length, lower: day.filter((r) => r.score < score).length };
            },
          };
        },
      };
    },
  };
}

const post = (env, body) => worker.fetch(new Request('https://x/api/result', { method: 'POST', body: JSON.stringify(body) }), env);

test('a five-answer result saves s5 and returns a percentile', async () => {
  const env = { DB: fakeDB() };
  await post(env, { date: '2026-12-16', playerId: 'a', score: 40, scores: [40, 40, 40, 40, 40] });
  const r = await post(env, { date: '2026-12-16', playerId: 'b', score: 70, scores: [60, 70, 80, 90, 50] });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { percentile: 100, players: 2 });
  assert.equal(env.DB.rows[1].s5, 50);
});

test('a four-answer result still saves, with s5 empty', async () => {
  const env = { DB: fakeDB() };
  const r = await post(env, { date: '2026-12-14', playerId: 'a', score: 70, scores: [60, 70, 80, 90] });
  assert.equal(r.status, 200);
  assert.equal(env.DB.rows[0].s4, 90);
  assert.equal(env.DB.rows[0].s5, null);
});

test('three or six answers are refused', async () => {
  const env = { DB: fakeDB() };
  for (const scores of [[1, 2, 3], [1, 2, 3, 4, 5, 6]]) {
    const r = await post(env, { date: '2026-12-16', playerId: 'a', score: 50, scores });
    assert.equal(r.status, 400);
  }
  assert.equal(env.DB.rows.length, 0);
});
