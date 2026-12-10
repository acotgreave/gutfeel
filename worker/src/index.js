// Gutfeel results service: a Cloudflare Worker with a D1 database.
// POST /api/result     { date, playerId, score, scores[4 or 5] } -> { percentile, players }
// GET  /api/percentile ?date=YYYY-MM-DD&score=82        -> { percentile, players }
// "Better than X%" = share of other players that day who scored lower.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...CORS } });
const ARMS = ['blue', 'orange'];
const RATINGS = ['love', 'good', 'unsure', 'no'];
const NAMES = ['Gutfeel', 'Ish', 'Ballpark', 'Eyeball', 'Hunch'];  // the name vote; keep in step with js/app.js
const validDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d);

async function percentile(db, date, score) {
  const row = await db.prepare(
    'SELECT COUNT(*) AS players, SUM(CASE WHEN score < ?2 THEN 1 ELSE 0 END) AS lower FROM results WHERE date = ?1'
  ).bind(date, score).first();
  const players = row?.players || 0;
  if (players < 2) return { percentile: null, players };
  return { percentile: Math.round((100 * (row.lower || 0)) / (players - 1)), players };
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });

    if (url.pathname === '/api/result' && req.method === 'POST') {
      let b;
      try { b = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
      const { date, playerId, score, scores } = b || {};
      const arm = ARMS.includes(b?.arm) ? b.arm : null;  // the colour test
      if (!validDate(date) || typeof playerId !== 'string' || playerId.length > 64
        || !Number.isInteger(score) || score < 0 || score > 100
        || !Array.isArray(scores) || scores.length < 4 || scores.length > 5) return json({ error: 'bad result' }, 400);
      // four answers most days, five on Wednesday's no-given bars (s5 stays empty otherwise)
      const s = scores.map((v) => Math.min(Math.max(Math.round(Number(v) || 0), 0), 100));
      // one result per player per day: the first one counts
      await env.DB.prepare(
        'INSERT OR IGNORE INTO results (date, player_id, score, s1, s2, s3, s4, s5, created_at, arm) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)'
      ).bind(date, playerId, score, s[0], s[1], s[2], s[3], s[4] ?? null, Date.now(), arm).run();
      return json(await percentile(env.DB, date, score));
    }

    if (url.pathname === '/api/percentile' && req.method === 'GET') {
      const date = url.searchParams.get('date');
      const score = Number(url.searchParams.get('score'));
      if (!validDate(date) || !Number.isFinite(score)) return json({ error: 'bad query' }, 400);
      return json(await percentile(env.DB, date, score));
    }

    // The one-off "How's Gutfeel going?" prompt: one row per player. A rating comes first;
    // a comment, if any, follows with the same rating and is kept.
    if (url.pathname === '/api/feedback' && req.method === 'POST') {
      let b;
      try { b = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
      const { playerId, rating } = b || {};
      if (typeof playerId !== 'string' || playerId.length > 64 || !RATINGS.includes(rating)) return json({ error: 'bad feedback' }, 400);
      const comment = typeof b.comment === 'string' ? b.comment.trim().slice(0, 1000) || null : null;
      const arm = ARMS.includes(b.arm) ? b.arm : null;
      const days = Number.isInteger(b.days) ? Math.min(Math.max(b.days, 0), 10000) : null;
      const version = typeof b.version === 'string' ? b.version.slice(0, 40) : null;
      const name = NAMES.includes(b.name) ? b.name : null;  // one vote per player: the first one stays
      await env.DB.prepare(
        `INSERT INTO feedback (player_id, rating, comment, arm, days, version, created_at, name) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT (player_id) DO UPDATE SET rating = excluded.rating,
           comment = COALESCE(excluded.comment, feedback.comment), name = COALESCE(feedback.name, excluded.name)`
      ).bind(playerId, rating, comment, arm, days, version, Date.now(), name).run();
      return json({ ok: true });
    }

    // Counts only, for the tester-mode admin page: the name vote and the feedback ratings.
    if (url.pathname === '/api/votes' && req.method === 'GET') {
      const names = await env.DB.prepare('SELECT name, COUNT(*) AS votes FROM feedback WHERE name IS NOT NULL GROUP BY name ORDER BY votes DESC').all();
      const ratings = await env.DB.prepare('SELECT rating, COUNT(*) AS n FROM feedback GROUP BY rating ORDER BY n DESC').all();
      return json({ names: names.results, ratings: ratings.results });
    }

    return json({ error: 'not found' }, 404);
  },
};
