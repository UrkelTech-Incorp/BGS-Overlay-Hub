'use strict';
/**
 * Source selection.
 *
 * Each source reports a state: { track, playing, updatedAt, changedAt }.
 * Auto mode:
 *   1. among sources that are currently PLAYING, pick the one that comes first
 *      in the priority list;
 *   2. if nothing is playing, keep showing the most recently paused one for
 *      pauseHoldSec (so the overlay doesn't vanish the instant you pause);
 *   3. otherwise nothing (overlay hides itself).
 * Pinned mode (mode = a source name): only that source is considered.
 */
class Selector {
  constructor() { this.states = new Map(); }

  set(name, track, now = Date.now()) {
    if (!track) { this.states.delete(name); return; }
    const prev = this.states.get(name);
    const changed = !prev || prev.track.key !== track.key || prev.track.playing !== track.playing;
    this.states.set(name, { name, track, updatedAt: now, changedAt: changed ? now : prev.changedAt });
  }
  clear(name) { this.states.delete(name); }

  select(cfg, now = Date.now()) {
    const priority = (cfg.priority && cfg.priority.length ? cfg.priority : ['phone', 'smtc', 'spotify', 'lastfm']);
    const enabled = (n) => !cfg.sources || !cfg.sources[n] || cfg.sources[n].enabled !== false;
    const holdMs = (cfg.pauseHoldSec ?? 300) * 1000;
    const rank = (n) => { const i = priority.indexOf(n); return i < 0 ? 999 : i; };

    let cands = [...this.states.values()].filter((s) => enabled(s.name) || s.name === 'test');
    // A running "test" song (settings page button) always wins.
    const test = cands.find((s) => s.name === 'test');
    if (test) return test;
    if (cfg.mode && cfg.mode !== 'auto') cands = cands.filter((s) => s.name === cfg.mode);

    const playing = cands.filter((s) => s.track.playing).sort((a, b) => rank(a.name) - rank(b.name));
    if (playing.length) return playing[0];

    const paused = cands
      .filter((s) => holdMs === 0 || now - s.changedAt <= holdMs)
      .sort((a, b) => b.changedAt - a.changedAt || rank(a.name) - rank(b.name));
    return paused[0] || null;
  }
}
module.exports = { Selector };
