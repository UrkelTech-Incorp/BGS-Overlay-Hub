const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { PcDsp, makeBins, fft, N, BINS } = require('../src/audio/pcdsp');
const { makeSignal } = require('./helpers/pcdsp-signal');
const { run, RATE, FPS } = require('../tools/gen-pcdsp-golden');

const sine = (hz, amp, rate = 48000, n = N) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin(2 * Math.PI * hz * i / rate));
const binOf = (hz, rate = 48000) => { const L = makeBins(rate); const r = Math.pow(Math.min(16000, rate * 0.45) / 30, 1 / BINS); return Math.floor(Math.log(hz / 30) / Math.log(r)); };
function settle(dsp, sig, frames = 30, dt = 1 / 40) { let f; for (let i = 0; i < frames; i++) { dsp.push(sig); f = dsp.frame(dt); } return f; }

test('FFT: a bin-centred sine lands in the right bin with the expected magnitude', () => {
  const re = new Float64Array(N), im = new Float64Array(N); const k = 64, w = (i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  for (let i = 0; i < N; i++) re[i] = 0.5 * Math.sin(2 * Math.PI * k * i / N) * w(i);
  fft(re, im);
  const mag = (j) => Math.hypot(re[j], im[j]) * 4 / N;
  assert.ok(Math.abs(mag(k) - 0.5) < 1e-9, 'full-scale-normalised magnitude of a 0.5 sine = 0.5');
  assert.ok(mag(k + 5) < 1e-3 && mag(k - 5) < 1e-3);
});

test('bin layout: 128 log-spaced bins from 30 Hz to 16 kHz, monotonic, clamped at low sample rates', () => {
  const L = makeBins(48000);
  assert.equal(L.fc.length, 128);
  assert.ok(Math.abs(L.lo[0] * L.hz - 30) < 1e-6); assert.ok(Math.abs(L.hi[127] * L.hz - 16000) < 1e-6);
  for (let i = 1; i < BINS; i++) { assert.ok(L.fc[i] > L.fc[i - 1]); assert.ok(Math.abs(L.hi[i - 1] - L.lo[i]) < 1e-9, 'contiguous'); }
  const ratio = L.fc[1] / L.fc[0]; assert.ok(Math.abs(L.fc[100] / L.fc[99] - ratio) < 1e-9, 'constant ratio = log spacing');
  assert.ok(Math.abs(makeBins(22050).hi[127] * makeBins(22050).hz - 22050 * 0.45) < 1e-6, 'top bin clamped to 0.45 x sample rate');
  // the low bins are narrower than one FFT bin (interpolated), the top ones span many
  assert.ok(L.hi[0] - L.lo[0] < 1); assert.ok(L.hi[127] - L.lo[127] > 5);
});

test('a sine shows up in the matching log bin (low, mid and high), values stay 0..255', () => {
  for (const hz of [80, 440, 1000, 5000, 12000]) {
    const f = settle(new PcDsp(48000), sine(hz, 0.3));
    const peak = f.fft.indexOf(Math.max(...f.fft)), want = binOf(hz);
    assert.ok(Math.abs(peak - want) <= 1, `${hz} Hz -> bin ${peak}, expected ~${want}`);
    assert.ok(f.fft.every((v) => Number.isInteger(v) && v >= 0 && v <= 255));
    assert.equal(f.fft.length, 128);
  }
});

test('works at 44.1 kHz too', () => {
  const f = settle(new PcDsp(44100), sine(1000, 0.3, 44100));
  assert.ok(Math.abs(f.fft.indexOf(Math.max(...f.fft)) - binOf(1000, 44100)) <= 1);
});

test('silence: gated to zeros, no beat, AGC does not creep up on noise floor', () => {
  const d = new PcDsp(48000);
  const f = settle(d, new Float32Array(N), 40);
  assert.equal(f.silent, true); assert.ok(f.fft.every((v) => v === 0)); assert.equal(f.beat, false); assert.equal(f.level, 0);
  const noise = Float32Array.from({ length: N }, (_, i) => 1e-5 * Math.sin(i * 12.9898)); // about -100 dBFS
  assert.equal(settle(d, noise, 20).silent, true);
});

test('AGC: a quiet sine and a loud sine both reach a lively height', () => {
  const quiet = settle(new PcDsp(48000), sine(1000, 0.002), 80);   // about -54 dBFS
  const loud = settle(new PcDsp(48000), sine(1000, 0.8), 80);
  assert.ok(Math.max(...loud.fft) >= 250);
  assert.ok(Math.max(...quiet.fft) >= 200, 'quiet track still fills the display, got ' + Math.max(...quiet.fft));
});

test('AGC: gain follows a level drop (release) so quiet passages recover', () => {
  const d = new PcDsp(48000); settle(d, sine(1000, 0.8), 40);
  const first = settle(d, sine(1000, 0.04), 10);      // -26 dB drop: just after it, dimmer than full
  const later = settle(d, sine(1000, 0.04), 120);     // 3 s later: recovered
  assert.ok(Math.max(...first.fft) < 200, 'dips at first: ' + Math.max(...first.fft)); assert.ok(Math.max(...later.fft) >= 210, 'recovers: ' + Math.max(...later.fft));
});

test('smoothing: fast attack, slower release', () => {
  const d = new PcDsp(48000); const loud = sine(1000, 0.5);
  d.push(loud); const a = d.frame(1 / 40); const peak = Math.max(...a.fft);
  assert.ok(peak > 150, 'attack is fast: ' + peak);
  d.push(new Float32Array(N)); const r = d.frame(1 / 40);       // signal gone (gated) -> decays rather than snapping to 0
  const after = Math.max(...r.fft); assert.ok(after > 0 && after < peak, 'release is gradual: ' + after + ' < ' + peak);
});

test('bands: bass tone fills bass, high tone fills treble; level in 0..1', () => {
  const b = settle(new PcDsp(48000), sine(80, 0.5)); assert.ok(b.bass > b.treble && b.bass > 0.2);
  const t = settle(new PcDsp(48000), sine(9000, 0.5)); assert.ok(t.treble > t.bass && t.treble > 0.01);
  for (const f of [b, t]) for (const k of ['level', 'bass', 'mid', 'treble']) assert.ok(f[k] >= 0 && f[k] <= 1);
});

test('beat detection: kicks every 0.5 s are found once each, a steady tone gives no beats', () => {
  const rate = 48000, d = new PcDsp(rate), hop = rate / 40; const beats = [];
  const total = rate * 4;
  for (let p = 0; p + hop <= total; p += hop) {
    const chunk = Float32Array.from({ length: hop }, (_, i) => { const t = (p + i) / rate, ph = t % 0.5; return 0.08 * Math.sin(2 * Math.PI * 1000 * t) + 0.6 * Math.exp(-ph * 14) * Math.sin(2 * Math.PI * 55 * t); });
    d.push(chunk); if (d.frame(1 / 40).beat) beats.push(p / rate);
  }
  assert.ok(beats.length >= 6 && beats.length <= 9, 'beats: ' + beats.join(','));
  for (let i = 1; i < beats.length; i++) assert.ok(beats[i] - beats[i - 1] >= 0.26 - 1e-9, 'refractory period');
  const steady = new PcDsp(rate); let n = 0;
  for (let i = 0; i < 160; i++) { steady.push(sine(200, 0.4, rate, hop)); if (steady.frame(1 / 40).beat) n++; }
  assert.ok(n <= 1, 'steady tone beats: ' + n);
});

test('golden fixture: the JS reference still produces the committed output (the C# port is checked against the same signal)', () => {
  const g = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'pcdsp-golden.json'), 'utf8'));
  assert.equal(g.rate, RATE); assert.equal(g.fps, FPS);
  const now = run();
  assert.equal(now.length, g.frames.length);
  now.forEach((f, i) => {
    assert.deepEqual(f.fft, g.frames[i].fft, 'frame ' + i);
    assert.equal(f.beat, g.frames[i].beat); assert.equal(f.silent, g.frames[i].silent);
    for (const k of ['level', 'bass', 'mid', 'treble']) assert.ok(Math.abs(f[k] - g.frames[i][k]) < 1e-4);
  });
  assert.ok(g.frames.slice(0, 18).every((f) => f.silent), 'starts silent'); assert.ok(g.frames.some((f) => f.beat), 'has beats');
});
