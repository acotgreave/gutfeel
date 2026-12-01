// The share text: one row of five squares per answer.
import { CONFIG } from './config.js';

const TYPE_LABEL = { bars: 'Bars', pies: 'Pies', slopes: 'Then and now' };

const SQUARE = { orange: '\u{1F7E7}', blue: '\u{1F7E6}' };  // the player's colour (the colour test)

export function shareText(puzzle, result, arm = 'orange') {
  const rows = result.squares.map((n) => (SQUARE[arm] || SQUARE.orange).repeat(n) + '⬜'.repeat(5 - n)).join('\n');
  const num = String(puzzle.number).padStart(3, '0');
  const name = CONFIG.prerelease ? `${CONFIG.siteName} (pre-release)` : CONFIG.siteName;
  return `${name} #${num} · ${TYPE_LABEL[puzzle.type]}${result.easy ? ' · Easy' : ''} · ${result.score}%\n${rows}\n${CONFIG.siteUrl}`;
}

export async function share(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return 'native'; } catch { /* fall through to copy */ }
  }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'failed'; }
}
