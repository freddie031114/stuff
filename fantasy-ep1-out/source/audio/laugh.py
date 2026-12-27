"""The Lantern Man's laugh: his own designed voice laughing, dropped a little lower, in a stone hall.

python audio/laugh.py <id>   ->  out/<id>/laugh.wav   (mix.py uses it for the "laugh" cue)
Takes come from  voice_gen.py <id> --only chuckle:L --takes 4 ; of all of them, the stretch with the most "ha"s
that fits the shot wins.
"""
import glob, os, sys
import numpy as np, soundfile as sf, librosa, torchaudio

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "audio"))
import tts

vid = sys.argv[1]
bundle = torchaudio.pipelines.WAV2VEC2_ASR_BASE_960H
tts._models.update(asr=bundle.get_model().eval(), labels=bundle.get_labels())
LENGTH = 3.6  # seconds: what the shot has room for
takes = []
for path in sorted(glob.glob(f"{ROOT}/out/{vid}/qtakes/chuckle_L_*.wav")):
    wav = librosa.load(path, sr=tts.SR)[0]
    env = librosa.feature.rms(y=wav, frame_length=2048, hop_length=480)[0]
    env = env / (env.max() + 1e-9)
    onsets = np.where((env[1:] > 0.2) & (env[:-1] <= 0.2))[0] + 1
    # the liveliest stretch: it starts on a burst and a recogniser hears the most "ha"s in it
    for at in onsets:
        a = max(0, at * 480 - int(0.03 * tts.SR))
        part = wav[a: a + int(LENGTH * tts.SR)]
        if len(part) < 2.0 * tts.SR:
            continue
        inside = int(np.sum((onsets >= at) & (onsets < at + LENGTH * 100)))
        fill = float(np.mean(env[at: at + int(LENGTH * 100)] > 0.2))
        heard = tts.heard(tts.log_probs(librosa.resample(part, orig_sr=tts.SR, target_sr=16000)))
        takes.append((min(heard.count("HA"), 10) + 0.3 * min(inside, 10) + 4 * fill, os.path.basename(path), a / tts.SR, part.copy()))
if not takes:
    raise SystemExit("no laugh takes; run voice_gen.py <id> --only chuckle:L first")

score, name, at, wav = max(takes, key=lambda t: t[0])
print(f"{name} from {at:.2f}s, score {score:.1f}")
fade = int(0.25 * tts.SR)
wav[-fade:] *= np.linspace(1, 0, fade)
low = tts.ffilter(wav, tts.SR, f"asetrate={int(tts.SR * 0.9)},aresample={tts.SR},atempo={1 / 0.9:.4f},bass=g=5:f=150,aecho=0.8:0.6:70|130:0.3|0.18")
low = low / (np.abs(low).max() + 1e-9) * 0.75
st = tts.room(low, 2.4, 0.42)
os.makedirs(f"{ROOT}/out/{vid}", exist_ok=True)
sf.write(f"{ROOT}/out/{vid}/laugh.wav", st / max(1.0, np.abs(st).max() / 0.9), tts.SR, subtype="FLOAT")
print("laugh", round(len(st) / tts.SR, 2), "s")
