# Zack Cinema Master — Test Videos & QA Evidence

## v2.2.5 — Lithium Battery Puncture Blocking Visual-QA Proof (8.0s, 1080×1920 @ 30 fps)

Bounded proof rendered in **`VISUAL_QA_MODE = "blocking"`** with `zack-cinema-master-v2.2.5` (all 7 QA frames pass `PORTRAIT_COMPOSITION_POLICIES`, 8% safe frame, ray-cast critical-point visibility against real scene occluders, exact deformed sole-surface contact `0.0000 m`, `0.0000 m` hand IK/grip/tip contact, and 240/240 physics gate; `characterProductionApproval.productionReady = false` honestly logged without Humanoit MCP).

- **Final Blocking-QA 8.0s Proof MP4:** [v2.2.5/lithium-battery-proof-v225.mp4](https://raw.githubusercontent.com/alouloulou/zack_test_videos/main/v2.2.5/lithium-battery-proof-v225.mp4)
- **QA Report:** [v2.2.5/qa/qa-report-v2.2.5.json](./v2.2.5/qa/qa-report-v2.2.5.json)
- **Unified Code Diff (`v2.2.5` baseline → tested) & File List:** [code_diffs_v225.patch](./v2.2.5/logs/code_diffs_v225.patch) · [changed_files_v225.txt](./v2.2.5/logs/changed_files_v225.txt)
- **Modified Source Files:** [zackMocapEngine.ts](./v2.2.5/src/zackMocapEngine.ts) · [batteryLabWorld.ts](./v2.2.5/src/batteryLabWorld.ts) · [LithiumBatteryProofV22.tsx](./v2.2.5/src/LithiumBatteryProofV22.tsx)
- **Validation & Render Logs:** [python_validators.log](./v2.2.5/logs/python_validators.log) · [tsc_final.log](./v2.2.5/logs/tsc_final.log) · [render_v225_telemetry.log](./v2.2.5/logs/render_v225_telemetry.log) · [video_qa_v225.log](./v2.2.5/logs/video_qa_v225.log)

### v2.2.5 Key Diagnostic Stills (`f082` Front-Right 3/4 Medium & `f156` Puncture Macro)
![f082 Reach](./v2.2.5/diagnostic-stills/f082_reach.png)
![f156 Puncture](./v2.2.5/diagnostic-stills/f156_puncture.png)

### v2.2.5 Overview Contact Sheets (1.5 fps)
![Overview 001-009](./v2.2.5/contact-sheets/contact-sheet-001-009.jpg)
![Overview 010-012](./v2.2.5/contact-sheets/contact-sheet-010-012.jpg)

### v2.2.5 Dense Action/Grip Contact Sheets (12 fps, 3.0s–6.2s)
![Dense Page 1](./v2.2.5/contact-sheets/dense-contact-sheet-p1.jpg)
![Dense Page 2](./v2.2.5/contact-sheets/dense-contact-sheet-p2.jpg)

---

## v2.2.4 — Lithium Battery Puncture Bounded Proof (8.0s, 1080×1920 @ 30 fps)

Bounded task-contact proof built with **Three.js + Remotion** using `zack-cinema-master-v2.2.4` (direct-binding mocap, `solveHandPivotForPropAnchor()`, blocking `requireRightHandTargetReach <= 8 mm` & `assertPropPointContact <= 8 mm` at `f156`, 8% portrait safe-frame checks, and all-frame narrow-phase physics audit).

- **Corrected 8.0s Proof MP4 (Final):** [v2.2.4/lithium-battery-proof-v224-corrected.mp4](https://raw.githubusercontent.com/alouloulou/zack_test_videos/main/v2.2.4/lithium-battery-proof-v224-corrected.mp4)
- **Initial Proof MP4 (Take 1 before correction):** [v2.2.4/lithium-battery-proof-v224.mp4](https://raw.githubusercontent.com/alouloulou/zack_test_videos/main/v2.2.4/lithium-battery-proof-v224.mp4)
- **QA Report:** [v2.2.4/qa/qa-report-v2.2.4.json](./v2.2.4/qa/qa-report-v2.2.4.json)
- **Unified Code Diffs (`v2.2.4` baseline → tested):** [v2.2.4/logs/code_diffs_v224.patch](./v2.2.4/logs/code_diffs_v224.patch)
- **Modified Source Files:** [zackPropContact.ts](./v2.2.4/src/zackPropContact.ts) · [zackMocapEngine.ts](./v2.2.4/src/zackMocapEngine.ts) · [LithiumBatteryProofV22.tsx](./v2.2.4/src/LithiumBatteryProofV22.tsx) · [batteryLabWorld.ts](./v2.2.4/src/batteryLabWorld.ts)
- **Validation & Render Logs:** [python_validators_post_update.log](./v2.2.4/logs/python_validators_post_update.log) · [tsc_final.log](./v2.2.4/logs/tsc_final.log) · [render_corrected_v224_telemetry.log](./v2.2.4/logs/render_corrected_v224_telemetry.log) · [video_qa_corrected_v224.log](./v2.2.4/logs/video_qa_corrected_v224.log)

### v2.2.4 Key Frame (`f156` Puncture Contact — `0.0000 m` IK & Tip Error)
![f156 Puncture Contact](./v2.2.4/diagnostic-stills/f156_puncture.png)

### v2.2.4 Overview Contact Sheets (1.5 fps)
![Overview 001-009](./v2.2.4/contact-sheets/contact-sheet-001-009.jpg)
![Overview 010-012](./v2.2.4/contact-sheets/contact-sheet-010-012.jpg)

### v2.2.4 Dense Action/Grip Contact Sheets (12 fps, 3.0s–6.2s)
![Dense Page 1](./v2.2.4/contact-sheets/dense-contact-sheet-p1.jpg)
![Dense Page 2](./v2.2.4/contact-sheets/dense-contact-sheet-p2.jpg)

---

## v1.0 — The Bank Vault Oxygen Trap (42.7s 3D Short)

42.7-second vertical (1080×1920, 30 fps) narrated 3D short built with **Three.js + Remotion** using the `zack-inspired-3d-film-pipeline` v1.0 workflow.

- **Watch Inline (GitHub Pages)**: https://alouloulou.github.io/zack_test_videos/
- **Web-Optimized 1080p MP4 (22.3 MB)**: [bank-vault-oxygen-trap-web.mp4](https://raw.githubusercontent.com/alouloulou/zack_test_videos/main/bank-vault-oxygen-trap-web.mp4)
- **Full Master Render (53.2 MB)**: [bank-vault-oxygen-trap-full.mp4](https://raw.githubusercontent.com/alouloulou/zack_test_videos/main/bank-vault-oxygen-trap-full.mp4)
- **Validated Story Manifest**: [production/story-manifest.json](./production/story-manifest.json)

### Contact Sheets

#### Shots 01–09 (Midpoint Frames)
![Shots 01-09](./contact-sheets/contact-sheet-shots-01-09.jpg)

#### Shots 10–18 (Midpoint Frames)
![Shots 10-18](./contact-sheets/contact-sheet-shots-10-18.jpg)

#### Full 24-Frame Timeline (0.0s – 42.7s)
![24-Frame Timeline](./contact-sheets/contact-sheet-timeline-24.jpg)
