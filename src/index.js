#!/usr/bin/env node
'use strict';
const { createHub, lanIPs, OVERLAYS } = require('./hub');
const { sampleTrack, SAMPLES } = require('./sources/mock');

const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const val = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };

(async () => {
  const hub = createHub({ port: val('--port') ? Number(val('--port')) : undefined, host: has('--local-only') ? '127.0.0.1' : undefined, configFile: has('--no-config') ? null : undefined, artLookup: !has('--no-art-lookup'), pcAudio: !has('--no-pc-audio') });
  let port;
  try { port = await hub.start(); }
  catch (e) {
    if (e.code === 'EADDRINUSE') console.error(`\n  Port ${hub.cfg.get().port} is already in use. Close the other copy of BGS Overlay Hub, or run with --port 7790\n`);
    else console.error(e);
    process.exit(1);
  }
  console.log('\n  BGS Overlay Hub  ·  BGS || Aurasonic || Visual Core');
  console.log(`  Settings:   http://localhost:${port}/`);
  console.log('  OBS Browser Sources:');
  for (const o of OVERLAYS) console.log(`    http://localhost:${port}/overlay/${o}`);
  for (const ip of lanIPs()) console.log(`  Phone (Aurasonic Link) address:  ${ip.address}:${port}   (${ip.name})`);
  console.log('');

  if (has('--demo')) {
    // Cycle SAMPLE tracks (no real music) so you can see the overlays working.
    const { normalizeTrack } = require('./normalize');
    let i = 0, started = Date.now();
    const set = () => { hub.selector.set('test', normalizeTrack(sampleTrack(i, 0, true), 'test')); hub.recalc(); started = Date.now(); };
    set();
    setInterval(() => { if (Date.now() - started > Math.min(25000, SAMPLES[i % SAMPLES.length].durationMs)) { i++; set(); } }, 1000);
    console.log('  Demo mode: cycling SAMPLE tracks.');
  }
  const bye = async () => { await hub.stop(); process.exit(0); };
  process.on('SIGINT', bye); process.on('SIGTERM', bye);
})();
