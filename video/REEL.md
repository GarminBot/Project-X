# Reel: der 30-Sekunden-Schnitt

Stand 13.10.2026. Ein Instagram-Reel (1080×1920), das Fynn als
Mitwirkungs-Beitrag mit seinem privaten Konto postet. Auftrag: *„bau den
30sek schnitt, popig und mit viel elan und power“*. Die lange Fassung
(PLAN.md, 68 s) bleibt unverändert; der Reel hat eine eigene Taktkarte
(`src/reel/takt.ts`) und eine eigene Cue-Datei (`src/reel/cues.ts`) und spielt
die Szenen der langen Fassung schneller ab, statt neue zu erfinden.

## Rahmen

| | |
|---|---|
| Format | 1080×1920, 30 fps, H.264 + AAC |
| Länge | **29.87 s** = 64 Schläge = 16 Takte |
| Tempo | **128.57 BPM**: ein Schlag sind genau **14 Bilder** (statt 15 in der langen Fassung), ein Takt 56. Jeder Schnitt liegt auf einem Schlag. |
| Zeitkarten | Jede wiederverwendete Szene läuft über eine stückweise lineare Zeitkarte (Reel-Bild → Bild der langen Fassung, `<Freeze>` je Bild). Dieselbe Karte rechnet die Ereignisse der langen Fassung für den Ton um — Bild und Ton bleiben auf einer Quelle. |
| Haken | Bild 0 zeigt schon den ganzen Satz, gross. Kein schwarzer Anfang. |
| Sicherheitszonen | oben 200 px frei, unten ab 1440 px (25 %) nichts Wichtiges, rechts 140 px frei. Szenen, die dafür zu gross gebaut sind, werden um einen Punkt verkleinert (`Sicher`), Vollbild-Fotos nicht. |
| Demo-Konto | Jede App-Ansicht (Wochenplan, Chat mit Woche, HRV-Kurve) trägt klein „Demo-Konto“. |
| Ohne Ton | Instagram spielt oft stumm: jede Aussage steht als Text im Bild. |

## Ablauf (Schlag = 14 Bilder = 0.467 s)

| Zeit | Schläge | Szene | Text im Bild | Ton |
|---|---|---|---|---|
| 0:00.0 | 0–6 | **Haken** | „Dein Trainingsplan weiss nicht, wie du **geschlafen hast.**“ ab Bild 0, darunter „Nacht · 4 h 12 min · HRV 41 ms“. Die EKG-Linie schlägt auf jedem Schlag, der Satz pumpt mit (6 % auf der Eins, sonst 4 %), auf Schlag 2 streicht die Linie unter „geschlafen hast.“. | Kick und Herzschlag auf jedem Schlag, gefilterte Fläche, Achtel-Hats, Bass öffnet sich |
| 0:02.8 | 6–12 | **Das Leben** | Die Woche steht schon im ersten Bild; „4 h Schlaf“ schlägt auf den Schnitt, dann auf Achteln „Sitzung 07:00“, „Halsweh“, „Turnier 14:00“, „Regen“ (jeder Stempel mindestens 1 s im Bild). Auf Schlag 4 fällt alles, der Zug rast vorbei, die Nulllinie steht. | Stempel auf jedem Achtel, Sechzehntel-Hats, Riser; Fall-Whoosh, Piep, Rückwärts-Becken, eine halbe Taktpause |
| 0:05.6 | 12–19 | **Drop: das Zeichen** | Die Kachel schlägt bildfüllend ein, „sniixx“, dann ab Schlag 2 „Ein Trainingsplan, der weiss, **was gestern war.**“ in 90 px (lange Fassung 70). Die Kamera fährt langsam heran (1.00 → 1.06) und pumpt mit dem Beat. | Einschlag, Stab, der volle Beat setzt ein (Kick, Snare, rollender Bass, Arpeggio) |
| 0:08.9 | 19–25 | **Verbinden** | „Verbindet, was du **schon trägst.**“, darunter nur „Uhr, Strava, Kalender, Telegram.“; der erste Chip fliegt auf dem Schnitt los, die Quellen landen auf Sechzehnteln. Leichter Schub und Puls. | Whoosh, ein Pluck je Chip (aufsteigend) |
| 0:11.7 | 25–36 | **Chat: Erledigt.** | „Ändert den Plan. **Nicht nur den Chat.**“ Lea: „Samstag ist ein Fussballturnier dazugekommen. Passt das mit der Radtour?“ Coach: „**Erledigt.** Radtour auf Freitag, der Longrun wird kürzer.“ Nach „Erledigt.“ fährt die Woche heran (0.86 → 0.95): Kraft weg, Rad auf Freitag, Turnier fällt auf Samstag, Longrun schrumpft, „60 statt 90“, „neu“, „80 statt 100“. | Senden, Tippen, Empfangen, Karten-Whooshes, Stempel, drei Pops; Beat leichter, damit die Klänge tragen; Wirbel in die Nacht |
| 0:16.8 | 36–43 | **Nacht für Nacht** | „Merkt es, **bevor du es merkst.**“ Die HRV fällt drei Nächte unter die Norm, „3 Nächte unter deiner Norm“ (Schlag 2), aus Intervallen wird „Lockerer Lauf 30 Min“ (Schlag 3), „zurückgestuft“ schlägt auf Schlag 4 ein und steht mit der neuen Einheit 1.5 s. | Der Mix wird dunkel, Alarm-Treffer auf Schlag 2, Runter-Whoosh auf 3, der Stempel auf 4 frei (kein Kick, kein Bass), dann öffnet sich der Filter, Wirbel in die Sportarten |
| 0:20.1 | 43–52 | **Neun Sportarten** | Ein Foto pro Achtel: Laufen, Rad, Mountainbike, Triathlon, Hyrox, Fussball, Fitness, Motocross, Langlauf — jeder Schnitt schlägt mit 8 % Zoom ein. Dann das Raster: „9 Sportarten. **Echte Logik für jede.**“ (86 px, Mitte x 480), die Namen bleiben klein auf den Kacheln, die Fotos zoomen in ihren Kacheln heran. | Treffer auf jedem Achtel, Schimmer, Riser und Snare-Wirbel ins Finale |
| 0:24.3 | 52–64 | **Finale** | Hängebrücke, Zeichen und „sniixx“, „Ein Trainingsplan, der weiss, **was gestern war.**“ (60 px), Knopf „14 Tage kostenlos testen“ (bis 04.11.2026: 30), **„Link in Bio“**, klein „sniixx.com · Ohne Karte“. Zwei Herzschläge auf der Linie. | Einschlag, Stab, zwei Takte voller Beat, dann Schlussakkord und zwei Herzschläge |

Alle Aussagen stehen so schon in der langen Fassung (gegen die Website
geprüft). Gekürzt ist nur Leas Frage: „14 Uhr“ fehlt, das Turnier steht mit
14:00 im Plan.

## Titelbild

`out/sniixx-reel-titel.jpg` (1080×1920): Zeichen und Wortmarke oben, darunter
der Haken-Satz, die Nacht-Werte und die EKG-Linie. Alles Wichtige liegt im
mittleren 3:4-Ausschnitt (y 240–1680), den das Profilraster zeigt.

## Bauen

```bash
cd video
node ton/baue-ton.mjs --reel                         # public/ton/reel.wav (Spitze -1.6 dBFS, 12 ms Kompressor-Vorlauf ausgeglichen)
node ton/analyse.mjs --reel                          # LUFS, Spitze, out/reel-ton-analyse.png
node werkzeug/standbilder.mjs 0 120 200 --nur=Reel   # out/reel-standbilder/
node werkzeug/rendern.mjs Reel                       # out/sniixx-reel.mp4 + Titelbild (Bild stumm, Ton ueber mischen.mjs)
node werkzeug/mischen.mjs out/sniixx-reel.mp4 --ton=public/ton/reel.wav   # nur Ton tauschen
```

## Umgesetzt und nach dem Ansehen nachgeschärft (13.10.2026)

(Erste Fassung, überholt — die Messung am MP4 nach der Prüfung steht unten.)
Damals gemessen: 29.91 s (896 Bilder + AAC-Auslauf), H.264 1080×1920 30 fps,
AAC 48 kHz 320 kbit/s; −14.0 LUFS und 25/26 Einschläge bei 13.5 ms galten nur
für das WAV, nicht für den Ton im MP4.

Die lange Fassung ist unverändert: Standbilder (Bruch, Sport, Finale, quer und
hoch) pixelgleich gegen die Aufnahmen vom 28.09. (Finale quer: höchstens 5 von
255 in einzelnen Pixeln). Die neuen Schalter der Szenen (`mitSatz`,
`nameUnten`, `bio`, `groesse`) haben Vorgaben, die das alte Bild ergeben.
Der Ton der langen Fassung ist mit der neuen `synth.js` gleich laut und gleich
gebaut (Spitze −0.05 dBFS, RMS −13.55 dBFS wie am 28.09.), aber **nicht
byte-gleich — das ist er nie**: auch die alte `synth.js` ergibt bei jedem Lauf
andere Bytes (Chromium rendert offline nicht bitgenau). Alt gegen das WAV vom
28.09.: Differenz −81.6 dB unter dem Signal; neu gegen alt: −79.2 dB. Unhörbar,
und dieselbe Grössenordnung. `public/ton/ton.wav` ist das vom 28.09.

Nach den Standbildern geändert:

1. **Haken:** der Satz in zwei Grössen (93 px weiss, 110 px rot) — bei 106 px
   liefen die weissen Zeilen bis x = 1055 in den rechten Rand. Dazu streicht auf
   Schlag 2 eine Linie unter „geschlafen hast.“.
2. **Verkleinerte Szenen** (Leben, Verbinden, Nacht) standen als hellerer Kasten
   im Bild: ihr eigener Grund endet an der verkleinerten Kante. Jetzt liegt der
   Grund in voller Grösse dahinter, und die Kanten laufen weich aus.
3. **„Demo-Konto“** blieb stehen, nachdem der Plan gefallen war — blendet jetzt
   mit ihm aus.
4. **Verbinden und Nacht:** die Dachzeile lag in den oberen 200 px — 30 px tiefer.
5. **Sportnamen:** bei 7 Bildern je Sportart stand der Name erst ab dem vierten
   Bild (am fertigen Video: bei „Motocross“ nur die Zahl). Die Zeitkarte springt
   jetzt im ersten Bild jedes Schnitts fünf Bilder vor; der Name steht ab Bild 2.
6. **Raster:** „9 Sportarten. Echte Logik für jede.“ stand über eine Sekunde auf
   hellen Fotos — Kacheln und Abdunkelung jetzt in 7 Bildern, dann ruhig.
7. **Ton:** das Intro ohne Snare (Klatschen ab Schlag 4), die Snare kommt mit dem
   Leben, der volle Beat mit dem Drop — mehr Hub. Der Schlussakkord war so laut,
   dass die zwei Herzschläge darin verschwanden (kein Einsatz messbar): leiser,
   die Herzschläge lauter. Die Snare der Nacht von Schlag 4 auf 5, damit der
   Stempel frei steht. Normierung −1.6 dBFS statt −1.0: −13.1 → −14.0 LUFS.

## Nach der Prüfung (13.10.2026, zweite Runde)

Ein Prüfer hat das fertige MP4 angesehen und nachgemessen (neun Befunde).
Umgesetzt:

1. **Ton im MP4 42.7 ms zu spät.** Remotions eigene Tonspur liess die
   AAC-Vorlaufproben stehen (2048 Proben; die Tonspur war 42.7 ms länger als
   das Bild). `rendern.mjs` rendert das Bild jetzt stumm und legt den Ton über
   `mischen.mjs` ein. Dazu kam ein Versatz im WAV selbst: die zwei
   DynamicsCompressor der Summe schauen in Chromium je 6 ms voraus — gemessen
   12.0 ms (ein Sprung bei 0.100 s kommt bei 0.112 s an). `speichere()` lässt
   für den Reel die ersten 12 ms weg (`ton/baue-ton.mjs`, lange Fassung
   unverändert). `analyse.mjs` zählt jetzt auch einen Einsatz auf Probe 0
   (vorher fehlte dort der erste Herzschlag, weil die Datei mit ihm beginnt).
2. **Rechter Rand:** „Echte Logik für jede.“ reichte bis x 996 — jetzt 86 px,
   auf x 480 zentriert (Rand bei x 902). Die Finale-Zeile „der weiss, was
   gestern war.“ 60 statt 66 px (x 922). Haken: 88/104 statt 93/110 px, damit
   der Satz auch auf der Spitze des Pumpens vor x 940 endet (x 918).
3. **Lesezeit:**
   - Verbinden mit der kurzen Unterzeile „Uhr, Strava, Kalender, Telegram.“
     (`Verbinden unter`).
   - Die Nacht hat einen Schlag mehr, der Drop einen weniger: „zurückgestuft“
     schlägt auf Schlag 4 ein und steht mit „Lockerer Lauf 30 Min“ 1.5 s. Der
     Ton lässt Schlag 4 frei (kein Kick, kein Bass), der Stempel ist lauter —
     er hat jetzt einen messbaren Einsatz.
   - Das Leben beginnt bei Bild 30 der langen Szene: „4 h Schlaf“ auf dem
     Schnitt, „Regen“ 1.0 s statt 0.5 s.
   - Im Raster bleiben die Sportnamen klein oben auf den Kacheln stehen (2.1 s).
4. **Bild ruhiger als der Ton:** der Haken-Satz pumpt auf jedem Schlag (6 %
   auf der Eins, 4 % sonst). Der Drop-Satz steht in 90 px, und die Kamera fährt
   heran (1.00 → 1.06) und pumpt mit (2.5 %). Verbinden bekommt Schub und Puls,
   die Nacht einen langsamen Schub. Im Raster zoomen die Fotos in ihren Kacheln
   (12 %), der Satz schiebt 3 %. Alles in Reel-Zeit über `ReelSzene schub/puls`
   bzw. die Funktions-Kinder von `ReelSzene` (`(f) => …`), weil die Zeitkarte
   die Szene selbst dort fast anhält.
5. **Schwarzes Bild auf dem ersten Schnitt** (Bild 84): die Woche steht jetzt im
   ersten Bild. Dasselbe für Verbinden (ab Bild 7.5, der erste Chip fliegt auf
   dem Schnitt) und die Nacht (ab Bild 8). Der Stoss setzt mit 4 statt 6 px
   Unschärfe ein.
6. **Chat-Woche zu klein:** nach „Erledigt.“ fährt die Woche von 0.86 auf 0.95
   heran (Titel und Blasen 12 px höher, damit die Kopfzeile frei bleibt; unten
   endet sie bei y 1431). „Demo-Konto“ fährt mit.
7. **Grauer Schleier auf den Sport-Schnitten:** `Sport blitz="stoss"` — das
   erste Bild jedes Schnitts schlägt mit 8 % Zoom ein, ohne Aufhellung.

Verworfen: das Bernstein-Etikett „WETTKAMPF“ — es kommt aus der Agenda der
langen Fassung und bleibt, solange die lange Fassung unverändert bleibt.

Die Szenen stehen jetzt so (Schläge): Haken 0–6, Leben 6–12, Drop 12–19,
Verbinden 19–25, Chat 25–36, Nacht 36–43, Sport 43–52, Finale 52–64.
`ton/reel.js` liest sie aus `src/reel/takt.ts` (über `baue-ton.mjs`) statt
aus einer eigenen Kopie.

**Gemessen am fertigen MP4:** 29.87 s, 896 Bilder, H.264 1080×1920 30 fps,
AAC 48 kHz 320 kbit/s, Ton und Bild gleich lang. Ton gegen `reel.wav`
(Kreuzkorrelation): **0 Proben** Versatz. Am Ton aus dem MP4:
**−13.9 LUFS**, Spitze −1.65 dBFS, **26 von 26** Einschlägen mit Ton-Einsatz
innerhalb 40 ms, mittlerer Versatz **1.6 ms**. Dreissig Bilder aus dem MP4
(`-ss` vor `-i`) angesehen und die Ränder gemessen: Text höchstens bis x 935,
die Woche bis y 1431.

Die lange Fassung bleibt unverändert: alle neuen Schalter haben Vorgaben, die
das alte Bild ergeben. Gegengeprüft mit 19 Standbildern (Hoch und Quer: Drop,
Verbinden, Nacht, Sport, Raster, Finale) vor und nach der Änderung: 17
pixelgleich. Beim Raster hoch wichen die Werte um höchstens 2 von 255 ab, und
zwei Läufe mit demselben Code unterscheiden sich dort genauso. Beim ersten
Bild eines Sport-Schnitts hoch waren es höchstens 9 von 255, im Mittel 0.08 —
auch dann, wenn die Sport-Logik zurückgesetzt ist, also Unterschiede beim
Rendern des Fotos, nicht im Code.
