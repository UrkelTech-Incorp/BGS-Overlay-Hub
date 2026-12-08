#!/usr/bin/env node
// Regenerates test/fixtures/pcdsp-golden.json (and optionally the raw float32 input for the Mono check).
//   node tools/gen-pcdsp-golden.js                 -> writes the golden fixture
//   node tools/gen-pcdsp-golden.js --raw in.f32    -> writes the mono float32 input only
const fs = require('fs'); const path = require('path');
const { PcDsp } = require('../src/audio/pcdsp'); const { makeSignal } = require('../test/helpers/pcdsp-signal');
const RATE = 48000, FPS = 40;
function run(signal = makeSignal(RATE)) {
  const dsp = new PcDsp(RATE), hop = Math.round(RATE / FPS), frames = [];
  for (let p = 0; p + hop <= signal.length; p += hop) { dsp.push(signal.subarray(p, p + hop)); frames.push(dsp.frame(1 / FPS)); }
  return frames;
}
module.exports = { run, RATE, FPS };
if (require.main === module) {
  const i = process.argv.indexOf('--raw');
  if (i > 0) { const s = makeSignal(RATE); fs.writeFileSync(process.argv[i + 1], Buffer.from(s.buffer)); }
  else {
    const frames = run().map((f) => ({ level: +f.level.toFixed(4), bass: +f.bass.toFixed(4), mid: +f.mid.toFixed(4), treble: +f.treble.toFixed(4), beat: f.beat, silent: f.silent, fft: f.fft }));
    fs.writeFileSync(path.join(__dirname, '..', 'test', 'fixtures', 'pcdsp-golden.json'), JSON.stringify({ rate: RATE, fps: FPS, frames }));
    console.log('golden frames:', frames.length);
  }
}
