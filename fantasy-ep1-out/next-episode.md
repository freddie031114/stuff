# Notes for the next episode

## What was said about episode 1

In order: the rough draft's voices were "pretty bad and unemotive" and the music was hard to hear; the next mix had
"music too loud"; the one after, "voice is too quiet". On the current version: "voice is still a bit unnatural at
times", and remember the volume of everything for next time.

## Voices: sound more natural

- Make the voices first, then cut the picture to their timing. Episode 1's new voices had to be stretched onto the
  old voice's word times (up to 1.36x faster or 0.72x slower), which is a likely cause of the unnatural moments.
- Send a short voice sample (20 to 30 seconds) before rendering the picture.
- Try gentler acting directions, whole sentences in one read, and less processing on the voice.
- Cast so far (Qwen3-TTS 1.7B, `audio/voice_cast.py`): Milo is the preset "aiden", Soren is "ryan", the Lantern Man
  is designed from a description.

## Volume: keep this balance (`audio/mix.py`)

| what | setting |
|---|---|
| whole mix | -12 LUFS, true peak about -1.8 dB, one fixed gain and a limiter |
| narrator | quiet lines lifted 70% of the way to the median, high-pass 80 Hz, +3 dB at 3 kHz, 3:1 compression, `VOICE_DB = 4` |
| song | `MUSIC_DB = -3` on top of the levels in `music_cues()` |
| song ducking under speech | bass -4 dB, mids -11 dB, highs -5 dB, starting 80 ms before each word |
| effects | `FX_GAIN = 0.42` |

Measured result: the song sits about 18 dB under the narrator while someone speaks and about 11 dB under in the gaps.
With a different song, aim for those two numbers rather than the same settings.
