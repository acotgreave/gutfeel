// Moving a player's history to the new address, and the early-player badges.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pack, unpack, movedLink, readMoveHash, mergeMoved } from '../js/move.js';
import { firstPlayed, badgeFor } from '../js/badges.js';

const at = (iso, h = 12) => new Date(`${iso}T${String(h).padStart(2, '0')}:00:00`).getTime();
const res = (iso, score = 70, extra = {}) => ({ number: 1, type: 'bars', live: true, score, scores: [score, score, score, score], at: at(iso), ...extra });
const saved = (n = 21) => {
  const results = {};
  for (let i = 0; i < n; i++) { const d = new Date(2026, 10, 30 + i); const iso = d.toISOString().slice(0, 10); results[iso] = res(iso, 50 + (i % 40)); }
  return { results, flags: { onboarded: true, tip_bars: true, scienceShown: true }, settings: { units: 'us', hand: 'left' }, playerId: 'f53e3b0c-f9cb-4181-9036-a1c6478d202e', arm: 'blue' };
};

test('packed history comes back exactly, and three weeks of play fits easily in a link', async () => {
  const s = saved(21);
  const p = await pack(s);
  assert.ok(p.length < 4000, `packed to ${p.length} characters`);
  assert.match(p, /^[zp][A-Za-z0-9_-]+$/);   // safe in a link as it is
  assert.deepEqual(await unpack(p), s);
});

test('broken or foreign data unpacks to nothing', async () => {
  assert.equal(await unpack('zNOTVALID'), null);
  assert.equal(await unpack('x' + 'a'.repeat(10)), null);
  assert.equal(await unpack(''), null);
  assert.equal(await unpack(null), null);
});

test('the moved link keeps the query and the page, and a reader finds both again', async () => {
  const link = await movedLink('https://playgutfeel.com/play/', '?tester=1', '#/play/2026-12-14', saved(3));
  assert.ok(link.startsWith('https://playgutfeel.com/play/?tester=1#gfmove='));
  const hash = link.slice(link.indexOf('#'));
  const m = readMoveHash(hash);
  assert.equal(m.route, '#/play/2026-12-14');
  assert.deepEqual((await unpack(m.packed)).results, saved(3).results);
  // nothing played: a plain move
  assert.equal(await movedLink('https://playgutfeel.com/play/', '', '#/stats', { results: {} }), 'https://playgutfeel.com/play/#/stats');
  // an ordinary hash is not a move, and a strange route is dropped
  assert.equal(readMoveHash('#/archive'), null);
  assert.equal(readMoveHash('#gfmove=zabc&r=' + encodeURIComponent('javascript:alert(1)')).route, '');
});

test('moving into an empty new address takes everything, including the anonymous id', () => {
  const s = saved(5);
  const { state, moved } = mergeMoved({ results: {}, flags: { src: 'share' }, playerId: 'new-id-12345' }, s, '2026-12-16');
  assert.equal(moved, 5);
  assert.equal(state.playerId, s.playerId);
  assert.deepEqual(state.settings, s.settings);
  assert.equal(state.flags.tip_bars, true);
  assert.equal(state.flags.src, 'share');   // kept from here
  assert.equal(state.flags.movedOn, '2026-12-16');
});

test('moving into a new address already played on merges by day, first play wins, and keeps this id', () => {
  const old = saved(3);
  const day = Object.keys(old.results)[2];
  const here = { results: { [day]: { ...res(day, 99), at: old.results[day].at + 3600e3 }, '2026-12-20': res('2026-12-20', 40) },
    flags: {}, settings: { units: 'metric' }, playerId: 'here-id-1234' };
  const { state, moved } = mergeMoved(here, old, '2026-12-20');
  assert.equal(moved, 3);                               // two new days, and the earlier play of the shared day
  assert.equal(state.results[day].score, old.results[day].score);
  assert.equal(state.results['2026-12-20'].score, 40);
  assert.equal(state.playerId, 'here-id-1234');         // a link can't take over a history already here
  assert.deepEqual(state.settings, { units: 'metric' });
});

test('junk in moved data is left out', () => {
  const { state, moved } = mergeMoved({ results: {}, flags: {} }, {
    results: { 'not-a-date': res('2026-12-01'), '2026-12-01': { score: 'lots' }, '2026-12-02': res('2026-12-02') },
    playerId: '<script>', flags: 'x' }, '2026-12-16');
  assert.equal(moved, 1);
  assert.deepEqual(Object.keys(state.results), ['2026-12-02']);
  assert.equal(state.playerId, undefined);
  assert.equal(mergeMoved({ results: {} }, null, '2026-12-16').moved, 0);
});

test('first played: by when it was played, never previews or practice', () => {
  assert.equal(firstPlayed({}), null);
  assert.equal(firstPlayed({ '2027-01-20': res('2027-01-20'), '2027-01-05': { ...res('2027-01-05'), preview: true } }), '2027-01-20');
  // an old puzzle played later from the archive counts from the day it was played
  assert.equal(firstPlayed({ '2026-12-01': { ...res('2026-12-01'), at: at('2027-01-15') } }), '2027-01-15');
});

test('founding player before the beta opens, beta tester before launch, nothing after', () => {
  const cfg = { founderBefore: '2027-01-11', betaBefore: '2027-02-08' };
  assert.equal(badgeFor({ '2026-11-30': res('2026-11-30'), '2027-02-01': res('2027-02-01') }, cfg).kind, 'founder');
  assert.equal(badgeFor({ '2027-01-10': res('2027-01-10') }, cfg).kind, 'founder');
  const b = badgeFor({ '2027-01-11': res('2027-01-11') }, cfg);
  assert.equal(b.kind, 'beta');
  assert.equal(b.since, '2027-01-11');
  assert.equal(b.name, 'Beta tester');
  assert.equal(badgeFor({ '2027-02-08': res('2027-02-08') }, cfg), null);
  assert.equal(badgeFor({}, cfg), null);
  assert.equal(badgeFor({ '2026-12-01': res('2026-12-01') }, { founderBefore: '', betaBefore: '' }), null);
});

test('a shared result names the badge after the chart type; no badge, no change', async () => {
  const { shareText } = await import('../js/share.js');
  const r = { score: 72, rows: [80, 70, 60, 78] };
  const p = { number: 9, type: 'bars' };
  const head = (b) => shareText(p, r, 3, b).split('\n')[0];
  assert.match(head({ emoji: '🌱', name: 'Founding player' }), / · Bars · 🌱 Founding player$/);
  assert.match(head(null), / · Bars$/);
});
