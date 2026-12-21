'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHub, OVERLAYS, DIMENSION_VISUALIZERS } = require('../src/hub');
const { DIMENSIONS, EFFECTS } = require('../src/dimensions');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bgs-dims-'));
async function withHub(dir, fn) {
  const hub = createHub({ port: 0, host: '127.0.0.1', configFile: dir ? path.join(dir, 'config.json') : null, platform: 'linux', pcAudio: false, artLookup: false, log: () => {} });
  const port = await hub.start();
  const base = 'http://127.0.0.1:' + port;
  const call = async (p, method = 'GET', body) => { const r = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.json(); } catch {} return { status: r.status, j, text: null }; };
  try { await fn({ base, call, hub }); } finally { await hub.stop(); }
}

test('dimension catalog covers all 41 overlays (39 + 2 Reptar) and 16 tiers', async () => {
  await withHub(null, async ({ call }) => {
    const { status, j } = await call('/api/dimensions/catalog');
    assert.equal(status, 200);
    assert.equal(OVERLAYS.length, 39);
    assert.deepEqual(j.visualizers.slice().sort(), DIMENSION_VISUALIZERS.slice().sort());
    assert.equal(j.visualizers.length, 41);
    assert.ok(j.visualizers.includes('djreptar') && j.visualizers.includes('rugratsreptar'));
    assert.deepEqual(j.dimensions, DIMENSIONS);
    assert.equal(j.dimensions.length, 16);
  });
});

test('hologram defaults to every tier 2D..16D; others default to un-customised 2D', async () => {
  await withHub(null, async ({ call, base }) => {
    const h = (await call('/api/dimensions/visualizers/hologram')).j;
    assert.deepEqual(h.enabledDimensions, DIMENSIONS);
    assert.equal(h.customized, true);
    const c = (await call('/api/dimensions/visualizers/card')).j;
    assert.deepEqual(c.enabledDimensions, ['2D']);
    assert.equal(c.customized, false);
    const html = await (await fetch(base + '/overlay/hologram')).text();
    assert.match(html, /window\.BGS_DIMENSIONS=\{"visualizer":"hologram","enabledDimensions":\["2D","2\.5D","3D"/);
    assert.ok(html.indexOf('/lib/bgs-dimensions.js') < html.indexOf('/lib/hub.js'));
  });
});

test('saving one visualizer never changes another, validates input, and persists across restart', async () => {
  const dir = tmp();
  await withHub(dir, async ({ call }) => {
    const r = await call('/api/dimensions/visualizers/echocard', 'PUT', { enabledDimensions: ['6D', '2D', '4D', '4D'] });
    assert.equal(r.status, 200);
    assert.deepEqual(r.j.enabledDimensions, ['2D', '4D', '6D']);
    assert.deepEqual((await call('/api/dimensions/visualizers/echowave')).j.enabledDimensions, ['2D']);
    assert.equal((await call('/api/dimensions/visualizers/echocard', 'PUT', { enabledDimensions: [] })).status, 400);
    assert.equal((await call('/api/dimensions/visualizers/echocard', 'PUT', { enabledDimensions: ['99D'] })).status, 400);
    assert.equal((await call('/api/dimensions/visualizers/nope', 'PUT', { enabledDimensions: ['2D'] })).status, 404);
    assert.equal((await call('/api/visualizers/hologram', 'PUT', { enabledDimensions: ['2D', '3D'] })).status, 200); // starter alias
  });
  assert.ok(fs.existsSync(path.join(dir, 'visualizer-dimensions.json')));
  await withHub(dir, async ({ call }) => {
    assert.deepEqual((await call('/api/dimensions/visualizers/echocard')).j.enabledDimensions, ['2D', '4D', '6D']);
    assert.deepEqual((await call('/api/dimensions/visualizers/hologram')).j.enabledDimensions, ['2D', '3D']);
    const rs = await call('/api/dimensions/visualizers/hologram/reset', 'POST');
    assert.deepEqual(rs.j.enabledDimensions, DIMENSIONS);
    const cp = await call('/api/dimensions/copy', 'POST', { from: 'echocard', to: ['card', 'vinyl'] });
    assert.equal(cp.status, 200);
    assert.deepEqual((await call('/api/dimensions/visualizers/vinyl')).j.enabledDimensions, ['2D', '4D', '6D']);
  });
});

test('dimension selector page and settings link are served; existing config API untouched', async () => {
  await withHub(null, async ({ base, call }) => {
    const pg = await fetch(base + '/dimensions');
    assert.equal(pg.status, 200);
    assert.match(await pg.text(), /Dimension Control/);
    assert.match(await (await fetch(base + '/settings')).text(), /href="\/dimensions"/);
    const cfg = (await call('/api/config')).j;
    assert.ok(cfg.overlay && 'font' in cfg.overlay);
    assert.equal((await fetch(base + '/lib/bgs-fonts.js')).status, 200);
  });
});

test('all 16 tiers 2D..16D are marked supported with a named effect on every visualizer', async () => {
  assert.equal(DIMENSIONS.length, 16);
  await withHub(null, async ({ call }) => {
    const { j } = await call('/api/dimensions/catalog');
    for (const d of DIMENSIONS) {
      assert.equal(j.status[d], 'supported', d + ' status');
      assert.ok(j.labels[d] && j.descriptions[d], d + ' label/description');
      assert.ok(EFFECTS[d] && j.effects[d] === EFFECTS[d], d + ' effect key');
    }
    assert.equal(new Set(Object.values(EFFECTS)).size, 16, 'each tier has a distinct effect');
    for (const id of j.visualizers) for (const d of DIMENSIONS) assert.equal(j.capabilities[id][d], 'supported', id + ' ' + d);
    assert.ok(!JSON.stringify(j).includes('experimental'));
  });
});

test('every overlay route (all 41, incl. hologram, divinocat, djreptar, rugratsreptar) loads bgs-dimensions.js', async () => {
  const files = fs.readdirSync(path.join(__dirname, '..', 'public', 'overlays')).filter((f) => f.endsWith('.html'));
  assert.ok(files.length >= 41);
  await withHub(null, async ({ base }) => {
    for (const f of files) {
      const id = f.replace(/\.html$/, '');
      const r = await fetch(base + '/overlay/' + id);
      assert.equal(r.status, 200, id);
      const html = await r.text();
      assert.ok(html.includes('/lib/bgs-dimensions.js'), id + ' loads bgs-dimensions.js');
      assert.ok(html.includes('window.BGS_DIMENSIONS='), id + ' gets its saved stack injected');
    }
  });
});

test('runtime defines an active effect handler for every one of the 16 tiers', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'lib', 'bgs-dimensions.js'), 'utf8');
  for (const d of DIMENSIONS) {
    assert.ok(src.includes("FX['" + d + "'] = function"), d + ' handler');
    assert.ok(src.includes("EFFECT_KEYS['" + d + "'] = '" + EFFECTS[d] + "'"), d + ' effect key matches server');
  }
  assert.ok(src.includes('bgs-dimensions-fx-canvas'));
  assert.equal((src.match(/requestAnimationFrame\(loop\)/g) || []).length, 2, 'single shared rAF loop (start + reschedule)');
  assert.ok(src.includes('prefers-reduced-motion') && src.includes('pointer-events:none'));
});

test('/api/dimensions read/write/validation works for all 16 tiers individually and stacked', async () => {
  const dir = tmp();
  await withHub(dir, async ({ call }) => {
    for (const d of DIMENSIONS) {
      const w = await call('/api/dimensions/visualizers/divinocat', 'PUT', { enabledDimensions: [d] });
      assert.equal(w.status, 200, d);
      assert.deepEqual(w.j.enabledDimensions, [d]);
      assert.deepEqual((await call('/api/dimensions/visualizers/divinocat')).j.enabledDimensions, [d]);
    }
    for (const id of ['djreptar', 'rugratsreptar', 'hologram']) {
      const w = await call('/api/dimensions/visualizers/' + id, 'PUT', { enabledDimensions: DIMENSIONS.slice().reverse() });
      assert.equal(w.status, 200, id);
      assert.deepEqual(w.j.enabledDimensions, DIMENSIONS);
      const g = (await call('/api/dimensions/visualizers/' + id)).j;
      assert.deepEqual(g.enabledDimensions, DIMENSIONS);
      assert.equal(g.customized, true);
    }
    assert.equal((await call('/api/dimensions/visualizers/djreptar', 'PUT', { enabledDimensions: ['17D'] })).status, 400);
    assert.equal((await call('/api/dimensions/visualizers/rugratsreptar', 'PUT', { enabledDimensions: [] })).status, 400);
  });
  await withHub(dir, async ({ call, base }) => {
    assert.deepEqual((await call('/api/dimensions/visualizers/rugratsreptar')).j.enabledDimensions, DIMENSIONS);
    const html = await (await fetch(base + '/overlay/djreptar')).text();
    assert.match(html, /"visualizer":"djreptar","enabledDimensions":\["2D","2\.5D","3D"/);
  });
});
