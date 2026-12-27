#!/usr/bin/env bash
# Encode the JPEG frames once, lay the mixes under it, then check the result:
#   node tools/frames.mjs <id> && tools/encode.sh <id>   ->  out/final/<id>.mp4, <id>-no-music.mp4, <id>-motion.jpg
set -e
cd "$(dirname "$0")/.."
PATH="$PWD/.venv/bin:$PWD/.venv/Scripts:$PATH"
id="$1"; out="out/$id"; mkdir -p out/final
full="out/final/$id.mp4"; dry="out/final/$id-no-music.mp4"
# Chrome's JPEGs are full-range BT.601; players expect limited-range BT.709
to709="scale=in_range=full:out_range=limited:in_color_matrix=bt601:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv420p"
ffmpeg -y -v error -framerate 30 -i "$out/frames/%04d.jpg" -i "$out/mix.wav" -map 0:v -map 1:a -vf "$to709" \
  -c:v libx264 -preset slow -crf 18 -maxrate 9500k -bufsize 19000k -profile:v high \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv \
  -c:a aac -b:a 192k -af apad -shortest -movflags +faststart "$full"
ffmpeg -y -v error -i "$full" -i "$out/mix_nomusic.wav" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -af apad -shortest -movflags +faststart "$dry"
for f in "$full" "$dry"; do
  echo "== $f ($(du -h "$f" | cut -f1))"
  ffmpeg -hide_banner -i "$f" 2>&1 | grep -E "Duration|Stream" || true
  ffmpeg -hide_banner -nostats -i "$f" -vf "blackdetect=d=0.15:pix_th=0.08,freezedetect=n=0.001:d=0.7" -af "silencedetect=n=-45dB:d=0.8,ebur128=peak=true:framelog=quiet" -f null - 2>&1 |
    grep -E "black_start|freeze_start|freeze_duration|silence_start|silence_duration|    I:|    Peak:" || true
done
# two frames a second of the finished file, stamped with the time
ffmpeg -y -v error -i "$full" -vf "fps=2,scale=180:320,drawtext=fontfile=public/fonts/Nunito-Black.ttf:text='%{pts\:flt}':fontsize=17:fontcolor=white:box=1:boxcolor=black@0.65:x=2:y=2,tile=12x12" -frames:v 1 -q:v 3 "out/final/$id-motion.jpg"
ls -l out/final/
