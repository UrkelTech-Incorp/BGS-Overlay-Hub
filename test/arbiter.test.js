const test = require('node:test'); const assert = require('node:assert');
const { AudioArbiter } = require('../src/audio/arbiter');
const mk = (opts) => { const c = { t: 1000 }; const a = new AudioArbiter({ now: () => c.t, ...opts }); return { a, c }; };
const loud = { silent: false }, quiet = { silent: true };

test('nothing connected: nobody wins (overlays simulate)', () => { assert.equal(mk().a.active(), null); });

test('phone preferred while fresh, PC otherwise', () => {
  const { a, c } = mk();
  assert.equal(a.ingest('pc', loud), true);
  assert.equal(a.active(), 'pc');
  assert.equal(a.ingest('phone', loud), true);             // phone arrives -> takes over
  assert.equal(a.ingest('pc', loud), false);               // PC frames are now dropped
  c.t += 900; assert.equal(a.ingest('pc', loud), false, 'phone is 0.9 s old: still fresh');
  c.t += 200; assert.equal(a.ingest('pc', loud), true, 'phone is 1.1 s old: stale, PC takes over');
  assert.equal(a.active(), 'pc');
});

test('PC that only reports silence does not block simulated bars; sound brings it back', () => {
  const { a, c } = mk();
  a.ingest('pc', loud); assert.equal(a.active(), 'pc');
  for (let i = 0; i < 20; i++) { c.t += 100; a.ingest('pc', quiet); }   // 2 s of silence: still relayed (tails, brief pauses)
  assert.equal(a.active(), 'pc');
  for (let i = 0; i < 15; i++) { c.t += 100; a.ingest('pc', quiet); }   // 3.5 s total
  assert.equal(a.active(), null);
  assert.equal(a.ingest('pc', loud), true); assert.equal(a.active(), 'pc');
});

test('PC feed stops (helper died) -> falls back to null after 1 s', () => {
  const { a, c } = mk(); a.ingest('pc', loud); c.t += 999; assert.equal(a.active(), 'pc'); c.t += 2; assert.equal(a.active(), null);
});

test('order is configurable: PC first beats the phone', () => {
  const { a } = mk({ order: ['pc', 'phone'] });
  a.ingest('phone', loud); assert.equal(a.active(), 'phone');
  assert.equal(a.ingest('pc', loud), true); assert.equal(a.active(), 'pc'); assert.equal(a.ingest('phone', loud), false);
  a.setOrder(['phone', 'pc']); assert.equal(a.active(), 'phone');
  a.setOrder(['pc']); assert.deepEqual(a.order, ['pc', 'phone'], 'missing sources are appended');
  a.setOrder(['bogus', 'phone']); assert.deepEqual(a.order, ['phone', 'pc']);
});

test('drop() clears a disconnected source immediately', () => {
  const { a } = mk(); a.ingest('phone', loud); a.ingest('pc', loud); assert.equal(a.active(), 'phone');
  a.drop('phone'); assert.equal(a.active(), 'pc');
});
