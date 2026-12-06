const test = require('node:test'); const assert = require('node:assert');
const { parseRecentTracks, parseDuration, LastFmSource } = require('../src/sources/lastfm');

const NOWPLAYING = { recenttracks: { track: [{ name: 'Song', artist: { '#text': 'Band' }, album: { '#text': 'LP' }, image: [{ '#text': 'https://i/s.png', size: 'small' }, { '#text': 'https://i/xl.png', size: 'extralarge' }], '@attr': { nowplaying: 'true' } }, { name: 'Older' }] } };
const SCROBBLED = { recenttracks: { track: { name: 'Done', artist: { '#text': 'Band' }, album: { '#text': '' }, image: [{ '#text': 'https://lastfm.freetls.fastly.net/i/u/300x300/2a96cbd8b46e442fc41c2b86b821562f.png' }], date: { uts: '1' } } } };

test('parses now playing track, picks biggest real image', () => {
  const t = parseRecentTracks(NOWPLAYING);
  assert.deepEqual([t.title, t.artist, t.album, t.art, t.playing], ['Song', 'Band', 'LP', 'https://i/xl.png', true]);
});
test('single (non-array) scrobble, blank placeholder art dropped, not playing', () => {
  const t = parseRecentTracks(SCROBBLED);
  assert.equal(t.title, 'Done'); assert.equal(t.art, null); assert.equal(t.playing, false);
});
test('errors and empty replies parse to null', () => {
  assert.equal(parseRecentTracks({ error: 10, message: 'Invalid API key' }), null);
  assert.equal(parseRecentTracks({ recenttracks: { track: [] } }), null);
  assert.equal(parseRecentTracks(null), null);
});
test('duration parse', () => { assert.equal(parseDuration({ track: { duration: '215000' } }), 215000); assert.equal(parseDuration({}), 0); });

function mkFetch(map) {
  const calls = [];
  const fn = async (url) => { calls.push(url); const key = Object.keys(map).find((k) => url.includes(k)); return { ok: true, json: async () => map[key] }; };
  fn.calls = calls; return fn;
}
test('poll: emits normalized track with duration (HTTP mocked)', async () => {
  const f = mkFetch({ getrecenttracks: NOWPLAYING, 'track.getInfo': { track: { duration: '200000' } } });
  let got = null, status = null;
  const src = new LastFmSource({ getCfg: () => ({ sources: { lastfm: { enabled: true, username: 'tee', apiKey: 'KEY' } } }), onTrack: (t) => (got = t), onStatus: (s) => (status = s), fetchFn: f });
  await src.pollOnce();
  assert.equal(got.title, 'Song'); assert.equal(got.durationMs, 200000); assert.equal(got.playing, true); assert.equal(got.source, 'lastfm');
  assert.ok(f.calls[0].includes('user=tee') && f.calls[0].includes('api_key=KEY') && f.calls[0].includes('limit=1')); assert.equal(status, 'ok');
});
test('poll: needs setup / API error', async () => {
  let status = null, got = 'x';
  const src = new LastFmSource({ getCfg: () => ({ sources: { lastfm: { enabled: true, username: '', apiKey: '' } } }), onTrack: (t) => (got = t), onStatus: (s) => (status = s), fetchFn: mkFetch({}) });
  await src.pollOnce(); assert.equal(status, 'needs-setup'); assert.equal(got, null);
  const src2 = new LastFmSource({ getCfg: () => ({ sources: { lastfm: { enabled: true, username: 'u', apiKey: 'bad' } } }), onTrack: () => {}, onStatus: (s, m) => { status = s; got = m; }, fetchFn: mkFetch({ getrecenttracks: { error: 10, message: 'Invalid API key' } }) });
  await src2.pollOnce(); assert.equal(status, 'error'); assert.match(got, /Invalid API key/);
});
