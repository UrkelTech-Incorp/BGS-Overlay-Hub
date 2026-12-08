'use strict';
/**
 * Normalization: every source (Windows media session, Aurasonic phone,
 * Last.fm, Spotify) is converted to the same track shape before it reaches
 * the overlays.
 *
 * Track = { title, artist, album, art, positionMs, durationMs, playing,
 *           source, app, key }
 *  - art is either null, a remote http(s) URL, or "data:image/...;base64,..."
 *    (the hub's ArtStore turns both into a local /art/<id> URL)
 */

const APP_NAMES = [
  [/aimp/i, 'AIMP'],
  [/spotify/i, 'Spotify'],
  [/msedge|edge/i, 'Edge'],
  [/chrome/i, 'Chrome'],
  [/firefox/i, 'Firefox'],
  [/brave/i, 'Brave'],
  [/opera/i, 'Opera'],
  [/vlc/i, 'VLC'],
  [/foobar/i, 'foobar2000'],
  [/musicbee/i, 'MusicBee'],
  [/winamp/i, 'Winamp'],
  [/itunes|apple\s*music|applemusic/i, 'Apple Music'],
  [/zunemusic|media\.player|groove/i, 'Windows Media Player'],
  [/soundcloud/i, 'SoundCloud'],
];
const BROWSER_RE = /chrome|msedge|edge|firefox|brave|opera|vivaldi/i;

function friendlyApp(appId) {
  if (!appId) return '';
  const s = String(appId);
  for (const [re, name] of APP_NAMES) if (re.test(s)) return name;
  // "Contoso.Player_abc123!App" or "player.exe" -> "Player"
  const base = s.split('!')[0].replace(/\.exe$/i, '').split(/[\\/.]/).filter(Boolean).pop() || s;
  const clean = base.replace(/_.*$/, '').replace(/[-_]+/g, ' ').trim();
  return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : s;
}
const isBrowserApp = (appId) => BROWSER_RE.test(String(appId || ''));

function str(v, max = 300) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Remove noise players add to titles: "(Official Video)", " - Topic", etc. Off by default. */
function cleanTitle(t) {
  return str(t)
    .replace(/\s*[\[(](official\s*(music\s*)?(video|audio)|lyrics?|audio|hd|hq|visuali[sz]er)[\])]\s*/gi, ' ')
    .replace(/\s{2,}/g, ' ').trim();
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

function trackKey(t) {
  return `${(t.title || '').toLowerCase()}|${(t.artist || '').toLowerCase()}|${(t.album || '').toLowerCase()}`;
}

const { spotifyWebUrl } = require('./artlookup');

function normalizeArt(a) {
  if (!a) return null;
  const s = String(a);
  if (/^data:image\//i.test(s)) return s;
  if (/^https?:\/\//i.test(s)) return s;
  // bare base64 from the Aurasonic phone app (JPEG/PNG)
  if (/^[A-Za-z0-9+/=\r\n]{200,}$/.test(s)) {
    const head = s.slice(0, 8);
    const mime = head.startsWith('iVBOR') ? 'image/png' : head.startsWith('UklGR') ? 'image/webp' : 'image/jpeg';
    return `data:${mime};base64,${s.replace(/\s+/g, '')}`;
  }
  return null;
}

/**
 * @param {object} raw   source-specific fields already mapped to common names
 * @param {string} source  'smtc' | 'phone' | 'lastfm' | 'spotify' | 'test'
 * @returns {object|null} null when there's nothing to show (no title)
 */
function normalizeTrack(raw, source, opts = {}) {
  if (!raw) return null;
  const title = opts.cleanTitles ? cleanTitle(raw.title) : str(raw.title);
  if (!title) return null;
  const t = {
    title,
    artist: str(raw.artist),
    album: str(raw.album),
    art: normalizeArt(raw.art),
    positionMs: num(raw.positionMs),
    durationMs: num(raw.durationMs),
    playing: !!raw.playing,
    source,
    app: str(raw.app, 80),
  };
  const sp = spotifyWebUrl(raw.spotifyUrl);
  if (sp) t.spotifyUrl = sp;
  if (t.durationMs && t.positionMs > t.durationMs) t.positionMs = t.durationMs;
  t.key = trackKey(t);
  return t;
}

module.exports = { normalizeTrack, normalizeArt, friendlyApp, isBrowserApp, cleanTitle, trackKey, str };
