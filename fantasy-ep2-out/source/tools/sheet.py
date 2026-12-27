"""Contact sheets of the shot stills, labelled with shot number and time.
python tools/sheet.py <id> [per_sheet] [frames,comma,separated]"""
import glob
import json
import os
import sys

from PIL import Image, ImageDraw

vid = sys.argv[1]
per = int(sys.argv[2]) if len(sys.argv) > 2 else 12
cues = json.load(open(f"out/{vid}/cues.json"))
shots = cues["shots"]
paths = sorted(glob.glob(f"out/{vid}/stills/*.jpg"))
if len(sys.argv) > 3:
    paths = [f"out/{vid}/stills/{int(f):04d}.jpg" for f in sys.argv[3].split(",")]
cols = 6
w, h = 270, 480
os.makedirs(f"out/{vid}/sheets", exist_ok=True)
for n in range(0, len(paths), per):
    group = paths[n:n + per]
    sheet = Image.new("RGB", (cols * w, ((len(group) + cols - 1) // cols) * h), (255, 0, 255))
    for k, p in enumerate(group):
        frame = int(os.path.basename(p)[:-4])
        shot = max(i for i, s in enumerate(shots) if s <= frame / 30)
        im = Image.open(p).convert("RGB").resize((w, h))
        d = ImageDraw.Draw(im)
        d.rectangle([0, 0, 92, 16], fill=(0, 0, 0))
        d.text((3, 3), f"#{shot} {frame / 30:.1f}s", fill=(255, 255, 0))
        sheet.paste(im, ((k % cols) * w, (k // cols) * h))
    out = f"out/{vid}/sheets/{n // per:02d}.jpg"
    sheet.save(out, quality=86)
    print(out)
