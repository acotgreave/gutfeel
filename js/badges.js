// Early-player badges: earned by when someone first played, worked out from their own saved results.
// Nothing new is collected. The cut-off dates are in js/config.js (founderBefore, betaBefore).
import { CONFIG } from './config.js';
import { todayISO } from './util.js';

export const BADGES = {
  founder: { emoji: '🌱', name: 'Founding player', line: 'You were playing Gutfeel before anyone else.' },
  beta: { emoji: '🧪', name: 'Beta tester', line: 'You helped shape Gutfeel before it launched.' },
};

// The first day this player really played: the earliest saved result that isn't a preview of a future
// puzzle or a practice run, by when it was played (`at`) where saved, else by the puzzle's own date.
export function firstPlayed(results = {}) {
  let first = null;
  for (const [date, r] of Object.entries(results)) {
    if (!r || r.preview || r.practice) continue;
    const day = Number.isFinite(r.at) ? todayISO(new Date(r.at)) : date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    if (!first || day < first) first = day;
  }
  return first;
}

// 'founder' (first played before founderBefore), 'beta' (before betaBefore), or null.
export function badgeFor(results, cfg = CONFIG) {
  const first = firstPlayed(results);
  if (!first) return null;
  if (cfg.founderBefore && first < cfg.founderBefore) return { kind: 'founder', since: first, ...BADGES.founder };
  if (cfg.betaBefore && first < cfg.betaBefore) return { kind: 'beta', since: first, ...BADGES.beta };
  return null;
}
