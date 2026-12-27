"""script.md from the story, the word timings and the shot list.   python tools/script_md.py <id> > docs/script.md"""
import json, os, re, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
vid = sys.argv[1]
story = json.load(open(f"{root}/stories/{vid}.json"))
data = json.load(open(f"{root}/src/data/{vid}.json"))
NAMES = {"M": "Milo (narrating)", "S": "Soren (the note)", "L": "The Lantern Man", "W": "Wren", "N": "Nia"}


def clock(t):
    return f"{int(t // 60)}:{t % 60:04.1f}"


print(f"# {story['title']}\n")
print(f"{len(data['words'])} words, {clock(data['dur'])}. Milo narrates; lines marked (in the scene) he says out loud.\n")
print("| time | who | line |\n|---|---|---|")
for line in story["lines"]:
    words = [w for w in data["words"] if w["id"] == line["id"]]
    text = re.sub(r"</?[SL]>", "", line["t"]).replace('"', "'")
    speakers = []
    for w in words:
        if w["who"] not in speakers:
            speakers.append(w["who"])
    who = " / ".join(NAMES[s] for s in speakers)
    if line.get("scene"):
        who = "Milo (in the scene)"
    print(f"| {clock(words[0]['s'])} | {who} | {text} |")
