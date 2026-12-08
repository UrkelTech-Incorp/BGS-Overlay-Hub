# Dimension tiers per style (4D / 5D / 6D)
Status: **draft for review**. Nothing below is built yet. Only `/overlay/pulse` uses the engine today (see `docs/DIMENSION-ENGINE.md`). Once a section is approved, that style gets the same treatment as Pulse: it loads `/lib/bgs-dimension-engine.js`, has `DIM_FLAGS = { enable4D, enable5D, enable6D }` at the top of the file (overridable with `?d4=0&d5=0&d6=0`), shows the 5D state label with `?debug`, and does not reimplement history buffers, state classification or velocity colouring.
How to read a section:

- **4D**: what gets registered for trails / beat echo (and whether the spectrogram strip is used).
- **5D**: the behaviour table to register with `D.registerBehavior()`. The engine eases between rows over ~600 ms. `build` rows use `D.getAnticipation()` for pre-extend / pre-brighten. `idle` must be near-still.
- **6D**: which elements get phase light and how. Always drawn additively, so the base palette survives, and kept within the engine's element cap.
Reference: **7. Aurasonic Pulse** (`/overlay/pulse`) is done and is the pattern to copy.

### 1. Neon Card (`/overlay/card`)

**4D**: The rotating neon edge leaves a 5-ghost light trail around the frame; on each kick the edge glow snapshot lingers as a fading echo outline.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Edge rotates at half speed, glass dimmed, album-art glow low |
| groove | Normal edge rotation and art glow |
| build | Edge speeds up, glow and light-sweep pre-brighten with engine anticipation |
| drop | Edge spins one fast lap, glass flashes, art glow at full |
| breakdown | Edge slows to a calm breathing outline, sweep paused |
| outro | Edge slows and thins, glow fades toward the base |
| idle | Edge still, glass dimmed, no sweep |

**6D**: Edge segments are phase-lit by travel direction (hue follows the lap), brightest while the edge accelerates; kicks flash the corners.

### 2. Chrome Glass (`/overlay/chrome`)

**4D**: The animated sheen leaves a 5-step ghost streak across the frosted glass; the previous kick's sheen position stays as a faint echo band.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Slow, soft sheen, metallic title muted |
| groove | Normal sheen sweep |
| build | Sheen frequency rises and the chrome pre-brightens with anticipation |
| drop | Double sheen burst across frame and title |
| breakdown | Sheen parks at the edge, glass breathes slowly |
| outro | Sheen slows and dims |
| idle | No sheen, frame still and dimmed |

**6D**: Sheen band and title highlights are phase-lit by sweep velocity (warm on the forward sweep, cool on return), additive over the platinum.

### 3. Vinyl Spin (`/overlay/vinyl`)

**4D**: Groove highlights on the spinning record leave rotational ghost arcs; the tonearm's position at the last kick lingers as a faint echo.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Record spins at 33 rpm feel, sleeve half out |
| groove | Normal spin |
| build | Spin speeds up and label glow pre-brightens with anticipation |
| drop | Spin jumps (one extra rev), record pops further out of the sleeve |
| breakdown | Spin slows, record eases back toward the sleeve |
| outro | Spin winds down |
| idle | Record stopped and dimmed in the sleeve |

**6D**: Groove highlights are phase-lit by angular velocity: hue follows spin direction, brightness follows rpm; kicks send a radial pulse through the grooves.

### 4. Spectrum Bar (`/overlay/spectrum`)

**4D**: Each spectrum bar keeps 5 ghost tops (falling peak trails); the optional spectrogram history strip runs under the bar.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Bars short and sparse (every other bar), cover spins slowly |
| groove | Normal bars |
| build | Bars pre-extend and pre-brighten with anticipation, cover spins faster |
| drop | Bars at full height with a white-hot cap, one extra cover spin |
| breakdown | Bars settle into a low, even comb |
| outro | Bars shrink and the cover slows |
| idle | Bars flat and dimmed, cover still |

**6D**: Bar caps are phase-lit by vertical velocity: rising glows warm, falling glows cool; kicks pulse the bars nearest the cover.

### 5. Cyber Glitch (`/overlay/glitch`)

**4D**: RGB-split slices leave 5 ghost offsets (a time-smeared split); the last kick's glitch frame stays as a fading echo slice.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Rare, small glitches, scanlines faint |
| groove | Normal glitch rate |
| build | Glitch rate and RGB-split distance rise with anticipation |
| drop | Full glitch burst with a hard frame tear |
| breakdown | Glitches stop, scanlines roll slowly |
| outro | Glitch rate falls, HUD dims |
| idle | No glitches, HUD still and dimmed |

**6D**: Glitch slices are phase-lit by displacement velocity (hue = slice direction), additive over the cyan/magenta split.

### 6. Minimal Lower-Third (`/overlay/minimal`)

**4D**: The growing underline leaves a short 5-ghost trail at its leading edge; the last kick's underline length echoes as a faint line.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Underline grows slowly, thin |
| groove | Normal underline pulse |
| build | Underline pre-extends and brightens with anticipation |
| drop | Underline snaps to full width with a bright flash |
| breakdown | Underline holds still at half width |
| outro | Underline retracts slowly |
| idle | Underline still and dimmed |

**6D**: Only the underline tip is phase-lit by its growth velocity (warm while growing, cool while retracting); text stays untouched.

### 8. Ticker (`/overlay/ticker`)

**4D**: Scrolling title leaves 5 ghost copies behind on speed changes; a spectrogram history strip can run along the bottom edge.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Slow scroll, thin glow line |
| groove | Normal scroll |
| build | Scroll accelerates and the strip pre-brightens with anticipation |
| drop | Scroll lurches forward once, strip flashes |
| breakdown | Scroll slows to a crawl |
| outro | Scroll slows and dims |
| idle | Scroll stopped, strip dimmed |

**6D**: Glyph edges are phase-lit by scroll velocity (cool at rest, warm when accelerating); kicks pulse the strip outward from the title.

### 9. Paint Splash (`/overlay/splash`)

**4D**: Paint droplets keep 5 ghost positions (motion-blurred splatter trails); each kick's splash shape lingers as a fading echo stain.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Small sparse droplets, banner calm |
| groove | Normal splashes on kicks |
| build | Droplets gather and pre-brighten with anticipation |
| drop | Big rainbow paint burst across the banner |
| breakdown | Paint drips slowly, no new splashes |
| outro | Splashes shrink and fade |
| idle | Paint frozen and dimmed |

**6D**: Every droplet is phase-lit by its flight velocity (hue = direction of travel); kicks throw a radial pulse into nearby droplets.

### 10. Neon Waveform (`/overlay/waveform`)

**4D**: The flame-peak waveform keeps 5 ghost waveforms behind it (a time echo of the last ~0.35 s); spectrogram strip optional below.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Low, smooth waveform, fewer peaks |
| groove | Normal waveform |
| build | Peaks pre-extend and brighten with anticipation |
| drop | Full-height flame peaks with a white core |
| breakdown | Waveform flattens into a gentle sine |
| outro | Waveform lowers and slows |
| idle | Flat line, dimmed |

**6D**: Wave points are phase-lit by vertical velocity: shooting up warm, falling cool; additive over the rainbow.

### 11. Liquid Drip (`/overlay/drip`)

**4D**: Drips keep 5 ghost positions as they fall (liquid streaks); the last kick's drip front lingers as an echo line.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Few slow drips |
| groove | Normal drips |
| build | Drips swell and pre-brighten with anticipation |
| drop | All drips release at once (a pour) |
| breakdown | Drips slow and pool |
| outro | Drips thin out and stop |
| idle | No new drips, card dimmed |

**6D**: Drip heads are phase-lit by fall speed (bright when fast), hue by direction; kicks shake drips outward.

### 12. Hex Tunnel (`/overlay/hex`)

**4D**: Tunnel rings keep 5 ghost depths (a depth echo as they rush forward); the previous kick's ring persists as a fading hex outline.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Tunnel moves slowly, sparse rings |
| groove | Normal tunnel speed |
| build | Tunnel accelerates and rings pre-brighten with anticipation |
| drop | Warp jump: tunnel surges forward one ring |
| breakdown | Tunnel drifts, rings breathe |
| outro | Tunnel slows and dims |
| idle | Tunnel still and dimmed |

**6D**: Ring vertices are phase-lit by their screen velocity (hue = outward direction); kicks send a radial pulse down the tunnel.

### 13. Warp Burst (`/overlay/warp`)

**4D**: Light-dashes keep 5 ghost positions (streak trails); the last kick's burst pattern lingers as an echo.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Few slow dashes |
| groove | Normal dash rate |
| build | Dashes gather speed and pre-brighten with anticipation |
| drop | Full warp burst of dashes and particles |
| breakdown | Dashes drift slowly |
| outro | Dash rate falls |
| idle | No dashes, card dimmed |

**6D**: Every dash and particle is phase-lit by velocity (hue = flight direction, brightness = speed); kicks add a radial pulse.

### 14. Neon Suit (`/overlay/suit`)

**4D**: The dancer's LED joints leave 5 ghost positions (light-painting trails); the pose at the last kick lingers as a faint echo silhouette.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Dancers sway, low LED glow |
| groove | Normal dance |
| build | Moves get bigger and LEDs pre-brighten with anticipation |
| drop | Full-energy move with a floor flash |
| breakdown | Dancers slow to a two-step |
| outro | Dancers wind down |
| idle | Dancers idle in place, dimmed |

**6D**: LED joints are phase-lit by limb velocity (hue = swing direction); kicks pulse the floor reflection outward from the lead.

### 15. Electric Duo (`/overlay/duo`)

**4D**: Both dancers' outline joints leave 5 ghost trails; their pose at the last kick lingers as a pink/cyan echo outline.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Gentle sway, hands held |
| groove | Normal dance |
| build | Spin-up moves, outlines pre-brighten with anticipation |
| drop | Big synchronized move with a glow flash |
| breakdown | Slow sway, outlines soften |
| outro | Dancers slow down together |
| idle | Dancers still, dimmed |

**6D**: Outline points are phase-lit by joint velocity (hue = direction), additive over the pink/cyan outlines.

### 16. Fiber Vortex (`/overlay/fiber`)

**4D**: Light packets keep 5 ghost positions along their strings (comet tails); bokeh can show a slow spectrogram-coloured drift.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Few slow packets |
| groove | Normal flow |
| build | Packet speed and count rise, strings pre-brighten with anticipation |
| drop | Flood of packets with a full-hourglass flash |
| breakdown | Packets slow, strings breathe |
| outro | Flow thins out |
| idle | No packets, strings dimmed |

**6D**: Packets are phase-lit by speed along the string (hue = up/down direction); kicks send a radial pulse from the hourglass waist.

### 17. Ember Smoke (`/overlay/ember`)

**4D**: Sparks keep 5 ghost positions (glowing trails); the ember ring's brightness at the last kick lingers as an echo ring.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Thin smoke, few sparks |
| groove | Normal smoke and sparks |
| build | Smoke thickens and the ember ring pre-brightens with anticipation |
| drop | Spark eruption and smoke burst |
| breakdown | Smoke curls slowly, sparks stop |
| outro | Smoke thins and cools |
| idle | Ember smoulders still, dimmed |

**6D**: Sparks are phase-lit by velocity (hue = direction, brightness = speed); kicks blow a radial pulse through the sparks.

### 18. Holo Cube (`/overlay/cube`)

**4D**: Cube corners leave 5 ghost positions (a rotation echo of the quarter-turn); the previous bar's face lingers as a faint echo.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Slow quarter turns every 2 bars |
| groove | Quarter turn every bar |
| build | Turn speed and edge glow pre-brighten with anticipation |
| drop | One extra half-turn with a face flash |
| breakdown | Cube turns slowly, edges breathe |
| outro | Cube slows |
| idle | Cube still, dimmed |

**6D**: Edges are phase-lit by angular velocity (hue = turn direction); kicks push a radial pulse into the 3D title letters.

### 19. Pixel Cloud (`/overlay/cloud`)

**4D**: Points keep 5 ghost positions while rippling (a depth smear); the last kick's ripple front lingers as an echo shell.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Small, slow ripples |
| groove | Normal beat ripples |
| build | Ripples grow and points pre-brighten with anticipation |
| drop | Cloud bursts outward then re-forms |
| breakdown | Cloud floats calmly, no ripples |
| outro | Ripples shrink |
| idle | Cloud still, dimmed |

**6D**: Points are phase-lit by displacement velocity (hue = direction), budgeted to the engine cap (e.g. 2,048 of the 12,000 points, rest unlit).

### 20. Hologram Dancer (`/overlay/hologram`)

**4D**: Dancer joints leave 5 ghost samples (hologram afterimages); the pose at the last kick lingers as a flicker echo.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Slow moves, faint projection |
| groove | Normal dance |
| build | Bigger moves, projector pre-brightens with anticipation |
| drop | Full-power move with a projector flare |
| breakdown | Dancer sways, scanlines slow |
| outro | Dancer slows, projection fades |
| idle | Dancer idles, projection dimmed |

**6D**: Joints are phase-lit by limb velocity over the cyan hologram (additive, so the hologram colour survives).

### 21. Shadow Dance (`/overlay/shadow`)

**4D**: Silhouettes leave 5 ghost samples on the neon panel (shadow afterimages); the panel flash at the last kick lingers as an echo.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Slow moves, panel dim |
| groove | Normal dance and flashes |
| build | Panel pre-brightens with anticipation, moves grow |
| drop | Big unison move with a full panel flash |
| breakdown | Dancers sway, panel breathes |
| outro | Dancers slow, panel fades |
| idle | Dancers still, panel dimmed |

**6D**: Panel light behind each silhouette edge is phase-lit by limb velocity; silhouettes stay black.

### 22. Bass City (`/overlay/city`)

**4D**: Buildings keep 5 ghost heights (the waterfall is itself a time echo); the spectrogram history strip drives the scroll-back rows.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Low skyline, slow scroll |
| groove | Normal skyline |
| build | Towers pre-extend and windows pre-brighten with anticipation |
| drop | Skyline surges to full height with a sky flash |
| breakdown | Skyline settles into low, even blocks |
| outro | Scroll slows, lights go out |
| idle | Skyline still, dimmed |

**6D**: Building tops are phase-lit by height velocity (warm rising, cool falling); kicks pulse the skyline from the centre out.

### 23. Planet Orbit (`/overlay/orbit`)

**4D**: Ring particles keep 5 ghost positions (orbital trails); the moon's position at the last kick lingers as an echo.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Slow orbit, thin ring |
| groove | Normal orbit |
| build | Ring widens and pre-brightens with anticipation |
| drop | One fast extra orbit, ring flares |
| breakdown | Ring settles into a calm thin band |
| outro | Orbit slows |
| idle | Orbit still, dimmed |

**6D**: Ring particles are phase-lit by orbital velocity (hue = direction); kicks push a radial pulse out of the planet.

### 24. LED Marquee (`/overlay/led`)

**4D**: LED spectrum columns keep 5 ghost peaks (fading dots); the optional spectrogram history strip can fill the lower LED rows.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Slow scroll, low LED level |
| groove | Normal |
| build | LED level pre-rises and brightens with anticipation |
| drop | Full LED flash and one fast scroll step |
| breakdown | LEDs settle into a gentle low wave |
| outro | Scroll slows, LEDs dim |
| idle | LEDs still, dimmed |

**6D**: LED dots are phase-lit by column velocity (warm rising, cool falling), additive over the dot colour.

### 25. Liquid Metal (`/overlay/metal`)

**4D**: Blob control points keep 5 ghost positions (a molten smear); the blob shape at the last kick lingers as an echo surface.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Blob slowly breathes |
| groove | Normal melt and split |
| build | Blob stretches and the chrome pre-brightens with anticipation |
| drop | Blob splits apart in a burst |
| breakdown | Blob re-forms into a calm sphere |
| outro | Blob slows |
| idle | Blob still, dimmed |

**6D**: Control points are phase-lit by velocity (hue = direction) as an additive rim light over the chrome.

### 26. Aurora Veil (`/overlay/aurora`)

**4D**: Curtain folds keep 5 ghost positions (a soft time-blur of the veil); the spectrogram history strip can tint the curtain bands.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Slow, faint curtains |
| groove | Normal curtains |
| build | Curtains rise and brighten with anticipation |
| drop | Curtains flare and ripple fast |
| breakdown | Curtains drift slowly |
| outro | Curtains fade |
| idle | Curtains still, dimmed |

**6D**: Fold points are phase-lit by sway velocity (hue = direction) on top of the aurora colours.

### 27. Prism Shards (`/overlay/shards`)

**4D**: Shards keep 5 ghost positions while floating (glass afterimages); the arrangement at the last kick lingers as an echo outline.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Shards drift slowly, close together |
| groove | Normal float |
| build | Shards spread and edges pre-brighten with anticipation |
| drop | Shards burst outward then pull back |
| breakdown | Shards drift back toward the cover shape |
| outro | Shards slow and settle |
| idle | Shards still, dimmed |

**6D**: Shard edges are phase-lit by velocity (hue = direction, brightness = speed); kicks send a radial pulse out from the cover centre.

### 28. Cover Flow 3D (`/overlay/flow`)

**4D**: Covers on the shelf keep 5 ghost positions during swings (motion echo); the last kick's shelf pose lingers in the mirror floor.

**5D** behaviour table:

| state | behaviour |
|---|---|
| intro | Shelf drifts slowly |
| groove | Normal shelf sway |
| build | Shelf sways wider, reflections pre-brighten with anticipation |
| drop | Covers jolt once with a reflection flash |
| breakdown | Shelf settles flat |
| outro | Shelf slows |
| idle | Shelf still, dimmed |

**6D**: Cover edges are phase-lit by swing velocity (hue = direction), additive over the reflections.
