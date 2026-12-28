/* BGS Neon Burst: shared rainbow energy graphics + optional reference-video mode.
 * Add /media/bgs-neon-dance-reference.mp4 to enable sequence=reference.
 */
(function (root) {
  'use strict';
  const PALETTE = ['#ff2bd6','#00e5ff','#8b5cff','#37ff9b','#ffd43b','#ff6b35'];
  function install({ stage, videoSrc = '/media/bgs-neon-dance-reference.mp4' } = {}) {
    if (!stage || stage.__bgsBurst) return stage && stage.__bgsBurst;
    const gl = stage.querySelector('#gl');
    const video = document.createElement('video');
    video.className = 'bgs-reference-video';
    video.src = videoSrc;
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.setAttribute('aria-label', 'BGS neon dance reference sequence');
    const fx = document.createElement('canvas');
    fx.className = 'bgs-neon-burst';
    stage.insertBefore(video, stage.firstChild);
    const rootLayer = (gl && gl.parentElement) || stage;
    rootLayer.insertBefore(fx, gl || rootLayer.firstChild);
    const ctx = fx.getContext('2d', { alpha: true });
    const resize = () => {
      const w = Number(stage.dataset.w) || stage.clientWidth || 800;
      const h = Number(stage.dataset.h) || stage.clientHeight || 400;
      const dpr = Math.min(2, root.devicePixelRatio || 1);
      fx.width = Math.round(w * dpr); fx.height = Math.round(h * dpr);
      fx.style.width = w + 'px'; fx.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const style = document.createElement('style');
    style.textContent = `
      .bgs-reference-video,.bgs-neon-burst{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
      .bgs-reference-video{z-index:0;object-fit:contain;background:#02030a;opacity:0;transition:opacity .45s}
      .bgs-neon-burst{z-index:1;mix-blend-mode:screen;opacity:.92}
      #stage.bgs-reference-mode .bgs-reference-video{opacity:1}
      #stage.bgs-reference-mode .bgs-neon-burst{opacity:.18}
      #stage.bgs-reference-mode #gl{opacity:0}
    `;
    stage.appendChild(style);
    const params = new URLSearchParams(root.location.search);
    const sequence = params.get('sequence') || 'engine';
    const referenceMode = sequence === 'reference';
    stage.classList.toggle('bgs-reference-mode', referenceMode);
    if (referenceMode) {
      video.addEventListener('error', () => {
        stage.dataset.bgsVideoMissing = 'true';
        stage.classList.remove('bgs-reference-mode');
      });
      video.play().catch(() => { /* browser source may require a user gesture */ });
    }
    let t = 0, last = 0, raf = 0;
    const particles = Array.from({ length: 42 }, (_, i) => ({
      a: i * 2.399, r: 0.18 + ((i * 37) % 73) / 100,
      speed: 0.16 + (i % 7) * 0.035, phase: i * 0.73,
      size: 1.2 + (i % 4) * 0.7, color: PALETTE[i % PALETTE.length]
    }));
    const frame = (now) => {
      const dt = Math.min(.05, (now - (last || now)) / 1000); last = now; t += dt;
      const w = Number(stage.dataset.w) || stage.clientWidth, h = Number(stage.dataset.h) || stage.clientHeight;
      const audio = root.BGS && root.BGS.audio;
      const beat = audio && Number.isFinite(audio.beatPhase) ? Math.max(0, 1 - audio.beatPhase) : 0;
      const pulse = root.BGS && typeof root.BGS.beat === 'function' ? root.BGS.beat() : beat;
      ctx.clearRect(0, 0, w, h);
      const cx = w * .5, cy = h * .53, energy = .24 + Math.min(1, pulse || 0) * .8;
      const rays = 30;
      for (let i = 0; i < rays; i++) {
        const a = (i / rays) * Math.PI * 2 + t * .12;
        const inner = Math.min(w,h) * (.06 + energy * .035);
        const outer = Math.max(w,h) * (.58 + .08 * Math.sin(t * 1.7 + i));
        const color = PALETTE[i % PALETTE.length];
        const g = ctx.createLinearGradient(cx + Math.cos(a)*inner, cy + Math.sin(a)*inner, cx + Math.cos(a)*outer, cy + Math.sin(a)*outer);
        g.addColorStop(0, color + '00'); g.addColorStop(.24, color + 'a0'); g.addColorStop(1, color + '00');
        ctx.strokeStyle = g; ctx.globalAlpha = .22 + energy * .23; ctx.lineWidth = 1 + (i % 3) * .7;
        ctx.beginPath(); ctx.moveTo(cx + Math.cos(a)*inner, cy + Math.sin(a)*inner);
        ctx.lineTo(cx + Math.cos(a)*outer, cy + Math.sin(a)*outer); ctx.stroke();
      }
      for (const p of particles) {
        const a = p.a + t * p.speed, r = p.r * Math.min(w,h) * (.45 + energy * .08);
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * .62;
        const tw = .45 + .55 * Math.sin(t * 3 + p.phase);
        ctx.globalAlpha = tw * (.38 + energy * .45); ctx.fillStyle = p.color;
        ctx.shadowColor = p.color; ctx.shadowBlur = 8 + energy * 10;
        ctx.beginPath(); ctx.arc(x, y, p.size * (1 + energy * .6), 0, Math.PI * 2); ctx.fill();
      }
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      const ringR = Math.min(w,h) * (.12 + energy * .025);
      ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 1.2 + energy;
      ctx.beginPath(); ctx.arc(cx, cy, ringR, 0, Math.PI * 2); ctx.stroke();
      raf = root.requestAnimationFrame(frame);
    };
    raf = root.requestAnimationFrame(frame);
    const api = { video, canvas: fx, mode: referenceMode ? 'reference' : 'engine',
      destroy() { root.cancelAnimationFrame(raf); video.pause(); video.remove(); fx.remove(); style.remove(); } };
    stage.__bgsBurst = api;
    return api;
  }
  root.BGSNeonBurst = Object.freeze({ install });
})(window);
