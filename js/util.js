// Small helpers shared by every screen.

export const $ = (sel, root = document) => root.querySelector(sel);
export const NS = 'http://www.w3.org/2000/svg';

export function svgEl(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

export function el(tag, attrs = {}, text) {
  const e = document.createElement(tag);
  for (const k in attrs) {
    if (k === 'class') e.className = attrs[k];
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]);
    else e.setAttribute(k, attrs[k]);
  }
  if (text != null) e.textContent = text;
  return e;
}

export function fmt(n, decimals = 0) {
  return Number(n).toLocaleString('en-GB', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Dates are puzzle dates in the player's local calendar, as YYYY-MM-DD.
export function todayISO(d = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(y, m - 1, d + n);
  return todayISO(t);
}
export function prettyDate(iso, opts = { weekday: 'long', day: 'numeric', month: 'long' }) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', opts);
}

// A stable shuffle seeded by the puzzle date, so everyone sees the same order.
export function seededShuffle(list, seedText) {
  let h = 2166136261;
  for (const c of seedText) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  const rand = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; };
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// A round axis maximum and tick step for a value (bars start at zero).
export function niceMax(v) {
  // each nice top, with how many equal ticks it splits into
  const steps = [[1, 5], [1.25, 5], [1.5, 3], [2, 4], [2.5, 5], [3, 3], [4, 4], [5, 5], [6, 3], [8, 4]];
  const target = v * 1.06;   // leave room for the "given" label
  let mag = Math.pow(10, Math.floor(Math.log10(v)));
  for (let k = 0; k < 2; k++, mag *= 10) {
    for (const [s, n] of steps) {
      const top = s * mag;
      if (top >= target) return { max: top, step: top / n };
    }
  }
  return { max: 10 * mag, step: 2 * mag };
}

// A round axis range for slopes (no zero needed).
export function niceRange(lo, hi) {
  const span = hi - lo;
  const raw = span / 5;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw);
  let a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step;
  if (a === lo) a -= step;
  if (b === hi) b += step;
  return { lo: Math.max(0, a), hi: b, step };
}

// The one labelled mark on a bar axis: the round number nearest the given answer (88 -> 90, 828 -> 800),
// kept inside the axis.
export function roundMark(given, max) {
  const unit = Math.pow(10, Math.floor(Math.log10(given)));
  const near = Math.round(given / unit) * unit;
  return near <= max ? near : Math.floor(given / unit) * unit;
}

// Starting value: half the given answer, rounded down to its leading digit (414 -> 400).
export function halfStart(given) {
  const half = given / 2;
  const unit = Math.pow(10, Math.floor(Math.log10(half)));
  return Math.floor(half / unit) * unit;
}

// Push labels apart (by y) so none overlap, keeping order, inside [min, max].
export function spread(items, gap, min, max) {
  const s = items.slice().sort((a, b) => a.y - b.y);
  for (let i = 1; i < s.length; i++) if (s[i].y - s[i - 1].y < gap) s[i].y = s[i - 1].y + gap;
  const over = s.length ? s[s.length - 1].y - max : 0;
  if (over > 0) s.forEach((o) => { o.y -= over; });
  for (let i = s.length - 2; i >= 0; i--) if (s[i + 1].y - s[i].y < gap) s[i].y = s[i + 1].y - gap;
  if (s.length && s[0].y < min) { const d = min - s[0].y; s.forEach((o) => { o.y += d; }); }
  return items;
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// The two marked values on a slope chart's "now" axis: round numbers near the highest and lowest "then"
// values (life expectancy 69 and 36 -> 70 and 35). Rounded to 1, 2 or 5 x 10^n, at most half a grid step,
// so they read as round numbers (never 87.5), and never 0, which says nothing.
export function slopeMarks(thens, step, lo, hi) {
  const half = step / 2;
  const mag = Math.pow(10, Math.floor(Math.log10(half)));
  const unit = [5, 2, 1].map((f) => f * mag).find((u) => u <= half + 1e-9) || mag;
  const near = (v) => {
    let m = Math.round(v / unit) * unit;
    if (m <= 0) m = unit;
    return Math.min(hi, Math.max(lo, m));
  };
  const marks = [...new Set([Math.max(...thens), Math.min(...thens)].map(near).map((m) => +m.toFixed(6)))];
  return { marks, decimals: unit < 1 ? Math.ceil(-Math.log10(unit) - 1e-9) : 0 };
}
