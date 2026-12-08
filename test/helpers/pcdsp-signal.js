'use strict';
// Deterministic test signal for the PC audio DSP (shared by node tests, the golden fixture and the Mono check).
// 0.0-0.5 s silence | 0.5-1.5 s loud: 440 Hz + 60 Hz kick every 0.5 s + a little noise | 1.5-2.5 s very quiet: 1 kHz + 8 kHz
function makeSignal(rate = 48000, seconds = 2.5) {
  const n = Math.round(rate * seconds), out = new Float32Array(n);
  let seed = 12345; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 - 0.5; };
  for (let i = 0; i < n; i++) {
    const t = i / rate; let v = 0;
    if (t >= 0.5 && t < 1.5) {
      const ph = (t - 0.5) % 0.5;
      v = 0.25 * Math.sin(2 * Math.PI * 440 * t) + 0.5 * Math.exp(-ph * 18) * Math.sin(2 * Math.PI * 60 * t) + 0.01 * rnd();
    } else if (t >= 1.5) {
      v = 0.004 * Math.sin(2 * Math.PI * 1000 * t) + 0.002 * Math.sin(2 * Math.PI * 8000 * t);
    }
    out[i] = v;
  }
  return out;
}
module.exports = { makeSignal };
