"""A short voice-only sample to judge the voices by, processed the way the episode mix treats the narrator.

python audio/voice_sample.py <out.m4a> <take.wav> <pause> <take.wav> <pause> ... <take.wav>
"""
import json
import os
import subprocess
import sys

import numpy as np
import soundfile as sf

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mix import FFMPEG, SR, decode, loudness, measure, narration  # noqa: E402

TARGET = -13.0


def trimmed(path):
    """The take with its own leading and trailing silence cut to a breath."""
    a = decode(path)
    hop = SR // 100
    rms = np.array([np.sqrt(np.mean(a[i:i + hop] ** 2)) for i in range(0, len(a), hop)])
    loud = np.where(rms > rms.max() * 0.02)[0]
    i, j = max(0, loud[0] * hop - int(0.05 * SR)), min(len(a), (loud[-1] + 1) * hop + int(0.12 * SR))
    a = a[i:j].copy()
    k = int(0.012 * SR)
    a[:k] *= np.linspace(0, 1, k)[:, None]
    a[-k:] *= np.linspace(1, 0, k)[:, None]
    return a


def main(out, parts):
    takes = [trimmed(p) for p in parts[0::2]]
    pauses = [float(p) for p in parts[1::2]]
    ref = np.median([loudness(t.mean(1)) for t in takes])
    takes = [t * 10 ** ((ref - loudness(t.mean(1))) / 20) for t in takes]
    pieces, words, cursor = [np.zeros((int(0.25 * SR), 2))], [], 0.25
    for i, take in enumerate(takes):
        d = len(take) / SR
        words.append({"id": f"p{i}", "s": cursor, "e": cursor + d})
        pieces.append(take)
        cursor += d
        if i < len(pauses):
            pieces.append(np.zeros((int(pauses[i] * SR), 2)))
            cursor += pauses[i]
    pieces.append(np.zeros((int(0.4 * SR), 2)))
    voice = np.concatenate(pieces)
    mixed = narration(voice, {"words": words})
    pre = out + ".pre.wav"
    sf.write(pre, mixed, SR, subtype="FLOAT")
    gain = TARGET - measure(pre)[0]
    wav = out + ".wav"
    for _ in range(3):
        af = f"volume={gain:.2f}dB,aresample=192000,alimiter=limit=0.8:attack=4:release=80:level=false:latency=1,aresample={SR}"
        subprocess.run([FFMPEG, "-y", "-v", "error", "-i", pre, "-af", af, "-c:a", "pcm_s16le", wav], check=True)
        lufs, peak = measure(wav)
        if abs(lufs - TARGET) < 0.2:
            break
        gain += TARGET - lufs
    subprocess.run([FFMPEG, "-y", "-v", "error", "-i", wav, "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out], check=True)
    os.remove(pre)
    os.remove(wav)
    print(json.dumps({"file": out, "seconds": round(len(voice) / SR, 1), "lufs": lufs, "true_peak": measure(out)[1]}))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
