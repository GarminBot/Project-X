# Drucksachen

Flyer A5 für Runclubs, Social Runs und Läufe: die Vorderseiten «Social Run»
und «Signalrot», dazu Ausgaben für einen Anlass (heute «Chlauslauf»), alle
mit derselben Rückseite. Aus HTML gesetzt, als druckfertiges PDF gerendert
und vor der Ausgabe geprüft. Entschieden am 18.10.2026 aus drei Entwürfen (der
dritte, «Foto», steht in der Git-Geschichte).

## Rendern

    cd druck
    npm install                            # einmal: playwright, qrcode, jsqr, pngjs
    node render.mjs                        # beide Flyer, 3 mm Beschnitt (Flyerline)
    node render.mjs --beschnitt 2          # 2 mm Beschnitt (Onlineprinters)
    node render.mjs --nur chlauslauf       # nur einen (signalrot nimmt auch signalrot-…)
    node render.mjs --ort social-run-bern  # eigener QR-Code für alle ohne eigenen „ort“

Chromium für Playwright 1.62.1 liegt im Cache von `ms-playwright`; fehlt er:
`npx playwright install chromium`.

## Was herauskommt (`ausgabe/`, nicht im Repo)

- `sniixx-flyer-a5-<id>-154x216.pdf` — die Druckdatei. Im Namen steht das
  Datenformat: A5 (148 × 210 mm) plus Beschnitt rundum, mit `--beschnitt 2`
  also `-152x214`. Zwei Seiten (vorne, hinten), ohne Schnittmarken, Schrift als
  TrueType-Teilmenge eingebettet, Farben in RGB.
- `<id>-vorne.png`, `<id>-hinten.png` — Vorschau auf das Endformat beschnitten, 150 dpi.
- `vorschau.png` — alle Flyer mit Vorder- und Rückseite; `vorderseiten.png` —
  nur die Vorderseiten nebeneinander, zum Vergleichen von Varianten.

## Für die Druckerei

| | Flyerline (CH) | Onlineprinters (CH) |
| --- | --- | --- |
| Beschnitt | 3 mm (Standard) | 2 mm: `--beschnitt 2` |
| Datei | `…-154x216.pdf` | `…-152x214.pdf` |
| Produkt | Flyer klassisch, DIN A5 hoch, beidseitig 4-farbig | Flyer A5, beidseitig |

- Jede Vorderseite ist ein eigener Artikel (eigene Datei, eigene Auflage).
- Die Druckerei wandelt RGB in CMYK (Flyerline: PSO Coated V3). Signalrot
  (#D92B20) liegt gut im Druckfarbraum. Wer die Farbe genau will, bestellt den
  Datencheck oder einen Proof dazu.
- Heller Grund ist reines Papierweiss, nicht der warme Ton der App: ein
  2-%-Raster über die ganze Seite kann im Druck fleckig werden.
- Kleinste Schrift 7 pt (Hinweis über dem Handy), Text mindestens 4 mm
  innerhalb des Schnitts, App-Ansicht 429 dpi, QR-Code 29,6 mm.

## Texte

- **Signalrot:** Schlagzeile, Satz darunter und Schriftgrösse der Schlagzeile
  stehen in `flyer-a5/entwuerfe.json` unter `"texte"`; ein `|` in der
  Schlagzeile ist ein fester Zeilenumbruch. Seit dem 22.10.2026 Fynns eigener
  Text: «Ein Trainingsplan, der weiss, was gestern war.» und darunter
  „Sniixx verbindet deine Uhr, deinen Kalender und dein Training …“. Davor
  „Dein Trainingsplan weiss, wie du geschlafen hast.“ (18.10., aus sieben
  Vorschlägen) und „Ein Plan, der nachrechnet.“ (zu unklar: „so wie jetzt
  weiss man nicht, was es heisst“). Für einen Vergleich weitere Einträge
  `signalrot-x` anlegen und `node render.mjs --nur signalrot` →
  `ausgabe/vorderseiten.png`.
- **Übertitel** ist der Kicker der Startseite (`site/content/start/hero.md`,
  seit 20.10. „Personal Coaching aus der Schweiz“) — vorne auf den Flyern und
  oben rechts auf der Rückseite. Ein Flyer kann in `"texte"` einen eigenen
  `kicker` mitbringen (nur vorne).
- **In `"texte"`** ist `|` ein fester Zeilenumbruch und `~` ein geschütztes
  Leerzeichen („wir~zwei“ bleibt auf einer Zeile).
- **Ausgaben für einen Anlass** sind eigene Einträge in `entwuerfe.json` mit
  `"ort"`: ihr QR-Code zählt dann als eigene Kampagne `flyer-<ort>`
  (render.mjs prüft die Kampagne im gelesenen Code). Heute: **«chlauslauf»**
  fürs Päckli am 45. Chlauslauf Niederrohrdorf (Sa 5.12.2026, TSR
  Rohrdorferberg; Angaben von chlauslauf.ch, 31.10.), Kampagne
  `flyer-chlauslauf-niederrohrdorf`. Fynn wählte „Viel Spass am Chlauslauf!“
  aus drei Entwürfen; Gespräch per Video oder Telefon, „wir zwei aus der
  Region“ — persönliche Betreuung statt Rabatt. Vorne stehen keine Namen
  (Fynn, 31.10.: „Uns muss man nicht mit namen erwähnen: aber dass man
  zusammen alles verbinden kann soll drauf“), sondern was zusammen eingerichtet
  wird: „Zusammen verbinden wir alles“ — Uhr und Kalender, Ziel und feste
  Termine, Chat, wie in `site/content/start/einrichtung.md`.
  **Erich nie mit Foto in Werbung** (sein Wunsch, 26.10.).
- **Bewusst nicht auf dem Flyer** (Fynn, 22.10.2026): der Preis — „dann muss
  man schon mal auf die website gehen um den preis endgültig zu sehen“ — und
  die Geräteliste, weil Telegram und WhatsApp schon bei „Alles per Chat“ stehen.
- **Social Run:** „kein Lauftreff, sondern ein Social Run“ (Fynn). Schlagzeile
  und drei Punkte stehen in `flyer-a5/vorderseite-social-run.html`.
- Alles andere liest `render.mjs` beim Rendern — ändert sich die Probezeit oder
  ein Text der Startseite, stimmt der nächste Druck von selbst:

| Was | Woher |
| --- | --- |
| Probezeit („30 Tage“) | `site/lib/zahlen.ts` (aus `web/lib/probezeit.ts`) |
| Übertitel, Knopf | `site/content/start/hero.md` |
| Satz neben dem QR-Code | `site/content/start/schluss.md` |
| Sechs Punkte der Rückseite | `site/content/start/usp.md`, Symbole aus `site/components/UspLeiste.tsx` |
| Gründer | `site/content/team.md` (Entscheid Fynn 18.10.2026: beide Namen) |
| Logo und Zeichen | `site/components/Wortmarke.tsx` |
| Kontaktadresse | `web/lib/anbieter.ts` |

## Die App-Ansicht neu aufnehmen

`bilder/dashboard-social-run.png` ist eine echte Aufnahme der App aus dem
Demo-Konto (Mara, Dienstag 15.09.2026), nicht nachbearbeitet. Die Website
erzählt denselben Tag mit „Lauftreff“; für den Flyer heisst der feste Termin
„Social Run“ — die Saat kennt dafür `DEMO_GRUPPENLAUF`. Ablauf wie in
`site/werkzeug/bilder/README.md` (lokale Datenbank, Zeitreise, Bypass, App auf
Port 3011), nur:

    DEMO_GRUPPENLAUF="Social Run" NODE_OPTIONS="$ZR" node seed-demo.mjs   # statt ohne
    # tageskey.mjs wie dort, App auf 3011 starten, dann ein eigener Auftrag:
    # [{ "url": "http://localhost:3011/", "width": 390, "height": 780, "scale": 3,
    #    "scheme": "light", "warte": 1500, "out": "<repo>/druck/bilder/dashboard-social-run.png" }]
    node shot.mjs <auftrag.json>

Danach die Saat OHNE `DEMO_GRUPPENLAUF` wiederholen (plus `tageskey.mjs`), damit
das Demo-Konto wieder die Geschichte der Website erzählt, und den Bypass entfernen.

## QR-Code und Herkunft

Der Code führt auf
`https://sniixx.com/?utm_source=runclub&utm_medium=flyer&utm_campaign=flyer-a5`.
`utm_source=runclub` legt eine Anmeldung in den Kanal „Runclub/Verein“
(`kanalAusKontakt` in `web/lib/marketing/herkunft.ts` — `render.mjs` rechnet
das mit der echten Funktion nach und bricht ab, wenn sich die Regel ändert).
Mit „flyer“ als Quelle stünde sie unter „Verweis“. Mit `--ort` heisst die
Kampagne `flyer-<ort>`; sie steht in `marketing_herkunft.kampagne`, auf
/admin/marketing erscheint nur der Kanal. Gezählt wird nur, wer auf der Website
nicht „Nicht merken“ wählt.

## Prüfungen

`render.mjs` bricht ab, wenn eine davon scheitert (Gegenproben zuletzt am
31.10.2026: alle fünfzehn rot, jede Datei danach byte-gleich zurück):

- Schrift geladen, jedes Zeichen in ihrem Bereich, nur die Gewichte 400/600/800
- im PDF keine Type-3-Schrift, mindestens eine eingebettete
- Schrift mindestens 7 pt, Text mindestens 4 mm innerhalb des Schnitts
- kein Text überdeckt anderen Text, das grosse ii (genau über die Pfade) oder das Handy
- kein Text wird von einem Kasten mit `overflow: hidden` still abgeschnitten
- Bilder mindestens 240 dpi (Warnung unter 300)
- QR-Code mindestens 20 mm, Ruhezone 4 Module, aus dem gerenderten Bild
  gelesen genau die erwartete Adresse, Kanal „runclub“, und die Kampagne
  passt zum „ort“ des Flyers
- Verbotsliste und Grundlagen-Verweise aus `site/tests/zusagen.test.mjs`, kein „ß“, kein „Begleiter“
- Schriftgrösse der Schlagzeile in `entwuerfe.json` im Format `40pt`
- jedes PDF hat zwei Seiten im Datenformat

## Regeln, die man sonst verletzt

- **Feste Schnitte, keine variable Schrift.** Chromium schreibt eine variable
  Schrift als Type 3 ins PDF; manche Druckereien lehnen das in der
  Datenprüfung ab. Darum liegen in `schriften/` drei feste Schnitte von
  Google Fonts (Lizenz: `schriften/LIZENZ.md`).
- **Alles vom Schnitt aus messen:** `calc(var(--beschnitt) + …)`. Dann bleibt das
  Endformat gleich, wenn sich nur der Beschnitt ändert (nachgemessen: 0,004 mm
  zwischen 2 und 3 mm).
- **In der Rückseiten-Spalte schrumpft nichts** (`flex-shrink: 0`). Sonst kürzt
  `overflow: hidden` die Kachelreihe still, statt dass der Fuss überläuft und
  die Prüfung es meldet.
- **Eine App-Ansicht nur unverändert und mit „App-Ansicht aus dem Demo-Konto“.**
  Ein anderes Wort im Bild heisst neu aufnehmen (oben), nie das Bild bearbeiten.
  Der Social Run darauf ist der feste Termin aus der Einrichtung, den jeder hat,
  nicht die Runclub-Funktion (die sieht vorerst nur der Betreiber).
- **Keine erfundenen Stimmen, Zitate oder Zahlen** — dieselben Regeln wie auf der Website.
- **Ein Gedankenstrich steht nie am Zeilenanfang:** `esc()` in `render.mjs`
  hängt ihn mit einem geschützten Leerzeichen ans Wort davor.
