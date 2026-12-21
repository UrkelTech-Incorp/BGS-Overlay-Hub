/* BGS Dimension Selector runtime — BGS Overlay Hub (all 16 tiers 2D..16D supported).
   Loaded by the hub right before every other overlay script, together with window.BGS_DIMENSIONS
   (this visualizer's saved dimension stack, injected by src/hub.js).

   Rules (keeps every existing overlay looking exactly as before unless a stack was saved for it):
   - Stack never customised (updatedAt null, e.g. the factory ["2D"]) -> nothing changes.
   - Stack customised, or previewed with ?dims= / ?dimensions= / ?dim= 2D,3D,... (Dimension Selector live preview):
       * <html> gets data-bgs-dimensions="2D 3D ..." and classes bgs-dim-on-2d ... bgs-dim-on-16d /
         bgs-dim-off-2d ... for CSS.
       * 4D / 5D / 6D: on the dimension-engine overlays, a layer missing from the stack acts like
         ?d4=0 / ?d5=0 / ?d6=0. An explicit ?d4=/?d5=/?d6= in the URL always wins.
       * 3D missing on a three.js depth overlay: the WebGL stage is hidden (flat 2D composition).
       * Every enabled tier draws its own visual layer on ONE shared overlay canvas
         (#bgs-dimensions-fx-canvas, pointer-events:none) driven by ONE requestAnimationFrame loop.
   - ?dims=legacy ignores the saved stack.  ?diminfo=1 shows a small stack label (off by default, never in OBS).
   - Live updates: listens on the hub WebSocket for {type:'dimensions'} and polls its own stack every 3 s;
     reloads when it changes, so saving in the selector updates OBS sources.
   Exposes window.BGSDimensions and window.__bgsDimensions (debug/state getter):
     { visualizer, active, enabled, rendered, effects, frames, loops, canvas, reducedMotion, fps, nonBlankPixels() } */
(function () {
  'use strict';
  if (window.__bgsDimensionsLoaded) return;
  window.__bgsDimensionsLoaded = true;
  var ALL = ['2D', '2.5D', '3D', '4D', '5D', '6D', '7D', '8D', '9D', '10D', '11D', '12D', '13D', '14D', '15D', '16D'];
  var DEPTH_3D = ['fiber', 'ember', 'cube', 'cloud', 'hologram', 'shadow', 'city', 'orbit', 'led', 'metal', 'aurora', 'shards', 'flow'];
  var cfg = window.BGS_DIMENSIONS || null;
  var P = new URLSearchParams(location.search);
  var m = location.pathname.match(/\/overlay\/([a-z0-9-]+)/);
  var id = (cfg && cfg.visualizer) || (m && m[1]) || '';
  var root = document.documentElement;
  var cls = function (d) { return d.toLowerCase().replace('.', '-'); };
  var norm = function (s) { return String(s).trim().toUpperCase(); };

  var previewRaw = null, legacy = false;
  ['dims', 'dimensions', 'dim'].some(function (k) { if (P.has(k)) { previewRaw = P.get(k); return true; } return false; });
  if (previewRaw !== null && norm(previewRaw) === 'LEGACY') { legacy = true; previewRaw = null; }
  var preview = previewRaw !== null ? previewRaw.split(',').map(norm).filter(function (d) { return ALL.indexOf(d) >= 0; }) : null;
  var enabled = preview || (cfg && Array.isArray(cfg.enabledDimensions) ? cfg.enabledDimensions.slice() : ALL.slice());
  var active = !!preview || !!(cfg && cfg.customized);
  var has = function (d) { return !active || enabled.indexOf(d) >= 0; };
  var reduced = false;
  try { reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || P.get('motion') === 'reduced'; } catch (e) {}

  window.BGSDimensions = { visualizer: id, enabled: enabled, customized: !!(cfg && cfg.customized), preview: !!preview, active: active, has: has, reducedMotion: reduced, all: ALL };

  // 4D/5D/6D -> dimension engine flags (?d4=0 etc.). Only fill flags the URL does not set itself.
  if (active) {
    var origHas = URLSearchParams.prototype.has, origGet = URLSearchParams.prototype.get;
    var flagFor = { d4: '4D', d5: '5D', d6: '6D' };
    var isEngineFlag = function (sp, k) { return flagFor[k] && !origHas.call(P, k) && !origHas.call(sp, k) && enabled.indexOf(flagFor[k]) < 0; };
    URLSearchParams.prototype.has = function (k) { return isEngineFlag(this, k) ? true : origHas.call(this, k); };
    URLSearchParams.prototype.get = function (k) { return isEngineFlag(this, k) ? '0' : origGet.call(this, k); };
  }

  function mark() {
    if (!active) { root.setAttribute('data-bgs-dimensions', 'legacy'); return; }
    root.setAttribute('data-bgs-dimensions', enabled.join(' '));
    ALL.forEach(function (d) { root.classList.toggle('bgs-dim-on-' + cls(d), enabled.indexOf(d) >= 0); root.classList.toggle('bgs-dim-off-' + cls(d), enabled.indexOf(d) < 0); });
    if (reduced) root.classList.add('bgs-dim-reduced');
  }
  function css() {
    if (!active || document.getElementById('bgs-dimension-style')) return;
    var s = document.createElement('style'); s.id = 'bgs-dimension-style';
    var depth = DEPTH_3D.indexOf(id) >= 0;
    s.textContent =
      (depth ? 'html.bgs-dim-off-3d canvas.fx{visibility:hidden!important}' +
               'html.bgs-dim-off-3d .scene,html.bgs-dim-off-3d .cf{perspective:none!important}' : '') +
      '#bgs-dimensions-fx-canvas{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;pointer-events:none!important;z-index:2147483000!important;background:transparent!important;margin:0!important;border:0!important;transform:none!important;filter:none!important;opacity:1!important;visibility:visible!important;display:block!important;mix-blend-mode:normal!important}' +
      '#bgs-dim-info{position:fixed;left:6px;top:6px;z-index:2147483001;font:600 11px/1.3 Inter,sans-serif;color:#bffaff;background:rgba(0,10,20,.7);border:1px solid rgba(0,229,255,.5);border-radius:6px;padding:4px 7px;pointer-events:none}';
    (document.head || root).appendChild(s);
  }
  function info() {
    if (P.get('diminfo') !== '1' || !document.body) return;
    var el = document.getElementById('bgs-dim-info') || document.createElement('div'); el.id = 'bgs-dim-info';
    el.textContent = id + ': ' + (active ? enabled.join(' · ') : 'legacy (not customised)');
    document.body.appendChild(el);
  }
  mark(); css();

  /* ======================= Dimension FX engine ======================= */
  var TAU = Math.PI * 2;
  var CY = '0,229,255', MG = '223,0,255', BL = '0,127,255', GD = '255,200,90', PK = '255,75,199', WH = '235,250,255';
  var rgba = function (c, a) { return 'rgba(' + c + ',' + (a < 0 ? 0 : a > 1 ? 1 : a).toFixed(3) + ')'; };
  // deterministic pseudo random (stable particle layouts)
  function rnd(i) { var x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  // Audio reactivity: read the hub's shared audio state when the overlay has it (never opens its own socket for audio).
  var audio = { level: 0.25, bass: 0.25, beat: 0 };
  function readAudio(dt) {
    var a = window.BGS && window.BGS.audio;
    if (a && (a.live || a.level > 0)) {
      audio.level += ((+a.level || 0) - audio.level) * Math.min(1, dt * 8);
      audio.bass += ((+a.bass || 0) - audio.bass) * Math.min(1, dt * 8);
      if (a.beat) audio.beat = 1;
    } else { // gentle simulated groove so music-aware layers still breathe without a feed
      audio.level = 0.3 + 0.15 * Math.sin(performance.now() / 700);
      audio.bass = 0.3 + 0.2 * Math.sin(performance.now() / 450);
    }
    audio.beat *= Math.pow(0.05, dt);
  }

  var FX = {};   // tier -> { key, draw(ctx, S) }
  var EFFECT_KEYS = {};

  // 2D — Visual Foundation: clean corner brackets + thin frame ticks.
  EFFECT_KEYS['2D'] = 'foundation-frame';
  FX['2D'] = function (g, S) {
    var p = Math.min(S.w, S.h) * 0.035, L = Math.min(S.w, S.h) * 0.09;
    g.lineWidth = Math.max(1.5, S.u * 2.2); g.strokeStyle = rgba(CY, 0.75); g.lineCap = 'round';
    [[p, p, 1, 1], [S.w - p, p, -1, 1], [p, S.h - p, 1, -1], [S.w - p, S.h - p, -1, -1]].forEach(function (c) {
      g.beginPath(); g.moveTo(c[0] + c[2] * L, c[1]); g.lineTo(c[0], c[1]); g.lineTo(c[0], c[1] + c[3] * L); g.stroke();
    });
    g.lineWidth = 1; g.strokeStyle = rgba(WH, 0.28);
    for (var i = 1; i < 8; i++) { var x = S.w * i / 8; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S.h * 0.012); g.moveTo(x, S.h); g.lineTo(x, S.h * 0.988); g.stroke(); }
  };

  // 2.5D — Spatial Depth: layered isometric parallax planes + offset drop-depth shadows.
  EFFECT_KEYS['2.5D'] = 'parallax-depth';
  FX['2.5D'] = function (g, S) {
    var t = S.t;
    for (var l = 0; l < 3; l++) {
      var ox = Math.sin(t * 0.35 + l * 1.3) * S.w * 0.02 * (l + 1) * (reduced ? 0 : 1);
      var oy = Math.cos(t * 0.27 + l) * S.h * 0.012 * (l + 1) * (reduced ? 0 : 1);
      var cx = S.w * (0.5 + (l - 1) * 0.28) + ox, cy = S.h * (0.78 - l * 0.03) + oy;
      var rw = S.w * (0.2 - l * 0.03), rh = rw * 0.5;
      // drop-depth shadow (further layers cast softer, further offset shadows)
      g.fillStyle = rgba('0,0,10', 0.28 - l * 0.05);
      g.beginPath(); g.ellipse(cx + (l + 1) * S.u * 10, cy + (l + 1) * S.u * 14, rw, rh, 0, 0, TAU); g.fill();
      // isometric diamond plane
      g.beginPath(); g.moveTo(cx, cy - rh); g.lineTo(cx + rw, cy); g.lineTo(cx, cy + rh); g.lineTo(cx - rw, cy); g.closePath();
      g.fillStyle = rgba(l === 1 ? MG : BL, 0.07); g.fill();
      g.lineWidth = Math.max(1, S.u * 1.4); g.strokeStyle = rgba(l === 1 ? MG : CY, 0.55 - l * 0.1); g.stroke();
      // extruded side edges = isometric depth cue
      var d = (l + 1) * S.u * 9;
      g.beginPath(); g.moveTo(cx - rw, cy); g.lineTo(cx - rw, cy + d); g.lineTo(cx, cy + rh + d); g.lineTo(cx + rw, cy + d); g.lineTo(cx + rw, cy); g.stroke();
    }
  };

  // 3D — Volumetric Space: perspective floor/ceiling grid with depth fog.
  EFFECT_KEYS['3D'] = 'volumetric-perspective-grid';
  FX['3D'] = function (g, S) {
    var hz = S.h * 0.62, vx = S.w * 0.5, scroll = reduced ? 0 : (S.t * 0.25) % 1;
    g.lineWidth = Math.max(1, S.u);
    for (var i = -10; i <= 10; i++) {
      g.strokeStyle = rgba(CY, 0.32); g.beginPath(); g.moveTo(vx + i * S.w * 0.02, hz); g.lineTo(vx + i * S.w * 0.16, S.h); g.stroke();
    }
    for (var k = 0; k < 12; k++) {
      var z = (k + scroll) / 12, y = hz + (S.h - hz) * z * z;
      g.strokeStyle = rgba(CY, 0.08 + 0.3 * z); g.beginPath(); g.moveTo(0, y); g.lineTo(S.w, y); g.stroke();
    }
    var grd = g.createLinearGradient(0, hz - S.h * 0.08, 0, hz + S.h * 0.02);
    grd.addColorStop(0, rgba(BL, 0)); grd.addColorStop(1, rgba(BL, 0.16));
    g.fillStyle = grd; g.fillRect(0, hz - S.h * 0.08, S.w, S.h * 0.1);
  };

  // 4D — Time Echo: temporal trails = fading ghost rings expanding from past beats.
  EFFECT_KEYS['4D'] = 'time-echo-trails';
  FX['4D'] = function (g, S) {
    var cx = S.w * 0.5, cy = S.h * 0.5, R = Math.min(S.w, S.h) * 0.46;
    for (var i = 0; i < 6; i++) {
      var ph = reduced ? i / 6 : ((S.t * 0.45) + i / 6) % 1;
      g.lineWidth = Math.max(1, S.u * (3 - 2.4 * ph));
      g.strokeStyle = rgba(i % 2 ? MG : CY, 0.5 * (1 - ph));
      g.beginPath(); g.ellipse(cx, cy, R * (0.25 + 0.75 * ph), R * (0.25 + 0.75 * ph) * 0.92, 0, 0, TAU); g.stroke();
    }
  };

  // 5D — Music Awareness: audio-reactive spectrum bars along the bottom edge.
  EFFECT_KEYS['5D'] = 'music-awareness-spectrum';
  FX['5D'] = function (g, S) {
    var n = 32, bw = S.w / n, fft = window.BGS && window.BGS.audio && window.BGS.audio.fft;
    for (var i = 0; i < n; i++) {
      var v = fft && fft.length ? Math.min(1, (+fft[Math.floor(i * fft.length / n)] || 0) / (fft[0] > 1 ? 255 : 1)) : 0;
      if (!v) v = (0.25 + 0.35 * Math.abs(Math.sin(i * 0.7 + (reduced ? 0 : S.t * 3)))) * (0.5 + audio.level);
      var h = S.h * 0.11 * v + S.h * 0.006;
      g.fillStyle = rgba(i % 3 === 0 ? MG : CY, 0.55);
      g.fillRect(i * bw + bw * 0.2, S.h - h, bw * 0.6, h);
    }
  };

  // 6D — Phase Light: velocity-derived hue sweep travelling around the frame.
  EFFECT_KEYS['6D'] = 'phase-light-sweep';
  FX['6D'] = function (g, S) {
    var pos = reduced ? 0.3 : (S.t * 0.18) % 1, hue = (reduced ? 180 : S.t * 40) % 360;
    var per = 2 * (S.w + S.h), d = pos * per, x, y;
    if (d < S.w) { x = d; y = 0; } else if (d < S.w + S.h) { x = S.w; y = d - S.w; } else if (d < 2 * S.w + S.h) { x = S.w - (d - S.w - S.h); y = S.h; } else { x = 0; y = S.h - (d - 2 * S.w - S.h); }
    var r = Math.min(S.w, S.h) * 0.28, rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, 'hsla(' + hue.toFixed(0) + ',100%,65%,0.42)'); rg.addColorStop(1, 'hsla(' + ((hue + 80) % 360).toFixed(0) + ',100%,60%,0)');
    g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
    g.lineWidth = Math.max(2, S.u * 3); g.strokeStyle = 'hsla(' + hue.toFixed(0) + ',100%,65%,0.45)';
    g.strokeRect(S.u * 2, S.u * 2, S.w - S.u * 4, S.h - S.u * 4);
  };

  // 7D — Spatial lattice: slowly rotating geometric wireframe lattice.
  EFFECT_KEYS['7D'] = 'wireframe-lattice';
  FX['7D'] = function (g, S) {
    var cols = 9, rows = 6, pts = [], a = reduced ? 0.4 : S.t * 0.25;
    for (var r = 0; r <= rows; r++) for (var c = 0; c <= cols; c++) {
      var x = (c / cols - 0.5) * 2, y = (r / rows - 0.5) * 2;
      var z = Math.sin(x * 2.2 + a) * Math.cos(y * 2.0 - a * 0.7);
      var px = S.w * 0.5 + (x * Math.cos(a * 0.3) - z * 0.12) * S.w * 0.48;
      var py = S.h * 0.5 + y * S.h * 0.48 + z * S.h * 0.05;
      pts.push([px, py, z]);
    }
    g.lineWidth = Math.max(0.8, S.u * 0.9);
    var idx = function (r, c) { return r * (cols + 1) + c; };
    for (var rr = 0; rr <= rows; rr++) for (var cc = 0; cc <= cols; cc++) {
      var p = pts[idx(rr, cc)];
      g.strokeStyle = rgba(BL, 0.18 + 0.22 * (p[2] + 1) / 2);
      if (cc < cols) { var q = pts[idx(rr, cc + 1)]; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); }
      if (rr < rows) { var s = pts[idx(rr + 1, cc)]; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(s[0], s[1]); g.stroke(); }
      if (cc < cols && rr < rows && (rr + cc) % 2 === 0) { var u = pts[idx(rr + 1, cc + 1)]; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(u[0], u[1]); g.stroke(); }
    }
  };

  // 8D — Environment Sync: orbital spatial halo rings with satellites.
  EFFECT_KEYS['8D'] = 'orbital-halo-rings';
  FX['8D'] = function (g, S) {
    var cx = S.w * 0.5, cy = S.h * 0.5, R = Math.min(S.w, S.h);
    for (var i = 0; i < 3; i++) {
      var rx = R * (0.3 + i * 0.09), ry = rx * (0.32 + i * 0.06), rot = (i - 1) * 0.55 + (reduced ? 0 : Math.sin(S.t * 0.2 + i) * 0.08);
      g.save(); g.translate(cx, cy); g.rotate(rot);
      g.lineWidth = Math.max(1, S.u * 1.6); g.strokeStyle = rgba(i === 1 ? GD : CY, 0.5);
      g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.stroke();
      var an = (reduced ? 1 : S.t * (0.6 - i * 0.15)) + i * 2.1;
      var sx = Math.cos(an) * rx, sy = Math.sin(an) * ry;
      g.fillStyle = rgba(WH, 0.9); g.beginPath(); g.arc(sx, sy, S.u * 3.2, 0, TAU); g.fill();
      g.fillStyle = rgba(CY, 0.25); g.beginPath(); g.arc(sx, sy, S.u * 8, 0, TAU); g.fill();
      g.restore();
    }
  };

  // 9D — Motion Intelligence: rotating 4D hypercube (tesseract) projection.
  EFFECT_KEYS['9D'] = 'tesseract-projection';
  var TESS = [];
  for (var vi = 0; vi < 16; vi++) TESS.push([vi & 1 ? 1 : -1, vi & 2 ? 1 : -1, vi & 4 ? 1 : -1, vi & 8 ? 1 : -1]);
  FX['9D'] = function (g, S) {
    var a = reduced ? 0.6 : S.t * 0.5, b = reduced ? 0.35 : S.t * 0.31, size = Math.min(S.w, S.h) * 0.16;
    var cx = S.w * 0.82, cy = S.h * 0.24;   // upper-right so it reads on most layouts
    var proj = TESS.map(function (v) {
      var x = v[0], y = v[1], z = v[2], w = v[3], t;
      t = x * Math.cos(a) - w * Math.sin(a); w = x * Math.sin(a) + w * Math.cos(a); x = t;
      t = z * Math.cos(b) - y * Math.sin(b); y = z * Math.sin(b) + y * Math.cos(b); z = t;
      var k4 = 2.2 / (2.2 - w * 0.6), k3 = 3 / (3 - z * k4 * 0.5);
      return [cx + x * k4 * k3 * size, cy + y * k4 * k3 * size, w];
    });
    for (var i = 0; i < 16; i++) for (var bit = 1; bit < 16; bit <<= 1) {
      var j = i ^ bit; if (j < i) continue;
      var inner = (i & 8) && (j & 8);
      g.lineWidth = Math.max(1, S.u * 1.3);
      g.strokeStyle = rgba(inner ? MG : (bit === 8 ? GD : CY), 0.7);
      g.beginPath(); g.moveTo(proj[i][0], proj[i][1]); g.lineTo(proj[j][0], proj[j][1]); g.stroke();
    }
    proj.forEach(function (p) { g.fillStyle = rgba(WH, 0.85); g.beginPath(); g.arc(p[0], p[1], S.u * 2, 0, TAU); g.fill(); });
  };

  // 10D — Reality Fusion: cosmic quantum particle field.
  EFFECT_KEYS['10D'] = 'quantum-particle-field';
  FX['10D'] = function (g, S) {
    var N = 70;
    for (var i = 0; i < N; i++) {
      var sp = 0.02 + rnd(i + 50) * 0.05, tt = reduced ? 0 : S.t;
      var x = ((rnd(i) + tt * sp * 0.3) % 1) * S.w;
      var y = ((rnd(i + 100) - tt * sp * 0.15) % 1 + 1) % 1 * S.h;
      var tw = 0.35 + 0.65 * Math.abs(Math.sin(tt * (0.8 + rnd(i + 7)) + i));
      var r = S.u * (0.8 + rnd(i + 3) * 2.2);
      g.fillStyle = rgba(i % 5 === 0 ? MG : i % 3 === 0 ? BL : WH, 0.55 * tw);
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      if (i % 9 === 0) { g.fillStyle = rgba(CY, 0.12 * tw); g.beginPath(); g.arc(x, y, r * 4, 0, TAU); g.fill(); }
    }
  };

  // 11D — Sensory Fusion: harmonic wave-interference grid.
  EFFECT_KEYS['11D'] = 'harmonic-interference-grid';
  FX['11D'] = function (g, S) {
    var lines = 7, t = reduced ? 0.8 : S.t;
    g.lineWidth = Math.max(1, S.u * 1.1);
    for (var l = 0; l < lines; l++) {
      var base = S.h * (0.12 + 0.76 * l / (lines - 1));
      g.strokeStyle = rgba(l % 2 ? PK : CY, 0.3);
      g.beginPath();
      for (var x = 0; x <= S.w; x += Math.max(4, S.w / 160)) {
        var k = x / S.w;
        var y = base + Math.sin(k * 14 + t * 1.6 + l) * S.h * 0.025 + Math.sin(k * 23 - t * 1.1 + l * 0.6) * S.h * 0.018 * (1 + audio.level);
        if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
  };

  // 12D — Predictive Motion: crystalline prism / kaleidoscope shimmer.
  EFFECT_KEYS['12D'] = 'prism-kaleidoscope';
  FX['12D'] = function (g, S) {
    var cx = S.w * 0.5, cy = S.h * 0.5, seg = 12, R = Math.hypot(S.w, S.h) * 0.5, t = reduced ? 0.5 : S.t;
    g.save(); g.translate(cx, cy); g.rotate(t * 0.08);
    for (var i = 0; i < seg; i++) {
      g.save(); g.rotate(i * TAU / seg); if (i % 2) g.scale(1, -1);
      var hue = (i * 30 + t * 25) % 360;
      g.beginPath(); g.moveTo(R * 0.2, 0); g.lineTo(R * 0.62, -R * 0.05); g.lineTo(R * 0.5, R * 0.12); g.closePath();
      g.fillStyle = 'hsla(' + hue.toFixed(0) + ',100%,65%,' + (0.05 + 0.05 * Math.abs(Math.sin(t + i))).toFixed(3) + ')'; g.fill();
      g.lineWidth = Math.max(0.8, S.u); g.strokeStyle = 'hsla(' + hue.toFixed(0) + ',100%,75%,0.35)'; g.stroke();
      g.beginPath(); g.moveTo(R * 0.7, R * 0.02); g.lineTo(R * 0.9, -R * 0.08); g.lineTo(R * 0.84, R * 0.1); g.closePath();
      g.strokeStyle = 'hsla(' + ((hue + 60) % 360).toFixed(0) + ',100%,75%,0.28)'; g.stroke();
      g.restore();
    }
    g.restore();
  };

  // 13D — Adaptive Intelligence: astral plasma / energy arcs.
  EFFECT_KEYS['13D'] = 'plasma-energy-arcs';
  function arc(g, S, x0, y0, x1, y1, seed, amp) {
    var steps = 18, dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    g.beginPath(); g.moveTo(x0, y0);
    for (var s = 1; s < steps; s++) {
      var f = s / steps, j = (rnd(seed + s * 3.7 + Math.floor(S.t * 14)) - 0.5) * amp * Math.sin(f * Math.PI);
      g.lineTo(x0 + dx * f + nx * j, y0 + dy * f + ny * j);
    }
    g.lineTo(x1, y1); g.stroke();
  }
  FX['13D'] = function (g, S) {
    var t = reduced ? 0 : S.t, amp = Math.min(S.w, S.h) * 0.08;
    g.lineCap = 'round';
    for (var i = 0; i < 4; i++) {
      var y0 = S.h * (0.2 + i * 0.2), x1 = S.w, y1 = S.h * (0.25 + ((i + 1) % 4) * 0.18);
      var flick = 0.45 + 0.4 * Math.abs(Math.sin(t * 5 + i * 1.7));
      g.lineWidth = Math.max(3, S.u * 6); g.strokeStyle = rgba(i % 2 ? MG : CY, 0.12 * flick); arc(g, S, 0, y0, x1, y1, i * 31 + 1, amp);
      g.lineWidth = Math.max(1, S.u * 1.5); g.strokeStyle = rgba(WH, 0.55 * flick); arc(g, S, 0, y0, x1, y1, i * 31 + 1, amp);
    }
  };

  // 14D — Multi-Scene Continuum: gravitational vortex warp ring.
  EFFECT_KEYS['14D'] = 'vortex-warp-ring';
  FX['14D'] = function (g, S) {
    var cx = S.w * 0.5, cy = S.h * 0.5, R = Math.min(S.w, S.h) * 0.5, t = reduced ? 0 : S.t;
    var stacked = S.stack > 3;
    g.lineWidth = Math.max(1, S.u * 1.4);
    for (var arm = 0; arm < 5; arm++) {
      g.strokeStyle = rgba(arm % 2 ? BL : MG, stacked ? 0.3 : 0.38);
      g.beginPath();
      for (var s = 0; s <= 60; s++) {
        var f = s / 60, an = arm * TAU / 5 + f * 5.5 + t * 0.7, r = R * (0.12 + 0.88 * f);
        var x = cx + Math.cos(an) * r * 1.25, y = cy + Math.sin(an) * r * 0.85;
        if (s === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
    g.lineWidth = Math.max(2, S.u * 3); g.strokeStyle = rgba(GD, 0.35);
    g.beginPath(); g.ellipse(cx, cy, R * 1.05, R * 0.72, 0, 0, TAU); g.stroke();
  };

  // 15D — Immersive Presence: chromatic supernova pulse bursts.
  EFFECT_KEYS['15D'] = 'supernova-pulse-bursts';
  FX['15D'] = function (g, S) {
    var cx = S.w * 0.5, cy = S.h * 0.5, R = Math.hypot(S.w, S.h) * 0.5;
    var stacked = S.stack > 3;
    for (var b = 0; b < 2; b++) {
      var ph = reduced ? 0.45 + b * 0.3 : ((S.t * 0.35) + b * 0.5) % 1;
      var rr = R * ph, alpha = (stacked ? 0.45 : 0.6) * (1 - ph) * (0.7 + audio.beat * 0.6);
      for (var c = 0; c < 3; c++) {
        var off = (c - 1) * S.u * 3;
        g.lineWidth = Math.max(1.5, S.u * 3 * (1 - ph) + 0.5);
        g.strokeStyle = rgba(c === 0 ? '255,40,90' : c === 1 ? WH : '40,160,255', alpha);
        g.beginPath(); g.arc(cx + off, cy, Math.max(1, rr + off), 0, TAU); g.stroke();
      }
      var rays = 24;
      g.lineWidth = Math.max(1, S.u * 1.2);
      for (var i = 0; i < rays; i++) {
        var an = i * TAU / rays + b;
        g.strokeStyle = rgba(i % 2 ? GD : PK, alpha * 0.8);
        g.beginPath(); g.moveTo(cx + Math.cos(an) * rr * 0.92, cy + Math.sin(an) * rr * 0.92); g.lineTo(cx + Math.cos(an) * rr * 1.08, cy + Math.sin(an) * rr * 1.08); g.stroke();
      }
    }
  };

  // 16D — Dimension Infinity: omni-dimensional convergence halo / singularity core.
  EFFECT_KEYS['16D'] = 'omni-convergence-singularity';
  FX['16D'] = function (g, S) {
    var cx = S.w * 0.5, cy = S.h * 0.5, R = Math.min(S.w, S.h), t = reduced ? 0 : S.t;
    var stacked = S.stack > 3, k = stacked ? 0.45 : 1;   // stacked: softer halo + translucent core keeps the centre clear
    var core = R * (0.035 + 0.008 * Math.sin(t * 2) + audio.bass * 0.01);
    var halo = g.createRadialGradient(cx, cy, core * 0.5, cx, cy, R * 0.32);
    halo.addColorStop(0, rgba(WH, 0.55 * k)); halo.addColorStop(0.15, rgba(CY, 0.28 * k)); halo.addColorStop(0.5, rgba(MG, 0.12 * k)); halo.addColorStop(1, rgba(MG, 0));
    g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, R * 0.32, 0, TAU); g.fill();
    for (var ring = 0; ring < 4; ring++) {
      g.save(); g.translate(cx, cy); g.rotate(t * (ring % 2 ? -0.4 : 0.3) + ring * 0.7); g.scale(1, 0.35 + ring * 0.18);
      var rr = R * (0.1 + ring * 0.045);
      g.lineWidth = Math.max(1.2, S.u * 2); g.strokeStyle = rgba([CY, MG, GD, WH][ring], 0.6);
      g.beginPath(); g.arc(0, 0, rr, 0, Math.PI * 1.5); g.stroke();
      g.restore();
    }
    // convergence streams pulled into the core
    g.lineWidth = Math.max(0.8, S.u);
    for (var i = 0; i < 16; i++) {
      var an = i * TAU / 16 + t * 0.15, f = reduced ? 0.5 : ((t * 0.4 + i / 16) % 1);
      var r0 = R * (0.55 - 0.45 * f), r1 = r0 + R * 0.06;
      g.strokeStyle = rgba(i % 2 ? CY : MG, 0.45 * Math.sin(f * Math.PI));
      g.beginPath(); g.moveTo(cx + Math.cos(an) * r0, cy + Math.sin(an) * r0 * 0.8); g.lineTo(cx + Math.cos(an) * r1, cy + Math.sin(an) * r1 * 0.8); g.stroke();
    }
    g.fillStyle = rgba('2,2,8', stacked ? 0.35 : 0.85); g.beginPath(); g.arc(cx, cy, core, 0, TAU); g.fill();
    g.lineWidth = Math.max(1, S.u * 1.5); g.strokeStyle = rgba(WH, 0.8); g.stroke();
  };

  var canvas = null, ctx = null, frames = 0, loops = 0, running = false, last = 0, fps = 0, W = 0, H = 0, dpr = 1;
  var rendered = [];
  function on(d) { return enabled.indexOf(d) >= 0; }
  function ensureCanvas() {
    if (canvas || !document.body) return !!canvas;
    canvas = document.createElement('canvas'); canvas.id = 'bgs-dimensions-fx-canvas'; canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d');
    return !!ctx;
  }
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth || root.clientWidth || 1920; H = window.innerHeight || root.clientHeight || 1080;
    var w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  function drawFrame(now) {
    if (!ensureCanvas()) return;
    resize();
    var dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016; last = now;
    if (dt > 0) fps = fps ? fps * 0.9 + (1 / dt) * 0.1 : 1 / dt;
    readAudio(dt);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // Stacking: a lone tier renders at full strength; stacked tiers share the canvas so the overlay stays readable.
    // Smooth curve: 1 tier 1.0, 2 ~0.62, 3 ~0.51, 4 ~0.45, 8 ~0.33, 12 ~0.27, 16 ~0.24.
    var n = enabled.filter(function (d) { return FX[d]; }).length;
    var stackAlpha = n <= 1 ? 1 : Math.max(0.22, 0.85 * Math.pow(n, -0.45));
    ctx.globalCompositeOperation = n > 3 ? 'source-over' : 'lighter'; // many stacked tiers: avoid additive blow-out
    var S = { w: W, h: H, u: Math.max(0.6, Math.min(W, H) / 540), t: reduced ? 1.7 : now / 1000, stack: n };
    rendered = [];
    ALL.forEach(function (d) {
      if (!on(d) || !FX[d]) return;
      ctx.save();
      ctx.globalAlpha = stackAlpha;
      try { FX[d](ctx, S); rendered.push(d); } catch (e) { /* one layer failing never stops the others */ }
      ctx.restore();
    });
    // Dense stacks (8-16 tiers): gently ease the FX back over the middle of the frame so the dancer,
    // mascot and Now Playing text stay crisp, while every tier's signature stays visible around them.
    if (n >= 8 && rendered.length) {
      var R0 = Math.min(W, H);
      var mask = ctx.createRadialGradient(W / 2, H * 0.5, R0 * 0.08, W / 2, H * 0.5, R0 * 0.62);
      var strength = Math.min(0.6, 0.3 + (n - 8) * 0.0375);
      mask.addColorStop(0, 'rgba(0,0,0,' + strength.toFixed(3) + ')');
      mask.addColorStop(0.55, 'rgba(0,0,0,' + (strength * 0.55).toFixed(3) + ')');
      mask.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = mask; ctx.fillRect(0, 0, W, H);
    }
    ctx.globalCompositeOperation = 'source-over';
    frames++;
    canvas.setAttribute('data-rendered', rendered.join(' '));
    root.setAttribute('data-bgs-dimensions-rendered', rendered.join(' '));
  }
  function loop(now) {
    if (!running) return;
    if (document.hidden) { running = false; return; }   // OBS hidden sources: stop burning GPU
    drawFrame(now);
    requestAnimationFrame(loop);
  }
  function startLoop() {
    if (running || reduced) return;
    running = true; loops++; requestAnimationFrame(loop);
  }
  function boot() {
    css(); info();
    if (!active || !enabled.some(function (d) { return FX[d]; })) return;
    drawFrame(performance.now());
    startLoop();
    window.addEventListener('resize', function () { if (reduced || !running) drawFrame(performance.now()); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) startLoop(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  function nonBlankPixels() {
    if (!canvas || !ctx) return 0;
    try { var d = ctx.getImageData(0, 0, canvas.width, canvas.height).data, n = 0; for (var i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; } catch (e) { return -1; }
  }
  var state = {
    visualizer: id, all: ALL, effects: EFFECT_KEYS, reducedMotion: reduced,
    get active() { return active; }, get enabled() { return enabled.slice(); }, get rendered() { return rendered.slice(); },
    get frames() { return frames; }, get loops() { return loops; }, get running() { return running; }, get fps() { return Math.round(fps); },
    get canvas() { return !!canvas; }, nonBlankPixels: nonBlankPixels,
    handlers: Object.keys(FX),
  };
  window.__bgsDimensions = state;
  window.BGSDimensions.state = state;
  window.BGSDimensions.effects = EFFECT_KEYS;

  // Live updates: reload the OBS browser source when this visualizer's saved stack changes.
  if (!preview && !legacy && id) {
    var key = function (c) { return JSON.stringify([c.enabledDimensions, c.updatedAt]); };
    var initial = cfg ? key(cfg) : null;
    var check = function (c) {
      if (!c) return;
      if (initial === null) { initial = key(c); return; }
      if (key(c) !== initial) location.reload();
    };
    var poll = function () { if (window.fetch) fetch('/api/dimensions/visualizers/' + id, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(check).catch(function () {}); };
    setInterval(poll, 3000);
    try { // WebSocket push from /dimensions saves (falls back to polling if unavailable)
      var ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
      ws.onmessage = function (e) { var mm; try { mm = JSON.parse(e.data); } catch (x) { return; } if (mm && mm.type === 'dimensions' && mm.visualizers && mm.visualizers[id]) check(mm.visualizers[id]); };
      ws.onerror = function () {};
    } catch (e) {}
  }
})();
