# BGS Neon Burst Integration

The four flagship human-motion overlays share one visual-effects layer:
- rainbow neon energy rays radiating from the performer group
- floating multicolour particles and beat-reactive pulse rings
- optional reference-video playback mode, isolated per OBS browser source

## Enable the engine recreation
Use each overlay normally, or select a dance clip:
- `/overlay/suit?dance=twist&sequence=engine`
- `/overlay/duo?dance=salsa2&sequence=engine`
- `/overlay/hologram?dance=lambada&sequence=engine`
- `/overlay/shadow?dance=groove&sequence=engine`

## Enable the exact reference-video sequence
Place the supplied source video at:
`public/media/bgs-neon-dance-reference.mp4`

Then open any of the four overlays with `?sequence=reference`. The clip is muted, loops, and is rendered as a selectable visual mode. Return to the independently animated 3D dancers with `?sequence=engine`.

## Source asset status
The video file supplied in the conversation is not yet committed to this repository. The player integration is in place and expects the path above; add the actual MP4 there to activate reference mode. The 3D recreation does not depend on that file.
