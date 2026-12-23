import json
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

MODEL_PATH = r"C:\Users\Ali\Desktop\3D_Models\Crime_stories\kokoro_models\kokoro-v1.0.onnx"
VOICES_PATH = r"C:\Users\Ali\Desktop\3D_Models\Crime_stories\kokoro_models\voices-v1.0.bin"

OUT_VO = r"C:\Users\Ali\Desktop\3D_Models\Ai Animation 2\zack d films\vault-short\public\assets\battery_proof_vo.wav"
OUT_MIX = r"C:\Users\Ali\Desktop\3D_Models\Ai Animation 2\zack d films\vault-short\public\assets\battery_proof_mix.wav"
OUT_JSON = r"C:\Users\Ali\Desktop\3D_Models\Ai Animation 2\zack d films\vault-short\src\battery_proof_beats.json"

FPS = 30
SR = 24000
TARGET_FRAMES = 240  # Exact 8.00s bounded proof per TRY_THIS_PROMPT.md
TARGET_SAMPLES = int((TARGET_FRAMES / FPS) * SR)

LINES = [
    ("beat-01-approach", "Never pry a swollen lithium battery with metal.", 0.15),
    ("beat-02-reach-contact", "One tiny puncture shorts the inner layers,", 3.25),
    ("beat-04-shock-reaction", "triggering instant thermal runaway.", 5.45),
]


def bandpass_noise(n_samples: int, sr: int, f_lo: float, f_hi: float, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    white = rng.standard_normal(n_samples)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n_samples, 1.0 / sr)
    mask = ((freqs >= f_lo) & (freqs <= f_hi)).astype(np.float64)
    filtered = np.fft.irfft(spec * mask, n=n_samples)
    return (filtered / (np.max(np.abs(filtered)) + 1e-8)).astype(np.float32)


def main():
    kokoro = Kokoro(MODEL_PATH, VOICES_PATH)
    vo = np.zeros(TARGET_SAMPLES, dtype=np.float32)
    captions = []

    for beat_id, text, start_sec in LINES:
        samples, sr = kokoro.create(text, voice="am_michael", speed=1.18, lang="en-us")
        assert sr == SR
        nz = np.where(np.abs(samples) > 0.008)[0]
        if len(nz) > 0:
            samples = samples[max(0, nz[0] - int(0.02 * SR)) : min(len(samples), nz[-1] + int(0.04 * SR))]

        s0 = int(start_sec * SR)
        s1 = min(TARGET_SAMPLES, s0 + len(samples))
        vo[s0:s1] += samples[: s1 - s0].astype(np.float32)

        dur_sec = (s1 - s0) / SR
        words = text.split()
        chunks = [" ".join(words[i : i + 3]) for i in range(0, len(words), 3)]
        weights = [max(3, len(c)) for c in chunks]
        total_w = sum(weights)
        c_cur = start_sec
        for c_text, w in zip(chunks, weights):
            c_dur = dur_sec * (w / total_w)
            captions.append(
                {
                    "text": c_text.upper(),
                    "startFrame": int(round(c_cur * FPS)),
                    "endFrame": min(TARGET_FRAMES - 1, max(int(round(c_cur * FPS)) + 1, int(round((c_cur + c_dur) * FPS)) - 1)),
                    "beatId": beat_id,
                }
            )
            c_cur += c_dur

    rms = np.sqrt(np.mean(vo**2) + 1e-10)
    vo = np.clip(vo * (0.14 / rms), -0.82, 0.82)
    sf.write(OUT_VO, vo, SR)

    # Synced workshop SFX: subtle electronics hum + metallic tool click (f102) + lithium puncture pop & runaway hiss (f156)!
    t = np.arange(TARGET_SAMPLES, dtype=np.float64) / SR
    sfx = (
        np.sin(2 * np.pi * 60.0 * t) * 0.012
        + bandpass_noise(TARGET_SAMPLES, SR, 90, 320, 14) * 0.008
    )

    # Metallic spudger pickup click at f102 (3.40s)
    c0 = int(3.40 * SR)
    clen = int(0.10 * SR)
    ct = np.arange(clen) / SR
    click = np.sin(2 * np.pi * 2450.0 * ct) * np.exp(-ct * 55.0) * 0.14
    sfx[c0 : c0 + clen] += click

    # Lithium pouch puncture pop + thermal runaway hiss & crackle at f156 (5.20s)
    p0 = int(5.20 * SR)
    plen = TARGET_SAMPLES - p0
    pt = np.arange(plen) / SR
    pop = np.sin(2 * np.pi * (160.0 * np.exp(-pt * 9.0) + 45.0) * pt) * np.exp(-pt * 14.0) * 0.34
    hiss = bandpass_noise(plen, SR, 1800, 8800, 77) * (0.20 * np.exp(-pt * 0.75) + 0.08)
    crackle = (bandpass_noise(plen, SR, 3200, 9600, 91) ** 3) * np.exp(-pt * 1.1) * 0.32
    sfx[p0:] += pop + hiss + crackle

    fade = int(0.25 * SR)
    sfx[-fade:] *= np.linspace(1.0, 0.0, fade)

    mix = np.clip(vo + sfx.astype(np.float32), -0.88, 0.88)
    sf.write(OUT_MIX, mix, SR)

    meta = {
        "title": "The Lithium Battery Puncture — Bounded Proof",
        "fps": FPS,
        "durationFrames": TARGET_FRAMES,
        "durationSec": round(TARGET_FRAMES / FPS, 3),
        "pickupFrame": 102,
        "punctureFrame": 156,
        "captions": captions,
    }
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)

    print(f"[DONE] 8.00s Battery Proof Audio ({TARGET_FRAMES}f @ {FPS}fps) | punctureFrame=156 | captions={len(captions)}")


if __name__ == "__main__":
    main()
