// Adds one to the pre-release version in js/config.js (0.36 -> 0.37) and sets `released` to today,
// e.g. '11 Dec 2026'. Used by the Rebuild puzzles workflow; safe to run by hand too.
import { readFileSync, writeFileSync } from 'node:fs';

const path = new URL('../js/config.js', import.meta.url);
let src = readFileSync(path, 'utf8');
const m = src.match(/version: '0\.(\d+)'/);
if (!m) throw new Error("no version: '0.N' in js/config.js");
const next = `0.${Number(m[1]) + 1}`;
// today in London, as '11 Dec 2026' (spelled out here: some systems write 'Sept')
const [y, mo, d] = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' }).split('-').map(Number);
const today = `${d} ${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[mo - 1]} ${y}`;
src = src.replace(m[0], `version: '${next}'`).replace(/released: '[^']*'/, `released: '${today}'`);
writeFileSync(path, src);
console.log(`v${next}, released ${today}`);
