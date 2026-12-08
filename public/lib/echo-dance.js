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
      // orientation for the human renderer: dancer's left = joint 17, right = 22; forward = left x up
      const Lx = p[51] - p[66], Lz = p[53] - p[68], Ll = Math.hypot(Lx, Lz) || 1, fx = -Lz, fz = Lx;
      dst.facing = (fx * c + fz * sn) / Ll; dst.front = (-fx * sn + fz * c) > 0;
      dst.nearLeft = (-p[51] * sn + p[53] * c) > (-p[66] * sn + p[68] * c);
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
  /* ================= human body renderer (36-38, v1.5.2) =================
     ED.human(p, s, o) turns a projected pose into a human figure: skull + face profile + hair, neck, shaped torso
     (shoulders, chest, waist, hips), tapered upper arms / forearms / hands with thumbs, thighs / calves with a calf
     bulge, shoes; optional jacket + trousers. Parts are grouped by depth (far limbs, torso + head, near limbs) so a
     limb in front of the body keeps its own outline. o: {build:'male'|'female', clothes:'jacket'|null,
     hair:'short'|'pony'|'long', swing:[dx,dy] (hair lag, px)}. ED.paintHuman(cx, H, st) draws it.
     Widths are half-widths in mm. */
  const BUILD = {
    male:   { delt: 48, hip: 66, waist: 0.8, chest: 0.95, bust: 14, butt: 18, limb: 1 },
    female: { delt: 36, hip: 84, waist: 0.66, chest: 0.9, bust: 30, butt: 30, limb: 0.88 }
  };
  const P2 = (x, y) => [x, y];
  function smoothClosed(path, pts) {
    const n = pts.length; path.moveTo(pts[0][0], pts[0][1]);
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      path.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
    }
    path.closePath();
  }
  const sm = (t) => t * t * (3 - 2 * t);
  /** tapered limb A->B with widths w0 (A), w1 (at um), w2 (B); bulge shifts the middle toward one side (+n / -n) */
  function limb(path, ax, ay, bx, by, w0, w1, w2, um = 0.35, bulge = 0) {
    let dx = bx - ax, dy = by - ay; const len = Math.hypot(dx, dy);
    if (len < 0.5) { path.moveTo(ax + w0, ay); path.arc(ax, ay, Math.max(w0, w2), 0, TAU); return null; }
    const tx = dx / len, ty = dy / len, nx = -ty, ny = tx, N = 8, L = [], R = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, w = u < um ? w0 + (w1 - w0) * sm(u / um) : w1 + (w2 - w1) * sm((u - um) / (1 - um)), b = bulge * Math.sin(Math.PI * u);
      const x = ax + tx * u * len, y = ay + ty * u * len; L.push([x + nx * (w + b), y + ny * (w + b)]); R.push([x - nx * (w - b), y - ny * (w - b)]);
    }
    const an = Math.atan2(ny, nx);
    path.moveTo(L[0][0], L[0][1]); for (let i = 1; i <= N; i++) path.lineTo(L[i][0], L[i][1]);
    path.arc(bx, by, w2, an, an - Math.PI, true);
    for (let i = N; i >= 0; i--) path.lineTo(R[i][0], R[i][1]);
    path.arc(ax, ay, w0, an + Math.PI, an, true); path.closePath();
    return { L, R, tx, ty, nx, ny, len, at: (u, side) => { const i = Math.max(0, Math.min(N, Math.round(u * N))); return side > 0 ? L[i] : side < 0 ? R[i] : [(L[i][0] + R[i][0]) / 2, (L[i][1] + R[i][1]) / 2]; } };
  }
  const line = (path, a, b) => { path.moveTo(a[0], a[1]); path.lineTo(b[0], b[1]); };
  ED.human = function (p, s, o = {}) {
    const B = BUILD[o.build] || BUILD.male, jk = o.clothes === 'jacket', lk = B.limb, f = p.facing || 0, af = Math.min(1, Math.abs(f));
    const X = (j) => p[j * 2], Y = (j) => p[j * 2 + 1];
    const G = [[], [], []], np = (gi) => { const q = new Path2D(); G[gi].push(q); return q; }, Dd = [new Path2D(), new Path2D(), new Path2D()], sides = [[], [], []], roots = [];
    const nearL = !!p.nearLeft, gArm = (left) => (left === nearL ? 2 : 0);
    // ---- torso ----
    const c1x = (X(17) + X(22)) / 2, c1y = (Y(17) + Y(22)) / 2, c4x = (X(1) + X(5)) / 2, c4y = (Y(1) + Y(5)) / 2;
    let ux = c1x - c4x, uy = c1y - c4y; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
    const nx = -uy, ny = ux; // lateral axis (perpendicular to the spine)
    const sh = (X(17) - X(22)) * nx + (Y(17) - Y(22)) * ny, hpd = (X(1) - X(5)) * nx + (Y(1) - Y(5)) * ny, sg = sh >= 0 ? 1 : -1;
    const hs = Math.max(Math.abs(sh) / 2 + (B.delt + (jk ? 14 : 0)) * s, (jk ? 118 : 104) * s), hh = Math.max(Math.abs(hpd) / 2 + (B.hip + (jk ? 10 : 0)) * s, 96 * s);
    const lat = (side, w) => [nx * sg * side * w, ny * sg * side * w];
    const fs = Math.sign((f >= 0 ? 1 : -1) * nx * sg) || 1; // which lateral side (+1 / -1) is the dancer's front on screen
    const at = (t) => [c1x + (c4x - c1x) * t, c1y + (c4y - c1y) * t];
    const hem = jk ? 70 * s : 0;
    const front = (side) => (side === fs ? B.bust * s * af : 0), back = (side) => (side === -fs ? B.butt * s * af : 0);
    const P = (pt, side, w) => { const l = lat(side, w); return [pt[0] + l[0], pt[1] + l[1]]; };
    const low = (d) => [c4x - ux * d, c4y - uy * d];
    const half = (side) => [P(at(-0.1), side, 54 * s), P(at(-0.02), side, hs - 30 * s), P(at(0.1), side, hs), P(at(0.3), side, hs * B.chest + front(side)),
      P(at(0.62), side, Math.min(hs, hh) * B.waist + (jk ? 14 * s : 0)), P(at(0.92), side, hh + back(side) * 0.6), P(low(40 * s + hem), side, hh * 0.94 + back(side))];
    const loop = half(1).concat([low(95 * s + hem)], half(-1).reverse());
    smoothClosed(np(1), loop); sides[1].push(loop.concat([loop[0]]));
    // ---- neck + head ----
    let hx = X(15) - X(14), hy = Y(15) - Y(14); const hl = Math.hypot(hx, hy) || 1; hx /= hl; hy /= hl;
    const hcx = X(14) + (X(15) - X(14)) * 0.55, hcy = Y(14) + (Y(15) - Y(14)) * 0.55, hb = 124 * s, ha = (80 + 22 * af) * s;
    limb(np(1), c1x - ux * 30 * s, c1y - uy * 30 * s, hcx - hx * hb * 0.35, hcy - hy * hb * 0.35, 58 * s, 50 * s, 46 * s, 0.5);
    const sx = (f >= 0 ? 1 : -1) * -hy, sy = (f >= 0 ? 1 : -1) * hx; // head "forward" axis on screen
    const H2 = (lu, lv) => [hcx + sx * lu + hx * lv, hcy + sy * lu + hy * lv];
    const g = (t, c, w) => Math.exp(-((t - c) * (t - c)) / (2 * w * w));
    const headPts = [];
    for (let i = 0; i < 40; i++) {
      const t = i / 40 * TAU - Math.PI, ct = Math.cos(t), st = Math.sin(t);
      let lu = ha * ct * (st < 0 ? 0.84 + 0.16 * (1 + st) : 1), lv = hb * st;
      if (ct > 0) lu += ha * af * (0.2 * g(t, -0.12, 0.11) + 0.07 * g(t, 0.32, 0.12) - 0.06 * g(t, -0.42, 0.08) + 0.07 * g(t, -0.6, 0.09) + 0.09 * g(t, -0.98, 0.14));
      else lu -= ha * 0.1 * af * g(Math.abs(t), 2.5, 0.35);
      headPts.push(H2(lu, lv));
    }
    const head = new Path2D(); head.moveTo(headPts[0][0], headPts[0][1]); for (const q of headPts) head.lineTo(q[0], q[1]); head.closePath(); G[1].push(head);
    // hair
    const hair = new Path2D(), pony = new Path2D(), sw = o.swing || [0, 0], hairPts = [], th = o.hair === 'short' ? 0.2 : 0.1;
    const t1 = -0.15 + 0.65 * af, t2 = Math.PI + 0.15 + (o.hair === 'long' ? 0.9 : 0.5) * af;
    for (let i = 0; i <= 14; i++) { const t = t1 + (t2 - t1) * i / 14, k = Math.sin(Math.PI * i / 14), q = 1 + th * (0.35 + 0.65 * k) + (o.hair === 'short' && i < 3 ? 0.12 * af * (3 - i) / 3 : 0); hairPts.push(H2(ha * Math.cos(t) * q * 1.04, hb * Math.sin(t) * q)); }
    for (let i = 14; i >= 0; i--) { const t = t1 + (t2 - t1) * i / 14; hairPts.push(H2(ha * Math.cos(t) * 0.96, hb * Math.sin(t) * 0.96)); }
    hair.moveTo(hairPts[0][0], hairPts[0][1]); for (const q of hairPts) hair.lineTo(q[0], q[1]); hair.closePath();
    if (o.hair === 'pony' || o.hair === 'long') {
      const r0 = H2(-ha * (o.hair === 'long' ? 0.75 : 0.9), hb * (o.hair === 'long' ? 0.35 : 0.45)), L = (o.hair === 'long' ? 330 : 230) * s;
      const dx = -sx * 0.45 + -hx * 0.9 - sw[0] * 0.012, dy = -sy * 0.45 + -hy * 0.9 - sw[1] * 0.012, dl = Math.hypot(dx, dy) || 1;
      limb(pony, r0[0], r0[1], r0[0] + dx / dl * L, r0[1] + dy / dl * L, (o.hair === 'long' ? 62 : 30) * s, (o.hair === 'long' ? 66 : 28) * s, (o.hair === 'long' ? 26 : 9) * s, 0.4);
    }
    G[1].push(hair); if (o.hair === 'pony' || o.hair === 'long') G[1].unshift(pony);
    // face / hair details
    const D1 = Dd[1];
    if (p.front !== false && af > 0.28) { line(D1, H2(ha * 0.52, hb * 0.14), H2(ha * 0.78, hb * 0.12)); D1.moveTo(...H2(-ha * 0.02, hb * 0.12)); D1.quadraticCurveTo(...H2(-ha * 0.26, 0), ...H2(-ha * 0.02, -hb * 0.18)); line(D1, H2(ha * 0.5, -hb * 0.42), H2(ha * 0.72, -hb * 0.44)); }
    else if (p.front !== false) { line(D1, H2(-ha * 0.48, hb * 0.12), H2(-ha * 0.2, hb * 0.12)); line(D1, H2(ha * 0.2, hb * 0.12), H2(ha * 0.48, hb * 0.12)); line(D1, H2(-ha * 0.22, -hb * 0.45), H2(ha * 0.22, -hb * 0.45)); }
    for (let k = 0; k < 3; k++) { const t = t1 + (t2 - t1) * (0.25 + k * 0.22); D1.moveTo(...H2(ha * Math.cos(t) * 1.08, hb * Math.sin(t) * 1.08)); D1.quadraticCurveTo(...H2(ha * Math.cos(t + 0.3) * 0.9, hb * Math.sin(t + 0.3) * 0.98), ...H2(ha * Math.cos(t + 0.55) * 0.97, hb * Math.sin(t + 0.55) * 0.97)); }
    // torso details: neckline / collar, centre line, hem or waist
    const zo = fs * hs * 0.55 * af, zc = (t) => { const q = at(t), l = lat(1, zo); return [q[0] + l[0], q[1] + l[1]]; };
    if (jk) {
      line(D1, zc(-0.02), [c4x - ux * hem * 0.95 + lat(1, zo)[0], c4y - uy * hem * 0.95 + lat(1, zo)[1]]);
      const nl = [at(-0.06)[0] + lat(1, 50 * s)[0], at(-0.06)[1] + lat(1, 50 * s)[1]], nr = [at(-0.06)[0] + lat(-1, 50 * s)[0], at(-0.06)[1] + lat(-1, 50 * s)[1]];
      line(D1, nl, zc(0.28)); line(D1, nr, zc(0.28));
      const hl0 = [c4x - ux * (hem - 22 * s) + lat(1, hh * 1.02)[0], c4y - uy * (hem - 22 * s) + lat(1, hh * 1.02)[1]], hr0 = [c4x - ux * (hem - 22 * s) + lat(-1, hh * 1.02)[0], c4y - uy * (hem - 22 * s) + lat(-1, hh * 1.02)[1]];
      line(D1, hl0, hr0);
      const pk = at(0.72), pl = lat(-fs, hs * 0.45); line(D1, [pk[0] + pl[0], pk[1] + pl[1]], [pk[0] + pl[0] * 0.45, pk[1] + pl[1] * 0.45]);
    } else {
      const cl = at(0.04); for (const side of [1, -1]) { const e = lat(side, hs * 0.72), m = lat(side, hs * 0.3); D1.moveTo(cl[0] + lat(side, 18 * s)[0], cl[1] + lat(side, 18 * s)[1]); D1.quadraticCurveTo(cl[0] + m[0] - ux * 14 * s, cl[1] + m[1] - uy * 14 * s, cl[0] + e[0], cl[1] + e[1]); }
      line(D1, zc(0.12), zc(0.42));
      const w0 = at(0.62); for (const side of [1, -1]) { const e = lat(side, Math.min(hs, hh) * B.waist * 0.8); D1.moveTo(w0[0] + e[0] + ux * 30 * s, w0[1] + e[1] + uy * 30 * s); D1.quadraticCurveTo(w0[0] + e[0] * 0.92, w0[1] + e[1] * 0.92, w0[0] + e[0] - ux * 30 * s, w0[1] + e[1] - uy * 30 * s); }
      const nv = zc(0.7); D1.moveTo(nv[0] + 3, nv[1]); D1.arc(nv[0], nv[1], 3 * s / 0.25, 0, TAU);
    }
    // ---- arms ----
    for (const left of [true, false]) {
      const gi = gArm(left), Gp = null, Dp = Dd[gi], [a, e, w, ix] = left ? [17, 18, 19, 20] : [22, 23, 24, 25];
      const k = lk, sl = jk ? 1.2 : 1;
      const up = limb(np(gi), X(a), Y(a), X(e), Y(e), 54 * s * k * sl, 50 * s * k * sl, 38 * s * k * sl + (jk ? 4 * s : 0), 0.3);
      const fo = limb(np(gi), X(e), Y(e), X(w), Y(w), 38 * s * k * sl + (jk ? 4 * s : 0), 40 * s * k * sl, (jk ? 34 : 26) * s * k, 0.25);
      // hand: along the forearm, bent toward the index joint (follows treble wrist flicks)
      let d1x = X(w) - X(e), d1y = Y(w) - Y(e); const d1 = Math.hypot(d1x, d1y) || 1; let d2x = X(ix) - X(w), d2y = Y(ix) - Y(w); const d2 = Math.hypot(d2x, d2y) || 1;
      const hdx = d1x / d1 * 0.55 + d2x / d2 * 0.45, hdy = d1y / d1 * 0.55 + d2y / d2 * 0.45, hdl = Math.hypot(hdx, hdy) || 1, HL = Math.max(0.35, Math.min(1, d1 / (250 * s))) * 175 * s;
      const hex = X(w) + hdx / hdl * HL, hey = Y(w) + hdy / hdl * HL;
      limb(np(gi), X(w), Y(w), hex, hey, 24 * s * k, 33 * s * k, 17 * s * k, 0.45);
      const ta = Math.atan2(hdy, hdx) + (left ? 0.6 : -0.6) * (f >= 0 ? 1 : -1), tsx = X(w) + hdx / hdl * HL * 0.28, tsy = Y(w) + hdy / hdl * HL * 0.28;
      limb(np(gi), tsx, tsy, tsx + Math.cos(ta) * 70 * s, tsy + Math.sin(ta) * 70 * s, 12 * s * k, 11 * s * k, 8 * s * k, 0.4);
      if (up) sides[gi].push(up.L, up.R); if (fo) sides[gi].push(fo.L, fo.R);
      if (gi === 2) roots.push([X(a), Y(a), 62 * s * sl]);
      if (fo) { if (jk) line(Dp, fo.at(0.82, 1), fo.at(0.82, -1)); line(Dp, [hex - hdx / hdl * 30 * s + (-hdy / hdl) * 10 * s, hey - hdy / hdl * 30 * s + (hdx / hdl) * 10 * s], [hex - hdx / hdl * 6 * s, hey - hdy / hdl * 6 * s]); }
      if (up && jk) { const m = up.at(0.85, 0); Dp.moveTo(m[0] + up.nx * 14 * s, m[1] + up.ny * 14 * s); Dp.quadraticCurveTo(m[0] + up.tx * 10 * s, m[1] + up.ty * 10 * s, m[0] - up.nx * 14 * s, m[1] - up.ny * 14 * s); }
    }
    // ---- legs ----
    for (const left of [true, false]) {
      const gi = gArm(left) === 2 ? 2 : 0, Gp = null, Dp = Dd[gi], [hpj, kn, an, to] = left ? [1, 2, 3, 4] : [5, 6, 7, 8], k = lk, pt = jk ? 1.16 : 1;
      const th = limb(np(gi), X(hpj), Y(hpj), X(kn), Y(kn), 82 * s * k * pt, 74 * s * k * pt, 50 * s * k * pt, 0.3);
      const cfx = X(an) - X(kn), cfy = Y(an) - Y(kn);
      const cv = limb(np(gi), X(kn), Y(kn), X(an), Y(an), 50 * s * k * pt, (jk ? 50 : 54) * s * k * pt, (jk ? 44 : 30) * s * k, 0.32, (jk ? 0 : 12 * s * (fs * (-cfy * ny + cfx * nx) > 0 ? -1 : 1)));
      // shoe: heel behind the ankle, toe past the toe joint (foreshortens with the real foot direction)
      const fx2 = X(to) - X(an), fy2 = Y(to) - Y(an), sc = jk ? 1.12 : 1;
      const sxh = X(an) - fx2 * 0.32, syh = Y(an) - fy2 * 0.32 + 12 * s, sxt = X(an) + fx2 * 1.5 * sc, syt = Y(an) + fy2 * 1.5 * sc + 10 * s;
      limb(np(gi), sxh, syh, sxt, syt, 36 * s * sc, 42 * s * sc, 28 * s * sc, 0.4);
      if (th) sides[gi].push(th.L, th.R); if (cv) sides[gi].push(cv.L, cv.R);
      if (gi === 2) roots.push([X(hpj), Y(hpj), 96 * s * pt]);
      if (jk && cv) { line(Dp, cv.at(0.88, 1), cv.at(0.88, -1)); const kq = th.at(1, 0); Dp.moveTo(kq[0] + th.nx * 16 * s, kq[1] + th.ny * 16 * s); Dp.lineTo(kq[0] - th.tx * 26 * s, kq[1] - th.ty * 26 * s); }
      else if (th) { const kq = th.at(0.95, 0); Dp.moveTo(kq[0] + th.nx * 18 * s, kq[1] + th.ny * 18 * s); Dp.quadraticCurveTo(kq[0] + th.tx * 14 * s, kq[1] + th.ty * 14 * s, kq[0] - th.nx * 18 * s, kq[1] - th.ny * 18 * s); }
      const sl = Math.hypot(sxt - sxh, syt - syh) || 1; line(Dp, [sxh + (sxt - sxh) * 0.15, syh + (syt - syh) * 0.15 + 26 * s * sc], [sxt - (sxt - sxh) * 0.08, syt - (syt - syh) * 0.08 + 18 * s * sc]);
    }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < 26; i++) { const x = p[i * 2], y = p[i * 2 + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const pad = 200 * s + Math.abs(sw[0]) + Math.abs(sw[1]);
    return { bb: [x0 - pad, y0 - pad, x1 + pad, y1 + pad], hair: o.hair === 'pony' || o.hair === 'long' ? [hair, pony] : [hair], g: G, d: Dd, sides, roots, head: { x: hcx, y: hcy, r: hb, ux: hx, uy: hy, sx, sy } };
  };
  /** paint a human: per depth group -> glow + edge strokes (outer outline survives), dark ink fill hides inner
      seams, body fill (additive), detail lines. Near-limb roots are clipped so no seam arcs cross the torso.
      st: {glow:[css, lw], edge:[[css, lw], ...], ink: css|null, fill: css|gradient|pattern|null, fillA, detail:[css, lw]|null, pre(cx, H, gi)} */
  /* additive fill of the union of parts (overlaps must not double up): parts go onto a scratch canvas, then one additive blit */
  let UF = null;
  function devRect(bb, m, cv) {
    const [bx0, by0, bx1, by1] = bb, xs = [bx0 * m.a + by0 * m.c + m.e, bx1 * m.a + by0 * m.c + m.e, bx0 * m.a + by1 * m.c + m.e, bx1 * m.a + by1 * m.c + m.e],
      ys = [bx0 * m.b + by0 * m.d + m.f, bx1 * m.b + by0 * m.d + m.f, bx0 * m.b + by1 * m.d + m.f, bx1 * m.b + by1 * m.d + m.f];
    const X0 = Math.max(0, Math.floor(Math.min(...xs))), Y0 = Math.max(0, Math.floor(Math.min(...ys))), X1 = Math.min(cv.width, Math.ceil(Math.max(...xs))), Y1 = Math.min(cv.height, Math.ceil(Math.max(...ys)));
    return X1 > X0 && Y1 > Y0 ? [X0, Y0, X1 - X0, Y1 - Y0] : null;
  }
  function unionFill(cx, H, G, fill, alpha) {
    const cv = cx.canvas, m = cx.getTransform();
    if (!UF) { UF = document.createElement('canvas').getContext('2d'); }
    if (UF.canvas.width < cv.width || UF.canvas.height < cv.height) { UF.canvas.width = Math.max(UF.canvas.width, cv.width); UF.canvas.height = Math.max(UF.canvas.height, cv.height); }
    const r = devRect(H.bb, m, cv); if (!r) return; const [X0, Y0, w, h] = r, X1 = X0 + w, Y1 = Y0 + h;
    const u = UF; u.setTransform(1, 0, 0, 1, 0, 0); u.globalCompositeOperation = 'source-over'; u.globalAlpha = 1; u.clearRect(X0, Y0, X1 - X0, Y1 - Y0);
    u.setTransform(m); u.fillStyle = fill; for (const q of G) u.fill(q);
    cx.save(); cx.setTransform(1, 0, 0, 1, 0, 0); cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = alpha;
    cx.drawImage(u.canvas, X0, Y0, X1 - X0, Y1 - Y0, X0, Y0, X1 - X0, Y1 - Y0); cx.restore();
  }
  let LY = null;
  /** st.alpha < 1: paint the figure at full strength on a layer, then blend the whole layer once (no inner seams show through) */
  ED.paintHuman = function (cx, H, st) {
    if (st.alpha != null && st.alpha < 1) {
      if (st.alpha < 0.01) return;
      const cv = cx.canvas, m = cx.getTransform();
      if (!LY) LY = document.createElement('canvas').getContext('2d');
      if (LY.canvas.width < cv.width || LY.canvas.height < cv.height) { LY.canvas.width = Math.max(LY.canvas.width, cv.width); LY.canvas.height = Math.max(LY.canvas.height, cv.height); }
      const r = devRect(H.bb, m, cv); if (!r) return; const [X0, Y0, w, h] = r;
      LY.setTransform(1, 0, 0, 1, 0, 0); LY.globalCompositeOperation = 'source-over'; LY.globalAlpha = 1; LY.clearRect(X0, Y0, w, h); LY.setTransform(m);
      ED.paintHuman(LY, H, { ...st, alpha: null });
      cx.save(); cx.setTransform(1, 0, 0, 1, 0, 0); cx.globalCompositeOperation = st.blend || 'source-over'; cx.globalAlpha = st.alpha;
      cx.drawImage(LY.canvas, X0, Y0, w, h, X0, Y0, w, h); cx.restore(); return;
    }
    const op = cx.globalCompositeOperation;
    for (let gi = 0; gi < 3; gi++) {
      const G = H.g[gi];
      cx.save();
      if (gi === 2 && H.roots.length) { const c = new Path2D(); c.rect(-1e4, -1e4, 3e4, 3e4); for (const [x, y, r] of H.roots) { c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU); } cx.clip(c, 'evenodd'); }
      cx.globalCompositeOperation = 'lighter'; cx.lineJoin = 'round'; cx.lineCap = 'round';
      if (st.glow) { cx.strokeStyle = st.glow[0]; cx.lineWidth = st.glow[1]; for (const q of G) cx.stroke(q); }
      for (const [col, lw] of st.edge || []) { cx.strokeStyle = col; cx.lineWidth = lw; for (const q of G) cx.stroke(q); }
      if (st.pre) st.pre(cx, H, gi);
      cx.restore();
      if (st.ink) { cx.globalCompositeOperation = 'source-over'; cx.fillStyle = st.ink; for (const q of G) cx.fill(q); }
      if (st.fill) unionFill(cx, H, G, st.fill, st.fillA ?? 1);
      if (st.detail) { cx.globalCompositeOperation = 'lighter'; cx.strokeStyle = st.detail[0]; cx.lineWidth = st.detail[1]; cx.lineCap = 'round'; cx.stroke(H.d[gi]); }
      if (st.post) { cx.save(); cx.globalCompositeOperation = 'lighter'; cx.lineJoin = 'round'; cx.lineCap = 'round'; st.post(cx, H, gi); cx.restore(); }
    }
    cx.globalCompositeOperation = op;
  };
  /** hair lag: how far the head moved in the last ~120 ms (px), so hair / ponytail swings behind the motion */
  ED.swing = (d, p, cx, cy, s) => {
    const hx = p[28], hy = p[29], g = d.ghostAt(120, cx, cy, s); if (!g) return [0, 0];
    const m = 60 * s / 0.25, c = (v) => Math.max(-m, Math.min(m, v));
    return [c((hx - g[28]) * 0.8), c((hy - g[29]) * 0.8)];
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
