'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WebSocketServer, WebSocket } = require('ws');
const { Config } = require('./config');
const { DimensionStore } = require('./dimensions');
const { Selector } = require('./select');
const { ArtStore } = require('./art');
const { ArtLookup, sameSong } = require('./artlookup');
const { normalizeTrack } = require('./normalize');
const { LastFmSource } = require('./sources/lastfm');
const { SpotifySource } = require('./sources/spotify');
const { SmtcSource } = require('./sources/smtc');
const { PcAudioSource } = require('./sources/pcaudio');
const { AudioArbiter } = require('./audio/arbiter');
const { sampleTrack } = require('./sources/mock');

const VERSION = '1.6.4';
const PUBLIC = path.join(__dirname, '..', 'public');
const OVERLAYS = ['card', 'chrome', 'vinyl', 'spectrum', 'glitch', 'minimal', 'pulse', 'ticker', 'splash', 'waveform', 'drip', 'hex', 'warp', 'suit', 'duo',
  // Depth pack: 13 3D styles (public/lib/fx.js + depth3d.js)
  'fiber', 'ember', 'cube', 'cloud', 'hologram', 'shadow', 'city', 'orbit', 'led', 'metal', 'aurora', 'shards', 'flow',
  // Time Echo pack: 4 audio-reactive styles on the dimension engine (public/lib/time-echo.js)
  'echocard', 'echowave', 'echoburst', 'echovinyl',
  // Time Echo II: 6 scenes from the third concept batch (stage, city, sunset + FFT-driven dancers, public/lib/echo-dance.js)
  'echostage', 'echocity', 'echosunset', 'echoholo', 'echoline', 'echolight',
  // 39: the fluffy white dancing cat from the "Divino!!" clip (public/lib/divino-cat.js)
  'divinocat'];
// Reptar character overlays (v1.6.3): extra routes, not part of the 39-visualizer gallery / dimension catalog.
const MASCOT_OVERLAYS = ['djreptar', 'rugratsreptar'];
// Every overlay that has its own dimension stack (39 gallery visualizers + 2 Reptar character overlays).
const DIMENSION_VISUALIZERS = OVERLAYS.concat(MASCOT_OVERLAYS);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon', '.glb': 'model/gltf-binary', '.mp4': 'video/mp4' };

// "Local" = the request comes from this very PC (loopback, or one of this PC's own addresses).
const isLoopback = (req) => {
  const a = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (a === '::1' || a === '127.0.0.1') return true;
  return Object.values(os.networkInterfaces()).some((l) => (l || []).some((i) => i.address === a));
};

function lanIPs() {
  const out = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      const fam = typeof a.family === 'string' ? a.family : (a.family === 4 ? 'IPv4' : 'IPv6');
      if (fam === 'IPv4' && !a.internal) out.push({ name, address: a.address });
    }
  }
  return out;
}

/**
 * createHub — everything is injectable so tests can run it on Linux with no
 * network and no Windows helper.
 */
function createHub(opts = {}) {
  const cfg = new Config(opts.configFile === undefined ? path.join(__dirname, '..', 'data', 'config.json') : opts.configFile);
  if (opts.port !== undefined) cfg.get().port = opts.port;
  if (opts.host) cfg.get().host = opts.host;
  const fetchFn = opts.fetchFn || globalThis.fetch;
  const art = new ArtStore({ fetchFn });
  const artLookup = new ArtLookup({ fetchFn, itunes: opts.artLookup !== false, oembed: opts.artLookup !== false });
  const selector = new Selector();
  const statuses = { smtc: { state: 'off' }, phone: { state: 'waiting', message: 'No phone connected' }, spotify: { state: 'off' }, lastfm: { state: 'off' }, pcaudio: { state: 'off' } };
  const getCfg = () => cfg.get();
  // Per-visualizer dimension stacks (BGS Dimension Selector). Stored next to config.json in data/; in memory only when config is disabled.
  const dimsFile = opts.dimensionsFile !== undefined ? opts.dimensionsFile : (cfg.file ? path.join(path.dirname(cfg.file), 'visualizer-dimensions.json') : null);
  const dims = new DimensionStore(dimsFile, DIMENSION_VISUALIZERS);
  const log = opts.log || ((...a) => console.log(...a));

  let current = null;          // last broadcast state
  let audio = null;            // latest relayed audio frame (phone or PC), tagged with src
  const arbiter = new AudioArbiter({ order: cfg.get().audioPriority, now: opts.now });
  let lastActiveAudio = null;
  let testTimer = null;
  const server = http.createServer();
  const wss = new WebSocketServer({ server, path: '/ws' });
  const port0 = () => server.address() && server.address().port;
  const redirectUri = () => `http://127.0.0.1:${port0()}/spotify/callback`;

  const setStatus = (name) => (state, message = '') => { statuses[name] = { state, message }; scheduleRecalc(); };
  const setTrack = (name) => (t) => { selector.set(name, t); scheduleRecalc(); };

  const sources = {
    smtc: new SmtcSource({ getCfg, onTrack: setTrack('smtc'), onStatus: setStatus('smtc'), platform: opts.platform, spawnFn: opts.spawnFn, scriptPath: opts.smtcScript }),
    lastfm: new LastFmSource({ getCfg, onTrack: setTrack('lastfm'), onStatus: setStatus('lastfm'), fetchFn, base: opts.lastfmBase }),
    spotify: new SpotifySource({ getCfg, onTrack: setTrack('spotify'), onStatus: setStatus('spotify'), fetchFn, tokenFile: opts.spotifyTokenFile || path.join(__dirname, '..', 'data', 'spotify-token.json'), redirectUri: '' }),
  };
  // PC system audio (WASAPI loopback helper). Off with opts.pcAudio === false (--no-pc-audio) or sources.pcaudio.enabled=false.
  sources.pcaudio = new PcAudioSource({
    onFrame: (m) => ingestAudio('pc', m), onStatus: setStatus('pcaudio'), platform: opts.platform, spawnFn: opts.pcAudioSpawnFn,
    scriptPath: opts.pcAudioScript, enabled: opts.pcAudio !== false && cfg.get().sources.pcaudio.enabled !== false,
  });

  /** One audio frame from a source ('phone' | 'pc'); relayed to overlays only if that source currently wins. */
  function ingestAudio(source, msg) {
    const frame = { type: 'audio', level: +msg.level || 0, bass: +msg.bass || 0, mid: +msg.mid || 0, treble: +msg.treble || 0, beat: !!msg.beat, fft: Array.isArray(msg.fft) ? msg.fft : null, src: source, at: Date.now() };
    arbiter.setOrder(cfg.get().audioPriority);
    if (!arbiter.ingest(source, { silent: !!msg.silent })) return;
    audio = frame;
    broadcast(frame, (c) => c.role === 'overlay');
    if (lastActiveAudio !== source) { lastActiveAudio = source; scheduleRecalc(); }
  }
  const watchAudio = () => { const a = arbiter.active(); if (a !== lastActiveAudio) { lastActiveAudio = a; scheduleRecalc(); } };

  Object.defineProperty(sources.spotify, 'redirectUri', { get: redirectUri });

  // ---- state building / broadcasting ------------------------------------
  let recalcTimer = null;
  function scheduleRecalc() { if (!recalcTimer) recalcTimer = setTimeout(() => { recalcTimer = null; recalc(); }, 30); }

  async function buildState() {
    const sel = selector.select(cfg.get());
    const c = cfg.get();
    let track = null;
    if (sel) {
      const t = sel.track;
      let pos = t.positionMs;
      if (t.playing) { pos += Date.now() - sel.updatedAt; if (t.durationMs) pos = Math.min(pos, t.durationMs); }
      const found = await artForTrack(sel);
      const artUrl = found.url;
      // artId = the content hash; /art/current serves the same image, so overlays can also use
      // /art/current?v=<artId> (changes with every new cover = cache-busting).
      track = { ...t, positionMs: Math.round(pos), art: artUrl, artId: artUrl ? artUrl.slice(5) : null, source: sel.name };
      if (found.from) track.artFrom = found.from;
    }
    const lastKey = current && current.track ? current.track.key : null;
    return {
      type: 'state', v: VERSION, at: Date.now(),
      track, activeSource: sel ? sel.name : null,
      audio: { active: arbiter.active(), order: arbiter.order.slice() },
      overlay: c.overlay,
      // for the settings page
      sources: Object.fromEntries(Object.entries(statuses).map(([k, v]) => [k, { ...v, enabled: c.sources[k] ? c.sources[k].enabled !== false : true, hasTrack: selector.states.has(k) }])),
      _changed: !current || (track ? track.key : null) !== lastKey,
    };
  }

  /**
   * Cover for the selected track. Order:
   *   1. the selected source's own art (downloaded and re-hosted as /art/<id>);
   *   2. another source reporting the SAME song with art, e.g. the Spotify desktop app via the
   *      Windows media session has no thumbnail while the Spotify Web API source has the cover;
   *   3. a public lookup (Spotify oEmbed if the Spotify URL is known, else iTunes Search).
   */
  async function artForTrack(sel) {
    const t = sel.track;
    let url = await art.resolve(t.art);
    if (url) return { url, from: null };
    const c = cfg.get();
    const enabled = (n) => !c.sources || !c.sources[n] || c.sources[n].enabled !== false;
    const others = [...selector.states.values()]
      .filter((s) => s !== sel && s.track && s.track.art && s.name !== 'test' && enabled(s.name) && sameSong(t, s.track))
      .sort((a, b) => ['spotify', 'phone', 'lastfm', 'smtc'].indexOf(a.name) - ['spotify', 'phone', 'lastfm', 'smtc'].indexOf(b.name));
    for (const o of others) {
      url = await art.resolve(o.track.art);
      if (url) return { url, from: o.name };
    }
    // Spotify URL known from any source reporting this song (lets oEmbed find the cover)
    let spotifyUrl = t.spotifyUrl || null;
    if (!spotifyUrl) { const o = [...selector.states.values()].find((s) => s.track && s.track.spotifyUrl && sameSong(t, s.track)); spotifyUrl = o ? o.track.spotifyUrl : null; }
    const look = artLookup.get({ title: t.title, artist: t.artist, spotifyUrl }, () => scheduleRecalc());
    if (look) {
      url = await art.resolve(look);
      if (url) return { url, from: 'lookup' };
    }
    return { url: null, from: null };
  }

  let busy = false, again = false;
  async function recalc(force = false) {
    if (busy) { again = true; return; }
    busy = true;
    try {
      const s = await buildState();
      const prev = current;
      const same = prev && JSON.stringify(strip(prev)) === JSON.stringify(strip(s));
      current = s;
      if (!same || force) broadcast(s);
    } finally { busy = false; if (again) { again = false; recalc(); } }
  }
  // fields that, when unchanged, mean no re-broadcast (position drift is handled by heartbeat)
  function strip(s) {
    const t = s.track && { ...s.track, positionMs: Math.floor((s.track.positionMs || 0) / 4000) };
    return { t, a: s.activeSource, o: s.overlay, so: s.sources, au: s.audio && s.audio.active };
  }
  function broadcast(obj, filter) {
    const raw = JSON.stringify(obj);
    wss.clients.forEach((c) => { if (c.readyState === WebSocket.OPEN && (!filter || filter(c))) c.send(raw); });
  }
  // Push saved dimension stacks to every open overlay (the runtime also polls every 3 s as a fallback).
  const broadcastDimensions = () => { try { broadcast({ type: 'dimensions', at: Date.now(), visualizers: dims.all().visualizers }); } catch { /* ignore */ } };
  const heartbeat = () => { if (current) recalc(true); };

  // ---- WebSocket: overlays, Aurasonic phone, testers -------------------------
  wss.on('connection', (ws, req) => {
    ws.role = 'overlay'; // default: anything that doesn't say otherwise just listens
    ws.ip = req.socket.remoteAddress;
    if (current) ws.send(JSON.stringify(current));
    ws.on('message', async (data) => {
      let msg; try { msg = JSON.parse(String(data)); } catch { return; }
      if (!msg || typeof msg.type !== 'string') return;
      if (msg.type === 'hello') {
        const r = msg.role || msg.client;
        ws.role = (r === 'phone' || r === 'android') ? 'phone' : (r === 'tester' ? 'tester' : (r === 'pc-audio' ? 'pc-audio' : 'overlay'));
        ws.send(JSON.stringify({ type: 'hello', role: 'server', client: 'hub', version: VERSION, brand: 'BGS Overlay Hub' }));
        if (ws.role === 'phone') { statuses.phone = { state: 'ok', message: `Phone connected (${ws.name || ws.ip})` }; scheduleRecalc(); }
        updatePhoneStatus();
        return;
      }
      if (msg.type === 'ping') { ws.send(JSON.stringify({ type: 'pong', at: Date.now() })); return; }
      if (ws.role === 'pc-audio') {      // external PC-audio feeders (the bundled helper uses stdout instead)
        if (msg.type === 'audio' && cfg.get().sources.pcaudio.enabled !== false) ingestAudio('pc', msg);
        return;
      }
      if (ws.role !== 'phone' && ws.role !== 'tester') return;
      if (msg.type === 'nowPlaying') {
        const t = normalizeTrack({
          title: msg.title, artist: msg.artist || msg.albumArtist, album: msg.album,
          art: [msg.artwork, msg.art, msg.albumArt, msg.artworkUrl, msg.cover, msg.image].find((v) => typeof v === 'string' && v.trim()) || null,
          positionMs: msg.positionMs, durationMs: msg.durationMs, playing: msg.playing,
          app: msg.appName || msg.packageName,
        }, 'phone', { cleanTitles: cfg.get().cleanTitles });
        if (cfg.get().sources.phone.enabled !== false) { selector.set('phone', t); scheduleRecalc(); }
      } else if (msg.type === 'audio') {
        if (cfg.get().sources.phone.enabled === false) return;
        ingestAudio('phone', msg);
      }
    });
    ws.on('close', () => {
      if ((ws.role === 'phone' || ws.role === 'tester') && ![...wss.clients].some((c) => c !== ws && (c.role === 'phone' || c.role === 'tester') && c.readyState === WebSocket.OPEN)) arbiter.drop('phone');
      if (ws.role === 'pc-audio' && ![...wss.clients].some((c) => c !== ws && c.role === 'pc-audio' && c.readyState === WebSocket.OPEN)) arbiter.drop('pc');
      if (ws.role === 'phone') { updatePhoneStatus(); if (![...wss.clients].some((c) => c.role === 'phone' && c.readyState === WebSocket.OPEN)) { selector.clear('phone'); scheduleRecalc(); } } });
    ws.on('error', () => {});
  });
  function updatePhoneStatus() {
    const n = [...wss.clients].filter((c) => c.role === 'phone' && c.readyState === WebSocket.OPEN).length;
    statuses.phone = n ? { state: 'ok', message: `Phone connected${selector.states.has('phone') ? '' : ', waiting for a song'}` } : { state: 'waiting', message: 'No phone connected' };
    scheduleRecalc();
  }

  // ---- HTTP ----------------------------------------------------------------
  const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
  const readBody = (req) => new Promise((resolve) => { let b = ''; req.on('data', (d) => { b += d; if (b.length > 1e6) req.destroy(); }); req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch { resolve({}); } }); });
  const sendFile = (res, file) => {
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': path.extname(file) === '.html' ? 'no-cache' : 'max-age=3600' });
      res.end(buf);
    });
  };
  const needLocal = (req, res) => { if (isLoopback(req)) return true; json(res, 403, { error: 'Settings can only be changed from the PC running the hub.' }); return false; };

  server.on('request', async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    try {
      if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }
      if (p === '/' || p === '/settings') return sendFile(res, path.join(PUBLIC, 'settings.html'));
      // ---- Reptar Character Studio (v1.6.3) ----
      if (p === '/mascots' || p === '/mascots/') return sendFile(res, path.join(PUBLIC, 'mascots', 'index.html'));
      if (p === '/api/mascots' && req.method === 'GET') {
        const file = path.join(__dirname, '..', 'data', 'reptar-mascots.json');
        let data; try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { data = { version: 1, characters: {} }; }
        return json(res, 200, data);
      }
      if (p === '/api/mascots' && req.method === 'POST') {
        if (!needLocal(req, res)) return;
        const patch = await readBody(req);
        const file = path.join(__dirname, '..', 'data', 'reptar-mascots.json');
        let data; try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { data = { version: 1, characters: {} }; }
        data.characters = data.characters || {};
        for (const id of ['djreptar', 'rugratsreptar']) {
          const v = patch[id]; if (!v || typeof v !== 'object') continue;
          const old = data.characters[id] || {};
          const num = (x, lo, hi, fallback) => Number.isFinite(+x) ? Math.max(lo, Math.min(hi, +x)) : fallback;
          data.characters[id] = { ...old, intensity: num(v.intensity, 0, 100, old.intensity ?? 65), danceSpeed: num(v.danceSpeed, 0.4, 1.8, old.danceSpeed ?? 1), glow: num(v.glow, 0, 100, old.glow ?? 70), gradient: ['turquoise','prism','purple','classic','gold'].includes(v.gradient) ? v.gradient : (old.gradient || 'turquoise'), enabled: typeof v.enabled === 'boolean' ? v.enabled : old.enabled !== false, showName: typeof v.showName === 'boolean' ? v.showName : old.showName !== false, showStage: typeof v.showStage === 'boolean' ? v.showStage : old.showStage !== false };
        }
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(data, null, 2)); fs.renameSync(tmp, file);
        return json(res, 200, { ok: true, ...data });
      }
      if (p.startsWith('/overlay/')) {
        const name = p.slice(9).replace(/\/$/, '');
        if (MASCOT_OVERLAYS.includes(name)) return sendOverlay(res, name); // Reptar overlays get the dimension stack + runtime too
        if (!OVERLAYS.includes(name)) { res.writeHead(404); return res.end('Unknown overlay'); }
        return sendOverlay(res, name);
      }
      if (p === '/art/current') {
        const t = current && current.track;
        const a = t && t.artId ? art.get(t.artId) : null;
        if (!a) { res.writeHead(404, { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }); return res.end(); }
        res.writeHead(200, { 'Content-Type': a.type, 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*', ETag: `"${t.artId}"` });
        return res.end(a.buf);
      }
      if (p.startsWith('/art/')) {
        const a = art.get(p.slice(5));
        if (!a) { res.writeHead(404); return res.end(); }
        // content-hashed URL: safe to cache forever; CORS so canvases / three.js textures stay untainted
        res.writeHead(200, { 'Content-Type': a.type, 'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*' }); return res.end(a.buf);
      }
      // ---- BGS Dimension Selector (per-visualizer dimension stacks) ----
      if (p === '/dimensions' || p === '/dimensions/') return sendFile(res, path.join(PUBLIC, 'dimensions.html'));
      if ((p === '/api/dimensions/health' || p === '/api/health') && req.method === 'GET') return json(res, 200, { ok: true, service: 'BGS Dimension Selector', hub: 'BGS Overlay Hub', version: VERSION, port: port0() });
      if ((p === '/api/dimensions/catalog' || p === '/api/catalog') && req.method === 'GET') return json(res, 200, dims.catalog());
      if (p === '/api/dimensions/config' && req.method === 'GET') return json(res, 200, dims.all());
      if (p === '/api/dimensions/copy' && req.method === 'POST') {
        if (!needLocal(req, res)) return;
        const b = await readBody(req);
        const r = dims.copy(String(b.from || ''), b.to);
        if (!r.error) broadcastDimensions();
        return json(res, r.error ? r.code : 200, r);
      }
      {
        const dm = p.match(/^\/api\/(?:dimensions\/)?visualizers\/([a-z0-9-]+)(\/reset)?$/);
        if (dm) {
          const id = dm[1];
          if (!dims.has(id)) return json(res, 404, { error: 'Unknown visualizer' });
          if (req.method === 'GET' && !dm[2]) return json(res, 200, dims.forOverlay(id));
          if ((req.method === 'PUT' || req.method === 'POST') && !dm[2]) {
            if (!needLocal(req, res)) return;
            const b = await readBody(req);
            const r = dims.set(id, b.enabledDimensions);
            if (!r.error) broadcastDimensions();
            return json(res, r.error ? r.code : 200, r);
          }
          if ((req.method === 'POST' || req.method === 'DELETE') && dm[2]) {
            if (!needLocal(req, res)) return;
            const r = dims.reset(id);
            if (!r.error) broadcastDimensions();
            return json(res, r.error ? r.code : 200, r);
          }
        }
      }
      if (p === '/api/info') return json(res, 200, { name: 'BGS Overlay Hub', version: VERSION, port: port0(), ips: lanIPs(), overlays: OVERLAYS, platform: process.platform, spotifyRedirect: redirectUri() });
      if (p === '/api/state') return json(res, 200, current || await buildState());
      if (p === '/api/config' && req.method === 'GET') return json(res, 200, isLoopback(req) ? cfg.masked() : { overlay: cfg.get().overlay });
      if (p === '/api/config' && req.method === 'POST') {
        if (!needLocal(req, res)) return;
        const patch = await readBody(req);
        delete patch.port; delete patch.host;
        cfg.update(patch); scheduleRecalc();
        Object.values(sources).forEach((s) => s.pollNow ? s.pollNow() : null);
        return json(res, 200, cfg.masked());
      }
      if (p === '/api/test' && req.method === 'POST') {
        if (!needLocal(req, res)) return;
        const b = await readBody(req);
        clearTimeout(testTimer);
        if (b.on === false) { selector.clear('test'); }
        else {
          const t = normalizeTrack(sampleTrack(b.index || 0, b.positionMs ?? 30000, b.playing !== false), 'test');
          selector.set('test', t);
          if (!b.stay) testTimer = setTimeout(() => { selector.clear('test'); scheduleRecalc(); }, 60000);
        }
        scheduleRecalc();
        return json(res, 200, { ok: true });
      }
      if (p === '/api/spotify/connect' && req.method === 'POST') {
        if (!needLocal(req, res)) return;
        const b = await readBody(req);
        if (b.clientId) cfg.update({ sources: { spotify: { clientId: String(b.clientId).trim(), enabled: true } } });
        try { return json(res, 200, { url: sources.spotify.beginLogin() }); }
        catch (e) { return json(res, 400, { error: e.message }); }
      }
      if (p === '/api/spotify/disconnect' && req.method === 'POST') { if (!needLocal(req, res)) return; sources.spotify.disconnect(); return json(res, 200, { ok: true }); }
      if (p === '/spotify/callback') {
        if (!needLocal(req, res)) return;
        let msg = 'Spotify connected. You can close this tab.';
        try { await sources.spotify.finishLogin({ code: url.searchParams.get('code'), state: url.searchParams.get('state'), error: url.searchParams.get('error') }); }
        catch (e) { msg = 'Spotify sign-in failed: ' + e.message; }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(`<body style="font:18px Segoe UI,sans-serif;background:#05060A;color:#E5E4E2;padding:40px"><h2>BGS Overlay Hub</h2><p>${msg.replace(/</g, '&lt;')}</p><p><a style="color:#00E5FF" href="/">Back to settings</a></p>`);
      }
      // static
      const rel = decodeURIComponent(p).replace(/^\/+/, '');
      const file = path.join(PUBLIC, rel);
      if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
      return sendFile(res, file);
    } catch (e) { log('[http] error', e); if (!res.headersSent) json(res, 500, { error: e.message }); }
  });

  // Serve an overlay page with its saved dimension stack injected ahead of every other script, so the
  // runtime (/lib/bgs-dimensions.js) can apply it before the overlay's own code reads ?d4/?d5/?d6.
  const sendOverlay = (res, name) => {
    fs.readFile(path.join(PUBLIC, 'overlays', name + '.html'), 'utf8', (err, html) => {
      if (err) { res.writeHead(404); return res.end('Not found'); }
      const cfgJson = JSON.stringify(dims.forOverlay(name)).replace(/</g, '\\u003c');
      const tag = '<script>window.BGS_DIMENSIONS=' + cfgJson + '<\/script><script src="/lib/bgs-dimensions.js"><\/script>';
      const i = html.search(/<script\b/i);
      html = i >= 0 ? html.slice(0, i) + tag + html.slice(i) : html.replace(/<\/body>/i, tag + '</body>');
      res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
      res.end(html);
    });
  };

  let hb, aw;
  return {
    cfg, selector, art, sources, statuses, server, wss, dims,
    start() {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(cfg.get().port, cfg.get().host, () => {
          server.off('error', reject);
          Object.values(sources).forEach((s) => s.start());
          hb = setInterval(heartbeat, 5000); aw = setInterval(watchAudio, 500);
          recalc(true);
          resolve(port0());
        });
      });
    },
    async stop() {
      clearInterval(hb); clearInterval(aw); clearTimeout(testTimer); clearTimeout(recalcTimer);
      Object.values(sources).forEach((s) => s.stop && s.stop());
      wss.clients.forEach((c) => c.terminate());
      await new Promise((r) => wss.close(r));
      await new Promise((r) => server.close(r));
    },
    recalc, buildState, port: port0, getState: () => current,
  };
}
module.exports = { createHub, OVERLAYS, MASCOT_OVERLAYS, DIMENSION_VISUALIZERS, lanIPs, VERSION };
