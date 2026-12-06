// BGS || Neon Dance engine
// Real 3D rigged humanoid (Quaternius "Business Man", CC0) driven by real motion
// capture (CMU Graphics Lab Mocap DB, free for any use), rendered as an LED-suit
// performer: dark body + fresnel rim, white-core/colour-bloom contour tubes
// (inverted hull), emissive tie / belt / hat band / soles, UnrealBloom, glossy
// floor reflection and light spill, all on a transparent background for OBS.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const V3 = THREE.Vector3, Q = THREE.Quaternion;
const _v1 = new V3(), _v2 = new V3(), _v3 = new V3(), _q1 = new Q(), _q2 = new Q(), _m1 = new THREE.Matrix4();

// ---------------------------------------------------------------- assets
let assetsP = null;
export function loadAssets(base = '') {
  if (!assetsP) assetsP = Promise.all([
    new GLTFLoader().loadAsync(base + '/models/business-man.glb'),
    fetch(base + '/mocap/clips.json').then((r) => r.json()),
  ]).then(([gltf, mocap]) => {
    const J = {}; mocap.joints.forEach((n, i) => (J[n] = i));
    for (const c of Object.values(mocap.clips)) c.dancers = c.dancers.map((a) => Float32Array.from(a, (v) => v / 1000));
    return { gltf, mocap, J };
  });
  return assetsP;
}

// shared uniforms (mirror pass, reveal)
const SHARED = { uMirror: { value: 0 }, uTime: { value: 0 } };

// patch a material: world-y varying, reveal clip, mirror fade, optional rim + hull push
function patch(mat, o = {}) {
  const U = { uRim: { value: new THREE.Color(o.rim || 0x000000) }, uRimPow: { value: o.rimPow || 2.4 }, uPush: { value: o.push || 0 },
    uReveal: o.reveal, uMirrorGain: { value: o.mirrorGain ?? 0.55 }, uBodyA: { value: o.bodyAlpha ?? 1 }, uFlick: o.flick || { value: 1 } };
  mat.userData.U = U;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, SHARED);
    sh.vertexShader = 'uniform float uPush;\nvarying float vWY;\n' + sh.vertexShader
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        #ifdef USE_SKINNING
          transformed += normalize(objectNormal) * uPush;
        #else
          transformed += normalize(normal) * uPush;
        #endif`)
      .replace('#include <project_vertex>', '#include <project_vertex>\n vWY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = `uniform vec3 uRim; uniform float uRimPow, uMirror, uMirrorGain, uBodyA, uFlick; uniform vec2 uReveal; varying float vWY;\n` + sh.fragmentShader
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float wy = uMirror > 0.5 ? -vWY : vWY;
        if (wy > uReveal.x) discard;
        float scan = smoothstep(uReveal.x - 0.10, uReveal.x, wy) * uReveal.y;
        gl_FragColor.rgb += vec3(1.0, 0.9, 0.8) * scan * 0.7;
        gl_FragColor.rgb *= uFlick;
        gl_FragColor.a *= uBodyA;
        if (uMirror > 0.5) { float k = exp(vWY * 2.6) * uMirrorGain; gl_FragColor.rgb *= k; gl_FragColor.a = 0.0; }`);
    if (o.rim) sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float fr = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), uRimPow);
        totalEmissiveRadiance += uRim * fr;`);
  };
  mat.customProgramCacheKey = () => 'neon' + (o.rim ? 'r' : '') + (o.push ? 'p' : '');
  return mat;
}

const hdr = (c, k) => new THREE.Color(c).multiplyScalar(k);
// album colours can be dark/muddy: lift them into LED range (keep hue)
export function neonize(c) {
  const col = new THREE.Color(c), h = {}; col.getHSL(h);
  return col.setHSL(h.h, h.s < 0.08 ? h.s : Math.max(h.s, 0.75), Math.min(0.72, Math.max(h.l, 0.6)));
}

// ---------------------------------------------------------------- accessories (procedural, attached to bones)
function lathe(points, seg = 40) {
  // profile is given top -> bottom; LatheGeometry wants bottom -> top for outward normals
  const g = new THREE.LatheGeometry(points.slice().reverse().map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const p = g.attributes.position, n = g.attributes.normal; let acc = 0;
  for (let i = 0; i < p.count; i++) acc += n.getX(i) * p.getX(i) + n.getZ(i) * p.getZ(i);
  if (acc < 0) { g.index && g.setIndex(Array.from(g.index.array).reverse()); for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); }
  return g;
}
function fedoraGeo() {
  const crown = lathe([[0, .135], [.05, .14], [.085, .128], [.1, .1], [.108, .05], [.112, 0], [.118, -.005]]);
  const brim = lathe([[.112, .002], [.16, -.004], [.205, .006], [.215, .016], [.205, .012], [.16, .006], [.112, .012]], 48);
  brim.translate(0, -0.006, 0);
  const band = new THREE.TorusGeometry(.113, .012, 8, 48); band.rotateX(Math.PI / 2); band.translate(0, .022, 0);
  return { shell: [crown, brim], band };
}
function cowboyGeo() {
  const crown = lathe([[0, .15], [.045, .13], [.08, .145], [.1, .13], [.108, .07], [.112, 0], [.118, -.005]]);
  // crease on top
  const p = crown.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); if (y > .1) p.setY(i, y - 0.03 * Math.exp(-(x * x) / 0.0012)); }
  const brim = lathe([[.112, .002], [.17, -.002], [.235, .01], [.25, .03], [.235, .02], [.17, .008], [.112, .012]], 56);
  const b = brim.attributes.position; for (let i = 0; i < b.count; i++) { const x = b.getX(i), z = b.getZ(i); b.setY(i, b.getY(i) + 1.9 * Math.pow(Math.abs(x), 2.2) * 1.0 - 0.6 * z * z); }
  crown.computeVertexNormals(); brim.computeVertexNormals();
  const band = new THREE.TorusGeometry(.113, .011, 8, 48); band.rotateX(Math.PI / 2); band.translate(0, .02, 0);
  return { shell: [crown, brim], band };
}

// ---------------------------------------------------------------- dancer
const MAP = {
  // bone -> [mocap from, mocap to]  (swing the bone so it points along the mocap segment)
  Abdomen: ['Hips', 'Spine'], Torso: ['Spine', 'Spine1'], Neck: ['Neck', 'Head'], Head: ['Head', 'Head_end'],
  UpperArmL: ['LeftArm', 'LeftForeArm'], LowerArmL: ['LeftForeArm', 'LeftHand'], WristL: ['LeftHand', 'LeftHandIndex1'],
  UpperArmR: ['RightArm', 'RightForeArm'], LowerArmR: ['RightForeArm', 'RightHand'], WristR: ['RightHand', 'RightHandIndex1'],
  UpperLegL: ['LeftUpLeg', 'LeftLeg'], LowerLegL: ['LeftLeg', 'LeftFoot'],
  UpperLegR: ['RightUpLeg', 'RightLeg'], LowerLegR: ['RightLeg', 'RightFoot'],
};
const ORDER = ['Body', 'Hips', 'Abdomen', 'Torso', 'Chest', 'Neck', 'Head', 'ShoulderL', 'UpperArmL', 'LowerArmL', 'WristL',
  'ShoulderR', 'UpperArmR', 'LowerArmR', 'WristR', 'UpperLegL', 'LowerLegL', 'LowerLegL_end', 'UpperLegR', 'LowerLegR', 'LowerLegR_end', 'FootL', 'FootR'];

export class Dancer {
  constructor(assets, o = {}) {
    this.A = assets; this.o = o;
    const root = (this.root = SkeletonUtils.clone(assets.gltf.scene));
    this.group = new THREE.Group(); this.group.add(root);
    this.reveal = { value: new THREE.Vector2(9, 0) };
    this.flick = { value: 1 };
    this.B = {};
    root.traverse((n) => { if (n.isBone || (n.parent && n.parent.isBone)) this.B[n.name.replace(/[.]/g, '')] = n; });
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    this.rest = {};
    for (const [k, b] of Object.entries(this.B)) {
      const m = new THREE.Matrix4().multiplyMatrices(inv, b.matrixWorld); const p = new V3(), q = new Q(), s = new V3(); m.decompose(p, q, s);
      this.rest[k] = { p, q, s: s.x, lq: b.quaternion.clone(), lp: b.position.clone(), m };
    }
    this.cur = {}; // model-space {p,q,s}
    this._buildMaterials();
    this._buildAccessories();
    this._prep();
  }
  _buildMaterials() {
    const o = this.o, outline = neonize(o.outline || '#7ad8ff'), accent = new THREE.Color(o.accent || '#ff7a18');
    this.mats = {};
    const body = (this.mats.body = patch(new THREE.MeshLambertMaterial({ color: 0x07080d }), { rim: outline.clone().multiplyScalar(0.32), rimPow: 3.2, reveal: this.reveal, flick: this.flick, bodyAlpha: o.bodyAlpha ?? 0.92, mirrorGain: 0 }));
    const accentM = (this.mats.accent = patch(new THREE.MeshBasicMaterial({ color: hdr(accent, 2.2) }), { reveal: this.reveal, flick: this.flick, mirrorGain: 0.5 }));
    this.mats.core = patch(new THREE.MeshBasicMaterial({ color: hdr(outline.clone().lerp(new THREE.Color(1, 1, 1), o.core ?? 0.72), 1.25), side: THREE.BackSide }), { push: 0.011, reveal: this.reveal, flick: this.flick, mirrorGain: 0.45 }); this.mats.core.userData.pushM = 0.011; this.mats.core.userData.mg = 0.45;
    this.mats.halo = patch(new THREE.MeshBasicMaterial({ color: hdr(outline, 0.95), side: THREE.BackSide }), { push: 0.022, reveal: this.reveal, flick: this.flick, mirrorGain: 0.4 }); this.mats.halo.userData.pushM = 0.022; this.mats.halo.userData.mg = 0.4;
    this.mats.sole = patch(new THREE.MeshBasicMaterial({ color: hdr(o.sole || outline.clone().lerp(new THREE.Color(1, 1, 1), 0.5), 1.5) }), { reveal: this.reveal, flick: this.flick, mirrorGain: 0.9 });
    this.mats.gold = patch(new THREE.MeshBasicMaterial({ color: hdr(o.belt || '#ffc21a', 1.5) }), { reveal: this.reveal, flick: this.flick, mirrorGain: 0.5 });
    this.mats.lapel = patch(new THREE.MeshBasicMaterial({ color: hdr(outline.clone().lerp(new THREE.Color(1, 1, 1), 0.6), 1.6) }), { reveal: this.reveal, flick: this.flick, mirrorGain: 0.4 });
    const meshes = [];
    this.root.traverse((n) => { if (n.isSkinnedMesh) meshes.push(n); });
    for (const m of meshes) {
      const name = m.material.name;
      if (name === 'Eye' || name === 'Eyebrows') { m.visible = false; continue; }
      m.material = name === 'Tie' ? accentM : body;
      m.frustumCulled = false;
      if (name === 'Tie' || name === 'Hair') continue;
      if (!this.mats.coreS) {
        const ws = m.getWorldScale(new V3()).x / this.root.getWorldScale(new V3()).x;
        this.meshScale = ws;
        for (const k of ['core', 'halo']) { const mm = (this.mats[k + 'S'] = this.mats[k].clone()); patch(mm, { push: this.mats[k].userData.pushM / ws, reveal: this.reveal, flick: this.flick, mirrorGain: this.mats[k].userData.mg }); }
      }
      for (const k of ['coreS', 'haloS']) {
        const h = new THREE.SkinnedMesh(m.geometry, this.mats[k]);
        h.bind(m.skeleton, m.bindMatrix); h.frustumCulled = false; h.renderOrder = -1;
        m.parent.add(h); h.position.copy(m.position); h.quaternion.copy(m.quaternion); h.scale.copy(m.scale);
      }
    }
  }
  _attach(boneKey, geo, mat, modelMatrix, hulls = false) {
    const bone = this.B[boneKey];
    const local = new THREE.Matrix4().copy(this.rest[boneKey].m).invert().multiply(modelMatrix);
    const add = (g, m) => { const mesh = new THREE.Mesh(g, m); local.decompose(mesh.position, mesh.quaternion, mesh.scale); mesh.frustumCulled = false; bone.add(mesh); return mesh; };
    add(geo, mat);
    if (hulls) { add(geo, this.mats.core); add(geo, this.mats.halo); }
  }
  _buildAccessories() {
    const R = this.rest, o = this.o;
    // hat on the head (sits over the hair)
    const head = R.Head.p, top = R.Head_end ? R.Head_end.p : head.clone().add(new V3(0, .25, 0));
    const hg = o.hat === 'cowboy' ? cowboyGeo() : fedoraGeo();
    const hm = new THREE.Matrix4().compose(new V3(head.x, head.y + 0.175, head.z + 0.005), new Q().setFromEuler(new THREE.Euler(-0.06, 0, 0)), new V3(0.9, 0.95, 0.92));
    for (const g of hg.shell) this._attach('Head', g, this.mats.body, hm, true);
    this._attach('Head', hg.band, this.mats.accent, hm);
    // belt + buckle on the hips
    const hip = R.Hips.p;
    const belt = new THREE.TorusGeometry(1, 0.016, 8, 64); belt.rotateX(Math.PI / 2);
    const bm = new THREE.Matrix4().compose(new V3(hip.x - 0.005, hip.y + 0.085, hip.z + 0.006), new Q(), new V3(0.168, 1, 0.128));
    this._attach('Hips', belt, this.mats.gold, bm);
    const buckle = new THREE.BoxGeometry(0.055, 0.04, 0.02);
    this._attach('Hips', buckle, this.mats.gold, new THREE.Matrix4().makeTranslation(hip.x - 0.005, hip.y + 0.085, hip.z + 0.136));
    // glowing soles
    for (const s of ['L', 'R']) {
      const f = R['Foot' + s], fe = R['Foot' + s + '_end'];
      const dir = fe ? fe.p.clone().sub(f.p) : new V3(0, 0, 1); dir.y = 0; dir.normalize();
      const yaw = Math.atan2(dir.x, dir.z);
      const g = new THREE.BoxGeometry(0.085, 0.014, 0.27); g.translate(0, 0, 0.04);
      const m = new THREE.Matrix4().compose(new V3(f.p.x, 0.012, f.p.z), new Q().setFromEuler(new THREE.Euler(0, yaw, 0)), new V3(1, 1, 1));
      this._attach('Foot' + s, g, this.mats.sole, m);
    }
    // cuffs (LED rings at the wrists)
    for (const s of ['L', 'R']) {
      const w = R['Wrist' + s].p, e = R['LowerArm' + s].p, d = w.clone().sub(e).normalize();
      const g = new THREE.TorusGeometry(0.047, 0.008, 6, 32);
      const m = new THREE.Matrix4().compose(w.clone().addScaledVector(d, -0.03), new Q().setFromUnitVectors(new V3(0, 0, 1), d), new V3(1, 1, 1));
      this._attach('LowerArm' + s, g, this.mats.accent, m);
    }
    // lapel strips (white LED V down the jacket front)
    if (o.lapels !== false) {
      const c = R.Chest.p;
      for (const sx of [-1, 1]) {
        const curve = new THREE.CatmullRomCurve3([new V3(c.x + sx * 0.075, c.y + 0.12, c.z + 0.07), new V3(c.x + sx * 0.07, c.y + 0.02, c.z + 0.105), new V3(c.x + sx * 0.035, c.y - 0.12, c.z + 0.115), new V3(c.x + sx * 0.012, c.y - 0.22, c.z + 0.11)]);
        this._attach('Chest', new THREE.TubeGeometry(curve, 16, 0.007, 6), this.mats.lapel, new THREE.Matrix4());
      }
    }
  }
  _prep() {
    const R = this.rest, B = this.B;
    this.dir = {};  // bone-local direction to its child
    const childOf = { Abdomen: 'Torso', Torso: 'Chest', Neck: 'Head', Head: 'Head_end', UpperArmL: 'LowerArmL', LowerArmL: 'WristL', UpperArmR: 'LowerArmR', LowerArmR: 'WristR',
      UpperLegL: 'LowerLegL', LowerLegL: 'LowerLegL_end', UpperLegR: 'LowerLegR', LowerLegR: 'LowerLegR_end', WristL: 'Middle1L', WristR: 'Middle1R', FootL: 'FootL_end', FootR: 'FootR_end' };
    for (const [b, c] of Object.entries(childOf)) if (B[c]) this.dir[b] = B[c].position.clone().normalize();
    // frames for pelvis + chest in bone-local space
    const inL = (bone, vModel) => vModel.clone().applyQuaternion(R[bone].q.clone().invert());
    const midHip = R.UpperLegL.p.clone().add(R.UpperLegR.p).multiplyScalar(0.5);
    this.bodyUp = inL('Body', R.Chest.p.clone().sub(midHip).normalize());
    this.bodySide = inL('Body', R.UpperLegL.p.clone().sub(R.UpperLegR.p).normalize());
    this.midHipLocal = midHip.clone().sub(R.Body.p).applyQuaternion(R.Body.q.clone().invert()).divideScalar(R.Body.s);
    this.chestUp = inL('Chest', R.Neck.p.clone().sub(R.Chest.p).normalize());
    this.chestSide = inL('Chest', R.UpperArmL.p.clone().sub(R.UpperArmR.p).normalize());
    // foot offset from the ankle, expressed in the shin frame
    this.footOff = {};
    for (const s of ['L', 'R']) {
      const ank = R['LowerLeg' + s + '_end'].p, f = R['Foot' + s].p;
      this.footOff[s] = { p: f.clone().sub(ank).applyQuaternion(R['LowerLeg' + s].q.clone().invert()), q: R['LowerLeg' + s].q.clone().invert().multiply(R['Foot' + s].q) };
    }
    this.legLen = R.UpperLegL.p.distanceTo(R.LowerLegL.p) + R.LowerLegL.p.distanceTo(R.LowerLegL_end.p);
  }
  // model-space transform of a bone from its parent's current transform
  _fk(key) {
    const b = this.B[key], pk = b.parent && this.B[b.parent.name.replace(/[.]/g, '')] ? b.parent.name.replace(/[.]/g, '') : null;
    const P = pk && this.cur[pk] ? this.cur[pk] : (pk ? this.rest[pk] : null);
    let c = this.cur[key] || (this.cur[key] = { p: new V3(), q: new Q(), s: 1 });
    if (!P) { c.p.copy(this.rest[key].p); c.q.copy(this.rest[key].q); c.s = this.rest[key].s; return c; }
    c.q.copy(P.q).multiply(b.quaternion);
    c.p.copy(b.position).multiplyScalar(P.s).applyQuaternion(P.q).add(P.p);
    c.s = P.s * b.scale.x;
    return c;
  }
  _parentQ(key) { const b = this.B[key], pk = b.parent.name.replace(/[.]/g, ''); return (this.cur[pk] || this.rest[pk]).q; }
  _parent(key) { const b = this.B[key], pk = b.parent.name.replace(/[.]/g, ''); return this.cur[pk] || this.rest[pk]; }
  _swing(key, target, w = 1) {
    const b = this.B[key], d = this.dir[key]; if (!b || !d || target.lengthSq() < 1e-10) return;
    const pq = this._parentQ(key);
    _q1.copy(pq).multiply(this.rest[key].lq);                 // rest orientation in model space
    _v1.copy(d).applyQuaternion(_q1);
    _v2.copy(target).normalize();
    _q2.setFromUnitVectors(_v1, _v2);
    if (w < 1) _q2.slerp(new Q(), 1 - w);
    _q2.multiply(_q1);
    b.quaternion.copy(pq).invert().multiply(_q2).normalize();
  }
  _frame(key, upL, sideL, up, side) {
    const b = this.B[key], pq = this._parentQ(key);
    const restQ = _q1.copy(pq).multiply(this.rest[key].lq);
    const u0 = upL.clone().applyQuaternion(restQ), s0 = sideL.clone().applyQuaternion(restQ);
    const m0 = basis(u0, s0), m1 = basis(up, side);
    const rq = new Q().setFromRotationMatrix(m1.multiply(m0.transpose()));
    const nq = rq.multiply(restQ);
    b.quaternion.copy(pq).invert().multiply(nq).normalize();
  }
  // pose from mocap joint positions (Float32Array J*3, metres, dancer space)
  pose(P, ik) {
    const J = this.A.J, g = (n, out = new V3()) => out.set(P[J[n] * 3], P[J[n] * 3 + 1], P[J[n] * 3 + 2]);
    const seg = (a, b) => g(b).sub(g(a));
    const B = this.B;
    for (const k of ORDER) if (B[k]) B[k].quaternion.copy(this.rest[k].lq);
    // pelvis
    const lul = g('LeftUpLeg'), rul = g('RightUpLeg'), mid = lul.clone().add(rul).multiplyScalar(0.5);
    const up = g('Spine').sub(mid).normalize(), side = lul.clone().sub(rul).normalize();
    this._frame('Body', this.bodyUp, this.bodySide, up, side);
    // position: hip midpoint follows mocap
    const par = this._parent('Body');
    const bq = par.q.clone().multiply(B.Body.quaternion);
    const bodyPos = mid.clone().sub(this.midHipLocal.clone().multiplyScalar(this.rest.Body.s).applyQuaternion(bq));
    B.Body.position.copy(bodyPos.sub(par.p).applyQuaternion(par.q.clone().invert()).divideScalar(par.s));
    this._fk('Body'); this._fk('Hips');
    this._swing('Abdomen', seg('Hips', 'Spine'), 0.8); this._fk('Abdomen');
    this._swing('Torso', seg('Spine', 'Spine1'), 0.9); this._fk('Torso');
    this._frame('Chest', this.chestUp, this.chestSide, seg('Spine1', 'Neck1').normalize(), seg('RightArm', 'LeftArm').normalize()); this._fk('Chest');
    this._swing('Neck', seg('Neck1', 'Head'), 0.8); this._fk('Neck');
    this._swing('Head', seg('Head', 'Head_end'), 0.7); this._fk('Head');
    for (const s of ['L', 'R']) {
      const S = s === 'L' ? 'Left' : 'Right';
      this._fk('Shoulder' + s);
      this._swing('UpperArm' + s, seg(S + 'Arm', S + 'ForeArm')); this._fk('UpperArm' + s);
      this._swing('LowerArm' + s, seg(S + 'ForeArm', S + 'Hand')); this._fk('LowerArm' + s);
      const fa = seg(S + 'ForeArm', S + 'Hand').normalize(), hd = seg(S + 'Hand', S + 'HandIndex1').normalize();
      this._swing('Wrist' + s, fa.lerp(hd, 0.45)); this._fk('Wrist' + s);
      this._swing('UpperLeg' + s, seg(S + 'UpLeg', S + 'Leg')); this._fk('UpperLeg' + s);
      this._swing('LowerLeg' + s, seg(S + 'Leg', S + 'Foot')); this._fk('LowerLeg' + s); this._fk('LowerLeg' + s + '_end');
    }
    if (ik) for (const h of ik) if (h.w > 0.001) this.reach(h.side, h.target, h.w);
    // feet: placed at the ankle, pointing along the mocap foot
    for (const s of ['L', 'R']) {
      const S = s === 'L' ? 'Left' : 'Right';
      const ank = this.cur['LowerLeg' + s + '_end'].p, shin = this.cur['LowerLeg' + s].q;
      const fq = shin.clone().multiply(this.footOff[s].q);
      const fp = this.footOff[s].p.clone().applyQuaternion(shin).add(ank);
      // aim toes along mocap foot direction (yaw + pitch), keep roll from shin
      const fb = B['Foot' + s], par2 = this._parent('Foot' + s);
      fb.quaternion.copy(par2.q).invert().multiply(fq);
      this.cur['Foot' + s] = { p: fp.clone(), q: fq.clone(), s: this.rest['Foot' + s].s };
      this._swing('Foot' + s, seg(S + 'Foot', S + 'ToeBase'));
      const fq2 = par2.q.clone().multiply(fb.quaternion);
      // keep the sole above the floor
      const toe = this.dir['Foot' + s].clone().applyQuaternion(fq2).multiplyScalar(0.0);
      fp.y = Math.max(fp.y, 0.02 + toe.y);
      fb.position.copy(fp.sub(par2.p).applyQuaternion(par2.q.clone().invert()).divideScalar(par2.s));
    }
  }
  // two-bone IK: put the hand on `target` (model space), blended by w
  reach(s, target, w) {
    const ua = this.cur['UpperArm' + s], la = this.cur['LowerArm' + s], wr = this.cur['Wrist' + s];
    const S = ua.p.clone(), E = la.p.clone(), W = wr.p.clone();
    const a = S.distanceTo(E), b = E.distanceTo(W);
    const T = W.clone().lerp(target, w);
    const dST = T.clone().sub(S); let d = dST.length(); d = Math.min(Math.max(d, Math.abs(a - b) + 1e-3), a + b - 1e-3);
    const dir = dST.normalize();
    let n = E.clone().sub(S).cross(W.clone().sub(S)); if (n.lengthSq() < 1e-8) n.set(0, 0, s === 'L' ? 1 : -1); n.normalize();
    const cosA = (a * a + d * d - b * b) / (2 * a * d), A = Math.acos(Math.min(1, Math.max(-1, cosA)));
    const elbow = dir.clone().applyAxisAngle(n, A).multiplyScalar(a).add(S);
    const Tc = dir.clone().multiplyScalar(d).add(S);
    this._swing('UpperArm' + s, elbow.clone().sub(S)); this._fk('UpperArm' + s);
    this._swing('LowerArm' + s, Tc.clone().sub(elbow)); this._fk('LowerArm' + s); this._fk('Wrist' + s);
  }
  handPos(s) { return this.cur['Wrist' + s] ? this.cur['Wrist' + s].p.clone().addScaledVector(this.dir['Wrist' + s].clone().applyQuaternion(this.cur['Wrist' + s].q), 0.05) : new V3(); }
  setColors(outline, accent) {
    const o = neonize(outline), M = this.mats;
    for (const k of ['halo', 'haloS']) M[k] && M[k].color.copy(hdr(o, 0.95));
    for (const k of ['core', 'coreS']) M[k] && M[k].color.copy(hdr(o.clone().lerp(new THREE.Color(1, 1, 1), this.o.core ?? 0.72), 1.25));
    M.body.userData.U.uRim.value.copy(o).multiplyScalar(0.32);
    if (M.lapel) M.lapel.color.copy(hdr(o.clone().lerp(new THREE.Color(1, 1, 1), 0.6), 1.6));
    if (!this.o.sole) M.sole.color.copy(hdr(o.clone().lerp(new THREE.Color(1, 1, 1), 0.5), 1.5));
    if (accent) M.accent.color.copy(hdr(accent, 2.2));
  }
}
function basis(up, side) {
  const u = up.clone().normalize(), s = side.clone().addScaledVector(u, -side.dot(u)).normalize(), f = new V3().crossVectors(s, u);
  return new THREE.Matrix4().makeBasis(s, u, f);
}

// ---------------------------------------------------------------- mocap player (beat time-warp + crossfades)
export class Player {
  constructor(assets, n) { this.A = assets; this.n = n; this.layers = []; this.out = Array.from({ length: n }, () => new Float32Array(assets.mocap.joints.length * 3)); }
  // spec: {clip, map:[{src, mirror, dx, dz, dt}], t}
  play(spec, fade = 0.8) {
    const clip = this.A.mocap.clips[spec.clip];
    this.layers.push({ spec, clip, t: spec.t || 0, w: this.layers.length ? 0 : 1, fade: Math.max(0.01, fade) });
  }
  get current() { return this.layers[this.layers.length - 1]; }
  update(dt, music, onLoop) {
    const L = this.current; if (!L) return;
    // tempo: match the clip's own tempo to the music (octave-folded), then nudge phase onto the beat
    let r = 1;
    if (music && music.bpm) {
      r = music.bpm / L.clip.bpm; while (r > 1.45) r /= 2; while (r < 0.7) r *= 2;
      r = Math.min(1.3, Math.max(0.8, r));
      const ph = clipPhase(L.clip, L.t);
      if (ph != null && music.playing) { let e = music.phase - ph; e -= Math.round(e); r *= 1 + 0.35 * e; }
      if (!music.playing) r *= 0.25;
    }
    this.rate = r;
    for (const l of this.layers) l.t += dt * this.A.mocap.fps * (l === L ? r : r);
    // fades
    for (const l of this.layers) if (l === L) l.w = Math.min(1, l.w + dt / l.fade); 
    if (L.w >= 1) this.layers = [L];
    const fadeFrames = 0.7 * this.A.mocap.fps;
    if (L.t > L.clip.frames - 1 - fadeFrames * r && !L.looping) { L.looping = true; onLoop && onLoop(L); }
    for (const l of this.layers) if (l.t > l.clip.frames - 1) l.t = l.clip.frames - 1;
  }
  sample() {
    const J3 = this.A.mocap.joints.length * 3, n = this.n, tmp = new Float32Array(J3);
    this.out.forEach((o) => o.fill(0));
    let acc = 0; const ws = [];
    for (let i = this.layers.length - 1, rem = 1; i >= 0; i--) { const w = i === 0 ? rem : rem * smooth(this.layers[i].w); ws[i] = w; rem -= w; }
    this.layers.forEach((l, li) => {
      const w = ws[li]; if (w <= 0) return;
      for (let d = 0; d < n; d++) { sampleClip(this.A, l.clip, l.spec.map[d], l.t, tmp); const o = this.out[d]; for (let k = 0; k < J3; k++) o[k] += tmp[k] * w; }
      acc += w;
    });
    return this.out;
  }
}
const smooth = (x) => x * x * (3 - 2 * x);
function clipPhase(clip, t) {
  const b = clip.beats; if (!b || b.length < 2) return null;
  let i = 0; while (i < b.length - 1 && b[i + 1] <= t) i++;
  if (t < b[0]) return (t - b[0]) / (b[1] - b[0]);
  const a = b[i], c = b[i + 1] ?? a + (b[i] - b[i - 1]);
  return (t - a) / Math.max(1, c - a);
}
let MIRROR_IDX = null;
function sampleClip(A, clip, m, t, out) {
  const J = A.mocap.joints, nJ = J.length, src = clip.dancers[m.src || 0];
  const tt = Math.min(clip.frames - 1, Math.max(0, t + (m.dt || 0)));
  const f0 = Math.floor(tt), f1 = Math.min(clip.frames - 1, f0 + 1), a = tt - f0;
  if (!MIRROR_IDX) MIRROR_IDX = J.map((n) => J.indexOf(n.replace(/^Left/, 'TMP').replace(/^Right/, 'Left').replace(/^TMP/, 'Right')));
  for (let j = 0; j < nJ; j++) {
    const sj = m.mirror ? MIRROR_IDX[j] : j;
    for (let k = 0; k < 3; k++) {
      let v = src[(f0 * nJ + sj) * 3 + k] * (1 - a) + src[(f1 * nJ + sj) * 3 + k] * a;
      if (k === 0) v = (m.mirror ? -v : v) + (m.dx || 0);
      if (k === 2) v += m.dz || 0;
      out[j * 3 + k] = v;
    }
  }
}

// ---------------------------------------------------------------- stage (renderer + bloom + reflection + floor light)
const AlphaShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv);
      // soft knee: drop the faint bloom veil so the stream behind stays clean
      vec3 rgb = clamp((c.rgb - 0.035) / 0.965, 0.0, 1.0);
      float a = max(c.a, max(rgb.r, max(rgb.g, rgb.b)));
      gl_FragColor = vec4(rgb, clamp(a, 0.0, 1.0)); }`,
};
class MirrorRenderPass extends Pass {
  constructor(scene, camera, world) { super(); this.scene = scene; this.camera = camera; this.world = world; this.needsSwap = false; this.mirror = true; }
  render(renderer, writeBuffer, readBuffer) {
    const ac = renderer.autoClear; renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.setClearColor(0x000000, 0); renderer.clear();
    if (this.mirror) {
      SHARED.uMirror.value = 1; this.world.scale.y = -1; this.world.updateMatrixWorld(true);
      renderer.render(this.world, this.camera);          // only the dancers are reflected
      renderer.clearDepth();
      SHARED.uMirror.value = 0; this.world.scale.y = 1; this.world.updateMatrixWorld(true);
    }
    renderer.render(this.scene, this.camera);
    renderer.autoClear = ac;
  }
}
export class Stage {
  constructor(canvas, o) {
    this.o = o; this.canvas = canvas;
    const dprCap = Number(o.dpr || 1.5);
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap)); r.setSize(o.width, o.height, false);
    r.setClearColor(0x000000, 0); r.toneMapping = THREE.NoToneMapping;
    this.scene = new THREE.Scene(); this.world = new THREE.Group(); this.scene.add(this.world);
    const cam = (this.camera = new THREE.PerspectiveCamera(o.fov || 24, o.width / o.height, 0.1, 50));
    cam.position.fromArray(o.cam || [0, 1.3, 7]); cam.lookAt(new V3().fromArray(o.look || [0, 0.95, 0]));
    if (o.shift) { cam.setViewOffset(o.width, o.height, o.shift[0], o.shift[1], o.width, o.height); }
    this.world.add(new THREE.HemisphereLight(0x8090b0, 0x302018, 0.18));
    const key = new THREE.DirectionalLight(0xffffff, 0.22); key.position.set(1, 3, 4); this.world.add(key);
    // floor light pools (additive, not mirrored)
    this.pools = [];
    const comp = (this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })));
    comp.setPixelRatio(r.getPixelRatio()); comp.setSize(o.width, o.height);
    this.mpass = new MirrorRenderPass(this.scene, cam, this.world); comp.addPass(this.mpass);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(o.width, o.height), o.bloom ?? 0.7, 0.22, 0.85); comp.addPass(this.bloom);
    // bloom adds light but must not touch coverage (alpha) - glow alpha is rebuilt from brightness at the end
    const bm = this.bloom.blendMaterial; bm.blending = THREE.CustomBlending;
    bm.blendSrc = THREE.OneFactor; bm.blendDst = THREE.OneFactor; bm.blendSrcAlpha = THREE.ZeroFactor; bm.blendDstAlpha = THREE.OneFactor;
    comp.addPass(new OutputPass());
    comp.addPass(new ShaderPass(AlphaShader));
    this.floor = new THREE.Group(); this.scene.add(this.floor);
  }
  pool(color, radius = 0.7, intensity = 1) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uC: { value: new THREE.Color(color) }, uI: { value: intensity } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 uC; uniform float uI; varying vec2 vUv; void main(){ float d = length(vUv - 0.5) * 2.0; float k = exp(-d*d*4.0) * (1.0 - smoothstep(0.85, 1.0, d)); gl_FragColor = vec4(uC * k * uI * 0.32, 0.0); }',
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat); m.rotation.x = -Math.PI / 2; m.position.y = 0.002;
    this.floor.add(m); this.pools.push(m); return m;
  }
  render() { this.composer.render(); }
}

export { THREE };

// ---------------------------------------------------------------- helpers shared by the overlays
export const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
export function music(BGS) {
  const A = BGS.audio || {}, t = BGS.track;
  return { bpm: A.bpm || 120, phase: A.beatPhase || 0, playing: !!(t && t.playing), pulse: A.pulse || 0 };
}
// LED "power on" sweep from the floor up + flicker, used on track change
export class Reveal {
  constructor(dancers) { this.d = dancers; this.t = 9; }
  start(delay = 0) { this.t = -delay; }
  update(dt, pulse) {
    this.t += dt;
    const k = Math.max(0, this.t) / 0.95, h = k >= 1 ? 9 : k * 2.25;
    const scan = k >= 1 ? 0 : 1;
    const fl = this.t < 0 ? 0 : this.t < 0.35 ? (Math.sin(this.t * 90) > 0 ? 1 : 0.25) : 1;
    for (const d of this.d) { d.reveal.value.set(this.t < 0 ? -1 : h, scan); d.flick.value = fl * (1 + 0.22 * pulse); }
  }
}
// additive glow sprite (hand-hold spark)
export function glowSprite(color, size = 0.35) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.65)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const m = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: new THREE.Color(color).multiplyScalar(2), blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true });
  const s = new THREE.Sprite(m); s.scale.setScalar(size); return s;
}
