"""Measure every take that exists for a jobs file: does it say the words, how high and how lively is the voice,
how fast, and are there holes in it.   .venv/bin/python audio/check_takes.py jobs.json [name-filter]
Writes <jobs>.check.json next to the jobs file.
"""
import json, os, re, sys

import librosa
import numpy as np
import torch
import torchaudio

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
torch.hub.set_dir(os.path.join(ROOT, "..", ".torch", "hub"))
torch.set_num_threads(int(os.environ.get("ASR_THREADS", "2")))

NUMBERS = {"41": "FORTY ONE", "5": "FIVE", "8": "EIGHT", "1": "ONE", "2": "TWO"}
_asr = {}


def asr():
    if not _asr:
        bundle = torchaudio.pipelines.WAV2VEC2_ASR_BASE_960H
        _asr["model"], _asr["labels"] = bundle.get_model().eval(), bundle.get_labels()
    return _asr


def letters(text):
    words = [NUMBERS.get(w.strip('.,!?;:"'), w) for w in text.replace("-", " ").split()]
    return " ".join(re.sub(r"[^A-Z' ]", "", w.upper()) for w in words).split()


def heard(w16):
    a = asr()
    with torch.inference_mode():
        lp = torch.log_softmax(a["model"](torch.from_numpy(w16)[None])[0], -1)
    got, last = [], 0
    for i in lp[0].argmax(-1).tolist():
        if i != last and i != 0:
            got.append(a["labels"][i])
        last = i
    return "".join(got).replace("|", " ").strip()


def distance(a, b):
    a, b = re.sub(r"[ ']", "", a), re.sub(r"[ ']", "", b)
    row = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        prev, row[0] = row[0], i
        for j, cb in enumerate(b, 1):
            prev, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, prev + (ca != cb))
    return row[-1] / max(1, len(b))


def measure(path, text):
    w, sr = librosa.load(path, sr=16000)
    w = w.astype(np.float32)
    voiced = librosa.effects.split(w, top_db=38, frame_length=1024, hop_length=256)
    lo, hi = (voiced[0][0], voiced[-1][1]) if len(voiced) else (0, len(w))
    gaps = [(b - a) / sr for a, b in zip([x[1] for x in voiced[:-1]], [x[0] for x in voiced[1:]])]
    f0, flag, _ = librosa.pyin(w, fmin=65, fmax=500, sr=sr, frame_length=1024, hop_length=256)
    f0 = f0[flag & np.isfinite(f0)]
    words = letters(text)
    said = heard(w)
    return {
        "len": round(len(w) / sr, 2),
        "speech": round((hi - lo) / sr, 2),
        "wps": round(len(words) / max(0.2, (hi - lo) / sr), 2),
        "gap": round(max(gaps, default=0.0), 2),
        "f0": round(float(np.median(f0)), 0) if len(f0) else 0,
        "lively": round(float(np.std(12 * np.log2(f0 / np.median(f0)))), 2) if len(f0) else 0,
        "peak": round(float(np.abs(w).max()), 2),
        "cer": round(distance(said, " ".join(words)), 3),
        "heard": said,
    }


def main(path, only=""):
    jobs = json.load(open(path))
    out_path = path.replace(".json", ".check.json")
    done = json.load(open(out_path)) if os.path.exists(out_path) else {}
    for j in jobs:
        name = os.path.basename(j["out"])
        if only and not re.search(only, name):
            continue
        if not os.path.exists(j["out"]):
            continue
        stamp = os.path.getmtime(j["out"])
        if done.get(name, {}).get("stamp") != stamp:
            done[name] = {**measure(j["out"], j["text"]), "stamp": stamp}
        m = done[name]
        print(f"{name:22} {m['len']:5.1f}s wps {m['wps']:4.2f} gap {m['gap']:4.2f} f0 {m['f0']:4.0f} lively {m['lively']:4.1f} "
              f"peak {m['peak']:4.2f} cer {m['cer']:.3f}" + ("" if m["cer"] < 0.02 else f"  heard: {m['heard']}"), flush=True)
    json.dump(done, open(out_path, "w"), indent=1)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "")
