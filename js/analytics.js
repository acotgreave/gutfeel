// Product events. Anonymous: no names, no emails, only the random player id kept on the device.
// Events: puzzle_opened, guesses_locked, reveal_finished (watched|skipped), score, shared (method), returned,
// about_opened, feedback_shown, feedback_rated (rating), feedback_dismissed, name_voted (name), tip_clicked (from),
// books_clicked, science_unlocked, science_opened. Every event also carries arm (blue|orange).
// With analytics: 'own' each one goes to the results service (/api/event), with where the player first
// came from (?src= on their first visit, e.g. "share"), the game version and whether tester mode is on.
import { CONFIG } from './config.js';
import { state } from './storage.js';

export function track(event, props = {}) {
  const s = state();
  props = { ...props, arm: s.arm };  // the colour test: compare everything by arm
  if (CONFIG.analytics === 'own' && CONFIG.apiBase) {
    const { date = null, ...detail } = props;
    const body = JSON.stringify({ playerId: s.playerId, event, date, detail, src: s.flags.src || null,
      version: CONFIG.version, tester: !!s.flags.tester });
    // keepalive: a share or a tip link can leave the page before the request finishes. Fails quietly.
    try { fetch(`${CONFIG.apiBase}/api/event`, { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => {}); } catch { /* never in the way of play */ }
  } else if (CONFIG.analytics === 'plausible' && typeof window.plausible === 'function') {
    window.plausible(event, { props });
  } else {
    console.debug('[gutfeel]', event, props);
  }
}

// Where this player first came from: ?src= or ?utm_source= on their first visit (share links end ?src=share).
// Kept once, on the device; later links don't change it.
export function sourceFrom(search) {
  const q = new URLSearchParams(search || '');
  return String(q.get('src') || q.get('utm_source') || '').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40);
}
