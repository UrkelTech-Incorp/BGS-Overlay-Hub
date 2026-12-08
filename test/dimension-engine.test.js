// BGS Dimension Engine (public/lib/bgs-dimension-engine.js): 4D TIME ECHO, 5D AWARENESS, 6D PHASE LIGHT
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const ENGINE_FILE = path.join(__dirname, '..', 'public', 'lib', 'bgs-dimension-engine.js');
const { createEngine, STATES, HARD_CAP, DEFAULT_THRESHOLDS } = require(ENGINE_FILE);
const { makeSynth } = require('./helpers/synth-audio');
const DT = 1000 / 60;

/** feed a plan [[scenario, seconds], ...] at 60 fps; returns the state timeline and kick count per segment */
function run(e, plan, o = {}) {
  const fr = makeSynth(o.seed || 5); let pos = o.positionMs ?? 60000; const timeline = []; const kicks = []; let k = 0;
  const off = e.onKick(() => k++);
  const segs = [];
  for (const [sc, sec] of plan) {
    k = 0; const seen = new Set();
    for (let t = 0; t < sec; t += 1 / 60) {
      e.feed({ spectrum: fr(sc, t, { length: sec }), playing: o.playing !== false && sc !== 'paused', positionMs: pos, durationMs: o.durationMs ?? 240000, trackKey: o.key || 'song' });
      e.update(DT); if (o.each) o.each(e, sc, t); pos += DT; seen.add(e.getState().state);
    }
    segs.push({ sc, end: e.getState().state, seen: [...seen], kicks: k });
  }
  off(); return segs;
}
const eng = (c) => createEngine(Object.assign({ source: 'manual' }, c || {}));

test('exposes the documented API and the seven states', () => {
  const e = eng();
  for (const m of ['init', 'registerElement', 'unregisterElement', 'getState', 'onStateChange', 'onKick', 'getAccentTint', 'update', 'commit', 'step', 'set', 'ghosts', 'echo', 'phase', 'registerBehavior', 'getBehavior', 'getAnticipation', 'getSpectrogram', 'setFlags', 'debugText']) assert.equal(typeof e[m], 'function', m);
  assert.deepEqual(STATES, ['intro', 'groove', 'build', 'drop', 'breakdown', 'outro', 'idle']);
  const s = e.getState(); assert.ok('state' in s && 'confidence' in s);
});

test('5D classifier: idle on silence and when paused', () => {
  const e = eng(); run(e, [['silence', 3]]); assert.equal(e.getState().state, 'idle');
  const p = eng(); run(p, [['groove', 6]], { playing: false }); assert.equal(p.getState().state, 'idle');
});

test('5D classifier: intro at the start of a track', () => {
  const e = eng(); const segs = run(e, [['intro', 10]], { positionMs: 0 });
  assert.equal(segs[0].end, 'intro'); assert.ok(e.getState().confidence > 0.3);
});

test('5D classifier: groove on a steady full beat', () => {
  const e = eng(); const segs = run(e, [['groove', 12]]); assert.equal(segs[0].end, 'groove');
});

test('5D classifier: build on rising energy, with 4D anticipation pre-brightening', () => {
  const e = eng(); let ant = 0; const segs = run(e, [['groove', 10], ['build', 8]], { each: (en, sc) => { if (sc === 'build') ant = Math.max(ant, en.getAnticipation()); } });
  assert.equal(segs[0].end, 'groove'); assert.equal(segs[1].end, 'build'); assert.ok(ant > 0.5, 'anticipation ' + ant);
});

test('5D classifier: drop right after a build, within ~1.5 s', () => {
  const e = eng(); let dropAt = null; let t = 0;
  e.onStateChange((s) => { if (s === 'drop' && dropAt === null) dropAt = t; });
  run(e, [['groove', 10], ['build', 8], ['drop', 6]], { each: () => { t += DT; } });
  assert.equal(e.getState().state, 'drop'); assert.ok(dropAt !== null && dropAt >= 18000 && dropAt < 19500, 'drop detected at ' + dropAt);
  assert.ok(e.getAnticipation() < 0.05, 'anticipation is spent by the drop');
});

test('5D classifier: breakdown when the beat drops out after a groove', () => {
  const e = eng(); const segs = run(e, [['groove', 14], ['breakdown', 8]]); assert.equal(segs[1].end, 'breakdown');
});

test('5D classifier: outro when energy falls near the end of the track', () => {
  const e = eng(); const segs = run(e, [['groove', 8], ['outro', 12]], { positionMs: 200000, durationMs: 225000 }); assert.equal(segs[1].end, 'outro');
});

test('5D classifier: the full synthetic song walks through every playing state in order', () => {
  const e = eng(); const order = []; e.onStateChange((s) => order.push(s));
  run(e, [['intro', 10], ['groove', 16], ['build', 8], ['drop', 12], ['breakdown', 10], ['groove', 10], ['outro', 12]], { positionMs: 0, durationMs: 78000 });
  for (const s of ['intro', 'groove', 'build', 'drop', 'breakdown', 'outro']) assert.ok(order.includes(s), s + ' in ' + order.join(' > '));
  assert.ok(order.indexOf('build') < order.indexOf('drop') && order.indexOf('drop') < order.indexOf('breakdown'));
  assert.ok(order.length <= 12, 'no flicker: ' + order.join(' > '));
});

test('thresholds are tunable', () => {
  const e = eng({ thresholds: { grooveMin: 0.95, breakdownBassMax: 0 } }); run(e, [['groove', 10]]);
  assert.notEqual(e.getState().state, 'groove'); assert.equal(e.getThresholds().grooveMin, 0.95);
  assert.equal(DEFAULT_THRESHOLDS.grooveMin, eng().getThresholds().grooveMin);
});

test('kicks fire on onset transients, not on a steady tone, silence or a timer', () => {
  const g = eng(); const segs = run(g, [['groove', 6]]); // 124 bpm -> ~12.4 kicks
  assert.ok(segs[0].kicks >= 10 && segs[0].kicks <= 14, 'groove kicks ' + segs[0].kicks);
  const t = eng(); let late = 0, tt = 0; t.onKick(() => { if (tt > 300) late++; }); run(t, [['tone', 6]], { each: () => { tt += DT; } });
  assert.equal(late, 0, 'steady tone must not kick');
  const s = eng(); assert.equal(run(s, [['silence', 6]])[0].kicks, 0);
  const b = eng(); assert.equal(run(b, [['breakdown', 6]])[0].kicks, 0, 'pads without transients');
});

test('idle collapses all three tiers to near-stillness', () => {
  const e = eng(); const h = e.registerElement('a', { mode: 'trail+phase', params: { echo: true } });
  e.registerBehavior({ groove: { spin: 1 }, idle: { spin: 0 } });
  run(e, [['groove', 6]], { each: (en, sc, t) => { en.set(h, Math.cos(t * 9) * 200, Math.sin(t * 9) * 200, t * 50); en.commit(); } });
  let kicks = 0; e.onKick(() => kicks++);
  run(e, [['silence', 4]], { each: (en, sc, t) => { en.set(h, Math.cos(t * 9) * 200, Math.sin(t * 9) * 200, t * 50); en.commit(); } });
  assert.equal(e.getState().state, 'idle'); assert.equal(kicks, 0);
  assert.ok(e.getMotion() <= 0.05, 'motion ' + e.getMotion()); assert.ok(e.getPulse() <= 0.01);
  assert.ok(e.phase(h).a <= 0.05, 'phase light ' + e.phase(h).a);
  const g = e.ghosts(h); for (let k = 3; k < g.length; k += 4) assert.ok(g[k] <= 0.4 * 0.05 + 1e-6, 'ghost alpha ' + g[k]);
  assert.equal(e.getBehavior().spin, 0); assert.ok(e.getAnticipation() < 1e-3);
  const sp = e.getSpectrum(); assert.ok(Math.max(...sp) < 0.02);
});

test('4D: ghosts are 5 samples with alpha 0.4 -> 0.05 from the rolling history', () => {
  const e = eng(); const h = e.registerElement('m', { mode: 'trail' });
  run(e, [['groove', 3]], { each: (en, sc, t) => { en.set(h, t * 100, 0, 0); en.commit(); } });
  const g = e.ghosts(h); assert.equal(g.length, 20);
  const alphas = [0, 1, 2, 3, 4].map((k) => g[k * 4 + 3] / e.getMotion());
  assert.ok(Math.abs(alphas[0] - 0.4) < 1e-3 && Math.abs(alphas[4] - 0.05) < 1e-3, alphas.join());
  for (let k = 1; k < 5; k++) { assert.ok(alphas[k] < alphas[k - 1]); assert.ok(g[k * 4] < g[(k - 1) * 4], 'older ghosts lag behind'); }
  const h2 = e.history(h, 1900); assert.ok(h2 && h2.x < g[16], '~2 s buffer');
});

test('4D: beat echo snapshots the element on each kick and fades', () => {
  const e = eng(); const h = e.registerElement('r', { mode: 'trail', params: { echo: true } });
  let x = 0; let seen = 0; run(e, [['groove', 4]], { each: (en) => { x += 1; en.set(h, x, 0, x); en.commit(); const ec = en.echo(h); if (ec[3] > 0) { seen++; assert.ok(ec[0] <= x); } } });
  assert.ok(seen > 100);
});

test('flags: each tier can be switched off on its own', () => {
  const off4 = eng({ enable4D: false, spectrogram: true }); const a = off4.registerElement('a', { mode: 'trail+phase', params: { echo: true } });
  run(off4, [['groove', 8], ['build', 8]], { each: (en, sc, t) => { en.set(a, t * 300, 0, t); en.commit(); } });
  assert.equal(off4.ghosts(a).length, 0); assert.equal(off4.echo(a)[3], 0); assert.equal(off4.getAnticipation(), 0); assert.equal(off4.getSpectrogram(), null);
  assert.ok(off4.phase(a).a > 0, '6D still on'); assert.equal(off4.getState().state, 'build', '5D still on');

  const off5 = eng({ enable5D: false }); off5.registerBehavior({ groove: { k: 1 }, drop: { k: 5 }, idle: { k: 0 } });
  run(off5, [['groove', 10], ['build', 8], ['drop', 5]]);
  assert.equal(off5.getState().state, 'groove'); assert.equal(off5.getBehavior().k, 1);
  off5.setArtwork({ width: 4, height: 4, data: new Uint8ClampedArray(64).map((v, i) => (i % 4 === 0 || i % 4 === 3 ? 255 : 0)) }, 'x');
  assert.equal(off5.getAccentTint().amount, 0);
  run(off5, [['silence', 2]]); assert.equal(off5.getState().state, 'idle', 'idle still works without 5D');

  const off6 = eng({ enable6D: false }); const c = off6.registerElement('c', { mode: 'trail+phase' });
  run(off6, [['groove', 4]], { each: (en, sc, t) => { en.set(c, t * 900, 0, 0); en.commit(); } });
  assert.equal(off6.phase(c).a, 0); assert.equal(off6.phaseBuffer(), null); assert.deepEqual([...off6.impulse(c)], [0, 0]);
  assert.ok(off6.ghosts(c).length === 20);

  const all = eng({ enable4D: false, enable5D: false, enable6D: false }); const d = all.registerElement('d', {});
  assert.doesNotThrow(() => run(all, [['drop', 3]], { each: (en) => { en.set(d, 1, 2, 3); en.commit(); } }));
  assert.equal(all.getState().state, 'groove'); assert.ok(all.getSpectrum()[2] > 0, 'spectrum still flows');
  all.setFlags({ enable6D: true }); assert.equal(all.getFlags().enable6D, true);
});

test('5D behaviour table eases between states over ~600 ms', () => {
  const e = eng({ enable5D: false }); e.registerBehavior({ groove: { reach: 1 }, idle: { reach: 0 } });
  run(e, [['groove', 3]]); assert.equal(e.getBehavior().reach, 1);
  const vals = []; run(e, [['silence', 1.6]], { each: (en) => vals.push(en.getBehavior().reach) });
  const firstLow = vals.findIndex((v) => v < 1); const done = vals.findIndex((v) => v === 0);
  assert.ok(firstLow >= 0 && done > firstLow); const ms = (done - firstLow) * DT; assert.ok(ms > 500 && ms < 700, 'ease ' + ms);
  assert.ok(vals.some((v) => v > 0.2 && v < 0.8), 'intermediate values');
});

test('6D: hue follows direction, brightness follows speed, additive colour only (no base colour)', () => {
  const e = eng(); const r = e.registerElement('r', { mode: 'phase', params: { kick: false } }), l = e.registerElement('l', { mode: 'phase', params: { kick: false } }), s = e.registerElement('s', { mode: 'phase', params: { kick: false } }), v = e.registerElement('v', { mode: 'phase', params: { phase: 'value', warmHue: 335, coolHue: 196, kick: false } });
  let x = 0, sv = 100; const hue = (p) => { const mx = Math.max(p.r, p.g, p.b), mn = Math.min(p.r, p.g, p.b), d = mx - mn; let h = mx === p.r ? ((p.g - p.b) / d) % 6 : mx === p.g ? (p.b - p.r) / d + 2 : (p.r - p.g) / d + 4; return (h * 60 + 360) % 360; };
  run(e, [['groove', 2]], { each: (en, sc, t) => { x += 8; en.set(r, x, 0); en.set(l, -x, 0); en.set(s, x / 8, 0); sv += t < 1.5 ? -3 : 3; en.set(v, 0, 0, sv); en.commit(); } });
  const pr = { ...e.phase(r) }, pl = { ...e.phase(l) }, ps = { ...e.phase(s) }, pv = { ...e.phase(v) };
  assert.ok(Math.abs(hue(pr) - hue(pl)) > 120, 'opposite directions -> different hues');
  assert.ok(pr.a > ps.a * 1.5, 'faster = brighter');
  assert.ok(Math.abs(hue(pv) - 335) < 12, 'growing value = warm hue ' + hue(pv));
  run(e, [['groove', 1]], { each: () => { sv -= 4; e.set(v, 0, 0, sv); e.commit(); } });
  assert.ok(Math.abs(hue(e.phase(v)) - 196) < 12, 'shrinking value = cool hue');
});

test('6D: kicks inject a radial velocity pulse into nearby elements only', () => {
  const e = eng({ center: [0, 0], kickRadius: 300 }); const near = e.registerElement('n', { mode: 'phase', params: { x: 100, y: 0 } }), far = e.registerElement('f', { mode: 'phase', params: { x: 900, y: 0 } });
  let maxNear = 0, maxFar = 0;
  run(e, [['groove', 3]], { each: (en) => { en.set(near, 100, 0); en.set(far, 900, 0); en.commit(); maxNear = Math.max(maxNear, en.impulse(near)[0]); maxFar = Math.max(maxFar, Math.abs(en.impulse(far)[0])); } });
  assert.ok(maxNear > 50, 'outward pulse ' + maxNear); assert.equal(maxFar, 0);
});

test('element cap and pooling: max 2048, slots are reused', () => {
  const e = eng({ maxElements: 5000 }); assert.equal(e.getStats().capacity, HARD_CAP);
  const hs = []; for (let i = 0; i < 2100; i++) hs.push(e.registerElement('e' + i, {}));
  assert.equal(hs.filter((h) => h >= 0).length, 2048); assert.equal(e.getStats().rejected, 52);
  const freed = hs.slice(0, 10); freed.forEach((h) => assert.ok(e.unregisterElement(h)));
  const again = []; for (let i = 0; i < 10; i++) again.push(e.registerElement('n' + i, {}));
  assert.deepEqual(again.slice().sort((a, b) => a - b), freed.slice().sort((a, b) => a - b), 'freed slots are reused');
  assert.equal(e.registerElement('n0', {}), again[0], 'same id -> same slot');
  const small = eng({ maxElements: 1536 }); assert.equal(small.getStats().capacity, 1536);
  const q = eng(); for (let i = 0; i < 1536; i++) q.registerElement(i + 'x', { mode: 'phase' }); q.setQuality(1); q.update(DT); q.commit(); assert.equal(q.getStats().lit, 768, 'weak machine: half the phase-light budget');
});

test('accent tint: sampled once per track and capped at 20 %', () => {
  const e = eng(); const img = (r, g, b) => { const d = new Uint8ClampedArray(32 * 32 * 4); for (let i = 0; i < d.length; i += 4) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; } return { width: 32, height: 32, data: d }; };
  e.setArtwork(img(230, 30, 40), 'a'); const t = e.getAccentTint();
  assert.ok(t.amount > 0 && t.amount <= 0.2, 'amount ' + t.amount); assert.ok(t.rgb[0] > t.rgb[2]);
  e.setArtwork(img(20, 60, 240), 'a'); assert.deepEqual(e.getAccentTint().rgb, t.rgb, 'same track -> not resampled');
  e.setArtwork(img(20, 60, 240), 'b'); assert.ok(e.getAccentTint().rgb[2] > e.getAccentTint().rgb[0], 'new track -> new tint');
  const big = eng({ accentMax: 0.9 }); big.setArtwork(img(230, 30, 40), 'a'); assert.ok(big.getAccentTint().amount <= 0.2, 'hard cap 20 %');
  const base = [8, 127, 203], mixed = e.mixAccent(base); for (let k = 0; k < 3; k++) assert.ok(Math.abs(mixed[k] - base[k]) <= Math.abs(e.getAccentTint().rgb[k] - base[k]) * 0.2 + 1);
  const grey = eng(); grey.setArtwork(img(128, 128, 128), 'g'); assert.equal(grey.getAccentTint().amount, 0, 'grey art keeps the house palette');
});

test('the engine renders nothing: no DOM writes, works through the hub adapter with a fake BGS', () => {
  const src = fs.readFileSync(ENGINE_FILE, 'utf8');
  for (const bad of ['appendChild', 'insertBefore', 'innerHTML', 'textContent', '.style', 'fillRect', 'fillStyle', 'strokeStyle', 'requestAnimationFrame', 'document.body', 'querySelector']) assert.ok(!src.includes(bad), 'engine must not use ' + bad);
  const touched = []; const trap = new Proxy({}, { get: (o, k) => { touched.push(String(k)); return undefined; } });
  global.document = trap;
  try {
    const listeners = {}; const fr = makeSynth(9); let t = 0;
    const BGS = { audio: { live: true, fft: null, bass: 0, mid: 0, treble: 0 }, track: { key: 'k', playing: true }, bars: new Float32Array(96), on: (ev, f) => (listeners[ev] = listeners[ev] || []).push(f), progress: () => ({ pos: 60000 + t, dur: 240000 }) };
    const e = createEngine({ source: 'hub', hub: BGS });
    for (let i = 0; i < 600; i++) { BGS.audio.fft = Array.from(fr('groove', i / 60)); e.update(DT); t += DT; }
    assert.equal(e.getSource(), 'phone-fft'); assert.equal(e.getState().state, 'groove');
    BGS.audio.fft = null; BGS.audio.bass = 0.8; BGS.audio.mid = 0.3; BGS.audio.treble = 0.2; e.update(DT); assert.equal(e.getSource(), 'phone-bands');
    BGS.audio.src = 'pc'; e.update(DT); assert.equal(e.getSource(), 'pc-bands');
    BGS.audio.fft = Array.from(fr('groove', 11)); e.update(DT); assert.equal(e.getSource(), 'pc-fft', 'PC audio frames are tagged pc-fft'); BGS.audio.src = 'phone';
    BGS.audio.fft = null; e.update(DT);
    BGS.audio.live = false; e.update(DT); assert.equal(e.getSource(), 'simulated');
    const strict = createEngine({ source: 'hub', hub: BGS, allowSimulated: false }); strict.update(DT); assert.equal(strict.getSource(), 'silent');
    assert.deepEqual(touched, [], 'document was touched: ' + touched.join());
  } finally { delete global.document; }
});

test('Pulse is the reference integration: engine API, flags at the top, ?debug label, no local reimplementation', async () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'overlays', 'pulse.html'), 'utf8');
  assert.match(html, /<script src="\/lib\/bgs-dimension-engine\.js"><\/script>/);
  assert.match(html, /const DIM_FLAGS = \{ enable4D: true, enable5D: true, enable6D: true \}/);
  for (const api of ['D.update(', 'D.commit()', 'D.registerElement(', 'D.registerBehavior(', 'D.onKick(', 'D.onStateChange(', 'D.ghosts(', 'D.echo(', 'D.phase(', 'D.getAnticipation()', 'D.mixAccent(', 'D.debugText()']) assert.ok(html.includes(api), api);
  for (const s of ['intro', 'groove', 'build', 'drop', 'breakdown', 'idle']) assert.match(html, new RegExp(`\\b${s}:\\s*\\{`), 'behaviour row ' + s);
  assert.match(html, /qs\.has\('debug'\)/); assert.match(html, /NO MUSIC PLAYING/i); assert.match(html, /bindArt\(\$\('cover'\)\)/, 'live album art kept');
  assert.doesNotMatch(html, /BGS\.bars|BGS\.audio\.pulse/, 'all reactive motion comes from the engine');
  assert.doesNotMatch(html, /new Float32Array\(\s*N\s*\*\s*\d+|atan2\([^)]*v[xy]/, 'no local history buffers or velocity colouring');
  const { createHub } = require('../src/hub');
  const hub = createHub({ port: 0, host: '127.0.0.1', configFile: null, platform: 'linux', spotifyTokenFile: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bgs-')), 't.json'), log: () => {} });
  const port = await hub.start();
  try {
    for (const p of ['/lib/bgs-dimension-engine.js', '/overlay/pulse', '/test/dimension-demo.html']) { const r = await fetch(`http://127.0.0.1:${port}${p}`); assert.equal(r.status, 200, p); const body = await r.text(); assert.doesNotMatch(body, /(src|href)=["']https?:/i, p + ' no remote assets'); }
  } finally { await hub.stop(); }
});

test('dimension-tiers doc covers the other 27 styles with a 4D line, a full 5D table and a 6D line', () => {
  const { OVERLAYS } = require('../src/hub');
  const doc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'DIMENSION-TIERS.md'), 'utf8');
  // the original 28 styles (the Time Echo pack, 29-32, is built on the engine from the start)
  const others = OVERLAYS.slice(0, 28).filter((o) => o !== 'pulse'); assert.equal(others.length, 27);
  for (const id of others) {
    const m = doc.match(new RegExp('### \\d+\\. [^\\n]*`/overlay/' + id + '`[\\s\\S]*?(?=\\n### |$)')); assert.ok(m, 'section for ' + id);
    const sec = m[0]; assert.match(sec, /\*\*4D\*\*/, id + ' 4D'); assert.match(sec, /\*\*6D\*\*/, id + ' 6D');
    for (const s of ['intro', 'groove', 'build', 'drop', 'breakdown', 'outro', 'idle']) assert.match(sec, new RegExp('\\| ' + s + ' \\|'), id + ' 5D row ' + s);
  }
});
