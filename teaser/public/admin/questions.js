// Questions: the bank on GitHub (main), read only. Editing stays on GitHub, where the Rebuild puzzles
// workflow checks the file, rebuilds the puzzles and puts them live.
import { el, td, table, getJSON, prettyDate } from './util.js';

const RUN = { success: 'passed', failure: 'failed: nothing was pushed, the run says what to fix', cancelled: 'cancelled' };

export async function showQuestions(panel) {
  const status = panel.querySelector('[data-status]'), body = panel.querySelector('[data-body]');
  const q = await getJSON('/admin/api/questions');
  status.textContent = q.last
    ? `The bank runs to ${prettyDate(q.last)}: ${q.daysLeft} ${q.daysLeft === 1 ? 'day' : 'days'} left after today.`
    : 'The bank is empty.';
  if (q.daysLeft < 14) status.classList.add('warn');

  const actions = el('div', { class: 'bar' },
    el('a', { class: 'btn', href: q.editUrl, target: '_blank', rel: 'noopener' }, 'Edit questions.csv on GitHub'),
    el('a', { href: q.runsUrl, target: '_blank', rel: 'noopener' }, 'Rebuild puzzles runs'));
  body.append(actions);
  if (q.run) {
    const state = q.run.status === 'completed' ? (RUN[q.run.conclusion] || q.run.conclusion) : q.run.status.replace('_', ' ');
    body.append(el('p', { class: `note${q.run.conclusion === 'failure' ? ' warn' : ''}` }, 'Latest Rebuild puzzles run (',
      new Date(q.run.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), '): ',
      el('a', { href: q.run.url, target: '_blank', rel: 'noopener' }, state), '.'));
  }

  // the same check the workflow and npm test run (as of the last teaser deploy)
  const report = el('div', { class: 'card checks' }, el('h3', {}, `Check: ${q.errors.length} ${q.errors.length === 1 ? 'error' : 'errors'}, ${q.warnings.length} ${q.warnings.length === 1 ? 'warning' : 'warnings'}`));
  if (q.errors.length || q.warnings.length) {
    const ul = el('ul');
    q.errors.forEach((e) => ul.append(el('li', { class: 'err' }, `Error: ${e}`)));
    q.warnings.forEach((w) => ul.append(el('li', {}, w)));
    report.append(ul);
  }
  report.append(el('p', { class: 'note' }, 'The checker\'s rules are the ones bundled at the last teaser deploy; the workflow run above always uses the latest.'));
  body.append(report);

  body.append(el('h2', {}, `From today (${q.days.length} days)`));
  for (const d of q.days) {
    const card = el('div', { class: 'card pz' },
      el('div', { class: 'pzhead' }, el('small', {}, `${prettyDate(d.date)} · ${d.chart}${d.topic ? ` · ${d.topic}` : ''}`)),
      el('h3', {}, d.title));
    if (d.rows[0]?.subtitle) card.append(el('p', { class: 'note' }, d.rows[0].subtitle));
    const then = d.rows.some((r) => r.then);
    card.append(table(['Item', 'Role', 'Answer', ...(then ? ['Then'] : []), 'Unit', 'Notes'],
      d.rows.map((r) => el('tr', {}, td(r.item, 'em'), td(r.role, 'n'), td(r.answer), ...(then ? [td(r.then)] : []), td(r.unit, 'n'),
        el('td', { class: 'wrap' }, r.notes || '', r.source && /^https?:/.test(r.source)
          ? el('a', { href: r.source, target: '_blank', rel: 'noopener noreferrer', class: 'src' }, ' source') : null)))));
    body.append(card);
  }
}
