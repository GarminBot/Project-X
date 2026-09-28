# Launch-Video

Das Launch-Video von Sniixx, quer (1920×1080) und hoch (1080×1920), 68 s.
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

`public/ton/` ist nicht versioniert: `node ton/baue-ton.mjs` erzeugt das WAV
deterministisch (fester Zufallskeim), rund 7 Minuten.

## Was im Bild steht, ist erfunden

Das Testkonto „Lea Brunner“, ihre Werte, Orte und Wettkämpfe gibt es nicht.
Kein Screen stammt aus einem echten Konto.
