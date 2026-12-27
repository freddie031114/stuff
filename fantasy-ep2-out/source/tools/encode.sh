#!/usr/bin/env bash
# Encode the JPEG frames once, lay both mixes under them, check the result and make the motion sheet:
#   node tools/frames.mjs <id> && tools/encode.sh <id>   ->  out/final/<id>.mp4, <id>-no-music.mp4, <id>-motion.jpg
# VIDEO=silent.mp4 tools/encode.sh <id> uses a picture that was rendered and encoded on another machine
set -e
cd "$(dirname "$0")/.."
FFMPEG="${FFMPEG:-$PWD/../bin/ffmpeg}"
[ -x "$FFMPEG" ] || FFMPEG=ffmpeg
id="$1"; out="out/$id"; mkdir -p out/final
frames="${FRAMES:-$out/frames}"
full="out/final/$id.mp4"; dry="out/final/$id-no-music.mp4"
# Chrome's JPEGs are full-range BT.601; players expect limited-range BT.709
to709="scale=in_range=full:out_range=limited:in_color_matrix=bt601:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv420p"
if [ -n "$VIDEO" ]; then
  # a picture already encoded elsewhere (same settings as below): only add the sound
  "$FFMPEG" -y -v error -i "$VIDEO" -i "$out/mix.wav" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -af apad -shortest -movflags +faststart "$full"
else
  "$FFMPEG" -y -v error -framerate 30 -i "$frames/%04d.jpg" -i "$out/mix.wav" -map 0:v -map 1:a -vf "$to709" \
    -c:v libx264 -preset slow -crf 18 -maxrate "${MAXRATE:-5400k}" -bufsize 10800k -profile:v high \
    -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv \
    -c:a aac -b:a 192k -af apad -shortest -movflags +faststart "$full"
fi
"$FFMPEG" -y -v error -i "$full" -i "$out/mix_nomusic.wav" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -af apad -shortest -movflags +faststart "$dry"
for f in "$full" "$dry"; do
  echo "== $f ($(du -h "$f" | cut -f1))"
  "$FFMPEG" -hide_banner -i "$f" 2>&1 | grep -E "Duration|Stream" || true
  "$FFMPEG" -hide_banner -nostats -i "$f" -vf "blackdetect=d=0.15:pix_th=0.08,freezedetect=n=0.001:d=0.7" -af "silencedetect=n=-45dB:d=0.8,ebur128=peak=true:framelog=quiet" -f null - 2>&1 |
    grep -E "black_start|freeze_start|freeze_duration|silence_start|silence_duration|    I:|    Peak:" || true
done
# two frames a second of the finished file, stamped with the time
dur=$("$FFMPEG" -hide_banner -i "$full" 2>&1 | grep -oE "Duration: [0-9:.]+" | awk '{split($2,a,":"); print int((a[1]*3600+a[2]*60+a[3])*2)+1}')
cols=14; rows=$(( (dur + cols - 1) / cols ))
"$FFMPEG" -y -v error -i "$full" -vf "fps=2,scale=180:320,drawtext=fontfile=public/fonts/Poppins-Bold.ttf:text='%{pts\:flt}':fontsize=17:fontcolor=white:box=1:boxcolor=black@0.65:x=2:y=2,tile=${cols}x${rows}" -frames:v 1 -q:v 3 "out/final/$id-motion.jpg"
ls -l out/final/
