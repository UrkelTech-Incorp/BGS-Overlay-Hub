// v1.4.1: title fitting for the Time Echo pack (shrink to fit -> wrap onto 2 lines -> marquee that starts at the beginning)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('card, burst and vinyl titles use TE.fitTitle (no plain marquee), ticker holds at the start of each song', () => {
  for (const d of ['echocard', 'echoburst', 'echovinyl']) {
    const html = read(`public/overlays/${d}.html`);
    assert.match(html, /TE\.fitTitle\(\$\('title'\)/, d + ' title fitted');
    assert.match(html, /TE\.fitTitle\(\$\('artist'\)/, d + ' artist fitted');
    assert.doesNotMatch(html, /BGS\.marquee\(|TE\.twoTone\(/, d + ' no legacy marquee');
  }
  const wave = read('public/overlays/echowave.html');
  assert.match(wave, /TICKER_HOLD_MS = \d+/); assert.match(wave, /holdLeft = TICKER_HOLD_MS/);
});

test('TE.fitTitle: order is one line, shrink, wrap, marquee; the marquee starts at x=0 and holds there', () => {
  const js = read('public/lib/time-echo.js');
  const i1 = js.indexOf('// 1 + 2: one line'), i3 = js.indexOf('// 3: wrap onto'), i4 = js.indexOf('// 4: genuinely long');
  assert.ok(i1 > 0 && i3 > i1 && i4 > i3, 'fit order');
  assert.match(js, /\{ transform: 'translateX\(0\)', opacity: 1, offset: 0 \}, \{ transform: 'translateX\(0\)', opacity: 1, offset: at\(S\) \}/, 'starts and holds at the beginning');
  assert.doesNotMatch(js, /direction: 'alternate'/, 'no backwards scroll');
  assert.match(js, /MQ_START_MS = 3500/);
  const css = read('public/lib/time-echo.css');
  assert.match(css, /\.mq-box\.ft-mq\{text-align:left\}/, 'marquee is left aligned (centred boxes clipped both sides)');
  assert.match(read('public/overlays/echoburst.html'), /\.ttl \.ft-line\{background:linear-gradient/, 'burst gradient on the fitted lines');
});
