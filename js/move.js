// Moving a player's history from the old address to the new one.
// The browser keeps each address's saved results separately, so on the old address the game packs this
// browser's saved data into the new link, after a "#" (that part of a link is never sent to any server).
// The new address unpacks it, merges it with anything already saved there, and tidies the address.
//   old:  gutfeel.howtospeakdata.com/?x#/play/2026-12-14
//   new:  playgutfeel.com/play/?x#gfmove=<packed>&r=%23%2Fplay%2F2026-12-14
const MARK = '#gfmove=';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX = 200000;   // characters of packed data: far above a year of play, far below what links allow

const b64url = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64url = (text) => {
  const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};
const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

// 'z' + gzip where the browser can, else 'p' + plain
export async function pack(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === 'function') {
    try { return 'z' + b64url(await through(bytes, new CompressionStream('gzip'))); } catch { /* plain below */ }
  }
  return 'p' + b64url(bytes);
}
export async function unpack(text) {
  if (typeof text !== 'string' || text.length < 2 || text.length > MAX) return null;
  try {
    let bytes = unb64url(text.slice(1));
    if (text[0] === 'z') bytes = await through(bytes, new DecompressionStream('gzip'));
    else if (text[0] !== 'p') return null;
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch { return null; }
}

// The address to go to from the old one, carrying this browser's saved data.
export async function movedLink(movedTo, search, hash, saved) {
  const base = movedTo + (search || '');
  const has = saved && saved.results && Object.keys(saved.results).length;
  if (!has) return base + (hash || '');
  const packed = await pack(saved);
  if (packed.length > MAX) return base + (hash || '');   // too big to carry: move without it
  return `${base}${MARK}${packed}${hash ? `&r=${encodeURIComponent(hash)}` : ''}`;
}

// From the new address's hash: the packed data and the route to go on to, or null.
export function readMoveHash(hash) {
  if (!hash || !hash.startsWith(MARK)) return null;
  const rest = hash.slice(MARK.length);
  const amp = rest.indexOf('&r=');
  const packed = amp === -1 ? rest : rest.slice(0, amp);
  let route = '';
  if (amp !== -1) { try { route = decodeURIComponent(rest.slice(amp + 3)); } catch { route = ''; } }
  if (!route.startsWith('#/')) route = '';
  return { packed, route };
}

// Keep only what the game itself saves, in the shapes it saves them.
function clean(incoming) {
  if (!incoming || typeof incoming !== 'object') return null;
  const results = {};
  for (const [d, r] of Object.entries(incoming.results || {})) {
    if (DAY.test(d) && r && typeof r === 'object' && Number.isFinite(r.score)) results[d] = r;
  }
  const flags = incoming.flags && typeof incoming.flags === 'object' ? incoming.flags : {};
  const settings = incoming.settings && typeof incoming.settings === 'object' ? incoming.settings : null;
  const playerId = typeof incoming.playerId === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(incoming.playerId) ? incoming.playerId : null;
  return { results, flags, settings, playerId };
}

// Merge moved data into what the new address already has. Where both have a result for a day, the one
// played first counts (as it does for "better than X%"). The moved anonymous id is kept only if nothing
// has been played here yet, so a link made by someone else can't take over a history.
export function mergeMoved(current, incoming, today) {
  const inc = clean(incoming);
  if (!inc) return { state: current, moved: 0 };
  const cur = { ...current, results: { ...(current.results || {}) }, flags: { ...(current.flags || {}) } };
  const playedHere = Object.keys(cur.results).length > 0;
  let moved = 0;
  for (const [d, r] of Object.entries(inc.results)) {
    const here = cur.results[d];
    if (!here || (Number.isFinite(r.at) && Number.isFinite(here.at) && r.at < here.at)) { cur.results[d] = r; moved++; }
  }
  // flags: keep everything already set here; take the rest from the old address (tips seen, science unlocked...)
  for (const [k, v] of Object.entries(inc.flags)) if (!(k in cur.flags)) cur.flags[k] = v;
  if (inc.settings && !playedHere) cur.settings = { ...(cur.settings || {}), ...inc.settings };
  if (inc.playerId && !playedHere) cur.playerId = inc.playerId;
  cur.flags.movedOn = today;
  return { state: cur, moved };
}
