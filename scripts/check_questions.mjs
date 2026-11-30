// Checks data/questions.csv before it becomes puzzles.
// Errors break `npm test`; warnings are things to look at.
// Run on its own for a report:  node scripts/check_questions.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const TOPICS = ['everyday', 'screen', 'music', 'sport', 'people', 'history', 'buildings', 'geography',
  'nature', 'body', 'food', 'science', 'space', 'society'];
const COLUMNS = ['date', 'chart', 'question', 'item', 'role', 'answer', 'unit', 'then', 'subtitle', 'source', 'notes', 'topic'];
const CHART_FOR_WEEKDAY = ['Slope', 'Bars', 'Bars', 'Bars', 'Bars', 'Bars', 'Pie']; // Sunday first
const SHORT_BAR = 0.15; // below this share of the given bar: warn
const RUNWAY_DAYS = 14; // warn when fewer days than this are left

export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((f) => f.trim() !== ''));
  return { head, rows: body.map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()]))) };
}

const isoDay = (d) => { const t = Date.parse(`${d}T00:00:00Z`); return Number.isNaN(t) ? null : t / 864e5; };
const fromDay = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const numeric = (s) => /^-?\d+(\.\d+)?$/.test(s);
const places = (s) => (s.split('.')[1] || '').length;
const toNum = (s) => Number(s.replace(/,/g, ''));

export function checkBank(text, { today = new Date().toISOString().slice(0, 10) } = {}) {
  const errors = [], warnings = [];
  const err = (d, m) => errors.push(`${d}: ${m}`);
  const warn = (d, m) => warnings.push(`${d}: ${m}`);
  const { head, rows } = parseCsv(text);

  const missing = COLUMNS.filter((c) => !head.includes(c));
  if (missing.length) return { errors: [`header: missing column(s) ${missing.join(', ')}`], warnings, days: [] };

  const byDate = new Map();
  for (const r of rows) {
    if (isoDay(r.date) === null || !/^\d{4}-\d\d-\d\d$/.test(r.date)) { err(r.date || '?', `bad date on "${r.item}"`); continue; }
    if (!byDate.has(r.date)) byDate.set(r.date, []);
    byDate.get(r.date).push(r);
  }
  const dates = [...byDate.keys()].sort();
  const seen = new Map(); // question|item -> first date, to stop repeats

  const days = [];
  for (const date of dates) {
    const rs = byDate.get(date);
    const chart = rs[0].chart;
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();

    for (const r of rs) {
      if (r.chart !== chart) err(date, `mixes chart types (${chart} and ${r.chart})`);
      if (!TOPICS.includes(r.topic)) err(date, `"${r.item}" topic "${r.topic}" is not one of: ${TOPICS.join(', ')}`);
      if (!numeric(r.answer)) err(date, `"${r.item}" answer "${r.answer}" is not a plain number`);
      else if (places(r.answer) > 2) err(date, `"${r.item}" answer has more than 2 decimals`);
      if (!r.source) err(date, `"${r.item}" has no source`);
      else if (!/^https?:\/\/\S+$/.test(r.source) && !/^Worked out/i.test(r.source)) err(date, `"${r.item}" source is neither a link nor "Worked out"`);
      if (/^Worked out/i.test(r.source) && !r.notes) err(date, `"${r.item}" is worked out but the notes don't say how`);
      if (!r.item) err(date, 'a row has no item name');
      else if (r.item.length > 22 && chart === 'Bars') err(date, `"${r.item}" is too long for a bar label (22 max)`);
      checkWorkedSum(r, date, err);
      const key = `${r.question}|${r.item}`.toLowerCase();
      if (chart !== 'Pie' && seen.has(key) && seen.get(key) !== date) err(date, `"${r.item}" already used on ${seen.get(key)} for the same question`);
      if (chart === 'Pie' && seen.has(`pie|${r.item}`.toLowerCase())) err(date, `pie "${r.item}" already used on ${seen.get(`pie|${r.item}`.toLowerCase())}`);
      seen.set(chart === 'Pie' ? `pie|${r.item}`.toLowerCase() : key, date);
    }
    if (CHART_FOR_WEEKDAY[weekday] !== chart) err(date, `${chart} on a ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][weekday]}; the week runs Bars Mon-Fri, Pie Sat, Slope Sun`);

    if (chart === 'Bars') checkBars(rs, date, err, warn);
    else if (chart === 'Pie') checkPie(rs, date, err, warn);
    else if (chart === 'Slope') checkSlope(rs, date, err);
    else err(date, `unknown chart "${chart}"`);

    const topic = chart === 'Pie' ? null : rs[0].topic;
    if (topic && rs.some((r) => r.topic !== topic)) err(date, 'rows disagree on the topic');
    days.push({ date, chart, title: rs[0].question, topic });
  }

  // no gaps between the first and last day
  if (dates.length) {
    for (let d = isoDay(dates[0]); d <= isoDay(dates.at(-1)); d++) if (!byDate.has(fromDay(d))) err(fromDay(d), 'no puzzle on this day');
    const left = isoDay(dates.at(-1)) - isoDay(today);
    if (left < RUNWAY_DAYS) warn(dates.at(-1), `puzzles run out in ${left} day(s); keep at least ${RUNWAY_DAYS} ahead`);
  }

  // topics spread out: not on two days running, and no more than two days of one topic in a week
  const topical = days.filter((d) => d.topic);
  for (let i = 1; i < topical.length; i++) {
    const a = topical[i - 1], b = topical[i];
    if (a.topic === b.topic && isoDay(b.date) - isoDay(a.date) === 1) warn(b.date, `${b.topic} two days running (${a.title} / ${b.title})`);
  }
  const weeks = new Map();
  for (const d of topical) {
    const n = isoDay(d.date), monday = fromDay(n - ((new Date(n * 864e5).getUTCDay() + 6) % 7));
    const k = `${monday}|${d.topic}`;
    weeks.set(k, (weeks.get(k) || 0) + 1);
  }
  for (const [k, n] of weeks) if (n > 2) { const [monday, t] = k.split('|'); warn(`week of ${monday}`, `${n} days of ${t}; spread them out (2 max)`); }

  return { errors, warnings, days };
}

function same(rs, field, date, err) {
  const v = new Set(rs.map((r) => r[field]));
  if (v.size > 1) err(date, `rows disagree on ${field}: ${[...v].map((x) => `"${x}"`).join(' / ')}`);
}

function checkBars(rs, date, err, warn) {
  const given = rs.filter((r) => r.role === 'Given'), answers = rs.filter((r) => r.role === 'Answer');
  if (given.length !== 1 || answers.length !== 4 || rs.length !== 5) return err(date, `bars need 1 Given and 4 Answer rows (has ${given.length} and ${answers.length})`);
  for (const f of ['question', 'unit', 'subtitle']) same(rs, f, date, err);
  if (!rs[0].unit) err(date, 'no unit');
  const g = given[0], gv = toNum(g.answer);
  if (!(gv > 0)) err(date, 'the given value must be above zero');
  if (!/\b(is|are) given\b/.test(g.subtitle)) warn(date, 'subtitle should say which bar is given ("X is given.")');
  const names = new Set();
  for (const r of answers) {
    const v = toNum(r.answer);
    if (names.has(r.item)) err(date, `"${r.item}" appears twice`);
    names.add(r.item);
    if (v >= gv) err(date, `"${r.item}" (${r.answer}) must be below the given bar (${g.answer})`);
    else if (v < 0.08 * gv) err(date, `"${r.item}" is ${Math.round((100 * v) / gv)}% of the given bar; 8% is the minimum`);
    else if (v < SHORT_BAR * gv) warn(date, `"${r.item}" is a short bar (${Math.round((100 * v) / gv)}% of the given)`);
    if (r.then) err(date, `"${r.item}" has a "then" value, which only slopes use`);
  }
  const vals = answers.map((r) => toNum(r.answer));
  if (new Set(vals).size < vals.length) warn(date, 'two answers are exactly equal');
}

function checkPie(rs, date, err) {
  if (rs.length !== 4) return err(date, `pies need 4 rows (has ${rs.length})`);
  for (const r of rs) {
    const v = toNum(r.answer);
    if (r.role !== 'Answer') err(date, `pie "${r.item}" role must be Answer`);
    if (r.unit !== '%') err(date, `pie "${r.item}" unit must be %`);
    if (v < 10 || v > 90) err(date, `pie "${r.item}" is ${v}%; pies must be 10-90%`);
    if (!r.subtitle) err(date, `pie "${r.item}" needs its own subtitle`);
    // a single stated percentage in the notes must round to the answer
    const stated = [...r.notes.matchAll(/(\d+(?:\.\d+)?)%/g)].map((m) => Number(m[1]));
    if (stated.length === 1 && Math.abs(stated[0] - v) > 1) err(date, `pie "${r.item}" answer ${v}% but the notes say ${stated[0]}%`);
  }
}

function checkSlope(rs, date, err) {
  if (rs.length !== 4) return err(date, `slopes need 4 rows (has ${rs.length})`);
  for (const f of ['question', 'unit', 'subtitle']) same(rs, f, date, err);
  const years = (rs[0].subtitle.match(/\b(1[89]\d\d|20\d\d)\b/g) || []);
  if (years.length < 2) return err(date, 'slope subtitle must name both years, then first');
  if (Number(years[0]) >= Number(years[1])) err(date, `slope years run backwards (${years[0]} then ${years[1]})`);
  for (const r of rs) {
    if (!numeric(r.then)) { err(date, `slope "${r.item}" needs a numeric "then" value`); continue; }
    // notes like "68.6 in 1950; 81.3 in 2023" must agree with the rounded values
    for (const [col, yr] of [['then', years[0]], ['answer', years[1]]]) {
      const m = r.notes.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s+in\\s+${yr}`));
      if (!m) continue;
      const tol = 0.5 * 10 ** -places(r[col]) + 1e-9;
      if (Math.abs(Number(m[1]) - Number(r[col])) > tol) err(date, `slope "${r.item}" ${col} is ${r[col]} but the notes say ${m[1]} in ${yr}`);
    }
  }
}

// "Worked out: 78,803 of 244,381 km² = 32.2%" -> the sum must be right
function checkWorkedSum(r, date, err) {
  const m = r.notes.match(/([\d,]+(?:\.\d+)?)\s*[a-zA-Z²]*\s+of\s+([\d,]+(?:\.\d+)?)[^=]*=\s*(\d+(?:\.\d+)?)%/);
  if (!m) return;
  const pct = (100 * toNum(m[1])) / toNum(m[2]);
  if (Math.abs(pct - Number(m[3])) > 0.15) err(date, `"${r.item}" notes say ${m[1]} of ${m[2]} = ${m[3]}%, but it is ${pct.toFixed(1)}%`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const text = readFileSync(new URL('../data/questions.csv', import.meta.url), 'utf8');
  const { errors, warnings, days } = checkBank(text);
  console.log(`${days.length} days, ${days[0]?.date} to ${days.at(-1)?.date}\n`);
  console.log('Topics by week:');
  let week = '';
  for (const d of days) {
    const n = isoDay(d.date), monday = fromDay(n - ((new Date(n * 864e5).getUTCDay() + 6) % 7));
    if (monday !== week) { week = monday; process.stdout.write(`\n  w/c ${monday}: `); }
    process.stdout.write(`${d.topic || 'pie'}  `);
  }
  console.log('\n');
  for (const e of errors) console.log(`ERROR    ${e}`);
  for (const w of warnings) console.log(`warning  ${w}`);
  console.log(`\n${errors.length} error(s), ${warnings.length} warning(s)`);
  process.exitCode = errors.length ? 1 : 0;
}
