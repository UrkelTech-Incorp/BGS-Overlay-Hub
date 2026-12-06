const test = require('node:test'); const assert = require('node:assert');
const { EventEmitter } = require('events');
const { SmtcSource, pickSession } = require('../src/sources/smtc');

// Lines in the exact shape windows/smtc.ps1 prints.
const L = (sessions, current) => JSON.stringify({ current, sessions });
const aimp = { app: 'AIMP.exe', status: 'Playing', title: 'Song', artist: 'Band', album: 'LP', posMs: 12000, durMs: 180000, art: 'QUJD' };
const chrome = { app: 'chrome.exe', status: 'Paused', title: 'Tab song', artist: 'SC Artist', album: '', posMs: 5, durMs: 1000, art: null };

test('pickSession prefers playing, then Windows current, honours ignore list', () => {
  assert.equal(pickSession({ sessions: [chrome, aimp], current: 'chrome.exe' }).app, 'AIMP.exe');
  assert.equal(pickSession({ sessions: [chrome, { ...aimp, status: 'Paused' }], current: 'chrome.exe' }).app, 'chrome.exe');
  assert.equal(pickSession({ sessions: [chrome, aimp], current: 'x' }, ['aimp']).app, 'chrome.exe');
  assert.equal(pickSession({ sessions: [{ ...aimp, title: '' }] }), null);
});
function make() {
  const out = { track: undefined, status: null };
  const src = new SmtcSource({ getCfg: () => ({ sources: { smtc: { ignoreApps: [] } }, cleanTitles: false }), onTrack: (t) => (out.track = t), onStatus: (s, m) => (out.status = s), platform: 'win32' });
  return { src, out };
}
test('handleLine: AIMP session becomes a normalized track with art', () => {
  const { src, out } = make();
  src.handleLine('\uFEFF' + L([aimp], 'AIMP.exe'));
  assert.equal(out.track.title, 'Song'); assert.equal(out.track.app, 'AIMP'); assert.equal(out.track.playing, true);
  assert.equal(out.track.positionMs, 12000); assert.equal(out.track.durationMs, 180000);
  assert.equal(out.track.art, 'data:image/jpeg;base64,QUJD');
  // art is only sent once per track: later lines (art=null) must keep it
  src.handleLine(L([{ ...aimp, art: null, posMs: 13000 }], 'AIMP.exe'));
  assert.equal(out.track.art, 'data:image/jpeg;base64,QUJD'); assert.equal(out.track.positionMs, 13000);
  // new track: stale art must not be reused
  src.handleLine(L([{ ...aimp, title: 'Next', art: null }], 'AIMP.exe'));
  assert.equal(out.track.art, null);
});
test('handleLine: browser SoundCloud is labelled as a browser, no sessions clears', () => {
  const { src, out } = make();
  src.handleLine(L([{ ...chrome, status: 'Playing' }], 'chrome.exe'));
  assert.equal(out.track.app, 'Chrome (browser)');
  src.handleLine(L([], null)); assert.equal(out.track, null);
  src.handleLine('not json'); src.handleLine('');
  src.handleLine(JSON.stringify({ error: 'boom' })); assert.equal(out.status, 'error');
});
test('not on Windows: reports unavailable and never spawns', () => {
  let spawned = false; const out = {};
  const src = new SmtcSource({ getCfg: () => ({ sources: { smtc: {} } }), onTrack: () => {}, onStatus: (s) => (out.s = s), platform: 'linux', spawnFn: () => { spawned = true; } });
  src.start(); assert.equal(out.s, 'unavailable'); assert.equal(spawned, false);
});
test('on Windows: spawns powershell.exe with the script and parses chunked stdout', () => {
  const proc = new EventEmitter(); proc.stdout = new EventEmitter(); proc.stdout.setEncoding = () => {}; proc.stderr = new EventEmitter(); proc.kill = () => {};
  let call; const out = {};
  const src = new SmtcSource({ getCfg: () => ({ sources: { smtc: { ignoreApps: [] } } }), onTrack: (t) => (out.t = t), onStatus: () => {}, platform: 'win32', spawnFn: (...a) => { call = a; return proc; } });
  src.start();
  assert.equal(call[0], 'powershell.exe'); assert.ok(call[1].includes('-File') && call[1].some((a) => a.endsWith('smtc.ps1')));
  const line = L([aimp], 'AIMP.exe') + '\n';
  proc.stdout.emit('data', line.slice(0, 20)); proc.stdout.emit('data', line.slice(20));
  assert.equal(out.t.title, 'Song'); src.stop();
});
