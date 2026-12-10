// Talks to the optional results service (see /worker). Every call fails quietly:
// the game never depends on it.
import { CONFIG } from './config.js';

// { date, playerId, score, scores, arm, guesses, values, easy, version, seconds }: no personal data.
export async function postResult(result) {
  if (!CONFIG.apiBase) return null;
  try {
    const r = await fetch(`${CONFIG.apiBase}/api/result`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(result),
    });
    return r.ok ? await r.json() : null;   // { percentile, players }
  } catch { return null; }
}

export async function getPercentile(date, score) {
  if (!CONFIG.apiBase) return null;
  try {
    const r = await fetch(`${CONFIG.apiBase}/api/percentile?date=${encodeURIComponent(date)}&score=${score}`);
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

// The soft feedback prompt: a one-tap rating, then an optional comment (sent again with the same rating).
export async function postFeedback(fb) {
  if (!CONFIG.apiBase) return false;
  try {
    const r = await fetch(`${CONFIG.apiBase}/api/feedback`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(fb),
    });
    return r.ok;
  } catch { return false; }
}

// Tester mode's admin page: the name vote and the feedback ratings so far.
export async function getVotes() {
  if (!CONFIG.apiBase) return null;
  try {
    const r = await fetch(`${CONFIG.apiBase}/api/votes`, { cache: 'no-store' });
    return r.ok ? await r.json() : null;   // { names: [{ name, votes }], ratings: [{ rating, n }] }
  } catch { return null; }
}
