# Antigravity Execution Report — `zack-cinema-master-v2.2.7`

- **Date**: 2026-12-24
- **Target Project**: `vault-short` (Remotion 4.0.549 + Three.js, Windows)
- **Blender**: 5.2.2 LTS (`C:\Program Files\Blender Foundation\Blender 5.2\blender.exe`)
- **Output MP4**: `production_v227/lithium-battery-proof-v227.mp4` (`1080×1920`, `30 fps`, `8.0 s`, `6.1 MB`)

## Proof Summary (Separated by Evidence Type)
1. **Static Suite Validators**: `10/10` passed (`ALL_10_VALIDATORS_FAILED=0`), plus `validate_production_blueprint.py` (`rc=0`) and `validate_story_manifest.py` (`rc=0`).
2. **Target-Project Semantic TypeScript**: `npx tsc --noEmit` reported **0 v2.2.7 errors**.
3. **Production Bundle Check**: Remotion webpack bundle succeeded cleanly.
4. **Blender 5.2 PPE Variants**:
   - `tech_repair_esd_v227.glb` (`SHA-256: 02F7F72E...`) — `exported=true, issues=[], warnings=[]`, `52/52` joints, `21` facial morph targets.
   - `shop_mentor_ppe_v227.glb` (`SHA-256: 1099ED9F...`) — `exported=true, issues=[], warnings=[]`, `52/52` joints, `21` facial morph targets.
   - `commercialRightsCleared` remains `false` pending external license review (`evaluateCharacterProductionGate().productionReady = false` on that single blocker).
5. **Cross-Genre Starter Stills**: `6/6` `1080×1920` stills (Forest × 3, Railway × 3) passed `auditSceneRenderBudget()`, `auditWorldLayerEvidence()`, and `auditAssetQualityEvidence()`.
6. **Blocking 8s Proof MP4 & Determinism**:
   - `240/240` frames rendered in blocking QA mode with zero gate failures (`0.0000 m` tip-to-puncture/grip/IK error, `0.0000 m` sole penetration & float, `insideSafe=true` on all 7 diagnostic frames).
   - `1` bounded correction pass applied: overrode `Interact`'s baked left-hand finger pointing tracks (`f64..f166`) with open palm-down stabilizing fingers beside the smartphone fixture on the ESD mat.
   - Determinism check on `f156`: **exact SHA-256 match** (`61FB3388A1FD2A28826DECB252ADD2EA69CF025E11FA3F60A8005103277437DC`).

## Honest Remaining Issues
- **P0 / P1**: None remaining.
- **P2 (Blender PPE cosmetics on `tech_repair_esd_v227.glb`)**: Slight knuckle skin spots through the 2 mm glove shell in curled fists (`diag_f178`), and diagonal cuff material seam on the right forearm (`diag_f82`, `diag_f148`, `diag_f156`).
- **P2 (Commercial rights gate)**: `commercialRightsCleared` is `false` for both variants until external sign-off.
- **P2 (Cross-genre starter fidelity)**: Forest starter template uses stylized `IcosahedronGeometry` canopies on distant trees and a simple box sensor enclosure in the detail still.
- **P3 (Shot 1 projection)**: Devon's opening walk (`f0..f20`) passes close to the gooseneck lamp head in 2D projection without physical intersection.

## Explicit Non-Claims
- Does not claim Zack D. Films parity or photorealism.
- Does not claim CFD smoke simulation or scanned PBR textures.
- Does not claim commercial-use rights clearance.
