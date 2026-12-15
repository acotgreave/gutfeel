// Everything is kept on the player's own device. No accounts.
import { addDays } from './util.js';

const KEY = 'gutfeel.v1';
export const ARMS = ['blue', 'orange'];

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode: play on without saving */ }
}

export function state() {
  const s = load();
  s.results ??= {};      // date -> { score, scores[], guesses[], squares[], type, number, live, percentile? }
  s.settings ??= { hand: 'right', speed: 'calm', skip: true, reduce: false, easy: false };
  s.settings.units ??= 'metric';   // 'metric' or 'us' (feet, miles, square miles, °F, lb)
  s.flags ??= {};        // scienceShown, onboarded, tip_bars / tip_pies / tip_slopes, tester
  s.playerId ??= (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
  // The colour test ended on 11 Dec 2026: everyone plays in blue now, including players who had orange.
  // ?arm=orange still shows the old orange, for testers only.
  const forced = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('arm') : null;
  s.arm = ARMS.includes(forced) ? forced : 'blue';
  save(s);
  return s;
}

export function saveResult(date, result) {
  const s = state();
  s.results[date] = result;
  save(s);
}

// Tester mode only: forget one day's result, or all of them, so a puzzle can be played again.
export function clearResult(date) {
  const s = state();
  delete s.results[date];
  save(s);
}
export function clearResults() {
  const s = state();
  s.results = {};
  save(s);
}

export function setSetting(key, value) {
  const s = state();
  s.settings[key] = value;
  save(s);
}

// Forget the tutorial tips (first-play hints, the drag hand, How to play on first visit) so they show again.
export function resetTips() {
  const s = state();
  for (const k of Object.keys(s.flags)) if (k.startsWith('tip_') || k === 'onboarded') delete s.flags[k];
  save(s);
}

export function setFlag(key, value = true) {
  const s = state();
  s.flags[key] = value;
  save(s);
}

// Streaks count only puzzles played on their own day ("live").
export function streaks(today) {
  const { results } = state();
  const live = new Set(Object.entries(results).filter(([, r]) => r.live).map(([d]) => d));
  let current = 0;
  let d = live.has(today) ? today : addDays(today, -1);
  while (live.has(d)) { current++; d = addDays(d, -1); }
  let best = 0, run = 0;
  const dates = [...live].sort();
  for (let i = 0; i < dates.length; i++) {
    run = i > 0 && addDays(dates[i - 1], 1) === dates[i] ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return { current, best, played: Object.keys(results).length };
}

// Tester mode only (?reset=1): wipe this browser back to a first visit (results, streaks, tips, onboarding,
// the feedback prompt), but keep tester mode, the colour, the settings and the anonymous id.
export function resetAll() {
  const s = state();
  s.results = {};
  s.flags = { tester: true };
  save(s);
}

// The whole saved state as stored, for carrying to the new address (js/move.js), and writing it back.
export function rawState() { return load(); }
export function replaceState(s) { save(s); }
