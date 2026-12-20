/* Damp Surveyor Jobs: the apply form (scripts/jobs-site.js) sent to /api/lead as an application
   (lib/recruits.js). Field errors are shown where they belong; nothing is stored in the browser. */
(function () {
  'use strict';
  var form = document.getElementById('apply-form');
  if (!form) return;
  var done = document.getElementById('apply-done');
  var oops = document.getElementById('apply-error');
  function show(errors) {
    form.querySelectorAll('[data-err]').forEach(function (e) { e.textContent = (errors && errors[e.getAttribute('data-err')]) || ''; });
  }
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    oops.textContent = ''; show(null);
    var f = new FormData(form);
    var body = {
      op: 'apply', name: f.get('name'), phone: f.get('phone'), email: f.get('email'), district: f.get('district'),
      region: f.get('region'), quals: f.getAll('quals'), capacity: f.get('capacity'), consent: form.consent.checked
    };
    var button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      var res = await fetch('/api/lead', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      var data = await res.json().catch(function () { return null; });
      if (res.ok && data && data.ok) { form.hidden = true; done.hidden = false; done.scrollIntoView({ block: 'center' }); return; }
      if (data && data.errors) { show(data.errors); var first = form.querySelector('[name="' + Object.keys(data.errors)[0] + '"]'); if (first) first.focus(); }
      else oops.textContent = res.status === 429 ? 'Too many tries. Wait a few minutes and send it again.' : 'That did not send. Try again in a moment.';
    } catch (err) {
      oops.textContent = 'That did not send. Check your connection and try again.';
    } finally { button.disabled = false; }
  });
})();
