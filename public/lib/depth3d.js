// BGS Overlay Hub — three.js helpers for the Depth pack. three.js r170 is bundled in /vendor/three (no CDN).
import * as THREE from 'three';
export { THREE };
// Colours are used as plain sRGB values end to end (simpler shaders, matches the CSS colours).
THREE.ColorManagement.enabled = false;
const BGS = window.BGS;

/** Transparent WebGL renderer that stays sharp at any OBS size (BGS.fitCanvas + pixelScale). */
export function makeGL(cv, w, h, o = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas: cv, alpha: true, premultipliedAlpha: true, antialias: o.aa !== false, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0); renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = o.ortho ? new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10) : new THREE.PerspectiveCamera(o.fov || 35, w / h, 0.1, 200);
  const fit = BGS.fitCanvas(cv, w, h, { manual: true, quality: o.quality || 1, onResize: (s) => { renderer.setPixelRatio(s); renderer.setSize(w, h, false); } });
  return { renderer, scene, camera, fit, render: () => renderer.render(scene, camera) };
}
/** Additive "light" blending that also writes coverage, so glows survive OBS's alpha compositing. */
export const ADD = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true, depthWrite: false };
/** Premultiplied "over" blending for shader output vec4(rgb*a, a). */
export const OVER = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, transparent: true, depthWrite: false };
/** Current palette colour (c1/c2/c3) as linear-ish THREE.Color, follows album-art colours. */
export const palette = (k, dflt = '#00e5ff') => new THREE.Color((BGS.pal && BGS.pal[k]) || dflt);
export function setPal(u) { for (const k of ['c1', 'c2', 'c3']) if (u[k]) u[k].value.copy(palette(k)); }
/** Album art as a square CanvasTexture that updates when the song (or art) changes. */
export class ArtTex {
  constructor(size = 512) {
    this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = size; this.cx = this.cv.getContext('2d', { willReadFrequently: true });
    this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.NoColorSpace; this.tex.anisotropy = 4;
    this.img = undefined; this.version = 0; this.draw(null);
  }
  draw(img) {
    const c = this.cx, S = this.cv.width;
    if (img && img.naturalWidth) { const k = Math.max(S / img.naturalWidth, S / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k; c.clearRect(0, 0, S, S); c.drawImage(img, (S - w) / 2, (S - h) / 2, w, h); }
    else { const g = c.createLinearGradient(0, 0, S, S); g.addColorStop(0, (BGS.pal && BGS.pal.c1) || '#007fff'); g.addColorStop(1, (BGS.pal && BGS.pal.c2) || '#df00ff'); c.fillStyle = g; c.fillRect(0, 0, S, S); c.fillStyle = 'rgba(255,255,255,.85)'; c.font = `700 ${S / 6}px Orbitron, Inter`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('BGS', S / 2, S / 2); }
    this.tex.needsUpdate = true; this.version++;
  }
  /** call every frame; returns true when the picture changed */
  poll() { const img = BGS.img || null; if (img !== this.img) { this.img = img; this.draw(img); return true; } return false; }
  pixels(n) { const t = document.createElement('canvas'); t.width = t.height = n; const c = t.getContext('2d', { willReadFrequently: true }); c.drawImage(this.cv, 0, 0, n, n); return c.getImageData(0, 0, n, n).data; }
}
/** Soft round sprite for points (gl_PointCoord based, no texture needed). */
export const POINT_FRAG = `varying vec3 vC; varying float vA; void main(){ vec2 q=gl_PointCoord*2.-1.; float d=dot(q,q); if(d>1.) discard; float k=exp(-d*3.5)+0.35*exp(-d*14.); gl_FragColor=vec4(vC*k*vA, clamp(k*vA,0.,1.)); }`;
/** Fullscreen shader quad (use with an OrthographicCamera from makeGL({ortho:true})). */
export function quad(fragmentShader, uniforms) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms, ...OVER, depthTest: false, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader }));
  m.frustumCulled = false; return m;
}
export const NOISE = `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float v=0., a=.5; mat2 r=mat2(.8,.6,-.6,.8); for(int i=0;i<5;i++){ v+=a*vnoise(p); p=r*p*2.03+11.7; a*=.5; } return v; }
vec3 hue(float h){ return clamp(abs(mod(h*6.+vec3(0,4,2),6.)-3.)-1.,0.,1.); }`;
/** Frame-rate independent ease toward a target. */
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
