"""Every reading episode 2 needs, as Qwen3-TTS jobs.   (from ep2/)  python audio/ep2_jobs.py
A "read" is one take covering one or more script lines, so sentences that belong together are
spoken together. Takes already approved in the voice sample are reused as they are."""
import json
import os

D, S = "out/ep2/takes", "out/ep2/sample"
story = json.load(open("stories/ep2.json"))
TEXT = {l["id"]: l["t"] for l in story["lines"]}

MILO = ("A sixteen-year-old boy quietly telling his own story to someone he trusts. Natural and sincere, relaxed and "
        "conversational, never an announcer. ")
SOREN = "A proud sixteen-year-old boy. Young male voice, natural acting, not a narrator. "
HELLO = ("A young man's voice, calm, soft and eerie, slow, smiling as he speaks. "
         "Friendly on the surface and very unsettling underneath.")
WREN_REF = f"{S}/ref_a2.wav"
WREN_TEXT = ("I kept your old scarf, you know. It still smells of smoke from that winter. Come and sit with me for a "
             "while, and I'll tell you the rest.")
NIA_DESIGN = ("A nine-year-old girl talking to her big brother's best friend at the front door. A small, high, natural "
              "child's voice, quiet and serious, a little upset. Plain conversational English, never cartoonish.")
NIA_TEXT = ("My brother says you are the best climber on our street. He talks about you all the time. Can I come in? "
            "It's really cold out here.")

# (read name, line ids, takes, direction or None for a cloned voice)
MILO_READS = [
    ("r", "r1 r2 r3 r4", 2, "Hushed and serious, sharing something hard to believe, with a clear pause between sentences."),
    ("b3", "b3", 1, "Quietly stunned, working it out."),
    ("c1", "c1", 2, "Careful and quiet, asking his mum, dreading the answer."),
    ("c3", "c3", 1, "Soft and thoughtful, remembering, a little sad."),
    ("c6", "c6", 2, "Very quiet and careful."),
    ("c8", "c8", 2, "Quiet, already suspecting the answer."),
    ("c10", "c10", 2, "Cold dread, low and slow."),
    ("n1", "n1", 1, "Tense at first, then softer."),
    ("n4", "n4", 2, "Upset and confused, refusing to believe it."),
    ("n7", "n7", 1, "Stubborn and determined, a little rueful."),
    ("n9", "n9", 2, "Steady, firm and quiet, a vow."),
    ("q1", "q1", 2, "Uneasy, slowing down."),
    ("q2", "q2", 2, "Small and frightened, vulnerable, asking his mum."),
    ("q3", "q3", 1, "Hushed and tense."),
    ("q5", "q5", 2, "A hushed, horrified whisper."),
]
WREN_READS = [
    ("b45", "b4 b5", 1), ("b6", "b6", 1), ("b78", "b7 b8", 1), ("c2", "c2", 3), ("c45", "c4 c5", 1),
    ("c7", "c7", 3), ("c9", "c9", 1), ("n8", "n8", 2), ("q4", "q4", 2),
]
NIA_READS = [("n2", "n2", 2), ("n56", "n5 n6", 1)]
APPROVED = {  # from the sample the listener passed
    "k12": ("k1 k2", f"{S}/narr1_2.wav"), "k3": ("k3", f"{S}/k3_WA_1.wav"), "k4": ("k4", f"{S}/milo1_1.wav"),
    "k5": ("k5", f"{S}/k5_WA_1.wav"), "b12": ("b1 b2", f"{S}/b1_WA_1.wav"),
}

jobs, reads = [], {}


def read(name, ids, takes, kind, **extra):
    ids = ids.split()
    text = " ".join(TEXT[i] for i in ids)
    outs = []
    for seed in range(1, takes + 1):
        out = f"{D}/{name}_{seed}.wav"
        jobs.append({"kind": kind, "out": out, "text": text, "seed": seed, **extra})
        outs.append(out)
    reads[name] = {"ids": ids, "takes": outs}


for s in (1, 2, 3):
    jobs.append({"kind": "design", "out": f"{D}/ref_nia_{s}.wav", "text": NIA_TEXT, "instruct": NIA_DESIGN, "seed": s})
for name, ids, takes, how in MILO_READS:
    read(name, ids, takes, "custom", speaker="aiden", instruct=MILO + how)
read("n3", "n3", 2, "custom", speaker="ryan", instruct=SOREN + "Reading his own goodbye note, soft and distant, holding back.")
read("q6", "q6", 3, "custom", speaker="aiden", instruct=HELLO)
for name, ids, takes in WREN_READS:
    read(name, ids, takes, "clone", ref=WREN_REF, ref_text=WREN_TEXT)
for name, ids, takes in NIA_READS:
    read(name, ids, takes, "clone", ref=f"{D}/ref_nia.wav", ref_text=NIA_TEXT)
# The big lines first came out hurried: read them again with room to breathe (seeds 4 and up).
RETAKES = {
    "q3": ("She looked at me, for a long time.", {"speaker": "aiden", "instruct": MILO + "Very slow and hushed, as if time has stopped."}),
    "q4": ("I picked up the one... that was crying.", None),
    "n9": ("Then I'll be the first one... who does.", {"speaker": "aiden", "instruct": MILO + "Slow, steady and quiet. A solemn vow, every word meant."}),
    "q6": ("We both cried... Mother.", {"speaker": "aiden", "instruct": HELLO}),
}
for name, (text, custom) in RETAKES.items():
    for seed in (4, 5, 6):
        out = f"{D}/{name}_{seed}.wav"
        kind = {"kind": "custom", **custom} if custom else {"kind": "clone", "ref": WREN_REF, "ref_text": WREN_TEXT}
        jobs.append({"out": out, "text": text, "seed": seed, **kind})
        reads[name]["takes"].append(out)
for name, (ids, path) in APPROVED.items():
    reads[name] = {"ids": ids.split(), "takes": [path], "approved": True}

covered = sorted(i for r in reads.values() for i in r["ids"])
assert covered == sorted(TEXT), set(TEXT) ^ set(covered)
os.makedirs(D, exist_ok=True)
json.dump(jobs, open(f"{D}/jobs.json", "w"), indent=1)
json.dump(reads, open(f"{D}/reads.json", "w"), indent=1)
print(len(jobs), "jobs,", len(reads), "reads")
