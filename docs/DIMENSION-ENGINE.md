# BGS Dimension Engine (`public/lib/bgs-dimension-engine.js`)

One shared, style-agnostic module that gives every overlay three extra "dimensions":

| Tier | Name | What it computes |
|---|---|---|
| 4D | TIME ECHO | Rolling ~2 s position/value history for each registered element, 5 ghost samples (alpha 0.4 → 0.05), a beat echo (each element as it was on the previous kick), an optional spectrogram history strip, and drop **anticipation** (0..1, rising energy over ~4 s). |
| 5D | AWARENESS | A song-state classifier over the real FFT feed: `intro`, `groove`, `build`, `drop`, `breakdown`, `outro`, `idle`, with a confidence value. Each style registers a behaviour table, and the engine eases its parameters over ~600 ms. Also an artwork accent tint, sampled once per track and capped at 20 %. |
| 6D | PHASE LIGHT | A velocity per element per frame, turned into an additive colour (hue = direction, brightness = speed), plus a radial velocity pulse on every detected kick. Pooled, with a cap of 1,536 elements by default and 2,048 hard. |

## Architecture (short)

- **No rendering.** The engine never draws, never touches the DOM and never calls `requestAnimationFrame`. It only computes numbers, and each style draws them its own way. A unit test enforces this.
- **Three stages per frame, called from the style's own rAF loop:**
  1. `D.update(dt)`: reads the audio adapter, turns the spectrum into 32 bins, computes features (energy, slope, centroid, bass share, low-band spectral flux), detects kicks, classifies the state, eases the behaviour values, and updates anticipation, motion and quality.
  2. The style writes each element's new position or value with `D.set(handle, x, y, v)`.
  3. `D.commit()`: **the one shared pass**. A single loop over the pooled typed arrays computes velocities, writes the 4D history slot, decays kick impulses and computes the 6D colour. The 4D buffer writes and the 6D colour pass are the same loop.
- **Storage:** struct-of-arrays `Float32Array`s sized once at `init` (`maxElements`, at most 2,048), a free list for pooling, and a shared history ring (120 slots at 60 Hz = 2 s) with one timestamp row for all elements. Nothing is allocated per frame.
- **Audio adapters** (`init({source})`):
  - `hub` (default in overlays): reads `window.BGS.audio`, which the hub fills from `{type:'audio', level, bass, mid, treble, beat, fft[], src}` messages. Since v1.3.0 the hub picks the feed (see *PC audio source* below) and tags every frame with `src: 'phone' | 'pc'`; `window.BGS.audioSource` is `'phone'`, `'pc'` or `'simulated'`. If `fft` is present it becomes 32 log-spaced bins (source `phone-fft`, or `pc-fft` when `src` is `pc`). If only the bands are present, a coarse 3-band spectrum is rebuilt from them (`phone-bands` / `pc-bands`). With no phone connected, the hub's simulated bars are used and marked `simulated` (turn that off with `allowSimulated:false` and the engine sees silence). Track, play state and position come from `BGS.track` and `BGS.progress()`. The artwork comes from the hub's `track` and `art` events.
  - `webaudio`: microphone or loopback through `getUserMedia` (or a passed `stream`/`node`) and an `AnalyserNode` with fftSize 2048.
  - `manual`: `D.feed({spectrum, playing, positionMs, durationMs, trackKey})`. Used by the tests, the demo page and custom inputs.
- **Idle:** when the input is paused or silent for 700 ms, the state becomes `idle`. Motion eases to 0.04, kicks stop, the spectrum decays to 0, ghost, echo and phase-light alphas are multiplied by motion, anticipation drops to 0 and the behaviour table's `idle` row applies. No music means no motion.

## API cheat-sheet

The browser exposes a shared instance as `window.BGSDimension`, and `window.BGSDimensionEngine.createEngine()` makes more. Node uses `require(...).createEngine()`. In the list below, `h` is the handle returned by `registerElement`. The string id works too.

| Method | One-line usage |
|---|---|
| `init(cfg)` | `const D = BGSDimension.init({source:'hub', hub:BGS, enable4D:true, enable5D:true, enable6D:true, center:[x,y]})` |
| `setFlags(f)` / `getFlags()` | `D.setFlags({enable6D:false})` switches a tier at runtime |
| `registerBehavior(table)` | `D.registerBehavior({groove:{reach:1}, drop:{reach:1.4}, idle:{reach:.2}})`. Missing rows fall back to `groove`. |
| `getBehavior()` | `const B = D.getBehavior(); len *= B.reach` gives the eased values for the current state |
| `registerElement(id, {mode, params})` | `const h = D.registerElement('spoke3', {mode:'trail+phase', params:{phase:'value', echo:true}})`. Returns -1 when the cap is reached. |
| `unregisterElement(h)` | `D.unregisterElement(h)` frees the slot back to the pool |
| `set(h, x, y, v)` | `D.set(h, tipX, tipY, length)` once per frame, between `update` and `commit` |
| `update(dt)` | `D.update(dt)` at the top of the rAF callback (dt in ms) |
| `commit()` | `D.commit()` after all `set` calls: the one shared 4D/6D pass |
| `step(dt, writer)` | `D.step(dt, (D) => D.set(...))`, shorthand for update → writer → commit |
| `ghosts(h, spacingMs?)` | `const g = D.ghosts(h)` returns `Float32Array [x,y,v,alpha] × 5` (empty when 4D is off) |
| `history(h, msAgo)` | `D.history(h, 500)` returns `{x,y,v,t}` from the ~2 s buffer |
| `echo(h)` | `const e = D.echo(h)` returns `[x,y,v,alpha]` as of the previous kick, fading over `echoMs` |
| `phase(h)` / `phaseCss(h, k)` | `const p = D.phase(h)` returns `{r,g,b,a}` (0..1) to draw with `'lighter'` |
| `phaseBuffer()` | Raw `Float32Array` RGBA per slot, for WebGL styles (null when 6D is off) |
| `velocity(h)` / `impulse(h)` | Per-element velocity and the decaying kick pulse (px/s), if a style wants to displace by it |
| `getState()` | `{state, confidence, previous, since}` |
| `onStateChange(cb)` | `D.onStateChange((state, prev, conf) => …)` returns an unsubscribe function |
| `onKick(cb)` | `D.onKick((strength, t) => …)` fires from spectral-flux onsets, never a timer |
| `getPulse()` | Kick envelope 0..1 (× motion), for a scale or glow bump |
| `getAnticipation()` | 0..1 pre-brighten / pre-extend amount during builds (0 when 4D is off) |
| `getSpectrum()` | Smoothed 32-bin spectrum, 0..1, low → high |
| `getSpectrogram()` | `{data:Uint8Array, cols, bins, head}` when `spectrogram:true` and 4D is on |
| `getAccentTint()` / `mixAccent(rgb)` | `{rgb, hex, amount≤0.2}`. `mixAccent([r,g,b])` pulls a house colour toward the art by at most 20 %. |
| `setArtwork(img, key)` | Called automatically from the hub. Samples once per track key. |
| `getMotion()` | 1 while playing, easing to 0.04 when idle |
| `getFeatures()` / `getThresholds()` / `setThresholds(t)` | Inspect the classifier inputs and tune the thresholds |
| `getQuality()` / `setQuality(q)` / `getStats()` | 2 = full, 1 = reduced, 0 = minimal. Stats include element count, rejected registrations and timings. |
| `debugText()` | One-line state, confidence and features for a `?debug` label (the style puts it on screen) |
| `startWebAudio({stream})` | Switch to microphone or loopback input |

`mode` is any of `trail`, `phase` or `trail+phase`, and `params.echo:true` adds the beat echo. `params.phase` is one of:
- `'direction'` (default): hue = direction of travel.
- `'radial'`: warm when moving away from `params.origin`, cool when moving toward it.
- `'value'`: warm while `v` grows, cool while it shrinks.

Other params: `speedRef` (speed that gives full brightness), `warmHue`, `coolHue`, `gain`, `kick:false` (ignore kick pulses), and `x/y/v` (start values).

## Performance decisions

- All per-element state lives in pooled typed arrays, sized once. There are no objects or closures per element per frame. Readers return shared scratch buffers, so read them right away.
- One loop does all the per-element work (velocity, history write, impulse decay, phase colour). History is written at a fixed 60 Hz rather than per frame, so 144 Hz monitors don't shorten the 2 s window. Ghost lookups are lazy, so they only cost something when a style reads them.
- The classifier runs on 32 bins and a 10 Hz energy ring (40 samples), so it costs about the same regardless of FFT size.
- **Graceful degradation:** when the measured frame time stays above 1.4 × budget for 2 s, quality drops one step. Quality 1 uses 3 ghosts, no spectrogram and half the 6D budget. Quality 0 uses 2 ghosts, a quarter of the 6D budget and history at 30 Hz. Quality comes back after 8 s of good frames. `?quality=full` on Pulse pins full quality. Reduced motion (`?motion=reduced` or the OS setting) caps ghosts at 3 and softens kick pulses.
- **Measured** (this box, Node 24, 1,200 frames of synthetic drop audio, every element trail+phase+echo):

  | Elements | `update` | `commit` | Reading ghosts + phase for every element |
  |---|---|---|---|
  | 84 | 0.009 ms | 0.015 ms | 0.036 ms |
  | 512 | 0.006 ms | 0.065 ms | 0.195 ms |
  | 2,048 | 0.010 ms | 0.250 ms | 0.898 ms |

- **Pulse in headless Chrome** (CPU raster, no GPU, 620 × 680, DPR 2, real hub with the synthetic phone FFT feed): the JS per frame for engine plus drawing averages 0.4 ms (p95 0.6 to 0.7 ms). Frame intervals:

  | Pulse version | Average frame interval |
  |---|---|
  | Original v1.1.0 | 16.6 ms |
  | Idle or intro | 16.9 ms |
  | Groove | 17.9 ms |
  | Build | 18.5 ms |
  | Drop, all tiers on (burst + extra rotation) | 22.6 ms, p95 30.1 ms |
  | Drop with 4D off | 17.9 ms |
  | Drop with 6D off | 20.9 ms |
  | Drop with all tiers off | 17.6 ms |

  The extra cost in a drop is canvas rasterising on the CPU (ghost arcs and glows), not the engine. On a GPU-accelerated OBS browser source it should be much lower, but that hasn't been measured. Full numbers are in `previews/pulse-dimension/results.json` and `frame-times.json`.

## Classifier: features, thresholds, tuning

Features (all from the real spectrum):

- **energy**: mean of the 32 bins. Auto-gain divides it by a slow peak follower (floor `agcFloor`, decay `agcDecaySec`), so states don't depend on the system volume.
- **eFast / eAvg / eLong**: exponential averages over 0.3 s, 1.5 s and 12 s (the 12 s one starts fast when music starts).
- **slope**: least-squares slope of eFast over the last 3 s, in energy per second. **rising** means 4 of the last 5 half-seconds went up and no single half-second holds more than 45 % of the rise (`buildStepMax`), so a sudden jump is not a build.
- **centroid**: spectral centroid, 0..1, smoothed. Shown in debug and available to styles.
- **bassShare**: share of the spectrum in the lowest 16 % of bins.
- **flux**: low-band positive spectral flux, used for kicks.

Decision order (the first match wins; a new state must hold for `holdMs`, or `dropHoldMs` for drops):

| State | Rule (default thresholds) |
|---|---|
| idle | not playing, or raw energy < `silence` 0.02 for `idleAfterMs` 700 ms |
| drop | after `warmupSec` 3 s: eFast ≥ `dropEnergy` 0.68 and bassShare ≥ `dropBassMin` 0.15, plus one of:<br>• a step up: eFast ≥ `dropJump` 1.22 × the level 0.6 to 1.6 s ago<br>• bass ≥ `dropBassJump` 1.8 × its level then<br>• eFast ≥ `dropOverLong` 1.3 × eLong<br>• a build in the last 3 s.<br>Stays a drop while eFast ≥ `dropKeep` 0.72 × the entry level. |
| build | slope ≥ `buildSlope` 0.035/s and rising and eAvg ≥ `buildMinEnergy` 0.16 (not in the last 14 % of the track). Leaving a build for groove takes 2.5 × `holdMs`, which gives the drop time to land. |
| outro | progress ≥ `outroProgress` 0.86 and (slope ≤ `outroSlope` −0.004 or eAvg < `grooveMin`) |
| intro | no groove yet, under `introMaxSec` 45 s into the track, eAvg < `introEnergyMax` 0.30 |
| breakdown | after a groove: eAvg < `breakdownRatio` 0.62 × eLong, or (bassShare < `breakdownBassMax` 0.18 and eAvg < `grooveMin`) |
| groove | eAvg ≥ 0.8 × `grooveMin` 0.30 |

Kicks: low-band flux > max(`kickMinFlux` 0.045, `kickK` 1.7 × its running mean), bass ≥ `kickBassMin` 0.10, and at least `kickRefractoryMs` 170 ms since the last kick. A steady tone has zero flux, so it never kicks.

**Tuning:** pass `init({thresholds:{dropEnergy:0.6}})` or call `D.setThresholds({...})` live. Then open any upgraded overlay with `?debug` and watch the label (state, confidence, E, slope, C, bass share, kicks per second, source, quality):

| Problem | Fix |
|---|---|
| Drops are missed | Lower `dropEnergy`, `dropJump` or `dropBassMin` |
| Grooves look like drops | Raise `dropEnergy` |
| Builds are too eager | Raise `buildSlope` or lower `buildStepMax` |
| Too many breakdowns | Lower `breakdownRatio` |
| Hi-hats trigger kicks | Raise `kickK` or `kickMinFlux` |
| Soft kicks are missed | Lower `kickK` or `kickMinFlux` |

The synthetic song in `public/test/synth-audio.js` and `test/dimension-engine.test.js` is the regression check for any tuning change.

## What a style must implement to integrate

1. Load the engine after the hub: `<script src="/lib/hub.js"></script><script src="/lib/bgs-dimension-engine.js"></script>`.
2. Put `const DIM_FLAGS = { enable4D: true, enable5D: true, enable6D: true };` at the top of the script, and pass `BGS.flag('d4', DIM_FLAGS.enable4D)` (and the same for d5 and d6) into `init`, so `?d4=0` etc. work per OBS source.
3. `BGSDimension.init({source:'hub', hub:BGS, ...flags, center:[cx,cy], maxElements:…, debug})`.
4. Register a behaviour table with all 7 states (the row for the style is in `docs/DIMENSION-TIERS.md`) and drive every reactive parameter from `D.getBehavior()`.
5. Register one element per thing that should trail or glow (stay within the cap), then per frame do `update` → `set` → `commit`.
6. Draw what the engine exposes: ghosts and echo (4D), phase colour with additive blending (6D), and spectrum, pulse, anticipation and the accent tint. Don't keep a local history buffer, classifier or velocity colouring.
7. Make sure the style still looks right with each flag off. Every engine reader returns empty or zero values for an off tier, so the base look must not depend on them.
8. Add `?debug` to show `D.getState()` and `D.debugText()` in a small label, and an idle "No Music Playing" label.

## Pulse integration notes: the reference pattern

`public/overlays/pulse.html` (7. Aurasonic Pulse) uses exactly these engine APIs:

- `BGSDimension.init({source:'hub', hub:BGS, enable4D/5D/6D from DIM_FLAGS + ?d4/?d5/?d6, center:[310,250], kickRadius:300, kickStrength:420, maxElements:128, ghostSpacingMs:60, echoMs:1200, phaseSpeedRef:420, reducedMotion, debug})`
- `D.registerBehavior(PULSE_BEHAVIOR)`: 7 rows with `reach, density, spin, bright, crown, antReach, antBright, burst`.
- `D.registerElement('spoke'+i, {mode:'trail+phase', params:{phase:'value', echo:true, warmHue:335, coolHue:196, speedRef:420}})` for all 84 spoke tips. `v` is the spoke length, so the 6D colour follows the extension velocity: growing spokes glow warm (hot pink), retracting ones glow cool (#35C8FF).
- Per frame: `D.update(dt)`, then `D.getBehavior()`, `D.getMotion()`, `D.getAnticipation()`, `D.getSpectrum()` and `D.getPulse()`, then `D.set(tips[i], x, y, len)` for each spoke, then `D.commit()`.
- To draw: `D.mixAccent(pal.c2rgb)` (art tint ≤ 20 %), `D.echo(tip)` (the previous beat's ring as a fading polygon), `D.ghosts(tip)` (5 rotational ghost spokes, with arcs where a spoke moved far, as in the drop's extra rotation), `D.phase(tip)` (additive tip glow) and `D.getFlags()`.
- Events: `D.onKick` makes the expanding beat rings. `D.onStateChange('drop')` adds one extra full rotation (eased) and a burst halo.
- `?debug` shows `D.getState()` and `D.debugText()`. `?quality=full` calls `D.setQuality(2)`. `?perf` records frame times in `window.__dimPerf`.

Behaviour table (from the brief):

| State | Behaviour |
|---|---|
| intro | slow, sparse spokes (every other spoke faded) |
| groove | normal |
| build | spokes pre-extend and pre-brighten with engine anticipation |
| drop | full burst (longer, thicker spokes, halo) plus one extra rotation kick |
| breakdown | spokes retract to a calm, even crown |
| outro | shorter, slower, partly sparse |
| idle | near-still, dimmed, "NO MUSIC PLAYING" |

## PC audio source (v1.3.0)

The hub can feed `source:'hub'` from the PC's own sound output, so the engine reacts to real audio with no phone.

**Pipeline** (`windows/pc-audio.ps1` + `windows/pc-audio.cs`, started by the hub like `smtc.ps1`; reference implementation `src/audio/pcdsp.js`):
1. WASAPI **loopback** of the default render device through Core Audio COM interop (shared mode, no install, C# compiled by Windows PowerShell's `Add-Type`). Device changes are polled once a second and an invalidated device is reopened. Loopback delivers no packets while nothing plays, so the helper feeds silence on its own clock.
2. Channels are averaged to mono. The last **2048 samples** are Hann-windowed and run through a radix-2 FFT, about 40 times per second. Magnitudes are normalised so a full-scale sine reads 1.0.
3. **128 log-spaced bins, 30 Hz to 16 kHz** (clamped to 0.45 x sample rate). Bins narrower than an FFT bin are linearly interpolated, wider ones take the peak. Then dB, plus a **+3 dB/octave tilt** (reference 100 Hz) so highs are not dead.
4. **AGC and gate:** the peak follows the loudest bin (50 ms attack, 4 dB/s release that speeds up by 0.5 dB/s per dB when the signal is more than 12 dB under the peak, floor -60 dB, so even a very quiet track fills the display). Output is the 48 dB below that peak mapped to 0..1. A window RMS under -75 dBFS counts as silence: all bins 0, the AGC holds, no beat.
5. **Smoothing:** 20 ms attack, 110 ms release per bin. `fft[i]` = round(smoothed x 255).
6. `bass` < 250 Hz, `mid` 250 Hz to 4 kHz, `treble` above (means of the smoothed bins, 0..1). `level` = mean of all bins x 1.5, clamped.
7. **Beat:** mean unsmoothed bass (< 150 Hz) must exceed 0.25, 1.35 x the last 30 frames' average + 0.03, be rising, and be at least 0.26 s after the previous beat.

The `fft` array has the same shape as the phone's (128 values 0..255, low to high), so `fftScale:'auto'` takes the log path (`L >= 48`) for it.

**Which feed wins** (`src/audio/arbiter.js`, order from config `audioPriority`, default `['phone','pc']`): the first source in the order that is *fresh* (last frame under 1 s old). The PC feed must also have carried real sound within 3 s (frames flagged `silent` do not count), so a PC that only hears silence never blocks the simulated bars. Only the winning feed is relayed; the hub's state message carries `audio: { active: 'phone' | 'pc' | null }` and `sources.pcaudio` has the helper status. `active: null` means overlays simulate.

**Tuning:** the constants are at the top of `src/audio/pcdsp.js` and the same names at the top of `PcDsp` in `pc-audio.cs`. After changing either, run `node tools/gen-pcdsp-golden.js` and `tools/verify-csharp-dsp.sh` (needs Mono), and keep the two files identical.

**Troubleshooting:**
- *Debug shows `simulated` while music plays*: the helper hears silence. Most often the output device is in **exclusive mode** (Sound settings → device → Properties → Advanced → untick "Allow applications to take exclusive control"; use shared/DirectSound output in AIMP and foobar2000), or the music plays on a different device than the Windows default.
- *Debug shows `phone-fft` but you want PC*: the phone wins while it is connected. Disconnect it or set `audioPriority: ['pc','phone']`.
- *Settings page says the helper failed*: run `powershell -NoProfile -ExecutionPolicy Bypass -File windows\pc-audio.ps1` and read the message (antivirus, no `powershell.exe`, unwritable `%TEMP%`).
- Test without a PC: `node tools/feed-audio.js 7788 groove:30 pc-audio` streams synthetic frames as the `pc-audio` role.

## Time Echo pack (v1.4.0): four more engine styles

`public/overlays/echocard.html`, `echowave.html`, `echoburst.html` and `echovinyl.html` (gallery 29-32) follow the same integration pattern as Pulse through a small shared helper, `public/lib/time-echo.js`:

- `TimeEcho.setup({land, port, canvases, engine, behavior, flags, onLayout})` picks the 16:9 or 9:16 layout (`?layout=auto|landscape|portrait`), sizes the canvases to the source (`?dpr`), and calls `BGSDimension.init` with `DIM_FLAGS` + `?d4/?d5/?d6`, `?debug` and `?quality=full`. It sets the 6D hues to the brand: warm `phaseWarmHue: 303` (#B43EAD) and cool `phaseCoolHue: 196` (#35C8FF).
- `TimeEcho.frame(fn)` wraps the frame and records frame times in `window.__dimPerf` (`?perf`), like Pulse.

| Style | Elements | 4D Time Echo | 6D Phase Light |
|---|---|---|---|
| 29 Time Echo Card | 1 (the cover tile: x/y drift with the bass, v = scale) | `ghosts()` = 5 stacked echo frames behind the cover, `echo()` = last kick's frame expanding away | glow around the tile as it breathes |
| 30 Echo Waveform Ticker | 65 (half-spectrum peaks, mirrored) | 5 past spectrum outlines, last kick's outline floating up | rising peaks glow warm, falling cool; particles take the phase colour |
| 31 Echo Radial Burst | 160 (spike tips) | 5 past spike contours as fading rings, last kick's contour expanding | additive tip glow |
| 32 Echo Vinyl | 4 (3 rim-arc heads, 1 bass) | ghost arcs behind each rim arc; groove rings replay the bass from `history(h, 0..360 ms)` so kicks ripple outward | arc heads glow as the arcs stretch / shrink with the bass |

Each page has its own 7-row behaviour table (`CARD_BEHAVIOR`, `WAVE_BEHAVIOR`, `BURST_BEHAVIOR`, `VINYL_BEHAVIOR`) and stays near-still on `idle` (all motion is multiplied by `D.getMotion()`; the vinyl spins down and the ticker stops scrolling when paused).

### Title fitting (v1.4.1)

`TimeEcho.fitTitle(box, text, {twoTone, lines, min, minTrack})` in `public/lib/time-echo.js` replaces `BGS.marquee` for the card, burst and vinyl titles and artists: 1) one line at the design size, 2) shrink down to `min` × design size, 3) wrap onto up to `lines` balanced lines (every split rendered and measured in the DOM; natural breaks before "(" or after "," preferred), shrinking down to `min`, 4) only then a marquee at the minimum size that starts at the beginning, holds 3.5 s, glides to the end at 55 px/s, holds 2 s, fades out and restarts at the beginning. It re-fits on layout changes (16:9 / 9:16) and when fonts load. `TimeEcho.fitInfo()` reports the mode of each box.

## Time Echo II (v1.5.0): six scenes, four with FFT-driven dancers

`echostage`, `echocity`, `echosunset`, `echoholo`, `echoline`, `echolight` (gallery 33-38) use `TimeEcho.setup` / `TimeEcho.frame` / `TimeEcho.fitTitle` like 29-32, plus a shared `public/lib/echo-scenes.css` for the Now Playing block.

| Style | Elements | 4D Time Echo | 6D Phase Light |
|---|---|---|---|
| 33 Echo Stage | 1 (the cover: drift + scale) | ghost frames of the breathing cover, kick frame expanding | glow behind the cover |
| 34 Echo City | 21 towers (v = height) | hollow glass top at each tower's recent peak (max of `ghosts()` heights) | warm / cool glow at rising / falling tower tops |
| 35 Echo Sunset | 5 dancers (hips, v = drive) | dark motion smears = the dancers' real poses 70-350 ms ago, alpha from `ghosts()` | rim light brightens with dancer speed |
| 36 Echo Hologram | 1 dancer | 3 afterimages (lit, striped hologram bodies), poses 140 / 280 / 420 ms ago, stepped back and fading fast | hologram brightens / shifts hue with speed |
| 37 Echo Line Dancer | 1 dancer | 2 ghost outline copies, poses 160 / 340 ms ago, stepped back | line glow heats up with speed |
| 38 Echo Lightning | 2 figures | 2 distinct, glowing echoes of past poses per figure (170 / 360 ms) | bolts flare whiter with speed |

### FFT-driven dance (`public/lib/echo-dance.js`)

`EchoDance.dancer(opts)` plays the recorded CMU mocap clips from `public/mocap/clips.json` (26 joints, 30 fps) flat on a 2D canvas. Each frame `dancer.update(dt, EchoDance.audio(D, BGS), speed)`:

- **drive** (0..1) = engine motion × (level + bass). It gates clip playback and blends the pose between a relaxed standing pose (silence / idle / paused) and the full recorded dance.
- **tempo**: playback rate = hub tempo (`BGS.audio.bpm`) / clip tempo, folded into 0.7-1.45×, × drive, pushed forward by the beat pulse. Its own beat clock (phase-locked to engine kicks) switches clips every 16 beats.
- **bass**: knee-bend bounce from pulse + bass; engine kicks (`D.onKick`) trigger hops (from the floor only) and small body turns.
- **mids**: two-beat pendulum arm swing about the shoulders and a torso sway.
- **treble**: wrist / hand flicks and head accents; the styles also use it for sparks, glints and lightning branches.
- `opts.yawMax` limits how far kicks can turn a dancer from its base angle (36 and 37 use it so the body stays readable); `EchoDance.body()` draws a merged filled body + outline rings (36, 37) so overlapping limbs never tangle.
- `EchoDance.human(pose2d, s, { build: 'male'|'female', clothes: 'jacket'|null, hair: 'short'|'pony'|'long', swing: [dx, dy] })` (v1.5.2) turns the 26 projected joints into a real body: a smooth torso outline (shoulders, chest / bust, waist, hips), a neck, an analytic head with a face profile that turns with `pose.facing`, hair, tapered upper arms / forearms / hands with thumbs, thighs / calves / shoes, plus detail lines (eye, ear, mouth, collar / zip / hem, cuffs, knee creases, soles). Parts are split into far limbs / torso / near limbs by `pose.nearLeft`, so limbs pass in front of or behind the body correctly. `EchoDance.paintHuman(ctx, H, style)` paints it (glow + edge strokes, opaque body fill per part, detail lines, optional `pre` / `post` hooks; `alpha < 1` renders on a layer first so a fading ghost shows no inner seams). `EchoDance.swing(dancer, pose, cx, cy, s)` gives the hair lag. Used by 36 (female, ponytail, scan-stripe fill), 37 (male, jacket) and 38 (male short hair + female long hair, outline re-drawn as jittered bolts).
- `EchoBody` (`public/lib/echo-body.js`, v1.5.3) replaces it in 36-38. `EchoBody.build(pose2d, s, look)` makes one union body path (every part wound the same way, so it fills without seams): torso with trapezius / chest or bust / waist / hips / glutes, neck, a head (skull + jaw + face profile that turns with `pose.facing`), hair (short / ponytail / long, swinging with `look.swing`), muscle-profiled arms and legs, hands (palm, four two-joint fingers, thumb), bare feet or sneakers, plus line art: face, anatomy (collarbones, pecs / bust, abs line, groin, knees, quads) or clothing (collar, lapels, zip, hem, pocket, seams, elbow / knee folds, cuffs, laces), and the near limbs' contours. `EchoBody.paint(ctx, body, style)` lights it on offscreen layers: optional `occlude` (erases what is behind, so ghosts never blob over the current pose), outer glow (blurred mask), the interior gradient (optional scan-stripe cut-out), rim lights (mask minus a blurred, light-shifted mask: a bright inner edge, stronger on the key-light side, so the form reads round), `edgeFx` (e.g. lightning, kept to the band just inside the silhouette), then the lines. `EchoBody.lite` (set from the engine's quality step-down) skips the glow and wide rims.
- v1.5.4: `body.items` lists every part with a material (`jacket` / `pants` / `shoe` / `skin` / `hair`), a depth (`g`: far limbs < ponytail < legs < neck < torso < head < hair < near limbs) and a shading axis (`cyl` = [ax, ay, bx, by, halfWidth]) or centre + radius. `style.solid = { mats, hl, shadow, edge, alpha }` paints the parts back to front, each filled with its material and shaded toward the key light (cylinder gradient across limbs, sphere gradient on torso / head / hands / feet) with a soft dark inner edge, then composites it solid; rims, glow and lines go on top. 37 uses it for the clothed man, 38 for the bodies of light (plus lightning strands through every limb via `edgeFx` with `edgeBand: 0`). 36 does not use it.
- Every pose is kept for ~1.2 s; `dancer.ghostAt(ms)` returns the real past pose for the echo trails, with alphas from `D.ghosts(h)` (so `?d4=0` removes the trails).

## 39 Divino Cat (v1.6.0)

`divinocat` uses `TimeEcho.setup` / `TimeEcho.frame` / `TimeEcho.fitTitle` and reads the FFT through `EchoDance.audio(D, BGS)`, but draws its own character from `public/lib/divino-cat.js`:

- `DivinoCat.dancer()` plays the clip's routine (17 key poses, `DivinoCat.MOVES`) on the hub tempo, one pose hit every 2 beats. drive = engine motion × (level + bass), the same formula as `EchoDance`; drive 0 freezes the routine and blends to `DivinoCat.STAND`. Bass = squat bounce, `D.onKick` = hop + squash, mids = hip sway / lean, treble = head bob / paw flicks. All pose values run through damped springs.
- `DivinoCat.rig(pose)` is a small 2D rig (units, y up, floor 0) with 2-bone IK for arms and legs (bone lengths are kept, planted feet stay on the floor).
- `DivinoCat.paint(ctx, pose, x, y, s, opts)` renders the cat to an offscreen canvas (shaded parts, fur strands under and over every outline, back rim light), then the local floor patch, horizon line, faded mirror reflection, soft halo and the cat. On the engine's quality step-down (`lite`) it skips the rim light, blur and halo.
- v1.6.1: `createCat3D(THREE, DivinoCat)` (`public/lib/divino-cat3d.js`, ES module) lifts the 2D rig into 3D (hands in front of the body or face, knees forward), poses spheres / open cylinders / lathed ears / extruded lenses / an instanced link chain, and renders them to a transparent WebGL canvas laid out like `DivinoCat.box()`; `DivinoCat.composite()` then adds the floor, line and reflection. Fur = 9 shell layers per furry part (vertex push along the normal, strand cells from the unscaled surface position so strands don't swim), 5 on the quality step-down. `DivinoCat.paint()` (2D) is the fallback without WebGL.
- 5D: `CAT_BEHAVIOR` rows set how hard it dances, the rim light and the floor line glow. 6D: `D.phase()` brightens the rim light with speed. 4D: `D.ghosts()` only lifts the reflection strength (no echo copies, to match the clip).

