// Colour ramp (a one-column heat map): five cells in a column. The biggest is given: the darkest cell, with its number.
// Drag left or right on each other cell to make it lighter or darker. Same question shape as bars (one given,
// four answers) and scored the same way, on the ratio, so half and double are equally wrong.
// The colour runs from near-white (zero) through the bright brand colour to the darkest shade (a round number at or
// above the given value), mixed in OKLab. A key under the cells shows only the two ends (white is 0, the darkest is that round number), with a two-headed arrow between;
// once you've answered, the arrow becomes the full ramp.
// Where your finger is across a cell sets its colour: the far left is white, the far right the darkest.
// Reveal per cell: "You 45" appears on the right, then the true colour wipes in from the left, its slanted edge
// (about 70 degrees) drawn as a white dotted line, and stops half way, with the true number by the name.
// Half and half, so both colours are big enough to compare. Once all have landed the cells sort, darkest first.
import { el, clamp, fmt, seededShuffle } from '../util.js';
import { scoreBar } from '../score.js';

const ROW = 64;                // cell pitch in px (cell height + gap)
const START = 0.5;             // every cell starts half way along the ramp
const PAD = 12;                // px at each end of a cell that count as the very end
const MIN_T = 0.02;            // the lightest you can go (a value can't be guessed as nothing)

// --- colour: hex -> OKLab, mix, back to sRGB ---
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function hexToLab(hex) {
  const n = parseInt(hex.replace('#', '').trim(), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => toLin(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function labToCss([L, A, B]) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3,
    s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return `rgb(${rgb.map((c) => Math.round(clamp(toGam(clamp(c, 0, 1)), 0, 1) * 255)).join(',')})`;
}

export function createHeat(root, puzzle, { easy = false } = {}) {
  const dec = puzzle.decimals || 0;
  const given = puzzle.anchor.value;
  // the two ends of the ramp come from the page's colours (orange or blue): the given shade and the card
  const css = getComputedStyle(document.documentElement);
  // three stops, near-white -> the bright brand colour -> the darkest shade, so the middle stays vivid, not muddy
  const stops = [['--ramp0', '#FDFBF7'], ['--sh3', '#E8572A'], ['--sh1', '#7C2D12']].map(([v, d]) => hexToLab(css.getPropertyValue(v) || d));
  const mix = (t) => {
    const x = clamp(t, 0, 1) * (stops.length - 1), k = Math.min(Math.floor(x), stops.length - 2), f = x - k;
    return stops[k].map((a, j) => a + (stops[k + 1][j] - a) * f);
  };
  const colour = (t) => labToCss(mix(t));
  const inkOn = (t) => (mix(t)[0] < 0.62 ? 'light' : 'dark');   // white text on dark cells, black on light
  // the dark end is a round number at or above the given value: steps of a quarter of its power of ten (1723 -> 1750)
  const q = Math.pow(10, Math.floor(Math.log10(given))) / 4;
  const top = Math.ceil(given / q - 1e-9) * q;
  const tOf = (v) => v / top;

  const ranked = puzzle.items.map((it, i) => ({ ...it, i })).sort((a, b) => b.value - a.value);
  let shuffled = seededShuffle(ranked, puzzle.date);
  if (shuffled.every((it, k) => it === ranked[k])) shuffled = [ranked[1], ranked[3], ranked[0], ranked[2]];
  const items = puzzle.items.map((it, i) => ({
    ...it, i, t: START, shown: START, stage: 0, wipe: 0,
    rank: ranked.findIndex((r) => r.i === i), shuf: shuffled.findIndex((r) => r.i === i),
  }));
  let locked = false, sorted = false;
  const rafs = new Set();

  root.innerHTML = '';
  const card = el('section', { class: 'card heatcard', 'aria-label': 'Colour ramp' });
  const col = el('div', { class: 'heat' });
  col.style.height = (items.length + 1) * ROW - 6 + 'px';

  const g = el('div', { class: 'hcell given' });
  g.append(el('span', { class: 'hname' }, puzzle.anchor.name), el('span', { class: 'hval' }, fmt(given, dec)));
  g.style.background = colour(tOf(given));
  g.dataset.ink = inkOn(tOf(given));
  col.append(g);

  const views = items.map((it) => {
    const c = el('div', { class: 'hcell live', tabindex: 0, role: 'slider', 'aria-label': `${it.name}: how dark, against the key` });
    const val = el('span', { class: 'hval' });   // Easy only: your number while you guess
    const grip = el('span', { class: 'hgrip', 'aria-hidden': 'true' });
    grip.innerHTML = '<svg viewBox="0 0 24 12" width="24" height="12"><path d="M7 1 2 6l5 5M17 1l5 5-5 5"/></svg>';
    // the reveal: the true colour (wiped in from the left), the slanted split, and your half's label
    const truth = el('span', { class: 'htrue', 'aria-hidden': 'true' });
    const split = el('span', { class: 'hsplit', 'aria-hidden': 'true' });
    const name = el('span', { class: 'hname' });
    const answer = el('span', { class: 'hans' });
    name.append(el('span', { class: 'hn' }, it.name), answer);
    const you = el('span', { class: 'hyl', 'aria-hidden': 'true' });
    const youNum = el('span', { class: 'hyv' });
    you.append(el('span', { class: 'hyk' }, 'You'), youNum);
    c.append(truth, split, name, val, grip, you);
    // the finger's place across the cell is the colour: far left is white, far right the darkest
    const setFrom = (e) => {
      const r = c.getBoundingClientRect();
      it.t = it.shown = clamp((e.clientX - r.left - PAD) / (r.width - 2 * PAD), MIN_T, 1);
      draw();
    };
    c.addEventListener('pointerdown', (e) => {
      if (locked) return;
      c.setPointerCapture(e.pointerId); c.classList.add('drag'); setFrom(e);
    });
    c.addEventListener('pointermove', (e) => {
      if (locked || !c.hasPointerCapture(e.pointerId)) return;
      setFrom(e);
    });
    const up = () => c.classList.remove('drag');
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('keydown', (e) => {
      if (locked) return;
      const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      it.t = it.shown = clamp(it.t + d * 0.02, MIN_T, 1);
      draw();
    });
    col.append(c);
    return { c, you, youNum, val, truth, name, answer };
  });
  // the key: just the two ends, white (0) and the darkest (the round number), with a two-headed arrow between.
  // No shades in between: a full gradient would let you match colours instead of judging them.
  const legend = el('div', { class: 'hlegend', role: 'img', 'aria-label': `Colour key: white is 0, darkest is ${fmt(top, 0)}` });
  const end = (t, label) => {
    const k = el('span', { class: 'hkey' });
    const sw = el('span', { class: 'hsw' });
    sw.style.background = colour(t);
    k.append(sw, el('span', { class: 'hkl' }, label));
    return k;
  };
  const arrow = el('span', { class: 'harrow', 'aria-hidden': 'true' });
  arrow.innerHTML = '<svg class="hhead" viewBox="0 0 10 12"><path d="M9 1 2 6l7 5"/></svg><svg viewBox="0 0 100 12" preserveAspectRatio="none"><path d="M0 6H100"/></svg><svg class="hhead" viewBox="0 0 10 12"><path d="M1 1l7 5-7 5"/></svg>';
  legend.append(end(0, '0'), arrow, end(1, fmt(top, 0)));
  // once you've answered, the arrow becomes the whole ramp, so you can see where each colour sits
  const ramp = el('span', { class: 'hramp', 'aria-hidden': 'true' });
  ramp.style.background = `linear-gradient(to right, ${Array.from({ length: 13 }, (_, k) => colour(k / 12)).join(', ')})`;
  const fullKey = () => {
    if (!arrow.isConnected) return;
    arrow.replaceWith(ramp);
    legend.setAttribute('aria-label', `Colour key: from white at 0 to the darkest at ${fmt(top, 0)}`);
  };
  card.append(col, legend);
  root.append(card);

  function draw() {
    items.forEach((it, k) => {
      const v = views[k];
      v.c.style.top = (1 + (sorted ? it.rank : it.shuf)) * ROW + 'px';
      v.c.style.background = colour(it.shown);
      v.c.dataset.ink = inkOn(it.shown);
      v.c.classList.toggle('live', !locked);
      v.c.classList.toggle('split', it.stage >= 1);
      const guess = it.t * top, truthT = tOf(it.value);
      v.truth.style.background = colour(truthT);
      v.c.style.setProperty('--w', it.wipe);   // the true colour's edge and the white line move together
      v.c.classList.toggle('wiping', it.wipe > 0);
      v.name.dataset.ink = it.wipe > 0.6 ? inkOn(truthT) : inkOn(it.shown);   // the name sits on the true colour once it has wiped past
      v.answer.textContent = it.stage >= 4 ? fmt(it.value, dec) : '';
      v.youNum.textContent = fmt(guess, dec);
      v.you.dataset.ink = inkOn(it.t);
      v.val.textContent = easy && it.stage < 1 ? fmt(guess, dec) : '';
      v.c.setAttribute('aria-valuenow', Math.round(it.t * 100));
      v.c.setAttribute('aria-valuetext', `${Math.round(it.t * 100)}% of the way to the darkest`);
    });
    col.classList.toggle('sorted', sorted);
  }
  function tween(it, ms) {
    return new Promise((resolve) => {
      const t0 = performance.now(), ease = (t) => 1 - Math.pow(1 - t, 3);
      const step = (now) => {
        const t = ms <= 0 ? 1 : Math.min(1, (now - t0) / ms);
        it.wipe = ease(t);   // the true colour wipes in from the left; your colour stays on the right
        draw();
        if (t < 1) { const id = requestAnimationFrame(step); rafs.add(id); } else resolve();
      };
      rafs.add(requestAnimationFrame(step));
    });
  }

  draw();
  return {
    guesses: () => items.map((it) => it.t * top),
    values: () => items.map((it) => it.value),
    // the first-play hint: colour the top cell as if a finger were at t (0-1), without making a guess;
    // demo(null) puts it back. Returns the cell, so the hand can be placed on it.
    demo(t) {
      if (locked) return null;
      const k = items.findIndex((it) => it.shuf === 0), it = items[k];
      it.shown = t == null ? it.t : clamp(t, MIN_T, 1);
      draw();
      return views[k].c;
    },
    pad: PAD,
    setGuesses(gs) { items.forEach((it, k) => { it.t = it.shown = clamp(gs[k] / top, MIN_T, 1); }); draw(); },
    scores: () => items.map((it) => scoreBar(it.t * top, it.value)),
    order: () => ranked.map((r) => r.i),
    async reveal(run) {
      locked = true;
      fullKey();
      items.forEach((it) => { it.shown = it.t; });   // drop any first-play demo colour: the right half is your guess
      draw();
      for (const it of items.slice().sort((a, b) => a.shuf - b.shuf)) {
        await run.wait('mark'); it.stage = 1; draw();
        await run.wait('move'); it.stage = 3; await Promise.race([tween(it, run.dur('land')), run.skipped()]);
        it.stage = 4; it.wipe = 1; draw();
        await run.wait('gap');
      }
      sorted = true; draw();
      await run.wait('sort');
    },
    finish() {
      locked = true; sorted = true; rafs.forEach(cancelAnimationFrame); fullKey();
      items.forEach((it) => { it.stage = 4; it.shown = it.t; it.wipe = 1; }); draw();
    },
    destroy() { rafs.forEach(cancelAnimationFrame); },
  };
}
