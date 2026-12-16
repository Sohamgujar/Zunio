"""Render composition.html + synthesised audio into zeroleak-demo.mp4.

python docs/marketing/video/render.py                 full render
python docs/marketing/video/render.py --stills 3 17   PNG-check frames at those seconds
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import imageio_ffmpeg
from playwright.sync_api import sync_playwright

import audio

HERE = Path(__file__).parent
FPS = 30
OUTPUT = HERE / "zeroleak-demo.mp4"
SOUND = HERE / "soundtrack.wav"


def main() -> int:
    stills = [float(a) for a in sys.argv[2:]] if "--stills" in sys.argv else None
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--allow-file-access-from-files"])
        page = browser.new_page(viewport={"width": 1920, "height": 1080})
        errors: list[str] = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto((HERE / "composition.html").as_uri(), wait_until="load")
        page.evaluate("Promise.all([...document.fonts].map(f => f.load()))")
        page.evaluate("Promise.all([...document.images].map(i => i.decode()))")
        duration = page.evaluate("DURATION")

        if stills:
            (HERE / "stills").mkdir(exist_ok=True)
            for i, t in enumerate(stills):
                page.evaluate("t => seek(t)", t)
                page.screenshot(path=str(HERE / "stills" / f"{i:02d}.jpg"), quality=85, type="jpeg")
        else:
            audio.build(SOUND, page.evaluate("SFX"), duration)
            ffmpeg = subprocess.Popen(
                [imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error",
                 "-f", "image2pipe", "-framerate", str(FPS), "-c:v", "mjpeg", "-i", "-",
                 "-i", str(SOUND), "-c:v", "libx264", "-preset", "medium", "-crf", "19",
                 "-vf", "scale=in_range=pc:out_range=tv,format=yuv420p", "-color_range", "tv", "-c:a", "aac", "-b:a", "192k",
                 "-movflags", "+faststart", "-shortest", str(OUTPUT)],
                stdin=subprocess.PIPE,
            )
            for n in range(int(duration * FPS)):
                page.evaluate("t => seek(t)", n / FPS)
                ffmpeg.stdin.write(page.screenshot(type="jpeg", quality=94))
            ffmpeg.stdin.close()
            if ffmpeg.wait():
                return 1
            SOUND.unlink()
        browser.close()
    print("errors:", errors[:3] if errors else "none")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
