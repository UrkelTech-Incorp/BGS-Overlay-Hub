'use strict';
const path = require('path');
const { spawn } = require('child_process');
const { normalizeTrack, friendlyApp, isBrowserApp } = require('../normalize');
const { sniffType } = require('../art');

/**
 * Windows media session source (SMTC = System Media Transport Controls).
 * windows/smtc.ps1 (Windows PowerShell 5.1) prints one JSON line per second:
 *   {"sessions":[{"app":"AIMP.exe","status":"Playing","title":..,"artist":..,
 *                 "album":..,"posMs":..,"durMs":..,"art":"<base64>|null"}],
 *    "current":"AIMP.exe"}
 * `art` is only included when the track changed (kept in a per-app cache here).
 */

/** Pick the session to show from a parsed line. Pure and testable. */
function pickSession(line, ignoreApps = []) {
  const ig = (ignoreApps || []).map((s) => String(s).toLowerCase()).filter(Boolean);
  const ok = (line.sessions || []).filter((s) => s.title && !ig.some((i) => String(s.app).toLowerCase().includes(i)));
  if (!ok.length) return null;
  const playing = ok.filter((s) => /playing/i.test(s.status));
  if (playing.length) {
    // prefer the one Windows calls current, otherwise first playing
    return playing.find((s) => s.app === line.current) || playing[0];
  }
  return ok.find((s) => s.app === line.current) || ok[0];
}

function toTrack(session, art, opts) {
  const browser = isBrowserApp(session.app);
  return normalizeTrack({
    title: session.title, artist: session.artist, album: session.album,
    art, positionMs: session.posMs, durationMs: session.durMs,
    playing: /playing/i.test(session.status),
    app: friendlyApp(session.app) + (browser ? ' (browser)' : ''),
  }, 'smtc', opts);
}

class SmtcSource {
  constructor({ getCfg, onTrack, onStatus, scriptPath, platform = process.platform, spawnFn = spawn }) {
    Object.assign(this, { getCfg, onTrack, onStatus, platform, spawnFn });
    this.scriptPath = scriptPath || path.join(__dirname, '..', '..', 'windows', 'smtc.ps1');
    this.proc = null; this.buf = ''; this.artCache = new Map(); this.stopped = false; this.restarts = 0;
  }
  handleLine(text) {
    text = text.replace(/^\uFEFF/, '').trim();
    if (!text) return;
    let line;
    try { line = JSON.parse(text); } catch { return; }
    if (line.error) { this.onStatus('error', 'Windows media helper: ' + line.error); return; }
    const cfg = this.getCfg();
    for (const s of line.sessions || []) {
      if (s.art) {
        // Use the real image type (PNG/JPEG/BMP/WebP...), not always JPEG.
        const type = sniffType(Buffer.from(String(s.art).slice(0, 64), 'base64')) || 'image/jpeg';
        this.artCache.set(s.app, { key: `${s.title}|${s.artist}`, art: `data:${type};base64,` + s.art });
      }
    }
    const s = pickSession(line, cfg.sources.smtc.ignoreApps);
    if (!s) { this.onStatus('ok', 'Running · no media session'); this.onTrack(null); return; }
    const cached = this.artCache.get(s.app);
    const art = cached && cached.key === `${s.title}|${s.artist}` ? cached.art : null;
    this.onStatus('ok', `Running · ${friendlyApp(s.app)} (${s.status})`);
    this.onTrack(toTrack(s, art, { cleanTitles: cfg.cleanTitles }));
  }
  start() {
    if (this.platform !== 'win32') { this.onStatus('unavailable', 'Windows only (runs on your PC)'); return; }
    const launch = () => {
      if (this.stopped) return;
      this.proc = this.spawnFn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', this.scriptPath], { windowsHide: true });
      this.proc.stdout.setEncoding('utf8');
      this.proc.stdout.on('data', (d) => {
        this.buf += d; let i;
        while ((i = this.buf.indexOf('\n')) >= 0) { this.handleLine(this.buf.slice(0, i)); this.buf = this.buf.slice(i + 1); }
      });
      this.proc.stderr.on('data', (d) => this.onStatus('error', String(d).trim().slice(0, 200)));
      this.proc.on('exit', () => {
        this.onTrack(null);
        if (this.stopped) return;
        this.restarts++;
        this.onStatus('error', 'Windows media helper stopped, restarting…');
        setTimeout(launch, Math.min(15000, 1000 * this.restarts));
      });
      this.proc.on('error', (e) => this.onStatus('error', 'Cannot start PowerShell: ' + e.message));
    };
    launch();
  }
  stop() { this.stopped = true; if (this.proc) this.proc.kill(); }
}
module.exports = { SmtcSource, pickSession, toTrack };
