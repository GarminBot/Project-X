#!/bin/sh
# Rechnet die Rohclips (HDR vom Handy) nach SDR um, 1080x1920 mit 30 Bildern, fast verlustfrei. Dazu der Originalton von IMG_1478 (Schritte) und die zwei Modelle.
# Vorher: IMG_7448, 7455, 7456, 1395, 1397, 1001, 1266, 1269 und 1478 (.MOV) aus Fynns Drive-Ordner nach <arbeit>/roh legen.
set -e
cd "$(dirname "$0")"; A=${CLIPS_ARBEIT:-$PWD/arbeit}; mkdir -p "$A/sdr" "$A/ton" "$A/modell"
# Mittel aus zwei Umrechnungen: hable hält die Lichter, die einfache hält die Farben
K="zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0:peak=10,zscale=t=bt709:m=bt709:r=tv,format=yuv444p"
L="zscale=tin=bt709:min=bt2020nc:pin=bt2020:rin=tv:t=bt709:m=bt709:p=bt709:r=tv,format=yuv444p"
um() { # Clip, Drehung
  ffmpeg -v error -y -i "$A/roh/$1.MOV" -an -filter_complex "[0:v:0]split[a][b];[a]$K[x];[b]$L[y];[x][y]blend=all_mode=average,format=yuv444p$2,scale=1080:1920:flags=lanczos,fps=30[v]" -map "[v]" \
    -c:v libx264 -preset veryfast -qp 6 -pix_fmt yuv444p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv "$A/sdr/$1.mp4"
}
for c in IMG_7448 IMG_7455 IMG_7456; do um $c "" & done; wait
um IMG_1395 "" & um IMG_1397 "" & um IMG_1001 "" & wait
um IMG_1266 ",transpose=2" & um IMG_1269 ",transpose=1" & wait
ffmpeg -v error -y -i "$A/roh/IMG_1478.MOV" -map 0:a:0 -ac 1 -ar 48000 "$A/ton/IMG_1478.wav"
for c in IMG_7448 IMG_7455 IMG_7456 IMG_1395 IMG_1397 IMG_1001 IMG_1266 IMG_1269; do test -s "$A/sdr/$c.mp4" || { echo "$c fehlt"; exit 1; }; done
# Zwei freie Modelle (beide MIT), sie laufen auf dem eigenen Rechner. Die Prüfsumme hält fest, welche Datei gemeint ist.
modell() { # Datei, Prüfsumme, Quelle
  [ -s "$A/modell/$1" ] || curl -sSfL -o "$A/modell/$1" "$3"
  echo "$2  $A/modell/$1" | sha256sum -c --quiet
}
modell rife.onnx 702802d0862ab78f2d72133c6bc3768e7e89b81756f7cd51d1055a2fe3d06577 https://huggingface.co/t9749/rife-4.25-lite-onnx/resolve/main/rife_v425lite.onnx
modell birefnet_lite.onnx 5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333 https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/main/onnx/model.onnx
echo "bereit"
