"""How far the song sits under the narration, while someone speaks and in the gaps (dB).
python tools/balance.py <out-dir> <data.json>"""
import json
import sys

import numpy as np
import soundfile as sf

out, data = sys.argv[1], json.load(open(sys.argv[2]))
mix, sr = sf.read(f"{out}/mix.wav")
dry, _ = sf.read(f"{out}/mix_nomusic.wav")
n = min(len(mix), len(dry))
song = (mix[:n] - dry[:n]).mean(1)
dry = dry[:n].mean(1)
talk = np.zeros(n, bool)
for w in data["words"]:
    talk[int(w["s"] * sr):int(w["e"] * sr)] = True
db = lambda x: 10 * np.log10(np.mean(x ** 2) + 1e-12)
voice = db(dry[talk])
print(f"narration {voice:.1f} dBFS; song under it while speaking {voice - db(song[talk]):.1f} dB, in the gaps {voice - db(song[~talk]):.1f} dB")
