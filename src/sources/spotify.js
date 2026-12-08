'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { normalizeTrack } = require('../normalize');

const SCOPES = 'user-read-currently-playing user-read-playback-state';
const AUTH_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const API_URL = 'https://api.spotify.com/v1/me/player/currently-playing?additional_types=track,episode';

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function makePkce() {
  const verifier = b64url(crypto.randomBytes(48)); // 64 chars
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge, state: b64url(crypto.randomBytes(12)) };
}
function buildAuthUrl({ clientId, redirectUri, challenge, state }) {
  const u = new URL(AUTH_URL);
  u.search = new URLSearchParams({
    client_id: clientId, response_type: 'code', redirect_uri: redirectUri,
    code_challenge_method: 'S256', code_challenge: challenge, scope: SCOPES, state,
  }).toString();
  return u.toString();
}

/** Parse /me/player/currently-playing JSON -> raw track or null. */
function parseCurrentlyPlaying(j) {
  if (!j || !j.item) return null;
  const it = j.item;
  const ep = it.type === 'episode';
  const imgs = ep ? (it.images && it.images.length ? it.images : (it.show && it.show.images)) : ((it.album && it.album.images && it.album.images.length) ? it.album.images : it.images);
  const best = (imgs || []).slice().sort((a, b) => (b.width || 0) - (a.width || 0))[0];
  return {
    title: it.name || '',
    artist: ep ? ((it.show && it.show.name) || 'Podcast') : (it.artists || []).map((a) => a.name).join(', '),
    album: ep ? ((it.show && it.show.publisher) || '') : ((it.album && it.album.name) || ''),
    art: best ? best.url : null,
    spotifyUrl: (it.external_urls && it.external_urls.spotify) || it.uri || null,
    positionMs: j.progress_ms || 0,
    durationMs: it.duration_ms || 0,
    playing: !!j.is_playing,
  };
}

class SpotifySource {
  constructor({ getCfg, onTrack, onStatus, tokenFile, redirectUri, fetchFn = globalThis.fetch }) {
    Object.assign(this, { getCfg, onTrack, onStatus, tokenFile, redirectUri, fetch: fetchFn });
    this.timer = null; this.pending = null; this.tok = this._load();
  }
  _load() { try { return JSON.parse(fs.readFileSync(this.tokenFile, 'utf8')); } catch { return {}; } }
  _save(t) {
    this.tok = t;
    fs.mkdirSync(path.dirname(this.tokenFile), { recursive: true });
    fs.writeFileSync(this.tokenFile, JSON.stringify(t));
  }
  get connected() { return !!(this.tok.refresh || this.tok.access); }
  disconnect() { this.tok = {}; try { fs.unlinkSync(this.tokenFile); } catch {} this.onTrack(null); this.onStatus('needs-setup', 'Disconnected'); }

  beginLogin() {
    const clientId = (this.getCfg().sources.spotify.clientId || '').trim();
    if (!/^[0-9a-f]{32}$/i.test(clientId)) throw new Error('That Client ID does not look right (32 letters/numbers from your Spotify app page).');
    const p = makePkce();
    this.pending = { ...p, clientId, at: Date.now() };
    return buildAuthUrl({ clientId, redirectUri: this.redirectUri, challenge: p.challenge, state: p.state });
  }
  async _token(body) {
    const r = await this.fetch(TOKEN_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body), signal: AbortSignal.timeout(10000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error_description || j.error || ('HTTP ' + r.status)), { code: j.error, status: r.status });
    return j;
  }
  async finishLogin({ code, state, error }) {
    if (error) throw new Error('Spotify sign-in was cancelled: ' + error);
    const p = this.pending;
    if (!p || p.state !== state || Date.now() - p.at > 10 * 60 * 1000) throw new Error('Sign-in expired. Click Connect Spotify again.');
    const j = await this._token({ grant_type: 'authorization_code', code, redirect_uri: this.redirectUri, client_id: p.clientId, code_verifier: p.verifier });
    this.pending = null;
    this._save({ access: j.access_token, refresh: j.refresh_token, exp: Date.now() + ((j.expires_in || 3600) - 60) * 1000, id: p.clientId });
    this.onStatus('ok', 'Connected');
    this.pollNow();
  }
  async _access() {
    const t = this.tok;
    if (t.access && Date.now() < t.exp) return t.access;
    if (!t.refresh) return null;
    try {
      const j = await this._token({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: t.id || this.getCfg().sources.spotify.clientId });
      this._save({ access: j.access_token, refresh: j.refresh_token || t.refresh, exp: Date.now() + ((j.expires_in || 3600) - 60) * 1000, id: t.id });
      return this.tok.access;
    } catch (e) {
      if (e.code === 'invalid_grant' || e.status === 400) { this.disconnect(); this.onStatus('needs-setup', 'Spotify sign-in expired. Connect again.'); return null; }
      throw e;
    }
  }
  /** @returns {Promise<number>} ms until next poll */
  async pollOnce() {
    const c = this.getCfg().sources.spotify;
    if (!c.enabled) { this.onStatus('off'); this.onTrack(null); return 5000; }
    const tok = await this._access();
    if (!tok) { this.onStatus('needs-setup', 'Not connected. Click Connect Spotify.'); this.onTrack(null); return 5000; }
    let r;
    try { r = await this.fetch(API_URL, { headers: { Authorization: 'Bearer ' + tok }, signal: AbortSignal.timeout(8000) }); }
    catch (e) { this.onStatus('error', 'Network problem: ' + e.message); return 8000; }
    if (r.status === 204) { this.onStatus('ok', 'Connected · nothing playing'); this.onTrack(null); return 4000; }
    if (r.status === 401) { this.tok.exp = 0; return 500; }
    if (r.status === 403) { this.onStatus('error', 'Spotify said no (403). Add your account under User Management in the Spotify dashboard.'); return 30000; }
    if (r.status === 429) { const s = Number(r.headers.get('Retry-After')) || 30; this.onStatus('error', `Rate limited, waiting ${s}s`); return s * 1000; }
    if (!r.ok) { this.onStatus('error', 'Spotify error ' + r.status); return 10000; }
    const j = await r.json().catch(() => null);
    const raw = parseCurrentlyPlaying(j);
    if (!raw) { this.onStatus('ok', 'Connected · nothing to show'); this.onTrack(null); return 5000; }
    this.onStatus('ok', raw.playing ? 'Connected · playing' : 'Connected · paused');
    this.onTrack(normalizeTrack(raw, 'spotify', { cleanTitles: this.getCfg().cleanTitles }));
    const left = raw.durationMs - raw.positionMs;
    return raw.playing && left > 0 && left < 4500 ? Math.max(800, left + 700) : 3000;
  }
  pollNow() { clearTimeout(this.timer); this._loop(); }
  async _loop() {
    let d = 5000;
    try { d = await this.pollOnce(); } catch (e) { this.onStatus('error', e.message); d = 10000; }
    this.timer = setTimeout(() => this._loop(), d);
  }
  start() { this._loop(); }
  stop() { clearTimeout(this.timer); }
}
module.exports = { SpotifySource, parseCurrentlyPlaying, makePkce, buildAuthUrl, SCOPES };
