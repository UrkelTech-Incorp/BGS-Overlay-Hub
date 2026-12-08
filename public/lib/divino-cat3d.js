/* BGS overlay 39 "Divino Cat", v1.6.1: the plush 3D cat (three.js r170, bundled in /vendor/three).
   The pose comes from DivinoCat.dancer() / DivinoCat.rig() (public/lib/divino-cat.js, the FFT-driven routine); this module lifts
   the 2D rig into 3D (hands in front of the body / face, knees forward), builds the cat from smooth shaded volumes and renders it
   to its own transparent WebGL canvas, laid out like DivinoCat.box() so DivinoCat.composite() can add the floor and reflection.
   Plush look: every furry part is drawn as a base surface plus "shell" layers pushed out along the normal, where each layer keeps
   fewer fur strands (shell-texture fur), so the silhouette is a soft, rounded fuzz instead of a hard outline. Soft key light from
   the upper left, cool rim light from behind, a small generated studio environment for the glossy sunglasses and silver chain. */
export function createCat3D(THREE, DC, opts = {}) {
  const SHELLS = opts.shells || 9, FUR_LEN = opts.furLen || 1.25;
  const cv = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas: cv, alpha: true, premultipliedAlpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0); renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0; renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const B = DC.box(1).BOX, cam = new THREE.OrthographicCamera(-B.l, B.r, B.t, -B.b, 1, 1000); cam.position.set(0, 0, 400); cam.lookAt(0, 0, 0);
  // ---- small studio environment (soft boxes) for reflections on the glasses / chain ----
  { const es = new THREE.Scene(), room = new THREE.Mesh(new THREE.BoxGeometry(100, 100, 100), new THREE.MeshBasicMaterial({ color: 0x20242c, side: THREE.BackSide })); es.add(room);
    for (const [x, y, z, w, h, c] of [[-30, 30, 40, 40, 30, 0xffffff], [40, 20, -40, 30, 40, 0xbfd6ff], [0, 48, 0, 60, 4, 0xffffff], [30, -10, 45, 20, 20, 0x8890a0]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); }
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, 0.04).texture; scene.environmentIntensity = 0.55; pm.dispose(); }
  scene.add(new THREE.HemisphereLight(0xe8eeff, 0x3a4150, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.3); key.position.set(-70, 90, 110); scene.add(key);
  const rim = new THREE.DirectionalLight(0xc4dcff, 2.6); rim.position.set(90, 50, -90); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0xd8e6ff, 1.2); rim2.position.set(-90, 20, -70); scene.add(rim2);
  const fill = new THREE.DirectionalLight(0xffffff, 0.45); fill.position.set(80, 10, 120); scene.add(fill);

  // ---- materials ----
  const furUniforms = { uLen: { value: FUR_LEN }, uDen: { value: 3.1 } };
  function furMat(layer, color = 0xf4f6fa) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uLen = furUniforms.uLen; sh.uniforms.uDen = furUniforms.uDen; sh.uniforms.uLayer = { value: layer };
      sh.vertexShader = 'uniform float uLen; uniform float uLayer; varying vec3 vFurPos;\n' + sh.vertexShader.replace('#include <project_vertex>', `
        vec3 sc = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
        vFurPos = position * sc;
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        mvPosition.xyz += normalize(normalMatrix * objectNormal) * uLen * uLayer;
        gl_Position = projectionMatrix * mvPosition;`);
      sh.fragmentShader = 'uniform float uLayer; uniform float uDen; varying vec3 vFurPos;\nfloat fh(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\n' +
        sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        if (uLayer > 0.0) { vec3 q = vFurPos * uDen; float n = fh(floor(q)); vec3 f = fract(q) - 0.5;
          if (n < uLayer * 0.92 + 0.04 || dot(f, f) > (1.0 - uLayer) * 0.55 + 0.08) discard; }
        diffuseColor.rgb *= mix(0.86, 1.0, uLayer);`);
    };
    m.customProgramCacheKey = () => 'fur' + layer.toFixed(3) + color;
    return m;
  }
  const FUR = []; for (let i = 0; i <= SHELLS; i++) FUR.push(furMat(i / SHELLS));
  const FURM = []; for (let i = 0; i <= SHELLS; i++) FURM.push(furMat(i / SHELLS, 0xffffff)); // muzzle, a touch brighter
  const PINK = new THREE.MeshStandardMaterial({ color: 0xf1a0ac, roughness: 0.8 });
  const BLACK = new THREE.MeshPhysicalMaterial({ color: 0x07080b, roughness: 0.18, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 });
  const NOSE = new THREE.MeshPhysicalMaterial({ color: 0x0c0c10, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const FRAME = new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.35, metalness: 0.6 });
  const METAL = new THREE.MeshStandardMaterial({ color: 0xdfe3ea, roughness: 0.22, metalness: 1 });
  const SHOE = new THREE.MeshStandardMaterial({ color: 0xf6f7fa, roughness: 0.55 });
  const SOLE = new THREE.MeshStandardMaterial({ color: 0xc9cfd9, roughness: 0.7 });
  const LACE = new THREE.MeshStandardMaterial({ color: 0xc6ccd8, roughness: 0.6 });
  const MOUTH = new THREE.MeshStandardMaterial({ color: 0x3a1a24, roughness: 0.7 });
  const TONGUE = new THREE.MeshStandardMaterial({ color: 0xe8788a, roughness: 0.6 });
  const LINE = new THREE.MeshStandardMaterial({ color: 0x2c2a30, roughness: 0.8 });

  const root = new THREE.Group(); scene.add(root);
  const SPH = new THREE.SphereGeometry(1, 30, 20), CYL = new THREE.CylinderGeometry(1, 1, 1, 26, 1, true);
  const LATHE = new THREE.LatheGeometry([[0, 0], [1, 0.02], [0.98, 0.25], [0.82, 0.55], [0.5, 0.84], [0.18, 0.98], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 28);
  /** a furry part = base surface + shell layers sharing the geometry */
  function furry(geo, mats = FUR, parent = root) { const g = new THREE.Group(); for (const m of mats) g.add(new THREE.Mesh(geo, m)); parent.add(g); g.userData.shells = g.children; return g; }
  const solid = (geo, mat, parent) => { const m = new THREE.Mesh(geo, mat); parent.add(m); return m; };
  const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), tmp = V(0, 0, 0);
  function seg(g, a, b, r) { tmp.subVectors(b, a); const l = Math.max(0.01, tmp.length()); g.position.addVectors(a, b).multiplyScalar(0.5); g.quaternion.setFromUnitVectors(UP, tmp.divideScalar(l)); g.scale.set(r, l, r); }
  const ball = (g, p, sx, sy = sx, sz = sx) => { g.position.copy(p); g.scale.set(sx, sy, sz); };

  // ---- body parts ----
  const P = {};
  for (const sd of ['l', 'r']) {
    P[sd + 'thigh'] = furry(CYL); P[sd + 'shin'] = furry(CYL); P[sd + 'hip'] = furry(SPH); P[sd + 'knee'] = furry(SPH);
    P[sd + 'cuffL'] = furry(SPH); P[sd + 'upper'] = furry(CYL); P[sd + 'fore'] = furry(CYL); P[sd + 'sh'] = furry(SPH); P[sd + 'el'] = furry(SPH);
    P[sd + 'cuffA'] = furry(SPH); P[sd + 'paw'] = furry(SPH);
    const f = new THREE.Group(); root.add(f); P[sd + 'shoe'] = f;
    const sole = solid(SPH, SOLE, f); sole.position.set(0, 1.9, 1.2); sole.scale.set(7.4, 2.0, 10.4);
    const band = solid(new THREE.TorusGeometry(1, 0.06, 8, 40), LACE, f); band.position.set(0, 2.9, 1.2); band.rotation.x = Math.PI / 2; band.scale.set(7.3, 10.2, 1);
    const up = solid(SPH, SHOE, f); up.position.set(0, 5.4, 0); up.scale.set(6.5, 4.6, 8.6);
    const toe = solid(SPH, SHOE, f); toe.position.set(0, 3.9, 5.4); toe.scale.set(6.2, 3.1, 5.4);
    for (let i = 0; i < 3; i++) { const l = solid(new THREE.BoxGeometry(1, 1, 1), LACE, f); l.position.set(0, 8.2 - i * 0.7, 3.6 + i * 1.5); l.scale.set(4.2 - i * 0.4, 0.45, 0.8); l.rotation.x = 0.6; }
    const fin = solid(SPH, LACE, P[sd + 'paw']); fin.visible = false; P[sd + 'finger'] = furry(CYL); P[sd + 'fingerTip'] = furry(SPH);
  }
  P.pelvis = furry(SPH); P.belly = furry(SPH); P.chest = furry(SPH);
  const hem = solid(new THREE.TorusGeometry(1, 0.11, 12, 48), FUR[0], root); // ribbed hem of the sweatshirt
  // chain: instanced links
  const NL = 22, links = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.36, 10, 18), METAL, NL); links.frustumCulled = false; root.add(links);
  // head
  const head = new THREE.Group(); root.add(head);
  const hParts = [furry(SPH, FUR, head), furry(SPH, FUR, head), furry(SPH, FUR, head), furry(SPH, FUR, head)];
  const [hMain, hCl, hCr, hTop] = hParts;
  hMain.position.set(0, 0.5, 0); hMain.scale.set(19.2, 16.8, 16.4); hCl.position.set(-11.2, -5.8, 5.5); hCl.scale.set(10, 8.6, 9.5); hCr.position.set(11.2, -5.8, 5.5); hCr.scale.set(10, 8.6, 9.5);
  hTop.position.set(0, 7.5, -1); hTop.scale.set(14.5, 10.5, 13);
  const muz = furry(SPH, FURM, head); muz.position.set(0, -6.4, 12.4); muz.scale.set(8, 5.4, 5.2);
  for (const sd of [-1, 1]) {
    const ear = furry(LATHE, FUR, head); ear.position.set(sd * 11.5, 11.5, -1.5); ear.rotation.set(-0.12, 0, -sd * 0.36); ear.scale.set(6.6, 15.5, 3.6);
    const inner = solid(LATHE, PINK, head); inner.position.set(sd * 11.2 + sd * 0.1, 12.6, 1.4); inner.rotation.set(-0.12, 0, -sd * 0.36); inner.scale.set(4.3, 11.6, 1.6);
    // sunglasses: full, rounded dark lenses with a glossy coat
    const shp = new THREE.Shape(), w = 8.8, h = 5.2, r = 1.9; shp.moveTo(-w / 2 + r, -h / 2); shp.lineTo(w / 2 - r, -h / 2); shp.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); shp.lineTo(w / 2, h / 2 - r); shp.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    shp.lineTo(-w / 2 + r, h / 2); shp.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); shp.lineTo(-w / 2, -h / 2 + r); shp.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    const lens = solid(new THREE.ExtrudeGeometry(shp, { depth: 0.8, bevelEnabled: true, bevelThickness: 0.6, bevelSize: 0.55, bevelSegments: 4, curveSegments: 10 }), BLACK, head);
    lens.position.set(sd * 6.1, -1.3, 16.5); lens.rotation.set(0.05, sd * 0.24, sd * -0.04);
    const tmpl = solid(new THREE.CylinderGeometry(0.42, 0.42, 1, 8), FRAME, head); tmpl.position.set(sd * 12.6, -0.6, 5); tmpl.rotation.set(Math.PI / 2, 0, 0); tmpl.rotation.y = sd * 0.45; tmpl.scale.set(1, 12, 1);
    // smile: two soft arcs
    const arc = solid(new THREE.TorusGeometry(1.7, 0.28, 8, 20, Math.PI * 0.8), LINE, head); arc.position.set(sd * 1.6, -8.0, 18.9); arc.rotation.set(0.25, 0, Math.PI + Math.PI * 0.1 * 1 + (sd > 0 ? -0.25 : -0.05)); arc.userData.mouthLine = true;
  }
  const bridge = solid(new THREE.CylinderGeometry(0.5, 0.5, 3.4, 10), FRAME, head); bridge.position.set(0, -0.4, 17.6); bridge.rotation.z = Math.PI / 2;
  const nose = solid(SPH, NOSE, head); nose.position.set(0, -4.6, 19.2); nose.scale.set(2.6, 1.8, 1.6);
  const mouth = solid(SPH, MOUTH, head); mouth.position.set(0, -9.6, 18.0); mouth.scale.set(3.4, 2.4, 1.4);
  const tongue = solid(SPH, TONGUE, head); tongue.position.set(0, -10.6, 18.6); tongue.scale.set(2.2, 1.1, 0.8);

  // ---- 2D rig -> 3D ----
  const v3 = (p, z) => V(p[0], p[1], z);
  function lift(R, Pz) {
    const Nx = R.N[0], hz = (w, other, pt) => { const dx = Math.abs(w[0] - Nx); const face = w[1] > R.N[1] + 4 && dx < 17; if (face) return 21; return Math.max(0, Math.min(1, 1 - (dx - 9) / 12)) * 16 + (pt > 0.5 ? 5 : 0); };
    const zl = hz(R.wl, R.wr, Pz.lp), zr = hz(R.wr, R.wl, Pz.rp), kz = 3 + Pz.hy * 0.45;
    return { H: v3(R.H, 0), N: v3(R.N, 0), hl: v3(R.hl, 0), hr: v3(R.hr, 0), kl: v3(R.kl, kz + Pz.lfy * 0.5), kr: v3(R.kr, kz + Pz.rfy * 0.5), al: v3(R.al, Pz.lfy * 0.6), ar: v3(R.ar, Pz.rfy * 0.6),
      sl: v3(R.sl, 0), sr: v3(R.sr, 0), el: v3(R.el, zl * 0.35 - 1), er: v3(R.er, zr * 0.35 - 1), wl: v3(R.wl, zl), wr: v3(R.wr, zr), hc: v3(R.hc, 1.5) };
  }
  const q = new THREE.Quaternion(), e = new THREE.Euler(), m4 = new THREE.Matrix4();
  let lastSize = '';
  function pose(Pz) {
    const R = DC.rig(Pz), J = lift(R, Pz), L = R.L, sq = Pz.sq || 0;
    root.scale.set(1 + sq * 0.6, 1 - sq, 1 + sq * 0.6); root.rotation.set(0.07, (Pz.hx || 0) * 0.025 + (Pz.look || 0) * 0.15, 0);
    for (const [sd, h, k, a, lf] of [['l', J.hl, J.kl, J.al, Pz.lfy], ['r', J.hr, J.kr, J.ar, Pz.rfy]]) {
      const t = V(0, 0, 0).subVectors(a, k).normalize(), end = a.clone().addScaledVector(t, -5.6), cuff = a.clone().addScaledVector(t, -4.6);
      seg(P[sd + 'thigh'], h, k, 7.9); seg(P[sd + 'shin'], k, end, 7.1); ball(P[sd + 'hip'], h, 7.9); ball(P[sd + 'knee'], k, 7.5);
      ball(P[sd + 'cuffL'], cuff, 6.9, 3.3, 6.9); P[sd + 'cuffL'].quaternion.setFromUnitVectors(UP, t);
      const f = P[sd + 'shoe'], side = sd === 'l' ? -1 : 1; f.position.set(a.x, a.y - DC.RIG.ankle, a.z + 0.5); f.rotation.set(lf > 2.5 ? Math.min(0.35, (lf - 2.5) * 0.05) : 0, side * 0.22, 0);
    }
    const up = V(R.up[0], R.up[1], 0);
    ball(P.pelvis, J.H.clone().addScaledVector(up, -0.5), 14.2, 9.6, 12); P.pelvis.rotation.set(0, 0, -L * 0.35);
    ball(P.belly, J.H.clone().addScaledVector(up, 10.5), 16, 16, 14); P.belly.rotation.set(0, 0, -L);
    ball(P.chest, J.N.clone().addScaledVector(up, -4.5), 15, 9.5, 12); P.chest.rotation.set(0, 0, -L);
    hem.position.copy(J.H).addScaledVector(up, 1.6); hem.scale.set(13.6, 11.9, 11.9); hem.rotation.set(Math.PI / 2, 0, 0); hem.rotateOnWorldAxis(V(0, 0, 1), -L);
    for (const [sd, s0, el, w, pt] of [['l', J.sl, J.el, J.wl, Pz.lp], ['r', J.sr, J.er, J.wr, Pz.rp]]) {
      const t = V(0, 0, 0).subVectors(w, el).normalize(), wr = w.clone().addScaledVector(t, -3.6), cf = w.clone().addScaledVector(t, -3.4);
      seg(P[sd + 'upper'], s0, el, 6.3); seg(P[sd + 'fore'], el, wr, 5.8); ball(P[sd + 'sh'], s0, 6.8); ball(P[sd + 'el'], el, 6.1);
      ball(P[sd + 'cuffA'], cf, 6.3, 2.6, 6.3); P[sd + 'cuffA'].quaternion.setFromUnitVectors(UP, t);
      const kiss = sd === 'r' && Pz.kiss > 0.5; ball(P[sd + 'paw'], w, kiss ? 5 : 5.7, kiss ? 5.2 : 6, kiss ? 4.8 : 5.4);
      const fg = P[sd + 'finger'], ft = P[sd + 'fingerTip'], on = pt > 0.5; fg.visible = ft.visible = on;
      if (on) { const a0 = w.clone().addScaledVector(t, 3), a1 = w.clone().addScaledVector(t, 8.5).add(V(0, 0, 3)); seg(fg, a0, a1, 1.9); ball(ft, a1, 1.9); }
    }
    // chain around the neck, lying on the chest
    const rq = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -L), cp = (th) => V(11 * Math.sin(th), -2 - 12.5 * Math.cos(th), 9.6 + 7.2 * Math.cos(th));
    for (let i = 0; i < NL; i++) { const th = (i / (NL - 1) - 0.5) * Math.PI * 0.9, p = cp(th), d = cp(th + 0.01).sub(p).normalize();
      p.applyQuaternion(rq).add(J.N); d.applyQuaternion(rq);
      q.setFromUnitVectors(V(1, 0, 0), d); if (i & 1) q.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2));
      m4.compose(p, q, V(1.5, 0.95, 0.95)); links.setMatrixAt(i, m4); }
    links.instanceMatrix.needsUpdate = true;
    head.position.copy(J.hc); e.set(-0.04, (Pz.look || 0) * 0.45, -R.ha); head.rotation.copy(e);
    const m = Math.max(0, Math.min(1, Pz.mouth || 0)), open = m > 0.3 && !(Pz.kiss > 0.5);
    mouth.visible = tongue.visible = open; mouth.scale.set(2.6 + m * 1.4, 1.2 + m * 1.8, 1.4); tongue.scale.set(1.8 + m, 0.6 + m * 0.8, 0.8);
  }
  /** render the pose; returns the transparent WebGL canvas (device px, DivinoCat.box layout) */
  function render(Pz, s, dpr = 1, lite = false) {
    const { W, H } = DC.box(s, dpr), key2 = W + 'x' + H; if (key2 !== lastSize) { lastSize = key2; renderer.setSize(W, H, false); }
    const ns = lite ? Math.ceil(SHELLS / 2) : SHELLS;
    root.traverse((o) => { if (o.userData.shells) o.userData.shells.forEach((c, i) => { c.visible = i <= ns; }); });
    pose(Pz); renderer.render(scene, cam); return cv;
  }
  return { render, renderer, scene, canvas: cv };
}
