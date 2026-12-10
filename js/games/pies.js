// Pies: four questions, one slice each. Reveal per pie: guess mark, slice sweeps, then the truth line and number.
import { el, svgEl, clamp } from '../util.js';
import { scorePie } from '../score.js';

const C = 70, R = 54;
const pt = (p, r = R) => { const a = (p / 100) * 2 * Math.PI; return [C + r * Math.sin(a), C - r * Math.cos(a)]; };
function arc(p) {
  if (p <= 0) return '';
  if (p >= 100) return `M${C} ${C - R}A${R} ${R} 0 1 1 ${C - 0.01} ${C - R}Z`;
  const [x, y] = pt(p);
  return `M${C} ${C}L${C} ${C - R}A${R} ${R} 0 ${p > 50 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}Z`;
}

export function createPies(root, puzzle, { easy = false } = {}) {
  const items = puzzle.items.map((it, i) => ({ ...it, i, guess: 50, shown: 50, stage: 0 }));
  let locked = false;
  const rafs = new Set();

  root.innerHTML = '';
  const grid = el('section', { class: 'piegrid', 'aria-label': 'Four pie questions' });
  const views = items.map((it) => {
    const card = el('div', { class: 'card piecard' });
    card.append(el('div', { class: 'pietitle' }, it.name));
    const svg = svgEl('svg', { class: 'pie', viewBox: '0 0 140 140', role: 'slider', tabindex: 0,
      'aria-label': `${it.name}: your guess in percent`, 'aria-valuemin': 0, 'aria-valuemax': 100 });
    svgEl('circle', { cx: C, cy: C, r: R, class: 'pie-bg' }, svg);
    const slice = svgEl('path', { class: 'pie-slice' }, svg);
    const tg = svgEl('g', { class: 'pie-ticks' }, svg);
    [0, 25, 50, 75].forEach((q) => { const [x1, y1] = pt(q, R + 4), [x2, y2] = pt(q, R + 9); svgEl('line', { x1, y1, x2, y2 }, tg); });
    const gdash = svgEl('line', { class: 'pie-gdash fade', x1: C, y1: C }, svg);
    const tline = svgEl('line', { class: 'pie-tline fade', x1: C, y1: C }, svg);
    const handle = svgEl('circle', { class: 'pie-handle', r: 8 }, svg);
    card.append(svg);
    const read = el('div', { class: 'pieread' });
    const g = el('span', { class: 'pg' }), t = el('span', { class: 'pt fade' });
    read.append(g, t);
    card.append(read);
    card.title = it.subtitle;
    const sub = el('div', { class: 'piesub' }, it.subtitle);
    card.append(sub);

    const fromEvent = (e) => {
      const b = svg.getBoundingClientRect();
      const x = ((e.clientX - b.left) / b.width) * 140 - C, y = ((e.clientY - b.top) / b.height) * 140 - C;
      let a = Math.atan2(x, -y); if (a < 0) a += 2 * Math.PI;
      return Math.round((a / (2 * Math.PI)) * 100);
    };
    const set = (v) => {
      if (Math.abs(v - it.guess) > 50) v = it.guess > 50 ? 100 : 0;   // no wrapping past 0 or 100
      it.guess = it.shown = clamp(v, 0, 100);
      draw();
    };
    svg.addEventListener('pointerdown', (e) => { if (locked) return; svg.setPointerCapture(e.pointerId); set(fromEvent(e)); });
    svg.addEventListener('pointermove', (e) => { if (!locked && svg.hasPointerCapture(e.pointerId)) set(fromEvent(e)); });
    svg.addEventListener('keydown', (e) => {
      if (locked) return;
      const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      it.guess = it.shown = clamp(it.guess + d, 0, 100);
      draw();
    });
    grid.append(card);
    return { svg, slice, gdash, tline, handle, g, t };
  });
  root.append(grid);

  function draw() {
    items.forEach((it, k) => {
      const v = views[k];
      v.slice.setAttribute('d', arc(it.shown));
      const [hx, hy] = pt(it.guess);
      v.handle.setAttribute('cx', hx); v.handle.setAttribute('cy', hy);
      v.handle.style.display = locked ? 'none' : '';
      const [gx, gy] = pt(it.guess);
      v.gdash.setAttribute('x2', gx); v.gdash.setAttribute('y2', gy);
      v.gdash.style.opacity = it.stage >= 1 ? 1 : 0;
      v.gdash.classList.toggle('inside', it.stage >= 3 && it.guess < it.value);
      const [tx, ty] = pt(it.value);
      v.tline.setAttribute('x2', tx); v.tline.setAttribute('y2', ty);
      v.tline.style.opacity = it.stage >= 4 ? 1 : 0;
      v.g.textContent = `${it.guess}%`;
      v.g.style.visibility = easy || it.stage >= 1 ? '' : 'hidden';   // your number appears as this pie's reveal starts
      v.t.textContent = `→ ${it.value}%`;
      v.t.style.opacity = it.stage >= 4 ? 1 : 0;
      v.svg.classList.toggle('done', locked);
      v.svg.setAttribute('aria-valuenow', it.guess);
      v.svg.setAttribute('aria-valuetext', `${it.guess} percent` + (it.stage >= 4 ? `, actual ${it.value} percent` : ''));
    });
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
    scores: () => items.map((it) => scorePie(it.guess, it.value)),
    order: () => items.map((it) => it.i),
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
