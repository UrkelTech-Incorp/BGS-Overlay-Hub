'use strict';
const fs = require('fs');
const path = require('path');
/** Clearly-labelled SAMPLE tracks for testing and screenshots. Never real music. */
const SAMPLES = [
  { title: 'Neon Skyline (Sample)', artist: 'Sample Artist', album: 'Sample Album', durationMs: 214000, hue: 205, hue2: 290 },
  { title: 'Crimson Static (Sample)', artist: 'Demo Collective', album: 'Placeholder EP', durationMs: 187000, hue: 355, hue2: 20 },
  { title: 'Violet Hours, Extended Mix With A Very Long Title (Sample)', artist: 'Sample Artist feat. Test Vocalist', album: 'Demo Tape', durationMs: 301000, hue: 285, hue2: 190 },
  { title: 'Aurora Drive (Sample)', artist: 'Placeholder', album: 'Sample Album', durationMs: 242000, hue: 165, hue2: 215 },
];

/** Sample cover art: locally generated SAMPLE album covers (public/samples/cover-N.png, see
 *  tools/make_sample_covers.py). No copyrighted art. Served by the hub like any local path. */
function sampleArt(i = 0) {
  const file = path.join(__dirname, '..', '..', 'public', 'samples', 'cover-' + (i % SAMPLES.length) + '.png');
  return 'data:image/png;base64,' + fs.readFileSync(file).toString('base64');
}

function sampleTrack(i = 0, positionMs = 62000, playing = true) {
  const s = SAMPLES[i % SAMPLES.length];
  return { title: s.title, artist: s.artist, album: s.album, art: sampleArt(i), positionMs, durationMs: s.durationMs, playing, app: 'Sample' };
}
module.exports = { SAMPLES, sampleArt, sampleTrack };
