// Results: what players scored, from the game's own database (read only; Easy plays left out),
// plus the name vote and the "How's Gutfeel going?" feedback.
import { el, td, table, getJSON, loadPuzzles, kindOf, KIND_ORDER, prettyDate, num, pct } from './util.js';

const POS = [1, 2, 3, 4, 5];
const RATING = { love: 'Love it', good: "It's good", unsure: 'Not sure yet', no: 'Not for me' };
const NAMES = ['Gutfeel', 'Ish', 'Ballpark', 'Eyeball', 'Hunch'];

// a number with a thin bar behind it, for 0-100 scores
const scoreCell = (v) => {
  const c = el('td', { class: 'score' }, pct(v));
  if (v != null) c.style.setProperty('--w', String(Math.max(0, Math.min(100, v)) / 100));
  return c;
};

// averages across days, weighted by plays
function combine(days) {
  const plays = days.reduce((a, d) => a + d.plays, 0);
  const w = (k) => {
    const ds = days.filter((d) => d[k] != null);
    const n = ds.reduce((a, d) => a + d.plays, 0);
    return n ? ds.reduce((a, d) => a + d[k] * d.plays, 0) / n : null;
  };
  const over = days.reduce((a, d) => a + (d.over || 0), 0), under = days.reduce((a, d) => a + (d.under || 0), 0);
  const guesses = days.reduce((a, d) => a + (d.guesses || 0), 0), ratio = days.reduce((a, d) => a + (d.ratio_sum || 0), 0);
  return { days: days.length, plays, score: w('score'), ...Object.fromEntries(POS.map((i) => [`s${i}`, w(`s${i}`)])),
    over, under, guesses, ratio: guesses ? ratio / guesses : null };
}
const overUnder = (d) => (d.over + d.under ? `${Math.round((100 * d.over) / (d.over + d.under))}% over` : '–');

export async function showResults(panel) {
  const status = panel.querySelector('[data-status]'), body = panel.querySelector('[data-body]');
  const [r, puzzles] = await Promise.all([getJSON('/admin/api/results'), loadPuzzles().catch(() => [])]);
  const byDate = Object.fromEntries(puzzles.map((p) => [p.date, p]));
  const days = r.days.map((d) => ({ ...d, kind: kindOf(byDate[d.date]), type: byDate[d.date]?.type }));
  const easy = days.reduce((a, d) => a + d.easy, 0);
  status.textContent = `${num(r.players)} players, ${num(r.plays)} plays over ${days.length} days (${num(easy)} Easy plays left out of everything below).`;

  // the over / under share on bar days, where guesses were recorded (from v0.32)
  const bars = combine(days.filter((d) => d.type === 'bars'));
  const all = combine(days);
  const tiles = el('div', { class: 'tiles' },
    el('div', { class: 'tile' }, el('small', {}, 'Average day score'), el('b', {}, pct(all.score))),
    el('div', { class: 'tile' }, el('small', {}, 'Bar guesses over the true value'),
      el('b', {}, bars.over + bars.under ? pct((100 * bars.over) / (bars.over + bars.under)) : '–'),
      el('small', {}, `${num(bars.over)} over, ${num(bars.under)} under (v0.32 on)`)),
    el('div', { class: 'tile' }, el('small', {}, 'Average bar guess ÷ true'), el('b', {}, bars.ratio == null ? '–' : `× ${num(bars.ratio, 2)}`)));
  body.append(tiles);

  // by chart type
  const kinds = [...new Set(days.map((d) => d.kind))].sort((a, b) => KIND_ORDER.indexOf(a) - KIND_ORDER.indexOf(b));
  body.append(el('h2', {}, 'By chart type'));
  body.append(table(['Chart', 'Days', 'Plays', 'Day score', ...POS.map((i) => `Answer ${i}`), 'Over / under'],
    kinds.map((k) => {
      const c = combine(days.filter((d) => d.kind === k));
      return el('tr', {}, td(k, 'em'), td(num(c.days)), td(num(c.plays)), scoreCell(c.score), ...POS.map((i) => td(pct(c[`s${i}`]), 'n')), td(overUnder(c), 'n'));
    })));
  body.append(el('p', { class: 'note' }, 'Answer 1 to 5 are each answer\'s average score, in the order the game scores them. Over / under counts every guess with a true value (from v0.32).'));

  // by day, newest first
  body.append(el('h2', {}, 'By day'));
  body.append(table(['Day', 'Chart', 'Plays', 'Easy', 'Day score', ...POS.map((i) => `A${i}`), 'Over / under', 'Guess ÷ true', 'Time'],
    days.slice().reverse().map((d) => el('tr', {},
      td(prettyDate(d.date), 'em'), td(d.kind), td(num(d.plays)), td(num(d.easy), 'n'), scoreCell(d.score),
      ...POS.map((i) => td(pct(d[`s${i}`]), 'n')), td(overUnder(d), 'n'),
      td(d.guesses ? `× ${num(d.ratio_sum / d.guesses, 2)}` : '–', 'n'), td(d.seconds == null ? '–' : `${Math.round(d.seconds)} s`, 'n')))));

  // the name vote and feedback
  body.append(el('h2', {}, 'Name vote'));
  const total = r.names.reduce((a, n) => a + n.votes, 0);
  const votes = (n) => r.names.find((x) => x.name === n)?.votes || 0;
  body.append(table(['Name', 'Votes', 'Share'], [...NAMES].sort((a, b) => votes(b) - votes(a))
    .map((n) => el('tr', {}, td(n, 'em'), td(num(votes(n))), scoreCell(total ? (100 * votes(n)) / total : null)))));

  body.append(el('h2', {}, 'How\'s Gutfeel going?'));
  body.append(el('p', { class: 'note' }, r.ratings.length
    ? r.ratings.map((x) => `${RATING[x.rating] || x.rating}: ${x.n}`).join(' · ') : 'No feedback yet.'));
  if (r.feedback.length) {
    body.append(table(['When', 'Rating', 'Comment', 'Name vote', 'Days played', 'Version'], r.feedback.map((f) => el('tr', {},
      td(new Date(f.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })),
      td(RATING[f.rating] || f.rating, 'em'), td(f.comment || '', 'wrap'), td(f.name || ''), td(f.days ?? ''), td(f.version || '')))));
  }
}
