# BGS Overlay Hub
**BGS || Aurasonic || Visual Core** · Blu-BGS Studios

Your own "now playing" overlays for OBS, replacing the third-party music.omegadev.xyz one.
39 music visualizers (the original 15, the 13-style **Depth pack** of 3D overlays, the 4-style **Time Echo pack**, the 6-style **Time Echo II** scenes and **Divino Cat**), plus two separate Reptar character overlays, all transparent, all reading the same live song info. The song can come from:

| # | Source | How it works |
|---|--------|--------------|
| 1 | **Aurasonic phone app** (Android) | Phone sends song + artwork + beat over your Wi-Fi |
| 2 | **Last.fm** | You enter your username + API key |
| 3 | **Spotify** | You enter your Client ID once and sign in (PKCE, no secret) |
| 4 | **SoundCloud in your browser** | Chrome / Edge / Firefox report it to the Windows media session |
| 5 | **Windows media session** | AIMP (with its Windows media plugin), Spotify desktop app, VLC, foobar2000, browsers … anything that shows in the Windows volume/media pop-up |

The **spectrum and beat** the overlays dance to come from the Aurasonic phone when it is connected, otherwise from **your PC's own sound output** (new in v1.3.0, see *PC audio* below), otherwise from simulated bars.

If more than one is playing, the one higher in your **Source order** wins (default: phone → Windows media → Spotify → Last.fm). You can change the order or pin one source on the settings page.

---

## 1. Install (2 minutes, Windows 10 / 11)

1. Unzip **BGS-Overlay-Hub.zip** anywhere, for example `C:\BGS-Overlay-Hub`.
2. Double-click **start.bat**.
   - If Node.js is not installed, it downloads a portable copy once (about 30 MB) into the `runtime` folder. Nothing is installed system-wide, no admin needed.
3. A browser tab opens at **http://localhost:7788/** (the settings page). Keep the black window open while you stream.
4. Windows Firewall may ask about "Node.js". Click **Allow on private networks** (needed only so your phone can connect).

Want to see everything moving without playing music? Double-click **start-demo.bat** (cycles SAMPLE songs).

On the settings page press **Send a sample song** to light up every overlay.

## 2. Add an overlay to OBS

1. In OBS: **Sources → + → Browser**.
2. **URL**: copy it from the settings page (Copy button), for example `http://localhost:7788/overlay/card`
3. **Width / Height**: use the size shown under the overlay (card = 640 × 240, ticker = 1920 × 72 …). Any size works because the overlay scales to fit, but keep the same shape.
4. **Frame rate**: 30 (or 60 for the smoothest waveforms).
5. Leave **Custom CSS** empty (the page is already transparent).
6. **Turn OFF "Shutdown source when not visible"** and leave "Refresh browser when scene becomes active" off. This keeps the overlay connected so it does not replay its intro every time you switch scenes.
7. Click OK, then move/resize it in your scene.

### The original 15 overlays

| Style | URL | OBS size |
|---|---|---|
| Neon Card | `/overlay/card` | 640 × 240 |
| Chrome Glass | `/overlay/chrome` | 760 × 220 |
| Vinyl Spin | `/overlay/vinyl` | 820 × 340 |
| Spectrum Bar | `/overlay/spectrum` | 1180 × 200 |
| Cyber Glitch | `/overlay/glitch` | 780 × 240 |
| Minimal Lower-Third | `/overlay/minimal` | 960 × 160 |
| Aurasonic Pulse | `/overlay/pulse` | 620 × 620 |
| Ticker | `/overlay/ticker` | 1920 × 72 |
| Paint Splash | `/overlay/splash` | 960 × 340 |
| Neon Waveform | `/overlay/waveform` | 960 × 340 |
| Liquid Drip | `/overlay/drip` | 900 × 270 |
| Hex Tunnel | `/overlay/hex` | 800 × 300 |
| Warp Burst | `/overlay/warp` | 860 × 300 |
| Neon Suit | `/overlay/suit` | 1020 × 400 |
| Electric Duo | `/overlay/duo` | 1140 × 400 |

(all start with `http://localhost:7788`)

**Neon Suit and Electric Duo are real 3D dancers.** Each one is a rigged 3D human (suit, tie, hat, belt and shoes) rendered as an LED-suit performer: dark body, white-core neon contour tubes with coloured bloom, a glowing tie/hat band/belt and soles, and a glossy floor reflection. They dance with **real motion capture** of real dancers, not keyframed animation:
- **Neon Suit**: the lead (album-art colour) and two orange backup dancers (one mirrored). They rotate through grooves, bounce, the Twist, the Cabbage Patch, a whirl and a lambada.
- **Electric Duo**: two cowboy-hat dancers (album-art colours). They switch between **real salsa partner work** (two dancers captured together; their hands lock together when the capture shows a hold) and in-unison grooves holding hands.
- The dance speed follows the song's tempo and lands on the beat: the phone's real beat, or the simulated tempo otherwise. Every new song gets its own routine order and an LED power-on sweep.
- They need OBS's **Enable Browser Source Hardware Acceleration** (OBS → Settings → Advanced → Sources; it is on by default). Extra options for these two: `dpr=1` (lighter on the GPU; the default caps at 1.5), `bloom=0.5` (less glow), and `lasers=0` (Duo only: no laser beams).
- Preview videos: `screenshots/dance-suit.mp4` and `screenshots/dance-duo.mp4`.

### Depth pack: 13 new 3D overlays

Real depth, perspective and parallax (three.js WebGL shaders, CSS 3D and canvas particles). Every one is transparent, follows the album-art colours, moves with the beat (the phone's real beat, or a simulated tempo), and stays sharp at 1080p and 4K. All URLs start with `http://localhost:7788`.

| Style | What it looks like | OBS URL | OBS size |
|---|---|---|---|
| Fiber Vortex | 3D hourglass of beaded light strings; light packets pour down it while bokeh drifts past | `/overlay/fiber` | 560 × 640 |
| Ember Smoke | Rainbow volumetric smoke curls off a smouldering ember ring around the cover, with 3D sparks | `/overlay/ember` | 1100 × 320 |
| Holo Cube | CSS-3D cube wrapped in the cover turns a quarter every bar, next to an extruded 3D title | `/overlay/cube` | 780 × 300 |
| Pixel Cloud | The cover rebuilt as a 12,000-point 3D cloud; ripples on the beat, flies apart on a new song | `/overlay/cloud` | 960 × 420 |
| Hologram Dancer | A real motion-captured dancer as a flickering cyan hologram over a light-cone projector | `/overlay/hologram` | 620 × 560 |
| Shadow Dance | Three real motion-captured dancers as black silhouettes on a beat-flashing neon panel | `/overlay/shadow` | 1280 × 340 |
| Bass City | 3D neon city whose buildings are the spectrum, scrolling back like a waterfall | `/overlay/city` | 1100 × 420 |
| Planet Orbit | The cover wrapped on a lit 3D planet with a spectrum-reactive particle ring and a moon | `/overlay/orbit` | 640 × 640 |
| LED Marquee | Tilted 3D dot-matrix LED sign in a chrome bezel; the title scrolls over an LED spectrum | `/overlay/led` | 1280 × 250 |
| Liquid Metal | Raymarched chrome blob that melts and splits with the bass, next to chrome lettering | `/overlay/metal` | 880 × 340 |
| Aurora Veil | Layered northern-light curtains with parallax depth over a wide, calm title banner | `/overlay/aurora` | 1600 × 260 |
| Prism Shards | The cover shattered into floating glass shards with iridescent edges; re-forms on new songs | `/overlay/shards` | 900 × 420 |
| Cover Flow 3D | 3D shelf of your last songs with mirror reflections; the new cover swings in from the right | `/overlay/flow` | 1100 × 380 |

Previews: `previews/new-styles-contact-sheet.png` (all 13 on one sheet) and `previews/1080p/<style>.png` (each one rendered at 1920 × 1080 with a transparent background).

Tips for the Depth pack:
- **4K:** set the OBS browser source to the size above times 2 (or any size with the same shape). The canvases follow the source size and your display scaling automatically. If the source is small but you scale it up in the scene, add `res=4k` (or `res=1440`) so it is drawn at that resolution.
- **Lighter on the GPU:** add `q=0.75` (or `q=0.5`) to draw at a lower internal resolution, or `maxdpr=2` to cap it. Ember Smoke, Liquid Metal and Aurora Veil already draw their soft shaders below full resolution.
- **Calmer motion:** `motion=reduced` slows camera moves, turns off flicker, glitches and flashes, and damps the beat effects. With no setting it follows Windows' "Show animations" / reduce-motion setting; `motion=full` forces full motion.
- Hologram Dancer and Shadow Dance use the same CC0 3D model and CMU motion capture as Neon Suit (credits below), so they need OBS's browser-source hardware acceleration (on by default).
- Cover Flow 3D builds its shelf from the songs played while the overlay is open. Until then the empty slots show the branded BGS placeholder.

### Time Echo pack: 4 audio-reactive overlays (new in v1.4.0)

Based on the "Time Echo" concept art and built on the dimension engine: every one leaves **4D ghost trails** (the echo), knows the song state (**5D**) and glows by motion (**6D**). Brand colours only (#101923, #087FCB, #35C8FF, #7846D8, #B43EAD), fonts Bebas Neue, Rajdhani, Orbitron and Inter, transparent background, the live cover with the same 0.8 s crossfade and branded placeholder as the other styles. They react to the real spectrum (Aurasonic phone or PC audio) and go near-still when paused. Numbers continue the gallery (`screenshots/gallery.png`).

| # | Style | What it looks like | OBS URL | OBS size (16:9) | 9:16 size |
|---|---|---|---|---|---|
| 29 | Time Echo Card | Dark glass card with a cyan-to-violet neon edge and corner spark bursts; the cover tile leaves stacked echo frames, two-tone title, pill progress bar with a sparking white playhead, waveform ticks around the edge, bokeh behind | `/overlay/echocard` | 960 × 340 | 600 × 880 |
| 30 | Echo Waveform Ticker | Spiky cyan spectrum over a blue-violet mirrored reflection with trailing echo outlines; `ARTIST — TITLE` scrolls through a thin bar with the cover icon, particles rise from the peaks | `/overlay/echowave` | 1280 × 420 | 720 × 960 |
| 31 | Echo Radial Burst | Starfield lens: the cover in a dark eye with cyan rings, a dense ring of white / pink / violet / cyan FFT spikes, echo rings, a blue light streak; spaced title below | `/overlay/echoburst` | 1000 × 720 | 720 × 1000 |
| 32 | Echo Vinyl | The sleeve slides out to the left (live cover, dark inner sleeve), the record spins at 33⅓ while playing and stops on pause, rim arcs leave echo trails, grooves ripple with the bass, chrome tonearm with a wisp of smoke | `/overlay/echovinyl` | 1560 × 560 | 720 × 1100 |

Options for these four:
- `layout=portrait` (9:16) or `layout=landscape` (16:9). Default `auto` picks portrait when the browser source is taller than wide, so a 1080 × 1920 source just works.
- `d4=0`, `d5=0`, `d6=0` turn a dimension tier off, `debug` shows the live song state, `quality=full` pins full quality.
- `panel=0` (Waveform Ticker and Radial Burst) removes the dark backdrop behind the spectrum / starfield.
- `rpm=45` (Vinyl) spins faster, `warm=1` (Vinyl) brings back a subtle orange rim arc (by default it is #B43EAD to keep the brand colours).
- `dpr=1` draws lighter on the GPU (default follows the source size, capped at 2), plus the usual `scale`, `pos`, `speed`, `pause`, `badge` and `motion=reduced`.

**Titles (v1.4.1):** the card, burst and vinyl fit the title instead of scrolling it: one line at the design size, else a smaller size (down to a readable minimum), else two balanced lines (shrunk if needed). Only a genuinely long title uses a marquee, and that marquee starts at the beginning of the title, holds there for 3.5 s, glides to the end, holds 2 s and fades back to the start (it never scrolls backwards). The vinyl's landscape text column is wider now (the stage is 1560 × 560), so normal titles fit on one line. The waveform ticker is still a deliberate looping marquee: after every new song it starts with the artist at the left edge and holds for 4 s before it glides off.

Previews: `previews/time-echo/contact-sheet.png` and `previews/time-echo/<style>-<groove|drop|paused|portrait>.png`, frame times in `previews/time-echo/frame-times.json` (`python3 tools/shoot_time_echo.py` rebuilds them).

### Time Echo II: 6 scenes with dancers that dance to the music (new in v1.5.0)

Built from Tevin's third batch of "Time Echo" concept images, on the same dimension engine. Every one shows the live cover, title, artist and progress (titles shrink, wrap or scroll from the start instead of being cut off) and goes near-still with **NO MUSIC PLAYING** when nothing plays.

| # | Style | What it looks like | OBS URL | OBS size (16:9) | 9:16 size |
|---|---|---|---|---|---|
| 33 | Echo Stage | The cover in the centre with nested cyan-to-violet frames behind it, light trails carrying blurred, stretched copies of the cover off both sides, a dotted waveform skyline, the title below and ripple rings on a reflective floor | `/overlay/echostage` | 1280 × 720 | 720 × 1280 |
| 34 | Echo City | Isometric night city with glowing roads; the central towers are a 3D equalizer of stacked segments (warm tops, magenta bases) with hollow glass tops at their recent peaks, searchlights, a HUD column (waveform, bars, two gauges, level charts) and a glass song card | `/overlay/echocity` | 1600 × 900 | 900 × 1600 |
| 35 | Echo Sunset | An open-air stage at dusk (orange left, magenta right): five silhouettes dance to the music, the left pair in sync with dark motion-smear echoes, salsa partners on the right, spotlight, smoke and the crowd bobbing to the bass; title in the corner | `/overlay/echosunset` | 1600 × 900 | 900 × 1600 |
| 36 | Echo Hologram | A cyan hologram dancer on a big ring platform, dancing to the music as a translucent, lit, scan-striped hologram woman (face, ponytail, real body shape, hands and feet) with three spaced, faded afterimages stepped back behind it, light beams, orbit rings and a floating panel with the live cover and glowing spheres (a new style; 20 Hologram Dancer is unchanged) | `/overlay/echoholo` | 1200 × 760 | 760 × 1240 |
| 37 | Echo Line Dancer | A solid, lit clothed man (shaded orange jacket with lapels and zip, dark pants, white sneakers, hair, face, hands with fingers) with glowing orange line-art edges and see-through ghost copies behind him, sparks bursting at the feet on kicks and a floor reflection; cyan AUDIO VISUALIZER panel with waveform, bars, cover, title, tempo and progress | `/overlay/echoline` | 1280 × 760 | 760 × 1280 |
| 38 | Echo Lightning | Two human bodies made of gold light with real volume (a man, and a woman with long hair), lightning strands running through them and crackling along and off the body, one leaping and one dancing, with branches crackling off the limbs on the treble and lingering "time lapse" echoes; small TRACK // TIME ECHO panel | `/overlay/echolight` | 1400 × 760 | 760 × 1280 |

**How the dancers move (35-38):** they play the same recorded motion capture as Neon Suit and Electric Duo (`public/mocap/clips.json`), but the live FFT drives it (`public/lib/echo-dance.js`): loudness decides how much they dance (silence = they ease into a standing pose and stop), the tempo sets how fast the moves play, bass gives a knee bounce on every beat plus hops and turns on kicks, mids swing the arms, and treble flicks the wrists and head (plus sparks, glints or lightning branches). They change dance every 16 beats and on every new song. The echo trails redraw the dancers' real poses from a moment ago. Since v1.5.3, 36-38 draw lit, volumetric human bodies on the moving skeleton (`public/lib/echo-body.js`): a seamless body (shoulders, chest or bust, waist, hips, glutes, muscle-shaped arms and legs), a head with skull, jaw and face, hair that swings behind the motion, hands with fingers and a thumb, bare feet or sneakers, lit from inside with rim light and a soft glow, plus face, anatomy or clothing lines. The current dancer hides the ghosts behind it so the pose stays clean. Since v1.5.4, 37 and 38 paint a solid, shaded body: every part has a material (jacket, pants, sneakers, skin, hair, or light) and is shaded like a cylinder or sphere toward a key light, back to front, so arms and legs in front read in 3D. On a slow PC the engine's automatic quality step-down drops the outer glow and the wide soft rim.

## Reptar Character Studio (v1.6.3)

The Reptar characters are an additional character collection and do not change the original 39 music visualizers or replace Divino Cat.

| Character | Identity | Overlay URL |
|---|---|---|
| DJ Reptar | Original BGS dinosaur DJ with streetwear, headphones, shades, chain details, animated dance gestures and audio-reactive stage lighting | `/overlay/djreptar` |
| Rugrats Reptar | Separate classic green cartoon dinosaur interpretation with playful stomps, arm waves and expressive roaring poses | `/overlay/rugratsreptar` |

Open `/mascots` for the Reptar Character Studio. Each character has independent controls for movement intensity, dance speed, glow strength, gradient palette, visibility, name label and stage lighting. Settings are stored in `data/reptar-mascots.json` through the loopback-only `POST /api/mascots` endpoint. `GET /api/mascots` exposes the current display settings to the overlays. The two overlays listen to the Hub's audio WebSocket and react to incoming audio frames. They are additional routes, not entries in the original 39-item visualizer gallery.

OBS URLs:
- `http://localhost:7788/overlay/djreptar`
- `http://localhost:7788/overlay/rugratsreptar`
- Control room: `http://localhost:7788/mascots`

## Divino Cat (39), new in v1.6.0, plush 3D since v1.6.1, motion and spectrum polish in v1.6.2

Made from Tevin's "Divino!!" clip: the fluffy white cartoon cat dances alone on a glossy black floor that mirrors it.

| # | Style | What it looks like | OBS URL | OBS size (16:9) | 9:16 size |
|---|---|---|---|---|---|
| 39 | Divino Cat | A chubby, plush 3D white cat (rendered live with three.js, soft shell-texture fur so the outline is a rounded fuzz) with rounded ears with pink insides, glossy black sunglasses, a round black nose, soft cheeks, a silver link chain, a white sweatshirt and sweatpants with cuffs at the wrists and ankles and chunky white sneakers, lit softly from the left with a cool rim light from behind. It dances the clip's routine to the music on a small glossy floor patch with a faint blue-white horizon line and its mirror reflection; everything around it is transparent. Small NOW PLAYING panel (cover, title, artist, progress) beside it (16:9) or below it (9:16) | `/overlay/divinocat` | 1400 × 760 | 760 × 1280 |

**How the cat dances:** `public/lib/divino-cat.js` holds the clip's routine as 17 key poses in order (relaxed stand, wide crouch with the arms swinging out, shoulder roll, arm wave, knee lift with a paw over the eyes, arm throw, arm up with a chest pop, arms in, body wave, pointing at the camera twice, arm sweep, step forward, wide-stance point, blown kiss, relaxed steps). The live FFT drives it like 35-38: loudness decides how much it dances (silence, pause or no music = it eases back into the standing pose and stops), the tempo sets how fast it hits the poses (one pose every 2 beats), bass gives a squat bounce on every beat, kicks give a little hop with squash and stretch, mids sway the hips and torso, and treble bobs the head and flicks the paws. Every value runs through a soft spring so the plush body overshoots and settles. `?floor=0` hides the floor patch and the reflection. Since v1.6.1 the cat is a real 3D model built from smooth rounded volumes (`public/lib/divino-cat3d.js`, three.js from `/vendor/three`), posed from the same rig every frame; if WebGL is not available the overlay falls back to the flat v1.6.0 drawing. There is no glow copy around the cat, so the edge stays clean on transparency in OBS.

Options: the same as the Time Echo pack (`layout`, `d4/d5/d6`, `debug`, `quality`, `dpr`, `scale`, `pos`, `speed`, `pause`, `badge`, `motion=reduced`). `panel=0` makes Echo City and Echo Sunset transparent (no sky / ground). Echo City, Echo Sunset, Echo Line Dancer and Echo Lightning keep the warm orange / gold glow of the concept art on purpose; their panels and text use the brand colours.

Previews: `previews/time-echo-2/contact-sheet.png`, the frames on black in `previews/time-echo-2/black/` (including `<style>-poses.png` strips showing the dancers mid-dance), frame times in `previews/time-echo-2/frame-times.json` (`python3 tools/shoot_time_echo2.py` rebuilds them).

### Options you can add to any overlay URL
Add `?` for the first option and `&` between more:

- `theme=bgs` (Savage Red / Electric Blue / Psychedelic Purple / Platinum) or `theme=aurasonic` (cyan / violet / magenta)
- `colors=art` (colours pulled from the album art, default) or `colors=theme` (always the theme colours)
- `scale=1.25` make it bigger or smaller, `pos=bl` anchor in the source (`tl tr bl br top bottom left right center`)
- `beat=off` turn off the beat pulse, `speed=0.7` slower animation
- `pause=0` never hide when paused (default hides 8 seconds after you pause), `badge=0` hide the "via AIMP" label
- `bg=checker` / `bg=dark` shows a backdrop for previewing in a normal browser (never use in OBS)
- Depth pack only: `res=1080|1440|4k`, `q=0.5..1`, `maxdpr=4`, `motion=reduced|full` (see above)

Example: `http://localhost:7788/overlay/spectrum?theme=aurasonic&colors=theme&scale=0.8`


## Dimension engine (4D / 5D / 6D), new in v1.2.0

`public/lib/bgs-dimension-engine.js` is one shared engine that any style can use:

- **4D TIME ECHO**: ghost trails and the previous beat's echo, plus anticipation before drops.
- **5D AWARENESS**: knows whether the song is in an intro, groove, build, drop, breakdown, outro or idle, from the real FFT the Aurasonic phone app sends. It also picks up an accent tint (at most 20 %) from the album art.
- **6D PHASE LIGHT**: elements glow by how fast they move, drawn additively.

The engine draws nothing itself. **Aurasonic Pulse** (`/overlay/pulse`) is the first style to use it:
- Add `?debug` to the OBS URL to see the live song state.
- Use `?d4=0`, `?d5=0` or `?d6=0` to turn a tier off.

The other 27 styles are planned in `docs/DIMENSION-TIERS.md` (for review). Details and tuning are in `docs/DIMENSION-ENGINE.md`. The test-only demo is at `http://localhost:7788/test/dimension-demo.html`.

## 3. AIMP (and other desktop players)

AIMP needs to talk to the Windows media controls:

1. Install AIMP's **"Windows 10 Media Control"** plugin (v2.0.4 or newer, from the AIMP add-ons page at aimp.ru): AIMP → **Settings → Plugins → install**, pick the downloaded plugin file, restart AIMP.
2. In AIMP open **Settings → Player → Hotkeys** and tick **"Suspend global hotkeys"** (AIMP otherwise grabs the media keys before Windows sees them, and the plugin goes quiet).
3. Play a song. When you press a media key or open the Windows volume pop-up, AIMP should appear there. If it does, the hub sees it too.
4. Newer AIMP versions may already have Windows media integration built in. If AIMP already shows in the Windows media pop-up without the plugin, skip step 1.

The settings page shows **Windows media: Running · AIMP (Playing)** when it works.

**SoundCloud in the browser, Spotify app, VLC, foobar2000, etc.** need no setup. Chrome, Edge and Firefox report the playing tab to Windows automatically. If a background tab or Discord confuses it, put its app name in **Hide these Windows apps** (for example `discord`).

## 4. Phone (Aurasonic, Android)

1. Phone and PC on the same Wi-Fi.
2. On the settings page, scroll to **Aurasonic phone** and copy the address, like `192.168.1.23:7788`.
3. Open **Aurasonic Link** on the phone, type that address, tap connect. (This hub speaks the same protocol as the old visualizer on port 7777, so the app needs no changes. Just use port **7788**.)
4. Play SoundCloud (or anything) on the phone. The settings page shows **Aurasonic phone: Phone connected** and the song appears. The phone also sends the real beat, so beat pulses and spectrum bars follow the music on your phone.

If it will not connect, check the Windows Firewall prompt (allow Node.js on private networks) and that you typed the address of the Wi-Fi adapter, not a virtual one.

## PC audio: real spectrum from your PC, new in v1.3.0

The hub now listens to whatever your PC is playing (Spotify, AIMP, a browser, games) and feeds the overlays and the dimension engine a real 128-band spectrum, level, bass / mid / treble and beat. **No phone needed, nothing to install.**

- It starts by itself with `start.bat`, right next to the Windows media reader. The first start takes a couple of seconds longer while Windows compiles the small helper.
- It follows your **default output device** (speakers, headphones, HDMI, Bluetooth). If you plug in headphones or switch the default device, it reconnects within about a second. If the hub restarts, the helper restarts with it.
- **Which feed wins:** the Aurasonic phone while it is sending (last frame under 1 second old), otherwise PC audio, otherwise the simulated bars. The PC feed only counts while it actually hears sound (within the last 3 seconds), so a silent or blocked device never freezes the overlays at zero while a song plays.
- Check it on the settings page: **PC audio** shows the device it is listening to and which feed the overlays use. With `?debug` on the Pulse overlay, the source shows as `pc-fft`, `phone-fft` or `simulated`.
- Nothing is recorded or saved. The audio is analysed in memory and only the 128 numbers per frame go to the hub on your own PC.
- **Turn it off:** `start.bat --no-pc-audio`, or set `"sources": { "pcaudio": { "enabled": false } }` in `data/config.json`.
- **Prefer PC audio over the phone:** add `"audioPriority": ["pc", "phone"]` to `data/config.json` (default is `["phone", "pc"]`).
- Try it by hand, to see messages: `powershell -NoProfile -ExecutionPolicy Bypass -File windows\pc-audio.ps1` prints status lines and audio frames. Close it with Ctrl+C.

If the overlays still look like simulated bars while music plays, see the PC audio rows in *Troubleshooting*.

## 5. Last.fm

1. Make a free API key at https://www.last.fm/api/account/create (any name; callback URL can be blank).
2. Settings page → **Last.fm**: enter your username and the API key → **Save & turn on**.
3. Make sure your player scrobbles to Last.fm (AIMP, Spotify, foobar2000 and most phone apps can).

Last.fm reports "now playing" with a delay of a few seconds and has no exact position, so the progress bar is estimated.

## 6. Spotify

1. Go to https://developer.spotify.com/dashboard → **Create app**.
2. Add this exact **Redirect URI**: `http://127.0.0.1:7788/spotify/callback` (it must be 127.0.0.1, not localhost). Tick **Web API**.
3. Copy the app's **Client ID**, paste it on the settings page under **Spotify**, click **Connect Spotify**, and approve.
4. Open the settings page as `http://localhost:7788` on the PC itself (the sign-in only works from the PC running the hub).

Spotify's own rules: the app owner may need Premium, and you must add your account under **User Management** in the Spotify dashboard while the app is in development mode.

## Album artwork (v1.1.0)

The hub keeps one copy of the **current track's cover** and serves it to every overlay from your own PC, so the overlays never load art from the internet and canvases / three.js textures are not blocked by CORS.

- **Where the art comes from**
  - **Aurasonic phone app:** artwork in the `nowPlaying` message (accepted as `artwork`, `art`, `albumArt`, `artworkUrl`, `cover` or `image`; data URL, web URL or plain base64).
  - **Last.fm:** the image in your recent tracks. If that is Last.fm's blank "no image" star, the hub uses the album image from `track.getInfo` (already requested for the song length).
  - **Spotify:** the largest album image (or the episode image for podcasts).
  - **Windows media session** (AIMP, VLC, foobar2000, Spotify desktop, SoundCloud in the browser): the session thumbnail. Players often publish it a moment after the title, so the Windows helper keeps retrying every second for 15 s, then every 10 s. The image type (JPEG, PNG, BMP, WebP) is detected from the file itself.
- **Spotify artwork fix (v1.1.1):** if the source that wins has no cover for the current song, the hub looks for the cover elsewhere, in this order:
  1. **Another connected source showing the same song** (same title and artist, ignoring "(Remastered)" / "(feat. …)" extras). Typical case: the **Spotify desktop app** is read through the **Windows media session**, which often has no thumbnail, while the **Spotify Web API** source (if connected) has the cover. The Windows media session still supplies the title/artist; only the cover is borrowed.
  2. **Public lookup, no login needed:** Spotify **oEmbed** (`open.spotify.com/oembed`) when the Spotify track link is known, otherwise **iTunes Search** by artist + title (only used when a result's title and artist match).
  Spotify covers are downloaded by the hub and re-served locally (`/art/<id>`). If `i.scdn.co` fails, the same image is tried on Spotify's other CDN hosts (`image-cdn-ak.spotifycdn.com`, `image-cdn-fa.spotifycdn.com`). The state includes `artFrom` when the cover was borrowed or looked up.
- **Endpoints:** `track.art` in the live state is `/art/<id>`, where `<id>` is a hash of the image, so a new cover always has a new URL (cache-busting). `GET /art/current` always returns the cover of the current track (`Cache-Control: no-cache`, ETag = `<id>`, 404 when the track has no art). Both send `Access-Control-Allow-Origin: *`.
- **17 styles show the cover as a clear element:** 1 Neon Card, 2 Chrome Glass, 3 Vinyl Spin (sleeve + record label), 4 Spectrum Bar, 5 Cyber Glitch, 6 Minimal Lower Third, 7 Aurasonic Pulse (round cover), 9 Paint Splash, 10 Neon Waveform, 11 Liquid Drip, 12 Hex Tunnel, 13 Warp Burst, 17 Ember Smoke, 18 Holo Cube (all five visible faces), 20 Hologram Dancer (holographic panel beside the dancer), 21 Shadow Dance (tilted framed cover between the dancers and the title), 28 Cover Flow 3D (front cover + earlier songs). Numbering is from `screenshots/gallery.png`.
- The cover **crossfades** (0.8 s) when the song changes and when the art arrives late. If a track has no art, the branded **BGS / Aurasonic placeholder** (`public/samples/bgs-placeholder.png`) is shown instead.
- The SAMPLE songs use four locally generated covers (`public/samples/cover-0..3.png`: Neon Skyline, Crimson Static, Violet Hours, Aurora Drive). No copyrighted art.

---

## Privacy & safety

- Everything runs on your PC. Nothing is uploaded anywhere. The hub only calls Last.fm / Spotify when you turn them on. When the current song has no cover from any source, the hub asks Spotify oEmbed / iTunes Search for one (only the song title, artist and Spotify link are sent; start with `--no-art-lookup` to turn this off).
- Settings can only be changed from the PC running the hub (not from your phone or another device). Overlays and your phone can connect over the LAN.
- Your Last.fm key and Spotify sign-in are stored in the `data` folder next to the app. Don't share that folder. To stay off the Wi-Fi entirely, start with `start.bat --local-only` (phone then can't connect).

## Troubleshooting

| Symptom | Fix |
|---|---|
| OBS source stays blank | Open the same URL in a normal browser with `?bg=checker`. If it works there, set the OBS source size to the table above and make sure the hub window is open. |
| Overlay replays intro on every scene switch | Turn OFF "Shutdown source when not visible". |
| Nothing shows while music plays | Settings page → "Now playing" box. Check each source's status dot; the Windows media dot should say Running. For AIMP see section 3. |
| Wrong source wins | Reorder **Source order** or pin one source. |
| PC audio says "Starting PC audio helper" forever, or "failed" | Windows PowerShell must be allowed to run and compile a helper: check that `powershell.exe` starts, that antivirus is not blocking `windows\pc-audio.ps1` (allow the hub folder), and that `%TEMP%` is writable. Run the helper by hand (see PC audio) to read the exact error. |
| PC audio is connected but the overlays still show simulated bars | The output device is probably in **exclusive mode**, so Windows gives loopback nothing: open Sound settings → your device → Properties → Advanced and untick **Allow applications to take exclusive control of this device** (also close ASIO / WASAPI-exclusive output in AIMP, foobar2000 and DAWs, and use the WASAPI shared / DirectSound output instead). Also check that the music really plays on the *default* device, and that the volume is not 0 in the Windows mixer (some drivers capture after the volume control). |
| Bars are very small, very large, or stuck | The helper auto-adjusts its gain over a few seconds (faster after a big volume change). Wait about 3 seconds after changing tracks or output volume. |
| Spectrum and beat come from the phone when you want the PC | The phone wins while connected. Disconnect it, or set `"audioPriority": ["pc", "phone"]` in `data/config.json`. |
| Port 7788 in use | `start.bat --port 7790` (then use 7790 in URLs and the phone). |
| Text too long | Long titles scroll automatically. |

## For developers

```
npm install        # only needed if you re-download the source (ws is bundled in the zip)
npm test           # 108 tests (incl. the PC audio DSP, source arbitration, helper protocol and the Time Echo pack): selection, normalization, WebSocket broadcast, Last.fm/Spotify parsing (mocked HTTP), Windows media parsing, mocap/model/three.js bundle, Depth-pack pages (registered, local-only assets)
npm run demo       # sample songs, no Windows needed
tools/verify-csharp-dsp.sh                          # needs Mono (mcs): compiles windows/pc-audio.cs as C# 5 and checks its FFT/bins/AGC/beat output against src/audio/pcdsp.js
node tools/feed-audio.js 7788 groove:30 [pc-audio]    # synthetic feeder: pretends to be the phone, or the PC audio source with the 3rd argument
python3 tools/shoot.py && python3 tools/post_shots.py   # regenerate screenshots (needs Playwright + Chrome)
python3 tools/shoot_time_echo2.py                     # Time Echo II previews (33-38) + 39 Divino Cat, black composites, pose strips, contact sheet
python3 tools/shoot_time_echo.py                      # Time Echo pack previews + frame times + contact sheet in previews/time-echo/
python3 tools/shoot_1080p.py                          # regenerate previews/1080p/*.png (1920x1080, transparent) + previews/new-styles-contact-sheet.png
python3 tools/make_sample_covers.py                   # re-draw the SAMPLE covers + BGS placeholder in public/samples/
python3 tools/record_dance.py suit duo --secs 9          # render screenshots/dance-*.mp4 (virtual clock, 30 fps)
python3 tools/mocap/bake.py /path/to/cmu-bvh             # re-bake public/mocap/clips.json from CMU BVH files
```
Layout: `src/` hub (Node, only dependency `ws`), `windows/smtc.ps1` Windows media reader (Windows PowerShell 5.1), `windows/pc-audio.ps1` + `windows/pc-audio.cs` PC audio spectrum (WASAPI loopback, compiled by Windows itself, no binaries), `src/audio/` (`pcdsp.js` reference DSP, `arbiter.js` feed selection), `public/overlays/*.html` the 32 overlays, `public/lib/hub.js` shared runtime (WebSocket, colour extraction, simulated/real audio, marquee, transitions). The Depth pack adds `public/lib/fx.js` (resolution / devicePixelRatio scaling, reduced motion, song history), `public/lib/depth3d.js` (three.js helpers: transparent renderer, additive blending that keeps OBS alpha, album-art textures, noise) and `public/lib/depth.css`. The Time Echo pack adds `public/lib/time-echo.js` / `time-echo.css` (16:9 / 9:16 layouts, engine setup, glow sprites, sparks). `public/lib/neon-dance.js` is the 3D dance engine: it retargets the mocap onto the rig (bone-direction retargeting, pelvis and chest frames, two-bone IK for joined hands), plays the dance with beat time-warp and crossfades, and renders the neon look (inverted-hull contour, fresnel rim, UnrealBloom, mirrored floor reflection). three.js r170 is bundled in `public/vendor/three` (MIT), so nothing loads from the internet.

**Honesty note:** the 3D dancers and the 13 Depth-pack styles were rendered and checked here with a software GPU (SwiftShader) in headless Chrome, not on a real graphics card or inside OBS. They are built for 60 fps on a mid-range PC (3 dancers, a few hundred draw calls, bloom at ≤1.5× pixel ratio). If OBS stutters, add `dpr=1&bloom=0.5`. The Windows-media reader (`windows/smtc.ps1`), the PC audio helper (`windows/pc-audio.ps1` / `.cs`) and the Windows batch scripts could only be tested here without a real Windows PC. For PC audio the DSP is verified (C# compiled and run under Mono against the JS reference) and the hub side is tested with a simulated helper, but the real WASAPI loopback capture needs a first run on your PC. The "Spotify" and "Last.fm" steps were tested against mocked servers only. Use the **Send a sample song** button first to confirm OBS is wired, then check each source's status dot on the settings page.

Style credits: Paint Splash, Neon Waveform, Liquid Drip, Hex Tunnel, Warp Burst, Neon Suit and Electric Duo are inspired by the reference images Tee supplied (see `refs/`). Neon Suit is from pin.it/6VRgFpmWa (a video, saved as `refs/pin-6.mp4`: LED fedora / suit performer with orange backup dancers). Electric Duo is from pin.it/3wHv3CtnK (a video, saved as `refs/pin-7.mp4`: two neon cowboy-hat dancers holding hands). Depth pack: Fiber Vortex is inspired by pin.it/2b4tvfDaX (`refs/pin-4.jpg`, the light-string funnel) and Ember Smoke by pin.it/6mYZR87bO (`refs/pin-2.jpg`, the rainbow smoke off a match); Hologram Dancer and Shadow Dance take the real-dancer idea from the two dancer videos. The other ten are new designs in the same neon, video-like spirit. Time Echo pack: Time Echo Card, Echo Waveform Ticker, Echo Radial Burst and Echo Vinyl are based on Tee's "Time Echo" concept art, and Time Echo II (33-38) on his third batch of Time Echo concept images; its dancers reuse the CMU motion capture. Fonts: Inter, Michroma, JetBrains Mono, Orbitron, Rajdhani, Bebas Neue (open fonts under the SIL Open Font License, bundled).

### 3D model and motion-capture credits
- **Dancer model:** "Business Man" by **Quaternius**, public domain **CC0 1.0** (https://poly.pizza/m/JFrLIKqvCH, file `public/models/business-man.glb`, unmodified). The hats, belt, buckle, soles, cuffs and lapel strips are generated in code.
- **Motion capture:** **CMU Graphics Lab Motion Capture Database**, http://mocap.cs.cmu.edu, using the BVH conversion by B. Hahne (cgspeed) as mirrored at github.com/una-dinosauria/cmu-mocap. CMU places no restrictions on use: the data is free for research and commercial use. As CMU requests: *"The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217."* Clips used (baked to `public/mocap/clips.json` by `tools/mocap/bake.py`):
  - 15_04, dance section (groove) and "the Twist" and "the Cabbage Patch"
  - 15_05, dance section (bounce)
  - 55_01, dance with a whirl
  - 55_02, lambada
  - 60_01–03 + 61_01–03, salsa: two partners captured together
- **three.js** r170 (MIT), bundled in `public/vendor/three`.

### License
All rights reserved, Blu-BGS Studios. The third-party model, motion-capture data, three.js and fonts keep the licenses listed in the credits above.
