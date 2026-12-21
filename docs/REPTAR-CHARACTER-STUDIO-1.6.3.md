# BGS Reptar Character Studio — v1.6.3

## Scope

Adds two standalone character overlays to BGS Overlay Hub without changing the original 39 music visualizers or Divino Cat.

- `djreptar`: original BGS DJ dinosaur mascot, with streetwear, sunglasses, headphones/chain styling, independent body/head/arm/tail movement, animated equalizer and gradient stage lighting.
- `rugratsreptar`: separate classic cartoon dinosaur interpretation, with green skin, blue dorsal spikes, orange belly, expressive eyes, stomps, arm waves and tail motion.

## Frontend

- `public/mascots/index.html`: character control room.
- `public/mascots/mascots.css`: responsive dark BGS control-room styling.
- `public/overlays/djreptar.html`: transparent DJ Reptar browser-source overlay.
- `public/overlays/rugratsreptar.html`: transparent Rugrats Reptar browser-source overlay.
- Existing settings page includes a Character Studio entry point.

## Backend

- `GET /api/mascots`: returns the two character configurations.
- `POST /api/mascots`: loopback-only configuration update. Numeric settings are clamped to safe ranges and palette values are allow-listed.
- `GET /mascots`: serves the control room.
- `GET /overlay/djreptar` and `/overlay/rugratsreptar`: serve independent character overlays.
- Configuration is persisted in `data/reptar-mascots.json` using a temporary file and atomic rename.
- Both overlays consume the existing `/ws` audio stream. The original source selection, music state and all 39 existing overlay routes remain unchanged.

## Controls

Each character has independent enabled state, movement intensity (0–100), dance speed (0.4–1.8), glow strength (0–100), gradient palette (`turquoise`, `prism`, `purple`, `classic`, `gold`), name visibility and stage-light visibility.

## Local run

```bash
npm start
```

Then open `http://localhost:7788/mascots`.

## Validation

`test/reptar-mascots.test.js` checks the original gallery count, overlay route availability, control-room route, API persistence behavior and input clamping.
