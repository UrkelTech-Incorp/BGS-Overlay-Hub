#!/usr/bin/env bash
# Developer check (Linux/macOS with Mono, or any box with mcs): compiles windows/pc-audio.cs as C# 5
# (what Windows PowerShell's Add-Type accepts) and checks that its DSP output matches src/audio/pcdsp.js.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
mcs -langversion:5 -warn:2 -out:"$tmp/pc-audio.exe" windows/pc-audio.cs
node tools/gen-pcdsp-golden.js --raw "$tmp/in.f32"
mono "$tmp/pc-audio.exe" --selftest "$tmp/in.f32" 48000 40 > "$tmp/cs.jsonl"
node - "$tmp/cs.jsonl" <<'JS'
const fs = require('fs'); const { run } = require('./tools/gen-pcdsp-golden.js');
const cs = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const js = run(); let worst = 0, flags = 0, bad = 0;
if (cs.length !== js.length) { console.error('frame count differs', cs.length, js.length); process.exit(1); }
cs.forEach((c, i) => {
  c.fft.forEach((v, k) => { const d = Math.abs(v - js[i].fft[k]); if (d > worst) worst = d; });
  for (const k of ['level', 'bass', 'mid', 'treble']) if (Math.abs(c[k] - js[i][k]) > 0.002) bad++;
  if (c.beat !== js[i].beat || c.silent !== js[i].silent) flags++;
});
console.log(`frames=${cs.length} worst fft diff=${worst} band mismatches=${bad} flag mismatches=${flags} beats(cs)=${cs.filter((c) => c.beat).length}`);
process.exit(worst <= 1 && bad === 0 && flags === 0 ? 0 : 1);
JS
rm -rf "$tmp"; echo "C# DSP matches the JS reference."
