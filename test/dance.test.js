// 3D dance overlays: bundled model, mocap data and three.js vendor files
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { createHub } = require('../src/hub');
const PUB = path.join(__dirname, '..', 'public');

test('mocap clips are valid: joints, frames, tempo and two synchronised dancers for salsa', () => {
  const m = JSON.parse(fs.readFileSync(path.join(PUB, 'mocap', 'clips.json'), 'utf8'));
  assert.match(m.source, /mocap\.cs\.cmu\.edu/); assert.match(m.license, /commercial/);
  assert.equal(m.fps, 30);
  const J = m.joints.length; for (const n of ['Hips', 'LeftHand', 'RightHand', 'LeftFoot', 'RightToeBase', 'Head_end', 'Neck1']) assert.ok(m.joints.includes(n), n);
  const ids = Object.keys(m.clips); assert.ok(ids.length >= 8);
  for (const id of ids) {
    const c = m.clips[id];
    assert.ok(c.frames >= 90, id + ' long enough');
    assert.ok(c.bpm > 50 && c.bpm < 200, id + ' bpm');
    assert.ok(c.beats.length >= 3 && c.beats.every((b) => b >= 0 && b < c.frames), id + ' beats');
    assert.equal(c.dancers.length, c.kind === 'pair' ? 2 : 1, id + ' dancers');
    for (const d of c.dancers) {
      assert.equal(d.length, c.frames * J * 3, id + ' data size');
      const hip = d[1], head = d[m.joints.indexOf('Head') * 3 + 1];   // frame 0, mm
      assert.ok(hip > 600 && hip < 1200, id + ' hip height ' + hip); assert.ok(head > hip, id + ' upright');
    }
  }
  assert.ok(ids.filter((i) => m.clips[i].kind === 'pair').length >= 2, 'salsa partner clips');
});

test('rigged model (CC0) is a valid glTF binary with the bones the retargeter needs', () => {
  const b = fs.readFileSync(path.join(PUB, 'models', 'business-man.glb'));
  assert.equal(b.toString('ascii', 0, 4), 'glTF');
  const len = b.readUInt32LE(12); const j = JSON.parse(b.toString('utf8', 20, 20 + len));
  const names = j.nodes.map((n) => n.name);
  for (const n of ['Hips', 'Chest', 'Neck', 'Head', 'UpperArm.L', 'LowerArm.R', 'Wrist.L', 'UpperLeg.R', 'LowerLeg.L', 'Foot.L', 'Foot.R']) assert.ok(names.includes(n), n);
  assert.ok(j.skins && j.skins.length >= 1);
});

test('three.js + dance engine are served locally (no CDN) with the right MIME types', async () => {
  const hub = createHub({ port: 0, host: '127.0.0.1', configFile: null, platform: 'linux', spotifyTokenFile: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bgs-')), 't.json'), log: () => {} });
  const port = await hub.start(); const base = `http://127.0.0.1:${port}`;
  try {
    for (const [p, type] of [['/vendor/three/three.module.min.js', /javascript/], ['/vendor/three/addons/loaders/GLTFLoader.js', /javascript/], ['/vendor/three/addons/postprocessing/UnrealBloomPass.js', /javascript/], ['/lib/neon-dance.js', /javascript/], ['/models/business-man.glb', /gltf-binary/], ['/mocap/clips.json', /json/]]) {
      const r = await fetch(base + p); assert.equal(r.status, 200, p); assert.match(r.headers.get('content-type'), type, p); await r.arrayBuffer();
    }
    for (const o of ['suit', 'duo']) {
      const html = await (await fetch(`${base}/overlay/${o}`)).text();
      assert.match(html, /\/lib\/neon-dance\.js/); assert.match(html, /"three":"\/vendor\/three\/three\.module\.min\.js"/);
      assert.doesNotMatch(html, /https?:\/\/(?!127\.0\.0\.1)[^"']*\.(js|glb)/, 'no remote scripts/models');
    }
  } finally { await hub.stop(); }
});
