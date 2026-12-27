"""Stand-in word timings (from the text alone) so shots can be built before the narration exists.
audio/tts.py overwrites src/data/<id>.json with the real ones.   python tools/fake_data.py <id>"""
import json, os, re, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
vid = sys.argv[1]
story = json.load(open(f"{root}/stories/{vid}.json"))
words, cursor = [], 0.15
for li, line in enumerate(story["lines"]):
    who, toks = "M", []
    for tok in re.split(r"(<[SL]>|</[SL]>)", line["t"]):
        if tok in ("<S>", "<L>"):
            who = tok[1]
        elif tok in ("</S>", "</L>"):
            who = "M"
        else:
            toks += [(w, who) for w in tok.split()]
    pauses = {int(k): v for k, v in line.get("pause", {}).items()}
    for i, (w, who) in enumerate(toks):
        shown = w.strip('.,!?;:"')
        shown = shown if shown == "I" or shown.startswith("I'") else shown.lower()
        d = 0.09 + 0.045 * len(shown)
        if who == "L":
            d *= 1.3
        words.append({"l": li, "id": line["id"], "w": shown, "who": who, "s": round(cursor, 3), "e": round(cursor + d, 3)})
        cursor += d + (0.22 if w.rstrip('"').endswith((".", "?", ",")) and i < len(toks) - 1 else 0) + pauses.get(i, 0)
    cursor += line.get("gap", 0.3)
os.makedirs(f"{root}/src/data", exist_ok=True)
json.dump({"dur": round(cursor + 0.3, 3), "words": words}, open(f"{root}/src/data/{vid}.json", "w"), indent=0)
print(vid, "provisional", round(cursor + 0.3, 1), "s", len(words), "words")
