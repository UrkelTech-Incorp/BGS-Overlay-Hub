'use strict';
/** Clearly-labelled SAMPLE tracks for testing and screenshots. Never real music. */
const SAMPLES = [
  { title: 'Neon Skyline (Sample)', artist: 'Sample Artist', album: 'Sample Album', durationMs: 214000, hue: 205, hue2: 290 },
  { title: 'Crimson Static (Sample)', artist: 'Demo Collective', album: 'Placeholder EP', durationMs: 187000, hue: 355, hue2: 20 },
  { title: 'Violet Hours, Extended Mix With A Very Long Title (Sample)', artist: 'Sample Artist feat. Test Vocalist', album: 'Demo Tape', durationMs: 301000, hue: 285, hue2: 190 },
  { title: 'Aurora Drive (Sample)', artist: 'Placeholder', album: 'Sample Album', durationMs: 242000, hue: 165, hue2: 215 },
];

/** Sample cover art as an SVG data URL (gradient + "SAMPLE" mark). */
function sampleArt(i = 0, size = 600) {
  const s = SAMPLES[i % SAMPLES.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 600 600">
<defs>
<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${s.hue},90%,52%)"/><stop offset="1" stop-color="hsl(${s.hue2},85%,38%)"/></linearGradient>
<radialGradient id="r" cx=".3" cy=".25" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/></radialGradient>
</defs>
<rect width="600" height="600" fill="url(#g)"/><rect width="600" height="600" fill="url(#r)"/>
<circle cx="300" cy="300" r="170" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="3"/>
<circle cx="300" cy="300" r="110" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3"/>
<circle cx="300" cy="300" r="50" fill="hsl(${s.hue2},90%,70%)" fill-opacity=".85"/>
<path d="M0 470 L600 330 L600 600 L0 600Z" fill="#000" fill-opacity=".28"/>
<text x="300" y="552" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="40" letter-spacing="14" fill="#fff" fill-opacity=".9">SAMPLE</text>
</svg>`;
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}

function sampleTrack(i = 0, positionMs = 62000, playing = true) {
  const s = SAMPLES[i % SAMPLES.length];
  return { title: s.title, artist: s.artist, album: s.album, art: sampleArt(i), positionMs, durationMs: s.durationMs, playing, app: 'Sample' };
}
module.exports = { SAMPLES, sampleArt, sampleTrack };
