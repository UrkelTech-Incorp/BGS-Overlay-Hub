/* BGS Overlay Hub — shared helpers for the "Depth" overlay pack (13 3D styles).
   Load after /lib/hub.js. Adds:
     BGS.reduced / BGS.motion   reduced-motion flag (URL motion=reduced|full|auto; auto follows the
                                OS "reduce motion" setting) and a 0.3 / 1 motion multiplier
     BGS.pixelScale()           backing-store scale for canvases: stage zoom x devicePixelRatio,
                                raised to match res=1080|1440|4k, times q=0.5..1, capped by maxdpr=4
     BGS.fitCanvas(cv,w,h,o)    keeps a canvas sharp at any OBS source size (re-runs on resize)
     BGS.clock                  animation time in seconds (follows speed=, motion and play state)
     BGS.hist                   last 8 songs [{title, artist, art, key}] (newest first) */
(function () {
  'use strict';
  const BGS = window.BGS;
  const mv = String(BGS.p('motion', 'auto')).toLowerCase();
  const osReduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  BGS.reduced = ['reduced', 'reduce', 'low', 'min', '0', 'off'].includes(mv) || (mv === 'auto' && osReduce);
  BGS.motion = BGS.reduced ? 0.3 : 1;
  if (BGS.reduced) document.documentElement.classList.add('reduced');
  const RES = { 720: 720, '720p': 720, hd: 1080, 1080: 1080, '1080p': 1080, fhd: 1080, 1440: 1440, '1440p': 1440, '2k': 1440, qhd: 1440, 2160: 2160, '2160p': 2160, '4k': 2160, uhd: 2160 };
  function stageSize() { const st = document.getElementById('stage'); return st ? [+st.dataset.w, +st.dataset.h] : [innerWidth, innerHeight]; }
  function zoomFor(vw, vh) {
    const [W, H] = stageSize(); const user = Number(BGS.p('scale', 1)) || 1;
    return (BGS.p('fit', 'contain') === 'none' ? 1 : Math.min(vw / W, vh / H)) * user;
  }
  BGS.pixelScale = function (quality = 1) {
    const dpr = window.devicePixelRatio || 1;
    let s = zoomFor(innerWidth, innerHeight) * dpr;
    const r = RES[String(BGS.p('res', '')).toLowerCase()];
    if (r) s = Math.max(s, zoomFor(r * 16 / 9, r));
    const q = Math.min(1, Math.max(0.25, Number(BGS.p('q', 1)) || 1));
    const cap = Number(BGS.p('maxdpr', 4)) || 4;
    return Math.max(0.5, Math.min(cap, s * q * quality));
  };
  const fitted = [];
  BGS.fitCanvas = function (cv, w, h, o = {}) {
    const rec = { cv, w, h, o, s: 1 };
    const apply = () => {
      const s = BGS.pixelScale(o.quality || 1); rec.s = s;
      cv.style.width = w + 'px'; cv.style.height = h + 'px';
      if (!o.manual) { const W = Math.round(w * s), H = Math.round(h * s); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } }
      o.onResize && o.onResize(s, rec);
    };
    rec.apply = apply; fitted.push(rec); apply(); return rec;
  };
  let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => fitted.forEach((f) => f.apply()), 60); });
  BGS.clock = 0;
  BGS.onFrame((dt) => {
    const playing = BGS.track && BGS.track.playing;
    BGS.clock += (dt / 1000) * (Number(BGS.p('speed', 1)) || 1) * BGS.motion * (playing ? 1 : 0.3);
  });
  BGS.beat = () => (BGS.p('beat', 'auto') === 'off' ? 0 : (BGS.audio.pulse || 0) * (BGS.reduced ? 0.35 : 1));
  BGS.hist = [];
  BGS.on('track', (t) => { if (!t) return; BGS.hist = [{ title: t.title, artist: t.artist || '', art: t.art, key: t.key }, ...BGS.hist.filter((h) => h.key !== t.key)].slice(0, 8); });
  BGS.on('art', (url) => { if (BGS.hist[0]) BGS.hist[0].art = url; });
})();
