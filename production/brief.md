# Production Brief — The Bank Vault Oxygen Trap

- **Title**: The Bank Vault Oxygen Trap
- **Format**: 1080 × 1920 vertical (9:16), 30 fps, 1281 frames (42.7 s)
- **Pipeline**: `zack-inspired-3d-film-pipeline` v1.0 (`Three.js` + `Remotion`)
- **Offline / Local Stack**: 100% local Three.js + Remotion + local Kokoro ONNX voiceover (`am_michael`, `-14 LUFS`); zero cloud APIs, zero Blender at runtime.
- **Visual Grammar**: Reference-led cut-based 3D storytelling — independent editorial shots (18 shots across 8 beats), motivated locked cameras + restrained push-ins/arcs/pull-outs, floor-level macros, OTS reveals, warm tungsten underground vault vs. cool daylight bank corridor, grounded PBR materials, bold white stroked lower-center captions.
- **Exclusions**: No airport scenery, no baggage trolley, no global cyan wash, no decorative neon beams or floating price graphics.
- **Hardware Constraint**: Laptop ANGLE WebGL rendering — use `--concurrency=1 --timeout=120000 --gl=angle`, render stills first, then compressed review MP4 for full playback QA.
