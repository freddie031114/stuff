"""Narration + the reference reel's song + synthesized effects, to -12 LUFS with the narrator well in front.

python audio/mix.py <id> [--no-music]

The song is not part of this repository; MUSIC_TRACK points at a copy of it. The no-music version leaves it out,
so the sound can be added in the app.
"""
import json, os, subprocess, sys
import numpy as np, soundfile as sf
from scipy.signal import butter, lfilter, sosfilt, sosfiltfilt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "audio"))
from synth import SR, SFX, Track

FFMPEG = os.environ.get("FFMPEG") or next((f for f in [os.path.join(ROOT, "..", "bin", "ffmpeg")] if os.path.exists(f)), "ffmpeg")
TRACK = os.environ.get("MUSIC_TRACK", os.path.join(ROOT, "..", "song", "sethron.wav"))
FX_GAIN = 0.42
MUSIC_DB = -3.0  # the whole song, on top of the cue levels
VOICE_DB = 4.0   # the narrator, against the music and effects
LOUDNESS = -12.0  # of the finished mix, LUFS
# how loud each effect sits relative to the others
TRIM = {"growl": 0.85, "howl": 0.8, "rip": 0.8, "crash": 1.0, "laugh": 1.3, "whisper": 2.2, "hum": 0.8, "steps": 1.2, "wind": 0.8,
        "crowd": 0.6, "heartbeat": 1.25, "whoosh": 1.6, "swish": 0.8, "creak": 0.9, "click": 1.4}


# sustained and low sounds step well back under the narrator; sharp hits only a little
LONG = {"growl", "howl", "howl_cut", "hum", "swell", "sub", "heartbeat", "whisper", "sting", "riser", "wind", "murmur", "beam", "boom",
        "shimmer", "bong", "creak", "laugh", "rain", "fire", "frost", "powerdown"}


def music_cues(data):
    """(from, to, seconds into the song, level, fade in, fade out). Level is dB against the narrator, before ducking.

    The song carries the sections; its drops land on the cut, the vow and the end card. Silences are deliberate.
    Drops of the song: 24.88, 52.80, 80.74 and 117.88 seconds; its first bass comes in at 12.46."""
    w = data["words"]
    line = lambda i: [x for x in w if x["id"] == i]
    s = lambda i, k=0: line(i)[k]["s"]
    e = lambda i, k=-1: line(i)[k]["e"]
    kitchen = s("k1") - 0.35
    bass = s("k4") - 0.3                     # "You know what he is": the bass walks in under it
    born = s("b1") - 0.45
    snip = s("b6", 2) + 0.05                 # "So I cut": the second drop
    gone = e("b6") + 0.3
    cakes = s("c1") - 0.5
    hungry = s("c10", 3) - 0.05              # "It spent eight years getting hungry": the third drop
    knock = s("n1", 1) - 0.1
    sister = s("n1", 2) - 0.1
    read = s("n3") - 0.35
    before = s("n7") - 0.1                   # the night before, in red
    vow = s("n9") - 0.08                     # "Then I'll be the first one who does": the last drop
    worse = s("q1") - 0.25
    look = s("q2") - 0.2
    window = s("q5", 3) - 0.15
    end = e("q6") + 0.55
    out = [
        (0.0, kitchen, 24.88 - 0.2, -1.0, 0.01, 0.9),                           # the hook and title: straight into a drop
        (kitchen, bass, max(0.0, 12.46 - (bass - kitchen)), -2.5, 1.0, 0.02),   # the morning, soft
        (bass, born, 12.46, -3.0, 0.02, 0.5),
        (born, snip, 52.80 - (snip - born), -2.0, 0.8, 0.01),                   # the storm, building
        (snip, gone, 52.80, -0.5, 0.01, 0.5),                                   # the cut, the crying, the run
        (gone, cakes, 8.0, -6.0, 0.6, 0.6),                                     # "He never came home"
        (cakes, s("c10") - 0.2, 0.3, -2.5, 0.9, 0.5),                           # two cakes
        (s("c10") - 0.1, hungry, 80.74 - (hungry - s("c10") + 0.1), -3.0, 0.3, 0.01),
        (hungry, knock, 80.74, -1.0, 0.01, 0.12),                               # cut dead at the knock
        (sister, read, 0.4, -3.0, 0.8, 0.4),                                    # Nia
        (read, e("n3") + 0.3, 104.4, -3.5, 0.6, 0.5),                           # the note
        (e("n3") + 0.2, before, 3.0, -3.0, 0.6, 0.05),
        (before, s("n8") - 0.2, 117.88 - (vow - before), -2.0, 0.05, 0.3),      # building to the vow
        (s("n8") - 0.2, vow, 117.88 - (vow - s("n8") + 0.2), -5.0, 0.3, 0.01),  # her warning, the song held back
        (vow, worse, 117.88, -0.5, 0.01, 0.35),                                 # the vow
        (look, window, 0.3, -3.0, 1.0, 0.2),                                    # which one
        (window, s("q6") - 0.25, 104.4, -2.5, 0.3, 0.3),                        # the window
        (end - 0.05, data["dur"], 117.83, 2.0, 0.01, 1.0),                      # the drop on the end card
    ]
    return [c for c in out if c[1] > c[0] + 0.05]


PHONE = butter(2, 150, "highpass", fs=SR, output="sos")


def loudness(x):
    """Level in dB as a phone speaker gives it: no deep bass, ears' weighting (BS.1770), silences not counted."""
    y = x if x.ndim == 2 else x[:, None]
    y = sosfilt(PHONE, y, axis=0)
    y = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585], y, axis=0)
    y = lfilter([1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621], y, axis=0)
    p = (y ** 2).mean(1)
    hop = SR // 10
    blocks = np.array([p[i:i + hop].mean() for i in range(0, max(1, len(p) - hop), hop)])
    blocks = blocks[blocks > blocks.max() * 0.01]
    return 10 * np.log10(blocks.mean() + 1e-12)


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
    song = decode(TRACK)
    bed = np.zeros((n, 2))
    reference = loudness(voice)
    for a, b, start, level, fin, fout in music_cues(data):
        i, j = int(max(0, a) * SR), min(n, int(b * SR))
        if j <= i:
            continue
        seg = song[int(start * SR):int(start * SR) + (j - i)].copy()
        if len(seg) < j - i:
            seg = np.pad(seg, ((0, j - i - len(seg)), (0, 0)))
        seg *= 10 ** ((reference + level + MUSIC_DB - loudness(seg)) / 20)
        k = min(len(seg), max(1, int(fin * SR)))
        seg[:k] *= np.linspace(0, 1, k)[:, None]
        k = min(len(seg), max(1, int(fout * SR)))
        seg[-k:] *= np.linspace(1, 0, k)[:, None]
        bed[i:j] += seg
    # make room for the voice mostly in the middle of the spectrum, so the beat stays audible under it
    # (it starts to duck just before each word, so first syllables are not buried)
    ahead = int(0.08 * SR)
    talking = np.clip(envelope(voice, 0.04, 0.35) / 0.06, 0, 1)
    talking = np.concatenate([talking[ahead:], np.zeros(ahead)])[:, None]
    low = sosfiltfilt(butter(2, 220, "lowpass", fs=SR, output="sos"), bed, axis=0)
    high = sosfiltfilt(butter(2, 4200, "highpass", fs=SR, output="sos"), bed, axis=0)
    mid = bed - low - high
    return low * (1 - 0.35 * talking) + mid * (1 - 0.72 * talking) + high * (1 - 0.45 * talking)


def narration(voice, data):
    """The narrator brought forward: quiet lines lifted towards the rest, presence for phone speakers and gentle
    compression, then VOICE_DB louder than the fitted reading."""
    lines = {}
    for w in data["words"]:
        lines.setdefault(w["id"], []).append(w)
    lines = list(lines.values())
    mono = voice.mean(1)
    level = np.array([loudness(mono[int(max(0, ws[0]["s"] - 0.1) * SR): int((ws[-1]["e"] + 0.25) * SR)]) for ws in lines])
    lift = np.clip(0.7 * (np.median(level) - level), -3.0, 5.0)
    at = np.maximum.accumulate([t for ws in lines for t in (ws[0]["s"] - 0.02, ws[-1]["e"] + 0.02)])
    curve = 10 ** (np.interp(np.arange(len(voice)) / SR, at, np.repeat(lift, 2)) / 20)
    shape = ("highpass=f=80,equalizer=f=3000:t=q:w=1:g=3,acompressor=threshold=0.09:ratio=3:attack=5:release=120:knee=4,"
             "alimiter=limit=0.95:attack=3:release=60:level=false:latency=1")
    raw = (voice * curve[:, None]).astype(np.float32).tobytes()
    p = subprocess.run([FFMPEG, "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "pipe:0", "-af", shape,
                        "-f", "f32le", "-ar", str(SR), "-ac", "2", "pipe:1"], input=raw, capture_output=True, check=True)
    out = np.frombuffer(p.stdout, dtype=np.float32).reshape(-1, 2).astype(np.float64)
    out = np.pad(out, ((0, max(0, len(voice) - len(out))), (0, 0)))[:len(voice)]
    return out * 10 ** ((loudness(mono) + VOICE_DB - loudness(out.mean(1))) / 20)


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
    rest = long.a[:n] * (1 - 0.58 * talking) + hits.a[:n] * (1 - 0.3 * talking)
    if music_on:
        rest = rest + song_bed(n, data, voice.mean(1))
    mix = soft(rest) + narration(voice, data)
    fade = int(0.35 * SR)
    mix[-fade:] *= np.linspace(1, 0, fade)[:, None]

    name = "mix" if music_on else "mix_nomusic"
    pre = f"{out}/{name}_pre.wav"
    sf.write(pre, mix, SR, subtype="FLOAT")
    # one fixed gain to the target with a peak limiter (no riding of the level, so the balance stays as mixed)
    gain = LOUDNESS - measure(pre)[0]
    for _ in range(3):
        af = f"volume={gain:.2f}dB,aresample=192000,alimiter=limit=0.8:attack=4:release=80:level=false:latency=1,aresample={SR}"
        subprocess.run([FFMPEG, "-y", "-v", "error", "-i", pre, "-af", af, "-c:a", "pcm_s16le", f"{out}/{name}.wav"], check=True)
        lufs, peak = measure(f"{out}/{name}.wav")
        if abs(lufs - LOUDNESS) < 0.15:
            break
        gain += LOUDNESS - lufs
    os.remove(pre)
    print(f"{out}/{name}.wav  {data['dur']:.1f}s  {used} effects  {lufs:.1f} LUFS  true peak {peak:.1f} dB")


def measure(path):
    """(integrated loudness in LUFS, true peak in dB)."""
    probe = subprocess.run([FFMPEG, "-hide_banner", "-i", path, "-af", "loudnorm=print_format=json", "-f", "null", "-"], capture_output=True, text=True).stderr
    m = json.loads(probe[probe.rindex("{"):probe.rindex("}") + 1])
    return float(m["input_i"]), float(m["input_tp"])


if __name__ == "__main__":
    main(sys.argv[1], "--no-music" not in sys.argv)
