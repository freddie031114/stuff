# SHADOWLESS: episode 1, "The Empty Boy"

A vertical 1080x1920 story video at 30 fps, made entirely in code (Remotion + three.js).

| file | what it is |
|---|---|
| `shadowless-ep1.mp4` | the episode, narration + music + effects, mastered to -14 LUFS |
| `shadowless-ep1-no-music.mp4` | the same without the song, to add the sound inside the app |
| `shadowless-ep1-motion.jpg` | two frames a second, stamped with the time |
| `script.md` | narration with timings, shot by shot |
| `series-bible.md` | world, characters, season arc, how episode 2 opens |
| `source/` | everything needed to rebuild it |

## Rebuild

```
cd source
npm install
python audio/tts.py ep1        # Chatterbox + torchaudio; needs assets/adam_ref.wav (from the kit)
node tools/cues.mjs ep1
node tools/frames.mjs ep1      # CPU renderer by default; GL=angle-egl uses a GPU, OUT= writes elsewhere
python audio/laugh.py ep1
MUSIC_STEM=/path/to/instrumental.wav python audio/mix.py ep1
python audio/mix.py ep1 --no-music
tools/encode.sh ep1            # or VIDEO=silent.mp4 tools/encode.sh ep1 for a picture encoded elsewhere
```

Not included: the song and the voice reference. The song is "MONTAGEM SETHRON (ALT VERSION ULTRA SLOWED)" by
SASORIIXPP, DJ Javi26 and Zhanbxqq, the one on the reference reel; platforms may mute a released song.
`assets/adam_ref.wav` is the reference clip from the town-reel kit.
