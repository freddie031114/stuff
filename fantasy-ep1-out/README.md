# SHADOWLESS: episode 1, "The Empty Boy"

A vertical 1080x1920 story video at 30 fps, made entirely in code (Remotion + three.js).

| file | what it is |
|---|---|
| `shadowless-ep1.mp4` | the episode, narration + music + effects, mastered to -12 LUFS, narrator well in front |
| `shadowless-ep1-no-music.mp4` | the same without the song, to add the sound inside the app |
| `shadowless-ep1-motion.jpg` | two frames a second, stamped with the time |
| `script.md` | narration with timings, shot by shot |
| `series-bible.md` | world, characters, season arc, how episode 2 opens |
| `next-episode.md` | feedback on episode 1 and the volume settings to keep |
| `source/` | everything needed to rebuild it |

## Rebuild

```
cd source
npm install
pip install qwen-tts                          # best in its own environment (torch, transformers)
python audio/voice_gen.py ep1 --takes 3       # Qwen3-TTS takes of every line, on the CPU
python audio/voice_gen.py ep1 --only chuckle:L --takes 4
python audio/voice_fit.py ep1                 # best take of each line, laid onto the picture's word times
node tools/cues.mjs ep1
node tools/frames.mjs ep1                     # CPU renderer by default; GL=angle-egl uses a GPU, OUT= writes elsewhere
python audio/laugh.py ep1
MUSIC_TRACK=/path/to/song.wav python audio/mix.py ep1
python audio/mix.py ep1 --no-music
tools/encode.sh ep1                           # or VIDEO=silent.mp4 tools/encode.sh ep1 for a picture encoded elsewhere
```

`src/data/ep1.json` is the clock: the picture is cut to these word times and the voice is fitted to them, so a new
voice needs no new render.

Voices are [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) 1.7B (Apache-2.0): the preset speakers "aiden" (Milo) and
"ryan" (Soren), and a voice designed from a description for the Lantern Man. No real person's voice is cloned.
The models (about 4.3 GB each) download on first use and need about 11 GB of free memory on a CPU.

The song is not included: "MONTAGEM SETHRON (ALT VERSION ULTRA SLOWED)" by SASORIIXPP, DJ Javi26 and Zhanbxqq, the
one on the reference reel. Platforms may mute a released song; `shadowless-ep1-no-music.mp4` is there for that.
