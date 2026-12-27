"""The Lantern Man's laugh: the narrator's cloned voice laughing, dropped low, in a stone hall.

python audio/laugh.py <id>   ->  out/<id>/laugh.wav   (mix.py uses it for the "laugh" cue)
Several takes are made; the one whose transcript is most clearly laughter and whose rhythm has the most
separate "ha"s wins.
"""
import os, re, sys
import numpy as np, soundfile as sf, librosa, torch

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "audio"))
import tts

vid = sys.argv[1]
m = tts.models()
m["tts"].prepare_conditionals(tts.REF, exaggeration=0.9)
best = None
for seed, text in ((5, "Ha ha ha ha ha ha."), (6, "Heh heh heh. Ha ha ha ha."), (7, "Hah, hah, hah, hah, hah."), (8, "Ha ha ha ha ha ha.")):
    torch.manual_seed(seed)
    wav = m["tts"].generate(text, exaggeration=0.9, cfg_weight=0.3, temperature=0.8).squeeze().numpy()
    sr = m["tts"].sr
    w16 = librosa.resample(wav, orig_sr=sr, target_sr=16000)
    said = tts.heard(tts.log_probs(w16))
    env = librosa.feature.rms(y=wav, frame_length=1024, hop_length=256)[0]
    env = env / (env.max() + 1e-9)
    bursts = int(np.sum((env[1:] > 0.25) & (env[:-1] <= 0.25)))
    ha = len(re.findall(r"HA|HE|AH|EH|HO", said))
    score = min(bursts, 7) + min(ha, 6) - 0.6 * max(0, len(wav) / sr - 3.0)
    print(f"seed {seed}: {len(wav) / sr:.2f}s, {bursts} bursts, heard '{said}', score {score:.1f}", flush=True)
    if best is None or score > best[0]:
        best = (score, wav, sr)

_, wav, sr = best
idx = np.where(np.abs(wav) > 0.015)[0]
wav = wav[max(0, idx[0] - int(0.02 * sr)): min(len(wav), idx[-1] + int(0.1 * sr))]
up = tts.varispeed(wav, sr, 1.0)
up = tts.ffilter(up, tts.SR, f"asetrate={int(tts.SR * 0.74)},aresample={tts.SR},atempo={1 / 0.74 * 0.9:.4f},bass=g=6:f=150,aecho=0.8:0.6:70|130:0.35|0.2")
up = up / (np.abs(up).max() + 1e-9) * 0.75
st = tts.room(up, 2.4, 0.45)
os.makedirs(f"{ROOT}/out/{vid}", exist_ok=True)
sf.write(f"{ROOT}/out/{vid}/laugh.wav", st / max(1.0, np.abs(st).max() / 0.9), tts.SR, subtype="FLOAT")
print("laugh", round(len(st) / tts.SR, 2), "s")
