// Puzzles: every puzzle in the live game with its answers, and links that open it in tester mode.
// The switches match the game's own #/admin launcher. "Clear my result first" uses the game's ?clear=DATE.
import { el, GAME, loadPuzzles, kindOf, prettyDate, londonToday, num } from './util.js';

const $ = (id) => document.getElementById(id);

export function link(p, o) {
  const q = new URLSearchParams({ tester: '1' });
  if (p.type === 'bars' && o.given !== '1') q.set('given', o.given);
  if (o.arm) q.set('arm', o.arm);
  if (o.easy) q.set('easy', '1');
  if (o.clear) q.set('clear', p.date);
  if (o.today) q.set('date', p.date);
  return `${GAME}/?${q}#/${o.today ? '' : `play/${p.date}`}`;
}

function answers(p) {
  const unit = p.unit && p.unit !== 'count' && p.unit !== '%' ? ` ${p.unit}` : '';
  const v = (x) => num(x, p.decimals ?? 2);
  const out = [];
  if (p.type === 'bars' || p.type === 'circles' || p.type === 'heat') {
    if (p.anchor) out.push([p.anchor.name, `${v(p.anchor.value)}${unit}`, 'given']);
    p.items.forEach((it) => out.push([it.name, `${v(it.value)}${unit}`]));
  } else if (p.type === 'pies' || p.type === 'parts') {
    p.items.forEach((it) => out.push([it.name, `${it.value}%`]));
    const rest = Math.round((100 - p.items.reduce((s, it) => s + it.value, 0)) * 10) / 10;
    if (p.type === 'parts' && rest > 0) out.push([p.otherName || 'Other', `${rest}%`]);
  } else if (p.items) {
    p.items.forEach((it) => out.push([it.name, `${v(it.then)} → ${v(it.value)}${unit}`]));
  }
  return out;
}

export async function showPuzzles(panel) {
  const status = panel.querySelector('[data-status]'), body = panel.querySelector('[data-body]');
  const puzzles = await loadPuzzles();
  const today = londonToday();
  const opts = () => ({ given: $('p-given').value, arm: $('p-arm').value, today: $('p-today').checked, clear: $('p-clear').checked, easy: $('p-easy').checked });
  const cards = [];

  for (const p of puzzles) {
    const open = el('a', { class: 'btn small', target: '_blank', rel: 'noopener' }, 'Open');
    const when = p.date === today ? 'today' : p.date > today ? 'future' : '';
    const list = el('ul', { class: 'answers' });
    for (const [name, value, tag] of answers(p)) list.append(el('li', {}, el('span', {}, name), el('b', {}, value), tag ? el('small', {}, ` ${tag}`) : null));
    const card = el('div', { class: `card pz${when === 'today' ? ' today' : ''}`, id: `p-${p.date}` },
      el('div', { class: 'pzhead' },
        el('small', {}, `${prettyDate(p.date)} · #${String(p.number).padStart(3, '0')} · ${kindOf(p)}${when ? ` · ${when}` : ''}`), open),
      el('h3', {}, p.title), p.subtitle ? el('p', { class: 'note' }, p.subtitle) : null, list);
    cards.push([p, open]);
    body.append(card);
  }
  const refresh = () => { const o = opts(); for (const [p, a] of cards) a.href = link(p, o); };
  for (const id of ['p-given', 'p-arm', 'p-today', 'p-clear', 'p-easy']) $(id).addEventListener('change', refresh);
  refresh();

  const first = puzzles[0], last = puzzles.at(-1);
  status.textContent = `${puzzles.length} puzzles, ${prettyDate(first.date)} to ${prettyDate(last.date)}. `;
  const jump = el('a', { href: `#puzzles` }, 'Jump to today');
  jump.addEventListener('click', (e) => { e.preventDefault(); document.getElementById(`p-${today}`)?.scrollIntoView({ block: 'start' }); });
  if (puzzles.some((p) => p.date === today)) status.append(jump);
}
