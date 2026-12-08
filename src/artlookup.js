'use strict';
/**
 * Cover lookup for tracks whose source gave no artwork (typical case: the Spotify
 * desktop app through the Windows media session, which often has no thumbnail).
 *   1. Spotify oEmbed (no login) when we know the Spotify track URL.
 *   2. iTunes Search by artist + title (no login).
 * Results are cached per song so a track is looked up once.
 */

const norm = (s) => String(s || '')
  .toLowerCase()
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\((?:feat|ft|with)\.?[^)]*\)|\[(?:feat|ft|with)\.?[^\]]*\]/g, ' ')
  .replace(/\s[-–]\s[^-–]*\b(?:remaster(?:ed)?|live|mono|stereo|deluxe|bonus)\b.*$|\((?:[^)]*(?:remaster|remix|edit|version|mix|live|mono|stereo|deluxe)[^)]*)\)|\[(?:[^\]]*(?:remaster|remix|edit|version|mix|live)[^\]]*)\]/g, ' ')
  .replace(/\b(feat|ft)\.?\s.*$/, ' ')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();

/** Same song? Titles must match after dropping "(Remastered)"-style suffixes; artists must overlap. */
function sameSong(a, b) {
  if (!a || !b) return false;
  const ta = norm(a.title), tb = norm(b.title);
  if (!ta || ta !== tb) return false;
  const aa = norm(a.artist), ab = norm(b.artist);
  if (!aa || !ab) return true;
  return aa === ab || aa.includes(ab) || ab.includes(aa);
}

/** Spotify track/episode URL from an id, uri (spotify:track:ID) or url. */
function spotifyWebUrl(v) {
  if (!v) return null;
  const m = /(?:spotify:(track|episode):|open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|episode)\/)([A-Za-z0-9]{22})(?![A-Za-z0-9])/.exec(String(v).trim());
  if (!m) return null;
  return `https://open.spotify.com/${m[1] || m[2]}/${m[3]}`;
}

/** Bigger iTunes artwork (100x100bb -> 600x600bb). */
function bigItunes(u) { return u ? String(u).replace(/\/\d+x\d+bb(\.\w+)$/, '/600x600bb$1') : null; }

class ArtLookup {
  constructor({ fetchFn = globalThis.fetch, itunes = true, oembed = true, retryMs = 10 * 60 * 1000 } = {}) {
    Object.assign(this, { fetch: fetchFn, itunes, oembed, retryMs });
    this.cache = new Map();   // song key -> { url, at, pending }
  }
  key(t) { return `${norm(t.title)}|${norm(t.artist)}|${t.spotifyUrl || ''}`; }

  /** Cached result: undefined = not looked up yet, null = nothing found, string = cover URL. Starts a lookup when needed. */
  get(t, onDone) {
    if (!t || !t.title) return null;
    const k = this.key(t);
    const c = this.cache.get(k);
    if (c && (c.pending || c.url || Date.now() - c.at < this.retryMs)) return c.pending ? undefined : c.url;
    const rec = { url: null, at: Date.now(), pending: true };
    this.cache.set(k, rec);
    if (this.cache.size > 300) this.cache.delete(this.cache.keys().next().value);
    this.lookup(t).then((url) => { rec.url = url || null; }, () => { rec.url = null; }).finally(() => {
      rec.pending = false; rec.at = Date.now();
      if (onDone) onDone(rec.url);
    });
    return undefined;
  }

  async lookup(t) {
    if (this.oembed && t.spotifyUrl) {
      const u = await this.fromOembed(t.spotifyUrl);
      if (u) return u;
    }
    if (this.itunes) {
      const u = await this.fromItunes(t);
      if (u) return u;
    }
    return null;
  }

  async fromOembed(spotifyUrl) {
    try {
      const r = await this.fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUrl)}`, { signal: AbortSignal.timeout(6000) });
      if (!r.ok) return null;
      const j = await r.json();
      return j && typeof j.thumbnail_url === 'string' && /^https:\/\//.test(j.thumbnail_url) ? j.thumbnail_url : null;
    } catch { return null; }
  }

  async fromItunes(t) {
    try {
      const term = [t.artist, t.title].filter(Boolean).join(' ');
      const r = await this.fetch(`https://itunes.apple.com/search?media=music&entity=song&limit=8&term=${encodeURIComponent(term)}`, { signal: AbortSignal.timeout(6000) });
      if (!r.ok) return null;
      const j = await r.json();
      const hit = (j.results || []).find((x) => sameSong(t, { title: x.trackName, artist: x.artistName }));
      return hit ? bigItunes(hit.artworkUrl100) : null;
    } catch { return null; }
  }
}

module.exports = { ArtLookup, sameSong, spotifyWebUrl, bigItunes, normTitle: norm };
