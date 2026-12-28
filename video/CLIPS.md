# Reels aus echten Clips

Stand 28.12.2026. Auftrag Fynn: «schiess mal los mit einem oder zwei beiträgen/reels». Zwei Reels (1080×1920, 30 fps) aus Fynns eigenen Handy-Aufnahmen. Nichts daran ist ein KI-Video: Schnitt, Tempo, Farbe, Schrift und Ton, sonst nichts. Die Texte im Bild und die Beschriftungen stehen in `clips/texte.json`.

| Reel | Idee | Länge | Clips |
|---|---|---|---|
| `januar` | «1. Januar» steht gross auf der Strasse, Läufer, Schwung. Am 2. ist die Strasse leer, das Datum zählt bis zum 15. Dann läuft im Wald jemand über «Fang langsamer an.» und über «15. Januar». | 13.4 s, 173 Schläge je Minute | IMG_7454, 7455, 7456 |
| `velo` | «Laufen oder Velo?», der Schnitt wird immer schneller. «Ja.» Beide Bilder nebeneinander, die Kameras gehen hoch und verschmelzen: «Mein Plan zählt beides.» | 9.8 s, 167 Schläge je Minute | IMG_1395, 1001, 1266 |

Das Tempo der Musik ist die Schrittzahl aus dem Clip. Darum liegen Schnitt, Musik und Schritte aufeinander.

## Neu bauen

Die Rohclips, Zwischenstände und fertigen Filme liegen nicht im Git (zu gross). Die Clips sind in Fynns Drive-Ordner «Sniixx Medien».

```bash
cd video && npm install                       # bringt die Schrift Barlow Condensed (OFL) mit
pip install numpy scipy soundfile opencv-python-headless
cd clips
# IMG_7454, 7455, 7456, 1395, 1001, 1266 und 1478 (.MOV) nach arbeit/roh legen
./vorbereiten.sh                              # HDR vom Handy nach SDR, einmal
./bauen.sh januar                             # → arbeit/fertig/januar.mp4 und Titelbild (rund 3 Minuten)
./bauen.sh velo
```

Einen anderen Arbeitsordner nennt `CLIPS_ARBEIT`, ein anderes Python `PYTHON`. Braucht ffmpeg mit `zscale` und Playwright mit Chromium. Zum Ansehen einzelner Bilder: `python januar.py bild 0,30,90 name`.

Texte prüfen (jeder Text im Bild und jede Beschriftung, mit `pruefeText` der App):

```bash
cd web && node --experimental-strip-types --import ./tests/register.mjs ../video/clips/pruefen.mjs
```

## Was wo liegt

| | |
|---|---|
| `clips/malen.py` | Bausteine: Clip laden, Schrift auf die Strasse malen (perspektivisch, im Korn des Asphalts, hinter dem Läufer), Schwarzweiss mit farbiger Jacke, Film schreiben. |
| `clips/festkamera.py` | Macht aus einem Schwenk eine feste Kamera. Was stillsteht, kommt aus einer festen Platte aus leeren Bildern desselben Clips, aus dem laufenden Bild nur der Läufer. |
| `clips/januar.py`, `clips/velo.py` | Je ein Reel, Bild für Bild. Zeitpunkte oben in der Datei. |
| `clips/ton_januar.py`, `clips/ton_velo.py`, `clips/klang.py` | Mischung auf −14 LUFS: Musik, Schritte, Wind, Freilauf. Die Schritte haben den echten Aufsetzer aus IMG_1478. |
| `ton/clips-januar.js`, `ton/clips-velo.js` | Die Musik, mit den Instrumenten aus `ton/synth.js`. |
| `clips/daten/` | Kamerabewegung je Clip (`spur.py`, `hinter.py`), die Jackenmaske und Fynns Schlusskarte. |

## Für einen neuen Clip

1. **Strasse verfolgen:** `python spur.py <clip> <Bezugsbild> <ab welcher Höhe Strasse>`. Damit klebt die Schrift am Boden.
2. **Feste Kamera:** zusätzlich `python hinter.py <clip> <Bezugsbild> <von> <bis> <Höhe des Hintergrunds>` und leere Bilder als Platte wählen (`PLATTEN` in `festkamera.py`).
3. **Farbige Jacke:** Vor grauem Himmel reicht die Farbe (`laeufer_maske`). Vor Herbstlaub nicht: Die Maske von IMG_7456 kam aus dem HDR-Bild, wo die Leuchtfarbe weit vom Laub weg liegt. Den Rand zog GrabCut nach, 29 Bilder aus der Nähe sind von Hand umrissen. Sie liegt fertig in `daten/IMG_7456.jacke.npz`.

## Worauf zu achten ist

- **Echt bleiben.** Fynn hat Videos abgelehnt, die nach KI aussehen. Menschen werden nicht verändert, nur geschnitten, eingefärbt und verlangsamt. Die Zeitlupe im Wald rechnet Zwischenbilder.
- **Nicht pochen.** Die Bassdrum drückt die Musik nur leicht weg (`ducken: 0.7`, die anderen Filme behalten 0.32).
- **Höchstens fünf Hashtags,** kein «Kommentiere X».
- **Der Ton ist gemessen, nicht gehört.** Vor dem Veröffentlichen einmal mit Ton anschauen.
