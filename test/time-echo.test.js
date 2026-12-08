// Time Echo pack (overlays 29-32): registered, listed, documented, wired to the shared runtime + dimension engine,
// brand-locked colours and fonts, no remote assets.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHub, OVERLAYS, VERSION } = require('../src/hub');
const ROOT = path.join(__dirname, '..');
const PACK = ['echocard', 'echowave', 'echoburst', 'echovinyl'];
const BRAND = ['#101923', '#087FCB', '#35C8FF', '#7846D8', '#B43EAD'];
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('the 4 Time Echo styles are registered after the 28 originals (gallery 29-32), listed and documented', () => {
  assert.deepEqual(OVERLAYS.slice(28, 32), PACK);
  assert.equal(new Set(OVERLAYS).size, OVERLAYS.length);
  const settings = read('public/settings.html'), readme = read('README.md'), shots = read('tools/post_shots.py');
  for (const d of PACK) {
    assert.match(settings, new RegExp(`\\['${d}',`), 'settings ' + d);
    assert.match(readme, new RegExp(`/overlay/${d}\\b`), 'readme ' + d);
    assert.match(shots, new RegExp(`\\('${d}',`), 'gallery ' + d);
  }
  assert.equal(VERSION, require('../package.json').version);
});

test('Time Echo pages use hub.js + the dimension engine + time-echo.js, flags, art binding, and brand colours only', () => {
  const sat = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16) / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; return { s: mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1)), l }; };
  for (const d of PACK) {
    const html = read(`public/overlays/${d}.html`);
    for (const lib of ['/lib/hub.js', '/lib/bgs-dimension-engine.js', '/lib/time-echo.js', '/lib/time-echo.css']) assert.ok(html.includes(lib), `${d} loads ${lib}`);
    assert.match(html, /const DIM_FLAGS = \{ enable4D: true, enable5D: true, enable6D: true \};/, d + ' DIM_FLAGS');
    assert.match(html, /TE\.setup\(\{ land: \[\d+, \d+\], port: \[\d+, \d+\]/, d + ' 16:9 + 9:16 layouts');
    assert.match(html, /BGS\.bindArt\(/, d + ' live cover (crossfade + branded placeholder)');
    assert.match(html, /D\.ghosts\(/, d + ' draws 4D ghosts'); assert.match(html, /D\.phase\(/, d + ' draws 6D phase light');
    assert.match(html, /registerBehavior|behavior: \w+_BEHAVIOR/, d + ' 5D behaviour table');
    for (const st of ['intro', 'groove', 'build', 'drop', 'breakdown', 'outro', 'idle']) assert.match(html, new RegExp(`\\b${st}:\\s+\\{`), `${d} behaviour row ${st}`);
    assert.match(html, /NO MUSIC PLAYING/, d + ' idle label');
    assert.doesNotMatch(html, /(src|href)=["']https?:/i, d + ' no remote assets');
    for (const h of html.match(/#[0-9a-fA-F]{6}\b/g) || []) { const { s, l } = sat(h); if (s > 0.35 && l > 0.15 && l < 0.85) assert.ok(BRAND.includes(h.toUpperCase()), `${d}: off-brand colour ${h}`); }
    const fonts = [...html.matchAll(/font:[^;"]*?\d+px(?:\/[\d.]+)?\s+'?([A-Za-z ]+?)'?[,;}]/g)].map((m) => m[1].trim());
    for (const f of fonts) assert.ok(['Rajdhani', 'Orbitron', 'Bebas Neue', 'Inter'].includes(f), `${d}: font ${f}`);
  }
});

test('Time Echo pages and assets are served', async () => {
  const hub = createHub({ port: 0, host: '127.0.0.1', configFile: null, platform: 'linux', pcAudio: false, spotifyTokenFile: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bgs-')), 't.json'), log: () => {} });
  const port = await hub.start(); const base = `http://127.0.0.1:${port}`;
  try {
    for (const p of ['/lib/time-echo.js', '/lib/time-echo.css', '/fonts/BebasNeue-Regular.ttf', '/samples/bgs-placeholder.png']) { const r = await fetch(base + p); assert.equal(r.status, 200, p); await r.arrayBuffer(); }
    for (const d of PACK) { const r = await fetch(`${base}/overlay/${d}`); assert.equal(r.status, 200, d); assert.match(await r.text(), /<div id="stage" data-w="\d+" data-h="\d+">/); }
  } finally { await hub.stop(); }
});
