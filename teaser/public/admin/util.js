// Small helpers shared by the admin hub's sections.
export const GAME = '/play';   // the game, served by this same site
export const TYPE_NAME = { bars: 'Bars', pies: 'Old pies', slopes: 'Then and now', parts: 'Pie', circles: 'Circles', heat: 'Colour ramp' };

// el('td', { class: 'x' }, 'text', child, ...): text always goes in as text, never as HTML
export function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') n.className = v; else n.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids) if (k != null && k !== false) n.append(k instanceof Node ? k : String(k));
  return n;
}

export async function getJSON(url) {
  const r = await fetch(url, { credentials: url.startsWith('/') ? 'same-origin' : 'omit' });
  if (!r.ok) {
    let msg = `${r.status}`;
    try { msg = (await r.json()).error || msg; } catch { /* not JSON */ }
    throw new Error(msg);
  }
  return r.json();
}

// 'Fri 11 Dec 2026' from '2026-12-11'
export const prettyDate = (iso, opts = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' });
export const londonToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
export const num = (v, d = 0) => (v == null || Number.isNaN(v) ? '–' : Number(v).toLocaleString('en-GB', { maximumFractionDigits: d, minimumFractionDigits: 0 }));
export const pct = (v) => (v == null ? '–' : `${Math.round(v)}%`);

// The live game's puzzles, loaded once for the Results and Puzzles sections.
let puzzles;
export function loadPuzzles() {
  puzzles ??= getJSON(`${GAME}/puzzles/index.json`).then((index) =>
    Promise.all(index.map((p) => getJSON(`${GAME}/puzzles/${p.date}.json`).catch(() => p))));
  return puzzles;
}

// 'Bars (biggest given)' etc.: bar days come in three kinds, as in the game's difficulty bar
export function kindOf(p) {
  if (!p) return 'Unknown';
  if (p.type !== 'bars') return TYPE_NAME[p.type] || p.type;
  if (p.items && !('anchor' in p)) return 'Bars';
  if (!p.anchor) return 'Bars (none given)';
  return p.items.some((it) => it.value > p.anchor.value) ? 'Bars (smaller given)' : 'Bars (biggest given)';
}
export const KIND_ORDER = ['Bars', 'Bars (biggest given)', 'Bars (smaller given)', 'Bars (none given)', 'Then and now', 'Circles', 'Colour ramp', 'Pie', 'Old pies'];

export function table(head, rows, cls = '') {
  const t = el('table', { class: cls });
  const tr = el('tr');
  head.forEach((h) => tr.append(el('th', {}, h)));
  t.append(el('thead', {}, tr));
  const body = el('tbody');
  rows.forEach((r) => body.append(r));
  t.append(body);
  return el('div', { class: 'tablewrap' }, t);
}
export const td = (text, cls) => el('td', cls ? { class: cls } : {}, text);
