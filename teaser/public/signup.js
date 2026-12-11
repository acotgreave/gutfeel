// The sign-up form. Plain script (no modules) so the oldest in-app browsers run it; without it the form still posts.
(function () {
  var form = document.getElementById('form');
  var email = document.getElementById('email');
  var err = document.getElementById('err');
  var go = document.getElementById('go');
  var opened = Date.now();
  var q = new URLSearchParams(location.search);
  var MESSAGES = {
    email: 'Please check your email address.',
    choice: 'Tick at least one box so we know what to send you.',
    busy: 'Too many tries just now. Please wait a minute and try again.',
    net: 'That didn\'t go through. Please check your connection and try again.',
  };

  // where people came from: ?src=linkedin or ?utm_source=... on shared links
  document.getElementById('src').value = q.get('src') || q.get('utm_source') || '';

  function thanks() {
    document.getElementById('signup').hidden = true;
    var t = document.getElementById('thanks');
    t.hidden = false;
    t.focus();
  }
  function problem(code) {
    err.textContent = MESSAGES[code] || MESSAGES.net;
    email.setAttribute('aria-invalid', code === 'email' ? 'true' : 'false');
    if (code === 'email') email.focus();
  }

  // back from a no-JavaScript post
  if (q.get('thanks')) thanks();
  else if (q.get('error')) problem(q.get('error'));

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    err.textContent = '';
    var value = email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return problem('email');
    var launch = form.launch.checked, tester = form.tester.checked;
    if (!launch && !tester) return problem('choice');
    email.removeAttribute('aria-invalid');
    go.disabled = true;
    go.textContent = 'Sending…';
    fetch('/api/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: value, launch: launch, tester: tester, website: form.website.value,
        src: form.src.value, ref: document.referrer, t: Date.now() - opened,
      }),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) {
        if (r.ok && b.ok) thanks(); else problem(b.error);
      });
    }).catch(function () { problem('net'); }).then(function () {
      go.disabled = false;
      go.textContent = 'Keep me posted';
    });
  });
})();
