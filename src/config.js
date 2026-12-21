'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  port: 7788,
  host: '0.0.0.0',
  mode: 'auto',
  priority: ['phone', 'smtc', 'spotify', 'lastfm'],
  audioPriority: ['phone', 'pc'], // which audio feed wins when both are fresh: phone (Aurasonic app) or pc (system audio)
  pauseHoldSec: 300,
  cleanTitles: false,
  sources: {
    smtc: { enabled: true, ignoreApps: [] },
    phone: { enabled: true },
    pcaudio: { enabled: true },
    spotify: { enabled: false, clientId: '' },
    lastfm: { enabled: false, username: '', apiKey: '', pollSec: 5 },
  },
  overlay: {
    theme: 'bgs',        // bgs | aurasonic
    colors: 'art',       // art = colours pulled from the album art, theme = fixed palette
    beat: 'auto',        // auto | off  (beat pulse; real beat from phone, simulated otherwise)
    pauseHideSec: 8,     // hide overlay this long after pausing (0 = never)
    badge: true,         // show "via AIMP" source badge
    font: '',            // '' = each overlay's built-in fonts, or a font id from /lib/bgs-fonts.js (e.g. 'blood-crow')
  },
};

const SECRET_KEYS = [['sources', 'lastfm', 'apiKey']];

function merge(base, over) {
  if (Array.isArray(base)) return Array.isArray(over) ? over : base;
  if (base && typeof base === 'object') {
    const out = { ...base };
    for (const k of Object.keys(over || {})) {
      out[k] = k in base ? merge(base[k], over[k]) : over[k];
    }
    return out;
  }
  return over === undefined ? base : over;
}

class Config {
  constructor(file) {
    this.file = file;
    this.data = JSON.parse(JSON.stringify(DEFAULTS));
    if (file && fs.existsSync(file)) {
      try { this.data = merge(DEFAULTS, JSON.parse(fs.readFileSync(file, 'utf8'))); }
      catch (e) { console.warn('[config] could not read, using defaults:', e.message); }
    }
  }
  get() { return this.data; }
  update(patch) {
    const next = merge(this.data, patch);
    // Never let a masked secret from the UI overwrite the real one.
    for (const p of SECRET_KEYS) {
      let a = next, b = this.data;
      for (const k of p.slice(0, -1)) { a = a[k]; b = b[k]; }
      const last = p[p.length - 1];
      if (typeof a[last] === 'string' && /^•+$/.test(a[last])) a[last] = b[last];
    }
    this.data = next;
    this.save();
    return this.data;
  }
  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
  }
  /** Copy safe to send to the browser (secrets masked). */
  masked() {
    const c = JSON.parse(JSON.stringify(this.data));
    if (c.sources.lastfm.apiKey) c.sources.lastfm.apiKey = '••••••••';
    return c;
  }
}
module.exports = { Config, DEFAULTS, merge };
