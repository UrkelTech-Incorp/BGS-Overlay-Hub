/* BGS "Time Echo" pack (overlays 29-32) — shared helpers on top of hub.js + bgs-dimension-engine.js.
   TimeEcho.setup({land:[w,h], port:[w,h], canvases:[ids], engine:cfg|fn(W,H,portrait), behavior, onLayout})
     - responsive 16:9 / 9:16: ?layout=auto (default: portrait when the source is taller than wide) | landscape | portrait
     - canvases follow the source size: crisp at 1080p and 4K (?dpr=1..4 to pin, default auto, capped at 2)
     - engine: BGSDimension with DIM_FLAGS + ?d4=0 ?d5=0 ?d6=0, ?debug state label, ?quality=full, ?perf frame times
   TimeEcho.frame(fn) runs fn(dt, now) every animation frame and records its cost in window.__dimPerf. */
(function () {
  'use strict';
  const BGS = window.BGS, qs = new URLSearchParams(location.search);
  const TE = (window.TimeEcho = {});
  TE.C = { ink: [16, 25, 35], blue: [8, 127, 203], cyan: [53, 200, 255], violet: [120, 70, 216], magenta: [180, 62, 173], white: [255, 255, 255], ice: [201, 241, 255] };
  TE.TAU = Math.PI * 2;
  TE.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  TE.rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a <= 0 ? 0 : a >= 1 ? 1 : a.toFixed(3)})`;
  TE.mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const off = (v) => /^(0|false|off|no)$/i.test(String(v));
  TE.DEBUG = qs.has('debug') && !off(qs.get('debug'));
  TE.PERF = qs.has('perf');
  TE.REDUCED = BGS.p('motion', '') === 'reduced' || !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  TE.speed = Number(BGS.p('speed', 1)) || 1;

  // ---- cached glow sprites (cheap additive glows instead of shadowBlur) ----
  const cache = new Map();
  function sprite(key, c, stops) {
    let g = cache.get(key); if (g) return g;
    g = document.createElement('canvas'); g.width = g.height = 64; const x = g.getContext('2d');
    const r = x.createRadialGradient(32, 32, 0, 32, 32, 32); for (const [o, col, a] of stops) r.addColorStop(o, TE.rgba(col || c, a));
    x.fillStyle = r; x.fillRect(0, 0, 64, 64); if (cache.size > 64) cache.clear(); cache.set(key, g); return g;
  }
  const k3 = (c) => (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0);
  /** hot glow: white core -> colour -> transparent */
  TE.glow = (c) => sprite('g' + k3(c), c, [[0, TE.C.white, 1], [0.16, null, 1], [0.42, null, 0.33], [1, null, 0]]);
  /** soft bokeh / haze: colour only */
  TE.soft = (c) => sprite('s' + k3(c), c, [[0, null, 0.9], [0.5, null, 0.35], [1, null, 0]]);

  /** rounded-rect path */
  TE.rr = (cx, x, y, w, h, r) => { r = Math.min(r, w / 2, h / 2); cx.moveTo(x + r, y); cx.arcTo(x + w, y, x + w, y + h, r); cx.arcTo(x + w, y + h, x, y + h, r); cx.arcTo(x, y + h, x, y, r); cx.arcTo(x, y, x + w, y, r); cx.closePath(); };
  /** spectrum sample at fraction f (0 = bass .. 1 = treble) from the engine's 32 bins, linear interpolation */
  TE.specAt = (spec, f) => { const n = spec.length - 1, p = TE.clamp(f, 0, 1) * n, i = Math.floor(p), t = p - i; return spec[i] + ((spec[Math.min(n, i + 1)] || 0) - spec[i]) * t; };
  /** little deterministic hash noise, 0..1 */
  TE.hash = (i) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

  TE.setup = function (o) {
    const stage = document.getElementById('stage');
    const canvases = (o.canvases || []).map((id) => document.getElementById(id));
    const mode = String(BGS.p('layout', 'auto')).toLowerCase();
    let lastKey = '';
    function orient() {
      const portrait = /^(portrait|vertical|9:16|9x16|p)$/.test(mode) ? true : /^(landscape|horizontal|16:9|16x9|l)$/.test(mode) ? false : innerHeight > innerWidth * 1.15;
      const [W, H] = portrait ? o.port : o.land;
      const user = Number(BGS.p('scale', 1)) || 1;
      const k = (BGS.p('fit', 'contain') === 'none' ? 1 : Math.min(innerWidth / W, innerHeight / H)) * user;
      const want = Number(BGS.p('dpr', 0));
      const dpr = want > 0 ? Math.min(4, want) : Math.max(1, Math.min(2, Math.ceil(k * (window.devicePixelRatio || 1) * 4) / 4));
      TE.W = W; TE.H = H; TE.portrait = portrait; TE.dpr = dpr;
      stage.dataset.w = W; stage.dataset.h = H; stage.style.width = W + 'px'; stage.style.height = H + 'px';
      document.body.classList.toggle('te-portrait', portrait); document.body.classList.toggle('te-landscape', !portrait);
      const key = W + 'x' + H + '@' + dpr;
      if (key !== lastKey) {
        lastKey = key;
        for (const cv of canvases) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
        if (o.onLayout) o.onLayout(W, H, portrait);
      }
      BGS.layout();
    }
    TE.orient = orient; orient(); addEventListener('resize', orient);
    const flags = o.flags || { enable4D: true, enable5D: true, enable6D: true };
    const ecfg = typeof o.engine === 'function' ? o.engine(TE.W, TE.H, TE.portrait) : o.engine || {};
    const D = BGSDimension.init(Object.assign({
      source: 'hub', hub: BGS,
      enable4D: BGS.flag('d4', flags.enable4D), enable5D: BGS.flag('d5', flags.enable5D), enable6D: BGS.flag('d6', flags.enable6D),
      reducedMotion: TE.REDUCED, debug: TE.DEBUG, phaseWarmHue: 303, phaseCoolHue: 196 // 6D warm = #B43EAD, cool = #35C8FF (brand lock)
    }, ecfg));
    if (o.behavior) D.registerBehavior(o.behavior);
    if (qs.get('quality') === 'full') D.setQuality(2); // previews / strong PCs: pin full quality (no auto step-down)
    TE.D = D;
    if (TE.DEBUG) { const d = document.getElementById('dimdbg'); if (d) d.style.display = 'block'; }
    return D;
  };

  const perf = { n: 0, sum: 0, max: 0, samples: [], intervals: [] }; window.__dimPerf = perf;
  let lastRaf = 0, dbgAt = 0;
  TE.frame = function (fn) {
    BGS.onFrame((dt, now) => {
      const t0 = performance.now();
      fn(dt, now);
      const ft = performance.now() - t0; perf.n++; perf.sum += ft; if (ft > perf.max) perf.max = ft;
      if (TE.PERF) { perf.samples.push(ft); if (lastRaf) perf.intervals.push(t0 - lastRaf); lastRaf = t0; if (perf.samples.length > 3000) { perf.samples.shift(); perf.intervals.shift(); } }
      if (TE.DEBUG && TE.D && t0 - dbgAt > 120) {
        dbgAt = t0; const st = TE.D.getState(), d = document.getElementById('dimdbg');
        if (d) d.innerHTML = `<b>${st.state.toUpperCase()}</b>  ${Math.round(st.confidence * 100)}%\n${TE.D.debugText().replace(/  ·  /g, '\n')}\nframe ${perf.n ? (perf.sum / perf.n).toFixed(2) : '–'} ms · ${TE.portrait ? '9:16' : '16:9'} · dpr ${TE.dpr}`;
      }
    });
  };

  /** Two-tone title (first half of the words cyan, second half violet, like the "TIME ECHO" art) in a marquee box. */
  TE.twoTone = function (box, text) {
    BGS.marquee(box, text);
    const inner = box.firstElementChild; const words = String(text).split(/\s+/).filter(Boolean);
    let a, b;
    if (words.length >= 2) { const h = Math.ceil(words.length / 2); a = words.slice(0, h).join(' '); b = ' ' + words.slice(h).join(' '); }
    else { const w = words[0] || ''; const h = Math.ceil(w.length / 2); a = w.slice(0, h); b = w.slice(h); }
    inner.textContent = ''; const s1 = document.createElement('span'); s1.className = 'tt-a'; s1.textContent = a;
    const s2 = document.createElement('span'); s2.className = 'tt-b'; s2.textContent = b; inner.append(s1, s2);
  };

  /** Pool of additive sparks / particles. spawn(x,y,vx,vy,life,size,rgb); step(cx, dt, motion) */
  TE.sparks = function (max) {
    const X = new Float32Array(max), Y = new Float32Array(max), VX = new Float32Array(max), VY = new Float32Array(max), L = new Float32Array(max), LM = new Float32Array(max), S = new Float32Array(max), C = new Array(max), G = new Float32Array(max);
    let head = 0;
    return {
      spawn(x, y, vx, vy, life, size, rgb, grav = 0) { const i = head; head = (head + 1) % max; X[i] = x; Y[i] = y; VX[i] = vx; VY[i] = vy; L[i] = life; LM[i] = life; S[i] = size; C[i] = rgb; G[i] = grav; },
      clear() { L.fill(0); },
      count() { let n = 0; for (let i = 0; i < max; i++) if (L[i] > 0) n++; return n; },
      step(cx, dt, motion, streak) {
        const s = dt / 1000; cx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < max; i++) {
          if (L[i] <= 0) continue; L[i] -= dt * (0.35 + 0.65 * motion); if (L[i] <= 0) continue;
          VY[i] += G[i] * s; X[i] += VX[i] * s * motion; Y[i] += VY[i] * s * motion;
          const k = L[i] / LM[i], sz = S[i] * (0.4 + 0.6 * k);
          cx.globalAlpha = Math.min(1, k * 1.4);
          if (streak) { cx.strokeStyle = TE.rgba(C[i], 1); cx.lineWidth = Math.max(0.8, sz * 0.22); cx.beginPath(); cx.moveTo(X[i], Y[i]); cx.lineTo(X[i] - VX[i] * 0.035, Y[i] - VY[i] * 0.035); cx.stroke(); }
          cx.drawImage(TE.glow(C[i]), X[i] - sz, Y[i] - sz, sz * 2, sz * 2);
        }
        cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over';
      }
    };
  };
})();
