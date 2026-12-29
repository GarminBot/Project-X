# Launch-Video

Das Launch-Video von Sniixx, quer (1920×1080) und hoch (1080×1920), 68 s —
und der 30-Sekunden-Reel für Instagram (1080×1920, [REEL.md](REEL.md)).
Gebaut mit [Remotion](https://www.remotion.dev) (Lizenz: frei für Einzelpersonen
und Firmen bis drei Personen). Der Drehplan steht in [PLAN.md](PLAN.md).

## Was wo liegt

| | |
|---|---|
| `src/takt.ts` | Die Taktkarte: 120 BPM, 30 fps, 15 Bilder je Schlag, Szenen in Takten. |
| `src/cues.ts` | Jeder Zeitpunkt, an dem im Bild etwas passiert. Szenen **und** Ton lesen nur diese Datei, deshalb sitzt jeder Klang auf dem Bild. |
| `src/szenen/` | Die 16 Szenen in fünf Dateien (Auftakt, Tag, Chat, Daten, Schluss). |
| `src/bausteine/` | Handy, Uhr, Wochenband, Messenger, Text-Auftritte, Übergänge, Zeichen und Wortmarke als Pfade. |
| `ton/synth.js` | Musik und Klänge, synthetisiert mit Web Audio (d-Moll, 120 BPM). Keine Samples, keine Lizenzfrage. |
| `ton/baue-ton.mjs` | Rendert `synth.js` offline in Chromium → `public/ton/ton.wav`. |
| `ton/analyse.mjs` | Prüft den Ton ohne Ohren: LUFS (BS.1770), Spitze, Gleichanteil, Spektrogramm, Einschläge gegen die Bild-Ereignisse. |
| `src/reel/` | Der Reel: eigene Taktkarte (128.57 BPM, 14 Bilder je Schlag) mit Zeitkarten je Szene (`takt.ts`), eigene Cues (`cues.ts`), Haken, Chat-Anordnung und Titelbild. Die Szenen der langen Fassung laufen über `<Freeze>` je Bild in der Zeit des Reels. |
| `ton/reel.js` | Das Arrangement des Reels; Instrumente und Busse kommen aus `synth.js` (`baue(…, { bpm, arrangement })`). |
| `src/gleiche-frage/` | Die Reels «Gleiche Frage» ([GLEICHE-FRAGE.md](GLEICHE-FRAGE.md)): echte Bildschirmaufnahmen (lokal in `public/gleiche-frage/`, nicht versioniert) in Handys, wörtliche Zitate, Urteile, Fazit. Daten je Folge in `folge<N>.ts`, Ton in `ton/gleiche-frage.js`, Rendern mit `werkzeug/gleiche-frage.mjs`. |
| `kampagne/` | Die 33 Drehbücher der Kampagne Winter 2026 ([KAMPAGNE.md](KAMPAGNE.md)): zwei Vorlagen (Runna, kuuttiaku), Grundlagen, Kleidung, Drehtage, Videos, Testplan. `werkzeug/kampagne.mjs` baut daraus KAMPAGNE.md und die Seite zum Drehen, `werkzeug/kampagne-pruefen.mjs` prüft jeden Text mit `pruefeText`. |
| `ton/kampagne-kino.js` | Die eigene Musik der Kampagne, Gitarre (Karplus-Strong) und Schlagzeug gemeinsam in `kinoInstrumente`: KINO-LA-1 (Indie, 166.7 BPM, ein Schlag genau 9 Bilder) und KINO-LA-5 «Ziel zuerst» (125 BPM, Musik und Publikum nur in den Ziel-Shots, im Training Atem und Regen als Platzhalter; die Abschnitte kommen aus dem Drehbuch). Bauen mit `node ton/baue-ton.mjs --kampagne=<ID>`, ansehen mit `node werkzeug/kampagne-animatic.mjs <ID>` (eine Karte pro Einstellung mit der Musik, Ziel-Karten hell). |
| `werkzeug/kampagne-drehzettel.mjs` | Der Drehzettel zum Ausdrucken (A4) für einen Drehtag: Seite 1 die Übersicht nach Wetter und Licht mit den Seiten jedes Videos, dann «Vor dem Losgehen» (`CHECKLISTE` in `kampagne/grundlagen.mjs`), dann die Shots im Wortlaut der Drehbücher mit Kästchen für die Takes. Die Auswahl steht in `kampagne/drehzettel/<datum>-<name>.mjs` (nur Kennungen, Shot-Nummern und was nur für den Tag gilt; Aufbau im Kopf der ersten Datei). `node werkzeug/kampagne-drehzettel.mjs kampagne/drehzettel/2026-12-06-longrun.mjs` → `out/kampagne/drehzettel-2026-12-06-longrun.pdf`. Braucht nur Playwright mit Chromium ab 131. |
| `src/immer/` | Die Anzeige «Irgendwas ist immer» ([IMMER.md](IMMER.md)), 15 s: KI-Filmszenen im Handy-Look, App-Ansicht aus dem Demo-Konto, Stimme. Taktkarte und Sätze in `daten.ts`, Musik in `ton/immer.js`, Mischung in `ton/immer-mischen.mjs`. |
| `clips/` | Die Reels aus echten Handy-Clips ([CLIPS.md](CLIPS.md)): «15. Januar: du fehlst» und «Velo oder Laufen?». Python und ffmpeg statt Remotion, Musik in `ton/clips-*.js`. |
| `aufnahme/` | Testkonto „Lea Brunner“ säen (`saat-lea.mjs`, erzeugt aus der Website-Saat), App-Screens aufnehmen (`aufnahme.cjs`), zuschneiden, Fotos übernehmen. |
| `public/screens/` | Die Aufnahmen der App (dunkel, Handy DPR 3, Desktop DPR 2). |
| `public/fotos/` | Dieselben Unsplash-Fotos wie auf der Website (Quellen: `site/public/fotos/QUELLEN.md`). |

## Neu bauen

```bash
cd video
npm install
node ton/baue-ton.mjs            # Ton (rund 5 Minuten)
node ton/analyse.mjs             # optional: Lautheit, Spektrogramm (out/ton-analyse.png)
node werkzeug/standbilder.mjs 540 900 2030   # Standbilder zum Ansehen (out/standbilder)
node werkzeug/rendern.mjs        # beide MP4 nach out/
npm run studio                   # Remotion Studio zum Anschauen und Schieben
```

Die Aufnahmen neu machen (nur nötig, wenn sich die App sichtbar ändert):
lokale Datenbank, `node aufnahme/saat-lea.mjs` mit der Zeitreise-Uhr
(`site/werkzeug/bilder/zeitreise.cjs`), App mit Sichtprüfungs-Bypass auf
Port 3017 und `TEST_USER_ID` auf Leas id, dann `node aufnahme/aufnahme.cjs`
und `node aufnahme/zuschnitt.cjs`. Der Bypass liegt wie alle Bypass-Werkzeuge
unversioniert in `.local/sichtpruefung/` (`launchvideo-bypass.mjs an|aus`,
im Worktree-Wurzelverzeichnis aufrufen); der pre-commit-Hook weist ihn ab.

Den Reel bauen: `node ton/baue-ton.mjs --reel`, `node ton/analyse.mjs --reel`,
`node werkzeug/standbilder.mjs 0 120 --nur=Reel`, `node werkzeug/rendern.mjs Reel`
(Video und Titelbild). Ton tauschen ohne Neurendern:
`node werkzeug/mischen.mjs out/sniixx-reel.mp4 --ton=public/ton/reel.wav`.

Die Fassung für die Website (sniixx.com, `site/components/Film.tsx`): nach dem
Rendern `node werkzeug/netzfassung.mjs quer 1 --crf=26 --titel=2.4` und
`node werkzeug/netzfassung.mjs hoch 1 --crf=26 --titel=3.0` (je rund 10 MB statt
100, Titelbild als WebP), dann die vier Dateien aus `out/netz/` nach
`site/public/film/`. Eine neue Fassung bekommt eine neue Nummer und
`site/lib/film.ts` die neuen Namen: Vercel liefert `/film/*` ein Jahr aus dem
Cache. Ändert sich eine Zahl, die der Film zeigt (Probezeit, 14 Tage,
9 Sportarten), meldet das `site/tests/film.test.mjs`.

`public/ton/` ist nicht versioniert: `node ton/baue-ton.mjs` erzeugt das WAV
deterministisch (fester Zufallskeim), rund 7 Minuten — bis auf Rundung:
Chromium rendert offline nicht bitgenau, zwei Läufe weichen um rund −80 dB
voneinander ab (gemessen 13.10.2026). Byte-Vergleiche taugen deshalb nicht als Beweis.

## Was im Bild steht, ist erfunden

Das Testkonto „Lea Brunner“, ihre Werte, Orte und Wettkämpfe gibt es nicht.
Kein Screen stammt aus einem echten Konto.
