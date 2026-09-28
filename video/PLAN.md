# Launch-Video Sniixx: der Drehplan

Stand 28.09.2026. Alle Entscheidungen sind selbst getroffen, weil der Auftrag
Rückfragen ausdrücklich ausschliesst. Der Plan wurde vor dem Bau geschrieben;
was sich beim Bauen geändert hat, steht unten unter „Umgesetzt“.

## Die Idee in einem Satz

**Der Puls wird zum Plan.** Ein roter Herzschlag trägt durch das ganze Video.
Zuerst ist er EKG-Linie, dann HRV-Kurve, dann Fitnesskurve, dann
Höhenprofil, und am Ende wird er zu den zwei schrägen Strichen des Zeichens.
Die Musik beginnt mit demselben Herzschlag. Aus ihm wird die Bassdrum.

## Rahmen

| | |
|---|---|
| Formate | **Quer 1920×1080** (YouTube, Website, LinkedIn) und **Hoch 1080×1920** (Instagram Reels, TikTok, Stories) |
| Länge | **64 s** = 32 Takte bei 120 BPM. Ein Schlag sind 15 Bilder, jeder Schnitt liegt auf dem Beat. |
| Bildrate | 30 fps, H.264, AAC 320 kbit/s |
| Look | Russ (#1A0F0E) als Grund, Signalrot (#D92B20) und Hellrot (#FF5A4F) als einzige Akzente, Schibsted Grotesk 800 für Schlagzeilen, dazu Schweizer Sportfotos (Unsplash, dieselben wie auf der Website). |
| Bewegung | Die Kurven der Marke, `cubic-bezier(0.23,1,0.32,1)` und `(0.77,0,0.175,1)`. Harte Schnitte auf dem Beat, maskierte Textauftritte, Kamerafahrten über echte Screens in 3D, Bewegungsunschärfe bei schnellen Fahrten. |
| Ton | Eigene Musik und eigene Klänge, im Code synthetisiert (Web Audio, offline gerendert). Keine Lizenzfrage, jeder Treffer sitzt aufs Bild genau. |

## Testkonto

**„Lea Brunner"**, `lea.video@test.local`, nur in der lokalen Datenbank.
Erfunden sind die Person, alle Werte, die Orte der Einheiten (Winterthur,
Töss, Eschenberg) und die Wettkämpfe („Seeufer-Halbmarathon"). Die Saat
stammt aus der Website-Bildserie. Die Geschichte spielt an einem Dienstag:
Morgennachricht 06:52, Morgenlauf, Turnier per Chat eingetragen,
Lauftreff am Abend. Die App-Uhr wird mit `zeitreise.cjs` auf den Drehtag
gestellt. Nichts aus einem echten Konto ist zu sehen.

## Ablauf (Takt = 2 s)

| Takt | Zeit | Szene | Was man sieht | Ton |
|---|---|---|---|---|
| 1–2 | 0:00 | **Puls** | Schwarz. Eine rote EKG-Linie zeichnet sich, bei jedem Schlag ein Ausschlag. Dann Wort für Wort: „Dein Trainingsplan weiss nicht, wie du geschlafen hast." | Herzschlag (Sub), Rauschen, gefilterte Fläche |
| 3–4 | 0:04 | **Das Leben** | Ein Wochenplan Mo–So. Auf Achtelnoten schlagen Ereignisse ein: „4 h Schlaf." „Sitzung bis 19 Uhr." „Turnier am Samstag." „Halsweh." Jede Karte wird rot durchgestrichen, dazwischen blitzen Fotos. | Treffer pro Ereignis, Uhrticken |
| 5 | 0:08 | **Bruch** | „Ein Plan hält, bis das Leben dazwischenkommt." Die Karten fallen aus dem Raster. Kurz Stille. | Riser, Rückwärts-Becken, eine halbe Taktpause |
| 6 | 0:10 | **Drop: das Zeichen** | Die zwei schrägen Striche schlagen bildfüllend ein, die Kachel zoomt zurück, daneben die Wortmarke. „Ein Trainingsplan, der weiss, was gestern war." | Impact, Sub-Drop, der Beat setzt ein |
| 7–8 | 0:12 | **Verbinden** | Garmin, Strava, Apple Health, Kalender, Telegram, Intervals.icu, WHOOP, Oura und Polar fliegen als Chips ein, Datenpunkte fliessen ins Zeichen. „Verbindet, was du schon trägst." | Whoosh, Arpeggio |
| 9–10 | 0:16 | **06:52** | Das Handy, die Morgennachricht tippt sich ein. 7.7 h Schlaf, Ruhepuls 51 und HRV 68 leuchten rot auf. „Meldet sich, wenn du aufwachst." | Nachrichtenton, Beat |
| 11–12 | 0:20 | **07:05 Heute** | Das echte Dashboard, die Schlagzeile des Tages, Bereitschaft 74 zählt hoch, die Kamera fährt den Tag hinunter. „Jeden Morgen neu gerechnet." | Zählerticken |
| 13–15 | 0:24 | **12:10 Das Herzstück** | Lea schreibt: „Am Samstag ist ein Fussballturnier dazugekommen." Der Coach antwortet: „Erledigt." Dann bewegt sich der Plan: Die Radtour rutscht auf Freitag (90 → 60 Min), das Turnier fällt auf Samstag, der Longrun schrumpft (100 → 80). „Ändert den Plan. Nicht nur den Chat." | Tippen, Karten-Klicks, Swoosh |
| 16–17 | 0:30 | **Auf die Uhr** | Die Karte „Intervalle 6×800 m" fliegt in eine Uhr, die Schritte laufen durch. „Strukturiert auf deine Uhr." | Uhr-Piep, Whoosh |
| 18–19 | 0:34 | **Nacht für Nacht** | Die HRV fällt drei Nächte unter die eigene Norm, das Band wird rot. Aus „Intervalle" wird „Locker 30 Min". „Merkt es, bevor du es merkst." | Warnton, tiefer Treffer |
| 20–21 | 0:38 | **Form** | Fitness, Ermüdung und Form zeichnen sich über zwölf Wochen, die Werte zählen hoch. „Fitness. Ermüdung. Form. Gerechnet." | Arpeggio hoch |
| 22–23 | 0:42 | **Bis zur Ziellinie** | Der Saisonstrahl mit Taper, das Höhenprofil des Rennens zeichnet sich. „Bis zur Ziellinie geplant." | Riser |
| 24–25 | 0:46 | **Neun Sportarten** | Ein Foto pro Schlag: Laufen, Rad, Mountainbike, Triathlon, Hyrox, Fitness, Fussball, Motocross, Langlauf. Der Name steht riesig im Bild. | Treffer auf jedem Schlag |
| 26–28 | 0:50 | **Warum man ihm glaubt** | Das Schlagzeug fällt weg. „81 Regeln. In Code gerechnet. Nicht geraten." „Eine Zahl. Eine Quelle." „Daten in Zürich." | Fläche, Herzschlag kehrt zurück |
| 29 | 0:56 | **Aufbau** | „Ein Plan, der nachrechnet." | Snare-Wirbel, Riser |
| 30–32 | 0:58 | **Finale** | Der Läufer auf der Hängebrücke, rot getönt. Das Zeichen, „sniixx", „30 Tage kostenlos testen", sniixx.com. Die EKG-Linie läuft ein letztes Mal durch und wird zum Zeichen. | Impact, Schlussakkord, zwei Herzschläge, Stille |

## Hochformat

Dieselben Szenen und derselbe Ton, eigenes Layout. Titel im oberen Drittel,
Handy grösser in der Mitte, nichts in den unteren 20 %: Dort liegen bei
Reels und TikTok Beschriftung und Knöpfe. Der Wochenplan steht als
Tagesliste, nicht als Raster.

## Arbeitsschritte

1. Testkonto säen, App mit Zeitreise und Bypass starten, Screens bei DPR 3 (Handy) und DPR 2 (Desktop) aufnehmen, Szene für Szene sichten.
2. Remotion-Projekt: Grundbausteine (Farben, Schrift, Kurven, Handy, Uhr, Karten, Text-Auftritte), dann Szene für Szene.
3. Standbilder jeder Szene in beiden Formaten ansehen und nachschärfen.
4. Musik und Klänge synthetisieren, auf dieselbe Taktkarte gelegt.
5. Rendern, Endkontrolle am fertigen MP4 (Standbilder, Pegel, Länge).
6. Aufräumen: Bypass raus, Testkonto bleibt nur lokal, Quellen in `video/`.

## Umgesetzt (Abweichungen vom Plan)

- **Länge 68 s statt 64 s** (34 Takte): die Tagesszenen 15:30 (Ernährung) und 16:36 (Heute, das echte Dashboard) kamen dazu, der Bruch bekam einen eigenen Takt.
- **Übergänge:** der rote Jetzt-Strich der Tagesachse wischt von 06:52 bis 16:36 von Szene zu Szene; der bildfüllende Uhrzeit-Einschlag nur bei 06:52, 12:10 und 22.11. — sechsmal derselbe Effekt nutzte sich ab.
- **Chat im Hochformat** ohne Handy: das Wochenband steht von Anfang an, die Nachrichten gross darunter — so bleibt „Erledigt.“ lesbar, und die Änderungen liegen auf denselben Bildern wie im Querformat (gemeinsamer Ton).
- **Quellen wie auf der Website:** sechs in Betrieb, WHOOP, Oura und Polar gestrichelt als „vorbereitet“. Suunto und Wahoo stehen nicht auf der Website und sind deshalb nicht im Bild.
- **Vertrauen:** „Die Datenbank steht in Zürich“ statt „Deine Daten bleiben in Zürich“ — für die Antworten gehen Trainingsdaten an ein Sprachmodell eines Drittanbieters (site/content/start/daten.md).
- **Nicht umgesetzt:** das Höhenprofil im Rennen und der Übergang der EKG-Linie ins Zeichen. Der Herzschlag trägt stattdessen Anfang (Puls, Nulllinie), Aufbau vor dem Finale und Schluss.
- **Geprüft** von einem unabhängigen Prüfer (Fakten gegen die Website, Sprache, Lesbarkeit, Sicherheitszonen von Reels/TikTok); 22 von 25 Punkten übernommen, die englischen Rohwerte der App („running“, „HIGH“) als eigene Aufgabe für die App.
