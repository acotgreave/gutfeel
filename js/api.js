// Talks to the optional results service (see /worker). Every call fails quietly:
// the game never depends on it.
import { CONFIG } from './config.js';

export async function postResult(date, playerId, score, scores) {
  if (!CONFIG.apiBase) return null;
  try {
    const r = await fetch(`${CONFIG.apiBase}/api/result`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ date, playerId, score, scores }),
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
