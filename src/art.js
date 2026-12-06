'use strict';
const crypto = require('crypto');

/**
 * Keeps album art in memory and serves it from the hub (/art/<id>) so the
 * overlays can read pixels for colour extraction without CORS problems and
 * OBS never has to reach the internet for artwork.
 */
class ArtStore {
  constructor({ fetchFn = globalThis.fetch, max = 40 } = {}) {
    this.fetch = fetchFn; this.max = max;
    this.items = new Map();   // id -> {type, buf}
    this.byInput = new Map(); // input key -> id
  }
  _put(buf, type) {
    const id = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16);
    this.items.set(id, { type, buf });
    while (this.items.size > this.max) this.items.delete(this.items.keys().next().value);
    return id;
  }
  /** @returns {Promise<string|null>} local url like /art/ab12... or null */
  async resolve(art) {
    if (!art) return null;
    if (this.byInput.has(art) && this.items.has(this.byInput.get(art))) return '/art/' + this.byInput.get(art);
    let id = null;
    const m = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(art);
    if (m) {
      id = this._put(Buffer.from(m[2], 'base64'), m[1]);
    } else if (/^https?:\/\//i.test(art)) {
      try {
        const r = await this.fetch(art, { signal: AbortSignal.timeout(8000) });
        if (!r.ok) return null;
        const type = (r.headers.get('content-type') || 'image/jpeg').split(';')[0];
        if (!/^image\//.test(type)) return null;
        id = this._put(Buffer.from(await r.arrayBuffer()), type);
      } catch { return null; }
    }
    if (!id) return null;
    if (this.byInput.size > 200) this.byInput.clear();
    this.byInput.set(art.length > 400 ? crypto.createHash('sha1').update(art).digest('hex') : art, id);
    return '/art/' + id;
  }
  get(id) { return this.items.get(id) || null; }
}
module.exports = { ArtStore };
