const test = require('node:test'); const assert = require('node:assert');
const { EventEmitter } = require('events'); const WebSocket = require('ws');
const os = require('os'); const path = require('path'); const fs = require('fs');
const { PcAudioSource } = require('../src/sources/pcaudio');
const { createHub } = require('../src/hub');

const fft = (v) => Array.from({ length: 128 }, () => v);
const audioLine = (o = {}) => JSON.stringify({ type: 'audio', level: 0.4, bass: 0.6, mid: 0.3, treble: 0.1, beat: false, silent: false, fft: fft(100), ...o });
function fakeProc() {
  const p = new EventEmitter(); p.stdout = new EventEmitter(); p.stdout.setEncoding = () => {}; p.stderr = new EventEmitter(); p.kill = () => { p.killed = true; p.emit('exit', 0); };
  return p;
}
const until = async (fn, ms = 2000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 15)); } throw new Error('timeout'); };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pca-'));
function client(port, hello) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`); ws.msgs = [];
    ws.on('message', (d) => ws.msgs.push(JSON.parse(String(d))));
    ws.on('open', () => { if (hello) ws.send(JSON.stringify(hello)); resolve(ws); });
  });
}

test('PcAudioSource: parses helper lines (BOM, split chunks, status, garbage) and launches powershell with the hub pid', () => {
  const procs = [], frames = [], st = []; let call;
  const src = new PcAudioSource({ onFrame: (f) => frames.push(f), onStatus: (s, m) => st.push([s, m]), platform: 'win32', pid: 4242, scriptPath: 'X:\\pc-audio.ps1', spawnFn: (...a) => { call = a; const p = fakeProc(); procs.push(p); return p; } });
  src.start();
  assert.equal(call[0], 'powershell.exe'); assert.ok(call[1].includes('-File') && call[1].includes('X:\\pc-audio.ps1'));
  assert.deepEqual(call[1].slice(-2), ['-HubPid', '4242']); assert.equal(call[2].windowsHide, true);
  const line = audioLine({ beat: true });
  procs[0].stdout.emit('data', '\uFEFF{"type":"status","state":"ok","message":"Capturing Speakers (48000 Hz)"}\nnot json\n' + line.slice(0, 30));
  procs[0].stdout.emit('data', line.slice(30) + '\n');
  assert.equal(frames.length, 1); assert.equal(frames[0].beat, true); assert.equal(frames[0].fft.length, 128);
  assert.deepEqual(st.at(-1), ['ok', 'Capturing Speakers (48000 Hz)']);
  procs[0].stdout.emit('data', '{"type":"status","state":"waiting","message":"Audio device changed, reconnecting"}\n');
  assert.equal(st.at(-1)[0], 'waiting');
  src.stop(); assert.equal(procs[0].killed, true);
});

test('PcAudioSource: restarts after the helper exits, off/unavailable states, no spawn', () => {
  let n = 0; const st = [];
  const timers = []; const realSet = global.setTimeout; global.setTimeout = (fn, ms) => { timers.push([fn, ms]); return 0; };
  try {
    const procs = [];
    const src = new PcAudioSource({ onFrame() {}, onStatus: (s, m) => st.push([s, m]), platform: 'win32', spawnFn: () => { n++; const p = fakeProc(); procs.push(p); return p; } });
    src.start(); procs[0].emit('exit', 1);
    assert.equal(st.at(-1)[0], 'error'); assert.equal(timers.length, 1); assert.equal(timers[0][1], 1000);
    timers[0][0](); assert.equal(n, 2);
    procs[1].stdout.emit('data', audioLine() + '\n'); procs[1].emit('exit', 1); assert.equal(timers.at(-1)[1], 1000, 'a working run resets the back-off');
    src.stop(); timers.at(-1)[0](); assert.equal(n, 2, 'no restart after stop');
  } finally { global.setTimeout = realSet; }
  const off = []; new PcAudioSource({ onFrame() {}, onStatus: (s) => off.push(s), platform: 'win32', enabled: false, spawnFn: () => { throw new Error('no'); } }).start();
  const lin = []; new PcAudioSource({ onFrame() {}, onStatus: (s) => lin.push(s), platform: 'linux', spawnFn: () => { throw new Error('no'); } }).start();
  assert.deepEqual(off, ['off']); assert.deepEqual(lin, ['unavailable']);
});

async function boot(extra = {}) {
  const procs = []; const clock = { t: Date.now() };
  const hub = createHub({ port: 0, host: '127.0.0.1', configFile: null, platform: 'win32', spotifyTokenFile: path.join(tmp(), 't.json'), log: () => {}, artLookup: false, now: () => clock.t,
    smtcScript: 'none', spawnFn: () => fakeProc(), pcAudioSpawnFn: () => { const p = fakeProc(); procs.push(p); return p; }, ...extra });
  const port = await hub.start();
  return { hub, port, procs, clock };
}
const audioMsgs = (ws) => ws.msgs.filter((m) => m.type === 'audio');
const lastState = (ws) => [...ws.msgs].reverse().find((m) => m.type === 'state');

test('hub: PC helper frames reach overlays tagged src=pc; phone takes over and hands back', async () => {
  const { hub, port, procs, clock } = await boot();
  const overlay = await client(port, { type: 'hello', role: 'overlay' });
  procs[0].stdout.emit('data', '{"type":"status","state":"ok","message":"Capturing Speakers"}\n' + audioLine({ bass: 0.77 }) + '\n');
  const a = await until(() => audioMsgs(overlay)[0]);
  assert.equal(a.src, 'pc'); assert.equal(a.bass, 0.77); assert.equal(a.fft.length, 128);
  const st = await until(() => { const s = lastState(overlay); return s && s.audio.active === 'pc' && s; });
  assert.equal(st.sources.pcaudio.state, 'ok'); assert.match(st.sources.pcaudio.message, /Speakers/);

  const phone = await client(port, { type: 'hello', role: 'phone' });
  phone.send(JSON.stringify({ type: 'audio', level: 0.5, bass: 0.1, mid: 0.2, treble: 0.3, beat: false, fft: [9, 9, 9] }));
  await until(() => audioMsgs(overlay).some((m) => m.src === 'phone'));
  const before = audioMsgs(overlay).length;
  procs[0].stdout.emit('data', audioLine() + '\n'); await new Promise((r) => setTimeout(r, 50));
  assert.equal(audioMsgs(overlay).length, before, 'PC frames dropped while the phone is fresh');
  await until(() => { const s = lastState(overlay); return s && s.audio.active === 'phone'; });

  clock.t += 1500;                                            // phone goes quiet for 1.5 s
  procs[0].stdout.emit('data', audioLine({ bass: 0.55 }) + '\n');
  await until(() => audioMsgs(overlay).some((m) => m.src === 'pc' && m.bass === 0.55));
  [overlay, phone].forEach((w) => w.close()); await hub.stop();
});

test('hub: phone disconnect hands over to PC audio immediately; tester/feed-audio counts as phone', async () => {
  const { hub, port, procs } = await boot();
  const overlay = await client(port, { type: 'hello', role: 'overlay' });
  const tester = await client(port, { type: 'hello', role: 'tester' });
  tester.send(JSON.stringify({ type: 'audio', level: 1, bass: 1, mid: 1, treble: 1, fft: [1] }));
  await until(() => audioMsgs(overlay).some((m) => m.src === 'phone'));
  tester.close(); await new Promise((r) => setTimeout(r, 60));
  procs[0].stdout.emit('data', audioLine({ mid: 0.42 }) + '\n');
  await until(() => audioMsgs(overlay).some((m) => m.src === 'pc' && m.mid === 0.42));
  overlay.close(); await hub.stop();
});

test('hub: external feeder with hello role pc-audio works over WebSocket; overlays cannot inject audio', async () => {
  const { hub, port } = await boot({ platform: 'linux' });
  const overlay = await client(port, { type: 'hello', role: 'overlay' });
  const pc = await client(port, { type: 'hello', role: 'pc-audio', name: 'bridge' });
  const evil = await client(port, { type: 'hello', role: 'overlay' });
  evil.send(JSON.stringify({ type: 'audio', level: 1, fft: [255] }));
  await new Promise((r) => setTimeout(r, 60)); assert.equal(audioMsgs(overlay).length, 0);
  pc.send(JSON.stringify({ type: 'audio', level: 0.3, bass: 0.2, mid: 0.2, treble: 0.2, beat: true, fft: fft(50) }));
  const a = await until(() => audioMsgs(overlay)[0]); assert.equal(a.src, 'pc'); assert.equal(a.beat, true);
  [overlay, pc, evil].forEach((w) => w.close()); await hub.stop();
});

test('hub: --no-pc-audio / sources.pcaudio.enabled=false never launches the helper; audio.active is null with no feed', async () => {
  let spawned = 0;
  const { hub, port } = await boot({ pcAudio: false, pcAudioSpawnFn: () => { spawned++; return fakeProc(); } });
  const overlay = await client(port, { type: 'hello', role: 'overlay' });
  const st = await until(() => lastState(overlay));
  assert.equal(spawned, 0); assert.equal(st.sources.pcaudio.state, 'off'); assert.equal(st.audio.active, null);
  overlay.close(); await hub.stop();
});

test('hub on Linux: PC audio reports "unavailable" and nothing breaks', async () => {
  const { hub, port } = await boot({ platform: 'linux' });
  const overlay = await client(port, { type: 'hello', role: 'overlay' });
  const st = await until(() => lastState(overlay)); assert.equal(st.sources.pcaudio.state, 'unavailable');
  overlay.close(); await hub.stop();
});
