"""Who says each part of a line, and how: the acting directions for the Qwen3-TTS voices.

Milo (narrator) is the preset "aiden", Soren is "ryan", the Lantern Man is designed from a description.
The last line is the Lantern Man speaking in Milo's own voice, which is the twist.
"""
import json, re

MILO = ("A sixteen-year-old boy telling his own story to someone he trusts. Young male voice, emotional and sincere, "
        "natural storytelling, never an announcer. Brisk pace. ")
SOREN = "A proud sixteen-year-old boy. Young male voice, natural acting, not a narrator. "
LANTERN = ("An old man's very deep, gravelly voice. Slow, soft and close to the microphone, almost a whisper, "
           "with cold amusement. Menacing fairy-tale villain. ")
SPEAKERS = {"M": "aiden", "S": "ryan"}

# how Milo sounds on each line
M = {
    "hook": "Hushed excitement, like sharing something unbelievable.",
    "except": "Matter-of-fact at first, then quiet and hurt on the last words.",
    "empty": "Quiet and ashamed, a painful memory.",
    "onekid": "Warm and grateful, then says the name softly, as if it still hurts.",
    "wolf": "Full of childlike awe.",
    "curl": "Tender and cosy, nostalgic.",
    "lost": "Soft and fond.",
    "promised": "A solemn, sincere vow.",
    "train": "Determined and proud, said quickly in one breath.",
    "won": "Rueful and fond. Say it fast and lightly, in one quick breath.",
    "hand": "Warm, remembering happily.",
    "again": "Stubborn and cheerful, out of breath, determined.",
    "fair": "The voice darkens, ominous.",
    "lights": "Hushed and frightened, the last words full of dread.",
    "walked": "Tense and uneasy.",
    "ripped": "Horrified and urgent, rising.",
    "wake": "Grim and scared.",
    "nia": "Shaken and urgent, the words tumbling out fast.",
    "charged": "Fast and intense, then shocked.",
    "knelt": "Low creeping dread.",
    "come": "Low and fearful.",
    "looked": "Dread, holding his breath.",
    "dont": "Pleading through tears, desperate, voice breaking.",
    "never": "Stunned and hurt, close to tears. Quick, without pauses.",
    "took": "Devastated and hollow.",
    "black": "Fearful and horrified.",
    "woke": "A small bittersweet breath of relief.",
    "worst": "Bitter and broken.",
    "grab": "Urgent and desperate.",
    "stay": "Breathless, shocked and intense.",
    "up1": "Strained and defiant, through gritted teeth, in pain. Slowly, each word an effort.",
    "threw2": "Winded and in pain.",
    "up2": "Defiant, breathing hard. Slowly, each word an effort.",
    "ninth": "Exhausted and close to sobbing, then fierce determination at the end.",
    "why": "Soft and moved.",
    "because": "Crying but steady, heartfelt, tender and firm.",
    "brown": "Hopeful, breath catching, tender.",
    "laugh": "Cold dread, quiet.",
    "change": "Confused and deeply unsettled.",
    "raised": "Tense, slow build of suspense.",
    "under": "A horrified, disbelieving whisper.",
}
# Soren's quoted words
S = {
    "lost": "An earnest childhood pact, gentle and close.",
    "comes": "Earnest and certain, warm.",
    "hand": "Cheerful, teasing challenge, said quickly.",
    "what": "Shouting through tears, angry and heartbroken, cruel on purpose, voice cracking.",
    "stay": "Cold and hard, holding back tears, a warning.",
    "why": "Breaking down, sobbing and desperate, voice cracking.",
}
L = {
    "come": "Tempting, gentle and sinister.",
    "change": "Mocking and amused, a dry chuckle in the voice.",
}
# the laugh on its own, used as a sound effect
LAUGH = ("An old man's very deep, gravelly voice laughing: a slow dry chuckle that grows into a cold, open, menacing "
         "villain's laugh. Only laughter, no words.")
HELLO = ("A young man's voice, calm, soft and eerie, slow, smiling as he speaks. "
         "Friendly on the surface and very unsettling underneath.")


def parts(story):
    """Every (line id, speaker) that has to be read, with the text to read and the direction."""
    out = []
    for line in story["lines"]:
        who = "M"
        speakers = []
        for tok in re.split(r"(<[SL]>|</[SL]>)", line["t"]):
            if tok in ("<S>", "<L>"):
                who = tok[1]
            elif tok in ("</S>", "</L>"):
                who = "M"
            elif tok.strip(' "'):
                speakers.append(who)
        text = re.sub(r"</?[SL]>", "", line["t"]).replace('"', "").strip()
        if text.endswith(","):
            text = text[:-1] + "."
        for w in dict.fromkeys(speakers):
            if line["id"] == "hello":
                out.append({"id": "hello", "who": "L", "speaker": "aiden", "text": text, "say": text, "instruct": HELLO})
                continue
            say = line.get("say", text) if w == "M" else text
            if w == "M":
                ins = MILO + M[line["id"]]
            elif w == "S":
                ins = SOREN + S[line["id"]]
            else:
                ins = LANTERN + L[line["id"]]
            out.append({"id": line["id"], "who": w, "speaker": SPEAKERS.get(w), "text": text, "say": say, "instruct": ins})
    chuckle = "Heh, heh, heh. Ha, ha, ha, ha, ha! Ha ha ha."
    out.append({"id": "chuckle", "who": "L", "speaker": None, "text": chuckle, "say": chuckle, "instruct": LAUGH})
    return out


if __name__ == "__main__":
    import sys
    for p in parts(json.load(open(sys.argv[1]))):
        print(p["id"], p["who"], p["speaker"], "|", p["say"], "|", p["instruct"][-60:])
