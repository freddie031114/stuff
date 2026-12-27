"""Run speech jobs through Qwen3-TTS on the CPU, one model per run (each needs most of this machine's memory).

qwen-venv/bin/python audio/tts_jobs.py jobs.json design|custom|clone [--batch N]

A job: {"kind": ..., "out": "x.wav", "text": ..., "seed": 1} plus
  design: "instruct" (the voice and the delivery, in words)
  custom: "speaker" (a preset) and "instruct"
  clone:  "ref" (a wav of the voice) and "ref_text" (what it says)
Existing outputs are kept, so a stopped run can be started again.
"""
import glob, json, os, sys, time

import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HUB = os.path.join(ROOT, "..", "hf", "hub", "models--Qwen--Qwen3-TTS-12Hz-1.7B-{}", "snapshots", "*")
MODELS = {"design": "VoiceDesign", "custom": "CustomVoice", "clone": "Base"}


def main(path, kind):
    jobs = [j for j in json.load(open(path)) if j["kind"] == kind and not os.path.exists(j["out"])]
    if not jobs:
        print("nothing to do", flush=True)
        return
    torch.set_num_threads(int(os.environ.get("TTS_THREADS", "4")))
    size = int(sys.argv[sys.argv.index("--batch") + 1]) if "--batch" in sys.argv else 1
    name = MODELS[kind]
    where = next(iter(glob.glob(HUB.format(name))), f"Qwen/Qwen3-TTS-12Hz-1.7B-{name}")
    model = Qwen3TTSModel.from_pretrained(where, device_map="cpu", dtype=torch.float32, attn_implementation="sdpa")
    prompts = {}
    # jobs that share a reference voice go in the same batches
    jobs.sort(key=lambda j: (j.get("ref", ""), len(j["text"])))
    done = 0
    while done < len(jobs):
        batch = [j for j in jobs[done:done + size] if j.get("ref") == jobs[done].get("ref")]
        torch.manual_seed(batch[0]["seed"])
        t0 = time.time()
        kw = {"text": [j["text"] for j in batch], "language": ["English"] * len(batch), "max_new_tokens": 600}
        if kind == "design":
            wavs, sr = model.generate_voice_design(instruct=[j["instruct"] for j in batch], **kw)
        elif kind == "custom":
            wavs, sr = model.generate_custom_voice(speaker=[j["speaker"] for j in batch], instruct=[j["instruct"] for j in batch], **kw)
        else:
            ref = batch[0]["ref"]
            if ref not in prompts:
                prompts[ref] = model.create_voice_clone_prompt(ref_audio=ref, ref_text=batch[0]["ref_text"])
            wavs, sr = model.generate_voice_clone(voice_clone_prompt=prompts[ref] * len(batch), **kw)
        for j, w in zip(batch, wavs):
            os.makedirs(os.path.dirname(j["out"]), exist_ok=True)
            sf.write(j["out"], w, sr)
        done += len(batch)
        print(f"{name} {done}/{len(jobs)}: {sum(len(w) for w in wavs) / sr:.1f}s of speech in {time.time() - t0:.0f}s", flush=True)
    print("done", flush=True)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
