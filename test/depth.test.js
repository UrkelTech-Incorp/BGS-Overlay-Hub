// Depth pack: 13 3D overlay styles (fx.js + depth3d.js), all bundled locally
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHub, OVERLAYS } = require('../src/hub');
const DEPTH = ['fiber', 'ember', 'cube', 'cloud', 'hologram', 'shadow', 'city', 'orbit', 'led', 'metal', 'aurora', 'shards', 'flow'];

test('the 13 Depth styles are registered, listed on the settings page and documented', () => {
  for (const d of DEPTH) assert.ok(OVERLAYS.includes(d), d);
  assert.equal(new Set(OVERLAYS).size, OVERLAYS.length, 'no duplicate overlay ids');
  const settings = fs.readFileSync(path.join(__dirname, '..', 'public', 'settings.html'), 'utf8');
  const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
  for (const d of DEPTH) { assert.match(settings, new RegExp(`\\['${d}',`), 'settings ' + d); assert.match(readme, new RegExp(`/overlay/${d}\\b`), 'readme ' + d); }
});

test('Depth pages load the shared runtime, size their stage and never pull from a CDN', async () => {
  const hub = createHub({ port: 0, host: '127.0.0.1', configFile: null, platform: 'linux', spotifyTokenFile: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bgs-')), 't.json'), log: () => {} });
  const port = await hub.start(); const base = `http://127.0.0.1:${port}`;
  try {
    for (const p of ['/lib/fx.js', '/lib/depth3d.js', '/lib/depth.css']) { const r = await fetch(base + p); assert.equal(r.status, 200, p); await r.arrayBuffer(); }
    for (const d of DEPTH) {
      const r = await fetch(`${base}/overlay/${d}`); assert.equal(r.status, 200, d);
      const html = await r.text();
      assert.match(html, /\/lib\/hub\.js/); assert.match(html, /\/lib\/fx\.js/, d + ' uses fx.js');
      assert.match(html, /<div id="stage" data-w="\d+" data-h="\d+">/, d + ' stage size');
      assert.doesNotMatch(html, /(src|href)=["']https?:/i, d + ' no remote assets');
      assert.doesNotMatch(html, /from ['"]https?:/i, d + ' no remote modules');
      if (/type="module"/.test(html)) assert.match(html, /"three":"\/vendor\/three\/three\.module\.min\.js"/, d + ' local three.js');
    }
  } finally { await hub.stop(); }
});

test('fx.js exposes the resolution, reduced-motion and history helpers', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'lib', 'fx.js'), 'utf8');
  for (const k of ['BGS.pixelScale', 'BGS.fitCanvas', 'BGS.reduced', 'prefers-reduced-motion', "'4k'", 'BGS.hist', 'maxdpr']) assert.ok(src.includes(k), k);
});
