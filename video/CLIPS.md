# Reels aus echten Clips

Stand 29.12.2026. Auftrag Fynn: «schiess mal los mit einem oder zwei beiträgen/reels», danach «Ja umbauen so das alles erfüllt wird» (gemeint: alle acht Punkte der Checkliste aus dem Skill `virality`, siehe unten). Zwei Reels (1080×1920, 30 fps) aus Fynns eigenen Handy-Aufnahmen. Kein Bild kommt aus einem KI-Videodienst: Schnitt, Tempo, Farbe, Schrift und Ton. Die Zeitlupen in `januar` rechnen Zwischenbilder, `velo` steht nur auf echten Bildern. Die Stimme kommt aus dem Computer (siehe «Stimme»). Die Texte im Bild, die gesprochenen Sätze und die Beschriftungen stehen in `clips/texte.json`.

| Reel | Idee | Länge | Clips |
|---|---|---|---|
| `januar` | Ein Schuh wird gebunden, ganz nah, am Boden steht «1. Januar», dazu «Dein Vorsatz: Laufen.» Jemand läuft durchs Bild. Dann rast das Datum mit den Wolken und rastet beim 15. ein, die Strasse ist leer: «Du fehlst.» Das «Du» verweht im Wind. Im Wald steht «Fang langsamer an.» auf dem Weg, unter den Füssen «So, dass du noch reden kannst.» Dann derselbe Tag, dieselbe Strasse, diesmal bleibt jemand im Bild: «Noch da.» | 10.0 s, 173 Schläge je Minute | IMG_7448, 7455, 7456 |
| `velo` | «Velo oder Laufen?» Zwei Bilder prallen zusammen, das ganze Bild zerspringt samt der Frage: «Mach beides.» Füsse und Rad laufen weiter, davor schieben sich zwei Tage aus dem Plan der App zusammen, links der Lauf, rechts das Rennrad. Ihre Zeiten lösen sich gross heraus und rücken zur Summe zusammen: «Dein Plan muss nur beides zählen.» Dann heute hart laufen, morgen locker Velo, dazu leuchtet der passende Tag. | 8.9 s, 167 Schläge je Minute | IMG_1001, 1395, 1266, 1269 |

Das Tempo der Musik ist die Schrittzahl aus dem Clip. Darum liegen Schnitt, Musik und Schritte aufeinander.

## Die acht Punkte

Jeder Reel muss alle acht erfüllen, bevor Fynn ihn sieht. Gemessen am fertigen Film, nicht am Plan.

1. Bild 0 bewegt sich schon: kein Schwarz, kein Einblenden.
2. Bild 0 zeigt etwas, das man sofort erkennt.
3. Das grösste Element füllt mindestens 40 % des Bildes und bewegt sich ab Bild 1.
4. Vor 3 Sekunden passiert etwas Aussergewöhnliches.
5. Die Aussage landet bei 1.2 bis 1.6 Sekunden, Wort für Wort, gross.
6. Das erste gesprochene Wort kommt innert 0.5 Sekunden und ist das Thema.
7. Ohne Ton verständlich.
8. Es geht um den, der zuschaut: «du» oder «dein» in den ersten 3 Sekunden.

Dazu: Nichts steht still (zwei Bilder im Abstand einer Sekunde nie gleich), jeder Satz hat sein eigenes Bild, der Text kommt im Takt der Stimme. Der Kommentar-Köder aus dem Skill («Kommentiere X …») gilt bei uns nicht: Er verstösst gegen REGELN.md. An seiner Stelle steht eine echte Frage in der Beschriftung.

## Neu bauen

Die Rohclips, Zwischenstände und fertigen Filme liegen nicht im Git (zu gross). Die Clips sind in Fynns Drive-Ordner «Sniixx Medien».

```bash
cd video && npm install                       # bringt die Schrift Barlow Condensed (OFL) mit
pip install numpy scipy soundfile opencv-python-headless onnxruntime
cd clips
# IMG_7448, 7455, 7456, 1395, 1001, 1266, 1269 und 1478 (.MOV) nach arbeit/roh legen
./vorbereiten.sh                              # HDR vom Handy nach SDR, lädt die zwei Modelle, einmal
./bauen.sh januar                             # → arbeit/fertig/januar.mp4 und Titelbild
./bauen.sh velo
```

Beim ersten Mal rechnet `bauen.sh` für `januar` die Zwischenbilder vor, das dauert am längsten. Danach liegen sie in `arbeit/zw` und `arbeit/matte` und werden nur noch gelesen. Einen anderen Arbeitsordner nennt `CLIPS_ARBEIT`, ein anderes Python `PYTHON`. Braucht ffmpeg mit `zscale` und Playwright mit Chromium.

Einzelne Bilder ansehen: `GROB=1 python januar.py bild 0,30,90 name`. `GROB=1` lässt die Zwischenbilder weg, das geht schnell.

Texte prüfen (jeder Text im Bild, jeder gesprochene Satz und jede Beschriftung, mit `pruefeText` der App):

```bash
cd web && node --experimental-strip-types --import ./tests/register.mjs ../video/clips/pruefen.mjs
```

## Was wo liegt

| | |
|---|---|
| `clips/januar.py`, `clips/velo.py` | Je ein Reel, Bild für Bild. Zeitpunkte oben in der Datei. |
| `clips/malen.py` | Bausteine: Clip laden, Schrift auf die Strasse malen (perspektivisch, im Korn des Asphalts, hinter dem Läufer), Schwarzweiss mit farbiger Jacke, Film schreiben. |
| `clips/luft.py` | Schrift, die im Bild steht: fällt herein, wirft Schatten, spiegelt sich, steht hinter der Person. Kameraruck und Korn. Die Höhe ist immer die der Grossbuchstaben, y die Grundlinie. Umlautpunkte reichen ein Drittel höher, Kommas und Unterlängen tiefer. |
| `clips/werkzeug.py` | Die zwei Modelle: Zwischenbilder und Freistellen. |
| `clips/festkamera.py` | Macht aus einem Schwenk eine feste Kamera. Was stillsteht, kommt aus einer festen Platte aus leeren Bildern desselben Clips, aus dem laufenden Bild nur der Läufer. Strasse, Feld und Bäume werden je für sich ausgerichtet, sonst springen die Bäume, sobald die Person in ihre Nähe kommt. In der Zeitlupe steht die Person eng freigestellt davor (`lupe`), sonst verliert der Asphalt um sie herum sein Korn. |
| `clips/staub.py`, `clips/scherben.py` | Ein Wort verweht im Wind, ein Bild zerspringt samt der Schrift darauf. Beides gerechnet. |
| `clips/karte.py` | Fynns Schlusskarte in Teilen, auf den Schlägen, dazu «Trainingsplan-App». Das Logo ist unverändert aus `daten/schlusskarte.png` geschnitten. |
| `clips/ton_januar.py`, `clips/ton_velo.py`, `clips/klang.py` | Mischung auf −14 LUFS: Stimme, Musik, Schritte, Wind, Freilauf, Einschläge. Die Schritte haben den echten Aufsetzer aus IMG_1478. |
| `ton/clips-januar.js`, `ton/clips-velo.js` | Die Musik, mit den Instrumenten aus `ton/synth.js`. |
| `clips/daten/` | Kamerabewegung je Clip (`spur.py`, `hinter.py`, `baum.py`), die Jackenmaske, Fynns Schlusskarte und die zwei Lesungen. |

Die zwei Tage in `velo` sind unverändert aus `public/screens/plan-desktop.png` geschnitten (Demo-Konto), darum steht «App-Ansicht aus dem Demo-Konto» darunter. Die grosse Rechnung darunter gehört nicht zur App und steht darum abgesetzt: Sie zählt nur zusammen, was in den zwei Blöcken steht, 55 Min und 1 Std sind 1 Std 55 Min. Wer das Bildschirmfoto ersetzt, sucht in `velo.py` die Blöcke neu (`SPALTE`, `ZEILE`, `MINUTEN`) und rechnet die Summe nach.

## Die zwei Modelle

Beide laufen auf dem eigenen Rechner, es wird nichts hochgeladen. `vorbereiten.sh` lädt sie und prüft die Prüfsumme.

- **RIFE 4.25 lite** (MIT, `t9749/rife-4.25-lite-onnx` auf Hugging Face) rechnet Bilder zwischen zwei echten Bildern. Ohne das verdoppeln sich in der Zeitlupe die Schuhspitzen.
- **BiRefNet lite** (MIT, `onnx-community/BiRefNet_lite-ONNX`) stellt die Person frei, damit Schrift hinter ihr stehen kann. Am Menschen selbst ändert das nichts.

Jedes Modell braucht mehrere GB Speicher. Nie mehr als zwei Prozesse gleichzeitig, sonst bricht das System sie ab.

## Stimme

«Max» aus Eleven v4 über Higgsfield, je eine Lesung in `clips/daten/stimme-*.mp3`. Die Schnitte und Zeiten stehen als `SAETZE` in `ton_januar.py` und `ton_velo.py`. Die Betonung steht in Klammern im Text, für `januar` so: «[rushed] Dein Vorsatz, laufen! [deadpan] Du fehlst. [warm] Fang langsamer an. So, dass du noch reden kannst. [happy] Fünfzehnter Januar. Noch da!» Weil es eine realistische Computerstimme ist, brauchen beide Beiträge auf Instagram und TikTok das KI-Zeichen (Buffer: `metadata.instagram.isAiGenerated` und `metadata.tiktok.isAiGenerated`). Fynn hat sie am 30.12.2026 trotzdem ohne Zeichen eingeplant.

**Besser wäre Fynns eigene Stimme:** Dann braucht es das Zeichen nicht. Dazu die Sätze aus `gesprochen` in `texte.json` aufnehmen, die Datei nach `clips/daten/` legen und in `SAETZE` die Stellen neu eintragen.

## Für einen neuen Clip

1. **Strasse verfolgen:** `python spur.py <clip> <Bezugsbild> <ab welcher Höhe Strasse>`. Damit klebt die Schrift am Boden.
2. **Feste Kamera:** zusätzlich `python hinter.py <clip> <Bezugsbild> <von> <bis> <Höhe des Hintergrunds>`, dann `python baum.py <clip> <bis> <oben> <unten>` für die Baumreihe, und leere Bilder als Platte wählen (`PLATTEN` in `festkamera.py`).
3. **Farbige Jacke:** Vor grauem Himmel reicht die Farbe (`laeufer_maske`). Vor Herbstlaub nicht: Die Maske von IMG_7456 kam aus dem HDR-Bild, wo die Leuchtfarbe weit vom Laub weg liegt. Den Rand zog GrabCut nach, 29 Bilder aus der Nähe sind von Hand umrissen. Sie liegt fertig in `daten/IMG_7456.jacke.npz`.

## Worauf zu achten ist

- **Echt bleiben.** Fynn hat Videos abgelehnt, die nach KI aussehen. Menschen werden nicht verändert, nur geschnitten, eingefärbt, freigestellt und verlangsamt.
- **Schnelle Füsse und Speichen in voller Grösse ansehen.** Zwischen zwei Bildern gerechnet, verschmieren sie, wo sie weit springen. Dort stehen echte Bilder: ausgesuchte Stellen im Wald (`AUSGESUCHT` und `HALB` in `januar.py`), Echtzeit beim Rad (`ruhig` in `velo.py`). Oder das Zwischenbild ist in halber Grösse gerechnet, dann findet das Modell den weiten Sprung (`Fest.stelle` in `festkamera.py`, nur rund um den Fuss). Und wo sich ein Schuh nur schiebt und dreht, braucht es das Modell nicht: Er kommt mitgedreht aus den zwei echten Bildern (`Fest.schwung`).
- **Zwischenbilder direkt freistellen** (`direkt` in `matte`, werkzeug.py). Rechnet man die Maske selbst zwischen zwei Bildern hoch, läuft sie dem Fuss davon, und daneben steht ein heller Rest. Jacke und Hose sind dafür vor reinem Grün gerechnet (`Fest.gruen`): Vor Tannen und Himmel wird ihr Rand sonst durchsichtig.
- **Eine Zeitlupe stockt an jedem echten Bild,** wenn sie gleichmässig hindurchläuft: Kurz davor und kurz danach rechnet das Modell fast keine Bewegung. Diese Stellen überspringen (`_lupe` in `januar.py`) und am fertigen Film messen, wie weit die Person je Bild kommt.
- **Am fertigen Film prüfen lassen, von einem Agenten, der den Plan nicht kennt.** So kam am 28.12.2026 heraus, was beim Bauen unterging: abgeschnittene Umlautpunkte, verdeckte Wörter, ein zu kleiner Schuh, ein springender Wald.
- **Bild und Wort zusammen.** Was die Stimme sagt, muss in dem Moment zu sehen sein: Die «15.» rastet ein, während «Fünfzehnter» gesprochen wird. Und ohne Ton muss jeder Satz im Bild stehen, auch der erste.
- **Eins nach dem andern.** Wer liest, sieht daneben nichts: Das Datum rast erst, wenn «Dein Vorsatz: Laufen.» fertig dasteht. Vorher ging unter, dass zwei Wochen vergehen.
- **Das Bild darf dem Wort nicht widersprechen.** Bei «Noch da.» läuft die Person in Zeitlupe weiter und bleibt ganz im Bild. In einer früheren Fassung lief sie genau dann hinaus, in der nächsten stand sie still. Mehr als gut 100 Pixel in 0.9 Sekunden liegen nicht drin, sonst ist sie aus dem Bild.
- **Den Plan nicht rollen lassen.** Eine durchlaufende Liste liest niemand in zwei Sekunden. Zwei Blöcke, die gross stehen bleiben, schon. Die Rechnung darunter braucht eine halbe Sekunde, ihr Ergebnis nochmals so lang.
- **Nicht zwei ähnliche Clips hintereinander,** während der Satz weiterläuft. Bei «Heute hart» wechselte so mitten im Wort der Fuss, und es sah aus wie ein Stolperer. Ein durchgehender Clip, der auf jedem Schlag näher rückt, hat dasselbe Tempo ohne den Bruch (`lauf` in `velo.py`).
- **Sichere Bereiche:** oben 200 Pixel frei, nichts Wichtiges unter 1440, rechts 140 Pixel frei. Dort liegen Namen, Beschriftung und Knöpfe der App.
- **Nicht pochen.** Die Bassdrum drückt die Musik nur leicht weg (`ducken: 0.7`, die anderen Filme behalten 0.32).
- **Höchstens fünf Hashtags,** kein «Kommentiere X».
- **Der Ton ist gemessen, nicht gehört.** Eine Spracherkennung hat jedes Wort verstanden, mehr weiss Claude nicht. Vor dem Veröffentlichen einmal mit Ton anschauen.
