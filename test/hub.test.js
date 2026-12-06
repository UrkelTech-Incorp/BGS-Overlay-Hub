const test = require('node:test'); const assert = require('node:assert');
const WebSocket = require('ws'); const os = require('os'); const path = require('path'); const fs = require('fs');
const { createHub } = require('../src/hub');
const { sampleArt } = require('../src/sources/mock');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hub-'));
async function boot(extra = {}) {
  const hub = createHub({ port: 0, host: '127.0.0.1', configFile: null, platform: 'linux', spotifyTokenFile: path.join(tmp(), 't.json'), log: () => {}, ...extra });
  const port = await hub.start();
  return { hub, port };
}
function client(port, hello) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`); ws.msgs = [];
    ws.on('message', (d) => ws.msgs.push(JSON.parse(String(d))));
    ws.on('open', () => { if (hello) ws.send(JSON.stringify(hello)); resolve(ws); });
  });
}
const until = async (fn, ms = 2000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 15)); } throw new Error('timeout'); };
const lastState = (ws) => [...ws.msgs].reverse().find((m) => m.type === 'state');

test('phone nowPlaying (Aurasonic protocol) is broadcast to overlays with art served locally', async () => {
  const { hub, port } = await boot();
  const overlay = await client(port, { type: 'hello', role: 'overlay' });
  const phone = await client(port, { type: 'hello', role: 'phone', client: 'android', name: 'Aurasonic Link' });
  phone.send(JSON.stringify({ type: 'nowPlaying', title: 'Phone Song', artist: 'Phone Artist', album: 'Alb', positionMs: 1000, durationMs: 90000, playing: true, packageName: 'com.soundcloud.android', source: 'companion', artwork: sampleArt(0).split(',')[1] }));
  const st = await until(() => { const s = lastState(overlay); return s && s.track && s.track.title === 'Phone Song' && s; });
  assert.equal(st.activeSource, 'phone'); assert.equal(st.track.artist, 'Phone Artist'); assert.equal(st.track.playing, true);
  assert.match(st.track.art, /^\/art\/[0-9a-f]{16}$/);
  const r = await fetch(`http://127.0.0.1:${port}${st.track.art}`); assert.equal(r.status, 200);
  assert.ok((await r.arrayBuffer()).byteLength > 100);
  assert.equal(st.sources.phone.state, 'ok');
  // phone cleared -> overlay gets track:null once nothing is held (phone disconnects)
  phone.close(); await until(() => { const s = lastState(overlay); return s && s.track === null; });
  overlay.close(); await hub.stop();
});
test('audio frames from the phone are relayed to overlays only', async () => {
  const { hub, port } = await boot();
  const overlay = await client(port, { type: 'hello', role: 'overlay' });
  const phone = await client(port, { type: 'hello', role: 'phone' });
  const other = await client(port, { type: 'hello', role: 'phone' });
  phone.send(JSON.stringify({ type: 'audio', level: 0.5, bass: 0.9, mid: 0.2, treble: 0.1, beat: true, fft: [1, 2, 3] }));
  const a = await until(() => overlay.msgs.find((m) => m.type === 'audio'));
  assert.equal(a.beat, true); assert.equal(a.bass, 0.9); assert.deepEqual(a.fft, [1, 2, 3]);
  await new Promise((r) => setTimeout(r, 60)); assert.ok(!other.msgs.some((m) => m.type === 'audio'), 'other phones should not get audio');
  // an overlay must not be able to inject now-playing data
  overlay.send(JSON.stringify({ type: 'nowPlaying', title: 'Evil', playing: true }));
  await new Promise((r) => setTimeout(r, 80)); assert.ok(!(lastState(overlay).track && lastState(overlay).track.title === 'Evil'));
  [overlay, phone, other].forEach((w) => w.close()); await hub.stop();
});
test('priority: phone beats Last.fm; falls back to Last.fm when phone is paused', async () => {
  const lf = { recenttracks: { track: [{ name: 'LF Song', artist: { '#text': 'LF Band' }, album: { '#text': '' }, image: [], '@attr': { nowplaying: 'true' } }] } };
  const fetchFn = async (url) => ({ ok: true, json: async () => (String(url).includes('track.getInfo') ? { track: { duration: '1000' } } : lf) });
  const { hub, port } = await boot({ fetchFn });
  hub.cfg.update({ sources: { lastfm: { enabled: true, username: 'tee', apiKey: 'k' } } });
  const overlay = await client(port, { type: 'hello', role: 'overlay' });
  await hub.sources.lastfm.pollOnce(); hub.sources.lastfm.stop();
  await until(() => { const s = lastState(overlay); return s && s.track && s.track.title === 'LF Song'; });
  const phone = await client(port, { type: 'hello', role: 'phone' });
  phone.send(JSON.stringify({ type: 'nowPlaying', title: 'Phone Song', playing: true }));
  await until(() => lastState(overlay).track.title === 'Phone Song');
  phone.send(JSON.stringify({ type: 'nowPlaying', title: 'Phone Song', playing: false }));
  await until(() => lastState(overlay).track.title === 'LF Song');
  assert.equal(lastState(overlay).activeSource, 'lastfm');
  overlay.close(); phone.close(); await hub.stop();
});
test('sample song API, config API and secret masking (loopback only)', async () => {
  const { hub, port } = await boot();
  const base = `http://127.0.0.1:${port}`;
  const overlay = await client(port, { type: 'hello', role: 'overlay' });
  await fetch(base + '/api/test', { method: 'POST', body: JSON.stringify({ on: true, index: 1 }) });
  const st = await until(() => { const s = lastState(overlay); return s && s.track && /Crimson/.test(s.track.title) && s; });
  assert.equal(st.activeSource, 'test');
  await fetch(base + '/api/test', { method: 'POST', body: JSON.stringify({ on: false }) });
  await until(() => lastState(overlay).track === null);
  let cfg = await (await fetch(base + '/api/config', { method: 'POST', body: JSON.stringify({ sources: { lastfm: { username: 'tee', apiKey: 'SECRETKEY' } }, overlay: { theme: 'aurasonic' } }) })).json();
  assert.equal(cfg.sources.lastfm.apiKey, '••••••••'); assert.equal(hub.cfg.get().sources.lastfm.apiKey, 'SECRETKEY');
  await fetch(base + '/api/config', { method: 'POST', body: JSON.stringify({ sources: { lastfm: { apiKey: '••••••••', username: 'tee2' } } }) });
  assert.equal(hub.cfg.get().sources.lastfm.apiKey, 'SECRETKEY'); assert.equal(hub.cfg.get().sources.lastfm.username, 'tee2');
  const s2 = await until(() => { const s = lastState(overlay); return s && s.overlay.theme === 'aurasonic' && s; });
  assert.equal(s2.overlay.theme, 'aurasonic');
  overlay.close(); await hub.stop();
});
test('every overlay page and the settings page are served; unknown overlay is 404', async () => {
  const { hub, port } = await boot(); const base = `http://127.0.0.1:${port}`;
  const { OVERLAYS } = require('../src/hub');
  assert.ok(OVERLAYS.length >= 15);
  for (const o of OVERLAYS) { const r = await fetch(`${base}/overlay/${o}`); assert.equal(r.status, 200, o); assert.match(await r.text(), /\/lib\/hub\.js/); }
  assert.equal((await fetch(`${base}/overlay/nope`)).status, 404);
  assert.equal((await fetch(`${base}/`)).status, 200); assert.equal((await fetch(`${base}/lib/hub.js`)).status, 200);
  assert.equal((await fetch(`${base}/../package.json`)).status, 404);
  assert.equal((await fetch(`${base}/%2e%2e/package.json`)).status, 404);
  const info = await (await fetch(base + '/api/info')).json(); assert.match(info.spotifyRedirect, /^http:\/\/127\.0\.0\.1:\d+\/spotify\/callback$/);
  await hub.stop();
});
test('position advances while playing (server extrapolates) and stays put when paused', async () => {
  const { hub, port } = await boot();
  const phone = await client(port, { type: 'hello', role: 'phone' });
  phone.send(JSON.stringify({ type: 'nowPlaying', title: 'T', playing: true, positionMs: 1000, durationMs: 100000 }));
  await until(() => hub.getState() && hub.getState().track);
  await new Promise((r) => setTimeout(r, 150));
  const s = await hub.buildState(); assert.ok(s.track.positionMs >= 1100, 'extrapolated ' + s.track.positionMs);
  phone.send(JSON.stringify({ type: 'nowPlaying', title: 'T', playing: false, positionMs: 5000, durationMs: 100000 }));
  await until(() => hub.getState().track && hub.getState().track.playing === false);
  await new Promise((r) => setTimeout(r, 100)); assert.equal((await hub.buildState()).track.positionMs, 5000);
  phone.close(); await hub.stop();
});
