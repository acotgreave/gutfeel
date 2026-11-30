// Product events. Anonymous: no names, no emails, only the random player id kept on the device.
// Events: puzzle_opened, guesses_locked, reveal_finished (watched|skipped), score, shared (method), returned,
// feedback_shown, feedback_rated (rating), feedback_dismissed, name_voted (name), tip_clicked (from). Every event also carries arm (blue|orange).
import { CONFIG } from './config.js';
import { state } from './storage.js';

export function track(event, props = {}) {
  props = { ...props, arm: state().arm };  // the colour test: compare everything by arm
  if (CONFIG.analytics === 'plausible' && typeof window.plausible === 'function') {
    window.plausible(event, { props });
  } else {
    console.debug('[gutfeel]', event, props);
  }
}
