// The share text: the day's score with a mood emoji and the streak, then one line per answer.
//   gutfeel #009 · Bars
//   72% 🙂 · 🔥 5-day streak
//   1️⃣ 82% 😁
import { CONFIG } from './config.js';
import { mood, keycap } from './score.js';

const TYPE_LABEL = { bars: 'Bars', pies: 'Pies', slopes: 'Then and now', parts: 'Pie', circles: 'Circles', heat: 'Colour ramp' };

// each answer's score in the order the result shows them (older saved results only have puzzle order)
export const answerScores = (result) => result.rows || result.scores || [];

// badge (js/badges.js): Founding player or Beta tester, shown as its emoji and name after the chart type
export function shareText(puzzle, result, streak = 0, badge = null) {
  const num = String(puzzle.number).padStart(3, '0');
  const name = CONFIG.prerelease ? `${CONFIG.siteName} (pre-release)` : CONFIG.siteName;
  const head = `${name} #${num} · ${TYPE_LABEL[puzzle.type] || puzzle.type}${result.easy ? ' · Easy' : ''}${badge ? ` · ${badge.emoji} ${badge.name}` : ''}`;
  const total = `${result.score}% ${mood(result.score)}${streak > 0 ? ` · 🔥 ${streak}-day streak` : ''}`;
  const lines = answerScores(result).map((s, i) => `${keycap(i + 1)} ${s}% ${mood(s)}`);
  return [head, total, ...lines, CONFIG.siteUrl].join('\n');
}

export async function share(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return 'native'; } catch { /* fall through to copy */ }
  }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'failed'; }
}
