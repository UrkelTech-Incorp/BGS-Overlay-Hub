/* BGS overlay 39 "Divino Cat": a fluffy white 3D-cartoon cat (pointed ears with pink insides, small black sunglasses,
   thick silver chain, white sweatshirt + sweatpants, chunky white sneakers) dancing on a glossy black floor that mirrors it.
   Built from Tevin's "Divino!!" clip (Ritmo con Fernanda). Two parts:
     DivinoCat.dancer()   the dance: the clip's routine as 17 key poses in order (stand, wide crouch, shoulder roll, arm wave,
                          knee lift + paw over the eyes, arm throw, arm up + chest pop, arms in, body wave, point x2, arm sweep,
                          step forward, wide point, blown kiss, relaxed steps), played on the hub tempo and driven by the LIVE FFT:
                            drive  = engine motion x loudness (level + bass); silence / pause / idle -> drive 0 -> the routine stops
                                     advancing and the cat eases back to the relaxed standing pose
                            tempo  = one pose hit every 2 beats at the hub tempo (folded into 75-150 bpm)
                            bass   = squat bounce on every beat; engine kicks = little hop + squash and stretch
                            mids   = hip sway and torso lean; treble = head bobs and paw flicks
                          Every value runs through a soft spring, so the plush body overshoots and settles a little.
     DivinoCat.paint()    draws the cat (shaded fur, fur strands on every outline, back rim light), its mirror reflection on a
                          small glossy floor patch and the faint blue-white horizon line, all on a transparent canvas.
   Units: the cat is ~104 units tall, floor at y = 0, y up. */
(function () {
  'use strict';
  const DC = (window.DivinoCat = {});
  const TAU = Math.PI * 2, D2R = Math.PI / 180;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const RIG = DC.RIG = { ankle: 8, thigh: 14, shin: 13, hipY: 34, hipX: 6.4, torso: 24, shX: 11, shY: -3.2, upper: 11.2, fore: 10.8, headY: 18 };
  const KEYS = DC.KEYS = ['hx', 'hy', 'lean', 'tilt', 'look', 'shrug', 'chest', 'mouth', 'lhx', 'lhy', 'rhx', 'rhy', 'lfx', 'lfy', 'rfx', 'rfy', 'lp', 'rp', 'kiss'];
  // relaxed stand, paws clasped low in front (hands are relative to the neck in the body frame, feet in world units)
  const STAND = DC.STAND = { hx: 0, hy: 0, lean: 0, tilt: 0, look: 0, shrug: 0, chest: 0, mouth: 0.15, lhx: -3.5, lhy: -21, rhx: 3.5, rhy: -21, lfx: -6.5, lfy: 0, rfx: 6.5, rfy: 0, lp: 0, rp: 0, kiss: 0 };
  const mk = (name, o, step) => ({ name, step: !!step, p: Object.assign({}, STAND, o) });
  /** the routine from the clip, in order (one pose hit every 2 beats ~ 1 s at 120 bpm, like the video) */
  DC.MOVES = [
    mk('stand', {}),
    mk('crouch', { hy: 12, tilt: 4, mouth: 0.55, lhx: -29, lhy: -16, rhx: 29, rhy: -17, lfx: -18, rfx: 18 }),
    mk('rise', { hy: 3, shrug: 3, tilt: -5, lhx: -24, lhy: 2, rhx: 20, rhy: 8, lfx: -9, rfx: 9 }),
    mk('wave', { hy: 4, lean: -3, tilt: 6, lhx: -32, lhy: 3, rhx: 31, rhy: -4, lfx: -11, rfx: 11, mouth: 0.4 }),
    mk('knee', { hy: 2, lean: -5, tilt: -6, lhx: -1, lhy: 19, rhx: 27, rhy: -13, lfx: -5, rfx: 5, rfy: 13, mouth: 0.3 }),
    mk('throw', { hy: 7, lean: 4, tilt: 5, lhx: -33, lhy: 2, rhx: 9, rhy: -12, lfx: -16, rfx: 15 }),
    mk('armup', { hy: 2, lean: -4, tilt: -4, chest: 1, lhx: -24, lhy: 23, rhx: 19, rhy: -19, lfx: -8, rfx: 9, mouth: 0.5 }),
    mk('close', { hy: 4, shrug: 4, lhx: -5, lhy: -7, rhx: 5, rhy: -6, lfx: -8, rfx: 8, mouth: 0.2 }),
    mk('roll', { hx: 4, hy: 6, lean: -8, tilt: 7, lhx: -22, lhy: -10, rhx: 17, rhy: -16, lfx: -9, rfx: 9, rfy: 1.5 }),
    mk('point', { hx: -3, hy: 3, lean: 3, tilt: -4, look: 0.2, lhx: -14, lhy: -16, rhx: 30, rhy: -1, rp: 1, lfx: -8, rfx: 8, mouth: 0.6 }),
    mk('point2', { hx: 4, hy: 4, lean: -4, look: 0.25, lhx: -13, lhy: -15, rhx: 29, rhy: 3, rp: 1, lfx: -8, lfy: 1.5, rfx: 8, mouth: 0.5 }),
    mk('sweep', { hy: 3, lean: 3, tilt: -5, lhx: -22, lhy: -14, rhx: -12, rhy: -4, lfx: -8, rfx: 8 }),
    mk('step', { hy: 7, lean: 7, tilt: 4, lhx: -20, lhy: -10, rhx: 21, rhy: -22, lfx: -12, lfy: 4, rfx: 8 }),
    mk('widepoint', { hy: 9, lhx: -18, lhy: -15, rhx: 31, rhy: 2, rp: 1, lfx: -16, rfx: 16, mouth: 0.5 }),
    mk('kiss', { hy: 2, lean: -3, tilt: 5, lhx: -19, lhy: -16, rhx: 1, rhy: 8.5, kiss: 1, mouth: 0, lfx: -7, rfx: 7 }),
    mk('relax', {}, true),
    mk('relax2', { tilt: 3, look: -0.15 }, true)];
  DC.BEATS_PER_MOVE = 2;
  const easeOutBack = (u) => { const c = 1.4; u -= 1; return 1 + (c + 1) * u * u * u + c * u * u; };

  /** one dancing cat. o: { seed } */
  DC.dancer = function (o = {}) {
    const N = DC.MOVES.length, cur = Object.assign({}, STAND), vel = {}, tgt = Object.assign({}, STAND);
    for (const k of KEYS) vel[k] = 0;
    let drive = 0, t = 0, bounce = 0, hop = 0, hopV = 0, accent = 0, swPh = 0, flPh = 0, bph = 0, beats = 0, kickAt = 0, sq = 0, breath = 0;
    const api = { pose: cur, get drive() { return drive; }, get frame() { return t; }, get beats() { return beats; }, get hop() { return hop; }, get sq() { return sq; },
      get move() { return DC.MOVES[Math.floor(t / DC.BEATS_PER_MOVE) % N].name; } };
    api.setSong = () => { t = 0; };
    api.kick = (s = 1) => { kickAt = 1; if (drive < 0.15) return; accent = 1; if (hop <= 0.01) hopV = Math.min(70, 46 * Math.min(1.2, s) * drive); };
    api.update = function (dt, a, speed = 1) {
      const sec = Math.min(0.25, dt / 1000) * speed; // a slow frame keeps the tempo (springs are sub-stepped)
      const live = a.playing ? a.motion : 0;
      const target = clamp(live * (0.05 + 1.5 * a.level + 0.5 * a.bass), 0, 1);
      drive += (target - drive) * Math.min(1, sec * (target > drive ? 3.5 : 1.4));
      let bpm = a.bpm || 120; while (bpm > 150) bpm /= 2; while (bpm < 75) bpm *= 2;
      const go = clamp(drive * 2.2, 0, 1);
      // routine clock (in beats): tempo x drive, nudged by the beat pulse; frozen in silence
      t += sec * (bpm / 60) * (0.55 + 0.45 * drive) * (0.9 + 0.3 * a.pulse) * go;
      // beat clock for the bounce / stepping, phase-locked to engine kicks
      bph += sec * bpm / 60; if (bph >= 1) { bph -= Math.floor(bph); beats++; }
      if (kickAt) { bph += (bph > 0.5 ? (1 - bph) : -bph) * 0.5; kickAt = 0; }
      const mi = Math.floor(t / DC.BEATS_PER_MOVE), u = (t / DC.BEATS_PER_MOVE) - mi, A = DC.MOVES[((mi - 1) % N + N) % N], B = DC.MOVES[mi % N];
      const w = easeOutBack(clamp(u / 0.4, 0, 1)), amp = clamp(drive * 2.4, 0, 1);
      for (const k of KEYS) { const c = A.p[k] + (B.p[k] - A.p[k]) * w; tgt[k] = STAND[k] + (c - STAND[k]) * amp; }
      // stepping in place on the relaxed moves (alternate feet each beat)
      if (B.step) { const lift = Math.sin(bph * Math.PI) * 3 * amp; if (beats & 1) tgt.lfy += lift; else tgt.rfy += lift; }
      // FFT layer: bass bounce (squat on the beat), mids sway, treble head bob + paw flicks
      bounce += ((a.pulse * 0.75 + a.bass * 0.45) * drive - bounce) * Math.min(1, sec * 14);
      tgt.hy += bounce * 4.5;
      swPh += sec * TAU * (bpm / 60) * 0.5 * clamp(drive * 1.6, 0, 1);
      const md = (0.35 + a.mid) * drive;
      tgt.hx += Math.sin(swPh) * 2.6 * md; tgt.lean += Math.sin(swPh + 0.4) * 4.5 * md; tgt.tilt += Math.sin(swPh + 1.2) * 4 * md;
      flPh += sec * TAU * (bpm / 60);
      accent = Math.max(0, accent - sec * 3);
      const fl = (a.treble * 0.9 + accent * 0.4) * drive;
      tgt.tilt += Math.sin(flPh) * 4 * fl; tgt.lhy += Math.sin(flPh + 0.6) * 1.6 * fl; tgt.rhy += Math.sin(flPh + 2.2) * 1.6 * fl; tgt.shrug += Math.max(0, Math.sin(flPh)) * 1.2 * fl;
      // Secondary groove: small head/shoulder/weight accents layered over the original 17-pose routine.
      // These add life without changing the choreography or the mascot's relaxed idle pose.
      const groove = clamp(drive * 1.25, 0, 1), halfBeat = bph * TAU;
      tgt.hx += Math.sin(halfBeat + 0.55) * 1.05 * groove;
      tgt.lean += Math.sin(halfBeat * 0.5 + 1.1) * 1.15 * groove;
      tgt.tilt += Math.sin(halfBeat + 1.8) * 1.35 * groove;
      tgt.shrug += Math.sin(halfBeat * 2 + 0.35) * 0.65 * groove;
      // idle breathing (tiny)
      breath += sec * 1.6; tgt.shrug += Math.sin(breath) * 0.25 * (1 - amp);
      // soft springs (plush follow-through), sub-stepped
      let rem = sec; while (rem > 1e-6) { const h = Math.min(1 / 120, rem); rem -= h;
        for (const k of KEYS) { const kk = 260, c = 2 * 0.78 * Math.sqrt(kk); vel[k] += ((tgt[k] - cur[k]) * kk - vel[k] * c) * h; cur[k] += vel[k] * h; } }
      // kicks: hop + squash
      hopV -= 420 * sec; hop = Math.max(0, hop + hopV * sec); if (hop === 0 && hopV < 0) hopV = 0;
      sq += ((bounce * 0.05 + accent * 0.05) - sq) * Math.min(1, sec * 18);
      cur.hop = hop; cur.sq = sq;
      return api;
    };
    return api;
  };

  // ---------------- rig: pose -> joint positions (units, y up) ----------------
  const rot = (L, x, y) => { const c = Math.cos(L), s = Math.sin(L); return [x * c + y * s, -x * s + y * c]; };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  function ik(A, T, l1, l2, side, pref) {
    const dx = T[0] - A[0], dy = T[1] - A[1], d = Math.hypot(dx, dy) || 1e-6, dm = clamp(d, Math.abs(l1 - l2) + 0.5, l1 + l2 - 0.05);
    const E = [A[0] + dx / d * dm, A[1] + dy / d * dm], base = Math.atan2(dy, dx), al = Math.acos(clamp((l1 * l1 + dm * dm - l2 * l2) / (2 * l1 * dm), -1, 1));
    const c1 = [A[0] + Math.cos(base + al) * l1, A[1] + Math.sin(base + al) * l1], c2 = [A[0] + Math.cos(base - al) * l1, A[1] + Math.sin(base - al) * l1];
    const sc = (p) => side * (p[0] - A[0]) + pref * (p[1] - A[1]);
    return [sc(c1) >= sc(c2) ? c1 : c2, E];
  }
  DC.rig = function (P) {
    const hop = P.hop || 0, L = (P.lean || 0) * D2R, H = [P.hx, RIG.hipY - P.hy + hop], up = rot(L, 0, 1), tl = RIG.torso * (1 + (P.chest || 0) * 0.04);
    const Nk = [H[0] + up[0] * tl, H[1] + up[1] * tl], Lp = L * 0.35;
    const hl = add(H, rot(Lp, -RIG.hipX, 0)), hr = add(H, rot(Lp, RIG.hipX, 0));
    const [kl, al] = ik(hl, [P.lfx, RIG.ankle + P.lfy + hop], RIG.thigh, RIG.shin, -1, 0.25), [kr, ar] = ik(hr, [P.rfx, RIG.ankle + P.rfy + hop], RIG.thigh, RIG.shin, 1, 0.25);
    const sl = add(Nk, rot(L, -RIG.shX, RIG.shY + P.shrug)), sr = add(Nk, rot(L, RIG.shX, RIG.shY + P.shrug));
    const [el, wl] = ik(sl, add(Nk, rot(L, P.lhx, P.lhy)), RIG.upper, RIG.fore, -1, -0.6), [er, wr] = ik(sr, add(Nk, rot(L, P.rhx, P.rhy)), RIG.upper, RIG.fore, 1, -0.6);
    const hc = add(Nk, rot(L, 0, RIG.headY + P.shrug * 0.25));
    return { P, L, up, H, N: Nk, hl, hr, kl, kr, al, ar, sl, sr, el, er, wl, wr, hc, ha: L + (P.tilt || 0) * D2R };
  }

  // ---------------- drawing (unit space, y up) ----------------
  const LIGHT = [-0.55, 0.83]; // key light from the upper left
  const FUR = ['rgb(255,255,255)', 'rgb(240,243,248)', 'rgb(220,226,237)', 'rgb(200,210,228)'];
  function ell(path, x, y, rx, ry, r = 0) { path.moveTo(x + rx * Math.cos(r), y + rx * Math.sin(r)); path.ellipse(x, y, rx, ry, r, 0, TAU); }
  function ellPts(x, y, rx, ry, r, n, out, skip, len = 1) {
    const c = Math.cos(r), s = Math.sin(r);
    for (let i = 0; i < n; i++) { const th = (i + 0.5) / n * TAU, lx = rx * Math.cos(th), ly = ry * Math.sin(th);
      const px = x + lx * c - ly * s, py = y + lx * s + ly * c; if (skip && skip(px, py)) continue;
      let nx = Math.cos(th) / rx, ny = Math.sin(th) / ry; const nl = Math.hypot(nx, ny); nx /= nl; ny /= nl; out.push([px, py, nx * c - ny * s, nx * s + ny * c, len]); }
    return out;
  }
  const inE = (x, y, e) => { const c = Math.cos(-e[4]), s = Math.sin(-e[4]), dx = x - e[0], dy = y - e[1], lx = dx * c - dy * s, ly = dx * s + dy * c; return (lx * lx) / (e[2] * e[2]) + (ly * ly) / (e[3] * e[3]) < 0.92; };
  function capsule(path, a, b, r0, r1, pts, len = 1) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    if (l < 0.05) { ell(path, a[0], a[1], Math.max(r0, r1), Math.max(r0, r1)); return; }
    const tx = dx / l, ty = dy / l, nx = -ty, ny = tx, an = Math.atan2(ny, nx);
    path.moveTo(a[0] + nx * r0, a[1] + ny * r0); path.lineTo(b[0] + nx * r1, b[1] + ny * r1);
    path.arc(b[0], b[1], r1, an, an - Math.PI, true); path.lineTo(a[0] - nx * r0, a[1] - ny * r0); path.arc(a[0], a[1], r0, an + Math.PI, an, true); path.closePath();
    if (pts) { const n = Math.max(3, Math.round(l / 1.1));
      for (let i = 0; i <= n; i++) { const u = i / n, r = r0 + (r1 - r0) * u, x = a[0] + dx * u, y = a[1] + dy * u; pts.push([x + nx * r, y + ny * r, nx, ny, len], [x - nx * r, y - ny * r, -nx, -ny, len]); }
      for (let i = 1; i < 6; i++) { const t2 = an - i / 6 * Math.PI; pts.push([b[0] + Math.cos(t2) * r1, b[1] + Math.sin(t2) * r1, Math.cos(t2), Math.sin(t2), len]); } }
  }
  /** linear shading across direction (ax,ay)->(bx,by) with half width w: shadow side -> lit side */
  function across(cx, a, b, w) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; let nx = -dy / l, ny = dx / l; if (nx * LIGHT[0] + ny * LIGHT[1] < 0) { nx = -nx; ny = -ny; }
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, g = cx.createLinearGradient(mx - nx * w, my - ny * w, mx + nx * w, my + ny * w);
    g.addColorStop(0, 'rgb(146,157,180)'); g.addColorStop(0.22, 'rgb(194,203,219)'); g.addColorStop(0.58, 'rgb(236,240,247)'); g.addColorStop(0.88, '#ffffff'); g.addColorStop(1, 'rgb(242,246,252)');
    return g;
  }
  function ball(cx, x, y, r, dark = 1) {
    const g = cx.createRadialGradient(x + LIGHT[0] * r * 0.42, y + LIGHT[1] * r * 0.42, r * 0.05, x, y, r * 1.12);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, 'rgb(242,245,250)'); g.addColorStop(0.78, dark > 0.5 ? 'rgb(208,215,229)' : 'rgb(222,228,238)'); g.addColorStop(1, 'rgb(156,167,190)');
    return g;
  }
  /** fur strands along outline points [x, y, nx, ny, lenScale] */
  let furSeed = 1; const frand = () => { furSeed = (furSeed * 16807) % 2147483647; return furSeed / 2147483647; };
  function fur(cx, pts, len, wdt, seed) {
    furSeed = seed; const P = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    len *= 0.62; const under = wdt < 0;  wdt = Math.abs(wdt);
    for (const [x, y, nx, ny, ls] of pts) {
      const li = nx * LIGHT[0] + ny * LIGHT[1], b = li > 0.35 ? 0 : li > -0.2 ? 1 : li > -0.7 ? 2 : 3, tx = -ny, ty = nx;
      for (let r = 0; r < 2; r++) {
        const L = len * ls * (under ? 0.7 + frand() * 0.9 : 0.35 + frand() * 0.5), j = (frand() - 0.5) * 1.2, o = (frand() - 0.5) * 1.6;
        const bx = x + tx * o, by = y + ty * o, x0 = bx - nx * L * 0.6, y0 = by - ny * L * 0.6, x1 = bx + (nx + tx * j) * L, y1 = by + (ny + ty * j) * L;
        P[b].moveTo(x0, y0); P[b].quadraticCurveTo(bx + nx * L * 0.35, by + ny * L * 0.35, x1, y1);
      }
    }
    cx.lineCap = 'round';
    for (let b = 0; b < 4; b++) { cx.strokeStyle = FUR[b];
      if (under) { cx.globalAlpha = 0.35; cx.lineWidth = wdt * 2.4; cx.stroke(P[b]); cx.globalAlpha = 0.85; cx.lineWidth = wdt * 1.1; cx.stroke(P[b]); }
      else { cx.globalAlpha = 0.3; cx.lineWidth = wdt * 1.2; cx.stroke(P[b]); } }
    cx.globalAlpha = 1;
  }
  /** soft inner fur texture: short low-alpha tufts inside an area */
  function tufts(cx, x, y, rx, ry, n, seed) {
    furSeed = seed; const p = new Path2D(), q = new Path2D();
    for (let i = 0; i < n; i++) { const a = frand() * TAU, r = Math.sqrt(frand()), px = x + Math.cos(a) * rx * r, py = y + Math.sin(a) * ry * r, d = frand() * TAU, l = 0.9 + frand() * 1.2;
      const P = (Math.cos(a) * LIGHT[0] + Math.sin(a) * LIGHT[1]) * r > 0 ? p : q; P.moveTo(px, py); P.quadraticCurveTo(px + Math.cos(d) * l, py + Math.sin(d) * l, px + Math.cos(d + 0.6) * l * 1.6, py + Math.sin(d + 0.6) * l * 1.6); }
    cx.lineCap = 'round'; cx.lineWidth = 0.7; cx.strokeStyle = 'rgba(255,255,255,0.22)'; cx.stroke(p); cx.lineWidth = 0.5; cx.strokeStyle = 'rgba(176,186,206,0.12)'; cx.stroke(q);
  }
  function rrect(path, x, y, w, h, r) { path.moveTo(x + r, y); path.arcTo(x + w, y, x + w, y + h, r); path.arcTo(x + w, y + h, x, y + h, r); path.arcTo(x, y + h, x, y, r); path.arcTo(x, y, x + w, y, r); path.closePath(); }

  function sneaker(cx, A, side, lift, seed) {
    const ax = A[0], y0 = A[1] - RIG.ankle, tilt = lift > 2.5 ? -side * Math.min(0.75, (lift - 2.5) * 0.08) : 0;
    cx.save(); cx.translate(ax, y0 + 2.6); cx.rotate(tilt); cx.translate(-ax, -(y0 + 2.6));
    const sole = new Path2D(); rrect(sole, ax - 7.2 + side * 0.7, y0, 14.4, 3, 1.3);
    const sg = cx.createLinearGradient(0, y0, 0, y0 + 3); sg.addColorStop(0, 'rgb(150,158,176)'); sg.addColorStop(0.45, 'rgb(212,218,228)'); sg.addColorStop(1, 'rgb(238,241,247)');
    cx.fillStyle = sg; cx.fill(sole); cx.strokeStyle = 'rgba(110,120,140,0.7)'; cx.lineWidth = 0.26; cx.stroke(sole); const sl = new Path2D(); sl.moveTo(ax - 6.6 + side * 0.7, y0 + 1.5); sl.lineTo(ax + 6.6 + side * 0.7, y0 + 1.5); cx.strokeStyle = 'rgba(150,158,176,0.6)'; cx.lineWidth = 0.2; cx.stroke(sl);
    const up = new Path2D(); ell(up, ax + side * 0.5, y0 + 6.2, 6.1, 4.0); ell(up, ax + side * 1.1, y0 + 4.3, 6.9, 2.3);
    cx.fillStyle = ball(cx, ax, y0 + 5.2, 7.2, 0); cx.fill(up); cx.strokeStyle = 'rgba(130,140,160,0.3)'; cx.lineWidth = 0.2; cx.stroke(up);
    const ln = new Path2D(); for (let i = 0; i < 3; i++) { const yy = y0 + 6.6 + i * 0.95, hw = 1.7 - i * 0.25; ln.moveTo(ax + side * 0.2 - hw, yy - 0.15); ln.lineTo(ax + side * 0.2 + hw, yy + 0.15); }
    ln.moveTo(ax - 5.4, y0 + 4.4); ln.quadraticCurveTo(ax + side * 0.8, y0 + 3.4, ax + 5.8, y0 + 4.6);
    cx.strokeStyle = 'rgba(140,150,170,0.75)'; cx.lineWidth = 0.32; cx.lineCap = 'round'; cx.stroke(ln);
    cx.restore();
  }
  function leg(cx, h, k, a, side, seed) {
    const dx = a[0] - k[0], dy = a[1] - k[1], l = Math.hypot(dx, dy) || 1, t = [dx / l, dy / l], e = [a[0] - t[0] * 5.4, a[1] - t[1] * 5.4];
    const p = new Path2D(), pts = []; capsule(p, h, k, 6.6, 6.0, pts, 0.8); capsule(p, k, e, 6.0, 5.2, pts, 0.8);
    fur(cx, pts, 0.95, -0.42, seed); cx.fillStyle = across(cx, h, e, 7); cx.fill(p); fur(cx, pts, 0.95, 0.42, seed + 1);
    // ribbed ankle cuff bunched on top of the sneaker
    const c = [a[0] - t[0] * 4.4, a[1] - t[1] * 4.4], an = Math.atan2(t[1], t[0]) + Math.PI / 2, cf = new Path2D(), cp = [];
    ell(cf, c[0], c[1], 5.7, 2.9, an); ellPts(c[0], c[1], 5.7, 2.9, an, 22, cp, null, 0.45);
    fur(cx, cp, 1, -0.3, seed + 2); cx.fillStyle = ball(cx, c[0], c[1] + 1, 6.4); cx.fill(cf);
    const rb = new Path2D(); for (let i = -2; i <= 2; i++) { const o = i * 2; rb.moveTo(c[0] + Math.cos(an) * o - t[0] * 2.2, c[1] + Math.sin(an) * o - t[1] * 2.2); rb.lineTo(c[0] + Math.cos(an) * o * 1.05 + t[0] * 2.4, c[1] + Math.sin(an) * o * 1.05 + t[1] * 2.4); }
    cx.strokeStyle = 'rgba(160,170,190,0.45)'; cx.lineWidth = 0.25; cx.stroke(rb);
    // knee fold
    const kf = new Path2D(); kf.moveTo(k[0] - 2.4, k[1] + 0.6); kf.quadraticCurveTo(k[0], k[1] - 0.6, k[0] + 2.4, k[1] + 0.6); cx.strokeStyle = 'rgba(150,160,182,0.35)'; cx.lineWidth = 0.35; cx.stroke(kf);
  }
  function arm(cx, s0, e, w, side, point, kiss, seed) {
    const dx = w[0] - e[0], dy = w[1] - e[1], l = Math.hypot(dx, dy) || 1, t = [dx / l, dy / l], wr = [w[0] - t[0] * 3.3, w[1] - t[1] * 3.3];
    // soft contact shadow on the body behind
    const sh = new Path2D(); capsule(sh, s0, e, 5.6, 5, null); capsule(sh, e, wr, 5, 4.6, null);
    cx.save(); cx.translate(0.9, -1.1); cx.fillStyle = 'rgba(80,92,120,0.16)'; cx.fill(sh); cx.restore();
    const p = new Path2D(), pts = []; capsule(p, s0, e, 5.4, 4.8, pts, 0.8); capsule(p, e, wr, 4.8, 4.3, pts, 0.8);
    fur(cx, pts, 0.95, -0.4, seed); cx.fillStyle = across(cx, s0, wr, 5.6); cx.fill(p); fur(cx, pts, 0.95, 0.4, seed + 1);
    const cf = new Path2D(), c0 = [wr[0] - t[0] * 1.8, wr[1] - t[1] * 1.8]; capsule(cf, c0, wr, 4.7, 4.7); cx.fillStyle = across(cx, c0, wr, 5); cx.fill(cf);
    const rb = new Path2D(); for (let i = -2; i <= 2; i++) { const o = i * 1.6; rb.moveTo(c0[0] - t[1] * o, c0[1] + t[0] * o); rb.lineTo(wr[0] - t[1] * o, wr[1] + t[0] * o); }
    cx.strokeStyle = 'rgba(160,170,190,0.45)'; cx.lineWidth = 0.22; cx.stroke(rb);
    // paw
    const pr = kiss > 0.5 ? 3.9 : 4.3, pw = new Path2D(), pp = []; ell(pw, w[0], w[1], pr, pr * 1.06); ellPts(w[0], w[1], pr, pr * 1.06, 0, 26, pp, null, 0.7);
    if (point > 0.5) { const f0 = [w[0] + t[0] * 2.5, w[1] + t[1] * 2.5], f1 = [w[0] + t[0] * 7.2 + side * 0.6, w[1] + t[1] * 7.2 + 0.8]; capsule(pw, f0, f1, 1.5, 1.3, null); }
    fur(cx, pp, 0.9, -0.34, seed + 7); cx.fillStyle = ball(cx, w[0], w[1], pr * 1.1); cx.fill(pw); fur(cx, pp, 0.9, 0.34, seed + 8);
    const cr = new Path2D(), ang = Math.atan2(t[1], t[0]);
    for (const o of [-0.45, 0, 0.45]) { const a2 = ang + o; cr.moveTo(w[0] + Math.cos(a2) * pr * 0.45, w[1] + Math.sin(a2) * pr * 0.45); cr.lineTo(w[0] + Math.cos(a2) * pr * 0.98, w[1] + Math.sin(a2) * pr * 0.98); }
    cx.strokeStyle = 'rgba(150,160,182,0.6)'; cx.lineWidth = 0.3; cx.lineCap = 'round'; cx.stroke(cr);
  }
  function chain(cx, R) {
    const L = R.L, A = add(R.N, rot(L, -8.8, -0.8)), C = add(R.N, rot(L, 0, -18)), B = add(R.N, rot(L, 8.8, -0.8)), n = 22;
    const base = new Path2D(), dark = new Path2D(), hi = new Path2D();
    for (let i = 0; i <= n; i++) { const u = i / n, x = (1 - u) * (1 - u) * A[0] + 2 * u * (1 - u) * C[0] + u * u * B[0], y = (1 - u) * (1 - u) * A[1] + 2 * u * (1 - u) * C[1] + u * u * B[1];
      const tx = 2 * (1 - u) * (C[0] - A[0]) + 2 * u * (B[0] - C[0]), ty = 2 * (1 - u) * (C[1] - A[1]) + 2 * u * (B[1] - C[1]), an = Math.atan2(ty, tx), flat = i & 1;
      ell(base, x, y, 1.6, flat ? 0.55 : 1.05, an); if (!flat) ell(dark, x, y, 0.75, 0.38, an); ell(hi, x - 0.3, y + 0.35, 0.6, 0.22, an); }
    cx.fillStyle = 'rgba(70,76,92,0.35)'; cx.save(); cx.translate(0.3, -0.5); cx.fill(base); cx.restore();
    const g = cx.createLinearGradient(A[0], A[1] + 2, B[0], B[1] - 12); g.addColorStop(0, 'rgb(214,219,229)'); g.addColorStop(0.5, 'rgb(160,167,182)'); g.addColorStop(1, 'rgb(205,210,222)');
    cx.fillStyle = g; cx.fill(base); cx.strokeStyle = 'rgba(80,86,102,0.8)'; cx.lineWidth = 0.18; cx.stroke(base);
    cx.fillStyle = 'rgba(70,74,88,0.85)'; cx.fill(dark); cx.fillStyle = 'rgba(255,255,255,0.9)'; cx.fill(hi);
  }
  function torso(cx, R, seed) {
    const L = R.L, up = R.up, B = add(R.H, [up[0] * 10.5, up[1] * 10.5]), C = add(R.N, [-up[0] * 4.2, -up[1] * 4.2]);
    const E = [[B[0], B[1], 13.6, 14.6, -L], [C[0], C[1], 13.4, 8.2, -L]], p = new Path2D(), pts = [];
    for (const e of E) ell(p, ...e);
    ellPts(...E[0], 64, pts, (x, y) => inE(x, y, E[1])); for (const q of pts) if (q[2] * up[0] + q[3] * up[1] < -0.4) q[4] = 0.35; ellPts(...E[1], 44, pts, (x, y) => inE(x, y, E[0]));
    fur(cx, pts, 1.5, -0.45, seed); cx.fillStyle = ball(cx, B[0] + up[0] * 3, B[1] + up[1] * 3, 19); cx.fill(p);
    cx.save(); cx.clip(p);
    // head shadow on the chest + hem band
    const hs = cx.createRadialGradient(R.N[0], R.N[1] + 1, 1, R.N[0], R.N[1] - 2, 16); hs.addColorStop(0, 'rgba(96,108,138,0.55)'); hs.addColorStop(1, 'rgba(96,108,138,0)'); cx.fillStyle = hs; cx.fillRect(R.N[0] - 20, R.N[1] - 20, 40, 30);
    const hem = add(R.H, [up[0] * -2, up[1] * -2]), hb = new Path2D(); ell(hb, hem[0], hem[1], 14.5, 4.2, -L); cx.fillStyle = 'rgba(170,180,200,0.22)'; cx.fill(hb);
    const rb = new Path2D(); for (let i = -6; i <= 6; i++) { const q = add(hem, rot(L, i * 2.1, 4)); rb.moveTo(q[0], q[1]); const q2 = add(hem, rot(L, i * 2.15, 1.2)); rb.lineTo(q2[0], q2[1]); }
    cx.strokeStyle = 'rgba(150,160,182,0.32)'; cx.lineWidth = 0.24; cx.stroke(rb);
        cx.restore();
    fur(cx, pts, 1.5, 0.45, seed + 1);
  }
  function pelvis(cx, R, seed) {
    const p = new Path2D(), pts = [], c = add(R.H, [-R.up[0], -R.up[1]]); ell(p, c[0], c[1], 12.6, 7.6, -R.L * 0.35); ellPts(c[0], c[1], 12.6, 7.6, -R.L * 0.35, 36, pts, (x, y) => y > c[1], 0.55);
    fur(cx, pts, 1.2, -0.4, seed); cx.fillStyle = ball(cx, c[0], c[1] + 2, 14); cx.fill(p); fur(cx, pts, 1.2, 0.4, seed + 1);
    const cr = new Path2D(); cr.moveTo(c[0], c[1] - 1); cr.quadraticCurveTo(c[0] + 0.3, c[1] - 4, c[0], c[1] - 6.4); cx.strokeStyle = 'rgba(150,160,182,0.4)'; cx.lineWidth = 0.35; cx.stroke(cr);
  }
  function head(cx, R, P, seed) {
    cx.save(); cx.translate(R.hc[0], R.hc[1]); cx.rotate(-R.ha);
    const lk = clamp(P.look || 0, -1, 1) * 3.6;
    // ears
    for (const sd of [-1, 1]) {
      const e = new Path2D(), ob = [sd * 17, 6.5], ib = [sd * 4, 13.8], tip = [sd * 14.8 + lk * 0.3, 27.8];
      e.moveTo(ob[0], ob[1]); e.quadraticCurveTo(sd * 18.6, 19, tip[0], tip[1]); e.quadraticCurveTo(sd * 8.6, 23, ib[0], ib[1]); e.closePath();
      cx.fillStyle = ball(cx, sd * 11, 16, 13); cx.fill(e);
      const i = new Path2D(); i.moveTo(sd * 13.6, 10); i.quadraticCurveTo(sd * 15.3, 19, sd * 14.4 + lk * 0.3, 24.4); i.quadraticCurveTo(sd * 9.6, 20.4, sd * 6.8, 14); i.closePath();
      const g = cx.createLinearGradient(sd * 13, 24, sd * 9, 11); g.addColorStop(0, 'rgb(236,128,140)'); g.addColorStop(0.6, 'rgb(244,160,170)'); g.addColorStop(1, 'rgb(250,206,212)');
      cx.fillStyle = g; cx.fill(i);
      const ep = []; for (let k = 0; k <= 12; k++) { const u = k / 12, x = (1 - u) * (1 - u) * ob[0] + 2 * u * (1 - u) * sd * 18.6 + u * u * tip[0], y = (1 - u) * (1 - u) * ob[1] + 2 * u * (1 - u) * 19 + u * u * tip[1]; ep.push([x, y, sd * 0.95, 0.3, 0.55]); }
      for (let k = 0; k <= 8; k++) { const u = k / 8, x = (1 - u) * (1 - u) * sd * 13.6 + 2 * u * (1 - u) * sd * 9 + u * u * sd * 7.6, y = (1 - u) * (1 - u) * 10.5 + 2 * u * (1 - u) * 17 + u * u * 15; ep.push([x, y, sd * 0.8, -0.4, 0.75]); }
      fur(cx, ep, 1.3, 0.36, seed + (sd > 0 ? 11 : 13));
    }
    // fluffy head: main dome + cheek fluff + crown
    const E = [[0, 0.6, 19.6, 16.8, 0], [-12, -5.2, 9.8, 8.6, 0.25], [12, -5.2, 9.8, 8.6, -0.25], [0, 8.5, 14.5, 9.5, 0]], p = new Path2D(), pts = [];
    for (const e of E) ell(p, ...e);
    E.forEach((e, k) => ellPts(...e, k ? 38 : 84, pts, (x, y) => E.some((o, j) => j !== k && inE(x, y, o)), k === 1 || k === 2 ? 1.45 : 1));
    fur(cx, pts, 2.1, -0.5, seed); cx.fillStyle = ball(cx, -1, 2, 22); cx.fill(p);
    cx.save(); cx.clip(p);
    tufts(cx, 0, 1, 17, 14, 50, seed + 5);
    const mz = cx.createRadialGradient(lk, -6, 0.5, lk, -6, 9); mz.addColorStop(0, 'rgba(255,255,255,0.95)'); mz.addColorStop(1, 'rgba(255,255,255,0)'); cx.fillStyle = mz; cx.fillRect(lk - 10, -16, 20, 20);
    cx.restore();
    fur(cx, pts, 2.1, 0.5, seed + 1);
    // sunglasses
    const gl = new Path2D(), gy = -1.6, gw = 8.4, gh = 4.3;
    for (const sd of [-1, 1]) rrect(gl, lk + sd * 5.7 - gw / 2, gy - gh / 2, gw, gh, 1.5);
    const fr = new Path2D(); fr.moveTo(lk - 1.6, gy + 0.9); fr.quadraticCurveTo(lk, gy + 1.9, lk + 1.6, gy + 0.9);
    fr.moveTo(lk - 9.8, gy + 1.2); fr.lineTo(-15.2 + lk * 0.5, gy + 2); fr.moveTo(lk + 9.8, gy + 1.2); fr.lineTo(15.2 + lk * 0.5, gy + 2);
    cx.strokeStyle = 'rgba(40,42,50,0.9)'; cx.lineWidth = 0.55; cx.stroke(fr);
    cx.fillStyle = 'rgba(60,70,95,0.25)'; cx.save(); cx.translate(0.3, -0.6); cx.fill(gl); cx.restore();
    const gg = cx.createLinearGradient(0, gy + gh / 2, 0, gy - gh / 2); gg.addColorStop(0, 'rgb(46,50,62)'); gg.addColorStop(0.5, 'rgb(12,13,18)'); gg.addColorStop(1, 'rgb(4,4,6)');
    cx.fillStyle = gg; cx.fill(gl); cx.strokeStyle = 'rgb(18,18,22)'; cx.lineWidth = 0.35; cx.stroke(gl);
    const sh = new Path2D(); for (const sd of [-1, 1]) { const x = lk + sd * 5.7 - 2.2; sh.moveTo(x - 1.2, gy + 1.2); sh.lineTo(x + 0.6, gy + 1.5); }
    cx.strokeStyle = 'rgba(255,255,255,0.75)'; cx.lineWidth = 0.45; cx.lineCap = 'round'; cx.stroke(sh);
    // nose + mouth
    const nx = lk * 1.15, ny = -5.4, n = new Path2D(); n.moveTo(nx - 1.9, ny + 0.9); n.quadraticCurveTo(nx, ny + 1.7, nx + 1.9, ny + 0.9); n.quadraticCurveTo(nx + 0.6, ny - 1.4, nx, ny - 1.6); n.quadraticCurveTo(nx - 0.6, ny - 1.4, nx - 1.9, ny + 0.9); n.closePath();
    cx.fillStyle = 'rgb(20,20,26)'; cx.fill(n); cx.fillStyle = 'rgba(255,255,255,0.6)'; cx.beginPath(); cx.ellipse(nx - 0.5, ny + 0.6, 0.55, 0.3, 0, 0, TAU); cx.fill();
    const m = clamp(P.mouth || 0, 0, 1);
    if (m > 0.3 && !(P.kiss > 0.5)) {
      const mo = new Path2D(), oy = ny - 3.4, rw = 2.4 + m * 1.4, rh = 1.2 + m * 2.2;
      mo.moveTo(nx - rw, oy + 0.4); mo.quadraticCurveTo(nx, oy + 0.9, nx + rw, oy + 0.4); mo.quadraticCurveTo(nx + rw * 0.8, oy - rh, nx, oy - rh); mo.quadraticCurveTo(nx - rw * 0.8, oy - rh, nx - rw, oy + 0.4); mo.closePath();
      cx.fillStyle = 'rgb(58,26,36)'; cx.fill(mo); cx.save(); cx.clip(mo); cx.fillStyle = 'rgb(232,110,128)'; cx.beginPath(); cx.ellipse(nx, oy - rh, rw * 0.7, rh * 0.6, 0, 0, TAU); cx.fill(); cx.restore();
    }
    const ml = new Path2D(); ml.moveTo(nx, ny - 1.6); ml.lineTo(nx, ny - 2.8); ml.quadraticCurveTo(nx - 1.4, ny - 4.2, nx - 3.2, ny - 3.1); ml.moveTo(nx, ny - 2.8); ml.quadraticCurveTo(nx + 1.4, ny - 4.2, nx + 3.2, ny - 3.1);
    cx.strokeStyle = 'rgba(48,44,52,0.85)'; cx.lineWidth = 0.42; cx.stroke(ml);
    cx.restore();
  }
  /** draws the cat in unit space (y up, floor y = 0) on cx (transform already set) */
  DC.drawCat = function (cx, P, seed = 1) {
    const R = DC.rig(P), sq = P.sq || 0;
    cx.save(); cx.scale(1 + sq * 0.6, 1 - sq); cx.lineJoin = 'round';
    const lf = P.lfy > P.rfy + 1, rf = P.rfy > P.lfy + 1; // a lifted leg is drawn in front
    const legs = [[R.hl, R.kl, R.al, -1, P.lfy], [R.hr, R.kr, R.ar, 1, P.rfy]]; if (lf) legs.reverse();
    // contact shadow between the feet (only on the floor)
    for (const [, , a, sd, lift] of legs) sneaker(cx, a, sd, lift, seed);
    for (const [h, k, a, sd] of legs) leg(cx, h, k, a, sd, seed + 20 + sd);
    pelvis(cx, R, seed + 30);
    torso(cx, R, seed + 40);
    chain(cx, R);
    const arms = [[R.sl, R.el, R.wl, -1, P.lp, 0, P.lhx, P.lhy], [R.sr, R.er, R.wr, 1, P.rp, P.kiss, P.rhx, P.rhy]];
    const over = (a) => a[7] > 4 && Math.abs(a[6]) < 15; // paw at the face -> in front of the head
    for (const a of arms) if (!over(a)) arm(cx, a[0], a[1], a[2], a[3], a[4], a[5], seed + 50 + a[3]);
    head(cx, R, P, seed + 60);
    for (const a of arms) if (over(a)) arm(cx, a[0], a[1], a[2], a[3], a[4], a[5], seed + 50 + a[3]);
    cx.restore();
    return R;
  };

  // ---------------- compositing: rim light, reflection, floor ----------------
  const cvs = {};
  const scratch = (k, w, h) => { let c = cvs[k]; if (!c) { c = cvs[k] = document.createElement('canvas'); c.ctx = c.getContext('2d'); } if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return c; };
  const BOX = { l: 52, r: 52, t: 112, b: 4 }; // unit box around the cat (x from centre, y above / below the floor)
  /** paint the cat at floor point (x, y) px, s px per unit. o: { dpr, lite, rim (0..1), reflect (alpha), floor (alpha), line (0..1 glow), seed } */
  DC.paint = function (ctx, P, x, y, s, o = {}) {
    const dpr = o.dpr || 1, W = Math.ceil((BOX.l + BOX.r) * s * dpr), H = Math.ceil((BOX.t + BOX.b) * s * dpr), k = s * dpr;
    const A = scratch('cat', W, H), a = A.ctx;
    a.setTransform(1, 0, 0, 1, 0, 0); a.globalCompositeOperation = 'source-over'; a.globalAlpha = 1; a.filter = 'none'; a.clearRect(0, 0, W, H);
    a.setTransform(k, 0, 0, -k, BOX.l * k, BOX.t * k);
    DC.drawCat(a, P, o.seed || 1);
    a.setTransform(1, 0, 0, 1, 0, 0);
    if (!o.lite) { // cool back rim light on the right / top edges (the clip's blue-white edge light)
      const B = scratch('rim', W, H), b = B.ctx, off = Math.max(2, 1.1 * k);
      b.setTransform(1, 0, 0, 1, 0, 0); b.globalCompositeOperation = 'source-over'; b.clearRect(0, 0, W, H); b.drawImage(A, 0, 0);
      b.globalCompositeOperation = 'destination-out'; b.drawImage(A, -off, off * 0.7);
      b.globalCompositeOperation = 'source-in'; b.fillStyle = 'rgb(196,224,255)'; b.fillRect(0, 0, W, H);
      a.globalCompositeOperation = 'source-atop'; a.filter = `blur(${(0.5 * k).toFixed(1)}px)`; a.globalAlpha = 0.85 * (o.rim ?? 1); a.drawImage(B, 0, 0); a.filter = 'none'; a.globalAlpha = 1; a.globalCompositeOperation = 'source-over';
    }
    DC.composite(ctx, A, x, y, s, o);
  };
  /** the cat canvas size (device px) for scale s: the 2D painter and the 3D renderer share it */
  DC.box = (s, dpr = 1) => ({ W: Math.ceil((BOX.l + BOX.r) * s * dpr), H: Math.ceil((BOX.t + BOX.b) * s * dpr), BOX });
  /** composite a rendered cat canvas A (device px, DC.box layout, transparent) at floor point (x, y): floor patch, horizon line,
      faded mirror reflection, then the cat itself. No blurred glow copy around the cat, so the edge stays clean on transparency. */
  DC.composite = function (ctx, A, x, y, s, o = {}) {
    const dpr = o.dpr || 1, W = A.width, H = A.height, k = s * dpr;
    const x0 = x - BOX.l * s, y0 = y - BOX.t * s, w = W / dpr, h = H / dpr, fl = o.floor ?? 1;
    ctx.save();
    if (fl > 0) { // small glossy floor patch, fading out (the rest of the scene stays transparent)
      const fg = ctx.createRadialGradient(x, y + 2 * s, 0, x, y + 2 * s, 62 * s); fg.addColorStop(0, `rgba(6,9,16,${0.82 * fl})`); fg.addColorStop(0.55, `rgba(6,9,16,${0.5 * fl})`); fg.addColorStop(1, 'rgba(6,9,16,0)');
      ctx.save(); ctx.translate(x, y + 2 * s); ctx.scale(1, 0.32); ctx.translate(-x, -(y + 2 * s)); ctx.fillStyle = fg; ctx.fillRect(x - 64 * s, y - 60 * s, 128 * s, 130 * s); ctx.restore();
      const lg = ctx.createLinearGradient(x - 64 * s, 0, x + 64 * s, 0), la = (0.45 + 0.4 * (o.line || 0)) * fl;
      lg.addColorStop(0, 'rgba(190,220,255,0)'); lg.addColorStop(0.5, `rgba(214,232,255,${la})`); lg.addColorStop(1, 'rgba(190,220,255,0)');
      ctx.fillStyle = lg; ctx.fillRect(x - 64 * s, y - 0.9 * s, 128 * s, Math.max(1.2, 0.3 * s));
      ctx.globalAlpha = 0.35 * fl; ctx.fillRect(x - 64 * s, y - 2.2 * s, 128 * s, 2.6 * s); ctx.globalAlpha = 1;
      const cs = ctx.createRadialGradient(x, y, 0, x, y, 24 * s); cs.addColorStop(0, `rgba(0,0,4,${0.55 * fl})`); cs.addColorStop(1, 'rgba(0,0,4,0)');
      ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.13); ctx.translate(-x, -y); ctx.fillStyle = cs; ctx.fillRect(x - 26 * s, y - 26 * s, 52 * s, 52 * s); ctx.restore();
    }
    if ((o.reflect ?? 0.4) > 0) { // mirror image of the cat in the glossy floor, fading with depth
      const F = Math.round((o.fade || 26) * k), Rf = scratch('refl', W, Math.max(1, F)), r = Rf.ctx, fy = BOX.t * k;
      r.setTransform(1, 0, 0, 1, 0, 0); r.globalCompositeOperation = 'source-over'; r.clearRect(0, 0, W, F);
      r.setTransform(1, 0, 0, -1, 0, fy); r.drawImage(A, 0, 0); r.setTransform(1, 0, 0, 1, 0, 0);
      const g = r.createLinearGradient(0, 0, 0, F); g.addColorStop(0, 'rgba(0,0,0,0.62)'); g.addColorStop(0.45, 'rgba(0,0,0,0.22)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      r.globalCompositeOperation = 'destination-in'; r.fillStyle = g; r.fillRect(0, 0, W, F); r.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = o.reflect ?? 0.4; if (!o.lite) ctx.filter = `blur(${(0.25 * s).toFixed(1)}px)`; ctx.drawImage(Rf, 0, 0, W, F, x0, y, w, F / dpr); ctx.filter = 'none'; ctx.globalAlpha = 1;
    }
    ctx.drawImage(A, 0, 0, W, H, x0, y0, w, h);
    ctx.restore();
  };
})();
