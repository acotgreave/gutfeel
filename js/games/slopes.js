// Then and now: a slope chart. The earlier year is given; drag each later point.
// Reveal per line: hollow dot at the guess, the line swings leaving a ghost, a wedge and a miss bar,
// then the solid dot at the truth and the number with the signed miss. Tap a line to focus it.
import { el, svgEl, fmt, clamp, niceRange, spread } from '../util.js';
import { scoreSlope } from '../score.js';

const VW = 340, VH = 400, XL = 108, XR = 236, Y0 = 52, Y1 = 372;

export function createSlopes(root, puzzle, { easy = false } = {}) {
  const dec = puzzle.decimals || 0;
  const all = puzzle.items.flatMap((it) => [it.then, it.value]);
  const { lo, hi, step } = niceRange(Math.min(...all), Math.max(...all));
  const Y = (v) => Y1 - ((v - lo) / (hi - lo)) * (Y1 - Y0);
  const V = (y) => lo + ((Y1 - y) / (Y1 - Y0)) * (hi - lo);
  const unitStep = Math.pow(10, -dec);
  const round = (v) => Math.round(v / unitStep) * unitStep;
  const items = puzzle.items.map((it, i) => ({ ...it, i, guess: it.then, shown: it.then, stage: 0 }));
  let locked = false, done = false, sel = null;
  let active = null;   // the line being dragged or revealed: it comes forward, the rest fade back
  const rafs = new Set();

  root.innerHTML = '';
  const card = el('section', { class: 'card chartcard', 'aria-label': 'Slope chart' });
  const svg = svgEl('svg', { class: 'slope', viewBox: `0 0 ${VW} ${VH}` });
  card.append(svg);
  const detail = el('div', { class: 'detail', hidden: '' });
  root.append(card, detail);

  // axes and grid
  for (let v = lo; v <= hi + 1e-9; v += step) {
    svgEl('line', { x1: XL, x2: XR, y1: Y(v), y2: Y(v), class: 'sl-grid' }, svg);
    if (easy) svgEl('text', { x: (XL + XR) / 2, y: Y(v) - 3, class: 'sl-tick' }, svg).textContent = fmt(v, step % 1 ? 1 : 0);
  }
  svgEl('line', { x1: XL, x2: XL, y1: Y0 - 6, y2: Y1 + 6, class: 'sl-axis' }, svg);
  svgEl('line', { x1: XR, x2: XR, y1: Y0 - 6, y2: Y1 + 6, class: 'sl-axis' }, svg);
  // no number scale: two marked values on the "now" axis, at round numbers near the highest and lowest given values
  const marksG = svgEl('g', { class: 'sl-marks' }, svg);
  if (!easy) {
    const unit = step / 2;
    const thens = puzzle.items.map((it) => it.then);
    const marks = [...new Set([Math.max(...thens), Math.min(...thens)].map((v) => clamp(Math.round(v / unit) * unit, lo, hi)))];
    for (const m of marks) {
      svgEl('line', { x1: XR - 5, x2: XR + 5, y1: Y(m), y2: Y(m), class: 'sl-mark' }, marksG);
      svgEl('text', { x: XR + 9, y: Y(m) + 3.5, class: 'sl-markval' }, marksG).textContent = fmt(m, unit % 1 ? 1 : 0);
    }
  }
  svgEl('text', { x: XL, y: 28, class: 'sl-year' }, svg).textContent = puzzle.from;
  svgEl('text', { x: XR, y: 28, class: 'sl-year now' }, svg).textContent = puzzle.to;

  // given labels on the left: long names wrap onto two or three lines, value on the last line
  const LINE_H = 12, MAX_CH = 11;
  const wrapName = (name) => {
    const lines = [];
    for (const w of name.split(' ')) {
      const last = lines[lines.length - 1];
      if (last && (last + ' ' + w).length <= MAX_CH) lines[lines.length - 1] = last + ' ' + w;
      else lines.push(w);
    }
    return lines;
  };
  const left = items.map((it) => { const lines = wrapName(it.name); return { it, lines, y: Y(it.then), h: lines.length * LINE_H }; });
  // keep labels apart, allowing for their heights
  left.sort((a, b) => a.y - b.y);
  for (let i = 1; i < left.length; i++) {
    const need = (left[i - 1].h + left[i].h) / 2 + 4;
    if (left[i].y - left[i - 1].y < need) left[i].y = left[i - 1].y + need;
  }
  const over = left[left.length - 1].y + left[left.length - 1].h / 2 - (Y1 + 10);
  if (over > 0) left.forEach((o) => { o.y -= over; });
  const leftLab = {};
  left.forEach((o) => {
    const top = o.y - o.h / 2 + LINE_H - 2;
    const t = svgEl('text', { x: XL - 12, y: top, class: 'sl-left' }, svg);
    o.lines.forEach((ln, k) => {
      const ts = svgEl('tspan', { x: XL - 12, dy: k === 0 ? 0 : LINE_H }, t);
      ts.textContent = k === o.lines.length - 1 ? `${ln}  ${fmt(o.it.then, dec)}` : ln;
    });
    leftLab[o.it.i] = t;
  });

  const views = items.map((it, k) => {
    const g = svgEl('g', { class: 'sl-item' }, svg);
    const hit = svgEl('line', { class: 'sl-hit', x1: XL, y1: Y(it.then), x2: XR }, g);
    const wedge = svgEl('polygon', { class: 'sl-wedge' }, g);
    const ghost = svgEl('line', { class: 'sl-ghost fade', x1: XL, y1: Y(it.then), x2: XR }, g);
    const line = svgEl('line', { class: 'sl-line', x1: XL, y1: Y(it.then), x2: XR }, g);
    const miss = svgEl('line', { class: 'sl-miss', x1: XR, x2: XR }, g);
    svgEl('circle', { cx: XL, cy: Y(it.then), r: 5, class: 'sl-given' }, g);
    const gdot = svgEl('circle', { class: 'sl-gdot fade', cx: XR, r: 5.5 }, g);
    const tdot = svgEl('circle', { class: 'sl-tdot fade', cx: XR, r: 5.5 }, g);
    const pt = svgEl('g', { class: 'sl-pt', tabindex: 0, role: 'slider', 'aria-label': `${it.name}, your guess for ${puzzle.to}`,
      'aria-valuemin': lo, 'aria-valuemax': hi }, g);
    svgEl('circle', { r: 18, fill: 'transparent' }, pt);
    svgEl('circle', { class: 'ring', r: 8 }, pt);
    const lab = svgEl('text', { class: 'sl-right' }, g);
    pt.addEventListener('focus', () => { if (!locked) { active = k; draw(); } });
    pt.addEventListener('blur', () => { if (!locked && active === k) { active = null; draw(); } });
    const pick = (ev) => { if (!done) return; ev.stopPropagation(); sel = sel === k ? null : k; draw(); };
    g.addEventListener('click', pick);
    leftLab[it.i].addEventListener('click', pick);
    g.addEventListener('keydown', (ev) => {
      if (done && (ev.key === 'Enter' || ev.key === ' ')) { pick(ev); ev.preventDefault(); return; }
      if (locked) return;
      const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[ev.key];
      if (!d) return;
      ev.preventDefault();
      it.guess = it.shown = clamp(round(it.guess + d * unitStep * (dec ? 1 : 1)), lo, hi);
      draw();
    });
    return { g, hit, wedge, ghost, line, miss, gdot, tdot, pt, lab, llab: leftLab[it.i] };
  });

  svg.addEventListener('click', () => { if (done && sel != null) { sel = null; draw(); } });

  // drag: grab the nearest later point by height
  let dragging = null;
  const sy = (e) => { const b = svg.getBoundingClientRect(); return ((e.clientY - b.top) / b.height) * VH; };
  const sx = (e) => { const b = svg.getBoundingClientRect(); return ((e.clientX - b.left) / b.width) * VW; };
  svg.addEventListener('pointerdown', (e) => {
    if (locked || sx(e) < (XL + XR) / 2) return;
    const y = sy(e);
    let best = null, bd = 1e9;
    items.forEach((it) => { const d = Math.abs(Y(it.guess) - y); if (d < bd) { bd = d; best = it; } });
    if (!best || bd > 40) return;
    dragging = best; active = items.indexOf(best); svg.setPointerCapture(e.pointerId);
    draw();
  });
  svg.addEventListener('pointermove', (e) => {
    if (!dragging || !svg.hasPointerCapture(e.pointerId)) return;
    dragging.guess = dragging.shown = clamp(round(V(sy(e))), lo, hi);
    draw();
  });
  const endDrag = () => { if (dragging) { dragging = null; active = null; draw(); } };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);

  function draw() {
    marksG.style.opacity = locked ? 0 : 1;   // the reveal's own numbers take over that space
    const right = spread(items.map((it, k) => ({ k, y: Y(it.stage >= 4 ? it.value : it.shown) })), 16, Y0, Y1 + 6);
    items.forEach((it, k) => {
      const v = views[k], y = Y(it.shown), moving = it.stage >= 3;
      v.line.setAttribute('y2', y); v.hit.setAttribute('y2', y);
      v.pt.setAttribute('transform', `translate(${XR} ${y})`);
      v.pt.style.display = locked ? 'none' : '';
      v.pt.setAttribute('aria-valuenow', it.guess);
      v.gdot.setAttribute('cy', Y(it.guess)); v.gdot.style.opacity = it.stage >= 1 ? 1 : 0;
      v.tdot.setAttribute('cy', Y(it.value)); v.tdot.style.opacity = it.stage >= 4 ? 1 : 0;
      v.ghost.setAttribute('y2', Y(it.guess)); v.ghost.style.opacity = moving ? 0.6 : 0;
      v.wedge.setAttribute('points', `${XL},${Y(it.then)} ${XR},${Y(it.guess)} ${XR},${y}`);
      v.wedge.style.opacity = moving ? 1 : 0;
      v.miss.setAttribute('y1', Y(it.guess)); v.miss.setAttribute('y2', y); v.miss.style.opacity = moving ? 1 : 0;
      v.g.appendChild(v.gdot); v.g.appendChild(v.tdot);
      const ly = right.find((o) => o.k === k).y;
      v.lab.setAttribute('x', XR + 16); v.lab.setAttribute('y', ly + 4);
      v.lab.textContent = '';
      v.lab.classList.toggle('landed', it.stage >= 4);
      if (it.stage >= 4) {
        v.lab.append(fmt(it.value, dec));
        const d = round(it.guess - it.value);
        if (Math.abs(d) > 1e-9) {
          const s = document.createElementNS(svg.namespaceURI, 'tspan');
          s.setAttribute('class', 'miss');
          s.textContent = `  ${d > 0 ? '+' : '−'}${fmt(Math.abs(d), dec)}`;
          v.lab.append(s);
        }
      } else if (easy || it.stage >= 1) {
        v.lab.append(fmt(it.shown, dec));   // your number appears as this line's reveal starts
      }
      const focus = active ?? sel;
      const on = focus == null || focus === k;
      v.g.style.opacity = on ? 1 : active != null ? 0.28 : 0.18;
      v.llab.style.opacity = on ? 1 : 0.3;
      v.llab.classList.toggle('active', active === k);
      v.g.classList.toggle('tappable', done);
      if (done) { v.g.setAttribute('tabindex', 0); v.g.setAttribute('role', 'button'); v.g.setAttribute('aria-label', `${it.name}: guess ${fmt(it.guess, dec)}, actual ${fmt(it.value, dec)}`); }
    });
    const front = active ?? sel;
    if (front != null) views[front].g.parentNode.appendChild(views[front].g);
    const D = sel != null ? items[sel] : null;
    detail.hidden = !D;
    if (D) {
      const d = round(D.guess - D.value);
      detail.textContent = '';
      const nm = el('div', { class: 'nm' }, D.name);
      const ln = el('div', { class: 'ln' },
        `${puzzle.from} ${fmt(D.then, dec)} → ${puzzle.to} ${fmt(D.value, dec)} · you ${fmt(D.guess, dec)} · ` +
        (Math.abs(d) < 1e-9 ? 'spot on' : `${fmt(Math.abs(d), dec)} ${d > 0 ? 'too high' : 'too low'}`));
      detail.append(nm, ln);
    }
  }

  function tween(it, ms) {
    return new Promise((resolve) => {
      const from = it.shown, t0 = performance.now(), ease = (t) => 1 - Math.pow(1 - t, 3);
      const step = (now) => {
        const t = ms <= 0 ? 1 : Math.min(1, (now - t0) / ms);
        it.shown = from + (it.value - from) * ease(t);
        draw();
        if (t < 1) rafs.add(requestAnimationFrame(step)); else resolve();
      };
      rafs.add(requestAnimationFrame(step));
    });
  }

  draw();
  return {
    guesses: () => items.map((it) => it.guess),
    setGuesses(g) { items.forEach((it, k) => { it.guess = it.shown = g[k]; }); draw(); },
    scores: () => items.map((it) => scoreSlope(it.guess, it.value, hi - lo)),
    order: () => items.map((it) => it.i),
    async reveal(run) {
      locked = true; draw();
      const order = items.slice().sort((a, b) => b.then - a.then);
      for (const it of order) {
        active = items.indexOf(it); draw();
        await run.wait('mark'); it.stage = 1; draw();
        await run.wait('move'); it.stage = 3; await Promise.race([tween(it, run.dur('land')), run.skipped()]);
        it.stage = 4; it.shown = it.value; draw();
        await run.wait('gap');
      }
      active = null; done = true; draw();
    },
    finish() { active = null; locked = true; done = true; rafs.forEach(cancelAnimationFrame); items.forEach((it) => { it.stage = 4; it.shown = it.value; }); draw(); },
    destroy() { rafs.forEach(cancelAnimationFrame); },
    hint: 'Tap a line to look closer.',
  };
}
