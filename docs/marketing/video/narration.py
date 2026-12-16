"""Narration script and timing, plus the offline Kokoro generator for the voice clips.

render.py only needs CUES and the WAVs in voice/. Regenerate the clips (after editing a line) with
a Python that has kokoro-onnx and soundfile installed:

    %USERPROFILE%\\.cache\\kokoro\\venv\\Scripts\\python.exe narration.py
"""

from __future__ import annotations

from pathlib import Path

VOICE = "af_heart"
VOICE_DIR = Path(__file__).parent / "voice"
MODELS = Path.home() / ".cache" / "kokoro" / "models"

# (start second, latest end second, spoken text)
CUES = [
    (0.5, 4.9, "Nine forty-one P.M. Your clinic is closed. Your customers aren't."),
    (5.2, 7.9, "Every slow reply is a lost customer."),
    (8.5, 11.3, "Meet Zero Leak. Your A.I. receptionist."),
    (11.7, 14.8, "A front desk that stays open, day and night."),
    (15.4, 17.4, "A patient asks a price."),
    (17.6, 20.0, "It answers from your rate card."),
    (20.2, 22.4, "In their own language."),
    (22.8, 24.9, "And books the visit."),
    (25.5, 30.3, "Wake up to new bookings, even the ones made after hours."),
    (30.9, 35.3, "Asked for a discount? You stay in charge. Approve in one tap."),
    (35.9, 38.9, "Share one Q.R. code, or one simple link."),
    (39.4, 42.4, "Try it for seven days, for just one rupee."),
    (43.0, 47.2, "Zero Leak. Never lose another lead."),
]


def clip(index: int) -> Path:
    return VOICE_DIR / f"{index:02d}.wav"


def main() -> None:
    import soundfile as sf
    from kokoro_onnx import Kokoro

    tts = Kokoro(str(MODELS / "kokoro-v1.0.onnx"), str(MODELS / "voices-v1.0.bin"))
    VOICE_DIR.mkdir(exist_ok=True)
    for i, (start, end, text) in enumerate(CUES):
        speed = 1.0
        while True:
            samples, rate = tts.create(text, voice=VOICE, speed=speed, lang="en-us")
            length = len(samples) / rate
            if length <= end - start or speed >= 1.3:
                break
            speed = round(speed + 0.05, 2)
        sf.write(clip(i), samples, rate, subtype="PCM_16")
        fits = "ok" if length <= end - start else "TOO LONG"
        print(f"{i:02d} {length:4.2f}s / {end - start:4.2f}s speed {speed} {fits}")


if __name__ == "__main__":
    main()
