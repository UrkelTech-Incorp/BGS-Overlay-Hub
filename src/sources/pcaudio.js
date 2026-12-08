'use strict';
const path = require('path');
const { spawn } = require('child_process');

/**
 * PC system-audio source. windows/pc-audio.ps1 (Windows PowerShell 5.1 + inline C#, WASAPI loopback)
 * prints JSON lines on stdout:
 *   {"type":"status","state":"ok|waiting|error","message":"...","device":"...","rate":48000}
 *   {"type":"audio","level":..,"bass":..,"mid":..,"treble":..,"beat":false,"silent":false,"fft":[128 ints]}
 * Audio frames go to onFrame, status lines to onStatus. The helper is restarted when it dies.
 */
class PcAudioSource {
  constructor({ onFrame, onStatus, scriptPath, platform = process.platform, spawnFn = spawn, enabled = true, pid = process.pid }) {
    Object.assign(this, { onFrame, onStatus, platform, spawnFn, enabled, pid });
    this.scriptPath = scriptPath || path.join(__dirname, '..', '..', 'windows', 'pc-audio.ps1');
    this.proc = null; this.buf = ''; this.stopped = false; this.restarts = 0; this.lastError = '';
  }
  handleLine(text) {
    text = text.replace(/^\uFEFF/, '').trim();
    if (!text) return;
    let m; try { m = JSON.parse(text); } catch { return; }
    if (m.type === 'audio') { this.restarts = 0; this.onFrame(m); }
    else if (m.type === 'status') this.onStatus(m.state === 'ok' ? 'ok' : m.state === 'error' ? 'error' : 'waiting', m.message || '');
  }
  start() {
    if (!this.enabled) { this.onStatus('off', 'Turned off (--no-pc-audio)'); return; }
    if (this.platform !== 'win32') { this.onStatus('unavailable', 'Windows only (runs on your PC)'); return; }
    this.onStatus('waiting', 'Starting PC audio helper…');
    const launch = () => {
      if (this.stopped) return;
      this.buf = '';
      this.proc = this.spawnFn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', this.scriptPath, '-HubPid', String(this.pid)], { windowsHide: true });
      this.proc.stdout.setEncoding('utf8');
      this.proc.stdout.on('data', (d) => {
        this.buf += d; let i;
        while ((i = this.buf.indexOf('\n')) >= 0) { this.handleLine(this.buf.slice(0, i)); this.buf = this.buf.slice(i + 1); }
      });
      this.proc.stderr.on('data', (d) => { this.lastError = String(d).trim().slice(0, 200); this.onStatus('error', this.lastError); });
      this.proc.on('exit', () => {
        if (this.stopped) return;
        this.restarts++;
        this.onStatus('error', 'PC audio helper stopped, restarting…' + (this.lastError ? ' (' + this.lastError + ')' : ''));
        setTimeout(launch, Math.min(15000, 1000 * this.restarts));
      });
      this.proc.on('error', (e) => this.onStatus('error', 'Cannot start PowerShell: ' + e.message));
    };
    launch();
  }
  stop() { this.stopped = true; if (this.proc) this.proc.kill(); }
}
module.exports = { PcAudioSource };
