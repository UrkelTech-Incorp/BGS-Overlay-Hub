// Spotify artwork: re-hosted locally, borrowed from another source for the same song,
// or looked up publicly (Spotify oEmbed / iTunes Search) when no source has a cover.
const test = require('node:test'); const assert = require('node:assert');
const WebSocket = require('ws'); const os = require('os'); const path = require('path'); const fs = require('fs');
const { createHub } = require('../src/hub');
const { ArtStore, mirrorUrls } = require('../src/art');
const { sameSong, spotifyWebUrl, ArtLookup } = require('../src/artlookup');
const { parseCurrentlyPlaying } = require('../src/sources/spotify');
const { normalizeTrack } = require('../src/normalize');

const ROOT = path.join(__dirname, '..');
const PNG = fs.readFileSync(path.join(ROOT, 'public', 'samples', 'cover-0.png'));
const PNG2 = fs.readFileSync(path.join(ROOT, 'public', 'samples', 'cover-1.png'));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'spart-'));
const imgResp = (buf, type = 'image/jpeg') => ({ ok: true, status: 200, headers: new Headers({ 'content-type': type }), arrayBuffer: async () => buf });
const jsonResp = (j) => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => j });
const notFound = () => ({ ok: false, status: 404, headers: new Headers({ 'content-type': 'text/html' }), arrayBuffer: async () => Buffer.from('<html>') });

async function boot(extra = {}) {
  const hub = createHub({ port: 0, host: '127.0.0.1', configFile: null, platform: 'linux', spotifyTokenFile: path.join(tmp(), 't.json'), log: () => {}, artLookup: false, ...extra });
  const port = await hub.start();
  return { hub, port, base: `http://127.0.0.1:${port}` };
}
function client(port) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`); ws.msgs = [];
    ws.on('message', (d) => ws.msgs.push(JSON.parse(String(d))));
    ws.on('open', () => { ws.send(JSON.stringify({ type: 'hello', role: 'overlay' })); resolve(ws); });
  });
}
const until = async (fn, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 15)); } throw new Error('timeout'); };
const lastState = (ws) => [...ws.msgs].reverse().find((m) => m.type === 'state');
const smtcLine = (s) => JSON.stringify({ current: s.app, sessions: [s] });

test('Spotify Web API cover (i.scdn.co) is downloaded and re-hosted as local /art/<id>', async () => {
  const calls = [];
  const fetchFn = async (u) => { calls.push(String(u)); return String(u).startsWith('https://i.scdn.co/') ? imgResp(PNG) : notFound(); };
  const { hub, port, base } = await boot({ fetchFn });
  hub.sources.spotify.stop();
  hub.cfg.update({ sources: { spotify: { enabled: true } } });
  const overlay = await client(port);
  hub.selector.set('spotify', normalizeTrack({ title: 'Spotify Song', artist: 'Band', art: 'https://i.scdn.co/image/ab67616d0000b273aaaa', playing: true }, 'spotify'));
  await hub.recalc();
  // force recompute
  const st = await until(() => { const s = lastState(overlay); return s && s.track && s.track.title === 'Spotify Song' && s.track.art && s; });
  assert.match(st.track.art, /^\/art\/[0-9a-f]{16}$/);
  const r = await fetch(base + st.track.art);
  assert.equal(r.status, 200); assert.equal(r.headers.get('access-control-allow-origin'), '*');
  assert.ok(Buffer.from(await r.arrayBuffer()).equals(PNG));
  overlay.close(); await hub.stop();
});

test('Spotify CDN mirror: if i.scdn.co fails, the same image id is tried on the other Spotify CDN hosts', async () => {
  const tried = [];
  const store = new ArtStore({ fetchFn: async (u) => { tried.push(String(u)); return String(u).includes('image-cdn-ak.spotifycdn.com') ? imgResp(PNG) : notFound(); } });
  const u = await store.resolve('https://i.scdn.co/image/ab67616d0000b273bbbb');
  assert.match(u, /^\/art\//);
  assert.equal(tried[0], 'https://i.scdn.co/image/ab67616d0000b273bbbb');
  assert.ok(tried.length >= 2);
  assert.deepEqual(mirrorUrls('https://example.com/a.jpg'), ['https://example.com/a.jpg']);
});

test('Spotify currently-playing keeps the Spotify track URL (for oEmbed lookup)', () => {
  const j = { is_playing: true, item: { type: 'track', name: 'S', uri: 'spotify:track:4cOdK2wGLETKBW3PvgPWqT', external_urls: { spotify: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT' }, artists: [{ name: 'A' }], album: { name: 'L', images: [] } } };
  const raw = parseCurrentlyPlaying(j);
  const t = normalizeTrack(raw, 'spotify');
  assert.equal(t.spotifyUrl, 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT');
  assert.equal(spotifyWebUrl('spotify:episode:4cOdK2wGLETKBW3PvgPWqT'), 'https://open.spotify.com/episode/4cOdK2wGLETKBW3PvgPWqT');
});

test('Windows media (Spotify desktop) wins but has no thumbnail: cover is borrowed from the Spotify Web API source for the same song', async () => {
  const fetchFn = async (u) => (String(u).startsWith('https://i.scdn.co/') ? imgResp(PNG2) : notFound());
  const { hub, port, base } = await boot({ fetchFn });
  hub.sources.spotify.stop();
  hub.cfg.update({ sources: { spotify: { enabled: true } } });
  const overlay = await client(port);
  hub.sources.smtc.handleLine(smtcLine({ app: 'Spotify.exe', status: 'Playing', title: 'Blinding Lights', artist: 'The Weeknd', album: 'After Hours', posMs: 1000, durMs: 200000, art: null }));
  hub.selector.set('spotify', normalizeTrack({ title: 'Blinding Lights', artist: 'The Weeknd', album: 'After Hours', art: 'https://i.scdn.co/image/ab67616d0000b273cccc', playing: true }, 'spotify'));
  await hub.recalc();
  const st = await until(() => { const s = lastState(overlay); return s && s.track && s.track.art && s; });
  assert.equal(st.activeSource, 'smtc', 'Windows media still provides the track info');
  assert.equal(st.track.artFrom, 'spotify');
  assert.ok(Buffer.from(await (await fetch(base + st.track.art)).arrayBuffer()).equals(PNG2));
  overlay.close(); await hub.stop();
});

test('a different song in another source is NOT used as the cover', async () => {
  const fetchFn = async (u) => (String(u).startsWith('https://i.scdn.co/') ? imgResp(PNG2) : notFound());
  const { hub, port } = await boot({ fetchFn });
  const overlay = await client(port);
  hub.sources.smtc.handleLine(smtcLine({ app: 'Spotify.exe', status: 'Playing', title: 'Song A', artist: 'Band', album: '', posMs: 1, durMs: 2, art: null }));
  hub.selector.set('spotify', normalizeTrack({ title: 'Song B', artist: 'Band', art: 'https://i.scdn.co/image/ab67616d0000b273dddd', playing: false }, 'spotify'));
  await new Promise((r) => setTimeout(r, 300));
  const st = lastState(overlay);
  assert.equal(st.track.title, 'Song A'); assert.equal(st.track.art, null);
  overlay.close(); await hub.stop();
});

test('no source has art: public lookup (iTunes Search) finds the cover and overlays get it', async () => {
  const fetchFn = async (u) => {
    u = String(u);
    if (u.startsWith('https://itunes.apple.com/search')) return jsonResp({ results: [
      { trackName: 'Other Song', artistName: 'Band', artworkUrl100: 'https://is1.mzstatic.com/x/100x100bb.jpg' },
      { trackName: 'Real Song (Remastered)', artistName: 'Band', artworkUrl100: 'https://is1.mzstatic.com/y/100x100bb.jpg' }] });
    if (u === 'https://is1.mzstatic.com/y/600x600bb.jpg') return imgResp(PNG);
    return notFound();
  };
  const { hub, port, base } = await boot({ fetchFn, artLookup: true });
  const overlay = await client(port);
  hub.sources.smtc.handleLine(smtcLine({ app: 'Spotify.exe', status: 'Playing', title: 'Real Song', artist: 'Band', album: '', posMs: 1, durMs: 2, art: null }));
  const st = await until(() => { const s = lastState(overlay); return s && s.track && s.track.art && s; });
  assert.equal(st.track.artFrom, 'lookup');
  assert.ok(Buffer.from(await (await fetch(base + st.track.art)).arrayBuffer()).equals(PNG));
  overlay.close(); await hub.stop();
});

test('lookup: Spotify oEmbed is used when the Spotify URL is known; results are cached per song', async () => {
  let n = 0;
  const fetchFn = async (u) => { n++; if (String(u).startsWith('https://open.spotify.com/oembed')) return jsonResp({ thumbnail_url: 'https://image-cdn-fa.spotifycdn.com/image/abc' }); return notFound(); };
  const l = new ArtLookup({ fetchFn });
  const t = { title: 'X', artist: 'Y', spotifyUrl: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT' };
  assert.equal(l.get(t), undefined);
  await until(() => l.get(t) !== undefined);
  assert.equal(l.get(t), 'https://image-cdn-fa.spotifycdn.com/image/abc');
  const before = n; l.get(t); assert.equal(n, before, 'cached');
});

test('same-song matching ignores remaster/feat suffixes but not different songs', () => {
  assert.ok(sameSong({ title: 'Song - 2011 Remaster', artist: 'A' }, { title: 'Song', artist: 'A' }));
  assert.ok(sameSong({ title: 'Song (feat. B)', artist: 'A' }, { title: 'Song', artist: 'A, B' }));
  assert.ok(!sameSong({ title: 'Song', artist: 'A' }, { title: 'Song', artist: 'Other' }));
  assert.ok(!sameSong({ title: 'Song One', artist: 'A' }, { title: 'Song Two', artist: 'A' }));
});
