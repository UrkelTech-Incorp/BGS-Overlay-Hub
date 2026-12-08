// Time Echo II (overlays 33-38): registered after 32 Echo Vinyl, listed, documented, wired to the shared runtime +
// dimension engine + title fitter, idle label, local assets only; the dancers (35-38) dance to the FFT.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHub, OVERLAYS } = require('../src/hub');
const ROOT = path.join(__dirname, '..');
const PACK = ['echostage', 'echocity', 'echosunset', 'echoholo', 'echoline', 'echolight'];
const DANCERS = ['echosunset', 'echoholo', 'echoline', 'echolight'];
const BRAND = ['#101923', '#087FCB', '#35C8FF', '#7846D8', '#B43EAD'];
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('the 6 Time Echo II styles are gallery 33-38, listed in settings / README / gallery tools; the first 32 are unchanged', () => {
  assert.deepEqual(OVERLAYS.slice(32, 38), PACK);
  assert.deepEqual(OVERLAYS.slice(28, 32), ['echocard', 'echowave', 'echoburst', 'echovinyl']);
  assert.ok(OVERLAYS.length >= 38); // 39+ added after the pack
  const settings = read('public/settings.html'), readme = read('README.md'), shots = read('tools/post_shots.py');
  for (const d of PACK) {
    assert.match(settings, new RegExp(`\\['${d}',`), 'settings ' + d);
    assert.match(readme, new RegExp(`/overlay/${d}\\b`), 'readme ' + d);
    assert.match(shots, new RegExp(`\\('${d}',`), 'gallery ' + d);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'public/overlays/hologram.html')), '20 Hologram Dancer still there');
});

test('Time Echo II pages: hub.js + engine + time-echo.js, flags, layouts, live art, fitted titles, idle label, brand hex + fonts', () => {
  for (const d of PACK) {
    const html = read(`public/overlays/${d}.html`);
    for (const lib of ['/lib/hub.js', '/lib/bgs-dimension-engine.js', '/lib/time-echo.js', '/lib/time-echo.css', '/lib/echo-scenes.css']) assert.ok(html.includes(lib), `${d} loads ${lib}`);
    assert.match(html, /const DIM_FLAGS = \{ enable4D: true, enable5D: true, enable6D: true \};/, d + ' DIM_FLAGS');
    assert.match(html, /TE\.setup\(\{ land: \[\d+, \d+\], port: \[\d+, \d+\]/, d + ' 16:9 + 9:16 layouts');
    assert.match(html, /BGS\.bindArt\(/, d + ' live cover');
    assert.match(html, /TE\.fitTitle\(\$\('title'\)/, d + ' title fitted'); assert.match(html, /TE\.fitTitle\(\$\('artist'\)/, d + ' artist fitted');
    assert.doesNotMatch(html, /BGS\.marquee\(/, d + ' no legacy marquee');
    assert.match(html, /BGS\.bindProgress\(/, d + ' progress');
    assert.match(html, /D\.ghosts\(/, d + ' 4D'); assert.match(html, /D\.phase\(/, d + ' 6D');
    for (const st of ['intro', 'groove', 'build', 'drop', 'breakdown', 'outro', 'idle']) assert.match(html, new RegExp(`\\b${st}:\\s+\\{`), `${d} behaviour row ${st}`);
    assert.match(html, /NO MUSIC PLAYING/, d + ' idle label');
    assert.doesNotMatch(html, /(src|href)=["']https?:/i, d + ' no remote assets');
    const sat = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16) / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; return { s: mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1)), l }; };
    for (const h of html.match(/#[0-9a-fA-F]{6}\b/g) || []) { const { s, l } = sat(h); if (s > 0.35 && l > 0.15 && l < 0.85) assert.ok(BRAND.includes(h.toUpperCase()), `${d}: off-brand colour ${h}`); }
    const fonts = [...html.matchAll(/font:[^;"]*?\d+px(?:\/[\d.]+)?\s+'?([A-Za-z ]+?)'?[,;}]/g)].map((m) => m[1].trim());
    for (const f of fonts) assert.ok(['Rajdhani', 'Orbitron', 'Bebas Neue', 'Inter'].includes(f), `${d}: font ${f}`);
  }
  // warm glow is only used by the four warm concepts, never by the cyan ones
  for (const d of ['echostage', 'echoholo']) assert.doesNotMatch(read(`public/overlays/${d}.html`), /\[255, 1[0-9]{2}, [0-9]{1,2}\]/, d + ' stays cyan / violet');
  for (const d of ['echocity', 'echosunset']) assert.match(read(`public/overlays/${d}.html`), /BGS\.flag\('panel', true\)/, d + ' ?panel=0 transparent option');
});

test('dancer styles use the shared FFT dance driver and draw echoes from real past poses', () => {
  for (const d of DANCERS) {
    const html = read(`public/overlays/${d}.html`);
    assert.ok(html.includes('/lib/echo-dance.js'), d + ' loads echo-dance.js');
    assert.match(html, /ED\.dancer\(/, d + ' creates dancers'); assert.match(html, /ED\.audio\(D, BGS\)/, d + ' reads the FFT through the engine');
    assert.match(html, /\.update\(dt, a, sp\)/, d + ' updates dancers with the audio'); assert.match(html, /\.kick\(s\)/, d + ' kicks drive hops / turns');
    assert.match(html, /\.ghostAt\(/, d + ' echoes replay past poses');
  }
});

function loadDance() {
  const win = {}; const fn = new Function('window', 'performance', 'fetch', read('public/lib/echo-dance.js'));
  fn(win, { now: () => 0 }, () => Promise.reject(new Error('no fetch')));
  const ED = win.EchoDance, m = JSON.parse(read('public/mocap/clips.json'));
  for (const c of Object.values(m.clips)) { c.dancers = c.dancers.map((a) => Float32Array.from(a)); c.n = Math.floor(c.dancers[0].length / 78); }
  ED.M = m; return ED;
}
const AUD = (o) => Object.assign({ bass: 0, mid: 0, treble: 0, level: 0, pulse: 0, motion: 0, bpm: 120, beatPhase: 0, playing: true, spec: [] }, o);
function run(ED, d, a, frames, t0 = 0, kickEvery = 0) {
  let now = t0, travel = 0, prev = null, minHip = Infinity, maxHip = -Infinity;
  for (let i = 0; i < frames; i++) {
    now += 16; if (kickEvery && i % kickEvery === 0) d.kick(1);
    d.update(16, a, 1, now); const p = Float32Array.from(d.pose2d(0, 0, 1));
    if (prev) for (let k = 0; k < p.length; k++) travel += Math.abs(p[k] - prev[k]);
    prev = p; minHip = Math.min(minHip, p[1]); maxHip = Math.max(maxHip, p[1]);
  }
  return { now, travel: travel / frames, bounce: maxHip - minHip };
}

test('EchoDance: loud music = the figure dances (pose keeps changing); silence = it settles to near-still', () => {
  const ED = loadDance();
  const d = ED.dancer({ clips: ['groove', 'bounce'] }); d.setSong('song');
  const loud = run(ED, d, AUD({ bass: 0.7, mid: 0.6, treble: 0.4, level: 0.5, pulse: 0.5, motion: 1 }), 400);
  assert.ok(d.drive > 0.6, 'drive up while music plays: ' + d.drive);
  assert.ok(loud.travel > 20, 'joints move a lot per frame while dancing: ' + loud.travel);
  run(ED, d, AUD({ playing: false }), 300, loud.now); // let it settle
  const quiet = run(ED, d, AUD({ playing: false }), 120, loud.now + 300 * 16);
  assert.ok(d.drive < 0.02, 'drive falls to ~0 when idle: ' + d.drive);
  assert.ok(quiet.travel < 0.5, 'near-still when idle: ' + quiet.travel);
  const f0 = d.frame; run(ED, d, AUD({ playing: false }), 60); assert.ok(Math.abs(d.frame - f0) < 0.05, 'the clip does not advance on a timer');
});

test('EchoDance: tempo sets speed, bass sets the bounce, kicks make hops, mids swing the arms, echo history replays poses', () => {
  const ED = loadDance();
  const base = { bass: 0.3, mid: 0.3, treble: 0.2, level: 0.45, pulse: 0.2, motion: 1 };
  const slow = ED.dancer({ clips: ['groove'] }), fast = ED.dancer({ clips: ['groove'] }); slow.setSong('a'); fast.setSong('a');
  run(ED, slow, AUD({ ...base, bpm: 90 }), 300); run(ED, fast, AUD({ ...base, bpm: 128 }), 300);
  assert.ok(fast.frame > slow.frame * 1.2, `faster tempo plays the dance faster (${fast.frame.toFixed(1)} vs ${slow.frame.toFixed(1)})`);
  const lo = ED.dancer({ clips: ['groove'], hop: 0 }), hi = ED.dancer({ clips: ['groove'], hop: 0 }); lo.setSong('b'); hi.setSong('b');
  run(ED, lo, AUD({ ...base, bass: 0, pulse: 0 }), 200); run(ED, hi, AUD({ ...base, bass: 0.9, pulse: 0.9 }), 200);
  const hipY = (d) => d.pose2d(0, 0, 1)[1];
  assert.ok(hipY(hi) > hipY(lo) + 40, 'strong bass bends the knees (hips lower on screen)');
  const hop = ED.dancer({ clips: ['groove'] }); hop.setSong('c'); const r0 = run(ED, hop, AUD(base), 200); const r1 = run(ED, hop, AUD(base), 200, r0.now, 25);
  assert.ok(r1.bounce > r0.bounce + 40, `kicks add hops (${r1.bounce.toFixed(0)} vs ${r0.bounce.toFixed(0)})`);
  const still = ED.dancer({ clips: ['groove'], hop: 0 }), swing = ED.dancer({ clips: ['groove'], hop: 0 }); still.setSong('d'); swing.setSong('d');
  const hand = (d) => { const p = d.pose2d(0, 0, 1); return [p[40], p[41]]; };
  let diff = 0; let n0 = 0;
  for (let i = 0; i < 240; i++) { n0 += 16; still.update(16, AUD({ ...base, mid: 0 }), 1, n0); swing.update(16, AUD({ ...base, mid: 0.9 }), 1, n0); const a = hand(still), b = hand(swing); diff = Math.max(diff, Math.hypot(a[0] - b[0], a[1] - b[1])); }
  assert.ok(diff > 60, 'mids swing the arms: ' + diff.toFixed(0));
  const g = swing.ghostAt(200, 0, 0, 1); assert.ok(g && g.length === 52, 'ghost pose from 200 ms ago');
  const cur = swing.pose2d(0, 0, 1); let dd = 0; for (let k = 0; k < 52; k++) dd += Math.abs(cur[k] - g[k]); assert.ok(dd > 20, 'the echo is a different (earlier) pose');
});

test('Time Echo II pages and libs are served', async () => {
  const hub = createHub({ port: 0, host: '127.0.0.1', configFile: null, platform: 'linux', pcAudio: false, spotifyTokenFile: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bgs-')), 't.json'), log: () => {} });
  const port = await hub.start(); const base = `http://127.0.0.1:${port}`;
  try {
    for (const p of ['/lib/echo-dance.js', '/lib/echo-scenes.css', '/mocap/clips.json']) { const r = await fetch(base + p); assert.equal(r.status, 200, p); await r.arrayBuffer(); }
    for (const d of PACK) { const r = await fetch(`${base}/overlay/${d}`); assert.equal(r.status, 200, d); assert.match(await r.text(), /<div id="stage" data-w="\d+" data-h="\d+">/); }
  } finally { await hub.stop(); }
});

test('v1.5.1: dancer echoes stay few and distinct (36: 3 copies, 37: 2, 38: 2), 36 / 37 draw a lit human body with a limited turn', () => {
  const copies = (d) => { const m = read(`public/overlays/${d}.html`).match(/copies = (\[\[.*?\]\]),/); assert.ok(m, d + ' copies list'); return JSON.parse(m[1]); };
  const ranges = { echoholo: 3, echoline: 2 };
  for (const [d, n] of Object.entries(ranges)) {
    const c = copies(d); assert.equal(c.length, n, d + ' copy count');
    for (let i = 1; i < c.length; i++) { assert.ok(c[i][0] - c[i - 1][0] >= 120, d + ' copies spaced in time'); assert.ok(c[i][1] - c[i - 1][1] >= 30, d + ' copies spaced in position'); assert.ok(c[i][2] < c[i - 1][2], d + ' older copies fade'); }
    const html = read(`public/overlays/${d}.html`); assert.match(html, /EB\.build\(/, d + ' human body'); assert.match(html, /yawMax: 0\.\d+/, d + ' limited turn');
  }
  const l = read('public/overlays/echolight.html'); assert.match(l, /\[\[170, 46, 0\.34\], \[360, 92, 0\.15\]\]/, '38 two distinct echoes');
  const ED = loadDance(); const d = ED.dancer({ clips: ['groove'], yaw: 0.4, yawMax: 0.3 }); d.setSong('z');
  let now = 0, worst = 0; for (let i = 0; i < 600; i++) { now += 16; if (i % 10 === 0) d.kick(1.4); d.update(16, AUD({ bass: 0.9, mid: 0.6, treble: 0.4, level: 0.7, pulse: 0.9, motion: 1 }), 1, now); worst = Math.max(worst, Math.abs(d.yaw - 0.4)); }
  assert.ok(worst < 0.3 + 0.2 + 0.01, 'yaw stays near its base angle: ' + worst);
});

// v1.5.2: 36 / 37 / 38 draw real-looking humans (head + face + hair, neck, torso shape, tapered limbs, hands, shoes), not stick figures
class FakePath { constructor() { this.ops = 0; this.pts = []; } moveTo(x, y) { this.ops++; this.pts.push([x, y]); } lineTo(x, y) { this.ops++; this.pts.push([x, y]); }
  bezierCurveTo(a, b, c, d, x, y) { this.ops++; this.pts.push([x, y]); } quadraticCurveTo(a, b, x, y) { this.ops++; this.pts.push([x, y]); }
  arc(x, y) { this.ops++; this.pts.push([x, y]); } ellipse(x, y) { this.ops++; this.pts.push([x, y]); } closePath() {} rect() { this.ops++; } addPath(p) { this.ops += p.ops || 1; } }
test('v1.5.2: EchoDance.human builds a full human body from the dancing pose (36 / 37 / 38 use it)', () => {
  global.Path2D = FakePath;
  try {
    const ED = loadDance();
    const d = ED.dancer({ clips: ['groove', 'twist'], yaw: 0.5 }); d.setSong('human');
    for (const [name, a] of [['silent', AUD({ playing: false })], ['dancing', AUD({ bass: 0.8, mid: 0.6, treble: 0.4, level: 0.7, pulse: 0.8, motion: 1 })]]) {
      let now = 0; for (let i = 0; i < 120; i++) { now += 16; d.update(16, a, 1, now); }
      const p = d.pose2d(400, 600, 0.25, new Float32Array(52));
      assert.ok(typeof p.facing === 'number' && Math.abs(p.facing) <= 1.01, name + ' facing');
      for (const look of [{ build: 'male', clothes: 'jacket', hair: 'short' }, { build: 'female', hair: 'pony' }, { build: 'female', hair: 'long', swing: [8, -3] }]) {
        const H = ED.human(p, 0.25, look);
        const parts = H.g[0].length + H.g[1].length + H.g[2].length;
        assert.ok(parts >= 13, name + ' body parts (torso, neck, head, hair, arms, hands, legs, shoes): ' + parts);
        assert.ok(H.g[1].length >= 4, name + ' torso / neck / head / hair group');
        assert.ok(H.head.r > 15 && H.head.r < 60, name + ' head size ' + H.head.r);
        assert.ok(H.d.some((q) => q.ops > 10), name + ' face / clothing / anatomy detail lines');
        assert.ok(H.hair.length >= (look.hair === 'short' ? 1 : 2), name + ' hair');
        for (let j = 0; j < 26; j++) assert.ok(p[j * 2] >= H.bb[0] && p[j * 2] <= H.bb[2] && p[j * 2 + 1] >= H.bb[1] && p[j * 2 + 1] <= H.bb[3], name + ' bounds cover joint ' + j);
        const torso = H.g[1].find((q) => q.pts.length > 10); assert.ok(torso, 'torso outline');
        const xs = torso.pts.map((q) => q[0]), w = Math.max(...xs) - Math.min(...xs);
        assert.ok(w > 20, name + ' torso has real width, not a line: ' + w.toFixed(1));
      }
    }
  } finally { delete global.Path2D; }
  // since v1.5.3 the overlays draw with EchoBody (lit volumetric bodies); ED.human stays in the library for compatibility
});

// v1.5.3: EchoBody - lit, volumetric humans (union body mask, rim light, glow, anatomy / clothing / face lines, real hands and feet)
function loadBody() { const win = {}; new Function('window', read('public/lib/echo-body.js'))(win); return win.EchoBody; }
test('v1.5.3: EchoBody builds a lit human body (one seamless union, hands with fingers, feet / shoes) and 36 / 37 / 38 paint with it', () => {
  global.Path2D = FakePath;
  try {
    const ED = loadDance(), EB = loadBody();
    const d = ED.dancer({ clips: ['groove', 'twist', 'bounce'], yaw: 0.5 }); d.setSong('body');
    for (const [name, a] of [['silent', AUD({ playing: false })], ['dancing', AUD({ bass: 0.8, mid: 0.6, treble: 0.4, level: 0.7, pulse: 0.8, motion: 1 })]]) {
      let now = 0;
      for (let rep = 0; rep < 4; rep++) {
        for (let i = 0; i < 40; i++) { now += 16; d.update(16, a, 1, now); }
        const p = d.pose2d(400, 600, 0.25, new Float32Array(52));
        for (const look of [{ build: 'male', clothes: 'jacket', hair: 'short', feet: 'shoes' }, { build: 'female', hair: 'pony', feet: 'bare' }, { build: 'female', hair: 'long', feet: 'bare', swing: [10, -4] }]) {
          const F = EB.build(p, 0.25, look);
          // torso, neck, head, hair (+ tail), 2 x (upper arm, forearm, palm, 4 fingers x 2 joints, thumb x 2), 2 x (thigh, calf, foot)
          assert.ok(F.parts >= 4 + 2 * 13 + 6, name + ' body parts: ' + F.parts);
          for (const q of F.outlines) { let ar = 0; for (let i = 0; i < q.length; i++) { const u = q[i], v = q[(i + 1) % q.length]; ar += u[0] * v[1] - v[0] * u[1]; } assert.ok(ar >= 0, name + ' every part wound the same way (seamless union)'); }
          assert.ok(F.major.length < F.parts, 'fingers are not in the major outline');
          assert.ok(F.head.r > 20 && F.head.r < 45, name + ' head size ' + F.head.r);
          assert.ok(F.lines.ops > 10 && F.fine.ops > 10, name + ' anatomy / clothing / face lines');
          const torso = F.outlines[0], xs = torso.map((q) => q[0]), ys = torso.map((q) => q[1]);
          assert.ok(Math.max(...xs) - Math.min(...xs) > 40 && Math.max(...ys) - Math.min(...ys) > 100, name + ' torso has real mass');
          for (let j = 0; j < 26; j++) assert.ok(p[j * 2] >= F.bb[0] && p[j * 2] <= F.bb[2] && p[j * 2 + 1] >= F.bb[1] && p[j * 2 + 1] <= F.bb[3], name + ' bounds cover joint ' + j);
        }
      }
    }
  } finally { delete global.Path2D; }
  const looks = { echoholo: /hair: 'pony'/, echoline: /clothes: 'jacket'/, echolight: /hair: 'long'/ };
  for (const [d, re] of Object.entries(looks)) {
    const html = read(`public/overlays/${d}.html`);
    assert.match(html, /\/lib\/echo-body\.js/, d + ' loads EchoBody'); assert.match(html, /EB\.build\(/, d + ' builds the body'); assert.match(html, /EB\.paint\(/, d + ' paints the lit body');
    assert.match(html, re, d + ' look'); assert.match(html, /ED\.swing\(/, d + ' hair swing'); assert.match(html, /occlude: 0\.\d+|solid: (SOLID|LIGHT)/, d + ' current body hides the ghosts behind it');
    assert.match(html, /EB\.lite = D\.getStats\(\)\.quality < 2/, d + ' lighter rendering when the engine steps quality down');
    assert.doesNotMatch(html, /ED\.path\(|ED\.paintHuman\(/, d + ' no stick lines / flat outlines');
  }
  for (const d of ['echostage', 'echocity', 'echosunset']) assert.doesNotMatch(read(`public/overlays/${d}.html`), /echo-body\.js/, d + ' unchanged');
});

// v1.5.4: 37 / 38 paint solid, shaded bodies (materials per part, cylinder / sphere shading, back-to-front depth order)
test('v1.5.4: EchoBody parts carry materials, depth and shading axes; 37 is a solid clothed man, 38 bodies of light with lightning strands', () => {
  global.Path2D = FakePath;
  try {
    const ED = loadDance(), EB = loadBody(); const d = ED.dancer({ clips: ['groove'] }); d.setSong('solid');
    let now = 0; for (let i = 0; i < 90; i++) { now += 16; d.update(16, AUD({ bass: 0.7, mid: 0.5, level: 0.6, pulse: 0.6, motion: 1 }), 1, now); }
    const p = d.pose2d(400, 600, 0.25, new Float32Array(52));
    const F = EB.build(p, 0.25, { build: 'male', clothes: 'jacket', hair: 'short', feet: 'shoes' });
    assert.equal(F.items.length, F.parts, 'every part has shading info');
    const mats = new Set(F.items.map((i) => i.mat)); for (const m of ['jacket', 'pants', 'shoe', 'skin', 'hair']) assert.ok(mats.has(m), 'material ' + m);
    for (const it of F.items) assert.ok(it.cyl ? it.cyl.length === 5 && it.cyl[4] > 0 : it.R > 0, 'shading axis / radius');
    const g = (m) => F.items.filter((i) => i.mat === m).map((i) => i.g);
    assert.ok(Math.min(...g('jacket').filter((x) => x === 1)) > Math.max(...g('pants')), 'jacket torso is painted over the pants');
    const bare = EB.build(p, 0.25, { build: 'female', hair: 'long', feet: 'bare' }); assert.ok(!bare.items.some((i) => i.mat === 'shoe' || i.mat === 'jacket'), 'bare body');
  } finally { delete global.Path2D; }
  const l = read('public/overlays/echoline.html'), t = read('public/overlays/echolight.html'), h = read('public/overlays/echoholo.html');
  assert.match(l, /solid: SOLID/); assert.match(l, /jacket: rgba\(/); assert.match(l, /shoe: rgba\(/); assert.match(l, /solid: GHOST/);
  assert.match(t, /solid: LIGHT/); assert.match(t, /function strands\(/); assert.match(t, /solid: LGHOST/);
  assert.doesNotMatch(h, /solid:/, '36 keeps its hologram look');
});
