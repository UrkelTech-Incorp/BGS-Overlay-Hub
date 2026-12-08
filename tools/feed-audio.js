#!/usr/bin/env node
/* Test/preview tool: pretends to be the Aurasonic phone app and streams synthetic FFT frames
   ({type:'audio', level, bass, mid, treble, beat, fft[128]}) into a running hub, so overlays and the
   dimension engine can be exercised end to end without a phone.
   usage: node tools/feed-audio.js <port> "groove:8,build:8,drop:30" [pc-audio]   (scenario:seconds, last one holds;
   the optional 3rd argument sends hello role 'pc-audio' instead of 'tester', i.e. acts as the PC audio source) */
const WebSocket = require('ws');
const { makeSynth } = require('../test/helpers/synth-audio');
const port = +process.argv[2] || 7788;
const plan = (process.argv[3] || 'groove:60').split(',').map((s) => { const [n, sec] = s.split(':'); return [n, +sec || 10]; });
const fr = makeSynth(11); const HZ = 30;
const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
ws.on('open', () => {
  ws.send(JSON.stringify({ type: 'hello', role: process.argv[4] === 'pc-audio' ? 'pc-audio' : 'tester', name: 'feed-audio' }));
  const t0 = Date.now(); let lastSc = '';
  setInterval(() => {
    let t = (Date.now() - t0) / 1000, idx = 0;
    while (idx < plan.length - 1 && t >= plan[idx][1]) { t -= plan[idx][1]; idx++; }
    const [sc, len] = plan[idx]; if (sc !== lastSc) { lastSc = sc; console.log('scenario', sc); }
    const f = Array.from(fr(sc, t, { length: len }), (v) => Math.round(v));
    const avg = (a, b) => f.slice(a, b).reduce((s, v) => s + v, 0) / (b - a) / 255;
    ws.send(JSON.stringify({ type: 'audio', level: avg(1, 100), bass: avg(1, 4), mid: avg(4, 30), treble: avg(30, 100), beat: false, fft: f }));
  }, 1000 / HZ);
});
ws.on('error', (e) => { console.error('feed-audio:', e.message); process.exit(1); });
