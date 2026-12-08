// 39 Divino Cat (v1.6.0): registered after the Time Echo II pack, listed everywhere, wired to the shared runtime + engine +
// title fitter + idle label, local assets only; the cat dances the clip's routine to the live FFT (public/lib/divino-cat.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { OVERLAYS, VERSION } = require('../src/hub');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const FIRST38 = ['card', 'chrome', 'vinyl', 'spectrum', 'glitch', 'minimal', 'pulse', 'ticker', 'splash', 'waveform', 'drip', 'hex', 'warp', 'suit', 'duo',
  'fiber', 'ember', 'cube', 'cloud', 'hologram', 'shadow', 'city', 'orbit', 'led', 'metal', 'aurora', 'shards', 'flow',
  'echocard', 'echowave', 'echoburst', 'echovinyl', 'echostage', 'echocity', 'echosunset', 'echoholo', 'echoline', 'echolight'];

test('Divino Cat is gallery 39, after the first 38 (unchanged), and listed in settings / README / gallery tools', () => {
  assert.deepEqual(OVERLAYS.slice(0, 38), FIRST38);
  assert.equal(OVERLAYS[38], 'divinocat'); assert.equal(OVERLAYS.length, 39);
  assert.equal(VERSION, JSON.parse(read('package.json')).version); assert.ok(/^1\.6\.\d+$/.test(VERSION));
  assert.match(read('public/settings.html'), /\['divinocat','Divino Cat',/);
  assert.match(read('README.md'), /\| 39 \| Divino Cat \|[^\n]*`\/overlay\/divinocat`/);
  assert.match(read('tools/post_shots.py'), /\('divinocat','Divino Cat'\)/);
  assert.match(read('tools/shoot.py'), /'divinocat': \(1400, 760\)/);
  assert.match(read('tools/shoot_time_echo2.py'), /\('divinocat', 'Divino Cat', 39,/);
});

test('Divino Cat page: hub + engine + time-echo runtime, 16:9 + 9:16, live cover, fitted title / artist, progress, idle label, no remote assets', () => {
  const html = read('public/overlays/divinocat.html');
  for (const lib of ['/lib/hub.js', '/lib/bgs-dimension-engine.js', '/lib/time-echo.js', '/lib/time-echo.css', '/lib/echo-scenes.css', '/lib/echo-dance.js', '/lib/divino-cat.js']) assert.ok(html.includes(lib), lib);
  assert.match(html, /const DIM_FLAGS = \{ enable4D: true, enable5D: true, enable6D: true \};/);
  assert.match(html, /TE\.setup\(\{ land: \[1400, 760\], port: \[760, 1280\]/);
  assert.match(html, /BGS\.bindArt\(\$\('tile'\)\)/); assert.match(html, /BGS\.bindProgress\(/);
  assert.match(html, /TE\.fitTitle\(\$\('title'\)/); assert.match(html, /TE\.fitTitle\(\$\('artist'\)/);
  assert.match(html, /NO MUSIC PLAYING/);
  for (const st of ['intro', 'groove', 'build', 'drop', 'breakdown', 'outro', 'idle']) assert.match(html, new RegExp(`\\b${st}:\\s+\\{`), 'behaviour row ' + st);
  assert.match(html, /ED\.audio\(D, BGS\)/, 'reads the FFT through the engine'); assert.match(html, /cat\.update\(dt, ad, sp\)/); assert.match(html, /cat\.kick\(s\)/);
  assert.match(html, /DC\.paint\(bx, cat\.pose/);
  assert.doesNotMatch(html, /(src|href)=["']https?:/i, 'no remote assets');
  assert.doesNotMatch(read('public/lib/divino-cat.js'), /https?:\/\//, 'lib has no remote assets');
});

function loadCat() { const win = {}; new Function('window', read('public/lib/divino-cat.js'))(win); return win.DivinoCat; }
const AUD = (o) => Object.assign({ bass: 0, mid: 0, treble: 0, level: 0, pulse: 0, motion: 0, bpm: 120, playing: true, spec: [] }, o);
const LOUD = { bass: 0.7, mid: 0.6, treble: 0.4, level: 0.55, pulse: 0.5, motion: 1 };
function run(DC, d, a, frames) {
  let travel = 0, prev = null, minHip = Infinity, maxHip = -Infinity; const moves = new Set();
  for (let i = 0; i < frames; i++) {
    d.update(16, a, 1); const R = DC.rig(d.pose), v = [R.wl, R.wr, R.al, R.ar, R.hc, R.H].flat();
    if (prev) for (let k = 0; k < v.length; k++) travel += Math.abs(v[k] - prev[k]);
    prev = v; minHip = Math.min(minHip, R.H[1]); maxHip = Math.max(maxHip, R.H[1]); moves.add(d.move);
  }
  return { travel: travel / frames, bounce: maxHip - minHip, moves };
}

test('DivinoCat: the routine follows the clip (17 poses, in order) and every pose is reachable by the rig', () => {
  const DC = loadCat();
  assert.deepEqual(DC.MOVES.map((m) => m.name), ['stand', 'crouch', 'rise', 'wave', 'knee', 'throw', 'armup', 'close', 'roll', 'point', 'point2', 'sweep', 'step', 'widepoint', 'kiss', 'relax', 'relax2']);
  for (const m of DC.MOVES) {
    const R = DC.rig(Object.assign({}, m.p, { hop: 0 })), d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    for (const [a, b, l] of [[R.sl, R.el, DC.RIG.upper], [R.sr, R.er, DC.RIG.upper], [R.el, R.wl, DC.RIG.fore], [R.er, R.wr, DC.RIG.fore], [R.hl, R.kl, DC.RIG.thigh], [R.hr, R.kr, DC.RIG.thigh], [R.kl, R.al, DC.RIG.shin], [R.kr, R.ar, DC.RIG.shin]])
      assert.ok(Math.abs(d(a, b) - l) < 0.01, `${m.name}: bone length kept`);
    if (!m.p.lfy) assert.ok(Math.abs(R.al[1] - DC.RIG.ankle) < 0.6, m.name + ': left foot on the floor');
    if (!m.p.rfy) assert.ok(Math.abs(R.ar[1] - DC.RIG.ankle) < 0.6, m.name + ': right foot on the floor');
    assert.ok(R.hc[1] > R.N[1] + 15, m.name + ': head above the shoulders');
  }
  const kiss = DC.rig(DC.MOVES.find((m) => m.name === 'kiss').p); assert.ok(Math.hypot(kiss.wr[0] - kiss.hc[0], kiss.wr[1] - kiss.hc[1] + 9) < 6, 'kiss: paw at the mouth');
  const knee = DC.MOVES.find((m) => m.name === 'knee').p; assert.ok(knee.rfy > 10, 'knee lift');
});

test('DivinoCat: loud music = it dances through the routine; silence / pause = it eases to the standing pose and stops', () => {
  const DC = loadCat(), d = DC.dancer(); d.setSong('a');
  const loud = run(DC, d, AUD(LOUD), 1200);
  assert.ok(d.drive > 0.6, 'drive up: ' + d.drive); assert.ok(loud.travel > 0.6, 'moves a lot: ' + loud.travel);
  assert.ok(loud.moves.size >= 10, 'plays many different poses of the routine: ' + loud.moves.size);
  run(DC, d, AUD({ playing: false }), 400);
  const quiet = run(DC, d, AUD({ playing: false }), 120), f0 = d.frame;
  assert.ok(d.drive < 0.02, 'drive ~0 when paused: ' + d.drive); assert.ok(quiet.travel < 0.05, 'near-still: ' + quiet.travel);
  run(DC, d, AUD({ playing: false }), 60); assert.ok(Math.abs(d.frame - f0) < 0.01, 'the routine does not advance on a timer');
  const R = DC.rig(d.pose), S = DC.rig(Object.assign({}, DC.STAND, { hop: 0 }));
  assert.ok(Math.hypot(R.wl[0] - S.wl[0], R.wl[1] - S.wl[1]) < 1 && Math.abs(R.H[1] - S.H[1]) < 1, 'back in the relaxed standing pose');
  const idle = DC.dancer(); run(DC, idle, AUD({ ...LOUD, motion: 0 }), 300); assert.ok(idle.drive < 0.06, 'engine idle (motion 0) keeps it standing');
});

test('DivinoCat: tempo sets the speed, louder = more dancing, bass = bigger bounce, kicks = hop', () => {
  const DC = loadCat();
  const slow = DC.dancer(), fast = DC.dancer(); run(DC, slow, AUD({ ...LOUD, bpm: 90 }), 600); run(DC, fast, AUD({ ...LOUD, bpm: 135 }), 600);
  assert.ok(fast.frame > slow.frame * 1.3, `faster tempo plays the routine faster (${fast.frame.toFixed(1)} vs ${slow.frame.toFixed(1)})`);
  const soft = DC.dancer(), hard = DC.dancer();
  run(DC, soft, AUD({ ...LOUD, level: 0.08, bass: 0.05, pulse: 0.05 }), 400); run(DC, hard, AUD(LOUD), 400);
  assert.ok(hard.drive > soft.drive + 0.3, `louder music = more drive (${hard.drive.toFixed(2)} vs ${soft.drive.toFixed(2)})`);
  const lo = DC.dancer(), hi = DC.dancer();
  const a = run(DC, lo, AUD({ ...LOUD, bass: 0.1, pulse: 0.1 }), 300), b = run(DC, hi, AUD({ ...LOUD, bass: 1, pulse: 1 }), 300);
  assert.ok(b.bounce > a.bounce, `bass deepens the squat bounce (${b.bounce.toFixed(2)} vs ${a.bounce.toFixed(2)})`);
  const k = DC.dancer(); run(DC, k, AUD(LOUD), 200); k.kick(1); let top = 0; for (let i = 0; i < 30; i++) { k.update(16, AUD(LOUD), 1); top = Math.max(top, k.hop); }
  assert.ok(top > 1, 'kick = little hop: ' + top);
});

test('v1.6.1: the cat is a plush 3D render (three.js, shell fur, local vendor build) with a 2D fallback, and no halo around it', () => {
  const html = read('public/overlays/divinocat.html'), m = read('public/lib/divino-cat3d.js'), lib = read('public/lib/divino-cat.js');
  assert.match(html, /"three":"\/vendor\/three\/three\.module\.min\.js"/, 'local three.js'); assert.match(html, /import \{ createCat3D \} from '\/lib\/divino-cat3d\.js'/);
  assert.match(html, /DC\.composite\(bx, C3\.render\(cat\.pose/, '3D cat composited with the floor + reflection'); assert.match(html, /else DC\.paint\(bx, cat\.pose/, '2D fallback');
  assert.match(m, /export function createCat3D\(/); assert.match(m, /uLayer/, 'shell fur'); assert.match(m, /alpha: true, premultipliedAlpha: true/, 'transparent WebGL canvas');
  for (const part of ['ear', 'lens', 'nose', 'links', 'shoe', 'cuffA', 'cuffL', 'paw', 'belly', 'pelvis']) assert.ok(m.includes(part), 'part ' + part);
  assert.doesNotMatch(lib + html, /halo/, 'no blurred halo copy around the cat');
  assert.doesNotMatch(m, /https?:\/\//, 'no remote assets');
});
