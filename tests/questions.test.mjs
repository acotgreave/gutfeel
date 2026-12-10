// The question bank checker: the real bank must pass, and broken banks must fail.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkBank } from '../scripts/check_questions.mjs';

const H = 'date,chart,question,item,role,answer,unit,then,subtitle,source,notes,topic\n';
const S = 'https://example.org';
const bars = (date, vals, topic = 'sport', extra = {}) => vals.map((v, i) =>
  [date, 'Bars', 'How big?', extra.names?.[i] ?? `Item ${i}`, i ? 'Answer' : 'Given', v, 'm', '', 'Metres. Item 0 is given.', S, '', topic].join(',')).join('\n');
const has = (list, re) => list.some((m) => re.test(m));

test('the real question bank has no errors', () => {
  const { errors } = checkBank(readFileSync(new URL('../data/questions.csv', import.meta.url), 'utf8'), { today: '2026-11-30' });
  assert.deepEqual(errors, []);
});

test('a good bars day passes', () => {
  const { errors } = checkBank(H + bars('2026-12-14', [100, 80, 60, 40, 20]), { today: '2026-11-01' });
  assert.deepEqual(errors, []);
});

test('bars rules are enforced', () => {
  const { errors, warnings } = checkBank(H + bars('2026-12-14', [100, 120, 5, 12, 50]), { today: '2026-12-14' });
  assert.ok(has(errors, /must be below the given bar/));
  assert.ok(has(errors, /8% is the minimum/));
  assert.ok(has(warnings, /short bar/));
  assert.ok(has(warnings, /run out/));
});

test('wrong weekday, gaps, bad topics and repeats are caught', () => {
  const text = H + bars('2026-12-12', [100, 80, 60, 40, 20], 'gossip') + '\n' + bars('2026-12-15', [100, 80, 60, 40, 20]);
  const { errors } = checkBank(text);
  assert.ok(has(errors, /Bars on a Sat/));
  assert.ok(has(errors, /no puzzle on this day/));
  assert.ok(has(errors, /not one of/));
  assert.ok(has(errors, /already used on 2026-12-12/));
});

test('pie and slope sums are checked against the notes', () => {
  const pie = ['A', 'B', 'C', 'D'].map((n, i) => ['2026-12-19', 'Pie', 'What share?', n, 'Answer', i ? 50 : 40, '%', '', 'Share.', S,
    i ? '' : '"Worked out: 1 of 2 = 50%"', 'body'].join(',')).join('\n');
  const slope = ['A', 'B', 'C', 'D'].map((n) => ['2026-12-20', 'Slope', 'Then and now', n, 'Answer', 81, 'years', 69, 'Years. 1950 is given; guess 2023.', S,
    n === 'A' ? '68.6 in 1950; 79.0 in 2023' : '', 'society'].join(',')).join('\n');
  const { errors } = checkBank(H + pie + '\n' + slope);
  assert.ok(has(errors, /notes say 50%/));
  assert.ok(has(errors, /answer is 81 but the notes say 79.0 in 2023/));
});

test('worked-out sums must add up', () => {
  const row = ['2026-12-19', 'Pie', 'What share?', 'X', 'Answer', 40, '%', '', 'Share.', S, '"Worked out: 1 of 4 = 40%"', 'body'].join(',');
  const { errors } = checkBank(H + row);
  assert.ok(has(errors, /but it is 25.0%/));
});

test('topics bunched together are warned about', () => {
  const text = ['2026-11-30', '2026-12-01', '2026-12-02'].map((d) => bars(d, [100, 80, 60, 40, 20], 'geography',
    { names: [d, 'b' + d, 'c' + d, 'd' + d, 'e' + d] })).join('\n');
  const { errors, warnings } = checkBank(H + text, { today: '2026-11-01' });
  assert.deepEqual(errors, []);
  assert.ok(has(warnings, /two days running/));
  assert.ok(has(warnings, /3 days of geography/));
});

test('the new week: Tuesday gives a smaller bar, Wednesday none, Sunday the new pie', () => {
  const tueBad = bars('2026-12-15', [100, 80, 60, 40, 20]);   // the biggest given on a Tuesday
  const wedBad = bars('2026-12-16', [100, 80, 60, 40, 20]);   // a given bar on a Wednesday
  const thuBad = bars('2026-12-17', [100, 80, 60, 40, 20]);   // bars on a Thursday
  let { errors } = checkBank(H + [tueBad, wedBad, thuBad].join('\n'), { today: '2026-11-01' });
  assert.ok(has(errors, /2026-12-15: on Tuesdays the given bar must not be the biggest/));
  assert.ok(has(errors, /2026-12-16: this day needs 0 Given and 5 Answer/));
  assert.ok(has(errors, /2026-12-17: Bars on a Thu/));
  const tue = [60, 100, 80, 40, 20].map((v, i) => ['2026-12-15', 'Bars', 'How big?', `T${i}`, i ? 'Answer' : 'Given', v, 'm', '', 'Metres. T0 is given.', S, '', 'sport'].join(','));
  const wed = [100, 80, 60, 40, 20].map((v, i) => ['2026-12-16', 'Bars', 'How big?', `W${i}`, 'Answer', v, 'm', '', 'Metres.', S, '', 'food'].join(','));
  ({ errors } = checkBank(H + [...tue, ...wed].join('\n'), { today: '2026-11-01' }));
  assert.deepEqual(errors, []);
  const pie = (vals) => vals.map((v, i) => ['2026-12-20', 'Parts', 'How shared?', `P${i}`, 'Answer', v, '%', '', 'Share.', S, '', 'body'].join(',')).join('\n');
  assert.deepEqual(checkBank(H + pie([40, 30, 20, 10]), { today: '2026-11-01' }).errors, []);
  assert.ok(has(checkBank(H + pie([40, 30, 20, 9]), { today: '2026-11-01' }).errors, /Other would be 1%/));
  assert.ok(has(checkBank(H + pie([40, 30, 20, 2]), { today: '2026-11-01' }).errors, /at least 3%/));
});
