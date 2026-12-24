# `ref-video-5/frame-analysis-30fps`

Full frame-by-frame cinematography extraction of `ref-video-5/videoplayback-5.mp4` (`202×360`, `29.970 fps`, `30.26s`, `905` frames).

## Directory Structure
- `frames_30fps/` — all `905` sequentially numbered JPEGs (`frame_000001.jpg`–`frame_000905.jpg`, `-q:v 2`, native `202×360`).
- `batches/` — `7` sequential 5-second batches (`150` frames each, continuous numbering).
- `contact_sheets_1fps/` — overview sheet(s) at `1 fps`, timestamped, native aspect ratio.
- `contact_sheets_0.5fps/` — denser sheet(s) at `1 frame / 0.5 s` (`2 fps`), timestamped, native aspect ratio.
- `audio/original_audio.wav` — original audio extracted as PCM WAV without changing duration.
- `video_metadata.json` — technical stream & extraction metadata.
- `extraction_report.json` — automated validation results.

## Batch Index (`150` frames / `5s` each)

| Batch | Frame Range | Frames | Timestamp Range |
|---|---|---:|---|
| `batch_001` | `000001` – `000150` | 150 | 0.00s – 4.97s |
| `batch_002` | `000151` – `000300` | 150 | 5.00s – 9.98s |
| `batch_003` | `000301` – `000450` | 150 | 10.01s – 14.98s |
| `batch_004` | `000451` – `000600` | 150 | 15.02s – 19.99s |
| `batch_005` | `000601` – `000750` | 150 | 20.02s – 24.99s |
| `batch_006` | `000751` – `000900` | 150 | 25.02s – 30.00s |
| `batch_007` | `000901` – `000905` | 5 | 30.03s – 30.16s |
