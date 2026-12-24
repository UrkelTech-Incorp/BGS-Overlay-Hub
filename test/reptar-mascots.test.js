const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHub, OVERLAYS, VERSION } = require('../src/hub');

test('Reptar character studio adds two independent overlays without changing the 39-overlay gallery', async () => {
  assert.equal(OVERLAYS.length, 39);
  assert.equal(VERSION, '1.6.5');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bgs-reptar-'));
  const root = path.join(__dirname, '..');
  const config = path.join(dir, 'config.json');
  const mascots = path.join(root, 'data', 'reptar-mascots.json');
  const original = fs.readFileSync(mascots, 'utf8');
  const hub = createHub({ port: 0, host: '127.0.0.1', configFile: null, platform: 'linux', pcAudio: false, log: () => {} });
  const port = await hub.start(); const base = `http://127.0.0.1:${port}`;
  try {
    for (const name of ['djreptar', 'rugratsreptar']) {
      const r = await fetch(`${base}/overlay/${name}`);
      assert.equal(r.status, 200);
      assert.match(await r.text(), /role="img"/);
    }
    assert.equal((await fetch(base + '/mascots')).status, 200);
    const mascotImg = await fetch(base + '/mascots/dj-reptar-mascot.png');
    assert.equal(mascotImg.status, 200);
    assert.equal(mascotImg.headers.get('content-type'), 'image/png');
    let r = await fetch(base + '/api/mascots');
    let data = await r.json();
    assert.ok(data.characters.djreptar && data.characters.rugratsreptar);
    r = await fetch(base + '/api/mascots', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ djreptar: { intensity: 120, danceSpeed: 2.5, glow: 40, gradient: 'prism', enabled: true } }) });
    assert.equal(r.status, 200);
    data = await r.json();
    assert.equal(data.characters.djreptar.intensity, 100);
    assert.equal(data.characters.djreptar.danceSpeed, 1.8);
    assert.equal(data.characters.rugratsreptar.gradient, 'classic');
  } finally {
    await hub.stop();
    fs.writeFileSync(mascots, original);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
