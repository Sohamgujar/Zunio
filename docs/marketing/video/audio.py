"""Synthesise the ad's music bed and sound effects (original audio, nothing licensed)."""

from __future__ import annotations

import wave
from pathlib import Path

import numpy as np

import narration

SR = 44100
BEAT = 0.5  # 120 BPM
rng = np.random.default_rng(7)


def t_(d):
    return np.arange(int(d * SR)) / SR


def hz(midi):
    return 440 * 2 ** ((midi - 69) / 12)


def env(x, attack=0.005, release=0.05):
    a, r = int(attack * SR), int(release * SR)
    x = x.copy()
    x[:a] *= np.linspace(0, 1, a)
    x[-r:] *= np.linspace(1, 0, r)
    return x


def lowpass(x, cutoff):
    spec = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(spec / (1 + (f / cutoff) ** 4), len(x))


def add(mix, sound, at, gain=1.0, pan=0.0):
    i = int(at * SR)
    n = min(len(sound), len(mix) - i)
    if n > 0:
        mix[i : i + n, 0] += sound[:n] * gain * (1 - max(0, pan))
        mix[i : i + n, 1] += sound[:n] * gain * (1 + min(0, pan))


def sweep(f0, f1, d):
    t = t_(d)
    return np.sin(2 * np.pi * np.cumsum(f0 * (f1 / f0) ** (t / d)) / SR)


def noise(d):
    return rng.uniform(-1, 1, int(d * SR))


# --- instruments ---------------------------------------------------------
def kick():
    return env(sweep(140, 42, 0.32) * np.exp(-t_(0.32) * 11), 0.001)


def clap():
    n = noise(0.18)
    return env((n - lowpass(n, 900)) * np.exp(-t_(0.18) * 24))


def hat():
    n = noise(0.05)
    return env((n - lowpass(n, 7000)) * np.exp(-t_(0.05) * 90), 0.001, 0.01)


def pluck(midi, d=0.4):
    t, f = t_(d), hz(midi)
    x = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(4 * np.pi * f * t) + 0.12 * np.sin(6 * np.pi * f * t)
    return env(x * np.exp(-t * 9))


def pad(notes, d):
    t = t_(d)
    x = sum(
        np.sin(2 * np.pi * hz(n) * (1 + det) * t) for n in notes for det in (-0.003, 0, 0.003)
    ) / (3 * len(notes))
    return env(x, 0.25, 0.4)


def bass(midi, d=0.22):
    t, f = t_(d), hz(midi)
    return env(np.tanh(2 * np.sin(2 * np.pi * f * t)) * np.exp(-t * 6), 0.005, 0.03)


# --- effects -------------------------------------------------------------
def tone(freqs, step, d, decay=14):
    out = np.zeros(int((step * (len(freqs) - 1) + d) * SR))
    for i, f in enumerate(freqs):
        t = t_(d)
        s = env(np.sin(2 * np.pi * f * t) * np.exp(-t * decay))
        a = int(i * step * SR)
        out[a : a + len(s)] += s
    return out


def whoosh():
    d = 0.7
    t = t_(d)
    n = noise(d)
    low, high = lowpass(n, 600), lowpass(n, 5000)
    shape = np.sin(np.pi * t / d) ** 2
    mix = np.sin(np.pi * t / d)
    return (low * (1 - mix) + high * mix) * shape


def boom():
    t = t_(1.4)
    return env(sweep(90, 30, 1.4) * np.exp(-t * 3) + lowpass(noise(1.4), 300) * np.exp(-t * 6), 0.002, 0.2)


def riser():
    d = 2.0
    t = t_(d)
    n = noise(d)
    return env((n - lowpass(n, 2000)) * (t / d) ** 3 + 0.4 * sweep(200, 1400, d) * (t / d) ** 2, 0.1, 0.02)


EFFECTS = {
    "ping": (lambda: tone([1318, 1760], 0.08, 0.35), 0.30),
    "error": (lambda: tone([311, 233], 0.16, 0.4, 7), 0.40),
    "chime": (lambda: tone([784, 988, 1175, 1568], 0.07, 1.2, 4), 0.22),
    "success": (lambda: tone([1047, 1319, 1568], 0.09, 0.6, 8), 0.28),
    "pop": (lambda: env(sweep(300, 900, 0.09), 0.002, 0.05), 0.40),
    "send": (lambda: env(sweep(500, 1500, 0.16), 0.01, 0.1), 0.25),
    "click": (lambda: env(noise(0.025) * np.exp(-t_(0.025) * 200), 0.001, 0.005), 0.80),
    "whoosh": (whoosh, 0.55),
    "boom": (boom, 0.70),
    "drop": (boom, 0.85),
    "riser": (riser, 0.28),
}

def load_clip(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as w:
        rate = w.getframerate()
        x = np.frombuffer(w.readframes(w.getnframes()), "<i2") / 32768
    x = np.interp(np.arange(int(len(x) * SR / rate)) / SR, np.arange(len(x)) / rate, x)
    return x * (0.75 / np.abs(x).max())


CHORDS = [(57, 60, 64), (53, 57, 60), (48, 52, 55), (55, 59, 62)]  # Am F C G


def build(path: Path, events: list, duration: float) -> None:
    n = int(duration * SR)
    music = np.zeros((n, 2))
    fx = np.zeros((n, 2))

    # tense intro: low drone and a ticking clock
    add(music, pad((45, 52, 57), 8.0), 0, 0.30)
    for i in range(16):
        add(music, env(np.sin(2 * np.pi * (1800 if i % 2 else 1400) * t_(0.03)), 0.001, 0.02), i * BEAT, 0.07)

    # upbeat section from the drop (8 s) to the end card
    bar, at = 0, 8.0
    while at < duration - 2:
        chord = CHORDS[bar % 4]
        full = 11.5 <= at < 42
        add(music, pad(chord, BEAT * 4), at, 0.20)
        for b in range(4):
            beat = at + b * BEAT
            add(music, kick(), beat, 0.55)
            if b % 2 and full:
                add(music, clap(), beat, 0.18)
            for h in range(2):
                add(music, hat(), beat + h * BEAT / 2, 0.12 if h else 0.06, 0.3)
            add(music, bass(chord[0] - 12), beat + BEAT / 2, 0.30)
        for step in range(8):
            note = chord[(0, 1, 2, 1, 2, 0, 2, 1)[step]] + 12
            add(music, pluck(note), at + step * BEAT / 2, 0.14, -0.4 if step % 2 else 0.4)
        bar, at = bar + 1, at + BEAT * 4
    add(music, pad((48, 55, 60, 64), 2.0), duration - 2, 0.35)

    for when, name in events:
        make, gain = EFFECTS[name]
        add(fx, make(), when, gain)

    # narration on top; music and effects dip smoothly while it speaks
    voice = np.zeros((n, 2))
    talking = np.zeros(n)
    for i, (start, _, _) in enumerate(narration.CUES):
        speech = load_clip(narration.clip(i))
        add(voice, speech, start)
        talking[int((start - 0.15) * SR) : int(start * SR) + len(speech) + int(0.15 * SR)] = 1
    ramp = int(0.25 * SR)
    talking = np.convolve(talking, np.ones(ramp) / ramp, mode="same")[:, None]

    mix = music * 0.75 * (1 - 0.65 * talking) + fx * (1 - 0.4 * talking) + voice
    fade = int(1.5 * SR)
    mix[-fade:] *= np.linspace(1, 0, fade)[:, None]
    mix = np.tanh(mix * 1.1)
    mix *= 0.89 / np.abs(mix).max()
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((mix * 32767).astype("<i2").tobytes())
