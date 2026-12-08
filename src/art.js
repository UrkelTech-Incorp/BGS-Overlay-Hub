'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/**
 * Keeps album art in memory and serves it from the hub (/art/<id>) so the
 * overlays can read pixels for colour extraction without CORS problems and
 * OBS never has to reach the internet for artwork.
 */
/** Image type from the file's magic bytes (players don't always say what they send). */
function sniffType(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'image/png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.toString('ascii', 0, 3) === 'GIF') return 'image/gif';
  if (buf[0] === 0x42 && buf[1] === 0x4d) return 'image/bmp';
  const head = buf.toString('utf8', 0, 300).trim();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'image/svg+xml';
  return null;
}

/** Spotify serves the same /image/<id> from several CDN hosts; if one fails, try the others. */
const SPOTIFY_CDN = ['i.scdn.co', 'image-cdn-ak.spotifycdn.com', 'image-cdn-fa.spotifycdn.com', 'image-cdn-fa.scdn.co'];
function mirrorUrls(u) {
  const m = /^https?:\/\/([^/]+)(\/image\/[A-Za-z0-9]+.*)$/i.exec(u);
  if (!m || !SPOTIFY_CDN.includes(m[1].toLowerCase())) return [u];
  return [u, ...SPOTIFY_CDN.filter((h) => h !== m[1].toLowerCase()).map((h) => `https://${h}${m[2]}`)];
}

class ArtStore {
  constructor({ fetchFn = globalThis.fetch, max = 40, publicDir = path.join(__dirname, '..', 'public') } = {}) {
    this.fetch = fetchFn; this.max = max; this.publicDir = publicDir;
    this.items = new Map();   // id -> {type, buf}
    this.byInput = new Map(); // input key -> id
  }
  _put(buf, type) {
    const id = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16);
    this.items.set(id, { type: sniffType(buf) || type || 'image/jpeg', buf });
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
    } else if (/^\/(?!\/)/.test(art)) {
      // a file shipped with the hub (sample covers): only inside public/
      try {
        const file = path.normalize(path.join(this.publicDir, decodeURIComponent(art.split('?')[0])));
        if (!file.startsWith(this.publicDir + path.sep)) return null;
        id = this._put(fs.readFileSync(file), 'image/png');
      } catch { return null; }
    } else if (/^https?:\/\//i.test(art)) {
      for (const u of mirrorUrls(art)) {
        id = await this._download(u);
        if (id) break;
      }
    }
    if (!id) return null;
    if (this.byInput.size > 200) this.byInput.clear();
    this.byInput.set(art.length > 400 ? crypto.createHash('sha1').update(art).digest('hex') : art, id);
    return '/art/' + id;
  }
  async _download(u) {
    try {
      const r = await this.fetch(u, { signal: AbortSignal.timeout(8000), headers: { Accept: 'image/*,*/*;q=0.8' } });
      if (!r.ok) return null;
      const type = (r.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
      const buf = Buffer.from(await r.arrayBuffer());
      // some CDNs answer with application/octet-stream: trust the file's magic bytes
      if (!/^image\//.test(type) && !sniffType(buf)) return null;
      if (buf.length > 25 * 1024 * 1024) return null;
      return this._put(buf, type);
    } catch { return null; }
  }
  get(id) { return this.items.get(id) || null; }
}
module.exports = { ArtStore, sniffType, mirrorUrls };
