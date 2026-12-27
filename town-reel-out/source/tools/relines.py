"""Re-read a few lines and drop each into the old one's time slot, so the rest of the video keeps its timing."""
import json, re, sys, numpy as np, soundfile as sf, librosa
sys.path.insert(0, "audio")
import tts
from faster_whisper import WhisperModel

NEW = {
    0: ("Your bathroom is plugged into a sewer. So why doesn't it stink?", ["your bathroom", "is", "plugged into", "a sewer", "so why", "doesn't it stink"]),
    1: ("Start simple. Dig a hole. Put a seat on it.", ["start simple", "dig", "a hole", "put", "a seat", "on it"]),
    2: ("But then the hole fills up, and the smell comes right back at you.", ["but then", "the hole", "fills up", "and", "the smell", "comes", "right back", "at you"]),
    4: ("Except your brother never puts it down.", ["except", "your", "brother", "never", "puts it", "down"]),
    6: ("But now it's two in the morning, and it's snowing.", ["but now", "it's", "two", "in the", "morning", "and", "it's", "snowing"]),
    8: ("But now the whole city's sewer can breathe into your bathroom.", ["but", "now", "the whole", "city's", "sewer", "can", "breathe", "into", "your", "bathroom"]),
    10: ("Sure, the bowl is clean, but the pipe is still wide open.", ["sure", "the bowl", "is", "clean", "but", "the pipe", "is still", "wide open"]),
    14: ("But when you flush, the rushing water sucks the dip dry, like a straw.", ["but", "when you", "flush", "the rushing", "water", "sucks", "the dip", "dry", "like", "a straw"]),
}
story = json.load(open("stories/toilet.json"))
data = json.load(open("src/data/toilet.json"))
v = {**tts.VOICE, **story["voice"]}
tts.models()["tts"].prepare_conditionals(tts.REF, exaggeration=v["exaggeration"])
asr = WhisperModel("small.en", device="cpu", compute_type="int8")
sr, SR = tts.models()["tts"].sr, tts.SR
voice, _ = sf.read("out/toilet/voice.v1.wav", dtype="float32")
out = voice.copy()
norm = lambda t: re.sub(r"[^a-z ]", "", t.lower().replace("-", " ")).split()
for li, (text, groups) in NEW.items():
    old = [w for w in data["words"] if w["l"] == li]
    nxt = min(w["s"] for w in data["words"] if w["l"] == li + 1)
    assert len(old) == len(groups), li
    want = [tts.letters(w) for w in text.split()]
    t0, span, room = old[0]["s"], old[-1]["e"] - old[0]["s"], nxt - old[0]["s"] - 0.12
    best = None
    for k in range(5):
        wav, meta = tts.take("toilet", text, want, v, v["seed"] + 500 + li + 1000 * k)
        w16 = librosa.resample(wav, orig_sr=sr, target_sr=16000)
        times = tts.align(tts.log_probs(w16), want, len(w16) / 16000)
        lo = max(0, times[0][0] - 0.05)
        a = wav[int(lo * sr):int((times[-1][1] + 0.14) * sr)].copy()
        a, mine = tts.tighten(a, sr, [(s - lo, e - lo) for s, e in times])
        f = int(0.01 * sr); a[:f] *= np.linspace(0, 1, f); a[-f:] *= np.linspace(1, 0, f)
        up = tts.varispeed(a, sr, v["speed"])
        scale0 = (len(up) / SR) / (len(a) / sr)
        natural = (mine[-1][1] - mine[0][0]) * scale0 / v["tempo"]
        # usual pace, nudged toward the old length; never past the next line
        tempo = v["tempo"] * max(float(np.clip(natural / span, 0.93, 1.12)), natural / room)
        up = tts.level(tts.atempo(up, SR, tempo))
        scale = (len(up) / SR) / (len(a) / sr)
        heard = " ".join(s.text for s in asr.transcribe(librosa.resample(up, orig_sr=SR, target_sr=16000), language="en", beam_size=5, condition_on_previous_text=False)[0])
        h, t = norm(heard), norm(text)
        miss = sum(x not in h for x in t)
        rank = (miss, meta["cer"] > 0.1, natural / room > 1.12, meta["cer"] - 0.5 * meta["like"])
        print(f"line {li} try {k}: miss {miss} cer {meta['cer']} like {meta['like']} len/old {natural / span:.2f} | {heard}", flush=True)
        if best is None or rank < best[0]:
            best = (rank, up, [(s * scale, e * scale) for s, e in mine])
        if miss == 0 and meta["cer"] <= 0.08 and meta["like"] >= 0.77 and natural / room <= 1.12:
            break
    _, up, said = best
    start = t0 - said[0][0]
    a0, a1 = int(max(0, t0 - 0.06) * SR), int((nxt - 0.06) * SR)
    out[a0:a1] = 0
    i = int(start * SR)
    if i < a0:
        up, i = up[a0 - i:], a0
    n = min(len(up), a1 - i)
    out[i:i + n] += up[:n]
    j, caps = 0, []
    for g in groups:
        n_words = len(g.split())
        caps.append({"l": li, "w": g, "s": round(start + said[j][0], 3), "e": round(start + max(said[j + n_words - 1][1], said[j][0] + 0.06), 3)})
        j += n_words
    assert j == len(said), li
    at = data["words"].index(old[0])
    data["words"][at:at + len(old)] = caps
    story["lines"][li].update(t=text, captions=groups)
    story["lines"][li].pop("pause", None)
    print(f"  line {li}: spoken {caps[0]['s']}-{caps[-1]['e']} (was {t0}-{old[-1]['e']}, next {nxt})", flush=True)
sf.write("out/toilet/voice.wav", out, SR)
json.dump(data, open("src/data/toilet.json", "w"), indent=0)
json.dump(story, open("stories/toilet.json", "w"), indent=1)
