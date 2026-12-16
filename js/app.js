// Gutfeel: the app shell. Routes, the daily game, results and the pages around it.
import { CONFIG } from './config.js';
import { $, el, fmt, todayISO, prettyDate, seededShuffle } from './util.js';
import { state, saveResult, setSetting, setFlag, resetTips, resetAll, clearResult, clearResults, streaks, rawState, replaceState } from './storage.js';
import { squares, dayScore, mood, keycap } from './score.js';
import { shareText, share, answerScores } from './share.js';
import { track, sourceFrom } from './analytics.js';
import { movedLink, readMoveHash, unpack, mergeMoved } from './move.js';
import { badgeFor } from './badges.js';
import { pickComment } from './comments.js';
import { postResult, getPercentile, postFeedback, getVotes } from './api.js';
import { toUS } from './units.js';
import { createBars } from './games/bars.js';
import { createPies } from './games/pies.js';
import { createSlopes } from './games/slopes.js';
import { createParts } from './games/parts.js';
import { createCircles } from './games/circles.js';
import { createHeat } from './games/heat.js';

// The game has moved: on the old address, go to the same page on the new one (config movedTo; empty = stay),
// carrying this browser's saved results, streak and settings in the link (js/move.js). The game below
// doesn't start while that happens.
const MOVING = !!CONFIG.movedTo && location.hostname === CONFIG.movedFrom;
if (MOVING) movedLink(CONFIG.movedTo, location.search, location.hash, rawState())
  .catch(() => CONFIG.movedTo + location.search + location.hash)
  .then((to) => location.replace(to));
// On the new address: take in history moved from the old one, then go on to the page it was opening.
const ARRIVING = !MOVING ? readMoveHash(location.hash) : null;
async function takeMoved() {
  const data = await unpack(ARRIVING.packed);
  const { state: merged, moved } = mergeMoved(rawState(), data, todayISO());
  if (data) replaceState(merged);
  history.replaceState(null, '', location.pathname + location.search + (ARRIVING.route || ''));
  if (data) track('moved', { days: moved });
}
// Remember where a player first came from (?src=share on shared results), for the product events.
{
  const src = sourceFrom(location.search);
  if (src && !state().flags.src) setFlag('src', src);
}

const BUILDERS = { bars: createBars, pies: createPies, slopes: createSlopes, parts: createParts, circles: createCircles, heat: createHeat };
const TYPE_NAME = { bars: 'Bars', pies: 'Pies', slopes: 'Then and now', parts: 'Pie', circles: 'Circles', heat: 'Colour ramp' };
const DUR = { mark: 450, line: 400, move: 400, land: 850, gap: 300, sort: 1100 };

const view = $('#view');
// blue for everyone since the colour test ended (orange only with ?arm=orange, see storage.js)
document.documentElement.dataset.arm = state().arm;
// the pre-release badge beside the logo, on every page
if (CONFIG.prerelease) {
  const b = $('#prerel');
  b.querySelector('.prerelv').textContent = `v${CONFIG.version}`;
  b.title = `Gutfeel is in pre-release (v${CONFIG.version}). Things may change.`;
  b.hidden = false;
}
const ARM_WORD = { blue: 'blue', orange: 'orange' };
let index = [];
let board = null;
let activeRun = null;

// ---------- puzzles ----------
async function loadIndex() {
  const r = await fetch('puzzles/index.json', { cache: 'no-cache' });
  index = await r.json();
}
async function loadPuzzle(date) {
  const r = await fetch(`puzzles/${date}.json`, { cache: 'no-cache' });
  if (!r.ok) throw new Error('No puzzle for ' + date);
  return r.json();
}
// Today's puzzle, or the nearest one: before launch, the first; after the last, the last.
function todaysDate() {
  // ?date=YYYY-MM-DD pretends it is that day: tester mode only, so players can't see upcoming puzzles early
  const t = (isTester() && new URLSearchParams(location.search).get('date')) || todayISO();
  const dates = index.map((p) => p.date);
  if (dates.includes(t)) return t;
  if (t < dates[0]) return dates[0];
  return dates.filter((d) => d <= t).pop() || dates[dates.length - 1];
}
const isPreview = () => todayISO() < index[0].date;

// ---------- reveal timing ----------
function makeRun() {
  const s = state().settings;
  const reduce = s.reduce || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mult = reduce ? 0.01 : s.speed === 'quick' ? 0.55 : 1;
  document.documentElement.style.setProperty('--land', `${DUR.land * mult}ms`);
  document.documentElement.style.setProperty('--sort', `${DUR.sort * mult}ms`);
  let skipped = false;
  const pending = new Set();
  let skipResolve;
  const skipPromise = new Promise((r) => { skipResolve = r; });
  return {
    dur: (b) => (skipped ? 0 : DUR[b] * mult),
    wait(b) {
      if (skipped) return Promise.resolve();
      return new Promise((resolve) => {
        const t = setTimeout(() => { pending.delete(done); resolve(); }, DUR[b] * mult);
        const done = () => { clearTimeout(t); resolve(); };
        pending.add(done);
      });
    },
    skipped: () => skipPromise,
    skip() { skipped = true; pending.forEach((f) => f()); pending.clear(); skipResolve(); },
    get wasSkipped() { return skipped; },
  };
}

// ---------- the game ----------
// Easy mode shows the numbers while you guess (the original, easier game): the Settings switch, or ?easy=1 in the address.
const EASY_URL = ['1', 'true', 'yes', ''].includes(new URLSearchParams(location.search).get('easy') ?? 'off');
const easyOn = () => EASY_URL || !!state().settings.easy;

// Tester mode: open ?tester=1 once and this browser sees every puzzle and can replay any of them.
// ?tester=0 (or the button in Settings) turns it off. Plays of future puzzles are never sent to the results service.
// ?test=1 and ?admin=1 work too. ?reset=1 (or ?admin=reset) is a one-shot wipe for testing: results, streaks,
// tips and onboarding go, tester mode and the colour stay, and the address is cleaned so a refresh doesn't wipe again.
// Unsecured on purpose for now: it only ever touches this browser's own data.
{
  const q = new URLSearchParams(location.search);
  const t = q.get('tester') ?? q.get('test') ?? (q.get('admin') === 'reset' ? '1' : q.get('admin'));
  if (t != null) setFlag('tester', !['0', 'false', 'no', 'off'].includes(t));
  if (['1', 'true', 'yes', ''].includes(q.get('reset') ?? 'no') || q.get('admin') === 'reset') {
    resetAll();
    for (const k of ['reset', 'admin', 'test', 'tester']) q.delete(k);
    const rest = q.toString();
    history.replaceState(null, '', `${location.pathname}${rest ? '?' + rest : ''}#/archive`);
  }
  // ?clear=YYYY-MM-DD (tester mode only): forget this browser's result for that day, so it can be played again.
  // The playgutfeel.com admin's puzzle links use it; the address is cleaned so a refresh doesn't clear again.
  const day = q.get('clear');
  if (day != null) {
    if (/^\d{4}-\d\d-\d\d$/.test(day) && state().flags.tester) clearResult(day);
    q.delete('clear');
    const rest = q.toString();
    history.replaceState(null, '', `${location.pathname}${rest ? '?' + rest : ''}${location.hash}`);
  }
}
const isTester = () => !!state().flags.tester;

// ?given= picks which bar is given on bar days: 1 is the biggest (the normal game), 5 the smallest,
// random picks one (the same for a player on a given day). These plays are practice: not saved, not sent.
const GIVEN_URL = (() => {
  const g = (new URLSearchParams(location.search).get('given') || '').toLowerCase();
  return g === 'random' || /^[2-5]$/.test(g) ? g : null;   // 1 is the default, so it changes nothing
})();
function regive(puzzle, date) {
  const all = [puzzle.anchor, ...puzzle.items].sort((a, b) => b.value - a.value);
  const n = GIVEN_URL === 'random' ? seededShuffle([1, 2, 3, 4, 5], `${date}|${state().playerId}`)[0] : Number(GIVEN_URL);
  const g = all[n - 1];
  if (g === puzzle.anchor) return puzzle;
  // the subtitle's last sentence names the given bar ("Titanic is given."): name the new one
  const subtitle = puzzle.subtitle.replace(/\s*[^.]*\b(is|are) given\.?\s*$/, '') + ` ${g.name} is given.`;
  return { ...puzzle, subtitle: subtitle.trim(), anchor: g, items: [puzzle.anchor, ...puzzle.items].filter((b) => b !== g) };
}

// How hard each kind of day is, 1 to 7, shown as a seven-step bar beside the puzzle number.
// Bars: 1 with the biggest given (Monday), 2 with a smaller bar given (Tuesday), 3 with none given (Wednesday).
// The week ramps up: Mon 1, Tue 2, Wed 3, Thu slopes 4, Fri circles 5, Sat colour ramp 6 (from 19 Dec), Sun pie 7.
const DIFFICULTY = { slopes: 4, circles: 5, heat: 6, pies: 6, parts: 7 };
function difficulty(p) {
  if (p.type === 'bars') {
    if (!p.anchor) return 3;
    return p.items.some((it) => it.value > p.anchor.value) ? 2 : 1;
  }
  return DIFFICULTY[p.type] || 1;
}
function difficultyBar(n) {
  const bar = el('span', { class: 'diff', role: 'img', 'aria-label': `Difficulty ${n} of 7` });
  for (let k = 1; k <= 7; k++) bar.append(el('span', { class: k <= n ? 'dseg on' : 'dseg' }));
  return bar;
}
// The description above the chart stays short: on bar and circle days the black given shape shows
// which one is given (with its number), so the "X is given." sentence isn't repeated there.
function shortSubtitle(p) {
  return p.anchor ? p.subtitle.replace(/\s*[^.*]*\b(is|are) given\.?\s*$/, '').trim() : p.subtitle;
}

// The first time a player meets each kind of day (bar days come in three kinds) they get a one-line tip
const tipKind = (p) => p.type !== 'bars' ? p.type : !p.anchor ? 'barsnone' : difficulty(p) === 2 ? 'barssmall' : 'bars';
const FIRST_HINT = {
  bars: () => `No numbers here. Size each ${ARM_WORD[state().arm]} bar by eye against the black one.`,
  barssmall: () => `The black bar isn't the biggest today. Some bars will be longer than it.`,
  barsnone: () => `No given bar today. Size each ${ARM_WORD[state().arm]} bar against the number at the end of the axis.`,
  pies: () => 'No numbers here. Judge each slice by eye; the ticks mark the quarters.',
  slopes: () => 'No numbers here. Judge each line by eye against where it started.',
  parts: () => 'No numbers here. Drag the white dots round the edge to share out the pie.',
  heat: () => 'Slide along each cell to set its colour: far left is 0, far right is the darkest on the key below.',
  circles: () => `No numbers here. Drag each ${ARM_WORD[state().arm]} circle to size it against the black one.`,
};

async function showGame(date) {
  let puzzle = await loadPuzzle(date);
  const practiceGiven = puzzle.type === 'bars' && !!puzzle.anchor && GIVEN_URL != null;
  const s = state();
  // US units (a setting): a finished day is shown in the units it was played in
  const units = (!practiceGiven && s.results[date]?.units) || s.settings.units;
  if (units === 'us') puzzle = toUS(puzzle);
  if (practiceGiven) puzzle = regive(puzzle, date);
  const today = todaysDate();
  // A play made before the puzzle's own day is a practice run: once the day arrives, it opens fresh
  // so the play that counts goes to the streak and the comparison.
  if (s.results[date]?.preview && date <= todayISO()) { clearResult(date); delete s.results[date]; }
  const prior = practiceGiven ? null : s.results[date];
  board?.destroy?.();
  view.innerHTML = '';

  const head = el('div', { class: 'head' });
  const kicker = el('div', { class: 'kicker' },
    `${prettyDate(date, { weekday: 'long' })} · ${TYPE_NAME[puzzle.type]} · #${String(puzzle.number).padStart(3, '0')} `);
  const diffWrap = el('span', { class: 'dwrap' }, '· Difficulty');   // the word and its bar never split across lines
  diffWrap.append(difficultyBar(difficulty(puzzle)));
  kicker.append(diffWrap);
  head.append(kicker);
  if (date !== today) head.append(el('div', { class: 'pastnote' }, `From ${prettyDate(date)}. Old puzzles don't count towards your streak.`));
  else if (isPreview()) head.append(el('div', { class: 'pastnote' }, `Preview: the first puzzle goes live on ${prettyDate(index[0].date)}.`));
  head.append(el('h1', {}, puzzle.title));
  head.append(el('p', { class: 'sub' }, shortSubtitle(puzzle)));
  // the first time you meet each chart type, say once that there are no numbers to read, and show the drag
  const EASY = easyOn();
  const firstOfType = !prior && !s.flags[`tip_${tipKind(puzzle)}`];
  if (firstOfType && !EASY) head.append(el('p', { class: 'hint' }, FIRST_HINT[tipKind(puzzle)]()));
  view.append(head);

  const stage = el('div', { class: 'stage' });
  view.append(stage);
  board = BUILDERS[puzzle.type](stage, puzzle, { lefty: s.settings.hand === 'left', easy: EASY, tester: isTester() });

  const foot = el('div', { class: 'foot' });
  view.append(foot);

  if (prior) {
    board.setGuesses(prior.guesses);
    board.finish();
    showResult(foot, puzzle, prior, date);
    return;
  }

  track('puzzle_opened', { date, type: puzzle.type });
  const openedAt = Date.now();   // for the time taken, sent with the result
  if (firstOfType) showDragHint(stage, puzzle.type);
  const go = el('button', { class: 'btn primary', type: 'button' }, 'Am I right?');
  foot.append(go, aboutData(puzzle, false));
  go.addEventListener('click', async () => {
    const seconds = Math.round((Date.now() - openedAt) / 1000);
    go.remove();
    stage.querySelectorAll('.draghint').forEach((h) => h.remove());   // the first-play hand goes once you submit
    setFlag(`tip_${tipKind(puzzle)}`);
    track('guesses_locked', { date, type: puzzle.type });
    const run = makeRun();
    activeRun = run;
    const hint = el('div', { class: 'skiphint' }, s.settings.skip ? 'Tap the chart to skip ahead' : '');
    foot.prepend(hint);   // above About the data
    const onTap = () => run.skip();
    if (s.settings.skip) stage.addEventListener('click', onTap);
    await board.reveal(run);
    stage.removeEventListener('click', onTap);
    if (run.wasSkipped) board.finish();
    hint.remove();
    activeRun = null;
    track('reveal_finished', { date, how: run.wasSkipped ? 'skipped' : 'watched' });

    const scores = board.scores();
    const values = board.values();   // the true values, in the same order, sent with the guesses
    const order = board.order();
    const result = {
      number: puzzle.number, type: puzzle.type, live: date === todayISO(),
      guesses: board.guesses(), scores,
      squares: order.map((i) => squares(scores[i])),
      rows: order.map((i) => scores[i]),   // each answer's score, in the order shown and shared
      score: dayScore(scores), at: Date.now(), ...(puzzle.units ? { units: puzzle.units } : {}), ...(EASY ? { easy: true } : {}), ...(date > todayISO() ? { preview: true } : {}),
    };
    if (practiceGiven) {   // ?given= practice: show it, never save over the real day or send it
      result.practice = true;
      track('score', { date, type: puzzle.type, score: result.score, given: GIVEN_URL });
      showResult(foot, puzzle, result, date);
      foot.prepend(el('div', { class: 'skiphint' }, 'Practice: not saved or counted.'));
      return;
    }
    saveResult(date, result);
    track('score', { date, type: puzzle.type, score: result.score });
    showResult(foot, puzzle, result, date);
    // only real days count towards everyone's comparison: never a future puzzle opened in preview
    const api = date <= todayISO() ? await postResult({
      date, playerId: state().playerId, score: result.score, scores, arm: state().arm,
      guesses: result.guesses, values, easy: !!EASY, version: CONFIG.version, seconds,
    }) : null;
    if (api?.percentile != null) { result.percentile = api.percentile; result.players = api.players; saveResult(date, result); showResult(foot, puzzle, result, date); }
    maybeScienceReward();
  });
}

// A hand on the first handle, nudging left and right (up and down on slopes), until you touch the chart.
function showDragHint(stage, type) {
  requestAnimationFrame(() => {
    if (type === 'heat') return sweepHint(stage);
    const handles = [...stage.querySelectorAll('.handle, .pie-handle, .sl-pt .ring, .pt-handle, .cc-handle, .hcell.live .hgrip')]
      .map((h) => ({ h, box: h.getBoundingClientRect() })).filter((o) => o.box.width);
    if (!handles.length) return;
    // the new pie is read clockwise from 12 o'clock: keep its first dot (the end of slice one); others go topmost first
    if (type !== 'parts') handles.sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left);
    const { box } = handles[0], sb = stage.getBoundingClientRect();
    const orbit = type === 'parts';   // the new pie: the hand swings round the rim, the way its dots move
    const hint = el('div', { class: `draghint ${type === 'slopes' ? 'vertical' : orbit ? 'orbit' : ''}`, 'aria-hidden': 'true' });
    hint.innerHTML = `<svg viewBox="0 0 56 64" width="56" height="64">
      <g class="arrows"><path d="${type === 'slopes' ? 'M22 -2l6-6 6 6M22 68l6 6 6-6' : orbit ? 'M6 22Q28 0 50 22M6 22l0-8M6 22l8 1M50 22l0-8M50 22l-8 1' : 'M9 14 4 20l5 6M47 14l5 6-5 6'}"/></g>
      <path class="hand" d="M25 10a3.5 3.5 0 0 1 7 0v17l1-1a3.5 3.5 0 0 1 6 2v1a3.5 3.5 0 0 1 6 2v2a3.5 3.5 0 0 1 5 3v9c0 8-6 14-14 14h-3c-5 0-9-3-11-7l-7-12a3.5 3.5 0 0 1 6-4l4 5z"/>
    </svg>`;
    hint.style.left = box.left - sb.left + box.width / 2 + 'px';
    hint.style.top = box.top - sb.top + box.height / 2 + 'px';
    stage.append(hint);
    if (orbit) {
      const pie = stage.querySelector('svg.parts');
      const pb = pie ? pie.getBoundingClientRect() : null;
      if (pb && pb.width) {
        const k = pb.width / 360;
        const cx = pb.left - sb.left + 180 * k, cy = pb.top - sb.top + 150 * k;
        const hx = box.left - sb.left + box.width / 2, hy = box.top - sb.top + box.height / 2;
        const r = Math.hypot(hx - cx, hy - cy), a0 = Math.atan2(hy - cy, hx - cx);
        // redraw the arrow as a true arc of the pie's own circle (just inside the rim), with heads along its tangent
        {
          const rr = Math.max(20, r - 10), span = 26 / rr, ccx = 28, ccy = 6 + r;
          const P = (t) => [ccx + rr * Math.sin(t), ccy - rr * Math.cos(t)];
          const f = (n) => n.toFixed(1);
          const head = (t, dir) => {
            const [px, py] = P(t), T = [Math.cos(t) * dir, Math.sin(t) * dir], N = [Math.sin(t), -Math.cos(t)];
            return `M${f(px - 7 * T[0] + 5 * N[0])} ${f(py - 7 * T[1] + 5 * N[1])}L${f(px)} ${f(py)}L${f(px - 7 * T[0] - 5 * N[0])} ${f(py - 7 * T[1] - 5 * N[1])}`;
          };
          const [x0, y0] = P(-span), [x1, y1] = P(span);
          hint.querySelector('.arrows path')?.setAttribute('d', `M${f(x0)} ${f(y0)}A${f(rr)} ${f(rr)} 0 0 1 ${f(x1)} ${f(y1)}${head(span, 1)}${head(-span, -1)}`);
        }
        const still = state().settings.reduce || matchMedia('(prefers-reduced-motion: reduce)').matches;
        const t0 = performance.now();
        const step = (now) => {
          if (!hint.isConnected) return;
          const a = a0 + (still ? 0 : 0.28 * Math.sin(((now - t0) / 1600) * 2 * Math.PI));
          hint.style.left = cx + r * Math.cos(a) + 'px';
          hint.style.top = cy + r * Math.sin(a) + 'px';
          // the curved arrow follows the rim: drawn for 12 o'clock, turned to wherever the hand is
          hint.querySelector('.arrows')?.setAttribute('transform', `rotate(${((a + Math.PI / 2) * 180 / Math.PI).toFixed(1)} 28 6)`);
          if (!still) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }
    }
    const off = () => { hint.remove(); stage.removeEventListener('pointerdown', off); stage.removeEventListener('keydown', off); };
    stage.addEventListener('pointerdown', off);
    stage.addEventListener('keydown', off);
  });
}

// The colour ramp: the hand swings between a third and two thirds of the way along the top cell,
// and the cell's colour follows it, because there the finger's position sets the colour.
function sweepHint(stage) {
  const cell = board?.demo?.(null);
  const box = cell?.getBoundingClientRect(), sb = stage.getBoundingClientRect();
  if (!box?.width) return;
  const pad = board.pad ?? 12, w = box.width - 2 * pad;
  const at = (t) => pad + t * w;   // where a finger sets colour t, across the cell
  const hint = el('div', { class: 'draghint sweep', 'aria-hidden': 'true' });
  hint.style.left = box.left - sb.left + 'px';
  hint.style.top = box.top - sb.top + box.height - 11 + 'px';   // low in the cell, clear of the name and the grip
  const x0 = at(0.25), x1 = at(0.75);   // the arrow runs a little beyond where the hand goes
  hint.innerHTML = `<svg class="sweeparrow" viewBox="0 0 ${box.width} 12" width="${box.width}" height="12">
      <path d="M${x0} 6H${x1}M${x0 + 7} 0l-7 6 7 6M${x1 - 7} 0l7 6-7 6"/></svg>
    <svg class="sweephand" viewBox="0 0 56 64" width="56" height="64">
      <path class="hand" d="M25 10a3.5 3.5 0 0 1 7 0v17l1-1a3.5 3.5 0 0 1 6 2v1a3.5 3.5 0 0 1 6 2v2a3.5 3.5 0 0 1 5 3v9c0 8-6 14-14 14h-3c-5 0-9-3-11-7l-7-12a3.5 3.5 0 0 1 6-4l4 5z"/>
    </svg>`;
  stage.append(hint);
  const hand = hint.querySelector('.sweephand');
  const still = state().settings.reduce || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const t0 = performance.now();
  const step = (now) => {
    if (!hint.isConnected) return;
    // a third to two thirds and back, easing at each end
    const t = 1 / 3 + (1 / 3) * (0.5 - 0.5 * Math.cos(((now - t0) / 2600) * 2 * Math.PI));
    hand.style.transform = `translateX(${at(t)}px)`;
    board?.demo?.(t);
    if (!still) requestAnimationFrame(step);
  };
  if (still) hand.style.transform = `translateX(${at(1 / 3)}px)`; else requestAnimationFrame(step);
  const off = () => {
    hint.remove(); board?.demo?.(null);
    stage.removeEventListener('pointerdown', off); stage.removeEventListener('keydown', off);
  };
  stage.addEventListener('pointerdown', off);
  stage.addEventListener('keydown', off);
}

// one line per answer, as in the share text: 1️⃣ 82% 😁
function answerRows(result) {
  const wrap = el('div', { class: 'rows' });
  answerScores(result).forEach((s, i) => wrap.append(el('div', { class: 'trow' }, `${keycap(i + 1)} ${s}% ${mood(s)}`)));
  return wrap;
}

async function showResult(foot, puzzle, result, date) {
  foot.innerHTML = '';
  if (board.hint) foot.append(el('div', { class: 'skiphint' }, board.hint));
  const card = el('div', { class: 'result' });
  const left = el('div');
  const scoreEl = el('div', { class: 'score' }, `${result.score}% `);
  scoreEl.append(el('span', { class: 'mood' }, mood(result.score)));
  left.append(el('small', {}, 'Your gut'), scoreEl);
  // the streak, before sharing: only real days count, never practice
  const streak = result.practice ? 0 : streaks(todayISO()).current;
  if (streak > 0) left.append(el('div', { class: 'streak' }, `🔥 ${streak}-day streak`));
  const pctLine = el('div', { class: 'better' });
  left.append(pctLine);
  card.append(left, answerRows(result));
  const resultCard = el('div', { class: 'card resultcard' });
  // a one-line comment on the score, chosen once and kept with the day's result
  if (!result.comment) {
    result.comment = pickComment(result.score, state().results);
    if (!result.practice) saveResult(date, result);
  }
  resultCard.append(card, el('p', { class: 'quip' }, result.comment));
  foot.append(resultCard);

  const setPct = (p, n) => { pctLine.textContent = p != null ? `Better than ${p}% of ${n ? fmt(n) + ' ' : ''}players` : ''; };
  setPct(result.percentile, result.players);
  if (result.percentile == null && CONFIG.apiBase && !result.practice && !result.easy) {   // Easy plays aren't compared
    getPercentile(date, result.score).then((r) => { if (r?.percentile != null) setPct(r.percentile, r.players); });
  }

  // Share sits in the score card, so it is on screen with the score. It glows for a player's first two games.
  const toast = el('div', { class: 'toast', 'aria-live': 'polite' });
  const firstGames = Object.keys(state().results).length <= 2;
  const sb = el('button', { class: `btn dark share${firstGames ? ' nudge' : ''}`, type: 'button' }, 'Share result');
  sb.addEventListener('click', async () => {
    sb.classList.remove('nudge');
    const text = shareText(puzzle, result, streak, badgeFor(state().results));
    const how = await share(text);
    toast.textContent = how === 'copied' ? 'Copied. Paste it anywhere.' : how === 'failed' ? text.replace(/\n/g, '  ') : '';
    track('shared', { date, method: how });
  });
  resultCard.append(sb, toast);
  const fb = result.practice ? null : feedbackPrompt(date);
  if (fb) foot.append(fb);
  if (isTester()) {
    const again = el('button', { class: 'btn ghost', type: 'button' }, 'Play again (tester)');
    again.addEventListener('click', () => { if (!result.practice) clearResult(date); showGame(date); window.scrollTo(0, 0); });
    foot.append(again);
  }

  const next = index.find((p) => p.date > date);
  if (date === todaysDate() && next) foot.append(el('div', { class: 'nextup' }, `Next: ${TYPE_NAME[next.type]} on ${prettyDate(next.date, { weekday: 'long' })}`));

  foot.append(aboutData(puzzle, true), bookFooter());
}

// "About the data": always on show, under Am I right? while you play and under Share once you've answered.
// Before the reveal it explains the measure and links the sources, but never shows the answers (the notes
// beside each source carry the exact figures, so they only appear afterwards).
function aboutData(puzzle, revealed) {
  // closed until tapped, to keep the screen clean; a * clarification stays visible, since the description points to it
  const wrap = el('div', { class: 'aboutwrap' });
  if (puzzle.footnote) wrap.append(el('p', { class: 'footnote' }, `* ${puzzle.footnote}`));
  const box = el('details', { class: 'about sources' });
  box.append(el('summary', {}, 'About the data'));
  wrap.append(box);
  box.addEventListener('toggle', () => { if (box.open) track('about_opened', { revealed }); });
  if (puzzle.about) box.append(el('p', {}, puzzle.about));
  const link = (url) => {
    const u = new URL(url);
    const page = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '').replace(/_/g, ' ');
    return el('a', { href: url, target: '_blank', rel: 'noopener' }, `${u.hostname.replace('www.', '')}${page ? ` › ${page}` : ''}`);
  };
  const ul = el('ul', { class: 'srclist' });
  const list = puzzle.anchor ? [puzzle.anchor, ...puzzle.items] : puzzle.items;
  if (revealed) {
    list.forEach((it) => {
      const li = el('li');
      li.append(`${it.name}: `);
      li.append(/^https?:/.test(it.source) ? link(it.source) : it.source || '');
      if (it.note) li.append(el('span', { class: 'note' }, ` · ${it.note}`));
      ul.append(li);
    });
  } else {
    // before answering: just the site names, as plain text (a link or page name could give the answer away)
    const seen = new Set();
    list.forEach((it) => {
      const src = it.source || '';
      const site = /^https?:/.test(src) ? new URL(src).hostname.replace(/^(www|en)\./, '') : src;
      if (!site || seen.has(site)) return;
      seen.add(site);
      ul.append(el('li', {}, site));
    });
  }
  box.append(el('div', { class: 'srchead' }, 'Sources'), ul);
  if (!revealed) box.append(el('p', { class: 'note' }, 'Link available after you submit your answers. No cheating allowed here 🙂'));
  if (revealed) box.append(el('p', { class: 'note' }, 'Spotted a mistake? Tell us on the Support page.'));
  return wrap;
}

// ---------- the soft feedback prompt ----------
// After a few days played, once, on the results screen only: a one-tap rating, then an optional comment.
// Answering or closing it means it never shows again. showResult can redraw, so the same node is reused.
const RATINGS = [['love', 'Love it'], ['good', "It's good"], ['unsure', 'Not sure yet'], ['no', 'Not for me']];
// The name vote. Keep in step with NAMES in worker/src/index.js.
const NAME_OPTIONS = ['Gutfeel', 'Ish', 'Ballpark', 'Eyeball', 'Hunch'];
let feedbackNode = null, feedbackDate = null;

function feedbackPrompt(date) {
  if (feedbackNode && feedbackDate === date) return feedbackNode;
  const s = state();
  const played = Object.values(s.results).filter((r) => !r.preview).length;
  const seen = s.flags.feedback;  // undefined, the date it was first shown, or 'done'
  if (seen === 'done' || (seen && seen !== date) || played < CONFIG.feedbackAfterDays || !CONFIG.apiBase) return null;
  if (!seen) { setFlag('feedback', date); track('feedback_shown', { days: played }); }

  const box = el('section', { class: 'card feedback', 'aria-label': 'Feedback' });
  const close = el('button', { class: 'fbclose', type: 'button', 'aria-label': 'No thanks, close' }, '×');
  const body = el('div', { class: 'fbbody' });
  box.append(close, body);
  const send = (extra) => postFeedback({ playerId: s.playerId, arm: s.arm, days: played, version: CONFIG.version, ...extra });
  const finish = (msg) => { body.innerHTML = ''; body.append(el('p', { class: 'fbthanks' }, msg)); close.remove(); };

  body.append(el('h3', {}, "How's Gutfeel going?"));
  const opts = el('div', { class: 'fbopts' });
  for (const [value, label] of RATINGS) {
    const b = el('button', { type: 'button', class: 'fbopt' }, label);
    b.addEventListener('click', () => {
      setFlag('feedback', 'done');
      track('feedback_rated', { rating: value, days: played });
      send({ rating: value });
      body.innerHTML = '';
      body.append(el('h3', {}, 'Thank you!'));
      // the name vote: optional, one tap, one vote per player, in an order shuffled for each player
      let vote = null;
      const vq = el('div', { class: 'fbvote', role: 'group', 'aria-label': 'Which name do you like best? (optional)' });
      vq.append(el('p', { class: 'fbq' }, 'Which name do you like best? '), el('small', {}, '(optional)'));
      const names = el('div', { class: 'fbnames' });
      for (const n of seededShuffle(NAME_OPTIONS, s.playerId)) {
        const nb = el('button', { type: 'button', class: 'fbopt fbname', 'aria-pressed': 'false' }, n);
        nb.addEventListener('click', () => {
          if (vote) return;
          vote = n;
          setFlag('nameVote', n);
          track('name_voted', { name: n });
          send({ rating: value, name: n });
          names.querySelectorAll('button').forEach((x) => { x.disabled = true; x.setAttribute('aria-pressed', String(x === nb)); });
        });
        names.append(nb);
      }
      vq.append(names);
      const ta = el('textarea', { class: 'fbtext', rows: '3', maxlength: '1000', placeholder: 'Anything to add? (optional)', 'aria-label': 'Anything to add? (optional)' });
      const go = el('button', { type: 'button', class: 'btn dark fbsend' }, 'Send');
      go.addEventListener('click', () => {
        const comment = ta.value.trim();
        if (comment) send({ rating: value, comment, ...(vote ? { name: vote } : {}) });
        finish(comment ? 'Thanks. Andy reads every one.' : 'Thanks!');
      });
      body.append(vq, ta, go);
    });
    opts.append(b);
  }
  body.append(opts);
  close.addEventListener('click', () => { setFlag('feedback', 'done'); track('feedback_dismissed', { days: played }); box.remove(); feedbackNode = null; });
  feedbackNode = box; feedbackDate = date;
  return box;
}

// ---------- the books plug: on results and every page, never mid-game ----------
function bookFooter() {
  const a = el('a', { class: 'bookfoot', href: CONFIG.chartsUrl, target: '_blank', rel: 'noopener' });
  const covers = el('span', { class: 'covers' });
  [['big-book-of-dashboards', 'The Big Book of Dashboards'], ['dashboards-that-deliver', 'Dashboards That Deliver']]
    .forEach(([f, t]) => covers.append(el('img', { src: `img/${f}.jpg`, alt: t, width: 40, height: 40, loading: 'lazy' })));
  const txt = el('span', { class: 'bftext' });
  txt.append('Want to build charts? ', el('span', { class: 'bfcta' }, 'Click here.'));
  a.append(covers, txt);
  a.addEventListener('click', () => track('books_clicked', { from: location.hash || '#/' }));
  return a;
}

// ---------- science reward ----------
function maybeScienceReward() {
  const s = state();
  if (s.flags.scienceShown) return;
  if (Object.keys(s.results).length < CONFIG.scienceAfterDays) return;
  setFlag('scienceShown');
  const dlg = el('dialog', { class: 'modal' });
  dlg.innerHTML = `<h2>You've earned the secret</h2>
    <p>Ever noticed Sundays feel harder than Mondays? There's a reason, and it's been studied for decades.</p>`;
  const go = el('a', { class: 'btn primary', href: CONFIG.scienceUrl, target: '_blank', rel: 'noopener' }, 'Read the science behind the charts');
  const close = el('button', { class: 'btn ghost', type: 'button' }, 'Maybe later');
  close.addEventListener('click', () => dlg.close());
  go.addEventListener('click', () => track('science_opened'));
  dlg.append(go, close);
  document.body.append(dlg);
  dlg.showModal();
  track('science_unlocked');
}

// ---------- pages ----------
function page(title, back = true) {
  board?.destroy?.(); board = null;
  view.innerHTML = '';
  const h = el('div', { class: 'pagehead' });
  if (back) h.append(el('a', { href: '#/', class: 'iconbtn', 'aria-label': 'Back to today' }, '←'));
  h.append(el('h2', {}, title));
  view.append(h);
  return view;
}

function showStats() {
  const v = page('Your stats');
  const s = state();
  const res = Object.entries(s.results);
  const st = streaks(todayISO());
  const avg = res.length ? Math.round(res.reduce((a, [, r]) => a + r.score, 0) / res.length) : 0;
  const tiles = el('div', { class: 'tiles2' });
  tiles.innerHTML = `<div class="card dark"><small>Streak</small><div class="big">${st.current}</div><small>Best ever: ${st.best}</small></div>
    <div class="card"><small>Average gut</small><div class="big">${res.length ? avg + '%' : '–'}</div><small>${st.played} played</small></div>`;
  v.append(tiles);

  // Founding player / Beta tester, by the day they first played (js/badges.js)
  const badge = badgeFor(s.results);
  if (badge) {
    const b = el('div', { class: `card badge ${badge.kind}` });
    b.append(el('div', { class: 'bemoji', 'aria-hidden': 'true' }, badge.emoji));
    const t = el('div');
    t.append(el('h3', {}, badge.name), el('p', {}, badge.line),
      el('small', {}, `Playing since ${prettyDate(badge.since, { day: 'numeric', month: 'short', year: 'numeric' })}`));
    b.append(t);
    v.append(b);
  }

  const byType = el('div', { class: 'card' });
  byType.append(el('h3', {}, 'Your gut, by chart'));
  // every kind of day in the week, in week order (the colour ramp once it has been played); old pies only if played
  const LABEL = { bars: 'Bars', slopes: 'Then and now', circles: 'Circles', heat: 'Colour ramp', pies: 'Four pies', parts: 'Pie' };
  const playedType = (t) => res.some(([, r]) => r.type === t);
  ['bars', 'slopes', 'circles', 'heat', 'pies', 'parts'].filter((t) => !['heat', 'pies'].includes(t) || playedType(t)).forEach((t) => {
    const rs = res.filter(([, r]) => r.type === t).map(([, r]) => r.score);
    const a = rs.length ? Math.round(rs.reduce((x, y) => x + y, 0) / rs.length) : null;
    const row = el('div', { class: 'hbar' });
    row.append(el('span', { class: 'k' }, LABEL[t]));
    const track_ = el('span', { class: 'track' }); const fill = el('span', { class: `fill ${t}` });
    fill.style.width = (a ?? 0) + '%'; track_.append(fill);
    row.append(track_, el('span', { class: 'v' }, a == null ? '–' : a + '%'));
    byType.append(row);
  });
  v.append(byType);
}

function showArchive() {
  const v = page('Archive');
  const s = state();
  const today = todaysDate();
  const list = el('div', { class: 'archive' });
  const visible = index.filter((p) => CONFIG.previewAll || isTester() || p.date <= today).slice().reverse();
  visible.forEach((p) => {
    const r = s.results[p.date];
    const a = el('a', { class: 'card arow', href: `#/play/${p.date}` });
    const left = el('div');
    left.append(el('small', {}, `${prettyDate(p.date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${TYPE_NAME[p.type]} · #${String(p.number).padStart(3, '0')}`),
      el('div', { class: 'at' }, p.title));
    a.append(left, el('span', { class: r ? 'ascore' : 'aplay' }, r ? `${r.score}%` : 'Play'));
    list.append(a);
  });
  v.append(list);
  // while testing: wipe this browser's results so every puzzle can be played again
  if (CONFIG.previewAll || isTester()) {
    const clr = el('button', { type: 'button', class: 'btn ghost' }, 'Clear my results to play again');
    clr.addEventListener('click', () => { clearResults(); showArchive(); view.append(bookFooter()); });
    v.append(clr);
  }
  if (CONFIG.previewAll) v.append(el('p', { class: 'note' }, 'Testing mode: every puzzle is open. Set previewAll to false in js/config.js before launch.'));
  else if (isTester()) v.append(el('p', { class: 'note' }, 'Tester mode: every puzzle is open, including future ones. Turn it off in Settings.'));
}

// Tester mode only: pick a day and the switches, then open that puzzle in test mode.
function puzzleLauncher() {
  const card = el('div', { class: 'card admincard launcher' });
  card.append(el('h3', {}, 'Open a puzzle'));
  const field = (label, control) => { const l = el('label', { class: 'lfield' }); l.append(el('span', {}, label), control); return l; };
  const select = (opts, value) => {
    const s = el('select', {});
    for (const [v, t] of opts) { const o = el('option', { value: v }, t); if (v === value) o.selected = true; s.append(o); }
    return s;
  };
  const today = todaysDate();
  const day = select(index.map((p) => [p.date, `${prettyDate(p.date, { weekday: 'short' })} · #${String(p.number).padStart(3, '0')} · ${TYPE_NAME[p.type]} · ${p.title}`]), today);
  const given = select([['1', 'Biggest (normal)'], ['2', 'Second biggest'], ['3', 'Middle'], ['4', 'Second smallest'], ['5', 'Smallest'], ['random', 'Random']], '1');
  const colour = select([['', `Keep mine (${state().arm})`], ['blue', 'Blue'], ['orange', 'Orange']], '');
  const asToday = el('input', { type: 'checkbox' });
  const easy = el('input', { type: 'checkbox' });
  const fresh = el('input', { type: 'checkbox' });
  fresh.checked = true;
  const tick = (label, box) => { const l = el('label', { class: 'lcheck' }); l.append(box, el('span', {}, label)); return l; };
  const givenField = field('Given bar (bar days only)', given);
  const url = el('code', { class: 'lurl' });
  const build = () => {
    const p = index.find((x) => x.date === day.value);
    givenField.hidden = p.type !== 'bars';
    const q = new URLSearchParams({ test: '1' });
    if (p.type === 'bars' && given.value !== '1') q.set('given', given.value);
    if (colour.value) q.set('arm', colour.value);
    if (easy.checked) q.set('easy', '1');
    if (asToday.checked) q.set('date', day.value);
    return `${location.origin}${location.pathname}?${q}#/${asToday.checked ? '' : `play/${day.value}`}`;
  };
  const refresh = () => { url.textContent = build(); };
  [day, given, colour, asToday, easy, fresh].forEach((c) => c.addEventListener('change', refresh));
  const go = el('button', { type: 'button', class: 'btn primary' }, 'Open puzzle');
  go.addEventListener('click', () => {
    if (fresh.checked) clearResult(day.value);
    location.href = build();
  });
  const copy = el('button', { type: 'button', class: 'setlink setbtn' }, 'Copy link');
  const copied = el('span', { class: 'note', 'aria-live': 'polite' });
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(build()); copied.textContent = 'Copied.'; } catch { copied.textContent = 'Select the link above to copy it.'; }
  });
  card.append(field('Day', day), givenField, field('Colour (stays on in this browser)', colour),
    tick('Clear my result for that day first', fresh), tick('Pretend that day is today', asToday), tick('Easy mode (numbers shown)', easy),
    go, url, copy, copied);
  refresh();
  return card;
}

// Tester mode only: every puzzle, past and future, with its answers and a link to play it.
async function showAdmin() {
  const v = page('All puzzles');
  const today = todayISO();
  v.append(el('p', { class: 'note' }, `${index.length} puzzles, ${prettyDate(index[0].date)} to ${prettyDate(index.at(-1).date)}. Tester mode only.`));
  v.append(puzzleLauncher());
  // the name vote and feedback ratings so far, from the results service
  const tally = el('div', { class: 'card admincard' });
  tally.append(el('h3', {}, 'Name vote'), el('p', { class: 'note' }, 'Loading…'));
  v.append(tally);
  getVotes().then((t) => {
    tally.querySelector('.note').remove();
    if (!t) return tally.append(el('p', { class: 'note' }, 'Couldn\'t reach the results service.'));
    const ul = el('ul', { class: 'adminlist' });
    const total = t.names.reduce((a, r) => a + r.votes, 0);
    const count = (n) => t.names.find((r) => r.name === n)?.votes || 0;
    for (const n of [...NAME_OPTIONS].sort((a, b) => count(b) - count(a))) {
      const votes = count(n);
      ul.append(el('li', {}, `${n}: ${votes}${total ? ` (${Math.round((100 * votes) / total)}%)` : ''}`));
    }
    const rated = t.ratings.map((r) => `${(RATINGS.find(([k]) => k === r.rating) || [, r.rating])[1]} ${r.n}`).join(' · ');
    tally.append(ul, el('p', { class: 'note' }, `${total} vote${total === 1 ? '' : 's'}. Feedback: ${rated || 'none yet'}.`));
  });
  const puzzles = await Promise.all(index.map((p) => loadPuzzle(p.date)));
  const res = state().results;
  for (const p of puzzles) {
    const c = el('div', { class: `card admincard${p.date === today ? ' today' : ''}` });
    const when = `${prettyDate(p.date, { weekday: 'short' })} · #${String(p.number).padStart(3, '0')} · ${TYPE_NAME[p.type]}`;
    const head = el('div', { class: 'adminhead' });
    head.append(el('small', {}, when + (p.date === today ? ' · today' : p.date > today ? ' · future' : '')),
      el('a', { href: `#/play/${p.date}`, class: 'adminplay' }, res[p.date] ? `Played ${res[p.date].score}%` : 'Play'));
    c.append(head, el('h3', {}, p.title));
    const ul = el('ul', { class: 'adminlist' });
    const unit = p.unit && p.unit !== 'count' ? ` ${p.unit}` : '';
    if (p.type === 'bars' || p.type === 'circles' || p.type === 'heat') {
      if (p.anchor) ul.append(el('li', {}, `${p.anchor.name}: ${fmt(p.anchor.value, p.decimals)}${unit} (given)`));
      p.items.forEach((it) => ul.append(el('li', {}, `${it.name}: ${fmt(it.value, p.decimals)}${unit}`)));
    } else if (p.type === 'pies' || p.type === 'parts') {
      p.items.forEach((it) => ul.append(el('li', {}, `${it.name}: ${it.value}%`)));
      const rest = Math.round((100 - p.items.reduce((s, it) => s + it.value, 0)) * 10) / 10;
      if (p.type === 'parts' && rest > 0) ul.append(el('li', {}, `${p.otherName || 'Other'}: ${rest}%`));
    } else {
      p.items.forEach((it) => ul.append(el('li', {}, `${it.name}: ${fmt(it.then, p.decimals)} → ${fmt(it.value, p.decimals)}${unit} (${p.from} → ${p.to})`)));
    }
    c.append(ul);
    v.append(c);
  }
}

function showSettings() {
  const v = page('Settings');
  const s = state().settings;
  const seg = (label, help, key, opts) => {
    const row = el('div', { class: 'setrow' });
    const t = el('div'); t.append(el('div', { class: 'sl' }, label), el('div', { class: 'sh' }, help));
    const g = el('div', { class: 'seg', role: 'group', 'aria-label': label });
    opts.forEach(([val, name]) => {
      const b = el('button', { type: 'button', 'aria-pressed': String(s[key] === val) }, name);
      b.addEventListener('click', () => { setSetting(key, val); showSettings(); });
      g.append(b);
    });
    row.append(t, g);
    return row;
  };
  const tog = (label, help, key) => {
    const row = el('label', { class: 'setrow' });
    const t = el('div'); t.append(el('div', { class: 'sl' }, label), el('div', { class: 'sh' }, help));
    const c = el('input', { type: 'checkbox' });
    c.checked = !!s[key];
    c.addEventListener('change', () => setSetting(key, c.checked));
    row.append(t, c);
    return row;
  };
  const card = el('div', { class: 'card setcard' });
  card.append(
    seg('Dragging hand', 'Puts your guess number on the other side of the handle', 'hand', [['left', 'Left'], ['right', 'Right']]),
    seg('Reveal speed', 'How fast the answers land', 'speed', [['calm', 'Calm'], ['quick', 'Quick']]),
    seg('Units', 'Metric, or US feet, miles and pounds', 'units', [['metric', 'Metric'], ['us', 'US']]),
    tog('Tap to skip the reveal', 'Tap the chart to jump to the result', 'skip'),
    tog('Reduce motion', 'Show answers without animation', 'reduce'),
    tog('Easy mode', 'Show the numbers while you guess. Your shared result says Easy', 'easy'),
  );
  v.append(card);
  // US units: say what changes, and that temperatures stay in °C
  if (s.units === 'us') v.append(el('p', { class: 'note setnote' },
    "You'll see feet, miles, square miles and pounds instead of metres, kilometres, square kilometres and kilograms. "
    + 'Temperature questions will always appear in °C (this ensures all axes start at zero).'));
  const tips = el('div', { class: 'card setcard' });
  const rb = el('button', { type: 'button', class: 'setlink setbtn' }, 'Reset tutorial tips');
  const done = el('div', { class: 'sh', 'aria-live': 'polite' });
  rb.addEventListener('click', () => { resetTips(); done.textContent = 'Done. The tips will show again on your next puzzle of each kind.'; });
  tips.append(rb, done);
  v.append(tipCard('settings'), tips);
  if (isTester()) {
    const t = el('div', { class: 'card setcard' });
    const note = el('div', { class: 'sh', 'aria-live': 'polite' });
    const clear = el('button', { type: 'button', class: 'setlink setbtn' }, 'Clear all my results');
    clear.addEventListener('click', () => { clearResults(); note.textContent = 'Cleared. Every puzzle can be played again.'; });
    const leave = el('button', { type: 'button', class: 'setlink setbtn' }, 'Leave tester mode');
    leave.addEventListener('click', () => { setFlag('tester', false); showSettings(); });
    const admin = el('a', { href: '#/admin', class: 'setlink' }, 'All puzzles and answers');
    const wipe = el('a', { href: '?reset=1', class: 'setlink' }, 'Reset everything (results, streaks, tips)');
    t.append(el('div', { class: 'sl tester' }, 'Tester mode is on'), admin, wipe, clear, leave, note);
    v.append(t);
  }
  const links = el('div', { class: 'card setcard' });
  links.append(el('a', { href: '#/how', class: 'setlink' }, 'How to play'), el('a', { href: '#/support', class: 'setlink' }, 'Support, feedback and sources'));
  v.append(links);
}

function showHow() {
  const v = page('How to play');
  const c = el('div', { class: 'card prose' });
  c.innerHTML = `<p><b>A new chart every day.</b> Most days one number is given. Size the others against it by dragging.</p>
    <p>The week gets harder as it goes.</p>
    <p><b>Monday: bars.</b> The biggest bar is given. Drag each of the others to the length you think is right.</p>
    <p><b>Tuesday: bars.</b> A smaller bar is given, so some bars will be longer than it.</p>
    <p><b>Wednesday: bars.</b> No bar is given: judge them against the number at the end of the axis.</p>
    <p><b>Thursday: then and now.</b> The earlier year is given. Drag each later point up or down.</p>
    <p><b>Friday: circles.</b> The biggest circle is given. Drag each of the others to size it, by area.</p>
    <p><b>Saturday: colour ramp.</b> The darkest cell is given. Slide along each of the others to set its colour: the further right, the darker and the bigger.</p>
    <p><b>Sunday: one pie.</b> Drag the dots round the edge to share it out between the slices.</p>
    <p>Then press <b>Am I right?</b> and watch each answer land, one at a time.</p>
    <h3>Scoring</h3>
    <p>Every answer scores out of 100%. Your day's score is the average of them all.</p>
    <p class="sc-explore"><a href="scoringexplored/">Try the scoring for yourself →</a></p>
    <h4 class="sc-h">Bars: how big is the gap?</h4>
    <p>Too long: you have up to twice the answer's length to lose points in. Too short: down to nothing, so an empty bar scores 0%. Half and double both score 50%.</p>
    <svg class="sc-fig" viewBox="0 0 310 92" role="img" aria-label="The answer is 40. A guess of 80, double, scores 50%. A guess of 20, half, also scores 50%.">
      <text class="sc-lab" x="54" y="20" text-anchor="end">Answer</text><rect class="sc-true" x="60" y="6" width="100" height="20" rx="4"/><text class="sc-num" x="166" y="21">40</text>
      <text class="sc-lab" x="54" y="51" text-anchor="end">Double</text><rect class="sc-guess" x="60" y="37" width="200" height="20" rx="4"/><text class="sc-pct" x="266" y="52">50%</text>
      <text class="sc-lab" x="54" y="82" text-anchor="end">Half</text><rect class="sc-guess" x="60" y="68" width="50" height="20" rx="4"/><text class="sc-pct" x="116" y="83">50%</text>
      <line class="sc-mark" x1="160" y1="2" x2="160" y2="90"/>
    </svg>
    <div class="sc-scale" aria-label="Bars: spot on 100%, a quarter too long 88%, a quarter too short 75%, three times the answer 0%, an empty bar 0%"><span><b>Spot on</b>100%</span><span><b>¼ long</b>88%</span><span><b>¼ short</b>75%</span><span><b>×3</b>0%</span><span><b>Empty</b>0%</span></div>
    <h4 class="sc-h">Circles and colour ramp: how many times out?</h4>
    <p>Half and double are equally wrong. Circles count by area, the colour ramp by the number it stands for.</p>
    <div class="sc-scale" aria-label="Times out and the score: spot on 100%, 1.5 times 71%, 2 times 50%, 3 times 21%, 4 times 0%"><span><b>Spot on</b>100%</span><span><b>×1.5</b>71%</span><span><b>×2</b>50%</span><span><b>×3</b>21%</span><span><b>×4</b>0%</span></div>
    <h4 class="sc-h">Pies: percentage points</h4>
    <p>You lose 4% for every point you're out, so 25 points or more out scores nothing.</p>
    <svg class="sc-fig" viewBox="0 0 310 100" role="img" aria-label="The slice is 30%. A guess of 35% is 5 points out and scores 80%.">
      <circle class="sc-bg" cx="50" cy="50" r="45"/>
      <path class="sc-guess" d="M50 50L50 5A45 45 0 0 1 86.4 76.5Z"/>
      <line class="sc-edge" x1="50" y1="50" x2="92.8" y2="63.9"/>
      <text class="sc-lab" x="114" y="34">Answer <tspan class="sc-num">30%</tspan></text>
      <text class="sc-lab" x="114" y="56">Your guess <tspan class="sc-num">35%</tspan></text>
      <text class="sc-lab" x="114" y="78">5 points out <tspan class="sc-pct">80%</tspan></text>
    </svg>
    <h4 class="sc-h">Then and now: how far up or down?</h4>
    <p>Measured against the height of the chart: a third of the way up it scores nothing.</p>
    <svg class="sc-fig" viewBox="0 0 310 104" role="img" aria-label="On a chart from 0 to 90 the answer is 60. A guess of 70 is 10 out and scores 67%.">
      <line class="sc-axis" x1="24" y1="7" x2="24" y2="97"/><text class="sc-tick" x="18" y="11" text-anchor="end">90</text><text class="sc-tick" x="18" y="100" text-anchor="end">0</text>
      <line class="sc-grid" x1="24" y1="97" x2="134" y2="97"/>
      <line class="sc-gline" x1="34" y1="57" x2="124" y2="27"/>
      <circle class="sc-dot" cx="34" cy="57" r="5"/>
      <circle class="sc-ring" cx="124" cy="37" r="6"/>
      <circle class="sc-knob" cx="124" cy="27" r="6"/>
      <text class="sc-lab" x="152" y="36">Answer <tspan class="sc-num">60</tspan></text>
      <text class="sc-lab" x="152" y="58">Your guess <tspan class="sc-num">70</tspan></text>
      <text class="sc-lab" x="152" y="80">10 out of 90 <tspan class="sc-pct">67%</tspan></text>
    </svg>
    <h4 class="sc-h">The faces</h4>
    <div class="sc-faces"><span>🤩<b>90+</b></span><span>😎<b>75+</b></span><span>🙂<b>60+</b></span><span>😐<b>45+</b></span><span>😬<b>30+</b></span><span>😡<b>&lt;30</b></span></div>
    <p>Play every day to build a streak. Old puzzles in the archive are there for fun, but don't count towards it.</p>`;
  v.append(c);
  const play = el('a', { class: 'btn primary playnow', href: '#/' }, 'Play now');
  v.append(play);
}

// The tip jar card, on Support and Settings. `from` says which page a tap came from.
function tipCard(from) {
  const tip = el('div', { class: 'card prose' });
  tip.innerHTML = `<h3>Buy us a slice</h3><p>Gutfeel is free and has no ads. If you enjoy it, a small tip keeps the questions coming.</p>`;
  if (CONFIG.tipUrl) {
    const a = el('a', { class: 'btn primary', href: CONFIG.tipUrl, target: '_blank', rel: 'noopener' }, 'Leave a tip');
    a.addEventListener('click', () => track('tip_clicked', { from }));
    tip.append(a);
  } else tip.append(el('p', { class: 'note' }, 'The tip jar opens soon.'));
  return tip;
}

function showSupport() {
  const v = page('Support');
  const tip = tipCard('support');
  const contact = el('div', { class: 'card prose' });
  contact.innerHTML = `<h3>Feedback and corrections</h3><p>Found a wrong number, have an idea for a question, or just want to say hello? Every puzzle lists its sources under its result.</p>`;
  if (CONFIG.contactEmail) {
    const p = el('p');
    p.append('Email ', el('a', { href: `mailto:${CONFIG.contactEmail}` }, CONFIG.contactEmail));
    contact.append(p);
  } else contact.append(el('p', { class: 'note' }, 'A contact address is coming soon.'));
  const priv = el('div', { class: 'card prose' });
  priv.innerHTML = `<h3>Your data</h3><p>No accounts. Your results stay on this device. If results sharing is switched on, only your scores and guesses, whether Easy was on, the game version, how long you took and a random anonymous id are sent, to work out how you compare with other players and which charts are hardest. The game also notes, against the same anonymous id, when a puzzle is opened, finished or shared and the link you first arrived by, so we can see what people enjoy. No cookies, no advertising, nothing that says who you are. If you answer "How's Gutfeel going?", your answer and any comment are kept with the same anonymous id.</p>`;
  v.append(tip, contact, priv);
  v.append(el('p', { class: 'note version' }, `Gutfeel v${CONFIG.version}${CONFIG.prerelease ? ' (pre-release)' : ''}, ${CONFIG.released}`));
}

// ---------- router ----------
async function route() {
  activeRun?.skip();
  const h = location.hash.replace(/^#\/?/, '');
  const [name, arg] = h.split('/');
  window.scrollTo(0, 0);
  try {
    if (name === 'stats') showStats();
    else if (name === 'archive') showArchive();
    else if (name === 'settings') showSettings();
    else if (name === 'how') showHow();
    else if (name === 'support') showSupport();
    else if (name === 'admin' && isTester()) await showAdmin();
    else if (name === 'play' && arg) await showGame(arg);
    else await showGame(todaysDate());
    if (board === null) view.append(bookFooter());
  } catch (e) {
    view.innerHTML = '';
    view.append(el('div', { class: 'card prose' }, `Something went wrong loading this puzzle. ${e.message}`));
  }
}

async function start() {
  if (MOVING) return;   // on the old address: on our way to the new one
  if (ARRIVING) await takeMoved();
  await loadIndex();
  const s = state();
  // a first visit goes straight to the puzzle: the first-play hint and drag hand do the explaining
  if (!s.flags.onboarded) setFlag('onboarded');
  else if (s.flags.lastSeen && s.flags.lastSeen !== todayISO()) track('returned');
  setFlag('lastSeen', todayISO());
  window.addEventListener('hashchange', route);
  route();
  // Phones keep tabs alive for days. A tab left open on yesterday's finished puzzle would come back
  // still showing it, looking as if today had already been played: when the page comes back on a
  // new day, reload the list of puzzles and show today's. A reveal in progress is left alone.
  let day = todayISO();
  const newDay = async () => {
    if (document.visibilityState !== 'visible' || todayISO() === day || activeRun) return;
    const was = day;
    day = todayISO();
    setFlag('lastSeen', day);
    track('returned');
    await loadIndex();
    const h = location.hash.replace(/^#\/?/, '');
    if (h === `play/${was}`) location.hash = '#/'; else route();   // yesterday's own link goes to today
  };
  document.addEventListener('visibilitychange', newDay);
  window.addEventListener('pageshow', newDay);
  window.addEventListener('focus', newDay);
}
start();
