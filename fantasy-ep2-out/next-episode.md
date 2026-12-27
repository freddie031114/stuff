# Notes for the next episode

## What was said

Episode 1, in order: the rough draft's voices were "pretty bad and unemotive" and the music was hard to hear; the next
mix had "music too loud"; the one after, "voice is too quiet". Then: "voice is still a bit unnatural at times" (and
remember the volume of everything). The episode 2 voice sample (option A for Wren) was approved.

**Do not start part 3 until asked.** Episodes should be made quickly and efficiently.

## Voices: what worked for episode 2

- Voices first, then the picture is timed to them. Nothing is stretched.
- One "read" per group of sentences that belong together (`audio/ep2_jobs.py`), gentle acting directions.
- Cast (Qwen3-TTS 1.7B): Milo is the preset "aiden", Soren "ryan"; Wren is a designed voice (option A in the sample)
  cloned with the Base model; Nia is designed, then cloned; the voice at the window is "aiden" with an eerie direction.
  Only synthetic voices are cloned.
- `audio/assemble.py` picks takes, finds each word, sets the pauses and levels, and writes the timings.

## Volume: keep this balance (`audio/mix.py`)

| what | setting |
|---|---|
| whole mix | -12 LUFS, true peak about -1.8 dB, one fixed gain and a limiter |
| narrator | quiet lines lifted 70% of the way to the median, high-pass 80 Hz, +3 dB at 3 kHz, 3:1 compression, `VOICE_DB = 4` |
| song | `MUSIC_DB = -3` on top of the levels in `music_cues()` |
| song ducking under speech | bass -4 dB, mids -11 dB, highs -5 dB, starting 80 ms before each word |
| effects | `FX_GAIN = 0.42` |

## Picture: lessons

- Look at a still of every shot before the full render (`node tools/stills.mjs <id> auto 0.25`, then
  `python tools/sheet.py <id>` for contact sheets).
- For a talking head use `portrait()` (it follows where the face is looking); a hand-placed camera near a big head
  shows hair and ears.
- Full renders and new voice batches go to the Colab GPU, not this computer. Stills checks can stay local.
- Keep the video bitrate near 4.4 Mb/s for anything over 2:20, or the file passes 95 MB.
