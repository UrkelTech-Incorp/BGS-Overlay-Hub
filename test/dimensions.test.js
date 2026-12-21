'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHub, OVERLAYS } = require('../src/hub');
const { DIMENSIONS } = require('../src/dimensions');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bgs-dims-'));
async function withHub(dir, fn) {
  const hub = createHub({ port: 0, host: '127.0.0.1', configFile: dir ? path.join(dir, 'config.json') : null, platform: 'linux', pcAudio: false, artLookup: false, log: () => {} });
  const port = await hub.start();
  const base = 'http://127.0.0.1:' + port;
  const call = async (p, method = 'GET', body) => { const r = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.json(); } catch {} return { status: r.status, j, text: null }; };
  try { await fn({ base, call, hub }); } finally { await hub.stop(); }
}

test('dimension catalog covers all 39 overlays and 16 tiers', async () => {
  await withHub(null, async ({ call }) => {
    const { status, j } = await call('/api/dimensions/catalog');
    assert.equal(status, 200);
    assert.deepEqual(j.visualizers.slice().sort(), OVERLAYS.slice().sort());
    assert.equal(j.visualizers.length, 39);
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
