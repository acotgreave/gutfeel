// Product events. Anonymous: no names, no emails, only the random player id kept on the device.
// Events: puzzle_opened, guesses_locked, reveal_finished (watched|skipped), score, shared (method), returned
import { CONFIG } from './config.js';

export function track(event, props = {}) {
  if (CONFIG.analytics === 'plausible' && typeof window.plausible === 'function') {
    window.plausible(event, { props });
  } else {
    console.debug('[gutfeel]', event, props);
  }
}
