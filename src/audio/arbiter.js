'use strict';
/**
 * Decides which audio feed overlays get. Sources: 'phone' (Aurasonic app / testers) and 'pc'
 * (windows/pc-audio.ps1, WASAPI loopback). Frames from the winning source are relayed, others
 * are dropped, so overlays never see two feeds fighting.
 *
 * A source is "fresh" when its last frame is younger than freshMs (default 1 s). The PC feed
 * additionally has to have carried real sound within pcSilenceMs (default 3 s): a PC feed that
 * only reports silence (nothing playing, or an exclusive-mode device hides the sound) must not
 * stop the overlays' simulated bars from animating while a song is playing.
 *
 * order is configurable (config key audioPriority, default ['phone','pc']).
 */
class AudioArbiter {
  constructor({ order = ['phone', 'pc'], freshMs = 1000, pcSilenceMs = 3000, now = Date.now } = {}) {
    this.order = order.filter((s) => s === 'phone' || s === 'pc');
    for (const s of ['phone', 'pc']) if (!this.order.includes(s)) this.order.push(s);
    Object.assign(this, { freshMs, pcSilenceMs, now });
    this.last = { phone: 0, pc: 0 }; this.lastSound = { phone: 0, pc: 0 };
  }
  setOrder(order) { if (Array.isArray(order)) this.order = [...new Set(order.filter((s) => s === 'phone' || s === 'pc'))].concat(['phone', 'pc'].filter((s) => !order.includes(s))); }
  /** Record a frame from `source` ({fft?, level, silent?}). Returns true when it should be relayed. */
  ingest(source, frame) {
    const t = this.now();
    this.last[source] = t;
    if (!frame.silent) this.lastSound[source] = t;
    return this.active(t) === source;
  }
  usable(source, t) {
    if (!this.last[source] || t - this.last[source] >= this.freshMs) return false;
    if (source === 'pc' && t - this.lastSound.pc >= this.pcSilenceMs) return false;
    return true;
  }
  /** 'phone' | 'pc' | null (null = nobody; overlays simulate). */
  active(t = this.now()) { for (const s of this.order) if (this.usable(s, t)) return s; return null; }
  /** Called when a source disconnects so it stops counting as fresh immediately. */
  drop(source) { this.last[source] = 0; this.lastSound[source] = 0; }
}
module.exports = { AudioArbiter };
