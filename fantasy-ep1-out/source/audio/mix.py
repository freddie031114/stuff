"""Narration + the reference reel's song (in bursts, as the reel does it) + synthesized effects, to -14 LUFS.

python audio/mix.py <id> [--no-music]

The song is not part of this repository. MUSIC_STEM points at its instrumental stem (the reel's audio with the
narrator removed by demucs). The no-music version leaves it out, so the sound can be added in the app.
"""
import json, os, subprocess, sys
import numpy as np, soundfile as sf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "audio"))
from synth import SR, SFX, Track

FFMPEG = os.path.join(ROOT, "..", "bin", "ffmpeg")
STEM = os.environ.get("MUSIC_STEM", os.path.join(ROOT, "..", "ref-reel", "sep", "htdemucs", "audio", "no_vocals.wav"))
FX_GAIN = 0.42
# how loud each effect sits relative to the others
TRIM = {"growl": 0.85, "howl": 0.8, "rip": 0.8, "crash": 1.0, "laugh": 1.3, "whisper": 2.2, "hum": 0.8, "steps": 1.2, "wind": 0.8,
        "crowd": 0.6, "heartbeat": 1.25, "whoosh": 1.6, "swish": 0.8, "creak": 0.9, "click": 1.4}


# sustained and low sounds step well back under the narrator; sharp hits only a little
LONG = {"growl", "howl", "howl_cut", "hum", "swell", "sub", "heartbeat", "whisper", "sting", "riser", "wind", "murmur", "beam", "boom",
        "shimmer", "bong", "creak", "laugh"}


def music_cues(data):
    """(from, to, seconds into the song, level in dB RMS, fade in, fade out). Gaps are deliberate."""
    w = data["words"]
    line = lambda i: [x for x in w if x["id"] == i]
    s = lambda i, k=0: line(i)[k]["s"]
    e = lambda i, k=-1: line(i)[k]["e"]
    card = e("hello") + 0.55
    return [
        (0.0, s("onekid") - 0.05, 12.22, -29, 0.01, 0.7),        # the hook: straight into the song
        (s("onekid"), s("wolf", 5) - 0.02, 22.0, -39, 0.8, 0.1),  # low under the friendship
        (s("wolf", 5) - 0.05, s("curl"), 138.75, -27, 0.01, 1.2),  # the wolf rises: the drop
        (s("curl"), s("train") - 0.05, 25.24, -41, 1.2, 0.3),
        (s("train") - 0.05, s("again") + 0.7, 48.34, -30, 0.05, 0.6),  # eight years
        (s("fair") - 0.1, s("lights") + 0.55, 14.68, -32, 0.3, 0.04),  # the fair, cut dead with the lights
        (s("ripped") - 0.05, s("looked") + 0.3, 136.85, -28, 0.4, 1.0),
        (s("looked") + 0.3, s("what") - 0.1, 25.24, -40, 0.8, 0.5),
        # nothing under "you don't even have a shadow"
        (s("took", 4) - 0.05, s("grab") + 0.1, 136.85, -28, 0.02, 0.3),  # he takes the hand
        (s("grab") - 0.02, s("why") - 0.15, 138.75, -25.5, 0.05, 0.4),  # the fight
        (s("why") - 0.15, s("brown"), 25.24, -37, 0.6, 0.6),
        (s("brown"), s("laugh") + 0.1, 29.68, -33, 0.5, 0.05),
        (s("raised") - 0.1, s("hello", 4) - 0.02, 150.0, -28.5, 2.0, 0.01),  # swells up to the face, then nothing
        (card + 0.05, data["dur"], 12.22, -31, 0.01, 1.2),
    ]


def decode(path):
    p = subprocess.run([FFMPEG, "-v", "error", "-i", path, "-f", "f32le", "-ar", str(SR), "-ac", "2", "pipe:1"], capture_output=True, check=True)
    return np.frombuffer(p.stdout, dtype=np.float32).reshape(-1, 2).astype(np.float64)


def envelope(x, attack=0.03, release=0.3):
    hop = 480
    rms = np.array([np.sqrt(np.mean(x[i:i + hop] ** 2)) for i in range(0, len(x), hop)])
    out, v = np.zeros_like(rms), 0.0
    up, down = np.exp(-hop / SR / attack), np.exp(-hop / SR / release)
    for i, r in enumerate(rms):
        k = up if r > v else down
        v = k * v + (1 - k) * r
        out[i] = v
    return np.repeat(out, hop)[:len(x)]


def song_bed(n, data, voice):
    song = decode(STEM)
    bed = np.zeros((n, 2))
    for a, b, start, db, fin, fout in music_cues(data):
        i, j = int(max(0, a) * SR), min(n, int(b * SR))
        if j <= i:
            continue
        seg = song[int(start * SR):int(start * SR) + (j - i)].copy()
        if len(seg) < j - i:
            seg = np.pad(seg, ((0, j - i - len(seg)), (0, 0)))
        # hold the burst at its level, evening out the song's own build a little
        ref = np.sqrt(np.mean(seg[: max(SR, len(seg) // 2)] ** 2)) + 1e-9
        rms = envelope(seg.mean(1), 0.6, 1.2) + 1e-9
        ride = np.clip((ref / rms) ** 0.5, 0.6, 1.6)
        seg *= (10 ** (db / 20) / ref) * ride[:, None]
        k = min(len(seg), max(1, int(fin * SR)))
        seg[:k] *= np.linspace(0, 1, k)[:, None]
        k = min(len(seg), max(1, int(fout * SR)))
        seg[-k:] *= np.linspace(1, 0, k)[:, None]
        bed[i:j] += seg
    # step back a little while the narrator is talking
    talking = np.clip(envelope(voice) / 0.07, 0, 1)
    return bed * (1 - 0.42 * talking)[:, None]


def soft(x, knee=0.72):
    over = np.abs(x) > knee
    x[over] = np.sign(x[over]) * (knee + (1 - knee) * np.tanh((np.abs(x[over]) - knee) / (1 - knee)))
    return x


def main(vid, music_on=True):
    out = f"{ROOT}/out/{vid}"
    data = json.load(open(f"{ROOT}/src/data/{vid}.json"))
    cues = json.load(open(f"{out}/cues.json"))
    voice, sr = sf.read(f"{out}/voice.wav", dtype="float32")
    assert sr == SR
    n = int(data["dur"] * SR)
    voice = voice if voice.ndim == 2 else np.stack([voice, voice], 1)
    voice = np.pad(voice, ((0, max(0, n - len(voice))), (0, 0)))[:n].astype(np.float64)

    long, hits = Track(data["dur"]), Track(data["dur"])
    cache, used = {}, 0
    laugh = f"{out}/laugh.wav"
    if os.path.exists(laugh):
        a = decode(laugh)
        # he is still laughing when he speaks again: drop it under the words and let it die away
        t = np.arange(len(a)) / SR
        cache["laugh"] = a * np.interp(t, [0, 2.6, 3.1, 4.4], [1, 1, 0.25, 0.0])[:, None]
    for name, at, gain, pan in cues["sfx"]:
        if name not in cache:
            if name not in SFX:
                raise SystemExit(f"unknown sound effect '{name}'")
            a = SFX[name]()
            cache[name] = a / max(1.0, np.abs(a).max() / 0.9)
        (long if name in LONG else hits).add(cache[name], at, gain * FX_GAIN * TRIM.get(name, 1.0), pan)
        used += 1

    talking = np.clip(envelope(voice.mean(1), 0.02, 0.25) / 0.07, 0, 1)[:, None]
    mix = voice + long.a[:n] * (1 - 0.58 * talking) + hits.a[:n] * (1 - 0.3 * talking)
    if music_on:
        mix = mix + song_bed(n, data, voice.mean(1))
    mix = soft(mix)
    fade = int(0.35 * SR)
    mix[-fade:] *= np.linspace(1, 0, fade)[:, None]

    name = "mix" if music_on else "mix_nomusic"
    pre = f"{out}/{name}_pre.wav"
    sf.write(pre, mix, SR, subtype="FLOAT")
    target = "I=-14:TP=-1.5:LRA=11"
    probe = subprocess.run([FFMPEG, "-hide_banner", "-i", pre, "-af", f"loudnorm={target}:print_format=json", "-f", "null", "-"], capture_output=True, text=True).stderr
    m = json.loads(probe[probe.rindex("{"):probe.rindex("}") + 1])
    two = (f"loudnorm={target}:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
           f":measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    subprocess.run([FFMPEG, "-y", "-v", "error", "-i", pre, "-af", two, "-ar", str(SR), f"{out}/{name}.wav"], check=True)
    os.remove(pre)
    print(f"{out}/{name}.wav  {data['dur']:.1f}s  {used} effects  (input {m['input_i']} LUFS)")


if __name__ == "__main__":
    main(sys.argv[1], "--no-music" not in sys.argv)
