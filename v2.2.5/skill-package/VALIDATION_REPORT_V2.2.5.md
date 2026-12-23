# v2.2.5 validation report

Date: 2026-12-23
Base: v2.2.4 handoff package, synchronized against tested proof source and QA evidence from GitHub commit `041a22768a95e3b2921d0f9aab9c6e19e55e63bb`.

## Implemented

- Preserved the v2.2.4-tested hand-pivot inverse solve, independent prop-tip-to-target audit, 23-degree authored spine reach, NLA first-frame pop sanitizer and floor-before-arm-IK ordering.
- Added `runtime/zackCompositionGate.ts` for normalized screen-space occupancy, subject size, headroom, centering, camera frustum and critical-point occlusion.
- Added `getWorldSoleMinY()` and `auditSoleSurfaceContact()` to measure the actual deformed skinned shoe/boot vertices independently from ankle/toe bone support proxies; the Lithium proof logs exact sole-surface status at grounded frames f82 and f224. Optional points may be marked `required: false`.
- Integrated composition and critical-point audit calls into the bounded Lithium Battery example at the seven QA frames. It has separate `diagnostic` and `blocking` modes: diagnostics record metrics; the final MP4 render must switch to blocking mode so safe-frame, occupancy, required visibility and exact sole-surface failures stop delivery.
- Corrected front-side camera vector signs for the establishing, reach and context shots; the Shot 2 view is now on the technician's front-right side, not behind him.
- Exposed the gooseneck lamp group and hides its geometry in the reach/macro action shots to clear the working hand/tool/target while retaining the bench practical light.
- Added `runtime/zackCharacterProductionGate.ts` and an unapproved-by-default character manifest. It requires actual story-specific exported GLBs, wardrobe/PPE, multi-view/action-pose reviews, rig/continuity approval and commercial rights clearance.
- Updated character, set-building, cinematography, lookdev and QA skills to reject material tinting as a substitute for character redesign and reject floor-root telemetry as proof of visible sole contact.

## Checks performed in this workspace

- `python scripts/validate_suite.py` — PASS.
- `python scripts/validate_runtime_extensions.py` — PASS.
- `python scripts/validate_motion_catalog_sync.py` — PASS (27 clips).
- `python scripts/audit_character_pack.py --root .` — PASS (8 base GLBs, 52 joints, 21 expression morph targets per audited character).
- `python scripts/validate_prop_contact_math.py` — PASS (250 inverse-transform round-trip cases, max numerical error 2.483e-16 m, plus source-contract checks).
- `python scripts/validate_visual_quality_gates.py` — PASS (static source contracts for composition, visibility, character approval and tested mocap/floor order).
- `python scripts/validate_story_manifest.py examples/story-manifest.json` — PASS.
- `python scripts/validate_steam_regression.py` — PASS.
- Python scripts compile; all 34 TypeScript/TSX files pass the local TypeScript compiler's syntax/transpile parse (zero syntax diagnostics). This is not semantic type checking.
- ZIP integrity test — PASS.

## Not run / not claimed

- No semantic `npx tsc --noEmit` in the user's complete Remotion project. The local package workspace does not contain `three`, `@types/three` or the target project's Remotion dependencies.
- No browser execution or runtime verification of the new composition/occlusion gate.
- No new MP4 render in this workspace. Antigravity must render the bounded proof after integrating the package and report actual composition/visibility telemetry.
- No Humanoit variants or high-detail character assets were exported here. The eight bundled characters remain base GLBs; the character approval template deliberately remains `productionReady: false`.
- No claim of photorealism, Zack D. Films parity or commercial production readiness.

The GitHub v2.2.4 proof evidence shows the sampled hand-to-spudger grip and spudger-tip-to-battery target audits now pass at the measured QA frames, closing the v2.2.3 contact gap. Visual review still finds weak character wardrobe/design, a sparse set, rear-dominant coverage, a lamp-arm intrusion in the macro, modest hand specular imbalance and 1–2 cm visible sole penetration. v2.2.5 addresses composition detection and camera setup; the next Antigravity render must prove the results visually.
