/* BGS Dimension Engine v1.0 — BGS Studios Entertainment / Aurasonic
   One shared, style-agnostic module for the three dimension tiers:
     4D TIME ECHO   rolling history buffer, 5 ghost samples (alpha 0.4 -> 0.05), beat echo,
                    optional spectrogram history strip, drop anticipation
     5D AWARENESS   song-state classifier over the real FFT feed
                    (intro / groove / build / drop / breakdown / outro / idle), per-style
                    behaviour tables eased over ~600 ms, once-per-track artwork accent tint (<= 20 %)
     6D PHASE LIGHT velocity-as-light: per-element velocity -> additive colour (hue = direction,
                    brightness = speed), radial velocity pulse on every detected kick
   The engine NEVER draws or touches the page. It computes numbers; each style decides how to draw them.
   Plain JS, no dependencies. Works in the browser (window.BGSDimension) and in Node (require) for tests.

   Frame order inside a style's own rAF (animation-frame) loop:
     D.update(dt)                 analyse audio, classify, detect kicks, ease behaviour (dt in ms)
     D.set(h, x, y, v)            write every registered element's new position / value
     D.commit()                   the ONE shared pass: velocities, 4D history writes, 6D colours
     ...read D.ghosts(h) / D.echo(h) / D.phase(h) / D.getBehavior() and draw. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') {
    window.BGSDimensionEngine = api;
    if (!window.BGSDimension) window.BGSDimension = api.createEngine();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STATES = ['intro', 'groove', 'build', 'drop', 'breakdown', 'outro', 'idle'];
  const HARD_CAP = 2048;

  // ---- classifier thresholds (all tunable through init({thresholds:{...}}) or setThresholds) ----
  // Energies are the mean of the 32 engine bins (0..1) after auto-gain (see agcFloor), so they
  // describe loudness relative to the loudest part of the song heard so far, not the system volume.
  const DEFAULT_THRESHOLDS = {
    silence: 0.02,        // raw (pre-gain) average energy below this = silence -> idle
    idleAfterMs: 700,     // silence / paused this long before the state becomes idle
    agcFloor: 0.35,       // auto-gain never divides by less than this (quiet songs are not blown up)
    agcDecaySec: 30,      // how fast the loudness reference forgets a loud peak
    grooveMin: 0.30,      // normalised average energy for a "full" groove
    introMaxSec: 45,      // intro can only happen this early in a track...
    introEnergyMax: 0.30, // ...and while energy stays under this
    buildSlope: 0.035,    // energy rise per second (3 s least-squares slope) that counts as a build;
                          // the 3 s must also rise half-second by half-second (4 of 5 steps up), so a single
                          // jump in loudness is not mistaken for a build
    buildMinEnergy: 0.16, // builds need at least this much energy
    buildStepMax: 0.45,   // no single half-second may hold more than this share of the 3 s rise (a jump is not a build)
    dropEnergy: 0.68,     // normalised fast energy to enter a drop
    dropJump: 1.22,       // fast energy must be >= this x the energy 0.6-1.6 s earlier (a sudden step)
    dropBassMin: 0.15,    // bass share of the spectrum needed to enter a drop
    dropKeep: 0.72,       // stay in drop while energy >= this x the energy the drop started with
    dropBassJump: 1.8,    // ...or the bass band must be >= this x what it was 0.6-1.6 s earlier (bass comes back)
    dropOverLong: 1.3,    // ...or fast energy >= this x the long-term (12 s) energy
    warmupSec: 3,         // seconds of music before build / drop can be detected (averages settle)
    breakdownRatio: 0.62, // average energy below this x the long-term energy = breakdown
    breakdownBassMax: 0.18, // ...or bass share below this while energy is low
    outroProgress: 0.86,  // track progress after which falling energy means outro
    outroSlope: -0.004,   // slope at or below this (late in the track) = outro
    holdMs: 450,          // a new state must win this long before it is committed (hysteresis)
    dropHoldMs: 90,       // drops commit fast
    kickK: 1.7,           // kick: low-band spectral flux must exceed kickK x its running mean...
    kickMinFlux: 0.045,   // ...and this absolute floor (steady tones have ~0 flux)
    kickBassMin: 0.10,    // bass energy needed for a kick
    kickRefractoryMs: 170 // no two kicks closer than this
  };

  const DEFAULTS = {
    source: 'auto',       // 'hub' | 'webaudio' | 'manual' | 'auto'
    hub: null,            // the BGS runtime object (window.BGS) for source 'hub'
    allowSimulated: true, // hub without a phone feed: use the hub's simulated bars (marked 'simulated')
    fftScale: 'auto',     // 'log' | 'linear' | 'auto' (log when the feed has >= 48 bins)
    enable4D: true, enable5D: true, enable6D: true,
    bins: 32,
    historySec: 2, historyHz: 60,
    ghostCount: 5, ghostAlphaStart: 0.4, ghostAlphaEnd: 0.05, ghostSpacingMs: 70,
    echoMs: 1100,
    spectrogram: false, spectrogramCols: 120, spectrogramHz: 30,
    anticipationSec: 4,
    transitionMs: 600,
    accentMax: 0.2,
    maxElements: 1536,
    center: [0, 0], kickRadius: 420, kickStrength: 520, kickDecayMs: 220,
    phaseSpeedRef: 320, phaseGain: 0.9, phaseWarmHue: 335, phaseCoolHue: 196,
    idleMotion: 0.04,
    reducedMotion: false,
    autoDegrade: true, frameBudgetMs: 1000 / 60,
    debug: false,
    thresholds: null
  };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ema = (dtSec, tau) => 1 - Math.exp(-dtSec / Math.max(1e-4, tau));
  const smooth = (t) => t * t * (3 - 2 * t);
  function hsl2rgb(h, s, l) {
    h = ((h % 360) + 360) % 360; const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
    let r, g, b; if (h < 60) { r = c; g = x; b = 0; } else if (h < 120) { r = x; g = c; b = 0; } else if (h < 180) { r = 0; g = c; b = x; } else if (h < 240) { r = 0; g = x; b = c; } else if (h < 300) { r = x; g = 0; b = c; } else { r = c; g = 0; b = x; }
    return [r + m, g + m, b + m];
  }
  function rgb2hsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; } return [h, s, l]; }
  const lerpHue = (a, b, t) => { let d = ((b - a + 540) % 360) - 180; return a + d * t; };

  function createEngine(initial) {
    const cfg = Object.assign({}, DEFAULTS);
    const T = Object.assign({}, DEFAULT_THRESHOLDS);
    const B = cfg.bins;
    // ---------------- audio input ----------------
    const spec = new Float32Array(B), raw = new Float32Array(B), prevRaw = new Float32Array(B);
    let input = { spectrum: null, playing: false, positionMs: 0, durationMs: 0, trackKey: null, fresh: false };
    let sourceTag = 'none', hub = null, lastFftRef = null, lastBands = '', analyser = null, anaBuf = null, unsubs = [];
    let inited = false;
    // ---------------- clock / features ----------------
    let now = 0, peak = 0;
    const F = { bassFast: 0, slope3: 0, rising: false, energy: 0, rawEnergy: 0, eFast: 0, eAvg: 0, eLong: 0, centroid: 0, bass: 0, bassShare: 0, flux: 0, fluxMean: 0.01, slope: 0, kickRate: 0 };
    const SR = 40; const slopeRing = new Float32Array(SR), bassRing = new Float32Array(SR); let musicFor = 0; let slopeN = 0, slopeHead = 0, slopeAcc = 0; // 10 Hz, 4 s
    let silentFor = 0, playing = false;
    // ---------------- 5D ----------------
    let state = 'idle', prevState = 'idle', confidence = 1, pending = null, pendingFor = 0, stateSince = 0;
    let lastBuildAt = -1e9, trackKey = null, trackStart = 0, hadGroove = false, dropEntryE = 0, dropCount = 0;
    let behaviorTable = null; const beh = {}; let behFrom = {}, behTo = {}, behT = 1;
    const tint = { rgb: [0, 0, 0], hex: '#000000', amount: 0, key: null, samples: 0 };
    // ---------------- 4D ----------------
    let antic = 0; let specgram = null, sgCols = 0, sgHead = 0, sgAcc = 0;
    // ---------------- kicks ----------------
    let lastKick = -1e9, kickEnv = 0; const kickTimes = [];
    const listeners = { state: [], kick: [] };
    // ---------------- motion / quality ----------------
    let motion = 0, quality = 2, slowFor = 0, fastFor = 0, dtAvg = 1000 / 60, frameNo = 0;
    const stats = { elements: 0, capacity: 0, rejected: 0, quality: 2, updateMs: 0, commitMs: 0 };
    // ---------------- element pool ----------------
    let cap = 0, H = 0, ids = new Map(), free = [], used = null;
    let X, Y, V, PX, PY, PV, VX, VY, VV, IX, IY, IV, FL, OX, OY, SREF, HW, HC, GAIN, MODE, REG, HX, HY, HV, HT, EX, EY, EV, PH;
    let hHead = -1, hCount = 0, hLastWrite = -1e9, echoAt = -1e9, lastCommit = 0, commitDt = 16.7;
    const FLAG_TRAIL = 1, FLAG_PHASE = 2, FLAG_ECHO = 4, FLAG_KICK = 8, FLAG_SET = 16;
    let ghostBuf = new Float32Array(5 * 4); const echoBuf = new Float32Array(4); const phaseObj = { r: 0, g: 0, b: 0, a: 0 }; const impBuf = new Float32Array(2);

    function alloc(n) {
      cap = clamp(Math.floor(n) || 0, 1, HARD_CAP); H = Math.max(8, Math.ceil(cfg.historySec * cfg.historyHz) + 2);
      const f = () => new Float32Array(cap);
      X = f(); Y = f(); V = f(); PX = f(); PY = f(); PV = f(); VX = f(); VY = f(); VV = f(); IX = f(); IY = f(); IV = f();
      OX = f(); OY = f(); SREF = f(); HW = f(); HC = f(); GAIN = f(); REG = f(); EX = f(); EY = f(); EV = f();
      FL = new Uint8Array(cap); MODE = new Uint8Array(cap); used = new Uint8Array(cap); PH = new Float32Array(cap * 4);
      HX = new Float32Array(cap * H); HY = new Float32Array(cap * H); HV = new Float32Array(cap * H); HT = new Float64Array(H).fill(-1e12);
      ids = new Map(); free = []; for (let i = cap - 1; i >= 0; i--) free.push(i);
      hHead = -1; hCount = 0; stats.capacity = cap; stats.elements = 0; stats.rejected = 0;
    }

    // ================= audio adapters =================
    function resample(arr, scaleHint) {
      const L = arr.length; if (!L) { raw.fill(0); return; }
      let mx = 0; for (let i = 0; i < L; i++) if (arr[i] > mx) mx = arr[i];
      const s = scaleHint || (mx > 1.5 ? 255 : 1);
      const useLog = cfg.fftScale === 'log' || (cfg.fftScale === 'auto' && L >= 48 && sourceTag !== 'simulated');
      for (let k = 0; k < B; k++) {
        let a, b;
        if (useLog) { const hi = Math.max(2, Math.floor(L * 0.8)); a = Math.floor(Math.pow(hi, k / B)); b = Math.max(a + 1, Math.floor(Math.pow(hi, (k + 1) / B))); }
        else { a = Math.floor((k / B) * L); b = Math.max(a + 1, Math.floor(((k + 1) / B) * L)); }
        let sum = 0, n = 0; for (let i = a; i < b && i < L; i++) { sum += +arr[i] || 0; n++; }
        raw[k] = clamp(n ? sum / n / s : 0, 0, 1);
      }
    }
    function bandsToSpectrum(bass, mid, treble) { // phone feed without fft: rebuild a coarse 3-band spectrum
      for (let k = 0; k < B; k++) { const x = k / (B - 1); const wB = Math.max(0, 1 - x / 0.22), wT = Math.max(0, (x - 0.55) / 0.45), wM = Math.max(0, 1 - wB - wT); raw[k] = clamp(bass * wB + mid * wM + treble * wT, 0, 1); }
    }
    function readHub() {
      const A = hub.audio || {}; const t = hub.track;
      input.playing = !!(t && t.playing); input.trackKey = t ? t.key || t.title || null : null;
      if (hub.progress) { const p = hub.progress(); input.positionMs = p.pos || 0; input.durationMs = p.dur || 0; }
      input.fresh = false;
      if (A.live) {
        if (A.fft && A.fft.length) { sourceTag = A.src === 'pc' ? 'pc-fft' : 'phone-fft'; if (A.fft !== lastFftRef) { lastFftRef = A.fft; resample(A.fft); input.fresh = true; } }
        else { sourceTag = A.src === 'pc' ? 'pc-bands' : 'phone-bands'; const key = A.bass + '|' + A.mid + '|' + A.treble; if (key !== lastBands) { lastBands = key; bandsToSpectrum(+A.bass || 0, +A.mid || 0, +A.treble || 0); input.fresh = true; } }
      } else if (cfg.allowSimulated && hub.bars) { sourceTag = 'simulated'; resample(hub.bars, 1); input.fresh = true; }
      else { sourceTag = 'silent'; raw.fill(0); input.fresh = true; }
    }
    function readWebAudio() {
      if (!analyser) { raw.fill(0); return; }
      analyser.getByteFrequencyData(anaBuf); resample(anaBuf, 255); input.fresh = true;
      if (typeof cfg.playing === 'function') input.playing = !!cfg.playing(); else input.playing = F.rawEnergy > T.silence || silentFor < T.idleAfterMs;
    }
    async function startWebAudio(c) {
      const AC = window.AudioContext || window.webkitAudioContext; const ctx = c.audioContext || new AC();
      let node = c.node;
      if (!node) { const stream = c.stream || await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); node = ctx.createMediaStreamSource(stream); }
      analyser = ctx.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.55; node.connect(analyser);
      anaBuf = new Uint8Array(analyser.frequencyBinCount); sourceTag = 'webaudio';
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
      return analyser;
    }

    // ================= public: init / config =================
    function init(c) {
      c = c || {};
      unsubs.forEach((u) => { try { u(); } catch (e) { /* ignore */ } }); unsubs = [];
      Object.assign(cfg, DEFAULTS, c); Object.assign(T, DEFAULT_THRESHOLDS, c.thresholds || {});
      if (cfg.source === 'auto') cfg.source = cfg.hub || (typeof window !== 'undefined' && window.BGS) ? 'hub' : 'manual';
      hub = cfg.source === 'hub' ? (cfg.hub || (typeof window !== 'undefined' ? window.BGS : null)) : null;
      if (cfg.source === 'hub' && !hub) cfg.source = 'manual';
      if (cfg.reducedMotion) { cfg.ghostCount = Math.min(cfg.ghostCount, 3); cfg.kickStrength *= 0.4; }
      ghostBuf = new Float32Array(Math.max(1, cfg.ghostCount) * 4);
      alloc(cfg.maxElements);
      sgCols = cfg.spectrogramCols; specgram = new Uint8Array(sgCols * B); sgHead = 0;
      now = 0; state = 'idle'; prevState = 'idle'; pending = null; motion = 0; antic = 0; kickEnv = 0; quality = 2; peak = 0;
      F.eFast = F.eAvg = F.eLong = 0; slopeN = 0; slopeHead = 0; spec.fill(0); prevRaw.fill(0);
      tint.amount = 0; tint.key = null;
      if (hub && hub.on) {
        const sample = () => { if (hub.img && hub.track) setArtwork(hub.img, hub.track.key); };
        hub.on('track', sample); hub.on('art', sample);
      }
      if (cfg.source === 'webaudio') startWebAudio(c).catch((e) => { sourceTag = 'webaudio-denied'; if (typeof console !== 'undefined') console.warn('[dimension] microphone/loopback unavailable:', e && e.message); });
      setBehaviorTarget(true);
      inited = true; return api;
    }
    function setFlags(f) { ['enable4D', 'enable5D', 'enable6D'].forEach((k) => { if (f && k in f) cfg[k] = !!f[k]; }); if (!cfg.enable5D) tint.amount = 0; return api; }
    function getFlags() { return { enable4D: cfg.enable4D, enable5D: cfg.enable5D, enable6D: cfg.enable6D }; }
    function setThresholds(t) { Object.assign(T, t || {}); return api; }
    function feed(frame) { // manual source (tests, custom inputs): {spectrum:number[] (0..1 or 0..255), playing, positionMs, durationMs, trackKey}
      if (frame.spectrum) { sourceTag = sourceTag === 'none' ? 'manual' : sourceTag; resample(frame.spectrum, frame.scale); }
      input.playing = frame.playing !== undefined ? !!frame.playing : true;
      if (frame.positionMs !== undefined) input.positionMs = frame.positionMs; if (frame.durationMs !== undefined) input.durationMs = frame.durationMs;
      if (frame.trackKey !== undefined) input.trackKey = frame.trackKey; input.fresh = true; return api;
    }

    // ================= update: analysis + classifier + kicks + easing =================
    function update(dtMs) {
      const t0 = perfNow();
      if (!inited) init({});
      const dt = clamp(+dtMs || 16.67, 0.1, 250), dts = dt / 1000; now += dt; frameNo++;
      if (cfg.source === 'hub' && hub) readHub(); else if (cfg.source === 'webaudio') readWebAudio();
      // track change
      if (input.trackKey !== trackKey) { trackKey = input.trackKey; trackStart = now - (input.positionMs || 0); hadGroove = false; dropCount = 0; }
      // --- features ---
      let sum = 0, cen = 0, bass = 0; const lowN = Math.max(2, Math.round(B * 0.16));
      for (let k = 0; k < B; k++) { const v = raw[k]; sum += v; cen += v * (k + 0.5); if (k < lowN) bass += v; }
      const eRaw = sum / B; F.rawEnergy = eRaw;
      peak = Math.max(eRaw, peak * Math.exp(-dts / T.agcDecaySec));
      const e = eRaw / Math.max(peak, T.agcFloor); F.energy = e;
      F.bass = bass / lowN; const bs = sum > 1e-6 ? bass / sum : 0; const c = sum > 1e-6 ? cen / sum / B : 0;
      F.eFast += (e - F.eFast) * ema(dts, 0.3); F.eAvg += (e - F.eAvg) * ema(dts, 1.5); F.eLong += (e - F.eLong) * ema(dts, clamp(musicFor / 1000, 0.5, 12)); // long-term reference settles quickly at music start
      F.centroid += (c - F.centroid) * ema(dts, 0.8); F.bassShare += (bs - F.bassShare) * ema(dts, 0.45); F.bassFast += (F.bass / Math.max(peak, T.agcFloor) - F.bassFast) * ema(dts, 0.3);
      // 4 s energy history at 10 Hz for the slope / drop step
      slopeAcc += dt; while (slopeAcc >= 100) { slopeAcc -= 100; slopeHead = (slopeHead + 1) % SR; slopeRing[slopeHead] = F.eFast; bassRing[slopeHead] = F.bassFast; slopeN = Math.min(SR, slopeN + 1); }
      F.slope = slopeN >= 10 ? lsSlope(slopeN) : 0; F.slope3 = slopeN >= 30 ? lsSlope(30) : 0;
      if (slopeN >= 30) { const m = (a) => { let t = 0; for (let j = a; j < a + 5; j++) t += slopeRing[(slopeHead - j + SR) % SR]; return t / 5; }; const d = T.buildSlope * 0.5 * 0.5; let ups = 0, tot = 0, mx = 0; for (let q = 0; q < 5; q++) { const inc = m(q * 5) - m(q * 5 + 5); if (inc > d) ups++; if (inc > 0) { tot += inc; if (inc > mx) mx = inc; } } F.rising = ups >= 4 && tot > 0 && mx / tot <= T.buildStepMax; } else F.rising = false;
      // smoothed spectrum for styles (fast attack, slower release)
      for (let k = 0; k < B; k++) { const v = raw[k]; spec[k] += (v - spec[k]) * (v > spec[k] ? ema(dts, 0.03) : ema(dts, 0.12)); }
      // --- playing / silence ---
      if (!input.playing || eRaw < T.silence) silentFor += dt; else silentFor = 0;
      playing = silentFor < T.idleAfterMs; musicFor = playing && silentFor === 0 ? musicFor + dt : playing ? musicFor : 0;
      // --- kick: low-band spectral flux onset (never a timer) ---
      if (input.fresh) {
        let fl = 0; for (let k = 0; k < lowN; k++) { const d = raw[k] - prevRaw[k]; if (d > 0) fl += d; }
        fl /= lowN; F.flux = fl;
        const thr = Math.max(T.kickMinFlux, F.fluxMean * T.kickK);
        if (playing && fl > thr && F.bass >= T.kickBassMin && now - lastKick >= T.kickRefractoryMs) fireKick(clamp(fl / thr - 0.5, 0.25, 1));
        F.fluxMean += (fl - F.fluxMean) * 0.06;
        prevRaw.set(raw); input.fresh = false;
      }
      while (kickTimes.length && now - kickTimes[0] > 4000) kickTimes.shift();
      F.kickRate = kickTimes.length / 4;
      kickEnv = Math.max(0, kickEnv - dt / 260);
      // --- classifier (5D) ---
      classify(dt);
      // --- anticipation (4D): rising energy over ~4 s pre-brightens before a drop ---
      let at = 0;
      if (cfg.enable4D && playing) { const rise = musicFor < T.warmupSec * 1000 ? 0 : clamp(F.slope3 / (T.buildSlope * 2), 0, 1) * (F.rising ? 1 : 0.4); at = state === 'build' ? Math.max(0.35, rise) : state === 'drop' ? 0 : rise * 0.5; at *= clamp(slopeN / SR, 0, 1) * clamp(4 / cfg.anticipationSec, 0.5, 2); at = clamp(at, 0, 1); }
      antic += (at - antic) * ema(dts, at > antic ? 0.6 : 0.25);
      // --- motion: idle collapses everything to near-stillness ---
      const mt = playing ? 1 : cfg.idleMotion; motion += (mt - motion) * ema(dts, 0.35);
      // --- behaviour easing ---
      if (behT < 1) { behT = Math.min(1, behT + dt / cfg.transitionMs); const k = smooth(behT); for (const p in behTo) beh[p] = behFrom[p] + (behTo[p] - behFrom[p]) * k; }
      // --- quality monitor: graceful degradation on weak machines ---
      dtAvg += (dt - dtAvg) * 0.05;
      if (cfg.autoDegrade) {
        if (dtAvg > cfg.frameBudgetMs * 1.4) { slowFor += dt; fastFor = 0; if (slowFor > 2000 && quality > 0) { quality--; slowFor = 0; } }
        else if (dtAvg < cfg.frameBudgetMs * 1.1) { fastFor += dt; slowFor = 0; if (fastFor > 8000 && quality < 2) { quality++; fastFor = 0; } }
      }
      stats.quality = quality; stats.updateMs = perfNow() - t0;
      return api;
    }
    function lsSlope(n) { // least-squares slope of the newest n samples of the 10 Hz energy ring, per second
 let sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (let j = 0; j < n; j++) { const y = slopeRing[(slopeHead - (n - 1 - j) + SR) % SR]; const x = j / 10; sx += x; sy += y; sxx += x * x; sxy += x * y; }
      const d = n * sxx - sx * sx; return d > 1e-9 ? (n * sxy - sx * sy) / d : 0;
    }
    function ringAgo(ms, ring) { const k = Math.round(ms / 100); if (k >= slopeN) return null; return (ring || slopeRing)[(slopeHead - k + SR) % SR]; }
    function fireKick(strength) {
      lastKick = now; kickEnv = Math.max(kickEnv, strength); kickTimes.push(now);
      if (cfg.enable4D) { echoAt = now; for (let i = 0; i < cap; i++) if (used[i] && (FL[i] & FLAG_ECHO)) { EX[i] = X[i]; EY[i] = Y[i]; EV[i] = V[i]; } }
      if (cfg.enable6D) {
        const [cx, cy] = cfg.center; const R = cfg.kickRadius, S = cfg.kickStrength * strength;
        for (let i = 0; i < cap; i++) {
          if (!used[i] || !(FL[i] & FLAG_KICK)) continue;
          const dx = X[i] - cx, dy = Y[i] - cy, d = Math.hypot(dx, dy); if (d > R) continue;
          const fall = 1 - d / R; const nx = d > 1e-3 ? dx / d : 0, ny = d > 1e-3 ? dy / d : 0;
          IX[i] += nx * S * fall; IY[i] += ny * S * fall; IV[i] += S * fall;
        }
      }
      listeners.kick.forEach((f) => { try { f(strength, now); } catch (e) { report(e); } });
    }
    function classify(dt) {
      let cand, conf;
      if (!playing) { cand = 'idle'; conf = 1; }
      else if (!cfg.enable5D) { cand = 'groove'; conf = 1; }
      else {
        const pos = now - trackStart, dur = input.durationMs, prog = dur > 0 ? (input.positionMs || 0) / dur : 0;
        const warm = musicFor >= T.warmupSec * 1000;
        const before = ringAgo(1600), mid = ringAgo(600); const ref = before !== null && mid !== null ? (before + mid) / 2 : null;
        const bB = ringAgo(1600, bassRing), bM = ringAgo(600, bassRing); const bref = bB !== null && bM !== null ? (bB + bM) / 2 : null;
        const loudEnough = F.eFast >= T.dropEnergy && F.bassShare >= T.dropBassMin;
        const stepUp = (ref !== null && F.eFast >= ref * T.dropJump) || (bref !== null && F.bassFast >= Math.max(0.02, bref) * T.dropBassJump) || F.eFast >= F.eLong * T.dropOverLong;
        if (state === 'drop' && F.eFast >= dropEntryE * T.dropKeep && F.eFast >= T.dropEnergy * 0.8) { cand = 'drop'; conf = clamp((F.eFast / (dropEntryE * T.dropKeep) - 1) * 4 + 0.6, 0.5, 1); }
        else if (warm && loudEnough && (stepUp || state === 'build' || now - lastBuildAt < 3000)) { cand = 'drop'; conf = clamp((F.eFast / T.dropEnergy - 1) * 3 + 0.6, 0.5, 1); }
        else if (warm && F.slope3 >= T.buildSlope && F.rising && F.eAvg >= T.buildMinEnergy && !(dur > 0 && prog >= T.outroProgress)) { cand = 'build'; conf = clamp(F.slope3 / T.buildSlope - 0.5, 0.4, 1); }
        else if (dur > 0 && prog >= T.outroProgress && (F.slope <= T.outroSlope || F.eAvg < T.grooveMin)) { cand = 'outro'; conf = clamp((prog - T.outroProgress) / (1 - T.outroProgress) + 0.5, 0.5, 1); }
        else if (!hadGroove && pos < T.introMaxSec * 1000 && F.eAvg < T.introEnergyMax) { cand = 'intro'; conf = clamp(1 - F.eAvg / T.introEnergyMax + 0.4, 0.4, 1); }
        else if (hadGroove && (F.eAvg < F.eLong * T.breakdownRatio || (F.bassShare < T.breakdownBassMax && F.eAvg < T.grooveMin))) { cand = 'breakdown'; conf = clamp(1 - F.eAvg / Math.max(1e-3, F.eLong) + 0.3, 0.4, 1); }
        else if (F.eAvg >= T.grooveMin * 0.8) { cand = 'groove'; conf = clamp((F.eAvg - T.grooveMin * 0.8) / 0.2 + 0.5, 0.4, 1); }
        else { cand = hadGroove ? 'breakdown' : 'intro'; conf = 0.45; }
      }
      if (cand === state) { pending = null; pendingFor = 0; confidence += (conf - confidence) * 0.1; }
      else {
        if (pending !== cand) { pending = cand; pendingFor = 0; }
        pendingFor += dt;
        const need = cand === 'drop' ? T.dropHoldMs : cand === 'idle' ? 0 : state === 'build' && cand === 'groove' ? T.holdMs * 2.5 : T.holdMs; // a build waits a little longer for its drop
        if (pendingFor >= need) {
          prevState = state; state = cand; confidence = conf; stateSince = now; pending = null; pendingFor = 0;
          if (state === 'groove' || state === 'drop') hadGroove = true;
          if (prevState === 'build') lastBuildAt = now;
          if (state === 'drop') { dropEntryE = F.eFast; dropCount++; antic = 0; }
          setBehaviorTarget(false);
          listeners.state.forEach((f) => { try { f(state, prevState, confidence); } catch (e) { report(e); } });
        }
      }
      if (state === 'groove' && F.eAvg >= T.grooveMin) hadGroove = true;
    }

    // ================= behaviour tables (5D) =================
    function tableFor(s) { if (!behaviorTable) return {}; return behaviorTable[s] || (s === 'idle' ? behaviorTable.idle : null) || behaviorTable.groove || {}; }
    function setBehaviorTarget(instant) {
      const s = cfg.enable5D ? state : (state === 'idle' ? 'idle' : 'groove');
      const tgt = Object.assign({}, tableFor('groove'), tableFor(s));
      behFrom = {}; for (const p in tgt) behFrom[p] = p in beh ? beh[p] : tgt[p];
      behTo = tgt; behT = instant ? 1 : 0; if (instant) Object.assign(beh, tgt);
    }
    function registerBehavior(table) { behaviorTable = table || null; for (const k in beh) delete beh[k]; setBehaviorTarget(true); return api; }

    // ================= elements (4D trails + 6D phase light), pooled =================
    function registerElement(id, o) {
      if (!cap) alloc(cfg.maxElements);
      o = o || {}; const p = o.params || {}; const mode = String(o.mode || 'trail+phase');
      if (ids.has(id)) return ids.get(id);
      if (!free.length) { stats.rejected++; return -1; }
      const i = free.pop(); used[i] = 1; ids.set(id, i); stats.elements++;
      let fl = FLAG_SET; if (/trail|both|all/.test(mode)) fl |= FLAG_TRAIL; if (/phase|both|all/.test(mode)) fl |= FLAG_PHASE;
      if (p.echo || /echo|all/.test(mode)) fl |= FLAG_ECHO; if (p.kick !== false && (fl & FLAG_PHASE)) fl |= FLAG_KICK;
      FL[i] = fl; MODE[i] = p.phase === 'radial' ? 1 : p.phase === 'value' ? 2 : 0;
      const org = p.origin || cfg.center; OX[i] = org[0]; OY[i] = org[1];
      SREF[i] = p.speedRef || cfg.phaseSpeedRef; HW[i] = p.warmHue !== undefined ? p.warmHue : cfg.phaseWarmHue; HC[i] = p.coolHue !== undefined ? p.coolHue : cfg.phaseCoolHue; GAIN[i] = p.gain !== undefined ? p.gain : cfg.phaseGain;
      const x = p.x || 0, y = p.y || 0, v = p.v || 0; X[i] = PX[i] = EX[i] = x; Y[i] = PY[i] = EY[i] = y; V[i] = PV[i] = EV[i] = v;
      VX[i] = VY[i] = VV[i] = IX[i] = IY[i] = IV[i] = 0; REG[i] = now;
      for (let s = 0; s < H; s++) { HX[i * H + s] = x; HY[i * H + s] = y; HV[i * H + s] = v; }
      PH[i * 4] = PH[i * 4 + 1] = PH[i * 4 + 2] = PH[i * 4 + 3] = 0;
      return i;
    }
    function unregisterElement(id) { const i = typeof id === 'number' ? id : ids.get(id); if (i === undefined || i < 0 || !used[i]) return false; used[i] = 0; FL[i] = 0; for (const [k, v] of ids) if (v === i) { ids.delete(k); break; } free.push(i); stats.elements--; return true; }
    const slot = (h) => (typeof h === 'number' ? h : ids.has(h) ? ids.get(h) : -1);
    function set(h, x, y, v) { const i = slot(h); if (i < 0 || !used[i]) return; X[i] = x; Y[i] = y; if (v !== undefined) V[i] = v; }

    /* THE shared pass: velocities, 4D history writes, kick impulse decay and 6D colour — one loop. */
    function commit() {
      const t0 = perfNow();
      const dt = Math.max(1, now - lastCommit || 16.7); lastCommit = now; commitDt = dt; const dts = dt / 1000;
      const histEvery = quality === 0 ? 2 : 1;
      const write4D = cfg.enable4D && now - hLastWrite >= (1000 / cfg.historyHz) * histEvery - 0.5;
      if (write4D) { hLastWrite = now; hHead = (hHead + 1) % H; HT[hHead] = now; hCount = Math.min(H, hCount + 1); }
      const do6D = cfg.enable6D; const budget = quality === 2 ? cap : quality === 1 ? cap >> 1 : cap >> 2; let lit = 0;
      const decay = Math.exp(-dt / cfg.kickDecayMs), vs = 1 - Math.exp(-dts / 0.05), mo = motion;
      for (let i = 0; i < cap; i++) {
        if (!used[i]) continue;
        const x = X[i], y = Y[i], v = V[i];
        VX[i] += ((x - PX[i]) / dts - VX[i]) * vs; VY[i] += ((y - PY[i]) / dts - VY[i]) * vs; VV[i] += ((v - PV[i]) / dts - VV[i]) * vs;
        PX[i] = x; PY[i] = y; PV[i] = v;
        IX[i] *= decay; IY[i] *= decay; IV[i] *= decay;
        if (write4D && (FL[i] & FLAG_TRAIL)) { const o = i * H + hHead; HX[o] = x; HY[o] = y; HV[o] = v; }
        const q = i * 4;
        if (do6D && (FL[i] & FLAG_PHASE) && lit < budget) {
          lit++;
          let hue, speed;
          if (MODE[i] === 2) { const sv = VV[i] + IV[i]; speed = Math.abs(sv); hue = sv >= 0 ? HW[i] : HC[i]; }
          else {
            const tx = VX[i] + IX[i], ty = VY[i] + IY[i]; speed = Math.hypot(tx, ty);
            if (MODE[i] === 1) { const rx = x - OX[i], ry = y - OY[i], rl = Math.hypot(rx, ry) || 1; const cos = speed > 1e-6 ? (tx * rx + ty * ry) / (speed * rl) : 0; hue = lerpHue(HC[i], HW[i], (cos + 1) / 2); }
            else hue = (Math.atan2(ty, tx) * 180) / Math.PI;
          }
          const b = Math.pow(clamp(speed / SREF[i], 0, 1), 0.8) * GAIN[i] * mo;
          if (b > 0.003) { const c = hsl2rgb(hue, 1, 0.5 + 0.18 * b); PH[q] = c[0]; PH[q + 1] = c[1]; PH[q + 2] = c[2]; PH[q + 3] = b; } else PH[q + 3] = 0;
        } else PH[q + 3] = 0;
      }
      // optional spectrogram history strip (4D)
      if (cfg.enable4D && cfg.spectrogram && quality > 0) { sgAcc += dt; if (sgAcc >= 1000 / cfg.spectrogramHz) { sgAcc = 0; sgHead = (sgHead + 1) % sgCols; const o = sgHead * B; for (let k = 0; k < B; k++) specgram[o + k] = Math.round(spec[k] * mo * 255); } }
      stats.commitMs = perfNow() - t0; stats.lit = lit;
      return api;
    }
    function step(dtMs, writer) { update(dtMs); if (writer) writer(api); return commit(); }

    // ================= readers =================
    function ghostCount() { return !cfg.enable4D ? 0 : quality === 2 ? cfg.ghostCount : quality === 1 ? Math.min(3, cfg.ghostCount) : Math.min(2, cfg.ghostCount); }
    function slotAgo(ms) { // newest history slot at least `ms` old, or -1
      const target = now - ms; for (let k = 0; k < hCount; k++) { const s = (hHead - k + H) % H; if (HT[s] <= target + 0.5) return s; } return -1;
    }
    /** ghosts(h, spacingMs?) -> Float32Array [x, y, v, alpha] x n (n = active ghost count; alpha 0.4 -> 0.05, x motion) */
    function ghosts(h, spacingMs) {
      const n = ghostCount(), out = ghostBuf; out.fill(0); const i = slot(h);
      if (!n || i < 0 || !used[i] || !(FL[i] & FLAG_TRAIL)) return out.subarray(0, 0);
      const sp = spacingMs || cfg.ghostSpacingMs, total = cfg.ghostCount;
      for (let k = 0; k < n; k++) {
        const kk = n === total ? k : Math.round((k * (total - 1)) / Math.max(1, n - 1));
        const s = slotAgo(sp * (kk + 1)); const o = k * 4;
        if (s < 0 || HT[s] < REG[i]) { out[o + 3] = 0; continue; }
        const a = cfg.ghostAlphaStart + (cfg.ghostAlphaEnd - cfg.ghostAlphaStart) * (total > 1 ? kk / (total - 1) : 0);
        out[o] = HX[i * H + s]; out[o + 1] = HY[i * H + s]; out[o + 2] = HV[i * H + s]; out[o + 3] = a * motion;
      }
      return out.subarray(0, n * 4);
    }
    /** history(h, msAgo) -> {x,y,v} sample from the rolling ~2 s buffer, or null */
    function history(h, msAgo) { const i = slot(h); if (!cfg.enable4D || i < 0 || !used[i]) return null; const s = slotAgo(msAgo); if (s < 0) return null; return { x: HX[i * H + s], y: HY[i * H + s], v: HV[i * H + s], t: HT[s] }; }
    /** echo(h) -> Float32Array [x, y, v, alpha]: the element as it was on the previous kick, fading */
    function echo(h) {
      const i = slot(h); echoBuf.fill(0);
      if (!cfg.enable4D || i < 0 || !used[i] || !(FL[i] & FLAG_ECHO)) return echoBuf;
      const age = (now - echoAt) / cfg.echoMs; if (age >= 1 || age < 0) return echoBuf;
      echoBuf[0] = EX[i]; echoBuf[1] = EY[i]; echoBuf[2] = EV[i]; echoBuf[3] = 0.55 * Math.pow(1 - age, 1.5) * motion; return echoBuf;
    }
    /** phase(h) -> {r,g,b,a} 0..1 additive colour for this element (a = 0 when 6D is off) */
    function phase(h) { const i = slot(h), q = i * 4; if (i < 0 || !used[i] || !cfg.enable6D) { phaseObj.r = phaseObj.g = phaseObj.b = phaseObj.a = 0; return phaseObj; } phaseObj.r = PH[q]; phaseObj.g = PH[q + 1]; phaseObj.b = PH[q + 2]; phaseObj.a = PH[q + 3]; return phaseObj; }
    function phaseCss(h, alphaScale) { const p = phase(h); return `rgba(${(p.r * 255) | 0},${(p.g * 255) | 0},${(p.b * 255) | 0},${(p.a * (alphaScale === undefined ? 1 : alphaScale)).toFixed(3)})`; }
    function phaseBuffer() { return cfg.enable6D ? PH : null; }
    function velocity(h) { const i = slot(h); if (i < 0 || !used[i]) return null; return { x: VX[i], y: VY[i], v: VV[i] }; }
    function impulse(h) { const i = slot(h); impBuf[0] = impBuf[1] = 0; if (i < 0 || !used[i] || !cfg.enable6D) return impBuf; impBuf[0] = IX[i] * motion; impBuf[1] = IY[i] * motion; return impBuf; }

    // ================= artwork accent tint (5D, once per track, <= 20 %) =================
    function setArtwork(img, key) {
      if (!cfg.enable5D || !img) { if (!cfg.enable5D) tint.amount = 0; return tint; }
      if (key !== undefined && key === tint.key) return tint; // once per track
      let d = null, n = 0;
      try {
        if (img.data && img.width) { d = img.data; n = img.width * img.height; }
        else {
          const S = 24; let cv;
          if (typeof OffscreenCanvas !== 'undefined') cv = new OffscreenCanvas(S, S); else if (typeof document !== 'undefined') { cv = document.createElement('canvas'); cv.width = cv.height = S; }
          if (!cv) return tint; const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0, S, S); d = cx.getImageData(0, 0, S, S).data; n = S * S;
        }
      } catch (e) { return tint; } // cross-origin / decode problem: keep the house palette
      tint.key = key; tint.samples++;
      const bins = new Float64Array(24 * 4); let wSum = 0;
      for (let p = 0; p < n; p++) { const r = d[p * 4], g = d[p * 4 + 1], b = d[p * 4 + 2]; const [h, s, l] = rgb2hsl(r, g, b); if (s < 0.25 || l < 0.12 || l > 0.9) continue; const w = s * (1 - Math.abs(l - 0.5)); const o = (Math.floor(h / 15) % 24) * 4; bins[o] += w; bins[o + 1] += r * w; bins[o + 2] += g * w; bins[o + 3] += b * w; wSum += w; }
      let best = -1, bw = 0; for (let k = 0; k < 24; k++) if (bins[k * 4] > bw) { bw = bins[k * 4]; best = k; }
      if (best < 0 || bw < n * 0.02) { tint.amount = 0; return tint; }
      const o = best * 4; const [h, s] = rgb2hsl(bins[o + 1] / bw, bins[o + 2] / bw, bins[o + 3] / bw);
      const c = hsl2rgb(h, Math.max(0.7, s), 0.56); tint.rgb = c.map((v) => Math.round(v * 255)); tint.hex = '#' + tint.rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
      tint.amount = Math.min(cfg.accentMax, 0.2) * clamp(bw / (n * 0.25), 0.25, 1); // hard cap 20 %
      return tint;
    }
    function getAccentTint() { return { rgb: tint.rgb.slice(), hex: tint.hex, amount: cfg.enable5D ? Math.min(0.2, tint.amount) : 0 }; }
    /** mixAccent([r,g,b] 0..255) -> base colour pulled toward the art tint by at most 20 % */
    function mixAccent(rgb) { const a = cfg.enable5D ? Math.min(0.2, tint.amount) : 0; return rgb.map((v, k) => Math.round(v + (tint.rgb[k] - v) * a)); }

    // ================= getters / events =================
    function getState() { return { state, confidence: +confidence.toFixed(3), previous: prevState, since: stateSince }; }
    function onStateChange(cb) { listeners.state.push(cb); return () => { const k = listeners.state.indexOf(cb); if (k >= 0) listeners.state.splice(k, 1); }; }
    function onKick(cb) { listeners.kick.push(cb); return () => { const k = listeners.kick.indexOf(cb); if (k >= 0) listeners.kick.splice(k, 1); }; }
    function getSpectrogram() { return cfg.enable4D && cfg.spectrogram ? { data: specgram, cols: sgCols, bins: B, head: sgHead } : null; }
    function debugText() {
      const s = state.toUpperCase();
      return `5D ${cfg.enable5D ? s : 'OFF (' + s + ')'} ${Math.round(confidence * 100)}%  ·  E ${F.eAvg.toFixed(2)}  slope ${F.slope3 >= 0 ? '+' : ''}${F.slope3.toFixed(3)}  C ${F.centroid.toFixed(2)}  bass ${F.bassShare.toFixed(2)}  kicks ${F.kickRate.toFixed(1)}/s  ·  4D ${cfg.enable4D ? 'on' : 'off'} ant ${antic.toFixed(2)}  6D ${cfg.enable6D ? 'on' : 'off'}  ·  src ${sourceTag}  q${quality}`;
    }
    function report(e) { if (typeof console !== 'undefined') console.error(e); }
    function perfNow() { return typeof performance !== 'undefined' ? performance.now() : Date.now(); }

    const api = {
      STATES, init, setFlags, getFlags, setThresholds, getThresholds: () => Object.assign({}, T), feed, update, commit, step,
      registerBehavior, getBehavior: () => beh, registerElement, unregisterElement, set,
      ghosts, history, echo, phase, phaseCss, phaseBuffer, velocity, impulse,
      getState, onStateChange, onKick, getAccentTint, mixAccent, setArtwork,
      getSpectrum: () => spec, getFeatures: () => Object.assign({}, F), getAnticipation: () => (cfg.enable4D ? antic : 0),
      getMotion: () => motion, getPulse: () => kickEnv * motion, getSpectrogram, getQuality: () => quality, setQuality: (q) => { quality = clamp(q | 0, 0, 2); cfg.autoDegrade = false; },
      getStats: () => Object.assign({}, stats), getSource: () => sourceTag, isPlaying: () => playing, isDebug: () => !!cfg.debug, debugText, now: () => now,
      startWebAudio: (c) => { cfg.source = 'webaudio'; return startWebAudio(c || {}); }
    };
    if (initial) init(initial);
    return api;
  }

  return { createEngine, STATES, DEFAULT_THRESHOLDS, DEFAULTS, HARD_CAP, version: '1.0.0' };
});
