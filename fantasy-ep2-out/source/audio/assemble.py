"""Episode 2 narration: pick the best take of every read, find each word in it, lay the reads on the
timeline with the story's pauses, and write out/ep2/voice.wav + src/data/ep2.json. The picture is timed to
these voices, so nothing is stretched.      (from ep2/)  ../.venv/bin/python audio/assemble.py
"""
import json
import os
import sys

import librosa
import numpy as np
import soundfile as sf
import torchaudio
from scipy.signal import resample_poly

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "audio"))
import tts  # noqa: E402  (word alignment, reverb and the ffmpeg filters)
from check_takes import measure  # noqa: E402  (also points torch at the local speech model)

SR, LEVEL = 48000, 0.14
HELLO_FX = f"asetrate={int(SR * 0.92)},aresample={SR},atempo={1 / 0.92:.5f},lowpass=f=9000,bass=g=4:f=150"
PACE = {"M": 2.7, "W": 2.5, "N": 2.6, "S": 2.3, "L": 1.9}  # words a second that sound natural here
PITCH = {"M": 122, "W": 172, "L": 135}  # where each voice sat in the takes the listener passed
CHILD = 285  # the designed child voice comes out far higher than a nine-year-old speaks
# silence between one read ending and the next starting, by the first line of the next read
GAP = {
    "k1": 2.35, "k3": 0.5, "k4": 0.55, "k5": 0.6, "b1": 0.95, "b3": 0.45, "b4": 0.45, "b6": 0.5, "b7": 0.6,
    "c1": 1.15, "c2": 0.85, "c3": 0.65, "c4": 0.4, "c6": 0.6, "c7": 0.8, "c8": 0.65, "c9": 0.65, "c10": 0.5,
    "n1": 0.95, "n2": 0.4, "n3": 0.55, "n4": 0.6, "n5": 0.4, "n7": 0.6, "n8": 0.5, "n9": 0.65,
    "q1": 1.05, "q2": 0.55, "q3": 0.65, "q4": 0.6, "q5": 0.85, "q6": 0.95,
}
# at least this long between two lines that were read in one take
INSIDE = {"r2": 0.4, "r3": 0.45, "r4": 0.4, "k2": 0.45, "b2": 0.55, "b5": 0.55, "b8": 0.85, "c5": 0.6, "n6": 0.4}
SOFT = {"c2": 0.8, "c6": 0.85, "c8": 0.85, "c7": 0.85, "q2": 0.85, "q3": 0.85, "q4": 0.85, "q5": 0.8, "c10": 0.9, "n3": 0.9}


def score(take, text, who):
    m = measure(take, text)
    words = len(text.split())
    off = abs(m["wps"] - PACE[who]) / PACE[who] if words >= 4 else max(0.0, m["speech"] - words * 0.75)
    if who in PITCH and m["f0"]:
        off += 0.8 * abs(np.log2(m["f0"] / PITCH[who]))
    return m["cer"] * 8 + off + max(0.0, m["gap"] - 1.1) - min(m["lively"], 4.0) * 0.05, m


def fades(x, n=384):
    n = min(n, len(x) // 2)
    x[:n] *= np.linspace(0, 1, n)
    x[-n:] *= np.linspace(1, 0, n)
    return x


def load(path):
    a, sr = sf.read(path, dtype="float32")
    a = a.mean(1) if a.ndim > 1 else a
    a = resample_poly(a, SR, sr).astype(np.float32)
    voiced = librosa.effects.split(a, top_db=40, frame_length=2048, hop_length=480)
    lo, hi = max(0, voiced[0][0] - int(0.04 * SR)), min(len(a), voiced[-1][1] + int(0.09 * SR))
    return fades(a[lo:hi].copy())


def rms(x):
    frames = librosa.util.frame(x, frame_length=960, hop_length=480)
    p = np.sqrt((frames ** 2).mean(0))
    loud = p[p > p.max() * 0.12]
    return float(np.sqrt((loud ** 2).mean()))


def main():
    story = json.load(open(f"{ROOT}/stories/ep2.json"))
    reads = json.load(open(f"{ROOT}/out/ep2/takes/reads.json"))
    lines = {l["id"]: l for l in story["lines"]}
    index = {l["id"]: i for i, l in enumerate(story["lines"])}
    order = sorted(reads.items(), key=lambda kv: index[kv[1]["ids"][0]])
    bundle = torchaudio.pipelines.WAV2VEC2_ASR_BASE_960H
    tts._models.update(asr=bundle.get_model().eval(), labels=bundle.get_labels())

    out = np.zeros((SR * 240, 2), dtype=np.float32)
    words, cursor, report = [], 0.12, []
    for name, r in order:
        ids = r["ids"]
        who = lines[ids[0]]["who"]
        text = " ".join(lines[i]["t"] for i in ids)
        takes = [t for t in r["takes"] if os.path.exists(f"{ROOT}/{t}")]
        assert takes, f"no take for {name}"
        scored = sorted((score(f"{ROOT}/{t}", text, who) + (t,) for t in takes), key=lambda s: s[0])
        if r.get("approved"):
            scored = [s for s in scored if s[2] == r["takes"][0]]
        _, m, take = scored[0]
        report.append(f"{name:5} {os.path.basename(take):18} cer {m['cer']:.3f} wps {m['wps']:.2f} f0 {m['f0']:.0f} of {len(takes)}"
                      + ("" if m["cer"] < 0.02 else f"  heard: {m['heard']}"))

        a = load(f"{ROOT}/{take}")
        if who == "N" and m["f0"] > CHILD:
            # lower the pitch but keep the small mouth, so she still sounds nine
            b = tts.ffilter(a, SR, f"rubberband=pitch={CHILD / m['f0']:.4f}:formant=preserved:pitchq=quality")
            a = b[:len(a)] if len(b) >= len(a) else np.pad(b, (0, len(a) - len(b)))
        toks, owner = [], []
        for i in ids:
            for w in lines[i]["t"].split():
                toks.append(w)
                owner.append(i)
        w16 = librosa.resample(a, orig_sr=SR, target_sr=16000)
        times = [list(t) for t in tts.align(tts.log_probs(w16), [tts.letters(w) for w in toks], len(w16) / 16000)]
        # no hole longer than a second inside a take
        a, times = tts.tighten(a, SR, times, max_gap=1.0)
        # the story's pauses between lines that share a take
        for k in range(len(toks) - 1, 0, -1):
            if owner[k] != owner[k - 1] and owner[k] in INSIDE:
                need = INSIDE[owner[k]] - (times[k][0] - times[k - 1][1])
                if need > 0.01:
                    cut = int((times[k - 1][1] + times[k][0]) / 2 * SR)
                    head, tail = a[:cut].copy(), a[cut:].copy()
                    n = min(384, len(head), len(tail))
                    head[-n:] *= np.linspace(1, 0, n)
                    tail[:n] *= np.linspace(0, 1, n)
                    a = np.concatenate([head, np.zeros(int(need * SR), dtype=np.float32), tail])
                    for t in times[k:]:
                        t[0] += need
                        t[1] += need
        # each line at its own level, changing only in the gaps
        points, gains = [], []
        for i in ids:
            mine = [k for k, o in enumerate(owner) if o == i]
            lo, hi = int(max(0, times[mine[0]][0] - 0.03) * SR), int((times[mine[-1]][1] + 0.08) * SR)
            g = LEVEL * SOFT.get(i, 1.0) / max(1e-4, rms(a[lo:hi]))
            points += [lo / SR, hi / SR]
            gains += [g, g]
        a = (a * np.interp(np.arange(len(a)) / SR, points, gains)).astype(np.float32)

        if who == "L":
            b = tts.ffilter(a, SR, HELLO_FX)
            a = b[:len(a)] if len(b) >= len(a) else np.pad(b, (0, len(a) - len(b)))
            st = tts.room(a, 2.4, 0.18)
        elif who == "S":
            st = tts.room(a, 1.1, 0.09)
        else:
            st = np.stack([a, a], 1)

        if words:
            cursor += GAP.get(ids[0], 0.45)
        at = cursor - times[0][0]
        i0 = max(0, int(at * SR))
        out[i0:i0 + len(st)] += st.astype(np.float32)
        for k, w in enumerate(toks):
            words.append({"l": index[owner[k]], "id": owner[k], "w": tts.shown(w), "who": lines[owner[k]]["who"],
                          "s": round(i0 / SR + times[k][0], 3), "e": round(i0 / SR + times[k][1], 3)})
        cursor = words[-1]["e"]

    dur = round(cursor + 3.3, 3)
    peak = float(np.abs(out).max())
    if peak > 0.98:
        out *= 0.98 / peak
    os.makedirs(f"{ROOT}/out/ep2", exist_ok=True)
    sf.write(f"{ROOT}/out/ep2/voice.wav", out[:int(dur * SR)], SR, subtype="FLOAT")
    json.dump({"dur": dur, "words": words}, open(f"{ROOT}/src/data/ep2.json", "w"), indent=0)
    print("\n".join(report))
    print(f"ep2: {dur:.1f} s, {len(words)} words, peak {peak:.2f}")


if __name__ == "__main__":
    main()
