#!/bin/sh
# Baut einen Reel neu: ./bauen.sh januar | velo   → <arbeit>/fertig/<name>.mp4 und <name>-titelbild.jpg (vorher einmal vorbereiten.sh)
set -e
cd "$(dirname "$0")"; export CLIPS_ARBEIT="${CLIPS_ARBEIT:-$PWD/arbeit}"; export PYTHON="${PYTHON:-python3}" REEL="$1"
case "$REEL" in
  januar) teile="0-12 12-25 25-38 38-50 50-62 62-74 74-104 104-121 121-133 133-145 145-157 157-168 168-187 187-206 206-224 224-241 241-270 270-300"; mbit=11; titel=50 ;;
  velo) teile="0-26 26-38 38-50 50-64 64-82 82-98 98-115 115-132 132-143 143-165 165-186 186-208 208-238 238-267"; mbit=14; titel=28 ;;
  *) echo "./bauen.sh januar | velo"; exit 1 ;;
esac
mkdir -p "$CLIPS_ARBEIT/teile" "$CLIPS_ARBEIT/fertig"
node textur.mjs; node musik.mjs "$REEL"; "$PYTHON" "ton_$REEL.py"
# Zwischenbilder und Freisteller zuerst, eins nach dem andern: jedes Modell braucht mehrere GB Speicher. Was schon da ist, wird nicht nochmals gerechnet.
for was in zw matte gruen; do FADEN=${FADEN:-4} "$PYTHON" werkzeug.py "$REEL" $was > /dev/null; done
printf '%s\n' $teile | xargs -P 4 -I{} sh -c 'v=${1%-*}; "$PYTHON" "$REEL.py" teil "$v" "${1#*-}" "$CLIPS_ARBEIT/teile/$REEL-$v.mp4" > /dev/null' _ {}
for t in $teile; do echo "file '$CLIPS_ARBEIT/teile/$REEL-${t%-*}.mp4'"; done > "$CLIPS_ARBEIT/teile/$REEL.txt"
ffmpeg -v error -y -f concat -safe 0 -i "$CLIPS_ARBEIT/teile/$REEL.txt" -i "$CLIPS_ARBEIT/ton/$REEL.wav" -map 0:v -map 1:a -c:v libx264 -preset slow -crf 17 -maxrate ${mbit}M -bufsize $((mbit * 2))M -pix_fmt yuv420p -profile:v high -level 4.2 -g 30 \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -c:a aac -b:a 256k -ar 48000 -shortest -movflags +faststart "$CLIPS_ARBEIT/fertig/$REEL.mp4"
# Das Titelbild ist ein Bild aus dem Film: Buffer nimmt es nur von dort (thumbnailOffset). JPEG, weil Instagram nichts anderes nimmt.
ffmpeg -v error -y -i "$CLIPS_ARBEIT/fertig/$REEL.mp4" -vf "select=eq(n\,$titel)" -frames:v 1 -q:v 2 "$CLIPS_ARBEIT/fertig/$REEL-titelbild.jpg"; echo "Titelbild: Bild $titel, thumbnailOffset $((titel * 1000 / 30))"
ffprobe -v error -show_entries stream=codec_name,width,height,nb_frames,bit_rate -show_entries format=duration,size -of compact "$CLIPS_ARBEIT/fertig/$REEL.mp4"
