'use strict';
const { normalizeTrack } = require('../normalize');

const BLANK_RE = /2a96cbd8b46e442fc41c2b86b821562f/; // Last.fm's grey "no image" star

/** Parse user.getrecenttracks JSON. Returns raw track or null. */
function parseRecentTracks(json) {
  if (!json || json.error) return null;
  let tr = json.recenttracks && json.recenttracks.track;
  if (!tr) return null;
  if (!Array.isArray(tr)) tr = [tr];
  if (!tr.length) return null;
  const x = tr[0];
  const art = (x.image || []).slice().reverse().map((i) => i['#text']).find((u) => u && !BLANK_RE.test(u)) || null;
  return {
    title: x.name || '',
    artist: x.artist ? (x.artist['#text'] || x.artist.name || '') : '',
    album: x.album ? (x.album['#text'] || '') : '',
    art,
    playing: !!(x['@attr'] && String(x['@attr'].nowplaying) === 'true'),
  };
}
/** track.getInfo -> album image (used when the recent-tracks entry has none) */
function parseInfoArt(json) {
  const imgs = json && json.track && json.track.album && json.track.album.image;
  return (imgs || []).slice().reverse().map((i) => i['#text']).find((u) => u && !BLANK_RE.test(u)) || null;
}
/** track.getInfo -> duration ms (0 if unknown) */
function parseDuration(json) {
  const d = json && json.track && Number(json.track.duration);
  return Number.isFinite(d) && d > 0 ? d : 0;
}

class LastFmSource {
  constructor({ getCfg, onTrack, onStatus, fetchFn = globalThis.fetch, base = 'https://ws.audioscrobbler.com/2.0/' }) {
    Object.assign(this, { getCfg, onTrack, onStatus, fetch: fetchFn, base });
    this.timer = null; this.lastKey = ''; this.startedAt = 0; this.duration = 0;
  }
  async pollOnce() {
    const c = this.getCfg().sources.lastfm;
    if (!c.enabled) { this.onStatus('off'); this.onTrack(null); return; }
    if (!c.username || !c.apiKey) { this.onStatus('needs-setup', 'Enter your Last.fm username and API key'); this.onTrack(null); return; }
    const url = `${this.base}?method=user.getrecenttracks&user=${encodeURIComponent(c.username)}&api_key=${encodeURIComponent(c.apiKey)}&limit=1&format=json`;
    let json;
    try {
      const r = await this.fetch(url, { signal: AbortSignal.timeout(8000) });
      json = await r.json();
    } catch (e) { this.onStatus('error', 'Network problem: ' + e.message); return; }
    if (json && json.error) { this.onStatus('error', `Last.fm: ${json.message || json.error}`); this.onTrack(null); return; }
    let raw = parseRecentTracks(json);
    if (!raw) { this.onStatus('ok', 'Connected · no scrobbles yet'); this.onTrack(null); return; }
    const key = `${raw.title}|${raw.artist}`;
    if (key !== this.lastKey) {
      this.lastKey = key; this.startedAt = Date.now(); this.duration = 0;
      this.infoArt = null;
      try {
        const ir = await this.fetch(`${this.base}?method=track.getInfo&artist=${encodeURIComponent(raw.artist)}&track=${encodeURIComponent(raw.title)}&api_key=${encodeURIComponent(c.apiKey)}&format=json`, { signal: AbortSignal.timeout(8000) });
        const ij = await ir.json();
        this.duration = parseDuration(ij);
        this.infoArt = parseInfoArt(ij);
      } catch { /* duration is optional */ }
    }
    if (!raw.art && this.infoArt) raw = { ...raw, art: this.infoArt };
    // Last.fm doesn't know the playback position; estimate from when we first saw it.
    const pos = raw.playing ? Math.min(Date.now() - this.startedAt, this.duration || Infinity) : 0;
    this.onStatus('ok', raw.playing ? 'Connected · playing' : 'Connected · last scrobble (not playing)');
    this.onTrack(normalizeTrack({ ...raw, positionMs: pos, durationMs: this.duration }, 'lastfm', { cleanTitles: this.getCfg().cleanTitles }));
  }
  start() {
    const loop = async () => {
      await this.pollOnce().catch((e) => this.onStatus('error', e.message));
      const s = Math.max(3, Number(this.getCfg().sources.lastfm.pollSec) || 5);
      this.timer = setTimeout(loop, s * 1000);
    };
    loop();
  }
  stop() { clearTimeout(this.timer); }
}
module.exports = { LastFmSource, parseRecentTracks, parseDuration, parseInfoArt };
