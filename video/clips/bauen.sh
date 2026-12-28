#!/bin/sh
# Baut einen Reel neu: ./bauen.sh januar | velo   → <arbeit>/fertig/<name>.mp4 und <name>-titelbild.jpg (vorher einmal vorbereiten.sh)
set -e
cd "$(dirname "$0")"; export CLIPS_ARBEIT="${CLIPS_ARBEIT:-$PWD/arbeit}"; export PYTHON="${PYTHON:-python3}" REEL="$1"
case "$REEL" in
  januar) teile="0-60 60-142 142-210 210-245 245-280 280-318 318-402"; mbit=11 ;;
  velo) teile="0-89 89-150 150-200 200-294"; mbit=14 ;;
  *) echo "./bauen.sh januar | velo"; exit 1 ;;
esac
mkdir -p "$CLIPS_ARBEIT/teile" "$CLIPS_ARBEIT/fertig"
node textur.mjs; node musik.mjs "$REEL"; "$PYTHON" "ton_$REEL.py"
printf '%s\n' $teile | xargs -P 4 -I{} sh -c 'v=${1%-*}; "$PYTHON" "$REEL.py" teil "$v" "${1#*-}" "$CLIPS_ARBEIT/teile/$REEL-$v.mp4" > /dev/null' _ {}
for t in $teile; do echo "file '$CLIPS_ARBEIT/teile/$REEL-${t%-*}.mp4'"; done > "$CLIPS_ARBEIT/teile/$REEL.txt"
ffmpeg -v error -y -f concat -safe 0 -i "$CLIPS_ARBEIT/teile/$REEL.txt" -i "$CLIPS_ARBEIT/ton/$REEL.wav" -map 0:v -map 1:a -c:v libx264 -preset slow -crf 17 -maxrate ${mbit}M -bufsize $((mbit * 2))M -pix_fmt yuv420p -profile:v high -level 4.2 -g 30 \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -c:a aac -b:a 256k -ar 48000 -shortest -movflags +faststart "$CLIPS_ARBEIT/fertig/$REEL.mp4"
"$PYTHON" titel.py "$REEL"
ffprobe -v error -show_entries stream=codec_name,width,height,nb_frames,bit_rate -show_entries format=duration,size -of compact "$CLIPS_ARBEIT/fertig/$REEL.mp4"
