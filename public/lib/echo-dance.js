/* BGS "Time Echo II" dancers (overlays 35-38): FFT-driven dancing figures for 2D canvas.
   Motion source: the recorded CMU motion capture in public/mocap/clips.json, the same clips the Neon Suit,
   Electric Duo and Hologram Dancer styles play on their 3D rigs. Here the 26 joints are played back flat and the
   LIVE FFT (hub feed: phone, PC audio, or the simulated fallback, read through the dimension engine) drives them:
     drive (how much they dance)  = engine motion x loudness (level + bass); silence / idle -> drive 0 -> the clip
                                    stops advancing and the pose eases to a relaxed standing pose (near-still)
     tempo                        = clip speed follows the hub tempo (BGS.audio.bpm, folded into the clip's range),
                                    scaled by drive and pushed forward on each beat pulse
     bass / kicks                 = knee-bend bounce on every beat (pulse + bass), hops and body turns on engine kicks
     mids                         = arm swings (two-beat pendulum about the shoulders), torso sway
     treble                       = wrist / hand flicks and head accents (the overlay also spawns sparks / branches)
   History: every frame's pose is kept for ~1.2 s so echo trails replay the real moving pose (ghostAt). */
(function () {
  'use strict';
  const ED = (window.EchoDance = {});
  const NJ = 26, ST = NJ * 3, TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  ED.J = { hips: 0, lUpLeg: 1, lKnee: 2, lFoot: 3, lToe: 4, rUpLeg: 5, rKnee: 6, rFoot: 7, rToe: 8, spine: 10, chest: 11, neck: 13, head: 14, headTop: 15, lSh: 17, lEl: 18, lWr: 19, lHand: 20, rSh: 22, rEl: 23, rWr: 24, rHand: 25 };
  /** polylines that make up the figure (head drawn separately from joints 14/15) */
  ED.CHAINS = [[0, 10, 11, 13, 14], [17, 11, 22], [17, 18, 19, 20], [22, 23, 24, 25], [1, 0, 5], [1, 2, 3, 4], [5, 6, 7, 8]];
  /** body half-widths in mm per joint (for silhouettes / contour line art) */
  ED.WIDTH = Float32Array.from([105, 78, 55, 44, 30, 78, 55, 44, 30, 100, 105, 120, 120, 62, 62, 50, 62, 58, 44, 34, 26, 62, 58, 44, 34, 26]);
  // relaxed standing pose (mm, y up, hips at x=z=0), used when the music stops
  const REST = Float32Array.from([0, 1000, 0, 90, 950, 0, 105, 520, 15, 110, 85, -10, 112, 25, 90, -90, 950, 0, -105, 520, 15, -110, 85, -10, -112, 25, 90,
    0, 1000, 0, 2, 1150, 4, 4, 1300, 8, 4, 1300, 8, 6, 1400, 10, 8, 1500, 12, 8, 1610, 14, 4, 1300, 8, 175, 1395, 6, 205, 1110, 2, 215, 860, 18, 220, 790, 26,
    4, 1300, 8, -175, 1395, 6, -205, 1110, 2, -215, 860, 18, -220, 790, 26]);
  ED.REST = REST;
  let loadP = null;
  ED.load = () => loadP || (loadP = fetch('/mocap/clips.json').then((r) => r.json()).then((m) => {
    for (const c of Object.values(m.clips)) { c.dancers = c.dancers.map((a) => Float32Array.from(a)); c.n = Math.floor(c.dancers[0].length / ST); }
    ED.M = m; return m;
  }).catch(() => (ED.M = null)));
  ED.hash = (s) => { let h = 2166136261; s = String(s || ''); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

  /** Audio features from the dimension engine (32 bins) + hub tempo. */
  ED.audio = function (D, BGS) {
    const s = D.getSpectrum(); let b = 0, m = 0, t = 0, l = 0;
    for (let i = 0; i < 32; i++) { const v = s[i] || 0; l += v; if (i < 4) b += v; else if (i < 16) m += v; else t += v; }
    const A = BGS.audio || {};
    return { bass: b / 4, mid: m / 12, treble: t / 16, level: l / 32, pulse: D.getPulse(), motion: D.getMotion(), bpm: A.bpm || 120, beatPhase: A.beatPhase || 0, playing: !!(BGS.track && BGS.track.playing), spec: s };
  };

  function rotZ(p, pivot, idx, ang) { // rotate joints idx around pivot in the x-y (screen) plane
    if (!ang) return; const c = Math.cos(ang), s = Math.sin(ang), px = p[pivot * 3], py = p[pivot * 3 + 1];
    for (const j of idx) { const x = p[j * 3] - px, y = p[j * 3 + 1] - py; p[j * 3] = px + x * c - y * s; p[j * 3 + 1] = py + x * s + y * c; }
  }

  /** One dancer. o: {clips:[names], dancer:0|1, yaw, bounce, hop, arms, flick, turn, switchBeats, phase, seed} */
  ED.dancer = function (o = {}) {
    const clips = o.clips || ['groove', 'bounce', 'twist', 'patch', 'whirl', 'lambada'];
    let order = clips.slice(), ci = 0, clip = null, src = null, t = (o.phase || 0) * 30;
    let bph = 0, kickAt = 0;
    let drive = 0, bounce = 0, hop = 0, hopV = 0, yaw = o.yaw || 0, yawT = o.yaw || 0, hx = null, hz = 0, swingPh = (o.phase || 0) * TAU, flickPh = 0, accent = 0, beats = 0, lastPh = 0, clipName = '';
    const raw = new Float32Array(ST), out = new Float32Array(ST), feet = new Set([3, 4, 7, 8]), knees = new Set([2, 6]);
    const HN = 90, hp = Array.from({ length: HN }, () => new Float32Array(ST)), hy = new Float32Array(HN), ht = new Float64Array(HN); let hhead = 0, hcount = 0;
    const api = { out, get drive() { return drive; }, get yaw() { return yaw; }, get clip() { return clipName; }, get frame() { return t; }, get beats() { return beats; } };
    function pick(name) {
      const M = ED.M, c = M && M.clips[name]; clipName = name;
      if (!c) { clip = null; src = null; return; }
      clip = c; src = c.dancers[Math.min(o.dancer || 0, c.dancers.length - 1)]; hx = null;
    }
    api.setSong = (key) => { const h = ED.hash(key) ^ (o.seed || 0); order = clips.slice().sort((a, b) => (ED.hash(a + h) % 997) - (ED.hash(b + h) % 997)); ci = 0; pick(order[0]); t = (o.phase || 0) * 30; };
    api.next = () => { ci = (ci + 1) % order.length; pick(order[ci]); };
    api.kick = (s) => { kickAt = 1; if (drive < 0.15) return; if (hop <= 0) hopV = Math.min(900, (o.hop ?? 1) * 720 * Math.min(1.2, s) * drive); /* hop only from the floor */ yawT += (ED.hash(beats + ':' + (o.seed || 0)) & 1 ? 1 : -1) * 0.45 * s * (o.turn ?? 1) * drive; if (o.yawMax != null) { const b0 = o.yaw || 0; yawT = b0 + clamp(yawT - b0, -o.yawMax, o.yawMax); } accent = 1; };
    pick(order[0]);
    /** advance by dt ms with audio features a (ED.audio) */
    api.update = function (dt, a, speed = 1, now = performance.now()) {
      const sec = Math.min(0.06, dt / 1000) * speed;
      if (!clip && ED.M) pick(order[ci]);
      const live = a.playing ? a.motion : 0;
      const target = clamp(live * (0.05 + 1.5 * a.level + 0.5 * a.bass), 0, 1);
      drive += (target - drive) * Math.min(1, sec * (target > drive ? 3.5 : 1.4));
      // ---- recorded dance, tempo from the hub, gated by drive ----
      if (src) {
        let r = a.bpm / (clip.bpm || 120); while (r > 1.45) r /= 2; while (r < 0.7) r *= 2;
        const rate = r * (0.45 + 0.75 * drive) * (0.8 + 0.5 * a.pulse);
        t += sec * 30 * rate * clamp(drive * 2.2, 0, 1);
        const n = clip.n, f0 = Math.floor(t), fr = t - f0, i0 = ((f0 % n) + n) % n, i1 = (i0 + 1) % n;
        for (let k = 0; k < ST; k++) raw[k] = src[i0 * ST + k] + (src[i1 * ST + k] - src[i0 * ST + k]) * fr;
        if (hx === null) { hx = raw[0]; hz = raw[2]; }
        hx += (raw[0] - hx) * Math.min(1, sec * 1.6); hz += (raw[2] - hz) * Math.min(1, sec * 1.6);
        for (let j = 0; j < NJ; j++) { raw[j * 3] -= hx; raw[j * 3 + 2] -= hz; }
      } else raw.set(REST);
      // own beat clock at the hub tempo, phase-locked to the engine's kicks (the live feed may carry no beat flags)
      bph += sec * a.bpm / 60; if (bph >= 1) { bph -= Math.floor(bph); beats++; if (drive > 0.25 && beats % (o.switchBeats || 16) === 0) api.next(); }
      if (kickAt) { bph += (bph > 0.5 ? (1 - bph) : -bph) * 0.5; kickAt = 0; }
      lastPh = bph;
      // ---- amplitude: silence eases to the standing pose ----
      const amp = clamp(drive * 2.4, 0, 1);
      for (let k = 0; k < ST; k++) out[k] = REST[k] + (raw[k] - REST[k]) * amp;
      // ---- FFT layer ----
      // bass: knee-bend bounce on the beat
      bounce += ((a.pulse * 0.75 + a.bass * 0.45) * drive - bounce) * Math.min(1, sec * 14);
      const dy = -bounce * 120 * (o.bounce ?? 1);
      for (let j = 0; j < NJ; j++) { if (feet.has(j)) continue; out[j * 3 + 1] += knees.has(j) ? dy * 0.45 : dy; if (knees.has(j)) out[j * 3 + 2] += bounce * 70; }
      // mids: two-beat arm pendulum about the shoulders (left/right alternate)
      swingPh += sec * TAU * (a.bpm / 60) * 0.5 * clamp(drive * 1.6, 0, 1) * (0.7 + 0.6 * a.mid);
      const sw = a.mid * 1.05 * drive * (o.arms ?? 1);
      rotZ(out, 17, [18, 19, 20], Math.sin(swingPh) * sw);
      rotZ(out, 22, [23, 24, 25], -Math.sin(swingPh + Math.PI) * sw);
      // treble: wrist / hand flicks and head accents
      flickPh += sec * TAU * (a.bpm / 60) * 2;
      accent = Math.max(0, accent - sec * 3);
      const fl = (a.treble * 0.9 + accent * 0.35) * drive * (o.flick ?? 1);
      rotZ(out, 18, [19, 20], Math.sin(flickPh) * fl); rotZ(out, 23, [24, 25], Math.sin(flickPh + 1.7) * fl);
      rotZ(out, 13, [14, 15], Math.sin(flickPh * 0.5) * 0.12 * fl - bounce * 0.15);
      // kicks: hop + turn
      hopV -= 2600 * sec; hop = Math.min(220, Math.max(0, hop + hopV * sec)); if (hop === 0 && hopV < 0) hopV = 0;
      if (hop) for (let j = 0; j < NJ; j++) out[j * 3 + 1] += hop;
      yawT += ((o.yaw || 0) - yawT) * Math.min(1, sec * 0.25);
      const sway = Math.sin(swingPh * 0.5) * 0.22 * a.mid * drive;
      yaw += (yawT + sway - yaw) * Math.min(1, sec * 3.2); if (o.yawMax != null) yaw = (o.yaw || 0) + clamp(yaw - (o.yaw || 0), -o.yawMax - 0.2, o.yawMax + 0.2);
      // history (for echo trails)
      hp[hhead].set(out); hy[hhead] = yaw; ht[hhead] = now; hhead = (hhead + 1) % HN; hcount = Math.min(HN, hcount + 1);
      return api;
    };
    /** project a 3D pose into 2D: x right, y down; s = px per mm */
    function proj(p, yw, cx, cy, s, dst) {
      const c = Math.cos(yw), sn = Math.sin(yw);
      for (let j = 0; j < NJ; j++) { const x = p[j * 3], y = p[j * 3 + 1], z = p[j * 3 + 2]; dst[j * 2] = cx + (x * c + z * sn) * s; dst[j * 2 + 1] = cy - y * s; }
      return dst;
    }
    const cur2 = new Float32Array(NJ * 2), gh2 = new Float32Array(NJ * 2);
    api.pose2d = (cx, cy, s, dst = cur2) => proj(out, yaw, cx, cy, s, dst);
    /** the pose from msAgo milliseconds ago (null if not recorded yet) */
    api.ghostAt = (msAgo, cx, cy, s, dst = gh2) => {
      if (hcount < 2) return null; const want = ht[(hhead - 1 + HN) % HN] - msAgo;
      for (let k = 1; k <= hcount; k++) { const i = (hhead - k + HN) % HN; if (ht[i] <= want || k === hcount) return proj(hp[i], hy[i], cx, cy, s, dst); }
      return null;
    };
    return api;
  };

  // ---------------- drawing helpers ----------------
  ED.head = (p) => { const x = p[28] * 0.6 + p[30] * 0.4, y = p[29] * 0.6 + p[31] * 0.4, r = Math.hypot(p[30] - p[28], p[31] - p[29]) * 1.05; return { x, y, r: Math.max(2, r) }; };
  /** skeleton path (all chains) */
  ED.path = (cx, p) => { for (const ch of ED.CHAINS) { cx.moveTo(p[ch[0] * 2], p[ch[0] * 2 + 1]); for (let i = 1; i < ch.length; i++) cx.lineTo(p[ch[i] * 2], p[ch[i] * 2 + 1]); } };
  /** filled body silhouette: torso polygon + tapered limbs + head (s = px per mm) */
  ED.silhouette = (cx, p, s, grow = 0, k = 1.05) => {
    const W = ED.WIDTH; cx.lineCap = 'round'; cx.lineJoin = 'round';
    cx.beginPath(); cx.moveTo(p[34], p[35]); cx.lineTo(p[44], p[45]); cx.lineTo(p[10], p[11]); cx.lineTo(p[2], p[3]); cx.closePath(); cx.fill();
    for (const ch of ED.CHAINS) for (let i = 1; i < ch.length; i++) { const a = ch[i - 1], b = ch[i]; cx.lineWidth = (W[a] + W[b]) * s * k + grow * 2; cx.beginPath(); cx.moveTo(p[a * 2], p[a * 2 + 1]); cx.lineTo(p[b * 2], p[b * 2 + 1]); cx.stroke(); }
    const h = ED.head(p); cx.beginPath(); cx.arc(h.x, h.y, h.r + grow, 0, TAU); cx.fill();
  };
  /** Clean body layer for the line-art / hologram styles. Draws the silhouette as ONE filled body (optionally with hologram
      scan stripes) plus crisp outline rings, through a small scratch canvas so overlapping limbs merge instead of tangling.
      o: {dpr, k (limb width factor), fill (css colour or null), stripes, alpha (fill), rings: [[css colour, grow px, alpha], ...]} */
  let scr = null, sx = null;
  ED.body = (cx, p, s, o) => {
    if (!scr) { scr = document.createElement('canvas'); sx = scr.getContext('2d'); }
    const dpr = o.dpr || 1, k = o.k || 0.85, pad = 36; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let j = 0; j < NJ; j++) { x0 = Math.min(x0, p[j * 2]); x1 = Math.max(x1, p[j * 2]); y0 = Math.min(y0, p[j * 2 + 1]); y1 = Math.max(y1, p[j * 2 + 1]); }
    const w = Math.ceil(x1 - x0 + 2 * pad), h = Math.ceil(y1 - y0 + 2 * pad), pw = Math.ceil(w * dpr), ph = Math.ceil(h * dpr);
    if (scr.width < pw || scr.height < ph) { scr.width = Math.max(scr.width, pw); scr.height = Math.max(scr.height, ph); }
    const begin = () => { sx.setTransform(1, 0, 0, 1, 0, 0); sx.globalCompositeOperation = 'source-over'; sx.clearRect(0, 0, scr.width, scr.height); sx.setTransform(dpr, 0, 0, dpr, (pad - x0) * dpr, (pad - y0) * dpr); };
    const blit = (a) => { cx.globalAlpha = a; cx.drawImage(scr, 0, 0, pw, ph, x0 - pad, y0 - pad, w, h); cx.globalAlpha = 1; };
    if (o.fill) {
      begin(); sx.fillStyle = sx.strokeStyle = o.fill; ED.silhouette(sx, p, s, 0, k);
      if (o.stripes) { sx.globalCompositeOperation = 'destination-out'; sx.fillStyle = 'rgba(0,0,0,.6)'; for (let y = Math.floor(y0 - pad); y < y1 + pad; y += 4) sx.fillRect(x0 - pad, y, w, 1.8); }
      blit(o.alpha ?? 1);
    }
    for (const [col, grow, a] of o.rings || []) {
      begin(); sx.fillStyle = sx.strokeStyle = col; ED.silhouette(sx, p, s, grow, k);
      sx.globalCompositeOperation = 'destination-out'; sx.fillStyle = sx.strokeStyle = '#000'; ED.silhouette(sx, p, s, 0, k);
      blit(a);
    }
  };
  /** contour line art: two offset lines along every limb (tapered by WIDTH) + head ring */
  ED.contour = (cx, p, s, k = 0.85) => {
    const W = ED.WIDTH;
    for (const ch of ED.CHAINS) {
      const n = ch.length, nx = new Float32Array(n), ny = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const a = ch[Math.max(0, i - 1)], b = ch[Math.min(n - 1, i + 1)];
        let dx = p[b * 2] - p[a * 2], dy = p[b * 2 + 1] - p[a * 2 + 1]; const l = Math.hypot(dx, dy) || 1; nx[i] = -dy / l; ny[i] = dx / l;
      }
      for (const sg of [1, -1]) {
        cx.moveTo(p[ch[0] * 2] + nx[0] * W[ch[0]] * s * k * sg, p[ch[0] * 2 + 1] + ny[0] * W[ch[0]] * s * k * sg);
        for (let i = 1; i < n; i++) { const j = ch[i], w = W[j] * s * k * sg; cx.lineTo(p[j * 2] + nx[i] * w, p[j * 2 + 1] + ny[i] * w); }
      }
    }
    const h = ED.head(p); cx.moveTo(h.x + h.r, h.y); cx.arc(h.x, h.y, h.r, 0, TAU);
  };
  /** jagged lightning polyline from (x1,y1) to (x2,y2); rnd() 0..1 */
  ED.bolt = (cx, x1, y1, x2, y2, disp, rnd, depth = 4) => {
    const pts = [[x1, y1], [x2, y2]];
    for (let d = 0; d < depth; d++) {
      for (let i = pts.length - 1; i > 0; i--) {
        const a = pts[i - 1], b = pts[i], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
        const o = (rnd() - 0.5) * disp * l / (Math.hypot(x2 - x1, y2 - y1) || 1); pts.splice(i, 0, [mx - dy / l * o, my + dx / l * o]);
      }
      disp *= 0.55;
    }
    cx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) cx.lineTo(pts[i][0], pts[i][1]);
  };
  /** small seeded RNG */
  ED.rng = (seed) => { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909), (s >>> 0) / 4294967296)); };
})();
