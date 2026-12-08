/* BGS Overlay Hub — shared overlay runtime.
   Connects to the hub over WebSocket, keeps colours / progress / audio-reactive
   values up to date and gives each overlay a few simple hooks:
     BGS.on('track', (track, prev, {first}) => ...)   a new song
     BGS.on('visible', (isVisible) => ...)            overlay should show/hide
     BGS.on('art', url)                               artwork URL changed
     BGS.onFrame((dt, now) => ...)                    every animation frame
   URL parameters (all optional):
     theme=bgs|aurasonic   colors=art|theme   scale=1   fit=contain|none
     pos=center|tl|tr|bl|br|top|bottom   beat=auto|off   pause=8 (seconds, 0 = never hide)
     badge=1|0   bg=checker|dark|none (preview backdrop)   speed=1 (animation speed) */
(function () {
  'use strict';
  const P = new URLSearchParams(location.search);
  const BGS = (window.BGS = { params: {}, audio: { level: 0, bass: 0, mid: 0, treble: 0, beat: 0, live: false, src: null }, track: null, defaults: {} });
  const listeners = {};
  BGS.on = (ev, fn) => ((listeners[ev] = listeners[ev] || []).push(fn), BGS);
  const emit = (ev, ...a) => (listeners[ev] || []).forEach((f) => { try { f(...a); } catch (e) { console.error(e); } });
  const frames = [];
  BGS.onFrame = (fn) => frames.push(fn);

  // ---------- parameters -------------------------------------------------
  BGS.p = (name, dflt) => (name === 'theme' && !P.has('theme') && BGS.pageTheme ? BGS.pageTheme : P.has(name) ? P.get(name) : (BGS.defaults[name] !== undefined ? BGS.defaults[name] : dflt));
  BGS.flag = (name, dflt) => { const v = String(BGS.p(name, dflt)).toLowerCase(); return !(v === '0' || v === 'false' || v === 'off' || v === 'no'); };

  // ---------- colours ---------------------------------------------------------
  const THEMES = {
    bgs: { c1: '#007FFF', c2: '#DF00FF', c3: '#D30000' },
    aurasonic: { c1: '#00E5FF', c2: '#8A2BE2', c3: '#FF2BD6' },
  };
  const hex2rgb = (h) => { h = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16)); };
  const rgb2hex = (r) => '#' + r.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  function rgb2hsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; } return [h, s, l]; }
  function hsl2rgb(h, s, l) { h = ((h % 360) + 360) % 360; const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2; let r = 0, g = 0, b = 0; if (h < 60) [r, g, b] = [c, x, 0]; else if (h < 120) [r, g, b] = [x, c, 0]; else if (h < 180) [r, g, b] = [0, c, x]; else if (h < 240) [r, g, b] = [0, x, c]; else if (h < 300) [r, g, b] = [x, 0, c]; else [r, g, b] = [c, 0, x]; return [(r + m) * 255, (g + m) * 255, (b + m) * 255]; }
  const neon = (rgb, lo = 0.5, hi = 0.62) => { const [h, s, l] = rgb2hsl(...rgb); return hsl2rgb(h, Math.max(s, 0.72), Math.min(hi, Math.max(lo, l))); };

  let palCur = { c1: hex2rgb('#007FFF'), c2: hex2rgb('#DF00FF'), c3: hex2rgb('#D30000') };
  let palTarget = palCur, palFrom = palCur, palT = 1;
  function applyPalette(p) {
    const r = document.documentElement.style;
    ['c1', 'c2', 'c3'].forEach((k) => { r.setProperty('--' + k, rgb2hex(p[k])); r.setProperty('--' + k + '-rgb', p[k].map(Math.round).join(',')); });
    const d = hsl2rgb(rgb2rgb_h(p.c1), 0.55, 0.07); r.setProperty('--dark', rgb2hex(d)); r.setProperty('--dark-rgb', d.map(Math.round).join(','));
    BGS.pal = { c1: rgb2hex(p.c1), c2: rgb2hex(p.c2), c3: rgb2hex(p.c3), c1rgb: p.c1, c2rgb: p.c2, c3rgb: p.c3 };
  }
  function rgb2rgb_h(c) { return rgb2hsl(...c)[0]; }
  function setPalette(target, instant) {
    palFrom = palCur; palTarget = target; palT = instant ? 1 : 0;
    if (instant) { palCur = target; applyPalette(palCur); }
  }
  function themePalette() { const t = THEMES[BGS.p('theme', 'bgs')] || THEMES.bgs; return { c1: hex2rgb(t.c1), c2: hex2rgb(t.c2), c3: hex2rgb(t.c3) }; }

  function extractPalette(img) {
    const base = themePalette();
    try {
      const cv = document.createElement('canvas'); cv.width = cv.height = 48;
      const cx = cv.getContext('2d', { willReadFrequently: true });
      cx.drawImage(img, 0, 0, 48, 48);
      const d = cx.getImageData(0, 0, 48, 48).data;
      const bins = Array.from({ length: 24 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
      for (let i = 0; i < d.length; i += 4) {
        const [h, s, l] = rgb2hsl(d[i], d[i + 1], d[i + 2]);
        if (s < 0.25 || l < 0.12 || l > 0.9) continue;
        const w = s * (1 - Math.abs(l - 0.5)) ;
        const bn = bins[Math.floor(h / 15) % 24];
        bn.w += w; bn.r += d[i] * w; bn.g += d[i + 1] * w; bn.b += d[i + 2] * w;
      }
      const ord = bins.map((b, i) => ({ ...b, i })).filter((b) => b.w > 0).sort((a, b) => b.w - a.w);
      if (!ord.length || ord[0].w < 1.5) return base;
      const rgbOf = (b) => [b.r / b.w, b.g / b.w, b.b / b.w];
      const c1 = neon(rgbOf(ord[0]));
      const dist = (a, b) => Math.min(Math.abs(a - b), 24 - Math.abs(a - b));
      const second = ord.find((b) => dist(b.i, ord[0].i) >= 3 && b.w > ord[0].w * 0.18);
      let c2;
      if (second) c2 = neon(rgbOf(second));
      else { const [h, s, l] = rgb2hsl(...c1); c2 = hsl2rgb(h + 55, s, l); }
      const [h1, s1, l1] = rgb2hsl(...c1);
      const c3 = hsl2rgb(h1 - 40, Math.max(0.75, s1), 0.55);
      return { c1, c2, c3 };
    } catch (e) { return base; } // tainted canvas / decode problem
  }

  // ---------- track / state -------------------------------------------------
  let base = { pos: 0, dur: 0, at: performance.now(), playing: false };
  let pausedSince = null, shown = false, hadTrack = false, gotState = false;
  BGS.progress = () => {
    const now = performance.now();
    let pos = base.pos + (base.playing ? now - base.at : 0);
    if (base.dur) pos = Math.min(pos, base.dur);
    return { pos, dur: base.dur, frac: base.dur ? pos / base.dur : 0, playing: base.playing };
  };
  BGS.fmt = (ms) => { ms = Math.max(0, ms | 0); const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  function loadImg(url) { return new Promise((res) => { if (!url) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = url; }); }

  let applying = Promise.resolve();
  async function onState(s) {
    gotState = true;
    BGS.source = s.activeSource; BGS.sources = s.sources;
    if (s.overlay) { BGS.defaults = s.overlay; }
    const t = s.track;
    if (t) base = { pos: t.positionMs || 0, dur: t.durationMs || 0, at: performance.now(), playing: !!t.playing };
    if (t && !t.playing) { if (pausedSince === null) pausedSince = performance.now(); } else pausedSince = null;
    const prev = BGS.track;
    const keyChanged = (t ? t.key : null) !== (prev ? prev.key : null);
    const artChanged = t && prev && !keyChanged && t.art !== prev.art;
    BGS.track = t;
    emit('state', s);
    // artwork boxes follow the current track, even one that has no cover (branded placeholder)
    if (t && keyChanged && !t.art) refreshArt();
    if (!t && prev) refreshArt();
    if (t && (keyChanged || artChanged)) {
      applying = applying.then(async () => {
        const img = await loadImg(t.art);
        if (BGS.p('colors', 'art') === 'art' && img) setPalette(extractPalette(img));
        else setPalette(themePalette());
        BGS.img = img;
        if (keyChanged) {
          const first = !hadTrack; hadTrack = true; emit('track', t, prev, { first });
          // a page that subscribed between the track message and its late-arriving cover
          if (t.art) emit('art', t.art);
        } else emit('art', t.art);
      });
    }
    if (!t && prev) emit('track', null, prev, { first: false });
  }

  function evalVisible() {
    const t = BGS.track;
    const hideAfter = Number(BGS.p('pause', BGS.defaults.pauseHideSec ?? 8));
    let want = !!t;
    if (t && !t.playing && hideAfter > 0 && pausedSince !== null && (performance.now() - pausedSince) / 1000 > hideAfter) want = false;
    if (P.has('always')) want = true;
    if (want !== shown) { shown = want; emit('visible', want); }
  }
  BGS.isVisible = () => shown;

  // ---------- audio-reactive values (real from phone, simulated otherwise) -----
  const A = BGS.audio;
  let lastAudioAt = 0, beatEnv = 0, lastFauxBeat = -1, liveBeats = [];
  // tempo for dancers: A.bpm + A.beatPhase (0..1 within the current beat)
  A.bpm = 120; A.beatPhase = 0;
  BGS.bands = 48; BGS.bars = new Float32Array(96);
  const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  function onAudio(m) {
    lastAudioAt = performance.now();
    A.level = m.level; A.bass = m.bass; A.mid = m.mid; A.treble = m.treble; A.fft = m.fft;
    A.src = m.src || 'phone';   // which feed this frame came from: 'phone' | 'pc' (hub v1.3.0+)
    if (m.beat) {
      beatEnv = 1;
      const now = performance.now(); liveBeats.push(now); if (liveBeats.length > 12) liveBeats.shift();
      const iv = liveBeats.slice(1).map((t, i) => t - liveBeats[i]).filter((d) => d > 280 && d < 1200).sort((a, b) => a - b);
      if (iv.length >= 3) A.bpm = 60000 / iv[iv.length >> 1];
    }
  }
  function updateAudio(dt, now) {
    const t = BGS.track, playing = t && t.playing;
    const live = now - lastAudioAt < 700;
    A.live = live;
    BGS.audioSource = live ? (A.src || 'phone') : 'simulated';   // 'phone' | 'pc' | 'simulated'
    const n = BGS.bars.length;
    const speed = Number(BGS.p('speed', 1)) || 1;
    beatEnv = Math.max(0, beatEnv - dt / 260);
    const beatOff = BGS.p('beat', 'auto') === 'off';
    if (live && !beatOff) {
      const f = A.fft;
      for (let i = 0; i < n; i++) {
        let v;
        if (f && f.length) { const k = Math.floor((i / n) * f.length * 0.8); v = (f[k] || 0) / 255; v = Math.pow(v, 0.8); }
        else v = A.level * (1 - i / n * 0.6) * (0.7 + 0.3 * Math.sin(now / 90 + i));
        BGS.bars[i] += (v - BGS.bars[i]) * (v > BGS.bars[i] ? 0.6 : 0.18);
      }
      A.pulse = Math.max(beatEnv, A.bass * 0.6);
      const lb = liveBeats[liveBeats.length - 1] || now;
      A.beatPhase = (((now - lb) / (60000 / A.bpm)) % 1 + 1) % 1;
      return;
    }
    // simulated: stable per-song tempo, beats locked to the song clock
    const seed = t ? hashStr(t.key) : 1;
    const bpm = 88 + (seed % 52);
    const beatMs = 60000 / bpm;
    const pos = BGS.progress().pos;
    const beatIdx = Math.floor(pos / beatMs);
    A.bpm = bpm; A.beatPhase = (pos % beatMs) / beatMs;
    if (playing && !beatOff && beatIdx !== lastFauxBeat) { lastFauxBeat = beatIdx; beatEnv = beatIdx % 4 === 0 ? 1 : 0.7; }
    const tt = (now / 1000) * speed;
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1);
      const env = Math.pow(1 - x, 0.9) * 0.78 + 0.22;
      const wob = 0.5 + 0.5 * Math.sin(tt * (2.1 + (seed % 7) * 0.13) + i * 0.7 + (seed % 13)) * Math.sin(tt * 3.3 + i * 1.9);
      let v = playing && !beatOff ? env * (0.28 + 0.5 * Math.abs(wob) + 0.35 * beatEnv * (1 - x * 0.6)) : 0.03 + 0.02 * Math.sin(tt + i);
      v = Math.min(1, v);
      BGS.bars[i] += (v - BGS.bars[i]) * (v > BGS.bars[i] ? 0.5 : 0.12);
    }
    A.pulse = playing && !beatOff ? beatEnv : 0;
    A.level = playing ? 0.35 + 0.4 * beatEnv : 0; A.bass = playing ? 0.3 + 0.6 * beatEnv : 0;
  }

  // ---------- helpers for overlays ---------------------------------------------------
  // ---------- current-track artwork (crossfade + branded fallback) ---------------------
  // <div class="bgs-art"> holds two stacked <img> layers (.ba/.bb) and a branded placeholder.
  // BGS.bindArt(el, opts) keeps it on the CURRENT track's cover: crossfades on every change,
  // also when the cover arrives after the title (Windows media / Last.fm often do that),
  // and shows the BGS placeholder when the track has no art.
  // opts: { shape:'square'|'round', frame:'neon'|'none', tilt:number(deg), placeholder:url }
  BGS.artPlaceholder = '/samples/bgs-placeholder.png';
  const artBoxes = [];
  function artLayers(el) {
    let a = el.querySelector(':scope > img.ba');
    if (!a) {
      const old = [...el.querySelectorAll(':scope > img')];
      a = old[0] || document.createElement('img'); a.classList.add('ba'); a.alt = '';
      if (!old[0]) el.insertBefore(a, el.firstChild);
      const b = old[1] || document.createElement('img'); b.classList.add('bb'); b.alt = '';
      if (!old[1]) a.after(b);
      const ph = document.createElement('div'); ph.className = 'art-ph'; ph.setAttribute('aria-hidden', 'true');
      el.appendChild(ph);
      old.slice(2).forEach((x) => x.remove());
    }
    return [el.querySelector(':scope > img.ba'), el.querySelector(':scope > img.bb')];
  }
  BGS.bindArt = function (el, o = {}) {
    if (typeof el === 'string') el = document.querySelector(el);
    if (!el) return null;
    el.classList.add('bgs-art');
    if (o.shape) el.classList.add('bgs-art-' + o.shape);
    if (o.frame === 'neon') el.classList.add('bgs-art-neon');
    if (o.tilt) { el.style.setProperty('--art-tilt', o.tilt + 'deg'); el.classList.add('bgs-art-tilt'); }
    const [a, b] = artLayers(el);
    const box = { el, a, b, top: a, url: undefined, token: 0, placeholder: o.placeholder || BGS.artPlaceholder };
    artBoxes.push(box);
    if (BGS.track) setArt(box, BGS.track.art || null);
    return box;
  };
  function setArt(box, url) {
    if (url === box.url) return;
    box.url = url;
    const tok = ++box.token;
    const next = box.top === box.a ? box.b : box.a, prev = box.top;
    const show = (src, isPlaceholder) => {
      if (tok !== box.token) return;
      next.src = src;
      const done = () => {
        if (tok !== box.token) return;
        next.classList.add('on'); prev.classList.remove('on');
        box.el.classList.toggle('no-art', isPlaceholder);
        box.top = next;
      };
      if (next.decode) next.decode().then(done, done); else if (next.complete) done(); else next.onload = done;
    };
    if (url) {
      const probe = new Image();
      probe.onload = () => show(url, false);
      probe.onerror = () => show(box.placeholder, true);
      probe.src = url;
    } else show(box.placeholder, true);
  }
  const refreshArt = () => { const u = BGS.track ? BGS.track.art || null : null; artBoxes.forEach((b) => { if (!b.manual) setArt(b, u); }); };
  /** For boxes that show a specific cover (e.g. earlier songs in Cover Flow) instead of the current one. */
  BGS.setArtBox = function (el, url) { const b = artBoxes.find((x) => x.el === el); if (b) { b.manual = true; setArt(b, url || null); } };
  BGS.on('track', refreshArt);
  BGS.on('art', refreshArt);

  /** Blurred album-art backdrop behind a card: follows the current cover (crossfades), clears when there is none. */
  const tints = [];
  BGS.bindTint = function (el) {
    if (!el || tints.includes(el)) return;
    el.classList.add('bgs-tint');
    const l = ['ta', 'tb'].map((c) => { const d = document.createElement('div'); d.className = 'tint-l ' + c; el.appendChild(d); return d; });
    const rec = { el, l, top: l[0], url: undefined }; tints.push(rec);
    setTint(rec, BGS.track ? BGS.track.art || null : null);
  };
  function setTint(r, url) {
    if (url === r.url) return; r.url = url;
    const next = r.top === r.l[0] ? r.l[1] : r.l[0];
    if (!url) { r.l.forEach((x) => x.classList.remove('on')); return; }
    const probe = new Image();
    probe.onload = () => { if (r.url !== url) return; next.style.backgroundImage = `url(${url})`; next.classList.add('on'); r.top.classList.remove('on'); r.top = next; };
    probe.src = url;
  }
  BGS.on('track', () => tints.forEach((r) => setTint(r, BGS.track ? BGS.track.art || null : null)));
  BGS.on('art', () => tints.forEach((r) => setTint(r, BGS.track ? BGS.track.art || null : null)));

  BGS.marquee = function (box, text) {
    let inner = box.firstElementChild;
    if (!inner) { inner = document.createElement('span'); inner.className = 'mq-in'; box.appendChild(inner); }
    inner.textContent = text;
    if (inner._anim) { inner._anim.cancel(); inner._anim = null; }
    inner.style.transform = '';
    box.classList.remove('mq');
    const fit = () => {
      const over = inner.scrollWidth - box.clientWidth;
      if (over > 6) {
        box.classList.add('mq');
        const dur = Math.max(6000, over * 28 + 3000) / (Number(BGS.p('speed', 1)) || 1);
        inner._anim = inner.animate([
          { transform: 'translateX(0)', offset: 0 }, { transform: 'translateX(0)', offset: 0.18 },
          { transform: `translateX(${-over - 6}px)`, offset: 0.82 }, { transform: `translateX(${-over - 6}px)`, offset: 1 },
        ], { duration: dur, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
      }
    };
    requestAnimationFrame(() => requestAnimationFrame(fit));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  };

  /** Run a swap with out/in animation classes. kind: 'slide' | 'glitch' | 'sweep' | 'fade' */
  BGS.swap = function (el, midFn, { outMs = 320, inMs = 700, first = false } = {}) {
    clearTimeout(el._sw);
    el.classList.remove('t-in', 't-out');
    if (first) { midFn(); void el.offsetWidth; el.classList.add('t-in'); return; }
    el.classList.add('t-out');
    el._sw = setTimeout(() => { midFn(); el.classList.remove('t-out'); void el.offsetWidth; el.classList.add('t-in'); el._sw = setTimeout(() => el.classList.remove('t-in'), inMs); }, outMs);
  };

  BGS.particles = function (canvas, { count = 28, rgb = 'c1', maxR = 2.4, speed = 1 } = {}) {
    const cx = canvas.getContext('2d'); const W = canvas.width, H = canvas.height;
    const ps = Array.from({ length: count }, (_, i) => ({ x: Math.random() * W, y: Math.random() * H, r: 0.6 + Math.random() * maxR, vx: (Math.random() - 0.5) * 8, vy: -(4 + Math.random() * 14), a: 0.2 + Math.random() * 0.6, ph: Math.random() * 6 }));
    BGS.onFrame((dt, now) => {
      cx.clearRect(0, 0, W, H);
      const col = (BGS.pal && BGS.pal[rgb + 'rgb']) || [255, 255, 255];
      const playing = BGS.track && BGS.track.playing;
      for (const p of ps) {
        const k = (playing ? 1 + A.pulse * 1.6 : 0.25) * speed;
        p.x += p.vx * dt / 1000 * k; p.y += p.vy * dt / 1000 * k;
        if (p.y < -4) { p.y = H + 4; p.x = Math.random() * W; }
        if (p.x < -4) p.x = W + 4; if (p.x > W + 4) p.x = -4;
        const tw = 0.5 + 0.5 * Math.sin(now / 700 + p.ph);
        cx.beginPath(); cx.fillStyle = `rgba(${col.map(Math.round).join(',')},${p.a * tw})`;
        cx.shadowColor = `rgba(${col.map(Math.round).join(',')},.9)`; cx.shadowBlur = 8;
        cx.arc(p.x, p.y, p.r, 0, 6.283); cx.fill();
      }
      cx.shadowBlur = 0;
    });
  };

  // ---------- stage scaling & preview backdrop -------------------------------------
  function layout() {
    const st = document.getElementById('stage'); if (!st) return;
    const W = +st.dataset.w, H = +st.dataset.h;
    const vw = innerWidth, vh = innerHeight;
    const user = Number(BGS.p('scale', 1)) || 1;
    const k = (BGS.p('fit', 'contain') === 'none' ? 1 : Math.min(vw / W, vh / H)) * user;
    const pos = BGS.p('pos', 'center');
    const ax = ['tl', 'bl', 'left'].includes(pos) ? 0 : ['tr', 'br', 'right'].includes(pos) ? 1 : 0.5;
    const ay = ['tl', 'tr', 'top'].includes(pos) ? 0 : ['bl', 'br', 'bottom'].includes(pos) ? 1 : 0.5;
    const x = (vw - W * k) * ax, y = (vh - H * k) * ay;
    st.style.transform = `translate(${x}px,${y}px) scale(${k})`;
  }
  addEventListener('resize', layout);

  // ---------- connection -----------------------------------------------------------------
  function connect() {
    const host = P.get('hub') || location.host;
    const ws = new WebSocket(`ws://${host}/ws`);
    ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', role: 'overlay', name: document.title }));
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.type === 'state') onState(m); else if (m.type === 'audio') onAudio(m); };
    ws.onclose = () => setTimeout(connect, 1500);
    ws.onerror = () => ws.close();
  }

  // ---------- main loop -------------------------------------------------------------------
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(100, now - last); last = now;
    if (palT < 1) {
      palT = Math.min(1, palT + dt / 900);
      const e = palT < 0.5 ? 2 * palT * palT : 1 - Math.pow(-2 * palT + 2, 2) / 2;
      const mix = (a, b) => a.map((v, i) => v + (b[i] - v) * e);
      palCur = { c1: mix(palFrom.c1, palTarget.c1), c2: mix(palFrom.c2, palTarget.c2), c3: mix(palFrom.c3, palTarget.c3) };
      applyPalette(palCur);
    }
    evalVisible(); updateAudio(dt, now);
    frames.forEach((f) => { try { f(dt, now); } catch (e) { console.error(e); } });
    requestAnimationFrame(loop);
  }

  BGS.start = function () {
    document.documentElement.dataset.theme = BGS.p('theme', 'bgs');
    const bg = P.get('bg'); if (bg) document.body.classList.add('bg-' + bg);
    setPalette(themePalette(), true);
    layout(); connect(); requestAnimationFrame(loop);
    // keep the root class in sync for CSS
    BGS.on('visible', (v) => document.body.classList.toggle('is-visible', v));
    BGS.on('state', (s) => { document.body.classList.toggle('is-playing', !!(s.track && s.track.playing)); const b = document.getElementById('badge'); if (b) b.style.display = BGS.flag('badge', BGS.defaults.badge !== false) ? '' : 'none'; });
    document.fonts && document.fonts.ready.then(layout);
  };
  BGS.sourceLabel = (t) => (!t ? '' : t.app ? t.app : ({ phone: 'Aurasonic phone', spotify: 'Spotify', lastfm: 'Last.fm', smtc: 'Windows media', test: 'Sample' }[t.source] || t.source));
  BGS.layout = layout;
  const $ = (id) => document.getElementById(id);
  BGS.$ = $;
  /** Fill common progress widgets: {fill, cur, dur, head} (elements). */
  BGS.bindProgress = (o) => BGS.onFrame(() => {
    const p = BGS.progress();
    if (o.fill) o.fill.style.width = (p.frac * 100).toFixed(2) + '%';
    if (o.scale) o.scale.style.transform = `scaleX(${p.frac.toFixed(4)})`;
    if (o.cur) { const v = BGS.fmt(p.pos); if (o.cur.textContent !== v) o.cur.textContent = v; }
    if (o.dur) { const v = p.dur ? BGS.fmt(p.dur) : '--:--'; if (o.dur.textContent !== v) o.dur.textContent = v; }
  });
  BGS.setImg = (els, url) => els.forEach((e) => { if (e) { if (url) { e.src = url; e.style.visibility = ''; } else { e.removeAttribute('src'); e.style.visibility = 'hidden'; } } });
  /** n mini equaliser bars made of DIVs */
  BGS.bindEq = (container, n = 5) => { container.innerHTML = '<i></i>'.repeat(n); const els = [...container.children]; BGS.onFrame(() => els.forEach((e, i) => { e.style.transform = `scaleY(${(0.15 + 0.85 * BGS.bars[Math.floor(i * 6 / n) + 1]).toFixed(3)})`; })); };
})();
