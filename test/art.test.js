// Current-track album artwork: one local, CORS-safe, cache-busted image for every source,
// shown by the 17 styles that display the cover (BGS.bindArt).
const test = require('node:test'); const assert = require('node:assert');
const WebSocket = require('ws'); const os = require('os'); const path = require('path'); const fs = require('fs');
const { createHub } = require('../src/hub');
const { ArtStore, sniffType } = require('../src/art');
const { LastFmSource, parseInfoArt } = require('../src/sources/lastfm');
const { SmtcSource } = require('../src/sources/smtc');

const ROOT = path.join(__dirname, '..');
const PNG = fs.readFileSync(path.join(ROOT, 'public', 'samples', 'cover-0.png'));
const PNG2 = fs.readFileSync(path.join(ROOT, 'public', 'samples', 'cover-1.png'));
const b64 = (b) => b.toString('base64');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'art-'));
async function boot(extra = {}) {
  const hub = createHub({ port: 0, host: '127.0.0.1', configFile: null, platform: 'linux', spotifyTokenFile: path.join(tmp(), 't.json'), log: () => {}, ...extra });
  const port = await hub.start();
  return { hub, port, base: `http://127.0.0.1:${port}` };
}
function client(port, hello) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`); ws.msgs = [];
    ws.on('message', (d) => ws.msgs.push(JSON.parse(String(d))));
    ws.on('open', () => { if (hello) ws.send(JSON.stringify(hello)); resolve(ws); });
  });
}
const until = async (fn, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 15)); } throw new Error('timeout'); };
const lastState = (ws) => [...ws.msgs].reverse().find((m) => m.type === 'state');

test('sniffType recognises image formats by magic bytes', () => {
  assert.equal(sniffType(PNG), 'image/png');
  assert.equal(sniffType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), 'image/jpeg');
  assert.equal(sniffType(Buffer.from('RIFF\0\0\0\0WEBPVP8 ')), 'image/webp');
  assert.equal(sniffType(Buffer.from('GIF89a\0\0\0\0\0\0')), 'image/gif');
  assert.equal(sniffType(Buffer.from('BM\0\0\0\0\0\0\0\0\0\0')), 'image/bmp');
  assert.equal(sniffType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), 'image/svg+xml');
  assert.equal(sniffType(Buffer.from('not an image')), null);
});

test('ArtStore: local sample paths stay inside public/, remote octet-stream images are accepted', async () => {
  const store = new ArtStore({ fetchFn: async () => ({ ok: true, headers: new Headers({ 'content-type': 'application/octet-stream' }), arrayBuffer: async () => PNG }) });
  const u = await store.resolve('/samples/cover-0.png');
  assert.match(u, /^\/art\/[0-9a-f]{16}$/);
  assert.equal(store.get(u.slice(5)).type, 'image/png');
  assert.equal(await store.resolve('/../package.json'), null);
  assert.equal(await store.resolve('/samples/does-not-exist.png'), null);
  const r = await store.resolve('https://cdn.example/cover.bin');
  assert.match(r, /^\/art\/[0-9a-f]{16}$/);
  const bad = new ArtStore({ fetchFn: async () => ({ ok: true, headers: new Headers({ 'content-type': 'text/html' }), arrayBuffer: async () => Buffer.from('<html>nope</html>') }) });
  assert.equal(await bad.resolve('https://cdn.example/page'), null);
});

test('/art/current serves the current cover with CORS + cache-busting id, 404 when there is none', async () => {
  const { hub, port, base } = await boot();
  const overlay = await client(port, { type: 'hello', role: 'overlay' });
  let r = await fetch(base + '/art/current');
  assert.equal(r.status, 404); assert.equal(r.headers.get('access-control-allow-origin'), '*');
  const phone = await client(port, { type: 'hello', role: 'phone' });
  phone.send(JSON.stringify({ type: 'nowPlaying', title: 'A', artist: 'X', playing: true, artwork: 'data:image/png;base64,' + b64(PNG) }));
  const st = await until(() => { const s = lastState(overlay); return s && s.track && s.track.art && s; });
  assert.equal(st.track.art, '/art/' + st.track.artId);
  r = await fetch(base + '/art/current');
  assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/png');
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
  assert.match(r.headers.get('cache-control'), /no-cache/);
  assert.equal(r.headers.get('etag'), `"${st.track.artId}"`);
  assert.ok(Buffer.from(await r.arrayBuffer()).equals(PNG));
  const id1 = st.track.artId;
  const byId = await fetch(base + st.track.art);
  assert.match(byId.headers.get('cache-control'), /immutable/); assert.equal(byId.headers.get('access-control-allow-origin'), '*');
  // next track with a different cover -> new id, /art/current changes
  phone.send(JSON.stringify({ type: 'nowPlaying', title: 'B', artist: 'X', playing: true, artwork: 'data:image/png;base64,' + b64(PNG2) }));
  const st2 = await until(() => { const s = lastState(overlay); return s && s.track && s.track.title === 'B' && s.track.artId && s; });
  assert.notEqual(st2.track.artId, id1);
  assert.ok(Buffer.from(await (await fetch(base + '/art/current')).arrayBuffer()).equals(PNG2));
  [overlay, phone].forEach((w) => w.close()); await hub.stop();
});

test('Aurasonic phone app: artwork accepted under any of the known field names', async () => {
  const { hub, port, base } = await boot();
  const overlay = await client(port, { type: 'hello', role: 'overlay' });
  const phone = await client(port, { type: 'hello', role: 'phone' });
  const fields = ['artwork', 'art', 'albumArt', 'artworkUrl', 'cover', 'image'];
  for (let i = 0; i < fields.length; i++) {
    const title = 'Field ' + fields[i];
    phone.send(JSON.stringify({ type: 'nowPlaying', title, artist: 'X', playing: true, [fields[i]]: b64(i % 2 ? PNG2 : PNG) }));
    const st = await until(() => { const s = lastState(overlay); return s && s.track && s.track.title === title && s; });
    assert.match(st.track.art || '', /^\/art\/[0-9a-f]{16}$/, fields[i]);
    assert.ok(Buffer.from(await (await fetch(base + st.track.art)).arrayBuffer()).equals(i % 2 ? PNG2 : PNG), fields[i]);
  }
  [overlay, phone].forEach((w) => w.close()); await hub.stop();
});

test('Last.fm: falls back to the track.getInfo album image when recent tracks has none', async () => {
  const blank = 'https://lastfm.freetls.fastly.net/i/u/300x300/2a96cbd8b46e442fc41c2b86b821562f.png';
  const recent = { recenttracks: { track: [{ name: 'Song', artist: { '#text': 'Band' }, album: { '#text': 'LP' }, image: [{ '#text': blank }], '@attr': { nowplaying: 'true' } }] } };
  const info = { track: { duration: '200000', album: { image: [{ '#text': 'https://i/s.png' }, { '#text': 'https://i/xl.png' }] } } };
  const f = async (url) => ({ ok: true, json: async () => (String(url).includes('track.getInfo') ? info : recent) });
  let got = null;
  const src = new LastFmSource({ getCfg: () => ({ sources: { lastfm: { enabled: true, username: 'tee', apiKey: 'K' } } }), onTrack: (t) => (got = t), onStatus: () => {}, fetchFn: f });
  await src.pollOnce(); src.stop();
  assert.equal(got.art, 'https://i/xl.png'); assert.equal(got.durationMs, 200000);
  assert.equal(parseInfoArt({ track: { album: { image: [{ '#text': blank }] } } }), null);
  assert.equal(parseInfoArt({}), null);
});

test('Windows media session (AIMP/VLC/foobar/browser SoundCloud): late thumbnail arrives and keeps its real type', () => {
  let got = null;
  const src = new SmtcSource({ getCfg: () => ({ sources: { smtc: { ignoreApps: [] } }, cleanTitles: false }), onTrack: (t) => (got = t), onStatus: () => {}, platform: 'win32' });
  const s = { app: 'vlc.exe', status: 'Playing', title: 'Song', artist: 'Band', album: '', posMs: 1, durMs: 2, art: null };
  src.handleLine(JSON.stringify({ current: 'vlc.exe', sessions: [s] }));
  assert.equal(got.art, null, 'title first, no thumbnail yet');
  src.handleLine(JSON.stringify({ current: 'vlc.exe', sessions: [{ ...s, art: b64(PNG) }] }));
  assert.equal(got.title, 'Song'); assert.ok(got.art.startsWith('data:image/png;base64,'), 'PNG thumbnail stays PNG');
  src.handleLine(JSON.stringify({ current: 'vlc.exe', sessions: [{ ...s, art: null, posMs: 900 }] }));
  assert.ok(got.art.startsWith('data:image/png;base64,'), 'cached for later lines');
  const ps = fs.readFileSync(path.join(ROOT, 'windows', 'smtc.ps1'), 'utf8');
  assert.doesNotMatch(ps, /artTries/, 'no 4-attempt cap on thumbnail retries');
  assert.match(ps, /\$ageSec -lt 15/);
});

const ART_STYLES = ['card', 'chrome', 'vinyl', 'spectrum', 'glitch', 'minimal', 'pulse', 'splash', 'waveform', 'drip', 'hex', 'warp', 'ember', 'cube', 'hologram', 'shadow', 'flow'];
const OTHER = ['ticker', 'suit', 'duo', 'fiber', 'cloud', 'city', 'orbit', 'led', 'metal', 'aurora', 'shards'];
test('the 17 requested styles bind the live current-track art; the other 11 are untouched', () => {
  assert.equal(ART_STYLES.length, 17);
  for (const s of ART_STYLES) {
    const html = fs.readFileSync(path.join(ROOT, 'public', 'overlays', s + '.html'), 'utf8');
    assert.match(html, /BGS\.bindArt\(/, s + ' uses BGS.bindArt');
    assert.doesNotMatch(html, /BGS\.setImg\(/, s + ' no stale setImg on track only');
  }
  for (const s of OTHER) {
    const html = fs.readFileSync(path.join(ROOT, 'public', 'overlays', s + '.html'), 'utf8');
    assert.doesNotMatch(html, /BGS\.bindArt\(|BGS\.bindTint\(/, s + ' unchanged');
  }
  const hub = fs.readFileSync(path.join(ROOT, 'public', 'lib', 'hub.js'), 'utf8');
  assert.match(hub, /BGS\.on\('art', refreshArt\)/, 'late art updates the boxes');
  assert.match(hub, /BGS\.artPlaceholder = '\/samples\/bgs-placeholder\.png'/);
  const css = fs.readFileSync(path.join(ROOT, 'public', 'lib', 'base.css'), 'utf8');
  assert.match(css, /\.bgs-art>img\.ba,\.bgs-art>img\.bb\{[^}]*transition:opacity \.8s/);
  assert.ok(fs.existsSync(path.join(ROOT, 'public', 'samples', 'bgs-placeholder.png')));
  for (let i = 0; i < 4; i++) assert.ok(fs.existsSync(path.join(ROOT, 'public', 'samples', `cover-${i}.png`)), 'sample cover ' + i);
});
