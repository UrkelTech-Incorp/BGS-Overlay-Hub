/* TEST ONLY — synthetic audio spectra for the dimension-engine tests, tools/feed-audio.js and /test/dimension-demo.html.
   Produces a linear-frequency FFT magnitude frame (128 bins, 0..255, low -> high), the same shape
   the Aurasonic phone app sends in its {type:'audio', fft:[...]} message. Deterministic (seeded). */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.BGSSynth = api; })(typeof self !== 'undefined' ? self : this, function () {
  const N = 128, HI = Math.floor(N * 0.8);
  const logPos = new Float32Array(N); for (let i = 0; i < N; i++) logPos[i] = i < 1 ? 0 : Math.min(1, Math.log(i) / Math.log(HI));
  function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
  const band = (x, lo, hi) => (x >= lo && x < hi ? 1 : 0);
  function shape(out, bass, mid, high, r) {
    for (let i = 0; i < N; i++) {
      const x = logPos[i];
      let v = bass * band(x, 0, 0.3) * (1 - x * 1.2) + mid * band(x, 0.3, 0.68) + high * band(x, 0.68, 1.01) * (1.1 - (x - 0.68));
      v += (r() - 0.5) * 0.04; out[i] = Math.max(0, Math.min(255, v * 255));
    }
    return out;
  }
  const kickEnv = (t, bpm) => { const beat = 60 / bpm; return Math.exp(-((t % beat) / 0.07)); };
  const snareEnv = (t, bpm) => { const beat = 60 / bpm; const ph = t % (2 * beat); return ph > beat ? Math.exp(-((ph - beat) / 0.09)) : 0; };
  const hatEnv = (t, bpm) => { const h = 30 / bpm; return Math.exp(-((t % h) / 0.03)); };
  /** frame(scenario, t seconds into the scenario, opts) -> Float32Array(128) 0..255 */
  function makeSynth(seed) {
    const r = rng(seed || 7), out = new Float32Array(N);
    return function frame(sc, t, o = {}) {
      const bpm = o.bpm || 124, L = o.length || 8;
      switch (sc) {
        case 'silence': out.fill(0); return out;
        case 'tone': out.fill(0); out[24] = 150; out[25] = 150; return out; // steady sine-like tone, no transients
        case 'intro': return shape(out, 0.04, 0.2 + 0.03 * Math.sin(t * 0.8), 0.07, r);
        case 'groove': { const k = kickEnv(t, bpm); return shape(out, 0.3 + 0.6 * k, 0.3 + 0.12 * snareEnv(t, bpm), 0.18 + 0.1 * hatEnv(t, bpm), r); }
        case 'build': { const q = Math.min(1, t / L); const roll = Math.exp(-((t % (0.5 / (1 + 3 * q))) / 0.05)); return shape(out, 0.12 * (1 - q) + 0.1 * kickEnv(t, bpm) * (1 - q), 0.28 + 0.36 * q + 0.1 * roll, 0.18 + 0.5 * q, r); }
        case 'drop': { const k = kickEnv(t, bpm); return shape(out, 0.65 + 0.35 * k, 0.55 + 0.1 * snareEnv(t, bpm), 0.38 + 0.12 * hatEnv(t, bpm), r); }
        case 'breakdown': return shape(out, 0.02, 0.2 + 0.02 * Math.sin(t), 0.12, r);
        case 'outro': { const f = Math.max(0.12, 1 - t / (o.length || 12)); const k = kickEnv(t, bpm); return shape(out, (0.3 + 0.6 * k) * f, (0.3 + 0.12 * snareEnv(t, bpm)) * f, 0.18 * f, r); }
        default: throw new Error('unknown scenario ' + sc);
      }
    };
  }
  /** A whole song timeline: [[scenario, seconds], ...] */
  const SONG = [['intro', 10], ['groove', 16], ['build', 8], ['drop', 12], ['breakdown', 10], ['groove', 10], ['outro', 12]];
  return { makeSynth, N, SONG };
});
