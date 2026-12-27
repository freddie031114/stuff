"""Read every part of the script with Qwen3-TTS on the CPU, several takes each.

qwen-venv/bin/python audio/voice_gen.py <id> [--takes 3] [--only id:who,id:who] [--seed 100]
Downloads the 1.7B CustomVoice and VoiceDesign models on first use, or set QWEN_CUSTOM and QWEN_DESIGN to
local copies (pip install qwen-tts). Takes go to out/<id>/qtakes/<line>_<who>_<seed>.wav; existing ones are kept.
"""
import gc, glob, json, os, sys, time

import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.append(os.path.join(ROOT, "audio"))
from voice_cast import parts  # noqa: E402

torch.set_num_threads(int(os.environ.get("TTS_THREADS", "4")))
HUB = os.path.join(ROOT, "..", "hf", "hub", "models--Qwen--Qwen3-TTS-12Hz-1.7B-{}", "snapshots", "*")


def arg(name, default):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


def load(kind):
    path = (os.environ.get("QWEN_CUSTOM" if kind == "CustomVoice" else "QWEN_DESIGN")
            or next(iter(glob.glob(HUB.format(kind))), f"Qwen/Qwen3-TTS-12Hz-1.7B-{kind}"))
    return Qwen3TTSModel.from_pretrained(path, device_map="cpu", dtype=torch.float32, attn_implementation="sdpa")


def main(vid):
    out = f"{ROOT}/out/{vid}/qtakes"
    os.makedirs(out, exist_ok=True)
    story = json.load(open(f"{ROOT}/stories/{vid}.json"))
    takes, first = int(arg("--takes", "3")), int(arg("--seed", "100"))
    only = set(arg("--only", "").split(",")) - {""}
    todo = []
    for p in parts(story):
        if only and f"{p['id']}:{p['who']}" not in only:
            continue
        for k in range(takes):
            path = f"{out}/{p['id']}_{p['who']}_{first + k}.wav"
            if not os.path.exists(path):
                todo.append({**p, "path": path, "seed": first + k, "k": k})
    for kind in ("CustomVoice", "VoiceDesign"):
        jobs = [j for j in todo if (j["speaker"] is None) == (kind == "VoiceDesign")]
        if not jobs:
            continue
        model = load(kind)
        # whole rounds first, so there is one take of everything early; similar lengths share a batch
        jobs.sort(key=lambda j: (j["k"], len(j["say"])))
        size = int(arg("--batch", "5"))
        for i in range(0, len(jobs), size):
            batch = jobs[i:i + size]
            torch.manual_seed(batch[0]["seed"] * 1000 + i)
            t0 = time.time()
            kw = {"text": [j["say"] for j in batch], "language": ["English"] * len(batch),
                  "instruct": [j["instruct"] for j in batch], "max_new_tokens": 200}
            if kind == "CustomVoice":
                wavs, sr = model.generate_custom_voice(speaker=[j["speaker"] for j in batch], **kw)
            else:
                wavs, sr = model.generate_voice_design(**kw)
            for j, w in zip(batch, wavs):
                sf.write(j["path"], w, sr)
            audio = sum(len(w) / sr for w in wavs)
            print(f"{kind} {min(i + size, len(jobs))}/{len(jobs)}: {audio:.0f}s of speech in {time.time() - t0:.0f}s", flush=True)
        del model
        gc.collect()
    print("done", flush=True)


if __name__ == "__main__":
    main(sys.argv[1])
