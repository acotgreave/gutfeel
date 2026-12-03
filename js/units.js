// US units: a setting (Metric by default) that converts a puzzle's numbers and words before it is drawn.
// The question bank stays metric; only what the player sees changes. Temperatures always stay in °C.

const CONVERT = {
  metres: { unit: 'feet', f: (v) => v * 3.28084 },
  km: { unit: 'miles', f: (v) => v * 0.621371 },
  'thousand km²': { unit: 'thousand sq miles', f: (v) => v * 0.386102 },
  'million km²': { unit: 'million sq miles', f: (v) => v * 0.386102 },
  // temperatures stay in °C: °F would move zero, and bars must start at a real zero
  'kg per person': { unit: 'lb per person', f: (v) => v * 2.20462 },
};

// the same change in the subtitle's words ("Metres above sea level." -> "Feet above sea level.")
const WORDS = [
  [/millions of km²/g, 'millions of square miles'], [/thousands of km²/g, 'thousands of square miles'],
  [/Kilometres/g, 'Miles'], [/kilometres/g, 'miles'], [/\bkm\b/g, 'miles'],
  [/Metres/g, 'Feet'], [/metres/g, 'feet'], [/\bkg\b/g, 'lb'],
];

export const usUnitsApply = (puzzle) => Boolean(CONVERT[puzzle.unit]);

export function toUS(puzzle) {
  const c = CONVERT[puzzle.unit];
  if (!c) return puzzle;
  // big converted numbers are shown whole (541.3 m -> 1,776 ft); small ones keep the puzzle's decimals
  const all = [puzzle.anchor?.value, ...puzzle.items.flatMap((it) => [it.value, it.then])].filter((v) => v != null).map(c.f);
  const decimals = Math.max(...all) >= 100 ? 0 : puzzle.decimals || 0;
  const p = 10 ** decimals;
  const conv = (v) => Math.round(c.f(v) * p) / p;
  const words = (t) => WORDS.reduce((s, [re, to]) => s.replace(re, to), t || '');
  const out = { ...puzzle, unit: c.unit, decimals, subtitle: words(puzzle.subtitle), units: 'us' };
  if (puzzle.anchor) out.anchor = { ...puzzle.anchor, value: conv(puzzle.anchor.value) };
  out.items = puzzle.items.map((it) => ({ ...it, value: conv(it.value), ...(it.then != null ? { then: conv(it.then) } : {}) }));
  return out;
}
