#!/bin/sh
# Rechnet die Rohclips (HDR vom Handy) nach SDR um, 1080x1920 mit 30 Bildern, fast verlustfrei. Dazu der Originalton von IMG_1478 (Schritte).
# Vorher: IMG_7454, 7455, 7456, 1395, 1001, 1266 und 1478 (.MOV) aus Fynns Drive-Ordner nach <arbeit>/roh legen.
set -e
cd "$(dirname "$0")"; A=${CLIPS_ARBEIT:-$PWD/arbeit}; mkdir -p "$A/sdr" "$A/ton"
# Mittel aus zwei Umrechnungen: hable hält die Lichter, die einfache hält die Farben
K="zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0:peak=10,zscale=t=bt709:m=bt709:r=tv,format=yuv444p"
L="zscale=tin=bt709:min=bt2020nc:pin=bt2020:rin=tv:t=bt709:m=bt709:p=bt709:r=tv,format=yuv444p"
um() { # Clip, Drehung
  ffmpeg -v error -y -i "$A/roh/$1.MOV" -an -filter_complex "[0:v:0]split[a][b];[a]$K[x];[b]$L[y];[x][y]blend=all_mode=average,format=yuv444p$2,scale=1080:1920:flags=lanczos,fps=30[v]" -map "[v]" \
    -c:v libx264 -preset veryfast -qp 6 -pix_fmt yuv444p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv "$A/sdr/$1.mp4"
}
for c in IMG_7454 IMG_7455 IMG_7456; do um $c "" & done; wait
um IMG_1395 "" & um IMG_1001 "" & um IMG_1266 ",transpose=2" & wait
ffmpeg -v error -y -i "$A/roh/IMG_1478.MOV" -map 0:a:0 -ac 1 -ar 48000 "$A/ton/IMG_1478.wav"
for c in IMG_7454 IMG_7455 IMG_7456 IMG_1395 IMG_1001 IMG_1266; do test -s "$A/sdr/$c.mp4" || { echo "$c fehlt"; exit 1; }; done; echo "bereit"
