"""Pick the best Qwen take of every part and lay it onto the word times the picture was rendered with.

python audio/voice_fit.py <id> [--report]
Reads src/data/<id>.json (the clock: word times and speakers) and out/<id>/qtakes/*.wav, writes out/<id>/voice.wav.
Each word is placed where the caption shows it, so a new voice needs no new picture. Words are stretched with
WSOLA (pitch kept); pauses are cut or added as silence. --report only lists the chosen takes and their pace.
"""
import glob, hashlib, json, os, sys

import librosa, numpy as np, soundfile as sf, torch, torchaudio
from scipy.signal import correlate, butter, sosfilt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.append(os.path.join(ROOT, "audio"))
import tts  # noqa: E402  (word alignment, speech check, reverb and the ffmpeg filters)
from voice_cast import parts  # noqa: E402

SR = 48000
LEVEL = 0.14
# relative loudness in dB, so shouts stay louder than whispers
GAIN = {("what", "S"): 2.5, ("why", "S"): 1.5, ("stay", "S"): 0.5, ("up1", "M"): 0.5, ("up2", "M"): 0.5, ("ninth", "M"): 0.5,
        ("under", "M"): -1.5, ("lights", "M"): -1.0, ("knelt", "M"): -1.0, ("never", "M"): -1.0, ("took", "M"): -1.0,
        ("woke", "M"): -1.0, ("come", "L"): -0.5, ("hello", "L"): 1.0}


def speech_models():
    bundle = torchaudio.pipelines.WAV2VEC2_ASR_BASE_960H
    tts._models.update(asr=bundle.get_model().eval(), labels=bundle.get_labels())


def analyse(path, said):
    """Word times, spelling error, pitch spread and loudness range of one take (cached next to it)."""
    cache = path[:-4] + ".json"
    key = hashlib.sha1((said + str(os.path.getsize(path))).encode()).hexdigest()[:12]
    if os.path.exists(cache):
        m = json.load(open(cache))
        if m.get("key") == key:
            return m
    y = librosa.load(path, sr=16000)[0]
    lp = tts.log_probs(y)
    want = [tts.letters(w) for w in said.replace("-", " ").split()]
    want = [w for w in want if w]
    heard = tts.heard(lp)
    times = tts.align(lp, want, len(y) / 16000)
    f0, voiced, _ = librosa.pyin(y, fmin=60, fmax=520, sr=16000, frame_length=1024, hop_length=256)
    f = f0[voiced & ~np.isnan(f0)]
    spread = float(np.std(12 * np.log2(f / np.median(f)))) if len(f) > 5 else 0.0
    rms = librosa.feature.rms(y=y, frame_length=1024, hop_length=256)[0]
    db = 20 * np.log10(rms[rms > 0.01] + 1e-9)
    dyn = float(np.percentile(db, 95) - np.percentile(db, 20)) if len(db) > 5 else 0.0
    m = {"key": key, "heard": heard, "cer": round(tts.cer_text(heard, " ".join(want)), 3), "times": times,
         "f0": float(np.median(f)) if len(f) else 0.0, "spread": round(spread, 2), "dyn": round(dyn, 1), "dur": len(y) / 16000}
    json.dump(m, open(cache, "w"))
    return m


def runs_of(words, who):
    """Consecutive words of one speaker within a line, as lists of indices."""
    out = []
    for i, w in enumerate(words):
        if w["who"] != who:
            continue
        if out and out[-1][-1] == i - 1:
            out[-1].append(i)
        else:
            out.append([i])
    return out


# takes picked over the score because a speech recogniser understood them better once fitted
PICK = {("empty", "M"): 101, ("won", "M"): 200, ("hello", "L"): 100, ("up1", "M"): 202}


def quiet(x, a, b):
    """The quietest instant of x (48 kHz) between a and b seconds: where to cut between two words."""
    i, j = max(0, int(a * SR)), min(len(x), int(b * SR))
    hop = SR // 200
    if j - i <= hop * 2:
        return (a + b) / 2
    e = [np.mean(x[k:k + hop * 2] ** 2) for k in range(i, j - hop * 2, hop)]
    return (i + int(np.argmin(e)) * hop + hop) / SR


def dips(x, a, b):
    """Is there a real break in x between seconds a and b, or do the two words run into each other?"""
    def levels(a, b):
        part = x[max(0, int(a * SR)): int(b * SR)]
        return [np.sqrt(np.mean(part[k:k + SR // 100] ** 2)) for k in range(0, max(1, len(part) - SR // 100), SR // 200)]
    return min(levels(a - 0.03, b + 0.03)) < 0.2 * np.percentile(levels(a - 0.3, b + 0.3), 90)


def widen(spans):
    """A recogniser's word spans are tight: they start late and stop before the sound has died. Open them up."""
    out = []
    for i, (a, b) in enumerate(spans):
        a2 = max(out[-1][1] if out else 0.0, a - 0.03)
        nxt = spans[i + 1][0] - 0.03 if i + 1 < len(spans) else b + 0.09
        out.append((a2, max(a2 + 0.04, min(b + 0.09, nxt))))
    return out


def pace(words, times, run):
    """New speech length over the old one for a run of words (1 = same pace)."""
    old = words[run[-1]]["e"] - words[run[0]]["s"]
    new = times[run[-1]][1] - times[run[0]][0]
    return new / max(old, 0.1)


def score(m, words, runs, offset):
    times = widen(m["times"])[offset:]
    ratios = [pace(words, times, r) for r in runs]
    stretch = max(abs(np.log(max(r, 0.05))) for r in ratios)
    bad = m["cer"] > 0.12
    # right words first, then a pace that needs little stretching, then a lively reading
    return 10 * bad + 8 * m["cer"] + 3 * max(0.0, stretch - 0.12) + 0.8 * stretch - 0.07 * min(m["spread"], 6) - 0.012 * min(m["dyn"], 22), ratios


def wsola(x, anchors_out, anchors_src, n_out, frame=1440, hop=360, tol=600):
    """Time-warp x so that the source instant anchors_src[i] sounds at output instant anchors_out[i] (samples)."""
    x = np.concatenate([x, np.zeros(frame + tol, x.dtype)])
    out, norm = np.zeros(n_out + frame), np.zeros(n_out + frame)
    w = np.hanning(frame)
    prev = None
    for k in range(0, n_out, hop):
        tau = int(np.interp(k + frame / 2, anchors_out, anchors_src) - frame / 2)
        tau = min(max(tau, 0), len(x) - frame - tol)
        pos = tau
        if prev is not None and prev + hop + frame <= len(x):
            want = x[prev + hop:prev + hop + frame]
            lo = max(0, tau - tol)
            area = x[lo:tau + tol + frame]
            c = correlate(area, want, mode="valid", method="fft")
            e = np.sqrt(np.maximum(correlate(area ** 2, np.ones(frame), mode="valid", method="fft"), 1e-9))
            pos = lo + int(np.argmax(c / e))
        out[k:k + frame] += w * x[pos:pos + frame]
        norm[k:k + frame] += w
        prev = pos
    return (out[:n_out] / np.maximum(norm[:n_out], 1e-3)).astype(np.float32)


def place(src, words, take, offset, run, floor, ceil):
    """Lay one run of a take onto the old word times. floor/ceil bound it (seconds on the output timeline).

    take holds the word times of the whole reading; its word offset+i is the line's word i.
    Returns (start time on the output, mono 48 kHz audio)."""
    times = take[offset:]
    # break where the old timing pauses much longer than the reading does: that pause becomes real silence
    chunks = [[run[0]]]
    for a, b in zip(run, run[1:]):
        if (words[b]["s"] - words[a]["e"]) - (times[b][0] - times[a][1]) > 0.1 and dips(src, times[a][1], times[b][0]):
            chunks.append([])
        chunks[-1].append(b)
    pieces = []
    for n, ch in enumerate(chunks):
        first, last = ch[0], ch[-1]
        lo = floor if n == 0 else words[chunks[n - 1][-1]]["e"] + 0.02
        hi = ceil if n == len(chunks) - 1 else words[chunks[n + 1][0]]["s"] - 0.02
        # the margins around a chunk must not take in the reading's neighbouring words
        k, j = first + offset, last + offset
        src_lo = quiet(src, take[k - 1][1] - 0.04, take[k][0] + 0.04) if k else 0.0
        src_hi = quiet(src, take[j][1] - 0.04, take[j + 1][0] + 0.04) if j + 1 < len(take) else len(src) / SR
        pad_l = max(0.0, min(0.12 if n == 0 else 0.04, words[first]["s"] - lo, times[first][0] - src_lo))
        pad_r = max(0.02, min(0.22, hi - words[last]["e"]))
        out_t, src_t = [words[first]["s"] - pad_l], [times[first][0] - pad_l]
        for j, i in enumerate(ch):
            os_, oe = words[i]["s"], words[i]["e"]
            ns, ne = times[i]
            ns, ne = max(ns, src_lo) if j == 0 else ns, min(ne, src_hi) if j + 1 == len(ch) else ne
            d = max(ne - ns, 0.04)
            limit = words[ch[j + 1]]["s"] - 0.01 if j + 1 < len(ch) else oe + pad_r
            oe = min(max(oe, os_ + d / 1.45), max(limit, os_ + 0.05))  # a word is never crushed or dragged
            oe = max(min(oe, os_ + d / 0.7), os_ + 0.05)
            for o, s in ((os_, ns), (oe, ne)):
                if o > out_t[-1] + 0.005 and s > src_t[-1] + 0.005:
                    out_t.append(o); src_t.append(s)
        tail = min(pad_r, max(0.005, src_hi - src_t[-1]))
        out_t.append(out_t[-1] + tail); src_t.append(src_t[-1] + tail)
        start = out_t[0]
        ao = (np.array(out_t) - start) * SR
        audio = wsola(src, ao, np.array(src_t) * SR, int(ao[-1]))
        f1 = min(int(0.012 * SR), len(audio) // 4)
        f2 = max(1, min(int(min(0.05, max(0.015, tail)) * SR), len(audio) // 3))
        audio[:f1] *= np.linspace(0, 1, f1); audio[-f2:] *= np.linspace(1, 0, f2)
        pieces.append((start, audio))
    return pieces


def voice_of(audio, who, lid):
    """Room and colour per character. Returns stereo."""
    if lid == "hello":
        a = tts.ffilter(audio, SR, f"asetrate={int(SR * 0.92)},aresample={SR},atempo={1 / 0.92:.5f},lowpass=f=9000,bass=g=4:f=150")
        a = a[:len(audio)] if len(a) >= len(audio) else np.pad(a, (0, len(audio) - len(a)))
        return a, 2.4, 0.18
    if who == "L":
        a = tts.ffilter(audio, SR, "bass=g=4:f=140,treble=g=-1:f=5000")
        return a, 1.9, 0.2
    if who == "S":
        return audio, 0.8, 0.035
    return audio, 0, 0.0


def main(vid, report=False):
    story = json.load(open(f"{ROOT}/stories/{vid}.json"))
    data = json.load(open(f"{ROOT}/src/data/{vid}.json"))
    speech_models()
    lines = {}
    clock = [dict(w, s=a, e=b) for w, (a, b) in zip(data["words"], widen([(w["s"], w["e"]) for w in data["words"]]))]
    for w in clock:
        lines.setdefault(w["id"], []).append(w)
    out = np.zeros((int(data["dur"] * SR) + SR * 4, 2), np.float32)
    order = clock
    chosen = []
    for p in parts(story):
        if p["id"] not in lines:        # the laugh is a sound effect (laugh.py), not a line
            continue
        words = lines[p["id"]]
        who = "L" if p["id"] == "hello" else p["who"]
        runs = runs_of(words, who)
        if not runs:
            continue
        said = p["say"]
        n_said = len([w for w in (tts.letters(t) for t in said.replace("-", " ").split()) if w])
        offset = n_said - len(words)
        takes = []
        for path in sorted(glob.glob(f"{ROOT}/out/{vid}/qtakes/{p['id']}_{p['who']}_*.wav")):
            m = analyse(path, said)
            s, ratios = score(m, words, runs, offset)
            takes.append((s, path, m, ratios))
        if not takes:
            raise SystemExit(f"no take for {p['id']} {p['who']}")
        chosen_by_hand = [t for t in takes if t[1].endswith(f"_{PICK.get((p['id'], p['who']))}.wav")]
        s, path, m, ratios = min(chosen_by_hand or takes, key=lambda t: t[0])
        flag = ("  <-- words" if m["cer"] > 0.12 else "") + ("  <-- pace" if max(ratios) > 1.4 or min(ratios) < 0.68 else "")
        chosen.append((p["id"], p["who"], os.path.basename(path), m["cer"], [round(r, 2) for r in ratios], m["spread"], flag, m["heard"]))
        if report:
            continue
        y = librosa.load(path, sr=SR)[0]
        for run in runs:
            i0, i1 = order.index(words[run[0]]), order.index(words[run[-1]])
            floor = order[i0 - 1]["e"] + 0.01 if i0 else 0.0
            ceil = order[i1 + 1]["s"] - 0.01 if i1 + 1 < len(order) else data["dur"]
            if i1 + 1 < len(order) and order[i1 + 1]["id"] != p["id"]:
                ceil = max(ceil, words[run[-1]]["e"] + 0.02)
            pieces = place(y, words, widen(m["times"]), offset, run, floor, ceil)
            voiced = np.concatenate([a[np.abs(a) > 0.01] for _, a in pieces])
            gain = LEVEL * 10 ** (GAIN.get((p["id"], who), 0) / 20) / (np.sqrt(np.mean(voiced ** 2)) + 1e-9)
            for start, a in pieces:
                a = a * gain
                over = np.abs(a) > 0.85
                a[over] = np.sign(a[over]) * (0.85 + 0.14 * np.tanh((np.abs(a[over]) - 0.85) / 0.14))
                a, size, wet = voice_of(a.astype(np.float32), who, p["id"])
                stereo = tts.room(a, size, wet) if wet else np.stack([a, a], 1)
                i = max(0, int(start * SR))
                out[i:i + len(stereo)] += stereo[:len(out) - i]
    for c in chosen:
        print(f"{c[0]:9s} {c[1]} {c[2]:22s} err {c[3]:.2f} pace {c[4]} spread {c[5]:.1f}{c[6]}" + (f"  heard: {c[7]}" if c[6] else ""))
    if not report:
        n = int(data["dur"] * SR)
        peak = np.abs(out[:n]).max()
        sf.write(f"{ROOT}/out/{vid}/voice.wav", out[:n] / max(1.0, peak / 0.97), SR)
        print(f"wrote out/{vid}/voice.wav, peak {peak:.2f}")


if __name__ == "__main__":
    main(sys.argv[1], "--report" in sys.argv)
