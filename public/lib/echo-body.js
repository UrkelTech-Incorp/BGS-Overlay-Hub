/* EchoBody: luminous, volumetric human bodies for the Time Echo II dancers (36 Echo Hologram, 37 Echo Line Dancer,
   38 Echo Lightning). Plain canvas 2D, no dependencies.

   EchoBody.build(pose2d, s, look) turns the 26 projected mocap joints of an EchoDance dancer (px, with .facing / .front /
   .nearLeft from the projection) into a real body: one union mask (torso with trapezius / chest / bust / waist / hips /
   glutes, neck, a head with skull + jaw + face profile, hair, muscle-profiled arms and legs, hands with palm + four
   fingers + thumb, bare feet or shoes), plus line art for the face, anatomy (collarbones, pecs or bust, abs, knees, ...)
   or clothing (collar, lapels, zip, hem, pocket, cuffs, elbow / knee folds, pant seams, laces), hair strands, and the
   outlines of the near limbs so an arm in front of the body still reads.
     look = { build: 'male'|'female', clothes: 'jacket'|null, hair: 'short'|'pony'|'long', feet: 'bare'|'shoes', swing: [dx, dy] }
   Every part is wound the same way, so the union fills with the non-zero rule without seams.

   EchoBody.paint(ctx, body, style) lights it: soft outer glow, the body interior (gradient, optional scan stripes),
   rim light from the silhouette (blurred-mask difference, offset toward a key light so one side is lit and the form
   reads round), then the line art. style.occlude erases what is behind the body first (ghosts, beams) so the current
   pose stays clean; style.alpha fades a whole ghost at once.
     style = { glow: [css, blurPx, alpha], body: [cssTop, cssBottom], stripes: CanvasPattern|null, stripeA,
               rims: [[css, blurPx, shiftPx], ...], light: [lx, ly], lines: [css, lw], contour: [css, lw],
               occlude, alpha, blend } */
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  const EB = (window.EchoBody = {});
  const sm = (t) => t * t * (3 - 2 * t);
  const area = (q) => { let a = 0; for (let i = 0, n = q.length; i < n; i++) { const p = q[i], r = q[(i + 1) % n]; a += p[0] * r[1] - r[0] * p[1]; } return a / 2; };
  function smoothClosed(path, q) {
    const n = q.length; path.moveTo(q[0][0], q[0][1]);
    for (let i = 0; i < n; i++) {
      const p0 = q[(i - 1 + n) % n], p1 = q[i], p2 = q[(i + 1) % n], p3 = q[(i + 2) % n];
      path.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
    }
    path.closePath();
  }
  /** add a closed outline to a path, always counter-clockwise (so overlapping parts union under non-zero) */
  function addPoly(path, pts, smooth) {
    const q = area(pts) < 0 ? pts.slice().reverse() : pts;
    if (smooth) smoothClosed(path, q); else { path.moveTo(q[0][0], q[0][1]); for (let i = 1; i < q.length; i++) path.lineTo(q[i][0], q[i][1]); path.closePath(); }
    return q;
  }
  const pw = (prof, u) => { for (let i = 1; i < prof.length; i++) if (u <= prof[i][0]) { const a = prof[i - 1], b = prof[i], t = (u - a[0]) / ((b[0] - a[0]) || 1); return a[1] + (b[1] - a[1]) * sm(t); } return prof[prof.length - 1][1]; };
  /** tapered capsule A->B. prof = [[u, halfWidth], ...] (px). bias(u) -> [extraLeft, extraRight] for muscle bulges */
  function seg(ax, ay, bx, by, prof, bias) {
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    if (len < 0.8) { const r = Math.max(prof[0][1], prof[prof.length - 1][1]), c = []; for (let k = 0; k < 12; k++) c.push([ax + Math.cos(k / 12 * TAU) * r, ay + Math.sin(k / 12 * TAU) * r]); return { pts: c, L: c, R: c, tx: 1, ty: 0, nx: 0, ny: 1, len: 0, cyl: null, c: [ax, ay], at: () => [ax, ay] }; }
    const tx = dx / len, ty = dy / len, nx = -ty, ny = tx, N = 10, L = [], R = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, w = pw(prof, u), b = bias ? bias(u) : null, wl = w + (b ? b[0] : 0), wr = w + (b ? b[1] : 0), x = ax + dx * u, y = ay + dy * u;
      L.push([x + nx * wl, y + ny * wl]); R.push([x - nx * wr, y - ny * wr]);
    }
    const an = Math.atan2(ny, nx), r1 = pw(prof, 1), r0 = pw(prof, 0), cap1 = [], cap0 = [];
    for (let k = 1; k < 6; k++) { const a = an - k * Math.PI / 6; cap1.push([bx + Math.cos(a) * r1, by + Math.sin(a) * r1]); }
    for (let k = 1; k < 6; k++) { const a = an + Math.PI - k * Math.PI / 6; cap0.push([ax + Math.cos(a) * r0, ay + Math.sin(a) * r0]); }
    const pts = L.concat(cap1, R.slice().reverse(), cap0);
    return { pts, L, R, tx, ty, nx, ny, len, cyl: [ax, ay, bx, by, Math.max(prof[0][1], ...prof.map((q) => q[1]))], at: (u, side) => { const i = Math.max(0, Math.min(N, Math.round(u * N))); return side > 0 ? L[i] : side < 0 ? R[i] : [(L[i][0] + R[i][0]) / 2, (L[i][1] + R[i][1]) / 2]; } };
  }
  const mv = (P, a) => P.moveTo(a[0], a[1]), ln = (P, a) => P.lineTo(a[0], a[1]), qd = (P, c, a) => P.quadraticCurveTo(c[0], c[1], a[0], a[1]);
  const curve = (P, a, c, b) => { mv(P, a); qd(P, c, b); };
  const BUILD = {
    //        shoulder  hips  waist  chest  neck  bust  glute  arm   leg   chestDepth hipDepth
    male:   { delt: 52, hip: 70, waist: 0.82, chest: 0.97, neck: 56, bust: 16, glute: 24, arm: 1, leg: 1, cd: 116, hd: 104 },
    female: { delt: 40, hip: 90, waist: 0.66, chest: 0.9, neck: 44, bust: 36, glute: 38, arm: 0.84, leg: 0.98, cd: 106, hd: 118 }
  };
  EB.BUILD = BUILD;

  EB.build = function (p, s, o = {}) {
    const B = BUILD[o.build] || BUILD.male, jk = o.clothes === 'jacket', fem = o.build === 'female', shoes = o.feet ? o.feet === 'shoes' : jk;
    const f = p.facing || 0, af = Math.min(1, Math.abs(f)), front = p.front !== false, fsx = f >= 0 ? 1 : -1;
    const X = (j) => p[j * 2], Y = (j) => p[j * 2 + 1], S = (mm) => mm * s;
    const U = new Path2D(), lines = new Path2D(), fine = new Path2D(), outlines = [], near = [], roots = [];
    const nearL = !!p.nearLeft;
    const nearP = new Path2D(); near.push(nearP);
    const major = [], items = [], add = (pts, smooth, nearPart, minor, meta) => { const q = addPoly(U, pts, smooth); outlines.push(q); if (!minor) major.push(q);
      if (nearPart) addPoly(nearP, pts, smooth); if (meta) { const pp = new Path2D(); addPoly(pp, pts, smooth); items.push(Object.assign({ path: pp, minor: !!minor }, meta)); } return q; };
    const cyl = (sg2, mat, g) => ({ mat, g, cyl: sg2.cyl, c: sg2.c, R: sg2.cyl ? null : S(40) });
    const sideLines = (sg2) => { for (const l of [sg2.L, sg2.R]) { mv(nearP, l[0]); for (let i = 1; i < l.length; i++) ln(nearP, l[i]); } };
    // ---------- torso frame ----------
    const c1x = (X(17) + X(22)) / 2, c1y = (Y(17) + Y(22)) / 2, c4x = (X(1) + X(5)) / 2, c4y = (Y(1) + Y(5)) / 2;
    let ux = c1x - c4x, uy = c1y - c4y; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
    const nx = -uy, ny = ux;
    const sh = (X(17) - X(22)) * nx + (Y(17) - Y(22)) * ny, hp = (X(1) - X(5)) * nx + (Y(1) - Y(5)) * ny, sg = sh >= 0 ? 1 : -1;
    const cl = jk ? 16 : 0;
    const hs = Math.max(Math.abs(sh) / 2 + S(B.delt + cl), S(B.cd + cl)), hh = Math.max(Math.abs(hp) / 2 + S(B.hip + cl * 0.6), S(B.hd + cl * 0.6));
    const lat = (side, w) => [nx * sg * side * w, ny * sg * side * w];
    const fs = Math.sign(fsx * nx * sg) || 1; // lateral side that is the body's front on screen
    const at = (t) => [c1x + (c4x - c1x) * t, c1y + (c4y - c1y) * t];
    const P = (t, side, w) => { const a = at(t), l = lat(side, w); return [a[0] + l[0], a[1] + l[1]]; };
    const fr = (side, mm) => (side === fs ? S(mm) * af : 0), bk = (side, mm) => (side === -fs ? S(mm) * af : 0);
    const nb = S(B.neck + (jk ? 6 : 0)), wst = Math.min(hs, hh) * B.waist + S(cl * 0.8);
    const half = (side) => [
      P(-0.17, side, nb * 0.92), P(-0.1, side, nb + (hs - nb) * 0.45), P(-0.03, side, hs * 0.95 + bk(side, 6)), P(0.1, side, hs * 1.0 + bk(side, 10)),
      P(0.25, side, hs * 0.9 + fr(side, B.bust * 0.7) + bk(side, 12)), P(0.4, side, hs * 0.86 * B.chest + fr(side, B.bust) + bk(side, 6)),
      P(0.64, side, wst + fr(side, jk ? 8 : 2)), P(0.84, side, hh * 0.95 + bk(side, B.glute * 0.4)), P(1.0, side, hh + bk(side, B.glute)),
      P(jk ? 1.2 : 1.13, side, hh * (jk ? 1.0 : 0.88) + bk(side, B.glute * 0.7))];
    const crotch = at(jk ? 1.24 : 1.2);
    add(half(1).concat([crotch], half(-1).reverse()), true, false, false, { mat: jk ? 'jacket' : 'skin', g: 1, c: at(0.45), R: Math.max(hs, ul * 0.75) });
    // ---------- neck + head ----------
    let hx = X(15) - X(14), hy = Y(15) - Y(14); const hl = Math.hypot(hx, hy) || 1; hx /= hl; hy /= hl;
    const hb = S(fem ? 118 : 124), ha = S((fem ? 76 : 82) + 22 * af), hcx = X(14) + (X(15) - X(14)) * 0.5, hcy = Y(14) + (Y(15) - Y(14)) * 0.5;
    const nk = seg(c1x - ux * S(10), c1y - uy * S(10), hcx - hx * hb * 0.55, hcy - hy * hb * 0.55, [[0, nb * 1.05], [0.6, nb * 0.86], [1, nb * 0.84]]);
    add(nk.pts, true, false, false, cyl(nk, 'skin', 0.95));
    const sx = fsx * -hy, sy = fsx * hx; // head forward axis
    const H2 = (lu, lv) => [hcx + sx * lu + hx * lv, hcy + sy * lu + hy * lv];
    const gs = (t, c, w) => Math.exp(-((t - c) * (t - c)) / (2 * w * w));
    const head = [];
    for (let i = 0; i < 44; i++) {
      const t = i / 44 * TAU - Math.PI, ct = Math.cos(t), st = Math.sin(t);
      // skull (round top), jaw narrowing to the chin; the face side gets brow, nose, lips, chin when seen side-on
      let lu = ha * ct * (st < 0 ? 0.8 + 0.2 * (1 + st) : 1), lv = hb * st * (st < 0 ? 1.04 : 1);
      if (ct > 0) lu += ha * af * (0.22 * gs(t, -0.12, 0.1) + 0.08 * gs(t, 0.3, 0.12) - 0.07 * gs(t, -0.42, 0.07) + 0.07 * gs(t, -0.58, 0.08) + 0.1 * gs(t, -0.98, 0.14));
      else lu -= ha * 0.08 * af * gs(Math.abs(t), 2.4, 0.4);
      head.push(H2(lu, lv));
    }
    add(head, false, false, false, { mat: 'skin', g: 1.3, c: [hcx, hcy], R: hb });
    // ---------- hair ----------
    const sw = o.swing || [0, 0], hairOut = [];
    const hr = o.hair || 'short', t1 = -0.2 + 0.6 * af, t2 = Math.PI + 0.25 + (hr === 'long' ? 1.0 : 0.55) * af;
    const vol = hr === 'short' ? 0.16 : 0.1;
    const hairPts = [];
    for (let i = 0; i <= 18; i++) { const t = t1 + (t2 - t1) * i / 18, k = Math.sin(Math.PI * i / 18), q = 1 + vol * (0.3 + 0.7 * k) + (hr === 'short' ? 0.03 * Math.sin(i * 2.7) : 0); hairPts.push(H2(ha * Math.cos(t) * q * 1.05, hb * Math.sin(t) * q)); }
    // inner edge = hairline: across the forehead on the face side, pulled in at the back so hair covers the back of the head
    for (let i = 18; i >= 0; i--) { const t = t1 + (t2 - t1) * i / 18, ct = Math.cos(t), st2 = Math.sin(t);
      hairPts.push(ct >= 0 ? H2(ha * ct * 0.92, hb * Math.min(st2 * 0.93, 0.22 + 0.24 * st2)) : H2(ha * ct * (0.9 - 0.45 * af), hb * st2 * (0.93 - 0.2 * af))); }
    add(hairPts, false, false, false, { mat: 'hair', g: 1.4, c: [hcx, hcy], R: hb * 1.15 }); hairOut.push(hairPts);
    const swx = sw[0] * 0.012, swy = sw[1] * 0.012;
    if (hr === 'pony' || hr === 'long') {
      const long = hr === 'long', r0 = H2(-ha * (long ? 0.7 : 0.95), hb * (long ? 0.3 : 0.4)), Lh = S(long ? 360 : 250);
      let dx = -sx * (long ? 0.3 : 0.55) - hx * 0.9 - swx, dy = -sy * (long ? 0.3 : 0.55) - hy * 0.9 - swy; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
      const t = seg(r0[0], r0[1], r0[0] + dx * Lh, r0[1] + dy * Lh, long ? [[0, S(70)], [0.4, S(78)], [1, S(30)]] : [[0, S(26)], [0.3, S(34)], [1, S(8)]]);
      add(t.pts, true, false, false, cyl(t, 'hair', 0.5)); hairOut.push(t.pts);
      for (let k = -1; k <= 1; k++) { const a = t.at(0.1, 0), b = t.at(0.95, 0); const off = k * S(long ? 30 : 10); curve(fine, [a[0] + t.nx * off, a[1] + t.ny * off], [ (a[0] + b[0]) / 2 + t.nx * off * 1.4, (a[1] + b[1]) / 2 + t.ny * off * 1.4], [b[0] + t.nx * off * 0.5, b[1] + t.ny * off * 0.5]); }
      if (!long) { const a = t.at(0.06, 1), b = t.at(0.06, -1); mv(fine, a); ln(fine, b); }
    }
    for (let k = 0; k < 4; k++) { const t = t1 + (t2 - t1) * (0.15 + k * 0.2); curve(fine, H2(ha * Math.cos(t) * 1.1, hb * Math.sin(t) * 1.1), H2(ha * Math.cos(t + 0.25) * 0.95, hb * Math.sin(t + 0.25) * 1.02), H2(ha * Math.cos(t + 0.5) * 0.92, hb * Math.sin(t + 0.5) * 0.94)); }
    // ---------- face ----------
    if (front && af > 0.4) { // profile
      curve(fine, H2(ha * 0.5, hb * 0.2), H2(ha * 0.68, hb * 0.27), H2(ha * 0.86, hb * 0.2)); // brow
      curve(fine, H2(ha * 0.58, hb * 0.1), H2(ha * 0.7, hb * 0.14), H2(ha * 0.8, hb * 0.08)); // eye
      { const e = H2(ha * 0.7, hb * 0.08); fine.moveTo(e[0] + S(7), e[1]); fine.arc(e[0], e[1], S(7), 0, TAU); }
      curve(fine, H2(ha * 0.62, -hb * 0.45), H2(ha * 0.72, -hb * 0.47), H2(ha * 0.8, -hb * 0.44)); // mouth
      curve(fine, H2(-ha * 0.08, hb * 0.12), H2(-ha * 0.3, -hb * 0.02), H2(-ha * 0.06, -hb * 0.2)); // ear
      curve(fine, H2(-ha * 0.25, -hb * 0.3), H2(ha * 0.1, -hb * 0.95), H2(ha * 0.62, -hb * 0.9)); // jaw
    } else if (front) { // frontal
      for (const e of [-1, 1]) { const ey = H2(ha * e * 0.38, hb * 0.1); fine.moveTo(ey[0] + S(8), ey[1]); fine.arc(ey[0], ey[1], S(8), 0, TAU); curve(fine, H2(ha * e * 0.2, hb * 0.1), H2(ha * e * 0.38, hb * 0.17), H2(ha * e * 0.56, hb * 0.1)); curve(fine, H2(ha * e * 0.18, hb * 0.27), H2(ha * e * 0.4, hb * 0.34), H2(ha * e * 0.6, hb * 0.26)); }
      curve(fine, H2(ha * 0.04, hb * 0.08), H2(ha * 0.06, -hb * 0.12), H2(-ha * 0.08, -hb * 0.22)); // nose
      curve(fine, H2(-ha * 0.24, -hb * 0.5), H2(0, -hb * 0.56), H2(ha * 0.24, -hb * 0.5)); // mouth
    } else { curve(fine, H2(-ha * 0.2, hb * 0.05), H2(-ha * 0.3, -hb * 0.1), H2(-ha * 0.15, -hb * 0.25)); }
    // ---------- torso line art ----------
    const ctr = (t) => P(t, fs, hs * 0.42 * af);
    if (jk) {
      const top = P(-0.08, 1, nb * 0.8), top2 = P(-0.08, -1, nb * 0.8), v = ctr(0.3);
      curve(lines, top, P(0.1, 1, nb * 0.9), v); curve(lines, top2, P(0.1, -1, nb * 0.9), v);          // lapels
      curve(lines, P(-0.14, 1, nb * 1.05), P(-0.2, 0, 0), P(-0.14, -1, nb * 1.05));                    // collar
      mv(lines, v); ln(lines, ctr(1.17));                                                              // zip
      mv(lines, P(1.15, 1, hh * 1.0)); qd(lines, P(1.19, 0, 0), P(1.15, -1, hh * 1.0));               // hem
      for (const side of [1, -1]) { mv(lines, P(0.03, side, hs * 0.72)); qd(lines, P(0.16, side, hs * 0.8), P(0.32, side, hs * 0.86)); } // shoulder seams
      const pk = P(0.86, -fs, hs * 0.5); mv(lines, pk); ln(lines, P(0.86, -fs, hs * 0.12));            // pocket
      for (const side of [1, -1]) { curve(fine, P(0.5, side, wst * 0.95), P(0.58, side, wst * 0.7), P(0.55, side, wst * 0.45)); } // waist folds
    } else if (front) {
      for (const side of [1, -1]) curve(lines, P(-0.06, side, nb * 0.5), P(0.02, side, hs * 0.4), P(-0.02, side, hs * 0.8));  // collarbones
      if (fem) for (const side of [1, -1]) { const w0 = hs * 0.14, w1 = hs * 0.8; curve(lines, P(0.3, side, w0), P(0.5, side, (w0 + w1) * 0.55), P(0.32, side, w1)); } // bust
      else for (const side of [1, -1]) curve(lines, P(0.38, side, hs * 0.08), P(0.44, side, hs * 0.5), P(0.3, side, hs * 0.82)); // pecs
      mv(lines, ctr(0.06)); ln(lines, ctr(fem ? 0.3 : 0.4)); mv(lines, ctr(0.48)); ln(lines, ctr(0.8));                         // sternum / abs line
      for (const side of [1, -1]) curve(lines, P(0.84, side, hh * 0.8), P(1.02, side, hh * 0.45), P(1.12, side, hh * 0.18)); // groin V
      const nv = ctr(0.74); fine.moveTo(nv[0] + S(8), nv[1]); fine.arc(nv[0], nv[1], S(8), 0, TAU);
      for (const side of [1, -1]) curve(fine, P(0.44, side, wst * 0.95), P(0.58, side, wst * 0.82), P(0.72, side, wst * 0.9)); // flanks
    } else {
      mv(lines, at(-0.05)); ln(lines, at(0.85));                                                          // spine
      for (const side of [1, -1]) curve(lines, P(0.06, side, hs * 0.2), P(0.18, side, hs * 0.75), P(0.36, side, hs * 0.4)); // shoulder blades
      for (const side of [1, -1]) curve(lines, P(1.0, side, hh * 0.05), P(1.12, side, hh * 0.5), P(1.08, side, hh * 0.9)); // glutes
    }
    // ---------- arms ----------
    for (const left of [true, false]) {
      const isNear = left === nearL, [a, e, w, ix] = left ? [17, 18, 19, 20] : [22, 23, 24, 25], k = B.arm, cs = jk ? 1 : 0;
      const up = seg(X(a), Y(a), X(e), Y(e), cs ? [[0, S(68)], [0.5, S(60)], [1, S(52)]] : [[0, S(60 * k)], [0.3, S(54 * k)], [0.75, S(43 * k)], [1, S(38 * k)]]);
      const fo = seg(X(e), Y(e), X(w), Y(w), cs ? [[0, S(52)], [0.85, S(46)], [1, S(42)]] : [[0, S(40 * k)], [0.3, S(44 * k)], [1, S(27 * k)]]);
      const ag = isNear ? 2 : 0, am = jk ? 'jacket' : 'skin'; add(up.pts, true, false, false, cyl(up, am, ag)); add(fo.pts, true, false, false, cyl(fo, am, ag + 0.01)); if (isNear) { sideLines(up); sideLines(fo); }
      if (isNear) roots.push([X(a), Y(a), S(70)]);
      // hand: palm + four fingers + thumb, along the forearm bent toward the hand joint (treble wrist flicks)
      let d1x = X(w) - X(e), d1y = Y(w) - Y(e); const d1 = Math.hypot(d1x, d1y) || 1; const d2x = X(ix) - X(w), d2y = Y(ix) - Y(w), d2 = Math.hypot(d2x, d2y) || 1;
      let hdx = d1x / d1 * 0.5 + d2x / d2 * 0.5, hdy = d1y / d1 * 0.5 + d2y / d2 * 0.5; const hdl = Math.hypot(hdx, hdy) || 1; hdx /= hdl; hdy /= hdl;
      const fk = Math.max(0.45, Math.min(1, d1 / S(240))) * (fem ? 0.9 : 1), hnx = -hdy, hny = hdx, wx = X(w) + hdx * S(10), wy = Y(w) + hdy * S(10);
      const PL = S(98) * fk, W0 = S(27) * fk, W1 = S(42) * fk, kx = wx + hdx * PL, ky = wy + hdy * PL;
      const palm = [[wx + hnx * W0, wy + hny * W0], [kx + hnx * W1, ky + hny * W1], [kx + hdx * S(10) * fk, ky + hdy * S(10) * fk], [kx - hnx * W1, ky - hny * W1], [wx - hnx * W0, wy - hny * W0]];
      add(palm, true, false, false, { mat: 'skin', g: ag + 0.02, c: [wx + hdx * PL * 0.5, wy + hdy * PL * 0.5], R: PL * 0.75 });
      const ts = (left ? 1 : -1) * fsx, curl = 0.35;
      [[-0.75, 70, -0.12], [-0.25, 80, -0.04], [0.25, 76, 0.04], [0.75, 62, 0.12]].forEach(([o2, L2, sp]) => {
        const bx0 = kx + hnx * W1 * o2 * 0.9, by0 = ky + hny * W1 * o2 * 0.9, a0 = Math.atan2(hdy, hdx) + sp, l1 = S(L2 * 0.55) * fk, l2 = S(L2 * 0.45) * fk;
        const mx = bx0 + Math.cos(a0) * l1, my = by0 + Math.sin(a0) * l1, a1 = a0 + curl * ts, ex = mx + Math.cos(a1) * l2, ey = my + Math.sin(a1) * l2;
        add(seg(bx0, by0, mx, my, [[0, S(10.5) * fk], [1, S(9.5) * fk]]).pts, false, false, true, { mat: 'skin', g: ag + 0.03, c: [bx0, by0], R: S(30) }); add(seg(mx, my, ex, ey, [[0, S(9.5) * fk], [1, S(8) * fk]]).pts, false, false, true, { mat: 'skin', g: ag + 0.03, c: [mx, my], R: S(30) });
      });
      const tbx = wx + hdx * PL * 0.3 + hnx * W0 * ts, tby = wy + hdy * PL * 0.3 + hny * W0 * ts, ta = Math.atan2(hdy, hdx) + 0.8 * ts, tmx = tbx + Math.cos(ta) * S(42) * fk, tmy = tby + Math.sin(ta) * S(42) * fk;
      add(seg(tbx, tby, tmx, tmy, [[0, S(15) * fk], [1, S(12) * fk]]).pts, false, false, true, { mat: 'skin', g: ag + 0.03, c: [tbx, tby], R: S(34) });
      add(seg(tmx, tmy, tmx + Math.cos(ta - 0.35 * ts) * S(34) * fk, tmy + Math.sin(ta - 0.35 * ts) * S(34) * fk, [[0, S(12) * fk], [1, S(9) * fk]]).pts, false, false, true, { mat: 'skin', g: ag + 0.03, c: [tmx, tmy], R: S(30) });
      // arm line art
      const T = isNear ? lines : fine;
      if (jk) {
        mv(T, fo.at(0.85, 1)); ln(T, fo.at(0.85, -1));                                           // cuff
        for (let q = 0; q < 3; q++) { const m = up.at(0.82 + q * 0.06, 0); curve(T, [m[0] + up.nx * S(30), m[1] + up.ny * S(30)], [m[0] + up.tx * S(18), m[1] + up.ty * S(18)], [m[0] - up.nx * S(10), m[1] - up.ny * S(10)]); } // elbow folds
        const sm0 = up.at(0.35, 0); curve(fine, [sm0[0] + up.nx * S(40), sm0[1] + up.ny * S(40)], [sm0[0] + up.tx * S(40), sm0[1] + up.ty * S(40)], [sm0[0] - up.nx * S(30), sm0[1] - up.ny * S(30)]);
      } else {
        curve(T, up.at(0.05, fs), up.at(0.3, 0), up.at(0.45, -fs));                           // deltoid
        curve(T, up.at(0.5, 0), up.at(0.75, 0), up.at(0.95, 0));                              // biceps split
        curve(T, fo.at(0.05, 1), fo.at(0.3, 0), fo.at(0.7, -1));                              // forearm
      }
    }
    // ---------- legs ----------
    for (const left of [true, false]) {
      const isNear = left === nearL, [hj, kn, an, to] = left ? [1, 2, 3, 4] : [5, 6, 7, 8], k = B.leg;
      let fdx = X(to) - X(an), fdy = Y(to) - Y(an); const fdl = Math.hypot(fdx, fdy);
      if (fdl < S(30)) { fdx = fsx; fdy = 0; } else { fdx /= fdl; fdy /= fdl; }
      const th = seg(X(hj), Y(hj), X(kn), Y(kn), jk ? [[0, S(104)], [0.6, S(80)], [1, S(66)]] : [[0, S(96 * k)], [0.25, S(90 * k)], [0.7, S(66 * k)], [1, S(50 * k)]]);
      const thFrontL = (th.nx * fdx + th.ny * fdy) > 0, qb = (u) => { const v = S(12) * Math.sin(Math.PI * Math.min(1, u / 0.9)); return thFrontL ? [v, 0] : [0, v]; };
      const th2 = seg(X(hj), Y(hj), X(kn), Y(kn), jk ? [[0, S(104)], [0.6, S(80)], [1, S(66)]] : [[0, S(96 * k)], [0.25, S(90 * k)], [0.7, S(66 * k)], [1, S(50 * k)]], jk ? null : qb);
      const cv0 = seg(X(kn), Y(kn), X(an), Y(an), [[0, 1]]), cvFrontL = (cv0.nx * fdx + cv0.ny * fdy) > 0;
      const cb = (u) => { const v = S(16) * Math.sin(Math.PI * Math.min(1, u / 0.62)); return cvFrontL ? [0, v] : [v, 0]; };
      const cv = seg(X(kn), Y(kn), X(an), Y(an), jk ? [[0, S(66)], [1, S(58)]] : [[0, S(50 * k)], [0.3, S(54 * k)], [0.78, S(36 * k)], [1, S(30 * k)]], jk ? null : cb);
      const lg = isNear ? 0.9 : 0.8, lm = jk ? 'pants' : 'skin'; add(th2.pts, true, false, false, cyl(th2, lm, lg)); add(cv.pts, true, false, false, cyl(cv, lm, lg + 0.01)); if (isNear) { sideLines(th2); sideLines(cv); }
      if (isNear) roots.push([X(hj), Y(hj), S(110)]);
      // foot / shoe: heel behind the ankle, sole along the floor direction, toes past the ball joint
      { const rx = X(to) - X(an), ry = (Y(to) - Y(an)) * 0.35, rl = Math.hypot(rx, ry); if (rl < S(25)) { fdx = fsx; fdy = 0; } else { fdx = rx / rl; fdy = ry / rl; } }
      let upx = fdy, upy = -fdx; if (upy > 0) { upx = -upx; upy = -upy; }
      const lf = Math.max(S(45), Math.min(Math.hypot(X(to) - X(an), (Y(to) - Y(an)) * 0.35), S(160))), F2 = (a2, b2) => [X(an) + fdx * a2 + upx * b2, Y(an) + fdy * a2 + upy * b2], sc = shoes ? 1.12 : 1;
      const foot = shoes
        ? [F2(-S(30), S(55)), F2(-S(70), S(10)), F2(-S(66), -S(66)), F2(lf * 0.6, -S(74)), F2(lf + S(72), -S(66)), F2(lf + S(78), -S(36)), F2(lf + S(40), -S(16)), F2(lf * 0.45, S(16)), F2(S(36), S(52))]
        : [F2(-S(26), S(40)), F2(-S(56), -S(10)), F2(-S(46), -S(62)), F2(lf * 0.7, -S(62)), F2(lf + S(58), -S(50)), F2(lf + S(60), -S(32)), F2(lf + S(20), -S(22)), F2(lf * 0.4, S(4)), F2(S(30), S(40))];
      add(foot.map((q) => [X(an) + (q[0] - X(an)) * sc, Y(an) + (q[1] - Y(an)) * sc]), true, isNear, false, { mat: shoes ? 'shoe' : 'skin', g: lg + 0.02, c: F2(lf * 0.4, -S(20)), R: lf * 0.6 + S(50) });
      const T = isNear ? lines : fine;
      if (shoes) {
        mv(T, F2(-S(70) * sc, -S(48))); ln(T, F2(lf + S(76) * sc, -S(48)));                       // sole
        for (let q = 0; q < 3; q++) { const a2 = lf * (0.25 + q * 0.2); mv(fine, F2(a2, S(4) - q * S(8))); ln(fine, F2(a2 + S(22), S(-4) - q * S(8))); } // laces
        curve(fine, F2(lf + S(20), -S(20)), F2(lf + S(50), -S(18)), F2(lf + S(66), -S(40)));    // toe cap
        if (jk) { mv(T, cv.at(0.9, 1)); ln(T, cv.at(0.9, -1)); }                                  // pant hem
      } else {
        curve(fine, F2(lf + S(10), -S(30)), F2(lf + S(30), -S(28)), F2(lf + S(50), -S(40)));
      }
      if (jk) {
        for (let q = 0; q < 2; q++) { const m = th.at(0.9 + q * 0.07, 0); curve(T, [m[0] + th.nx * S(40), m[1] + th.ny * S(40)], [m[0] + th.tx * S(14), m[1] + th.ty * S(14)], [m[0] - th.nx * S(40), m[1] - th.ny * S(40)]); } // knee folds
        const side = thFrontL ? -1 : 1; mv(fine, th.at(0.1, side)); ln(fine, th.at(1, side)); mv(fine, cv.at(0, side)); ln(fine, cv.at(0.9, side)); // side seam
        curve(fine, th.at(0.05, 0), th.at(0.2, thFrontL ? 1 : -1), th.at(0.35, thFrontL ? 1 : -1));
      } else {
        const kq = th.at(0.98, thFrontL ? 1 : -1), kq2 = cv.at(0.08, cvFrontL ? 1 : -1);
        const kc = th.at(0.97, 0), ks = thFrontL ? 1 : -1; curve(fine, th.at(0.9, ks), [kc[0] + th.tx * S(26), kc[1] + th.ty * S(26)], th.at(0.9, -ks * 0.2 || -ks)); // kneecap
        curve(T, th.at(0.35, ks), th.at(0.62, ks), [th.at(0.85, 0)[0] * 0.5 + th.at(0.85, ks)[0] * 0.5, th.at(0.85, 0)[1] * 0.5 + th.at(0.85, ks)[1] * 0.5]); // quad
        curve(fine, cv.at(0.15, cvFrontL ? -1 : 1), cv.at(0.4, 0), cv.at(0.75, cvFrontL ? -1 : 1));          // calf
      }
    }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const q of outlines) for (const v of q) { if (v[0] < x0) x0 = v[0]; if (v[0] > x1) x1 = v[0]; if (v[1] < y0) y0 = v[1]; if (v[1] > y1) y1 = v[1]; }
    const pad = S(80) + 30;
    return { union: U, lines, fine, near, roots, outlines, major, items, hair: hairOut, head: { x: hcx, y: hcy, r: hb, ux: hx, uy: hy, sx, sy }, bb: [x0 - pad, y0 - pad, x1 + pad, y1 + pad], parts: outlines.length };
  };

  // ---------- painter ----------
  const LY = {};
  /** set true when the dimension engine has stepped quality down: skips the outer glow and the wide soft rim */
  EB.lite = false;
  const layer = (k, w, h) => { let c = LY[k]; if (!c) c = LY[k] = document.createElement('canvas').getContext('2d'); if (c.canvas.width < w || c.canvas.height < h) { c.canvas.width = Math.max(c.canvas.width, w); c.canvas.height = Math.max(c.canvas.height, h); } c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.filter = 'none'; c.clearRect(0, 0, w, h); return c; };
  function devRect(bb, m, cv) {
    const xs = [], ys = []; for (const [x, y] of [[bb[0], bb[1]], [bb[2], bb[1]], [bb[0], bb[3]], [bb[2], bb[3]]]) { xs.push(x * m.a + y * m.c + m.e); ys.push(x * m.b + y * m.d + m.f); }
    const X0 = Math.max(0, Math.floor(Math.min(...xs))), Y0 = Math.max(0, Math.floor(Math.min(...ys))), X1 = Math.min(cv.width, Math.ceil(Math.max(...xs))), Y1 = Math.min(cv.height, Math.ceil(Math.max(...ys)));
    return X1 > X0 && Y1 > Y0 ? [X0, Y0, X1 - X0, Y1 - Y0] : null;
  }
  /** solid pass: parts back to front, each filled with its material and shaded like a cylinder (limbs) or a sphere
      (torso, head, hair, hands, feet) toward the key light, with a soft dark inner edge where a part overlaps another */
  function shadeParts(S, F, so, L) {
    const ll = Math.hypot(L[0], L[1]) || 1, lx = L[0] / ll, ly = L[1] / ll, mats = so.mats, hl = so.hl, sh = so.shadow;
    const items = F.items.map((it, i) => [it, i]).sort((a, b) => a[0].g - b[0].g || a[1] - b[1]);
    for (const [it] of items) {
      S.fillStyle = mats[it.mat] || mats.skin; S.fill(it.path);
      let g;
      if (it.cyl) {
        const [ax, ay, bx, by, w] = it.cyl; let nx = -(by - ay), ny = bx - ax; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl; if (nx * lx + ny * ly < 0) { nx = -nx; ny = -ny; }
        const mx = (ax + bx) / 2, my = (ay + by) / 2; g = S.createLinearGradient(mx - nx * w, my - ny * w, mx + nx * w, my + ny * w);
        g.addColorStop(0, sh[0]); g.addColorStop(0.28, sh[1]); g.addColorStop(0.6, 'rgba(0,0,0,0)'); g.addColorStop(0.82, hl[0]); g.addColorStop(1, hl[1]);
      } else {
        const [cx0, cy0] = it.c, R = it.R; g = S.createRadialGradient(cx0 + lx * R * 0.42, cy0 + ly * R * 0.42, 0, cx0, cy0, R * 1.2);
        g.addColorStop(0, hl[0]); g.addColorStop(0.45, 'rgba(0,0,0,0)'); g.addColorStop(1, sh[1]);
      }
      S.save(); S.clip(it.path); S.fillStyle = g; S.fill(it.path);
      if (so.edge && !it.minor) { S.strokeStyle = so.edge; S.lineWidth = so.edgeW || 2.4; S.stroke(it.path); }
      S.restore();
    }
  }
  EB.paint = function (ctx, F, st) {
    const a = st.alpha == null ? 1 : st.alpha; if (a < 0.01) return;
    const cv = ctx.canvas, m = ctx.getTransform(), r = devRect(F.bb, m, cv); if (!r) return;
    const [X0, Y0, w, h] = r, k = Math.hypot(m.a, m.b) || 1, loc = (c) => c.setTransform(m.a, m.b, m.c, m.d, m.e - X0, m.f - Y0);
    const M = layer('m', w, h); loc(M); M.fillStyle = '#fff'; M.fill(F.union); M.setTransform(1, 0, 0, 1, 0, 0);
    const blit = (src, op, al, x = 0, y = 0) => { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = op; ctx.globalAlpha = al; ctx.drawImage(src.canvas, 0, 0, w, h, X0 + x, Y0 + y, w, h); ctx.restore(); };
    if (st.occlude) blit(M, 'destination-out', st.occlude * a);
    const T = layer('t', w, h), Uc = layer('u', w, h);
    const tint = (src, css, blur, sx2, sy2) => { // Uc = css inside (blurred) src
      Uc.clearRect(0, 0, w, h); Uc.globalCompositeOperation = 'source-over'; Uc.filter = blur ? `blur(${blur * k}px)` : 'none';
      Uc.drawImage(src.canvas, 0, 0, w, h, sx2 || 0, sy2 || 0, w, h); Uc.filter = 'none'; Uc.globalCompositeOperation = 'source-in'; Uc.fillStyle = css; Uc.fillRect(0, 0, w, h); Uc.globalCompositeOperation = 'source-over';
    };
    if (st.glow && !EB.lite) { tint(M, st.glow[0], st.glow[1]); blit(Uc, 'lighter', (st.glow[2] ?? 1) * a); }
    // body interior
    const A = layer('a', w, h); A.drawImage(M.canvas, 0, 0, w, h, 0, 0, w, h); A.globalCompositeOperation = 'source-in';
    if (st.solid) { const Sx = layer('s', w, h); loc(Sx); Sx.lineJoin = 'round'; shadeParts(Sx, F, st.solid, st.light || [-0.55, -0.8]); Sx.setTransform(1, 0, 0, 1, 0, 0); blit(Sx, 'source-over', a * (st.solid.alpha ?? 1)); }
    if (!st.body) A.clearRect(0, 0, w, h);
    if (st.body) { loc(A); const g = A.createLinearGradient(0, F.bb[1], 0, F.bb[3]); g.addColorStop(0, st.body[0]); g.addColorStop(1, st.body[1]); A.fillStyle = g; A.fillRect(F.bb[0], F.bb[1], F.bb[2] - F.bb[0], F.bb[3] - F.bb[1]); A.setTransform(1, 0, 0, 1, 0, 0); }
    if (st.stripes) { A.globalCompositeOperation = 'destination-out'; A.globalAlpha = st.stripeA ?? 0.5; A.fillStyle = st.stripes; A.fillRect(0, 0, w, h); A.globalAlpha = 1; }
    A.globalCompositeOperation = 'lighter';
    // rim light: mask minus the blurred, light-shifted mask => bright inner edge, brighter on the lit side
    const L = st.light || [-0.55, -0.8];
    for (const [css, blur, shift] of st.rims || []) {
      if (EB.lite && blur > 8) continue;
      const dx = -L[0] * (shift || 0) * k, dy = -L[1] * (shift || 0) * k;
      T.clearRect(0, 0, w, h); T.filter = `blur(${blur * k}px)`; T.drawImage(M.canvas, 0, 0, w, h, dx, dy, w, h); T.filter = 'none';
      Uc.clearRect(0, 0, w, h); Uc.globalCompositeOperation = 'source-over'; Uc.drawImage(M.canvas, 0, 0, w, h, 0, 0, w, h); Uc.globalCompositeOperation = 'source-in'; Uc.fillStyle = css; Uc.fillRect(0, 0, w, h);
      Uc.globalCompositeOperation = 'destination-out'; Uc.drawImage(T.canvas, 0, 0, w, h, 0, 0, w, h); Uc.globalCompositeOperation = 'source-over';
      A.drawImage(Uc.canvas, 0, 0, w, h, 0, 0, w, h);
    }
    blit(A, st.blend || 'lighter', a);
    // edge effects (e.g. lightning): drawn by the caller, kept only in the band just inside the silhouette
    if (st.edgeFx) {
      if (st.edgeBand !== 0) { T.clearRect(0, 0, w, h); T.filter = `blur(${(st.edgeBand || 4) * k}px)`; T.drawImage(M.canvas, 0, 0, w, h, 0, 0, w, h); T.filter = 'none'; }
      Uc.clearRect(0, 0, w, h); Uc.globalCompositeOperation = 'source-over'; loc(Uc); Uc.lineCap = 'round'; Uc.lineJoin = 'round'; st.edgeFx(Uc); Uc.setTransform(1, 0, 0, 1, 0, 0);
      Uc.globalCompositeOperation = 'destination-in'; Uc.drawImage(M.canvas, 0, 0, w, h, 0, 0, w, h);
      if (st.edgeBand !== 0) { Uc.globalCompositeOperation = 'destination-out'; Uc.drawImage(T.canvas, 0, 0, w, h, 0, 0, w, h); } Uc.globalCompositeOperation = 'source-over';
      blit(Uc, 'lighter', a);
    }
    // line art on top (additive), near-limb contours clipped away from their roots
    if (st.lines || st.fineLines || st.contour) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.globalAlpha = a;
      if (st.contour && F.near.length) {
        ctx.save(); const c = new Path2D(); c.rect(F.bb[0], F.bb[1], F.bb[2] - F.bb[0], F.bb[3] - F.bb[1]); for (const [x, y, rr] of F.roots) { c.moveTo(x + rr, y); c.arc(x, y, rr, 0, TAU); } ctx.clip(c, 'evenodd');
        ctx.strokeStyle = st.contour[0]; ctx.lineWidth = st.contour[1]; for (const q of F.near) ctx.stroke(q); ctx.restore();
      }
      if (st.lines) { ctx.strokeStyle = st.lines[0]; ctx.lineWidth = st.lines[1]; ctx.stroke(F.lines); }
      if (st.fineLines) { ctx.strokeStyle = st.fineLines[0]; ctx.lineWidth = st.fineLines[1]; ctx.stroke(F.fine); }
      ctx.restore();
    }
  };
})();
