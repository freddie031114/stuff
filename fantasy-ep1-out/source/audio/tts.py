"""Narration: ElevenLabs "Adam" timbre copied locally with Chatterbox (kit method), then pitched per speaker.

python audio/tts.py <id> [--only line_id,line_id]
Each line is one take in Adam's voice at normal speed, checked word for word with wav2vec2 (re-read with a
new seed until right). Quoted speech marked <S>..</S> (Soren) or <L>..</L> (the Lantern Man) is cut out of the
same take and pitched differently, so every voice comes from one consistent reading.
Writes out/<id>/voice.wav (stereo, 48 kHz) and src/data/<id>.json (word times, the clock for everything).
"""
import hashlib, json, os, re, subprocess, sys
import numpy as np, soundfile as sf, librosa, torch, torchaudio
from fractions import Fraction
from scipy.signal import resample_poly, fftconvolve, butter, sosfilt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FFMPEG = os.environ.get("FFMPEG") or next((f for f in [os.path.join(ROOT, "..", "bin", "ffmpeg")] if os.path.exists(f)), "ffmpeg")
SR = 48000
REF = f"{ROOT}/assets/adam_ref.wav"
LEVEL = 0.14  # RMS of the voiced samples (the reel's narrator sits about here)
torch.set_num_threads(int(os.environ.get("TTS_THREADS", "2")))

# How each speaker is made from the take. "speed" plays faster like a tape (pitch follows);
# "pitch" shifts pitch only; "tempo" changes pace only; "verb" adds a dark room.
SPEAKERS = {
    "M": {"speed": None, "pitch": 1.0, "tempo": 1.0, "verb": 0.0, "gain": 1.0},
    "S": {"speed": 1.12, "pitch": 1.0, "tempo": 1.05, "verb": 0.04, "gain": 1.0},
    "L": {"speed": 0.94, "pitch": 0.9, "tempo": 1.04, "verb": 0.22, "gain": 1.12},
}
_models = {}


def models():
    if not _models:
        from chatterbox.tts import ChatterboxTTS
        _models["tts"] = ChatterboxTTS.from_pretrained(device="cpu")
        bundle = torchaudio.pipelines.WAV2VEC2_ASR_BASE_960H
        _models["asr"], _models["labels"] = bundle.get_model().eval(), bundle.get_labels()
        _models["ref"] = embed(librosa.load(REF, sr=16000)[0])
    return _models


def embed(w16):
    e = _models["tts"].ve.embeds_from_wavs([w16], sample_rate=16000).mean(0)
    return e / np.linalg.norm(e)


def letters(word):
    return re.sub(r"[^A-Z']", "", word.upper())


def log_probs(w16):
    with torch.inference_mode():
        em, _ = models()["asr"](torch.from_numpy(w16.astype(np.float32))[None])
    return torch.log_softmax(em, -1)


def heard(lp):
    labels, got, last = models()["labels"], [], 0
    for i in lp[0].argmax(-1).tolist():
        if i != last and i != 0:
            got.append(labels[i])
        last = i
    return "".join(got).replace("|", " ").strip()


def cer(lp, want):
    return cer_text(heard(lp), " ".join(want))


def cer_text(a, b):
    # spacing and apostrophes are spelling, not speech: "EVERY ONES" is a right reading of "EVERYONE'S"
    a, b = re.sub(r"[ ']", "", a), re.sub(r"[ ']", "", b)
    row = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        prev, row[0] = row[0], i
        for j, cb in enumerate(b, 1):
            prev, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, prev + (ca != cb))
    return row[-1] / max(1, len(b))


def align(lp, want, seconds):
    dictionary = {c: i for i, c in enumerate(models()["labels"])}
    ids = [dictionary[c] for c in "|".join(want)]
    path, scores = torchaudio.functional.forced_align(lp, torch.tensor([ids]), blank=0)
    spans = torchaudio.functional.merge_tokens(path[0], scores[0].exp())
    per = seconds / lp.shape[1]
    words, cur = [], []
    for s in spans:
        if s.token == dictionary["|"]:
            words.append(cur); cur = []
        else:
            cur.append(s)
    words.append(cur)
    return [(w[0].start * per, w[-1].end * per) for w in words]


def parse(text):
    """'<L>Come with me,</L> he said' -> [(shown_word, speaker), ...]"""
    out, who = [], "M"
    for tok in re.split(r"(<[SL]>|</[SL]>)", text):
        if tok in ("<S>", "<L>"):
            who = tok[1]
        elif tok in ("</S>", "</L>"):
            who = "M"
        else:
            out += [(w, who) for w in tok.split()]
    return out


def take(vid, text, want, v, seed):
    ref = hashlib.sha1(open(REF, "rb").read()).hexdigest()[:8]
    key = hashlib.sha1(json.dumps([ref, text, v["exaggeration"], v["cfg"], v["temperature"], seed]).encode()).hexdigest()[:16]
    d = f"{ROOT}/out/{vid}/takes"
    os.makedirs(d, exist_ok=True)
    if os.path.exists(f"{d}/{key}.json"):
        meta = json.load(open(f"{d}/{key}.json"))
        meta["cer"] = round(cer_text(meta["heard"], " ".join(want)), 3)
        return sf.read(f"{d}/{key}.wav", dtype="float32")[0], meta
    m = models()
    torch.manual_seed(seed)
    wav = m["tts"].generate(text, audio_prompt_path=None, exaggeration=v["exaggeration"], cfg_weight=v["cfg"],
                            temperature=v["temperature"]).squeeze().numpy()
    w16 = librosa.resample(wav, orig_sr=m["tts"].sr, target_sr=16000)
    lp = log_probs(w16)
    meta = {"cer": round(cer(lp, want), 3), "like": round(float(embed(w16) @ m["ref"]), 3), "text": text, "seed": seed, "heard": heard(lp)}
    sf.write(f"{d}/{key}.wav", wav, m["tts"].sr, subtype="FLOAT")
    json.dump(meta, open(f"{d}/{key}.json", "w"))
    return wav, meta


def best_take(vid, li, text, want, v, extra_seed=0):
    tries = []
    for attempt in range(4):
        wav, meta = take(vid, text, want, v, v["seed"] + extra_seed + li + 1000 * attempt)
        tries.append((wav, meta))
        if meta["cer"] <= 0.07 and meta["like"] >= 0.76:
            break
    wav, meta = min(tries, key=lambda t: (t[1]["cer"] > 0.1, round(t[1]["cer"], 2) - 0.5 * t[1]["like"]))
    flag = "" if meta["cer"] <= 0.1 else f"   <-- heard: {meta['heard']}"
    print(f"  line {li:>2}: {len(tries)} take(s), error {meta['cer']:.2f}, likeness {meta['like']:.2f}  {text}{flag}", flush=True)
    return wav


def ffilter(a, sr, af, channels=1):
    p = subprocess.run([FFMPEG, "-v", "error", "-f", "f32le", "-ar", str(sr), "-ac", str(channels), "-i", "pipe:0", "-af", af,
                        "-f", "f32le", "-ar", str(sr), "-ac", str(channels), "pipe:1"],
                       input=a.astype(np.float32).tobytes(), capture_output=True, check=True)
    return np.frombuffer(p.stdout, dtype=np.float32).copy().reshape((-1, channels) if channels > 1 else (-1,))


def varispeed(a, sr, speed):
    r = Fraction(SR, round(sr * speed))
    return resample_poly(a, r.numerator, r.denominator).astype(np.float32)


def tighten(a, sr, times, max_gap=0.34):
    out, times = a.copy(), [list(t) for t in times]
    for i in range(len(times) - 1, 0, -1):
        gap = times[i][0] - times[i - 1][1]
        if gap <= max_gap:
            continue
        cut = gap - max_gap
        mid = int((times[i - 1][1] + gap / 2) * sr)
        half = int(cut * sr / 2)
        head, tail = out[:mid - half].copy(), out[mid + half:].copy()
        n = min(int(0.008 * sr), len(head), len(tail))
        head[-n:] *= np.linspace(1, 0, n); tail[:n] *= np.linspace(0, 1, n)
        out = np.concatenate([head, tail])
        for t in times[i:]:
            t[0] -= cut; t[1] -= cut
    return out, times


def room(x, size, wet):
    """Stereo reverb from decaying noise (a stone hall)."""
    rng = np.random.default_rng(11)
    t = np.arange(int(size * SR)) / SR
    env = np.exp(-t * (5.5 / size))
    out = np.zeros((len(x) + len(t), 2))
    out[:len(x), 0] += x; out[:len(x), 1] += x
    lp = butter(2, 3800 / (SR / 2), "low", output="sos")
    for c in range(2):
        ir = sosfilt(lp, rng.standard_normal(len(t)) * env)
        ir[:int(0.012 * SR)] = 0
        ir /= np.sqrt(np.sum(ir ** 2)) + 1e-9
        w = fftconvolve(x, ir)
        out[:len(w), c] += w * wet
    return out


def speak(a, sr, who, v):
    """Turn a slice of the take into one speaker's voice. Returns (mono 48k audio, time scale)."""
    s = SPEAKERS[who]
    speed = s["speed"] or v["speed"]
    up = varispeed(a, sr, speed)
    if abs(s["pitch"] - 1) > 1e-3:
        up = ffilter(up, SR, f"asetrate={int(SR * s['pitch'])},aresample={SR},atempo={1 / s['pitch']:.5f}")
    tempo = s["tempo"] * v["tempo"]
    if abs(tempo - 1) > 0.005:
        up = ffilter(up, SR, f"rubberband=tempo={tempo:.4f}:window=standard:transients=mixed:detector=soft")
    if who == "L":
        up = ffilter(up, SR, "bass=g=5:f=140,treble=g=-2:f=5000")
    return up, (len(up) / SR) / (len(a) / sr)


def level(a):
    voiced = a[np.abs(a) > 0.01]
    a = a * (LEVEL / (np.sqrt(np.mean(voiced ** 2)) + 1e-9))
    over = np.abs(a) > 0.85
    a[over] = np.sign(a[over]) * (0.85 + 0.14 * np.tanh((np.abs(a[over]) - 0.85) / 0.14))
    return a


def shown(word):
    w = word.strip('.,!?;:"').strip()
    return w if w == "I" or w.startswith("I'") else w.lower()


def main(vid, only=None):
    story = json.load(open(f"{ROOT}/stories/{vid}.json"))
    v0 = {"speed": 1.3, "tempo": 1.0, "exaggeration": 0.65, "cfg": 0.35, "temperature": 0.7, "seed": 1, **story.get("voice", {})}
    print(vid, flush=True)
    models()["tts"].prepare_conditionals(REF, exaggeration=v0["exaggeration"])
    out = np.zeros((SR * 240, 2), dtype=np.float32)
    words, cursor, total_words = [], 0.15, 0
    lines = story["lines"]
    for li, line in enumerate(lines):
        parsed = parse(line["t"])
        text = " ".join(re.sub(r'^"|"$', "", w) for w, _ in parsed).replace('"', "")
        want = [letters(w) for w, _ in parsed]
        v = {**v0, **{k: line[k] for k in ("exaggeration", "cfg", "temperature", "tempo") if k in line}}
        if only and line["id"] not in only:
            # still needed for timing: use whatever take is cached, or generate
            pass
        # a very short line reads badly alone: "say" is read instead and only its last words are kept
        said_text = line.get("say", text)
        said_want = [letters(w) for w in said_text.split()] if "say" in line else want
        wav = best_take(vid, li, said_text, said_want, v, line.get("seed", 0))
        sr = models()["tts"].sr
        w16 = librosa.resample(wav, orig_sr=sr, target_sr=16000)
        times = align(log_probs(w16), said_want, len(w16) / 16000)
        if "say" in line:
            first = len(said_want) - len(want)
            if first > 0:  # drop everything before the kept words, cutting in the pause between
                cut = (times[first - 1][1] + times[first][0]) / 2
                wav = wav[int(cut * sr):]
                times = [(s - cut, e - cut) for s, e in times[first:]]
        lo = max(0.0, times[0][0] - 0.06)
        hi = min(len(wav) / sr, times[-1][1] + 0.16)
        a = wav[int(lo * sr):int(hi * sr)].copy()
        a, times = tighten(a, sr, [(s - lo, e - lo) for s, e in times])
        fade = int(0.008 * sr)
        a[:fade] *= np.linspace(0, 1, fade); a[-fade:] *= np.linspace(1, 0, fade)
        # split into runs of one speaker, cutting in the middle of the pause between runs
        runs, start = [], 0
        for i in range(1, len(parsed) + 1):
            if i == len(parsed) or parsed[i][1] != parsed[start][1]:
                runs.append((start, i)); start = i
        said = [None] * len(parsed)
        pieces = []  # (audio mono or stereo, offset seconds)
        pos = 0.0
        for k, (i0, i1) in enumerate(runs):
            s0 = 0.0 if k == 0 else (times[i0 - 1][1] + times[i0][0]) / 2
            s1 = len(a) / sr if k == len(runs) - 1 else (times[i1 - 1][1] + times[i1][0]) / 2
            seg = a[int(s0 * sr):int(s1 * sr)].copy()
            f = min(int(0.006 * sr), len(seg) // 4)
            seg[:f] *= np.linspace(0, 1, f); seg[-f:] *= np.linspace(1, 0, f)
            who = parsed[i0][1]
            up, scale = speak(seg, sr, who, v)
            up = level(up) * SPEAKERS[who]["gain"]
            for j in range(i0, i1):
                said[j] = [pos + (times[j][0] - s0) * scale, pos + (times[j][1] - s0) * scale]
            if SPEAKERS[who]["verb"] > 0:
                pieces.append((room(up, 1.9 if who == "L" else 0.8, SPEAKERS[who]["verb"]), pos))
            else:
                pieces.append((np.stack([up, up], 1), pos))
            pos += len(up) / SR
        # "pause": {"word index": seconds} holds after that word
        extra = sorted((int(k), s) for k, s in line.get("pause", {}).items())
        length = pos
        for wi, sec in extra:
            cut = (said[wi][1] + said[wi + 1][0]) / 2
            new_pieces = []
            for p, off in pieces:
                c = int(round((cut - off) * SR))
                if c <= 0:
                    new_pieces.append((p, off + sec))
                elif c >= len(p):
                    new_pieces.append((p, off))
                else:
                    head, tail = p[:c].copy(), p[c:].copy()
                    f = min(int(0.008 * SR), len(head), len(tail))
                    head[-f:] *= np.linspace(1, 0, f)[:, None]; tail[:f] *= np.linspace(0, 1, f)[:, None]
                    new_pieces.append((head, off)); new_pieces.append((tail, off + c / SR + sec))
            pieces = new_pieces
            said = [[s + sec, e + sec] if s >= cut else [s, e] for s, e in said]
            length += sec
        for p, off in pieces:
            i = int((cursor + off) * SR)
            out[i:i + len(p)] += p
        for j, (w, who) in enumerate(parsed):
            words.append({"l": li, "id": line["id"], "w": shown(w), "who": who,
                          "s": round(cursor + said[j][0], 3), "e": round(cursor + max(said[j][1], said[j][0] + 0.07), 3)})
        total_words += len(parsed)
        cursor = cursor + length + line.get("gap", 0.3)

    dur = round(cursor + 0.3, 3)
    os.makedirs(f"{ROOT}/out/{vid}", exist_ok=True)
    sf.write(f"{ROOT}/out/{vid}/voice.wav", out[:int(dur * SR)], SR)
    json.dump({"dur": dur, "words": words}, open(f"{ROOT}/src/data/{vid}.json", "w"), indent=0)
    talk = sum(w["e"] - w["s"] for w in words)
    print(f"{vid}: {dur:.1f}s, {total_words} words, {total_words / max(talk, 1):.2f} words/s while speaking", flush=True)


if __name__ == "__main__":
    only = None
    if "--only" in sys.argv:
        only = sys.argv[sys.argv.index("--only") + 1].split(",")
    main(sys.argv[1], only)
