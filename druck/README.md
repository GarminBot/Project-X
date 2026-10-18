# Drucksachen

Flyer A5 für Lauftreffs, Runclubs und Läufe — aus HTML gesetzt, als
druckfertiges PDF gerendert und vor der Ausgabe geprüft.

## Rendern

    cd druck
    npm install                            # einmal: playwright, qrcode, jsqr, pngjs
    node render.mjs                        # alle Entwürfe aus flyer-a5/entwuerfe.json
    node render.mjs --nur c-lauftreff      # nur einen
    node render.mjs --ort lauftreff-bern   # eigener QR-Code je Verteilort

Chromium für Playwright 1.62.1 liegt im Cache von `ms-playwright`; fehlt er:
`npx playwright install chromium`.

## Was herauskommt (`ausgabe/`, nicht im Repo)

- `<id>.pdf` — die Druckdatei: Vorder- und Rückseite, 154 × 216 mm, also A5
  (148 × 210 mm) mit 3 mm Beschnitt rundum. Ohne Schnittmarken, Schrift als
  TrueType-Teilmenge eingebettet, Farben in RGB.
- `<id>-vorne.png`, `<id>-hinten.png` — Vorschau auf das Endformat beschnitten, 150 dpi.
- `vorschau.png` — alle Entwürfe nebeneinander.

## Für die Druckerei

- A5 hoch, beidseitig farbig, Datenformat 154 × 216 mm. Verlangt die Druckerei
  einen anderen Beschnitt, `--beschnitt` in `flyer-a5/flyer.css` und
  `BESCHNITT_MM` in `render.mjs` gemeinsam ändern.
- RGB wandelt die Druckerei in CMYK. Signalrot (#D92B20) liegt gut im
  Druckfarbraum, Hellrot (#FF5A4F) wird etwas matter. Wer die Farbe genau will,
  bestellt einen Proof.
- Kleinste Schrift 7 pt (Hinweis unter dem Handy), Text mindestens 4 mm
  innerhalb des Schnitts.

## Eine Quelle

Getippt stehen im Flyer nur die Schlagzeilen, die es auf der Website nicht
gibt, und die drei Punkte auf Entwurf C. Alles andere liest `render.mjs` beim
Rendern:

| Was | Woher |
| --- | --- |
| Preise, Probezeit | `site/lib/zahlen.ts` (aus `web/lib/abo.ts`, `web/lib/probezeit.ts`) |
| Kicker, Untertitel, Knopf, Hinweis | `site/content/start/hero.md` |
| Schlagzeile B, Satz neben dem QR-Code | `site/content/start/schluss.md` |
| Sechs Punkte der Rückseite | `site/content/start/usp.md`, Symbole aus `site/components/UspLeiste.tsx` |
| Geräte „im Einsatz“ | `site/content/start/geraete.md` |
| Logo und Zeichen | `site/components/Wortmarke.tsx` |
| Kontaktadresse | `web/lib/anbieter.ts` |

Ändert sich ein Preis oder ein Text der Startseite, stimmt der nächste Druck
von selbst.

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

`render.mjs` bricht ab, wenn eine davon scheitert (Gegenproben am 18.10.2026:
alle zehn rot, jede Datei danach byte-gleich zurück):

- Schrift geladen, jedes Zeichen in ihrem Bereich, nur die Gewichte 400/600/800
- im PDF keine Type-3-Schrift, mindestens eine eingebettete
- Schrift mindestens 7 pt, Text mindestens 4 mm innerhalb des Schnitts
- kein Text überdeckt anderen Text, das grosse ii (genau über die Pfade) oder das Handy
- Bilder mindestens 240 dpi (Warnung unter 300)
- QR-Code mindestens 20 mm, Ruhezone 4 Module, aus dem gerenderten Bild
  gelesen genau die erwartete Adresse
- Verbotsliste und Grundlagen-Verweise aus `site/tests/zusagen.test.mjs`, kein „ß“, kein „Begleiter“
- jedes PDF hat zwei Seiten zu 154 × 216 mm

## Regeln, die man sonst verletzt

- **Feste Schnitte, keine variable Schrift.** Chromium schreibt eine variable
  Schrift als Type 3 ins PDF; manche Druckereien lehnen das in der
  Datenprüfung ab. Darum liegen in `schriften/` drei feste Schnitte von
  Google Fonts (Lizenz: `schriften/LIZENZ.md`).
- **Eine App-Ansicht nur unverändert und mit „App-Ansicht aus dem Demo-Konto“.**
  Nie Teile verschiedener Ansichten zusammensetzen.
- **Keine erfundenen Stimmen, Zitate oder Zahlen** — dieselben Regeln wie auf der Website.
- **Ein Gedankenstrich steht nie am Zeilenanfang:** `esc()` in `render.mjs`
  hängt ihn mit einem geschützten Leerzeichen ans Wort davor.
