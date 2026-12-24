# Reproduce Commands — `v2.2.7-review` (`lithium-battery-proof-v227`)

All commands were executed inside `vault-short/` with **Node.js + Remotion 4.0.549 + Chromium Headless (`--gl=angle`)** and **Blender 5.2.2 LTS**.

## 1. Type-Check (v2.2.7 scope)
```powershell
npx tsc --noEmit 2>&1 | Set-Content "production_v227\logs\tsc_v227.log"
```
Result: `0` errors across `runtime_v227`, `templates_v227`, `batteryLabWorldV227.ts`, `CrossGenreWorldsV227.tsx`, `LithiumBatteryProofV227.tsx`, and `Root.tsx`.

## 2. Bundle
```powershell
npx remotion bundle src/index.ts --out-dir="production_v227\tmp_bundle"
```

## 3. Render 8-Second Blocking-QA Proof MP4 (`1080×1920`, `30 fps`, `240` frames)
```powershell
npx remotion render "production_v227\tmp_bundle" lithium-battery-proof-v227 "production_v227\lithium-battery-proof-v227.mp4" --gl=angle --log=verbose
```

## 4. Render 7 Diagnostic Stills & Determinism Check (`f156`)
```powershell
foreach ($f in @(20, 82, 108, 148, 156, 178, 224)) {
  npx remotion still "production_v227\tmp_bundle" lithium-battery-proof-v227 "production_v227\qa\diagnostic_stills\diag_f$f.png" --frame=$f --gl=angle --log=verbose
}
npx remotion still "production_v227\tmp_bundle" lithium-battery-proof-v227 "production_v227\qa\diagnostic_stills\diag_f156_repeat.png" --frame=156 --gl=angle
```
Verified: `STILLS_FAILED=0`, `DETERMINISTIC_F156_MATCH=True`, `SHA256=61FB3388A1FD2A28826DECB252ADD2EA69CF025E11FA3F60A8005103277437DC`.

## 5. Contact Sheets (`1.5 fps` overview + `12 fps` dense `3.0s–6.2s`)
```powershell
python <suite>\scripts\video_qa.py "production_v227\lithium-battery-proof-v227.mp4" --out "production_v227\qa\video_qa" --sample-fps 1.5 --columns 3 --rows 3 --dense-range 3.0:6.2 --dense-fps 12
```

## 6. Reproducibility Note
- All source files, runtime modules, templates, configs, schemas, exact Blender PPE GLBs (`tech_repair_esd_v227.glb`, `shop_mentor_ppe_v227.glb`), mocap pack, HDRIs, SimReady props, and `battery_proof_mix.wav` used for the render are included verbatim in this folder.
- **One external note**: `src/CrossGenreWorldsV227.tsx` references `assets/hdri/outdoor_puresky_1k.hdr` for the Forest/Railway stills (not required for the 8-second industrial `lithium-battery-proof-v227` MP4).
