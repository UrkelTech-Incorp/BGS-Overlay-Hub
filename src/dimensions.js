'use strict';
// BGS Dimension Selector — independent dimension stack per visualizer.
// Ported from Tevin's "BGS-Dimension-Selector-Starter" (GROK_HANDOFF.md): every visualizer keeps its own
// multi-select of dimension layers 2D..16D, saved to data/visualizer-dimensions.json.
// Schema (version 1, same as the starter): { version: 1, visualizers: { <id>: { enabledDimensions: [...], updatedAt: iso|null } } }
//   updatedAt === null  -> never customised: the overlay renders exactly as before (no dimension gating).
//   updatedAt !== null  -> the saved stack is applied by the overlay runtime (/lib/bgs-dimensions.js).
const fs = require('fs');
const path = require('path');

const DIMENSIONS = ['2D', '2.5D', '3D', '4D', '5D', '6D', '7D', '8D', '9D', '10D', '11D', '12D', '13D', '14D', '15D', '16D'];
const LABELS = {
  '2D': '2D Visual Foundation', '2.5D': '2.5D Spatial Depth', '3D': '3D Volumetric Space', '4D': '4D Time Echo',
  '5D': '5D Music Awareness', '6D': '6D Phase Light', '7D': '7D Spatial Audio', '8D': '8D Environment Sync',
  '9D': '9D Motion Intelligence', '10D': '10D Reality Fusion', '11D': '11D Sensory Fusion', '12D': '12D Predictive Motion',
  '13D': '13D Adaptive Intelligence', '14D': '14D Multi-Scene Continuum', '15D': '15D Immersive Presence', '16D': '16D Dimension Infinity',
};
const DESCRIPTIONS = {
  '2D': 'Base composition and conventional rendering.',
  '2.5D': 'Parallax, layered depth, isometric cues.',
  '3D': 'Volumetric geometry, lighting, camera and spatial depth.',
  '4D': 'Time echo, temporal trails, history and beat-synchronized transitions.',
  '5D': 'Music-state awareness and adaptive visual behavior.',
  '6D': 'Phase/light response, velocity-derived color and pulse effects.',
  '7D': 'Spatial audio positioning.',
  '8D': 'Environment synchronization.',
  '9D': 'Motion intelligence and smoother movement response.',
  '10D': 'Fusion of rendering styles and visual systems.',
  '11D': 'Sensory fusion across audio, light, motion and depth.',
  '12D': 'Predictive motion and anticipation.',
  '13D': 'Adaptive behavior and quality scaling.',
  '14D': 'Multi-scene continuity.',
  '15D': 'Immersive presence and spatial staging.',
  '16D': 'Configurable cross-dimension orchestration / user-defined combinations.',
};
// Every tier 2D..16D is supported: /lib/bgs-dimensions.js renders a dedicated visual layer for each one
// (plus the renderer integrations: three.js depth for 3D, dimension engine for 4D/5D/6D).
const STATUS = Object.fromEntries(DIMENSIONS.map((d) => [d, 'supported']));
// Effect key of the visual layer each tier renders in every overlay (see EFFECTS in /lib/bgs-dimensions.js).
const EFFECTS = {
  '2D': 'foundation-frame', '2.5D': 'parallax-depth', '3D': 'volumetric-perspective-grid', '4D': 'time-echo-trails',
  '5D': 'music-awareness-spectrum', '6D': 'phase-light-sweep', '7D': 'wireframe-lattice', '8D': 'orbital-halo-rings',
  '9D': 'tesseract-projection', '10D': 'quantum-particle-field', '11D': 'harmonic-interference-grid', '12D': 'prism-kaleidoscope',
  '13D': 'plasma-energy-arcs', '14D': 'vortex-warp-ring', '15D': 'supernova-pulse-bursts', '16D': 'omni-convergence-singularity',
};

// Visualizers built on the shared BGS Dimension Engine (4D/5D/6D implemented, switched with ?d4=0 ?d5=0 ?d6=0).
const ENGINE_VISUALIZERS = ['echocard', 'echowave', 'echoburst', 'echovinyl', 'echostage', 'echocity', 'echosunset', 'echoholo', 'echoline', 'echolight', 'divinocat', 'pulse'];
// Depth pack visualizers rendered with three.js (real 3D geometry / camera).
const DEPTH_3D = ['fiber', 'ember', 'cube', 'cloud', 'hologram', 'shadow', 'city', 'orbit', 'led', 'metal', 'aurora', 'shards', 'flow'];

/**
 * Capability of one dimension layer on one visualizer: always 'supported'.
 * Every tier renders its own visual layer on every overlay (shared FX canvas in /lib/bgs-dimensions.js).
 */
function capability(id, d) {
  return DIMENSIONS.includes(d) ? 'supported' : 'unavailable';
}

const order = (list) => DIMENSIONS.filter((d) => list.includes(d));

/** Factory defaults. Hologram: Tevin's configuration = every tier 2D..16D. */
function defaults(visualizers) {
  const out = { version: 1, visualizers: {} };
  for (const id of visualizers) out.visualizers[id] = id === 'hologram'
    ? { enabledDimensions: DIMENSIONS.slice(), updatedAt: 'default:hologram-2D-16D' }
    : { enabledDimensions: ['2D'], updatedAt: null };
  return out;
}

class DimensionStore {
  constructor(file, visualizers) {
    this.file = file;
    this.ids = visualizers.slice();
    this.data = defaults(this.ids);
    this.mtime = 0;
    this.load();
  }
  load() {
    if (!this.file || !fs.existsSync(this.file)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.data = this.normalize(raw);
      this.mtime = fs.statSync(this.file).mtimeMs;
    } catch (e) { console.warn('[dimensions] could not read, using defaults:', e.message); }
  }
  /** Merge a stored/imported document over the defaults; unknown ids and invalid dimensions are dropped. */
  normalize(raw) {
    const out = defaults(this.ids);
    const v = raw && raw.visualizers && typeof raw.visualizers === 'object' ? raw.visualizers : {};
    for (const id of this.ids) {
      const e = v[id];
      if (!e || !Array.isArray(e.enabledDimensions)) continue;
      const dims = order([...new Set(e.enabledDimensions.map(String))].filter((d) => DIMENSIONS.includes(d)));
      if (!dims.length) continue;
      out.visualizers[id] = { enabledDimensions: dims, updatedAt: e.updatedAt === undefined ? null : e.updatedAt };
    }
    return out;
  }
  /** Reload if the file changed on disk (e.g. edited by hand). */
  refresh() {
    if (!this.file) return;
    try { const m = fs.statSync(this.file).mtimeMs; if (m !== this.mtime) this.load(); } catch { /* missing: keep memory */ }
  }
  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
    this.mtime = fs.statSync(this.file).mtimeMs;
  }
  has(id) { return this.ids.includes(id); }
  get(id) { this.refresh(); return this.data.visualizers[id]; }
  all() { this.refresh(); return JSON.parse(JSON.stringify(this.data)); }
  /** Validate a requested stack. Returns {dims} or {error}. */
  static validate(list) {
    if (!Array.isArray(list)) return { error: 'enabledDimensions must be an array.' };
    const chosen = [...new Set(list.map((d) => String(d).trim().toUpperCase().replace(/^2\.5d$/i, '2.5D')))];
    if (!chosen.length || chosen.some((d) => !DIMENSIONS.includes(d))) return { error: 'Choose one or more valid dimensions.' };
    return { dims: order(chosen) };
  }
  set(id, list) {
    if (!this.has(id)) return { error: 'Unknown visualizer', code: 404 };
    const v = DimensionStore.validate(list);
    if (v.error) return { error: v.error, code: 400 };
    this.refresh();
    this.data.visualizers[id] = { enabledDimensions: v.dims, updatedAt: new Date().toISOString() };
    this.save();
    return { visualizer: id, ...this.data.visualizers[id] };
  }
  /** Back to the factory default for this visualizer (un-customised, except Hologram's 2D-16D default). */
  reset(id) {
    if (!this.has(id)) return { error: 'Unknown visualizer', code: 404 };
    this.refresh();
    this.data.visualizers[id] = defaults(this.ids).visualizers[id];
    this.save();
    return { visualizer: id, ...this.data.visualizers[id] };
  }
  /** Copy one visualizer's stack to others (handoff: copy settings between visualizers). */
  copy(from, to) {
    if (!this.has(from)) return { error: 'Unknown source visualizer', code: 404 };
    const targets = (Array.isArray(to) ? to : [to]).filter((t) => t !== from);
    if (!targets.length || targets.some((t) => !this.has(t))) return { error: 'Unknown target visualizer', code: 400 };
    this.refresh();
    const src = this.data.visualizers[from];
    const now = new Date().toISOString();
    for (const t of targets) this.data.visualizers[t] = { enabledDimensions: src.enabledDimensions.slice(), updatedAt: now };
    this.save();
    return { from, copied: targets, enabledDimensions: src.enabledDimensions.slice() };
  }
  catalog() {
    return {
      visualizers: this.ids.slice(), dimensions: DIMENSIONS.slice(), status: { ...STATUS }, labels: { ...LABELS }, descriptions: { ...DESCRIPTIONS }, effects: { ...EFFECTS },
      capabilities: Object.fromEntries(this.ids.map((id) => [id, Object.fromEntries(DIMENSIONS.map((d) => [d, capability(id, d)]))])),
      defaults: defaults(this.ids).visualizers,
    };
  }
  /** What an overlay page needs: its own stack + whether it is customised. */
  forOverlay(id) {
    const e = this.get(id) || { enabledDimensions: ['2D'], updatedAt: null };
    return { visualizer: id, enabledDimensions: e.enabledDimensions.slice(), updatedAt: e.updatedAt, customized: e.updatedAt !== null, dimensions: DIMENSIONS.slice() };
  }
}
module.exports = { DimensionStore, DIMENSIONS, LABELS, STATUS, EFFECTS, capability, defaults, ENGINE_VISUALIZERS };
