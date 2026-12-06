const test = require('node:test'); const assert = require('node:assert');
const crypto = require('crypto'); const os = require('os'); const path = require('path'); const fs = require('fs');
const { SpotifySource, parseCurrentlyPlaying, makePkce, buildAuthUrl } = require('../src/sources/spotify');

const PLAYING = { is_playing: true, progress_ms: 61000, item: { type: 'track', name: 'Song', duration_ms: 200000, artists: [{ name: 'A' }, { name: 'B' }], album: { name: 'LP', images: [{ url: 'small', width: 64 }, { url: 'big', width: 640 }] } } };
const EPISODE = { is_playing: false, progress_ms: 5, item: { type: 'episode', name: 'Ep 1', duration_ms: 3000, images: [{ url: 'epimg', width: 300 }], show: { name: 'The Show', publisher: 'Pub' } } };

test('parse track: joins artists, picks widest image, converts progress', () => {
  const t = parseCurrentlyPlaying(PLAYING);
  assert.deepEqual([t.title, t.artist, t.album, t.art, t.positionMs, t.durationMs, t.playing], ['Song', 'A, B', 'LP', 'big', 61000, 200000, true]);
});
test('parse podcast episode', () => {
  const t = parseCurrentlyPlaying(EPISODE);
  assert.deepEqual([t.title, t.artist, t.album, t.art, t.playing], ['Ep 1', 'The Show', 'Pub', 'epimg', false]);
});
test('parse empty / ad', () => { assert.equal(parseCurrentlyPlaying({}), null); assert.equal(parseCurrentlyPlaying({ item: null }), null); });
test('PKCE: challenge is base64url(sha256(verifier)); auth url has S256 + redirect', () => {
  const p = makePkce();
  assert.ok(p.verifier.length >= 43 && p.verifier.length <= 128);
  assert.equal(p.challenge, crypto.createHash('sha256').update(p.verifier).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
  const u = new URL(buildAuthUrl({ clientId: 'c'.repeat(32), redirectUri: 'http://127.0.0.1:7788/spotify/callback', challenge: p.challenge, state: p.state }));
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256'); assert.equal(u.searchParams.get('redirect_uri'), 'http://127.0.0.1:7788/spotify/callback');
  assert.match(u.searchParams.get('scope'), /user-read-currently-playing/);
});

test('login + poll flow with mocked HTTP', async () => {
  const tokenFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sp-')), 'tok.json');
  const reqs = [];
  const fetchFn = async (url, init = {}) => {
    reqs.push({ url: String(url), init });
    if (String(url).includes('/api/token')) {
      const body = String(init.body);
      if (body.includes('authorization_code')) return { ok: true, json: async () => ({ access_token: 'AT', refresh_token: 'RT', expires_in: 3600 }) };
      return { ok: true, json: async () => ({ access_token: 'AT2', expires_in: 3600 }) };
    }
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => PLAYING };
  };
  let track = null, status = null;
  const cfg = { sources: { spotify: { enabled: true, clientId: 'a'.repeat(32) } }, cleanTitles: false };
  const src = new SpotifySource({ getCfg: () => cfg, onTrack: (t) => (track = t), onStatus: (s) => (status = s), tokenFile, redirectUri: 'http://127.0.0.1:7788/spotify/callback', fetchFn });
  assert.throws(() => new SpotifySource({ getCfg: () => ({ sources: { spotify: { clientId: 'bad' } } }), tokenFile, redirectUri: 'x', fetchFn }).beginLogin(), /Client ID/);
  const url = new URL(src.beginLogin());
  await assert.rejects(src.finishLogin({ code: 'abc', state: 'wrong' }), /expired/);
  await src.finishLogin({ code: 'abc', state: url.searchParams.get('state') });
  src.stop(); // finishLogin starts a poll loop; stop it, we poll manually
  const tokenReq = reqs.find((r) => String(r.init.body).includes('authorization_code'));
  assert.ok(String(tokenReq.init.body).includes('code_verifier')); assert.ok(!String(tokenReq.init.body).includes('client_secret'));
  assert.ok(fs.existsSync(tokenFile));
  await new Promise((r) => setTimeout(r, 20));
  await src.pollOnce(); src.stop();
  assert.equal(track.title, 'Song'); assert.equal(track.source, 'spotify'); assert.equal(status, 'ok');
  const api = reqs.filter((r) => r.url.includes('currently-playing')).pop();
  assert.equal(api.init.headers.Authorization, 'Bearer AT');
});
test('204 means nothing playing', async () => {
  const tokenFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sp-')), 'tok.json');
  fs.writeFileSync(tokenFile, JSON.stringify({ access: 'AT', refresh: 'RT', exp: Date.now() + 1e6, id: 'a'.repeat(32) }));
  let track = 'x';
  const src = new SpotifySource({ getCfg: () => ({ sources: { spotify: { enabled: true, clientId: '' } } }), onTrack: (t) => (track = t), onStatus: () => {}, tokenFile, redirectUri: 'x', fetchFn: async () => ({ ok: true, status: 204, headers: { get: () => null } }) });
  await src.pollOnce(); assert.equal(track, null);
});
