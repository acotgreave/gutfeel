// The Gutfeel admin hub. Everything under /admin is behind Cloudflare Access and the worker's own token check.
// Four sections, one per tab (#signups, #results, #puzzles, #questions); each loads the first time it's opened.
import { el, td } from './util.js';
import { showResults } from './results.js';
import { showPuzzles } from './puzzles.js';
import { showQuestions } from './questions.js';

// ----- sign-ups -----
function showSignups() {
  const launch = document.getElementById('launch');
  const tester = document.getElementById('tester');
  const find = document.getElementById('find');
  const rows = document.getElementById('rows');
  const count = document.getElementById('count');
  const csv = document.getElementById('csv');
  let all = [];

  const filters = () => {
    const q = new URLSearchParams();
    if (launch.value) q.set('launch', launch.value);
    if (tester.value) q.set('tester', tester.value);
    return q.toString();
  };
  const day = (iso) => (iso ? iso.slice(0, 16).replace('T', ' ') : '');

  function draw() {
    const needle = find.value.trim().toLowerCase();
    const shown = all.filter((s) => !needle || s.email.includes(needle));
    rows.textContent = '';
    for (const s of shown) {
      const del = el('button', { type: 'button', class: 'del' }, 'Delete');
      del.addEventListener('click', () => remove(s.email));
      rows.append(el('tr', {}, td(s.email, 'em'), td(s.launch ? 'Yes' : 'No', s.launch ? 'y' : 'n'), td(s.tester ? 'Yes' : 'No', s.tester ? 'y' : 'n'),
        td(s.source || ''), td(day(s.created_at)), td(s.updated_at !== s.created_at ? day(s.updated_at) : ''), el('td', {}, del)));
    }
    const testers = all.filter((s) => s.tester).length, launches = all.filter((s) => s.launch).length;
    count.textContent = `${all.length} ${all.length === 1 ? 'sign-up' : 'sign-ups'} (${launches} launch news, ${testers} testers)`
      + (shown.length !== all.length ? `, ${shown.length} shown` : '');
  }

  function load() {
    const q = filters();
    csv.href = `/admin/api/signups.csv${q ? `?${q}` : ''}`;
    fetch(`/admin/api/signups${q ? `?${q}` : ''}`, { credentials: 'same-origin' })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((b) => { all = b.signups; draw(); })
      .catch((e) => { count.textContent = `Couldn't load the list (${e.message}). Try reloading the page.`; });
  }

  function remove(email) {
    if (!confirm(`Delete ${email} from the list? This can't be undone.`)) return;
    fetch(`/admin/api/signups?email=${encodeURIComponent(email)}`, { method: 'DELETE', credentials: 'same-origin', headers: { 'x-gutfeel-admin': '1' } })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(load)
      .catch((e) => alert(`Couldn't delete (${e.message}).`));
  }

  launch.addEventListener('change', load);
  tester.addEventListener('change', load);
  find.addEventListener('input', draw);
  load();
}

// ----- tabs -----
const SECTIONS = { signups: showSignups, results: showResults, puzzles: showPuzzles, questions: showQuestions };
const opened = new Set();

function show() {
  const name = SECTIONS[location.hash.slice(1)] ? location.hash.slice(1) : 'signups';
  for (const s of document.querySelectorAll('.panel')) s.hidden = s.id !== name;
  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.dataset.tab === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.title = `${document.querySelector(`.tabs a[data-tab="${name}"]`).textContent} · Gutfeel admin`;
  if (!opened.has(name)) {
    opened.add(name);
    const panel = document.getElementById(name);
    Promise.resolve(SECTIONS[name](panel)).catch((e) => {
      const status = panel.querySelector('[data-status]');
      if (status) status.textContent = `Couldn't load this (${e.message}). Try reloading the page.`;
    });
  }
}
window.addEventListener('hashchange', show);
show();
