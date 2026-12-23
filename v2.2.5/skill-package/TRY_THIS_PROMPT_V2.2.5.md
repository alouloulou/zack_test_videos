# Lithium Battery proof — v2.2.5 visual quality integration

Use the full v2.2.5 skill suite with the existing `vault-short` Remotion project. The v2.2.4 corrected contact solution is the baseline. Do not recreate the suite, replace the eight base characters, or render a full film. Copy the package's complete `runtime/` directory into the project as `src/runtime_v225/`; the updated example scene imports from that project-local path.

## Budget

- No RL, autonomous loops, paid APIs or cloud rendering.
- One set of diagnostic stills and one 8-second render; at most one correction render for a concrete P0/P1 defect.
- Return the MP4, stills/contact sheets, QA JSON, logs and changed source files/diff only. Do not create another full skill ZIP.

## Preserve confirmed v2.2.4 improvements

1. Keep direct-binding mocap; do not re-enable the failed `SkeletonUtils.retargetClip()` path.
2. Preserve the deterministic hand → spudger grip → tip-to-battery target chain. Keep separate grip and task-contact audits. At f156, require tool-tip-to-puncture-target <= 8 mm and right-hand IK residual <= 8 mm.
3. Keep the NLA first-frame pop sanitizer and the floor-before-arm-IK order in `zackMocapEngine.ts`.
4. Do not lower existing collision or contact thresholds to make the render pass.

## v2.2.5 composition integration

1. Integrate `runtime/zackCompositionGate.ts` into the actual Lithium Battery scene. At f20, f82, f108, f148, f156, f178 and f224, audit actor/hero-action bounds with the appropriate `PORTRAIT_COMPOSITION_POLICIES` profile. A safe-frame pass alone is not sufficient.
2. Reframe Shot 1 and Shot 5 so the people and workbench occupy a purposeful proportion of the vertical frame; reduce excessive blank wall and empty floor. Preserve enough environment to read the location.
3. Change Shot 2 from a rear-dominant view to a motivated 3/4 side/over-shoulder angle that shows the technician's face profile, working hand, tool and battery simultaneously. Important: `fitCameraToBounds().viewDirection` is the direction the camera looks; camera position is `target - viewDirection * distance`. Use the supplied v2.2.5 Shot 2 sign (`[-0.66, -0.24, 0.71]`) as the front-right baseline; don't flip it back behind the actor.
4. For Shot 3, move or hide the gooseneck lamp arm if it crosses the hero action; do not solve the obstruction by cropping out the hand or target.
5. Call `auditCriticalPointVisibility()` for the face (where relevant), right-hand grip, spudger tip and battery target against explicit scene occluders. Exclude the intended target meshes from the occluder list. A critical point behind/outside the camera frustum is also a failure. Record `required`, `inFrame`, `visible` and first occluder in QA JSON; fail delivery if a required point is blocked or out of frame.

## Character and set-quality gate

1. Read `docs/CHARACTER_GLB_AND_HUMANOIT.md` and `examples/production-character-approval.template.json`. The two current base GLBs are not approved hero variants.
2. If Humanoit is connected and its required permissions are granted, create separate story-specific variants from the existing two character projects: a technician with ESD/work clothing, ESD-safe gloves, eye protection and closed safety footwear; and a supervisor with a suitable plant uniform/jacket, eye protection and closed footwear. Export actual GLBs; do not simulate new clothing by recolouring the current meshes.
3. If Humanoit is not connected or a required authoring feature is unavailable, do not claim new character variants. Keep the existing GLBs for the bounded technical proof, record the blocker, and mark hero-character production approval as failed.
4. Improve the workshop with motivated foreground/midground/background details and real PBR textures/assets where available. Do not add random primitive clutter. Any downloaded asset must have its exact license recorded.

## Grounding and lookdev

- Use `getWorldSoleMinY()` to sample exact deformed shoe/boot vertices and `auditSoleSurfaceContact()` at f82 and f224. Target <= 5 mm penetration and <= 45 mm float for grounded poses. If the probe fails, calibrate the per-character foot/toe support offsets or add authored sole locators; do not make the visual QA permissive.
- Reduce the right-hand hotspot in Shot 3 by balancing key/practical intensity and hand material roughness; preserve the metal tool highlight.
- Do not use global blur or over-bloom to hide material limitations.

## Required output

- Run semantic `npx tsc --noEmit` on the actual scene/runtime files. Report the exact scope and distinguish unrelated legacy dependency errors.
- Run all Python suite validators.
- Render diagnostic stills at the seven QA frames with `VISUAL_QA_MODE = "diagnostic"`; include composition occupancy/headroom, critical-point visibility and exact sole-surface metrics in QA JSON. Fix all failures. Then change `VISUAL_QA_MODE` to `"blocking"` and render the MP4; do not deliver a render made in diagnostic-only mode. Composition thresholds are intentionally tighter than the old safe-frame-only audit; excessive wall/floor dead space must be reframed, not exempted.
- Render one corrected 8-second 1080x1920, 30 fps proof and run overview + dense contact-sheet QA. Allow at most one correction render.
- Return the MP4, overview/dense contact sheets, seven diagnostic stills, QA JSON, semantic TS and Python logs, complete changed source files, changed-file list and unified diff.
- Stop for external review. Passing math/collision/composition telemetry is not visual approval; the visible action, character wardrobe, expressions, grounded feet and shot quality must be inspected.
