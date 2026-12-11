// Bars: one given bar and four to drag, or (no-given days) five to drag. Reveal: guess mark, bar moves, then the truth line and number; then sort.
import { el, fmt, clamp, niceMax, halfStart, seededShuffle } from '../util.js';
import { barScorer } from '../score.js';

const ROW = 46, LABEL_W = 78;

export function createBars(root, puzzle, { lefty = false, easy = false } = {}) {
  const dec = puzzle.decimals || 0;
  // the given bar can be any of the five: the axis fits the largest bar, whichever it is
  const anchor = puzzle.anchor || null;
  const largest = Math.max(...(anchor ? [anchor.value] : []), ...puzzle.items.map((it) => it.value));
  const { max, step: tickStep } = niceMax(largest);
  const stepVal = dec ? Math.pow(10, -dec) : Math.max(1, Math.pow(10, Math.floor(Math.log10(max)) - 2));
  const start = anchor ? halfStart(largest) : halfStart(max);   // with no given bar, half the axis: no clue to the largest
  const pct = (v) => (v / max) * 100;
  // no number scale: players judge length against the given bar, and the one axis mark is the given number.
  // With no given bar, the one mark is the round number at the end of the axis.
  const mark = anchor ? anchor.value : max;
  const top = anchor ? 1 : 0;   // rows below the given bar

  // final order: largest first; guessing order: shuffled by date, never already sorted
  const ranked = puzzle.items.map((it, i) => ({ ...it, i })).sort((a, b) => b.value - a.value);
  let shuffled = seededShuffle(ranked, puzzle.date);
  if (shuffled.every((it, k) => it === ranked[k])) shuffled = [ranked[1], ranked[3], ranked[0], ranked[2]];
  const items = puzzle.items.map((it, i) => ({
    ...it, i, guess: start,
    rank: ranked.findIndex((r) => r.i === i),
    shuf: shuffled.findIndex((r) => r.i === i),
    stage: 0,   // 0 none, 1 guess marked, 3 moving, 4 landed (truth line and number)
  }));
  const givenRank = anchor ? puzzle.items.filter((it) => it.value > anchor.value).length : Infinity;   // its place once sorted
  let locked = false, sorted = false;

  root.innerHTML = '';
  const card = el('section', { class: 'card chartcard', 'aria-label': 'Bar chart' });
  const unitName = `${puzzle.unit[0].toUpperCase()}${puzzle.unit.slice(1)}`;
  // the unit sits above the given value (where the eye is), and again on the axis at zero
  card.append(el('div', { class: 'axisname' }, unitName));
  const chart = el('div', { class: 'bars' });
  chart.style.height = (items.length + top) * ROW + 'px';
  const grid = el('div', { class: 'gridlayer' });
  const marks = [];   // easy mode: the full number scale; otherwise just the one round mark
  if (easy) for (let t = 0; t <= max + 1e-9; t += tickStep) marks.push(t); else marks.push(mark);
  for (const t of marks) { const g = el('div', { class: 'gl' }); g.style.left = pct(t) + '%'; grid.append(g); }
  chart.append(grid);

  const given = el('div', { class: 'brow' });
  given.style.top = '0px';
  given.innerHTML = `<div class="blab"></div><div class="bplot"><div class="bar given"><div class="givenlab"></div></div></div>`;
  if (anchor) {
    given.querySelector('.blab').textContent = anchor.name;
    given.querySelector('.bar').style.width = pct(anchor.value) + '%';
    given.querySelector('.givenlab').textContent = fmt(anchor.value, dec);
    chart.append(given);
  }
  const givenBar = given.querySelector('.bar'), givenLab = given.querySelector('.givenlab');

  const rows = items.map((it) => {
    const r = el('div', { class: 'brow' });
    r.innerHTML = `<div class="blab"></div><div class="bplot live" tabindex="0" role="slider"><div class="bar"></div><div class="gdash"></div><div class="aline"></div><div class="aval"></div><div class="handle"></div><div class="gval"></div></div>`;
    r.querySelector('.blab').textContent = it.name;
    const plot = r.querySelector('.bplot');
    plot.setAttribute('aria-label', `${it.name}, your guess in ${puzzle.unit}`);
    plot.setAttribute('aria-valuemin', 0);
    plot.setAttribute('aria-valuemax', max);
    const setFromX = (x) => {
      const box = plot.getBoundingClientRect();
      const v = clamp(((x - box.left) / box.width) * max, 0, max);
      it.guess = Math.round(v / stepVal) * stepVal;
      draw();
    };
    plot.addEventListener('pointerdown', (e) => { if (locked) return; plot.setPointerCapture(e.pointerId); setFromX(e.clientX); });
    plot.addEventListener('pointermove', (e) => { if (!locked && plot.hasPointerCapture(e.pointerId)) setFromX(e.clientX); });
    plot.addEventListener('keydown', (e) => {
      if (locked) return;
      const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      it.guess = clamp(it.guess + d * Math.max(stepVal, tickStep / 20), 0, max);
      draw();
    });
    chart.append(r);
    return { r, plot, bar: r.querySelector('.bar'), handle: r.querySelector('.handle'), gval: r.querySelector('.gval'),
      aline: r.querySelector('.aline'), aval: r.querySelector('.aval'), gdash: r.querySelector('.gdash') };
  });
  card.append(chart);

  const ticks = el('div', { class: 'ticks' });
  ticks.innerHTML = '<div class="sp"></div><div class="tk"></div>';
  const tk = ticks.querySelector('.tk');
  tk.append(el('span', { class: 'unit' }, unitName));
  for (const t of marks) {
    if (t === 0) continue;   // the unit label stands at zero
    const s = el('span', { class: easy ? '' : 'givenmark' }, fmt(t, easy || !anchor ? (t % 1 ? dec || 1 : 0) : dec));
    s.style.left = pct(t) + '%';
    if (t >= max - 1e-9) s.style.transform = 'translateX(-100%)';
    tk.append(s);
  }
  const unitTick = tk.querySelector('.unit'), givenTick = tk.querySelector('.givenmark');
  card.append(ticks);
  root.append(card);

  function placeLabels(e, it) {
    const W = e.plot.clientWidth;
    if (!W) return;
    const gx = (it.guess / max) * W, ax = (it.value / max) * W;
    const lw = e.gval.offsetWidth, aw = e.aval.offsetWidth;
    e.gval.classList.toggle('above', locked);
    if (!locked) {
      // while dragging (easy mode): beside the handle, on the reading side
      const right = gx + 14, left = gx - 14 - lw;
      const fits = (x) => x >= 0 && x + lw <= W;
      const [first, second] = lefty ? [left, right] : [right, left];
      const x = fits(first) ? first : fits(second) ? second : clamp(right, 0, W - lw);
      e.gval.style.left = x + 'px';
      e.gval.classList.toggle('onbar', x + lw / 2 < gx);
      e.aval.style.left = clamp(ax - aw / 2, 0, W - aw) + 'px';
      return;
    }
    // after "Am I right?": both numbers sit above the bar, each tied to its own line.
    // The left-hand line's number ends at its line; the right-hand line's number starts at its line.
    e.gval.classList.remove('onbar');
    let g, a;
    if (it.stage < 4) {
      g = clamp(gx - lw / 2, 0, W - lw);
      a = clamp(ax - aw / 2, 0, W - aw);
    } else if (gx <= ax) {
      g = clamp(gx - lw + 1, 0, W - lw);
      a = clamp(ax - 1, 0, W - aw);
      if (g + lw + 6 > a) a = Math.min(W - aw, g + lw + 6);   // squeezed at the left edge: nudge the actual along
    } else {
      a = clamp(ax - aw + 1, 0, W - aw);
      g = clamp(gx - 1, 0, W - lw);
      if (a + aw + 6 > g) g = Math.min(W - lw, a + aw + 6);
    }
    e.gval.style.left = g + 'px';
    e.aval.style.left = a + 'px';
  }

  function draw() {
    // the given bar sits on top while you play; once sorted it takes its place by size
    given.style.top = (sorted ? givenRank : 0) * ROW + 'px';
    // its number goes inside the bar in white when it fits, otherwise just past the end in black
    if (anchor) givenLab.classList.toggle('outside', givenLab.offsetWidth + 16 > givenBar.offsetWidth);
    // a small given value puts its axis label near zero: drop the unit there (it is also above the chart)
    if (unitTick && givenTick) unitTick.style.visibility = givenTick.offsetLeft - givenTick.offsetWidth / 2 < unitTick.offsetWidth + 8 ? 'hidden' : '';
    items.forEach((it, k) => {
      const e = rows[k];
      const rank = it.rank + (it.rank >= givenRank ? 1 : 0);
      e.r.style.top = (sorted ? rank : top + it.shuf) * ROW + 'px';
      e.bar.style.width = pct(it.stage >= 3 ? it.value : it.guess) + '%';
      e.bar.classList.toggle('animate', locked);
      e.handle.style.left = pct(it.guess) + '%';
      e.handle.hidden = locked;
      const first = it.shuf === 0 && !sorted;   // the first reveal says which number is which, until the rows sort
      e.gval.textContent = fmt(it.guess, dec) + (first ? ' (your answer)' : '');
      e.gval.style.visibility = easy || it.stage >= 1 ? '' : 'hidden';   // your number appears as this bar's reveal starts
      e.gdash.style.left = pct(it.guess) + '%';
      e.gdash.style.opacity = it.stage >= 1 ? 1 : 0;
      e.gdash.classList.toggle('inside', it.stage >= 3 && it.guess < it.value);
      e.aline.style.left = pct(it.value) + '%';
      e.aline.style.opacity = it.stage >= 4 ? 1 : 0;
      e.aval.textContent = fmt(it.value, dec) + (first ? ' (actual)' : '');
      e.aval.style.opacity = it.stage >= 4 ? 1 : 0;
      e.plot.classList.toggle('live', !locked);
      e.plot.setAttribute('aria-valuenow', it.guess);
      e.plot.setAttribute('aria-valuetext', `${fmt(it.guess, dec)} ${puzzle.unit}` + (it.stage >= 4 ? `, actual ${fmt(it.value, dec)}` : ''));
      placeLabels(e, it);
    });
  }

  const ro = new ResizeObserver(draw);
  ro.observe(chart);
  draw();

  return {
    guesses: () => items.map((it) => it.guess),
    values: () => items.map((it) => it.value),
    setGuesses(g) { items.forEach((it, k) => { it.guess = g[k]; }); draw(); },
    scores: () => items.map((it) => barScorer(puzzle.date)(it.guess, it.value)),
    // the order the share rows follow: largest first
    order: () => ranked.map((r) => r.i),
    async reveal(run) {
      locked = true; draw();
      const order = items.slice().sort((a, b) => a.shuf - b.shuf);
      for (const it of order) {
        await run.wait('mark'); it.stage = 1; draw();
        await run.wait('move'); it.stage = 3; draw();
        await run.wait('land'); it.stage = 4; draw();
        await run.wait('gap');
      }
      sorted = true; draw();
      await run.wait('sort');
    },
    finish() { locked = true; sorted = true; items.forEach((it) => { it.stage = 4; }); draw(); },
    destroy() { ro.disconnect(); },
  };
}
