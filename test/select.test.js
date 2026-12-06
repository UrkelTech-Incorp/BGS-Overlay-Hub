const test = require('node:test'); const assert = require('node:assert');
const { Selector } = require('../src/select');
const { normalizeTrack } = require('../src/normalize');
const T = (title, playing, source = 'x') => normalizeTrack({ title, artist: 'a', playing }, source);
const cfg = (o = {}) => ({ mode: 'auto', priority: ['phone', 'smtc', 'spotify', 'lastfm'], pauseHoldSec: 300, sources: {}, ...o });

test('playing source with highest priority wins', () => {
  const s = new Selector(); s.set('smtc', T('pc', true)); s.set('phone', T('phone', true)); s.set('lastfm', T('lf', true));
  assert.equal(s.select(cfg()).name, 'phone');
});
test('a paused high-priority source does not beat a playing lower one', () => {
  const s = new Selector(); s.set('phone', T('phone', false)); s.set('smtc', T('pc', true));
  assert.equal(s.select(cfg()).name, 'smtc');
});
test('priority order is configurable', () => {
  const s = new Selector(); s.set('phone', T('phone', true)); s.set('smtc', T('pc', true));
  assert.equal(s.select(cfg({ priority: ['smtc', 'phone'] })).name, 'smtc');
});
test('pinned mode ignores other sources', () => {
  const s = new Selector(); s.set('phone', T('phone', true)); s.set('lastfm', T('lf', false));
  assert.equal(s.select(cfg({ mode: 'lastfm' })).name, 'lastfm');
  assert.equal(s.select(cfg({ mode: 'spotify' })), null);
});
test('disabled sources are skipped', () => {
  const s = new Selector(); s.set('phone', T('phone', true)); s.set('smtc', T('pc', true));
  assert.equal(s.select(cfg({ sources: { phone: { enabled: false } } })).name, 'smtc');
});
test('paused track is held for pauseHoldSec, then dropped', () => {
  const s = new Selector(); s.set('smtc', T('pc', false), 1000);
  assert.equal(s.select(cfg(), 1000 + 299000).name, 'smtc');
  assert.equal(s.select(cfg(), 1000 + 301000), null);
  assert.equal(s.select(cfg({ pauseHoldSec: 0 }), 1000 + 9e9).name, 'smtc'); // 0 = forever
});
test('most recently paused wins when nothing plays', () => {
  const s = new Selector(); s.set('phone', T('old', false), 1000); s.set('smtc', T('new', false), 5000);
  assert.equal(s.select(cfg(), 6000).name, 'smtc');
});
test('sample/test song always wins and clears', () => {
  const s = new Selector(); s.set('phone', T('phone', true)); s.set('test', T('sample', true, 'test'));
  assert.equal(s.select(cfg()).name, 'test'); s.clear('test'); assert.equal(s.select(cfg()).name, 'phone');
});
test('changedAt only moves when track or play state changes', () => {
  const s = new Selector(); s.set('smtc', T('a', true), 100); s.set('smtc', T('a', true), 900);
  assert.equal(s.states.get('smtc').changedAt, 100); s.set('smtc', T('a', false), 1200);
  assert.equal(s.states.get('smtc').changedAt, 1200);
});
