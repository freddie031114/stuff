"""Choose Nia's reference voice from the designed candidates: it must say the words, and the
highest, liveliest voice is the one that sounds like a nine-year-old."""
import json
import shutil

from check_takes import measure

jobs = [j for j in json.load(open("out/ep2/takes/jobs.json")) if j["kind"] == "design"]
scored = []
for j in jobs:
    m = measure(j["out"], j["text"])
    print(j["out"], m["f0"], m["lively"], m["wps"], m["cer"], flush=True)
    child = min(m["f0"], 330) - abs(m["wps"] - 2.8) * 15 - m["cer"] * 600
    scored.append((child, j["out"]))
best = max(scored)[1]
shutil.copy(best, "out/ep2/takes/ref_nia.wav")
print("nia:", best)
