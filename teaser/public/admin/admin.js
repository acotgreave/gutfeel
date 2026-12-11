// The sign-up list. Everything under /admin is behind Cloudflare Access and the worker's own token check.
(function () {
  var launch = document.getElementById('launch');
  var tester = document.getElementById('tester');
  var find = document.getElementById('find');
  var rows = document.getElementById('rows');
  var count = document.getElementById('count');
  var csv = document.getElementById('csv');
  var all = [];

  function filters() {
    var q = new URLSearchParams();
    if (launch.value) q.set('launch', launch.value);
    if (tester.value) q.set('tester', tester.value);
    return q.toString();
  }
  function day(iso) { return iso ? iso.slice(0, 16).replace('T', ' ') : ''; }
  function td(text, cls) { var c = document.createElement('td'); c.textContent = text; if (cls) c.className = cls; return c; }

  function draw() {
    var needle = find.value.trim().toLowerCase();
    var shown = all.filter(function (s) { return !needle || s.email.indexOf(needle) !== -1; });
    rows.textContent = '';
    shown.forEach(function (s) {
      var tr = document.createElement('tr');
      tr.append(td(s.email, 'em'), td(s.launch ? 'Yes' : 'No', s.launch ? 'y' : 'n'), td(s.tester ? 'Yes' : 'No', s.tester ? 'y' : 'n'),
        td(s.source || ''), td(day(s.created_at)), td(s.updated_at !== s.created_at ? day(s.updated_at) : ''));
      var cell = document.createElement('td');
      var del = document.createElement('button');
      del.type = 'button'; del.className = 'del'; del.textContent = 'Delete';
      del.addEventListener('click', function () { remove(s.email); });
      cell.append(del); tr.append(cell);
      rows.append(tr);
    });
    var testers = all.filter(function (s) { return s.tester; }).length;
    var launches = all.filter(function (s) { return s.launch; }).length;
    count.textContent = all.length + (all.length === 1 ? ' sign-up' : ' sign-ups') + ' (' + launches + ' launch news, ' + testers + ' testers)'
      + (shown.length !== all.length ? ', ' + shown.length + ' shown' : '');
  }

  function load() {
    var q = filters();
    csv.href = '/admin/api/signups.csv' + (q ? '?' + q : '');
    fetch('/admin/api/signups' + (q ? '?' + q : ''), { credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (b) { all = b.signups; draw(); })
      .catch(function (e) { count.textContent = 'Couldn\'t load the list (' + e.message + '). Try reloading the page.'; });
  }

  function remove(email) {
    if (!confirm('Delete ' + email + ' from the list? This can\'t be undone.')) return;
    fetch('/admin/api/signups?email=' + encodeURIComponent(email), { method: 'DELETE', credentials: 'same-origin', headers: { 'x-gutfeel-admin': '1' } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(load)
      .catch(function (e) { alert('Couldn\'t delete (' + e.message + ').'); });
  }

  launch.addEventListener('change', load);
  tester.addEventListener('change', load);
  find.addEventListener('input', draw);
  load();
})();
