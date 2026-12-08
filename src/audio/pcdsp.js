'use strict';
/**
 * PC audio DSP: the reference implementation of what windows/pc-audio.cs does on the PC.
 * The C# helper is a line-by-line port of this file (same constants, same maths), and
 * test/fixtures/pcdsp-golden.json + tools/verify-csharp-dsp.sh keep the two in step.
 *
 *   mono samples -> last 2048 -> Hann window -> real FFT -> magnitude (1.0 = full-scale sine)
 *   -> 128 log-spaced bins 30 Hz..16 kHz (interpolated where a bin is narrower than an FFT bin,
 *      peak-picked where it is wider) -> dB -> +3 dB/octave tilt (music falls off ~ -4 dB/oct)
 *   -> AGC (fast attack, slow release that speeds up after big drops, noise gate) -> 48 dB window below the AGC peak -> 0..1
 *   -> attack/release smoothing -> fft[128] 0..255, level/bass/mid/treble 0..1, beat.
 */
const N = 2048;
const BINS = 128;
const F_MIN = 30;
const F_MAX = 16000;
const TILT_DB_PER_OCT = 3;       // relative to TILT_REF_HZ
const TILT_REF_HZ = 100;
const GATE_DB = -75;             // window RMS below this (dBFS) counts as silence
const PEAK_FLOOR_DB = -60;       // AGC never amplifies beyond this ("quietest track still lively")
const PEAK_INIT_DB = -40;
const PEAK_ATTACK_S = 0.05;
const PEAK_RELEASE_DB_PER_S = 4;
const PEAK_FAST_AFTER_DB = 12;   // when the signal is more than this far below the AGC peak (new, quieter track) release faster
const PEAK_FAST_RELEASE = 0.5;   // extra dB/s per dB beyond that
const RANGE_DB = 48;
const SMOOTH_ATTACK_S = 0.02;
const SMOOTH_RELEASE_S = 0.11;
const BASS_MAX_HZ = 250;
const MID_MAX_HZ = 4000;
const BEAT_BASS_MAX_HZ = 150;
const BEAT_HIST = 30;
const BEAT_MIN = 0.25;
const BEAT_RATIO = 1.35;
const BEAT_ADD = 0.03;
const BEAT_REFRACTORY_S = 0.26;

function hann() { const w = new Float64Array(N); for (let i = 0; i < N; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N); return w; }
const HANN = hann();

/** In-place radix-2 complex FFT. */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, half = len >> 1;
    for (let k = 0; k < half; k++) {
      const wr = Math.cos(ang * k), wi = Math.sin(ang * k);
      for (let i = k; i < n; i += len) {
        const j = i + half;
        const xr = re[j] * wr - im[j] * wi, xi = re[j] * wi + im[j] * wr;
        re[j] = re[i] - xr; im[j] = im[i] - xi; re[i] += xr; im[i] += xi;
      }
    }
  }
}

/** Log-spaced bin layout for a sample rate: per bin the FFT-bin range and centre frequency. */
function makeBins(sampleRate) {
  const hz = sampleRate / N;
  const fMax = Math.min(F_MAX, sampleRate * 0.45);
  const r = Math.pow(fMax / F_MIN, 1 / BINS);
  const lo = new Float64Array(BINS), hi = new Float64Array(BINS), fc = new Float64Array(BINS), tilt = new Float64Array(BINS);
  for (let i = 0; i < BINS; i++) {
    const f0 = F_MIN * Math.pow(r, i), f1 = F_MIN * Math.pow(r, i + 1);
    lo[i] = f0 / hz; hi[i] = f1 / hz; fc[i] = Math.sqrt(f0 * f1);
    tilt[i] = TILT_DB_PER_OCT * Math.log2(fc[i] / TILT_REF_HZ);
  }
  return { hz, lo, hi, fc, tilt };
}

class PcDsp {
  constructor(sampleRate = 48000) {
    this.rate = sampleRate;
    this.layout = makeBins(sampleRate);
    this.ring = new Float64Array(N); this.fill = 0;           // newest sample at ring[N-1] after shifting
    this.re = new Float64Array(N); this.im = new Float64Array(N);
    this.mag = new Float64Array(N / 2 + 1);
    this.x = new Float64Array(BINS); this.s = new Float64Array(BINS);
    this.peakDb = PEAK_INIT_DB; this.t = 0; this.lastBeat = -1e9; this.prevBass = 0; this.hist = []; this.gated = true;
  }
  /** Append mono samples (floats, -1..1). */
  push(samples) {
    const n = samples.length;
    if (n >= N) { for (let i = 0; i < N; i++) this.ring[i] = samples[n - N + i]; return; }
    this.ring.copyWithin(0, n);
    for (let i = 0; i < n; i++) this.ring[N - n + i] = samples[i];
  }
  /** Produce one frame; dt = seconds since the previous frame. */
  frame(dt) {
    const L = this.layout, ring = this.ring, re = this.re, im = this.im;
    let sq = 0;
    for (let i = 0; i < N; i++) { const v = ring[i]; sq += v * v; re[i] = v * HANN[i]; im[i] = 0; }
    const rmsDb = 20 * Math.log10(Math.sqrt(sq / N) + 1e-12);
    fft(re, im);
    const mag = this.mag, norm = 4 / N;
    for (let k = 0; k <= N / 2; k++) mag[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]) * norm;
    const gated = rmsDb < GATE_DB;
    this.gated = gated;
    const x = this.x, s = this.s, db = new Float64Array(BINS);
    let frameMax = -1e9;
    for (let i = 0; i < BINS; i++) {
      let m;
      if (L.hi[i] - L.lo[i] < 1) {
        const c = (L.lo[i] + L.hi[i]) / 2, k = Math.floor(c), f = c - k;
        m = mag[k] * (1 - f) + mag[Math.min(k + 1, N / 2)] * f;
      } else {
        m = 0;
        for (let k = Math.ceil(L.lo[i]); k <= Math.floor(L.hi[i]) && k <= N / 2; k++) if (mag[k] > m) m = mag[k];
      }
      db[i] = 20 * Math.log10(Math.max(m, 1e-7)) + L.tilt[i];
      if (db[i] > frameMax) frameMax = db[i];
    }
    if (!gated) {
      if (frameMax > this.peakDb) this.peakDb += (frameMax - this.peakDb) * (1 - Math.exp(-dt / PEAK_ATTACK_S));
      else this.peakDb -= (PEAK_RELEASE_DB_PER_S + PEAK_FAST_RELEASE * Math.max(0, this.peakDb - frameMax - PEAK_FAST_AFTER_DB)) * dt;
      if (this.peakDb < PEAK_FLOOR_DB) this.peakDb = PEAK_FLOOR_DB;
    }
    const base = this.peakDb - RANGE_DB;
    for (let i = 0; i < BINS; i++) {
      let v = gated ? 0 : (db[i] - base) / RANGE_DB;
      x[i] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
    const aA = 1 - Math.exp(-dt / SMOOTH_ATTACK_S), aR = 1 - Math.exp(-dt / SMOOTH_RELEASE_S);
    const fftOut = new Array(BINS);
    let sumAll = 0, sb = 0, nb = 0, sm = 0, nm = 0, st = 0, nt = 0, bb = 0, nbb = 0;
    for (let i = 0; i < BINS; i++) {
      s[i] += (x[i] - s[i]) * (x[i] > s[i] ? aA : aR);
      fftOut[i] = Math.round(s[i] * 255);
      sumAll += s[i];
      const f = L.fc[i];
      if (f < BASS_MAX_HZ) { sb += s[i]; nb++; } else if (f < MID_MAX_HZ) { sm += s[i]; nm++; } else { st += s[i]; nt++; }
      if (f < BEAT_BASS_MAX_HZ) { bb += x[i]; nbb++; }
    }
    const bassRaw = nbb ? bb / nbb : 0;
    this.t += dt;
    let avg = 0; for (let i = 0; i < this.hist.length; i++) avg += this.hist[i];
    avg = this.hist.length ? avg / this.hist.length : 0;
    const beat = !gated && bassRaw > BEAT_MIN && bassRaw > avg * BEAT_RATIO + BEAT_ADD && bassRaw > this.prevBass && this.t - this.lastBeat >= BEAT_REFRACTORY_S;
    if (beat) this.lastBeat = this.t;
    this.hist.push(bassRaw); if (this.hist.length > BEAT_HIST) this.hist.shift();
    this.prevBass = bassRaw;
    const c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
    return {
      level: c01(sumAll / BINS * 1.5), bass: nb ? sb / nb : 0, mid: nm ? sm / nm : 0, treble: nt ? st / nt : 0,
      beat, fft: fftOut, silent: gated, peakDb: this.peakDb,
    };
  }
}

module.exports = { PcDsp, makeBins, fft, N, BINS, F_MIN, F_MAX };
