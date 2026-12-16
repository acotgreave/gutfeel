// Run with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { scoreBar, scoreBarGap, barScorer, scorePie, scoreSlope, squares, dayScore } from '../js/score.js';
import { mood } from '../js/score.js';
import { COMMENTS, linesFor, pickComment } from '../js/comments.js';
import { niceMax, niceRange, halfStart, roundMark, seededShuffle } from '../js/util.js';

test('bar scoring treats half and double alike', () => {
  assert.equal(scoreBar(100, 100), 100);
  assert.equal(scoreBar(200, 100), 50);
  assert.equal(scoreBar(50, 100), 50);
  assert.equal(scoreBar(400, 100), 0);
  assert.equal(scoreBar(0, 100), 0);
});

test('bar gap scoring: long side to 0 at twice the answer over, short side to 0 at an empty bar', () => {
  assert.equal(scoreBarGap(40, 40), 100);
  assert.equal(scoreBarGap(50, 40), 88);
  assert.equal(scoreBarGap(80, 40), 50);
  assert.equal(scoreBarGap(120, 40), 0);
  assert.equal(scoreBarGap(200, 40), 0);
  assert.equal(scoreBarGap(30, 40), 75);
  assert.equal(scoreBarGap(20, 40), 50);
  assert.equal(scoreBarGap(0, 40), 0);
  assert.equal(barScorer('2026-12-11'), scoreBar);
  assert.equal(barScorer('2026-12-14'), scoreBarGap);
});

test('pie and slope scoring', () => {
  assert.equal(scorePie(71, 71), 100);
  assert.equal(scorePie(68, 71), 88);
  assert.equal(scorePie(40, 71), 0);
  assert.equal(scoreSlope(81, 81, 60), 100);
  assert.equal(scoreSlope(71, 81, 60), 50);
  assert.equal(scoreSlope(50, 81, 60), 0);
});

test('squares and day score', () => {
  assert.deepEqual([95, 80, 65, 45, 25, 10].map(squares), [5, 4, 3, 2, 1, 0]);
  assert.equal(dayScore([82, 65, 88, 93]), 82);
});

test('axes and starting points', () => {
  assert.deepEqual(niceMax(828), { max: 1000, step: 200 });
  assert.ok(niceMax(96).max >= 96 * 1.06);
  assert.equal(halfStart(828), 400);
  assert.equal(halfStart(6650), 3000);
  const r = niceRange(35, 85);
  assert.ok(r.lo < 35 && r.hi > 85);
});

test('shuffle is stable for a date', () => {
  const a = seededShuffle([1, 2, 3, 4], '2026-12-02');
  assert.deepEqual(a, seededShuffle([1, 2, 3, 4], '2026-12-02'));
  assert.deepEqual([...a].sort(), [1, 2, 3, 4]);
});

test('every puzzle file is well formed and follows the picking rules', () => {
  const dir = new URL('../puzzles/', import.meta.url);
  const index = JSON.parse(readFileSync(new URL('index.json', dir)));
  const files = readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f));
  assert.equal(files.length, index.length);
  for (const { date } of index) {
    const p = JSON.parse(readFileSync(new URL(`${date}.json`, dir)));
    const noGiven = p.type === 'bars' && !p.anchor;   // Wednesdays: five bars, none given
    assert.equal(p.items.length, noGiven ? 5 : 4, `${date} has ${noGiven ? 'five' : 'four'} answers`);
    if (p.type === 'bars' || p.type === 'circles') {
      const all = p.anchor ? [p.anchor, ...p.items] : p.items;
      const big = Math.max(...all.map((it) => it.value));
      const day = new Date(`${date}T00:00:00Z`).getUTCDay();
      if (date >= '2026-12-14' && p.type === 'bars') {
        // Monday: the biggest is given; Tuesday: a smaller one; Wednesday: none
        if (day === 1) assert.equal(p.anchor?.value, big, `${date}: Monday gives the biggest bar`);
        if (day === 2) assert.ok(p.anchor && p.anchor.value < big, `${date}: Tuesday gives a smaller bar`);
        if (day === 3) assert.ok(!p.anchor, `${date}: Wednesday gives no bar`);
      } else assert.equal(p.anchor.value, big, `${date}: the given ${p.type === 'bars' ? 'bar' : 'circle'} is the biggest`);
      for (const it of all) {
        assert.ok(it.value >= 0.08 * big, `${date}: ${it.name} is at least 8% of the biggest`);
        assert.ok(it.name.length <= 22, `${date}: ${it.name} label is short`);
      }
    }
    if (p.type === 'parts') {
      const total = p.items.reduce((s, it) => s + it.value, 0);
      assert.ok(total <= 100.05, `${date}: slices add up to no more than 100%`);
      for (const it of p.items) assert.ok(it.value >= 3, `${date}: ${it.name} is at least 3%`);
    }
    if (p.type === 'pies') for (const it of p.items) assert.ok(it.value >= 10 && it.value <= 90, `${date}: ${it.name} is 10-90%`);
    if (p.type === 'slopes') assert.ok(p.from && p.to, `${date} names both years`);
  }
});

test('the one bar-axis mark is the round number nearest the given answer', () => {
  assert.equal(roundMark(88, niceMax(88).max), 90);
  assert.equal(roundMark(828, niceMax(828).max), 800);
  assert.equal(roundMark(15, niceMax(15).max), 20);
  // every bar puzzle's mark sits inside its axis
  const dir = new URL('../puzzles/', import.meta.url);
  for (const f of readdirSync(dir).filter((n) => /^\d{4}-\d\d-\d\d\.json$/.test(n))) {
    const p = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    if (p.type !== 'bars' || !p.anchor) continue;
    const { max } = niceMax(Math.max(p.anchor.value, ...p.items.map((it) => it.value)));
    const m = roundMark(p.anchor.value, max);
    assert.ok(m > 0 && m <= max, `${f}: mark ${m} outside 0–${max}`);
  }
});

test('US units convert the numbers and the words, and leave other units alone', async () => {
  const { toUS } = await import('../js/units.js');
  const p = toUS({ type: 'bars', unit: 'metres', decimals: 0, subtitle: 'Metres above sea level. Everest is given.',
    anchor: { name: 'Mount Everest', value: 8849 }, items: [{ name: 'Ben Nevis', value: 1345 }] });
  assert.equal(p.unit, 'feet');
  assert.equal(p.anchor.value, 29032);
  assert.equal(p.items[0].value, 4413);
  assert.equal(p.subtitle, 'Feet above sea level. Everest is given.');
  const c = { type: 'bars', unit: '°C', decimals: 0, subtitle: 'Melting point in °C.', anchor: { value: 100 }, items: [{ value: 50 }] };
  assert.equal(toUS(c), c, 'temperatures always stay in °C');
  const k = toUS({ type: 'bars', unit: 'million km²', decimals: 1, subtitle: 'Total area in millions of km². Russia is given.', anchor: { value: 17.1 }, items: [] });
  assert.equal(k.anchor.value, 6.6);
  assert.equal(k.subtitle, 'Total area in millions of square miles. Russia is given.');
  const same = { type: 'bars', unit: 'minutes', decimals: 0, subtitle: 'x', anchor: { value: 1 }, items: [] };
  assert.equal(toUS(same), same);
});

test('slope marks are round numbers near the then values, never 0', async () => {
  const { slopeMarks } = await import('../js/util.js');
  assert.deepEqual(slopeMarks([69, 59, 41, 36], 10, 30, 90).marks, [70, 35]);
  assert.deepEqual(slopeMarks([69.5, 3.3, 91.4, 7.3], 25, 0, 125).marks, [90, 10]);
  const dir = new URL('../puzzles/', import.meta.url);
  for (const f of readdirSync(dir).filter((n) => /^\d{4}-\d\d-\d\d\.json$/.test(n))) {
    const p = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    if (p.type !== 'slopes') continue;
    const all = p.items.flatMap((it) => [it.then, it.value]);
    const { lo, hi, step } = niceRange(Math.min(...all), Math.max(...all));
    const { marks } = slopeMarks(p.items.map((it) => it.then), step, lo, hi);
    for (const m of marks) {
      const lead = m / Math.pow(10, Math.floor(Math.log10(m)));
      assert.ok(m > 0 && m >= lo && m <= hi, `${f}: mark ${m} inside the axis and above 0`);
      assert.ok([1, 2, 3, 4, 5, 6, 7, 8, 9].some((d) => Math.abs(lead - d) < 1e-9) || Number.isInteger(m), `${f}: mark ${m} is a round number`);
    }
  }
});

test('results comments: ten different lines for each face level, with the same cut-offs as the faces', () => {
  assert.equal(new Set(COMMENTS.flatMap((c) => c.lines)).size, 60);
  for (const c of COMMENTS) assert.equal(c.lines.length, 10);
  for (let s = 1; s <= 100; s++) assert.equal(mood(s) === mood(s - 1), linesFor(s) === linesFor(s - 1), `at ${s}`);
});

test('results comments: none repeats until all ten at that level are seen, nor twice running', () => {
  const results = {};
  const said = [];
  for (let i = 0; i < 30; i++) {
    const comment = pickComment(50, results);
    results[`d${i}`] = { score: 50, at: i + 1, comment };
    said.push(comment);
  }
  for (const start of [0, 10, 20]) assert.equal(new Set(said.slice(start, start + 10)).size, 10);
  said.forEach((c, i) => assert.notEqual(c, said[i - 1]));
  assert.ok(linesFor(95).includes(pickComment(95, { old: { score: 95 } })));   // older results have no comment
});
