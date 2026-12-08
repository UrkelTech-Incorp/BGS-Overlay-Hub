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

  /* ======================= title fitting (v1.4.1) =======================
     TE.fitTitle(box, text, { twoTone, lines, min, minTrack })
       1. one line at the design size if it fits
       2. else shrink the font (down to min, fraction of the design size) until one line fits
       3. else wrap onto up to `lines` balanced lines, shrinking from the design size down to min
       4. else (genuinely long) a marquee at the minimum size: starts at the BEGINNING of the title,
          holds there MQ_START_MS, glides to the end, holds MQ_END_MS, glides back, ...
     Re-fits on layout changes (16:9 <-> 9:16) and when the fonts finish loading. */
  const MQ_START_MS = 3500, MQ_END_MS = 2000, MQ_SPEED = 55; // px per second
  const fitBoxes = new Map();
  const px = (v) => parseFloat(v) || 0;
  const words = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  /** balanced split of words into k lines (minimises the longest line), returns arrays of words */
  const mctx = document.createElement('canvas').getContext('2d');
  function measurer(box, rec) {
    const cs = getComputedStyle(box); mctx.font = `${cs.fontStyle} ${cs.fontWeight} ${rec.base}px ${cs.fontFamily}`;
    try { mctx.letterSpacing = (rec.track * rec.base) + 'px'; } catch (e) {}
    return (l) => mctx.measureText(l.join(' ')).width;
  }
  function allSplits(ws, k) {
    const out = [];
    const rec = (start, left, acc) => { if (left === 1) { out.push(acc.concat([ws.slice(start)])); return; } for (let i = start + 1; i <= ws.length - left + 1; i++) rec(i, left - 1, acc.concat([ws.slice(start, i)])); };
    if (k <= 1 || ws.length <= 1) return [[ws]];
    rec(0, k, []); return out;
  }
  const badBreaks = (lines) => { let n = 0; for (let i = 1; i < lines.length; i++) { const first = lines[i][0] || '', prev = lines[i - 1][lines[i - 1].length - 1] || ''; if (/^[\(\[\-–—]/.test(first) || /[,:;]$/.test(prev)) continue; n++; } return n; };
  function splitLines(ws, k, width, keep) {
    // keep(line): a break right before '(' / '[' / '-' or right after ',' is natural; anything else is penalised
    const bad = (lines) => { let n = 0; for (let i = 1; i < lines.length; i++) { const first = lines[i][0] || '', prev = lines[i - 1][lines[i - 1].length - 1] || ''; if (/^[\(\[\-–—]/.test(first) || /[,:;]$/.test(prev)) continue; n++; } return n; };
    if (k <= 1 || ws.length <= 1) return [ws];
    let best = null;
    const rec = (start, left, acc) => {
      if (left === 1) { const ls = acc.concat([ws.slice(start)]); const m = Math.max(...ls.map((l) => width(l))) * (1 + (keep ? 0.06 * bad(ls) : 0)); if (!best || m < best.m - 0.01) best = { m, ls }; return; }
      for (let i = start + 1; i <= ws.length - left + 1; i++) rec(i, left - 1, acc.concat([ws.slice(start, i)]));
    };
    rec(0, k, []); return best.ls;
  }
  TE.fitTitle = function (box, text, o = {}) {
    if (typeof box === 'string') box = document.getElementById(box);
    if (!box) return null;
    let rec = fitBoxes.get(box);
    if (!rec) { const cs = getComputedStyle(box); rec = { base: px(cs.fontSize), track: cs.letterSpacing === 'normal' ? 0 : px(cs.letterSpacing) / px(cs.fontSize), lh: cs.lineHeight }; fitBoxes.set(box, rec);
      // a padding-left equal to the letter-spacing (burst) is the design's centring compensation: keep it in proportion
      const pl = px(cs.paddingLeft); if (rec.track && Math.abs(pl - rec.track * rec.base) < 0.6) rec.padL = pl; }
    rec.text = text; rec.o = o;
    apply(box, rec);
    if (!rec.ro && window.ResizeObserver) { rec.ro = new ResizeObserver(() => { if (rec.w !== box.clientWidth) apply(box, rec); }); rec.ro.observe(box); }
    if (!rec.fonts && document.fonts && document.fonts.ready) { rec.fonts = true; document.fonts.ready.then(() => apply(box, rec)); }
    return rec;
  };
  function readBase(box, rec) { // design size / letter-spacing of the current layout (16:9 and 9:16 can differ)
    const fs = box.style.fontSize, ls = box.style.letterSpacing; box.style.fontSize = ''; box.style.letterSpacing = '';
    const cs = getComputedStyle(box); rec.base = px(cs.fontSize); rec.track = cs.letterSpacing === 'normal' ? 0 : px(cs.letterSpacing) / px(cs.fontSize);
    box.style.fontSize = fs; box.style.letterSpacing = ls;
  }
  function apply(box, rec) {
    readBase(box, rec);
    const o = rec.o || {}, ws = words(rec.text), maxLines = Math.max(1, o.lines || 1), min = o.min || 0.6;
    const minTrack = o.minTrack != null ? o.minTrack : rec.track;
    rec.w = box.clientWidth;
    let inner = box.firstElementChild && box.firstElementChild.classList.contains('ft-in') ? box.firstElementChild : null;
    if (!inner) { inner = document.createElement('span'); inner.className = 'ft-in'; box.textContent = ''; box.appendChild(inner); }
    if (inner._anim) { inner._anim.cancel(); inner._anim = null; }
    inner.style.transform = ''; box.classList.remove('ft-mq');
    box.classList.toggle('ft-tt', !!o.twoTone);
    // two-tone split: by words (first half cyan, rest violet) like the "TIME ECHO" art; a single word splits in half
    const one = ws.length === 1, cut = one ? Math.ceil(ws[0].length / 2) : Math.ceil(ws.length / 2); // two-tone split between words (mid-word only for a one-word title)
    const wStart = []; { let c = 0; for (const w of ws) { wStart.push(c); c += w.length + 1; } }
    const render = (lines, size, track) => {
      box.style.fontSize = size.toFixed(2) + 'px'; box.style.letterSpacing = (track * size).toFixed(3) + 'px';
      // keep the optical centring of spaced caps (the design's padding-left = letter-spacing) proportional when the spacing tightens
      if (rec.padL != null) box.style.paddingLeft = (rec.padL * (rec.track ? track / rec.track : 1)).toFixed(2) + 'px';
      inner.textContent = ''; let gi = 0;
      lines.forEach((lw, li) => {
        const line = document.createElement('span'); line.className = 'ft-line';
        const a = [], b = [];
        for (const w of lw) {
          if (o.twoTone && one) { const st = wStart[gi], en = st + w.length; if (en <= cut) a.push(w); else if (st >= cut) b.push(w); else { a.push(w.slice(0, cut - st)); b.push(w.slice(cut - st)); } }
          else (o.twoTone && gi >= cut ? b : a).push(w);
          gi++;
        }
        const sep = one ? '' : ' ';
        if (a.length) { const s = document.createElement('span'); s.className = o.twoTone ? 'tt-a' : 'ft-t'; s.textContent = a.join(sep); line.appendChild(s); }
        if (b.length && b.join('')) { const s = document.createElement('span'); s.className = 'tt-b'; s.textContent = (a.length ? sep : '') + b.join(sep); line.appendChild(s); }
        inner.appendChild(line);
      });
      // letter-spacing is added after the last glyph too; measure the widest line without it
      let widest = 0; for (const l of inner.children) widest = Math.max(widest, l.scrollWidth);
      return widest;
    };
    const bcs = getComputedStyle(box), avail = box.clientWidth - px(bcs.paddingLeft) - px(bcs.paddingRight) - 2, lhPx = () => { const v = getComputedStyle(box).lineHeight; return v === 'normal' ? rec.base * 1.2 : px(v); };
    rec.mode = 'fit'; rec.lines = 1;
    // 1 + 2: one line (design size, then shrunk down to min)
    {
      const lines = [ws];
      const w = render(lines, rec.base, rec.track);
      if (w <= avail) return done(rec, box, 'one-line', rec.base, 1);
      const sFit = rec.base * Math.max(0.2, (avail / w) * 0.995);
      if (sFit >= rec.base * min) { render(lines, sFit, rec.track); return done(rec, box, 'one-line-shrunk', sFit, 1); }
    }
    // 3: wrap onto 2..maxLines lines, preferring fewer lines and larger type. Every candidate split is
    // rendered and measured in the DOM (so the real font, letter-spacing and glow padding are counted).
    for (let k = 2; k <= Math.min(maxLines, ws.length); k++) {
      let lines = null, bestScore = Infinity;
      for (const cand of allSplits(ws, k)) {
        const w = render(cand, rec.base, rec.track), score = w * (1 + 0.06 * badBreaks(cand));
        if (score < bestScore - 0.01) { bestScore = score; lines = cand; }
      }
      const w = render(lines, rec.base, rec.track);
      if (w <= avail) return done(rec, box, 'wrapped', rec.base, k);
      for (const tr of [rec.track, minTrack]) {
        let size = rec.base, w2 = render(lines, size, tr);
        for (let it = 0; it < 4 && w2 > avail; it++) { size = Math.max(rec.base * min, size * (avail / w2) * 0.995); w2 = render(lines, size, tr); }
        if (w2 <= avail + 0.5) return done(rec, box, tr < rec.track ? 'wrapped-shrunk-tight' : 'wrapped-shrunk', size, k);
      }
    }
    // 4: genuinely long -> marquee (minimum size), up to maxLines lines, starting at the beginning
    const k = Math.min(maxLines, ws.length); let lines = null, bs = Infinity;
    for (const cand of allSplits(ws, k)) { const w = render(cand, rec.base * min, minTrack), score = w * (1 + 0.06 * badBreaks(cand)); if (score < bs - 0.01) { bs = score; lines = cand; } }
    const size = rec.base * min; const w = render(lines, size, minTrack);
    rec.mode = 'marquee'; rec.lines = k; rec.size = size;
    box.classList.add('ft-mq'); box.style.setProperty('--ft-pad', '0px');
    // one-way loop: hold at the beginning -> glide to the end -> short hold -> fade out -> jump back to the
    // beginning while invisible -> fade in -> hold ... so the title is never seen scrolling backwards
    const over = Math.max(0, w - avail) + 10, glide = over / MQ_SPEED * 1000 / TE.speed;
    const S = MQ_START_MS / TE.speed, E = MQ_END_MS / TE.speed, F = 300, total = S + glide + E + 2 * F;
    const at = (ms) => +(ms / TE.speed / total).toFixed(4);
    inner._anim = inner.animate([
      { transform: 'translateX(0)', opacity: 1, offset: 0 }, { transform: 'translateX(0)', opacity: 1, offset: at(S) },
      { transform: `translateX(${-over}px)`, opacity: 1, offset: at(S + glide) }, { transform: `translateX(${-over}px)`, opacity: 1, offset: at(S + glide + E) },
      { transform: `translateX(${-over}px)`, opacity: 0, offset: at(S + glide + E + F) }, { transform: 'translateX(0)', opacity: 0, offset: at(S + glide + E + F + 1) },
      { transform: 'translateX(0)', opacity: 1, offset: 1 },
    ], { duration: total, iterations: Infinity, easing: 'ease-in-out' });
    rec.mq = { over, startHoldMs: MQ_START_MS, glideMs: glide };
  }
  function done(rec, box, mode, size, lines) { rec.mode = mode; rec.size = size; rec.lines = lines; rec.mq = null; box.classList.remove('ft-mq'); box.style.setProperty('--ft-pad', '0px'); }
  /** For tests / previews: how each fitted box ended up. */
  TE.fitInfo = () => [...fitBoxes].map(([box, r]) => ({ id: box.id, text: r.text, mode: r.mode, lines: r.lines, size: +(r.size || 0).toFixed(1), base: r.base, mq: r.mq || null }));
  TE.refitAll = () => fitBoxes.forEach((r, box) => apply(box, r));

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
