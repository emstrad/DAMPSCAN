/* "How they found us" for anyone added by hand (lib/found-us.js, the owner, 1 Jan 2027): a caller or an email has no visit
   behind it, so this is the only way to know. Left at Not asked, nothing is saved. */
(function (global) {
  'use strict';
  var LIST = [['', 'Not asked'], ['google', 'Google search'], ['google_ad', 'A Google advert'], ['ai', 'ChatGPT or another AI'], ['friend', 'A friend or family'], ['agent', 'An estate agent'], ['social', 'Facebook or Instagram'], ['before', 'Used us before'], ['other', 'Somewhere else']];
  global.DSFOUND = { fill: function (s) { LIST.forEach(function (x) { var o = document.createElement('option'); o.value = x[0]; o.textContent = x[1]; s.appendChild(o); }); return s; } };
})(window);
