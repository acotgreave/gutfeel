// The new pie ("parts of a whole"): one pie, four shaded slices to size, plus a grey "Other" when there is one.
// Handles sit on the boundaries between slices: dragging one grows a slice and shrinks its neighbour.
// The first slice starts at 12 o'clock. Slices are shuffled by date so their order doesn't give the ranking away.
// Reveal: each slice in turn moves to its true size; the slices after it keep their size where they can,
// and "Other" (or, without it, the last slice) takes up the difference.
import { el, svgEl, clamp, seededShuffle } from '../util.js';
import { scorePie } from '../score.js';

const W = 360, H = 300, C = { x: 180, y: 150 }, R = 100, HANDLE = 9;
// the smallest a slice can be: the point where two handles on the rim touch
const MIN = (2 * Math.asin(HANDLE / R) / (2 * Math.PI)) * 100;
const pt = (p, r = R) => { const a = (p / 100) * 2 * Math.PI; return [C.x + r * Math.sin(a), C.y - r * Math.cos(a)]; };
const f2 = (n) => n.toFixed(2);
function wedge(a, b) {
  if (b - a >= 99.999) return `M${C.x} ${C.y - R}A${R} ${R} 0 1 1 ${C.x - 0.01} ${C.y - R}Z`;
  const [x0, y0] = pt(a), [x1, y1] = pt(b);
  return `M${C.x} ${C.y}L${f2(x0)} ${f2(y0)}A${R} ${R} 0 ${b - a > 50 ? 1 : 0} 1 ${f2(x1)} ${f2(y1)}Z`;
}

export function createParts(root, puzzle, { easy = false } = {}) {
  const total = puzzle.items.reduce((s, it) => s + it.value, 0);
  const otherValue = Math.round((100 - total) * 10) / 10;
  const hasOther = otherValue > 0.05;
  // slices in drawing order: the four (shuffled by date), then Other
  const four = seededShuffle(puzzle.items.map((it, i) => ({ ...it, i })), puzzle.date);
  const slices = [...four, ...(hasOther ? [{ name: puzzle.otherName || 'Other', value: otherValue, other: true }] : [])];
  const n = slices.length;
  // boundaries in percent: b[0] = 0 at the top, b[n] = 100. Every slice starts the same size.
  let b = slices.map((_, k) => (100 * k) / n).concat(100);
  let guess = null;          // the sizes locked in, by item index
  let locked = false;
  const landed = new Set();  // slices whose true size is showing
  const rafs = new Set();

  root.innerHTML = '';
  const card = el('section', { class: 'card partscard', 'aria-label': 'Pie chart' });
  const svg = svgEl('svg', { class: 'parts', viewBox: `0 0 ${W} ${H}` });
  const paths = slices.map((s, k) => svgEl('path', { class: s.other ? 'pt-other' : `pt-s${k + 1}` }, svg));
  // labels outside the pie: long names wrap onto two lines; the number sits on the last line
  const labels = slices.map((s) => {
    const t = svgEl('text', { class: 'pt-lab' }, svg);
    const words = s.name.split(' ');
    const lines = s.name.length > 10 && words.length > 1
      ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [s.name];
    const spans = lines.map((line, j) => { const sp = svgEl('tspan', { class: 'pt-name', dy: j ? '1.15em' : 0 }, t); sp.textContent = line; return sp; });
    const val = svgEl('tspan', { class: 'pt-val' }, t);
    const you = svgEl('tspan', { class: 'pt-you' }, t);
    return { t, spans, lines: lines.length, val, you };
  });
  // handles: boundaries 1..n-1 (with Other, the last one sits between slice four and Other)
  const handles = [];
  for (let k = 1; k < n; k++) {
    const h = svgEl('circle', { class: 'pt-handle', r: HANDLE, tabindex: 0, role: 'slider',
      'aria-label': `Boundary between ${slices[k - 1].name} and ${slices[k].name}` }, svg);
    h.addEventListener('keydown', (e) => {
      if (locked) return;
      const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      moveBoundary(k, b[k] + d);
    });
    handles.push(h);
  }
  card.append(svg);
  root.append(card);

  const pctAt = (e) => {
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W - C.x, y = ((e.clientY - r.top) / r.height) * H - C.y;
    let a = Math.atan2(x, -y); if (a < 0) a += 2 * Math.PI;
    return (a / (2 * Math.PI)) * 100;
  };
  function moveBoundary(k, p) {
    b[k] = clamp(p, b[k - 1] + MIN, b[k + 1] - MIN);
    draw();
  }
  let dragging = 0;
  svg.addEventListener('pointerdown', (e) => {
    if (locked) return;
    const p = pctAt(e);
    // grab the nearest handle (by angle)
    let best = 0, bestD = Infinity;
    for (let k = 1; k < n; k++) { const d = Math.min(Math.abs(b[k] - p), 100 - Math.abs(b[k] - p)); if (d < bestD) { bestD = d; best = k; } }
    if (bestD > 12) return;
    dragging = best;
    svg.setPointerCapture(e.pointerId);
    moveBoundary(best, p);
  });
  svg.addEventListener('pointermove', (e) => { if (dragging && svg.hasPointerCapture(e.pointerId)) moveBoundary(dragging, pctAt(e)); });
  svg.addEventListener('pointerup', () => { dragging = 0; });

  const size = (k) => b[k + 1] - b[k];
  function draw() {
    slices.forEach((s, k) => {
      paths[k].setAttribute('d', wedge(b[k], b[k + 1]));
      const mid = (b[k] + b[k + 1]) / 2;
      const [x, y] = pt(mid, R + 14);
      const L = labels[k];
      const top = y + 4 - (L.lines - 1) * 7 - (y < C.y - R * 0.6 ? (L.lines - 1) * 7 : 0);
      L.t.setAttribute('y', f2(top));
      L.spans.forEach((sp) => sp.setAttribute('x', f2(x)));
      L.t.setAttribute('text-anchor', x > C.x + 8 ? 'start' : x < C.x - 8 ? 'end' : 'middle');
      const shown = landed.has(k) ? ` ${fmtP(s.value)}` : easy ? ` ${Math.round(size(k))}%` : '';
      L.val.textContent = shown;
      L.you.textContent = landed.has(k) && guess && !s.other ? ` (you ${guess[s.i]})` : '';
    });
    handles.forEach((h, j) => {
      const [x, y] = pt(b[j + 1]);
      h.setAttribute('cx', f2(x)); h.setAttribute('cy', f2(y));
      h.style.display = locked ? 'none' : '';
      h.setAttribute('aria-valuenow', Math.round(b[j + 1]));
    });
    svg.classList.toggle('done', locked);
  }
  const fmtP = (v) => `${Math.round(v)}%`;

  // the boundaries once slice k has its true size: later slices keep their size where they fit
  // The last slice (Other, or slice four when there's no Other) absorbs the difference.
  function settle(k) {
    const next = b.slice();
    next[k + 1] = k === n - 1 ? 100 : next[k] + slices[k].value;
    const keep = [];
    for (let j = k + 1; j <= n - 2; j++) keep.push(size(j));
    const room = 100 - next[k + 1] - (hasOther ? 0 : MIN);   // a real last slice keeps at least the minimum
    const want = keep.reduce((a, v) => a + v, 0);
    const scale = want > room ? Math.max(0, room) / want : 1;   // squeeze them only if they no longer fit
    keep.forEach((v, m) => { next[k + 2 + m] = next[k + 1 + m] + v * scale; });
    next[n] = 100;
    return next;
  }
  function tweenTo(target, ms) {
    return new Promise((resolve) => {
      const from = b.slice(), t0 = performance.now(), ease = (t) => 1 - Math.pow(1 - t, 3);
      const step = (now) => {
        const t = ms <= 0 ? 1 : Math.min(1, (now - t0) / ms);
        b = from.map((v, i) => v + (target[i] - v) * ease(t));
        draw();
        if (t < 1) { const id = requestAnimationFrame(step); rafs.add(id); } else resolve();
      };
      rafs.add(requestAnimationFrame(step));
    });
  }
  const truth = () => { const t = [0]; slices.forEach((s) => t.push(t.at(-1) + s.value)); t[n] = 100; return t; };
  function lockGuess() {
    if (guess) return;
    guess = [];
    four.forEach((s, k) => { guess[s.i] = Math.round(size(k)); });
  }

  draw();
  return {
    guesses: () => { if (!guess) { const g = []; four.forEach((s, k) => { g[s.i] = Math.round(size(k)); }); return g; } return guess.slice(); },
    setGuesses(g) {
      guess = g.slice();
      let at = 0;
      b = [0];
      four.forEach((s) => { at += g[s.i]; b.push(at); });
      if (hasOther) b.push(100); else b[n] = 100;
      draw();
    },
    scores: () => { lockGuess(); return puzzle.items.map((it, i) => scorePie(guess[i], it.value)); },
    order: () => puzzle.items.map((it, i) => ({ v: it.value, i })).sort((a, c) => c.v - a.v).map((o) => o.i),
    async reveal(run) {
      locked = true; lockGuess(); draw();
      for (let k = 0; k < four.length; k++) {
        await run.wait('mark');
        await Promise.race([tweenTo(settle(k), run.dur('land')), run.skipped()]);
        landed.add(k); draw();
        await run.wait('gap');
      }
      b = truth(); landed.add(n - 1); draw();   // Other (or the last slice) now shows its true size
    },
    finish() {
      locked = true; lockGuess(); rafs.forEach(cancelAnimationFrame);
      b = truth(); slices.forEach((_, k) => landed.add(k)); draw();
    },
    destroy() { rafs.forEach(cancelAnimationFrame); },
  };
}
