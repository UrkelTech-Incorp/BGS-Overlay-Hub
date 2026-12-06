const test = require('node:test'); const assert = require('node:assert');
const { normalizeTrack, friendlyApp, normalizeArt, cleanTitle, isBrowserApp } = require('../src/normalize');

test('normalizeTrack trims, clamps position and builds a stable key', () => {
  const t = normalizeTrack({ title: '  Song \n One ', artist: 'A', album: 'B', positionMs: 999999, durationMs: 1000, playing: 1 }, 'smtc');
  assert.equal(t.title, 'Song One'); assert.equal(t.positionMs, 1000); assert.equal(t.playing, true);
  assert.equal(t.key, 'song one|a|b'); assert.equal(t.source, 'smtc');
});
test('no title means nothing to show', () => {
  assert.equal(normalizeTrack({ title: '  ' }, 'phone'), null);
  assert.equal(normalizeTrack(null, 'phone'), null);
});
test('friendly app names (AIMP, browsers, unknown ids)', () => {
  assert.equal(friendlyApp('AIMP.exe'), 'AIMP');
  assert.equal(friendlyApp('Spotify.exe'), 'Spotify');
  assert.equal(friendlyApp('Chrome'), 'Chrome');
  assert.equal(friendlyApp('MSEdge'), 'Edge');
  assert.equal(friendlyApp('Contoso.CoolPlayer_8wekyb3d8bbwe!App'), 'CoolPlayer');
  assert.ok(isBrowserApp('chrome.exe')); assert.ok(!isBrowserApp('AIMP.exe'));
});
test('artwork: data urls, http urls and bare base64 from the phone', () => {
  assert.equal(normalizeArt('https://x/y.jpg'), 'https://x/y.jpg');
  assert.equal(normalizeArt('nope'), null);
  const b64 = '/9j/' + 'A'.repeat(300);
  assert.ok(normalizeArt(b64).startsWith('data:image/jpeg;base64,'));
  assert.ok(normalizeArt('iVBOR' + 'A'.repeat(300)).startsWith('data:image/png;base64,'));
});
test('cleanTitle strips video noise only when asked', () => {
  assert.equal(cleanTitle('Song (Official Video)'), 'Song');
  assert.equal(normalizeTrack({ title: 'Song [Official Audio]' }, 'x', { cleanTitles: true }).title, 'Song');
  assert.equal(normalizeTrack({ title: 'Song (Official Video)' }, 'x').title, 'Song (Official Video)');
});
