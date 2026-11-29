// The share text: one row of five squares per answer.
import { CONFIG } from './config.js';

const TYPE_LABEL = { bars: 'Bars', pies: 'Pies', slopes: 'Then and now' };

export function shareText(puzzle, result) {
  const rows = result.squares.map((n) => '\u{1F7E7}'.repeat(n) + '⬜'.repeat(5 - n)).join('\n');
  const num = String(puzzle.number).padStart(3, '0');
  return `${CONFIG.siteName} #${num} · ${TYPE_LABEL[puzzle.type]}${result.easy ? ' · Easy' : ''} · ${result.score}%\n${rows}\n${CONFIG.siteUrl}`;
}

export async function share(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return 'native'; } catch { /* fall through to copy */ }
  }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'failed'; }
}
