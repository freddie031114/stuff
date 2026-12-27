# SHADOWLESS: episode 2, "The One That Cried"

A vertical 1080x1920 story video at 30 fps (2:39), made entirely in code (Remotion + three.js).

| file | what it is |
|---|---|
| `shadowless-ep2.mp4` | the episode, narration + music + effects, mastered to -12 LUFS, narrator well in front |
| `shadowless-ep2-no-music.mp4` | the same without the song, to add the sound inside the app |
| `shadowless-ep2-motion.jpg` | two frames a second, stamped with the time |
| `script.md` | narration with timings |
| `series-bible.md` | world, characters, the eight-part plan |
| `next-episode.md` | feedback so far and the volume settings to keep |
| `source/` | everything needed to rebuild it |

## Rebuild

```
cd source
npm install
python audio/ep2_jobs.py                                   # every reading, as Qwen3-TTS jobs
qwen-venv/bin/python audio/tts_jobs.py out/ep2/takes/jobs.json design
python audio/pick_nia.py                                   # choose Nia's designed voice
qwen-venv/bin/python audio/tts_jobs.py out/ep2/takes/jobs.json custom
qwen-venv/bin/python audio/tts_jobs.py out/ep2/takes/jobs.json clone
python audio/assemble.py                                   # picks takes, writes voice.wav and src/data/ep2.json
node tools/cues.mjs ep2
node tools/frames.mjs ep2                                  # GL=angle-egl uses a GPU
MUSIC_TRACK=/path/to/song.wav python audio/mix.py ep2
python audio/mix.py ep2 --no-music
MAXRATE=4400k tools/encode.sh ep2                          # this part is long: keeps each file under 95 MB
```

The Qwen3-TTS takes run on a CPU (slowly, about 11 GB of memory) or a GPU. `audio/assemble.py` also expects the
approved sample takes and Wren's voice reference in `out/ep2/sample/`; copies are in `voices/`.

Voices are [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) 1.7B (Apache-2.0): preset speakers "aiden" (Milo, and the
voice at the window) and "ryan" (Soren's note), a designed voice for Wren and one for Nia, each then cloned so it
stays the same person. No real person's voice is cloned.

The song is not included: "MONTAGEM SETHRON (ALT VERSION ULTRA SLOWED)" by SASORIIXPP, DJ Javi26 and Zhanbxqq, the
one on the reference reel. Platforms may mute a released song; `shadowless-ep2-no-music.mp4` is there for that.
