# BGS Human Motion Division

## Scope

Flagship development focus: four existing OBS overlays.

- Neon Suit: solo lead performer with optional supporting dancers.
- Electric Duo: two performers with partner choreography and hand-contact IK.
- Hologram Dancer: one performer with volumetric cyan hologram presentation.
- Shadow Dance: three performers rendered as silhouettes with dimensional stage lighting.

Do not rebuild the existing motion-capture engine or disturb the other overlay packs.

## Approved creative direction

### Character appearance

- Primary: photorealistic human performers with holographic enhancements.
- Secondary: a small, curated set of stylized 3D animated humans.
- Keep the existing male-performer direction for this division.
- Appearance must be selectable independently for each overlay.
- Preserve each overlay's recognizable identity: LED-suit performance, paired choreography, volumetric hologram, and shadow silhouettes.

### Dance system

- Use prebuilt recorded dance sequences as the initial animation source.
- Keep the existing CMU motion-capture clips and beat/tempo synchronization.
- Expose sequence selection per overlay, with an automatic/rotation mode and explicit sequence selection.
- Electric Duo must preserve paired clips and its current hand-contact behavior; never assign a solo clip to a paired routine without a safe two-dancer mapping.
- Hologram Dancer and Shadow Dance should reuse the shared clip library and avoid duplicate animation implementations.

### Stage system

Each overlay independently supports:
- Transparent OBS composition (default).
- Full 3D virtual environment.
- Hybrid composition (transparent overlay elements over a rendered 3D stage).

The selected stage mode must not change the overlay's output dimensions or break alpha transparency in OBS mode.

## Existing foundation discovered

- `public/lib/neon-dance.js`: shared rigged-human renderer, CMU motion-capture loader, `Player`, beat synchronization, crossfades, IK and `Stage`.
- `public/mocap/clips.json`: recorded dance sequences.
- `public/overlays/suit.html`: Neon Suit currently rotates through groove, bounce, twist, whirl, patch and lambada, with two backup dancers.
- `public/overlays/duo.html`: Electric Duo currently alternates paired salsa clips with in-unison grooves.
- `public/overlays/hologram.html`: holographic material shader and single motion-captured performer.
- `public/overlays/shadow.html`: three motion-captured performers rendered as silhouettes.

## Implementation milestones

1. **Shared per-overlay settings contract**
   - Validate appearance, dance sequence, and stage mode.
   - Read settings from overlay-specific URL parameters so OBS sources can be configured independently.
   - Keep existing behavior as the default when no parameters are supplied.
2. **Appearance presets**
   - Photorealistic/holographic primary preset.
   - Stylized 3D alternate preset.
   - Preserve overlay-specific materials and shader treatments.
3. **Dance sequence controls**
   - Expose available clips and safe sequence choices.
   - Add deterministic rotation and explicit clip selection.
   - Preserve pair metadata for Electric Duo.
4. **Stage mode controls**
   - Transparent, full 3D, and hybrid.
   - Per-overlay defaults and safe alpha handling.
5. **Control room and tests**
   - Surface selectors in the Hub UI.
   - Add automated tests for invalid values, per-overlay isolation, sequence compatibility, and route delivery.
   - Verify OBS browser-source alpha, frame pacing, and reduced-motion behavior.

## Acceptance criteria

- Each of the four overlays can be configured without changing the other three.
- Existing URLs continue to work unchanged.
- Existing audio source priority and track metadata behavior remain unchanged.
- Existing dance routines remain the default until a user chooses another setting.
- No remote model/script dependency is introduced.
- Transparent OBS output remains available in every appearance preset.
- Automated tests cover defaults, invalid settings, and paired choreography safety.

## Initial per-overlay URL controls

The shared settings helper is loaded only by the four flagship overlays. These query parameters are local to each OBS browser source:

- `appearance=photo-holo` (default) or `appearance=stylized`
- `dance=auto` (default) or a supported recorded clip name
- `stage=transparent` (default), `stage=3d`, or `stage=hybrid`

Examples:
- `/overlay/suit?appearance=stylized&dance=twist`
- `/overlay/duo?dance=salsa2`
- `/overlay/hologram?dance=lambada`
- `/overlay/shadow?dance=groove`

The first implementation slice wires explicit dance selection into all four existing playback paths while retaining their current automatic routines by default. The appearance and stage values are now validated and exposed as document-level settings; their renderer/material and environment behavior remains a subsequent implementation milestone, not yet claimed as complete.
