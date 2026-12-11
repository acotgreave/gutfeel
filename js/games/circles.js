// Circles: the biggest circle is given (black, with its number); drag the other four to size, by area.
// Same question shape as bars (one given, four answers) and scored the same way, on the ratio.
// Reveal per circle: your guess stays as a dashed ring, the circle grows or shrinks to its true size.
import { el, svgEl, clamp, fmt, halfStart } from '../util.js';
import { scoreBar } from '../score.js';

const W = 360, RG = 62, TOP = 160, CELL_W = 180, CELL_H = 158;
const H = TOP + 2 * CELL_H + 10;

export function createCircles(root, puzzle, { easy = false } = {}) {
  const dec = puzzle.decimals || 0;
  const given = puzzle.anchor.value;
  const rOf = (v) => RG * Math.sqrt(Math.max(v, 0) / given);
  const vOf = (r) => given * (r / RG) ** 2;
  const max = given * 1.3;                 // you can guess a little bigger than the given circle
  const start = halfStart(given);
  const items = puzzle.items.map((it, i) => ({
    ...it, i, guess: start, shown: start, stage: 0,
    cx: CELL_W * (i % 2) + CELL_W / 2, cy: TOP + CELL_H * Math.floor(i / 2) + 66,
  }));
  let locked = false;
  const rafs = new Set();

  root.innerHTML = '';
  const card = el('section', { class: 'card circcard', 'aria-label': 'Circles' });
  const svg = svgEl('svg', { class: 'circles', viewBox: `0 0 ${W} ${H}` });
  // the given circle, top centre
  svgEl('circle', { class: 'cc-given', cx: W / 2, cy: 72, r: RG }, svg);
  const gv = svgEl('text', { class: 'cc-givenval', x: W / 2, y: 78, 'text-anchor': 'middle' }, svg);
  gv.textContent = fmt(given, dec);
  const gn = svgEl('text', { class: 'cc-name', x: W / 2, y: 72 + RG + 16, 'text-anchor': 'middle' }, svg);
  gn.textContent = puzzle.anchor.name;

  const views = items.map((it) => {
    const g = svgEl('g', {}, svg);
    const hit = svgEl('rect', { class: 'cc-hit', x: it.cx - CELL_W / 2, y: it.cy - 66, width: CELL_W, height: CELL_H - 6 }, g);
    const truth = svgEl('circle', { class: 'cc-truth', cx: it.cx, cy: it.cy }, g);
    const disc = svgEl('circle', { class: 'cc-disc', cx: it.cx, cy: it.cy }, g);
    const ring = svgEl('circle', { class: 'cc-ring', cx: it.cx, cy: it.cy }, g);
    const handle = svgEl('circle', { class: 'cc-handle', r: 8, tabindex: 0, role: 'slider', 'aria-label': `${it.name}: your guess` }, g);
    const name = svgEl('text', { class: 'cc-name', x: it.cx, y: it.cy + RG + 18, 'text-anchor': 'middle' }, g);
    name.textContent = it.name;
    const val = svgEl('text', { class: 'cc-val', x: it.cx, y: it.cy + RG + 33, 'text-anchor': 'middle' }, g);
    const setFrom = (e) => {
      const r = svg.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * W - it.cx, y = ((e.clientY - r.top) / r.height) * H - it.cy;
      it.guess = it.shown = clamp(vOf(Math.hypot(x, y)), given / 200, max);
      draw();
    };
    hit.addEventListener('pointerdown', (e) => { if (locked) return; hit.setPointerCapture(e.pointerId); setFrom(e); });
    hit.addEventListener('pointermove', (e) => { if (!locked && hit.hasPointerCapture(e.pointerId)) setFrom(e); });
    handle.addEventListener('keydown', (e) => {
      if (locked) return;
      const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      it.guess = it.shown = clamp(vOf(rOf(it.guess) + d), given / 200, max);
      draw();
    });
    return { disc, ring, truth, handle, val };
  });
  card.append(svg);
  root.append(card);

  function draw() {
    items.forEach((it, k) => {
      const v = views[k];
      const r = rOf(it.shown);
      v.disc.setAttribute('r', r.toFixed(2));
      v.ring.setAttribute('r', rOf(it.guess).toFixed(2));
      v.ring.style.opacity = it.stage >= 1 ? 1 : 0;
      v.truth.setAttribute('r', rOf(it.value).toFixed(2));
      v.truth.style.opacity = it.stage >= 4 ? 1 : 0;
      v.handle.setAttribute('cx', (it.cx + rOf(it.guess)).toFixed(2));
      v.handle.setAttribute('cy', it.cy);
      v.handle.style.display = locked ? 'none' : '';
      v.handle.setAttribute('aria-valuenow', Math.round(it.guess));
      const g = fmt(it.guess, dec);
      v.val.textContent = it.stage >= 4 ? `${fmt(it.value, dec)} · you ${g}` : easy || it.stage >= 1 ? g : '';
    });
    svg.classList.toggle('done', locked);
  }
  function tween(it, ms) {
    return new Promise((resolve) => {
      const from = it.shown, t0 = performance.now(), ease = (t) => 1 - Math.pow(1 - t, 3);
      const step = (now) => {
        const t = ms <= 0 ? 1 : Math.min(1, (now - t0) / ms);
        it.shown = from + (it.value - from) * ease(t);
        draw();
        if (t < 1) { const id = requestAnimationFrame(step); rafs.add(id); } else resolve();
      };
      rafs.add(requestAnimationFrame(step));
    });
  }

  draw();
  return {
    guesses: () => items.map((it) => it.guess),
    values: () => items.map((it) => it.value),
    setGuesses(g) { items.forEach((it, k) => { it.guess = it.shown = g[k]; }); draw(); },
    scores: () => items.map((it) => scoreBar(it.guess, it.value)),
    order: () => items.map((it) => it.i),   // reading order on screen: left to right, then down
    async reveal(run) {
      locked = true; draw();
      for (const it of items) {
        await run.wait('mark'); it.stage = 1; draw();
        await run.wait('move'); it.stage = 3; await Promise.race([tween(it, run.dur('land')), run.skipped()]);
        it.stage = 4; it.shown = it.value; draw();
        await run.wait('gap');
      }
    },
    finish() { locked = true; rafs.forEach(cancelAnimationFrame); items.forEach((it) => { it.stage = 4; it.shown = it.value; }); draw(); },
    destroy() { rafs.forEach(cancelAnimationFrame); },
  };
}
