# Drucksachen

Flyer A5 für Runclubs, Social Runs und Läufe: die Vorderseiten «Social Run»
und «Signalrot» mit derselben Rückseite, dazu Ausgaben für einen Anlass (heute
«Chlauslauf», seit dem 04.11.2026 mit eigener Vorder- und Rückseite). Aus HTML
gesetzt, als druckfertiges PDF gerendert und vor der Ausgabe geprüft.
Entschieden am 18.10.2026 aus drei Entwürfen (der dritte, «Foto», steht in der
Git-Geschichte, ebenso die Chlauslauf-Entwürfe vom 04.11.).

Dazu seit dem 05.12.2026 Etiketten mit dem Logo für den Bogen Avery Zweckform
J4785 (ganz unten).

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
  innerhalb des Schnitts, App-Ansicht 429 dpi, QR-Code 29,6 mm; beim
  Chlauslauf (06.11.) Foto 328 dpi, App-Ansicht 698 dpi, QR-Code 28 mm
  (Modul 0,62 mm).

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
  (render.mjs prüft die Kampagne im gelesenen Code). Ein Eintrag kann eine
  eigene Rückseite (`"rueckseite"`) und eine eigene Zeile oben auf ihr
  (`"claim"`, sonst der Kicker der Startseite) mitbringen.
- **«chlauslauf»** fürs Päckli am 45. Chlauslauf Niederrohrdorf (Sa 5.12.2026,
  TSR Rohrdorferberg; Angaben von chlauslauf.ch, 31.10.), Kampagne
  `flyer-chlauslauf-niederrohrdorf`. Am 04.11.2026 neu gestaltet (Fynn: „man
  sieht zu wenig dass es personal coaching isch“, Slogans mit Sniixx, die
  Rückseite „komplett umdesignen, dort sieht man von 100km dass das ki war“):
  - vorne aus drei Entwürfen «B» mit Foto «B3»: oben ein Trail-Rennen
    (`bilder/foto-trail-rennen.jpg`, Quelle in `bilder/QUELLEN.md`), unten
    Signalrot mit „Personal Coaching“ gross, „Nach dem Chlauslauf ist vor dem
    nächsten Ziel.“, „Sniixx coacht dich persönlich dorthin.“, das ii über
    Foto und Rot, ein Kleber «30 Tage gratis». Logo freistehend (ein roter
    Eckreiter sah ihm „komisch“ aus), keine Zeile zum Lauf, «30 Tage gratis»
    nur einmal. Seit dem 06.11. endet das Rot gleich nach dem Text (Fynn:
    „unten dran hats praktisch nichts mehr … abschneiden“), ohne «Dein Code»,
    `sniixx.com` oben rechts, dort das Foto wie eine Vignette abgedunkelt
    (vorher 2,6:1 hinter der Adresse, jetzt 8,4:1);
  - hinten aus zwei Entwürfen «A»: „So coacht dich [Logo]“, drei Schritte
    (zusammen einrichten, jeden Tag neu geplant, trainieren und schreiben),
    die App auf dem Handy, zwei Punkte aus `usp.md`, unten das Angebot als
    rotes Band mit Code, Preis und QR-Code (seit dem 09.11. «30 Tage gratis /
    mit dem Code CHLAUSLAUF» in einem Zug, der Preis darunter — Fynn: „der
    chlauslauf code steht jetzt einfach so da“); oben „Personal Coaching aus dem
    Aargau“, seit dem 07.11. „KI-gesteuertes Personal Coaching aus dem
    Aargau“ (Fynn). Seit
    dem 06.11. ohne Gültigkeit und mit QR-Code 33 statt 28 mm, dafür das Handy
    46 statt 50 mm breit; `sniixx.com` seit dem 07.11. vorne 15 und hinten
    14 pt;
  - der Code CHLAUSLAUF (30 Tage statt 14, gültig bis 31. Januar 2027) steht
    in `web/lib/aktionscodes.ts`; Tage und Gültigkeit liest `render.mjs` von
    dort, ein unbekannter oder abgelaufener Code bricht den Druck ab. Der
    QR-Code führt auf die Website und bringt den Code mit (unten);
  - die ältere Fassung („Viel Spass am Chlauslauf!“, 31.10.) steht in der
    Git-Geschichte. **Erich nie mit Foto in Werbung** (sein Wunsch, 26.10.).
- **Bewusst nicht auf dem Flyer** (Fynn, 22.10.2026): der Preis — „dann muss
  man schon mal auf die website gehen um den preis endgültig zu sehen“ — und
  die Geräteliste, weil Telegram und WhatsApp schon bei „Alles per Chat“ stehen.
  **Ausnahme seit 04.11.2026:** die Rückseite des Chlauslauf-Flyers nennt den
  Preis klein unter «30 Tage gratis» (Fynn: „irgendwo preis einbauen unten
  rechts bei 30 tage gratis“), aus `site/lib/zahlen.ts`.
- **Social Run:** „kein Lauftreff, sondern ein Social Run“ (Fynn). Schlagzeile
  und drei Punkte stehen in `flyer-a5/vorderseite-social-run.html`.
- Alles andere liest `render.mjs` beim Rendern — ändert sich die Probezeit oder
  ein Text der Startseite, stimmt der nächste Druck von selbst:

| Was | Woher |
| --- | --- |
| Probezeit (Tage im Knopf von Social Run und Signalrot) | `site/lib/zahlen.ts` (aus `web/lib/probezeit.ts`) |
| Übertitel, Knopf | `site/content/start/hero.md` |
| Satz neben dem QR-Code | `site/content/start/schluss.md` |
| Sechs Punkte der Rückseite | `site/content/start/usp.md`, Symbole aus `site/components/UspLeiste.tsx` |
| Gründer | `site/content/team.md` (Entscheid Fynn 18.10.2026: beide Namen) |
| Preis (nur Chlauslauf-Rückseite) | `site/lib/zahlen.ts` (aus `web/lib/abo.ts`) |
| Zwei Punkte der Chlauslauf-Rückseite | `site/content/start/usp.md`, über ihr Zeichen (`morgen`, `bremse`) |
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

Die Adresse baut `qrZiel.mjs` — dieselbe Datei liest der Wächter in
`web/tests/aktionscodes.test.mjs`. **Mit Aktionscode** führt der QR-Code
ebenso auf die Website (Fynn, 06.11.2026: „nicht auf app.sniixx.com sondern
auf sniixx.com“), mit `&einladung=<CODE>` dahinter. Die Website reicht den Code
wie die Kampagne an die Knöpfe in die App weiter (`site/public/bewegung.js`,
Punkt 4), und `/login` trägt ihn ins Feld: „Aktionscode übernommen — du testest
30 Tage gratis“. Nach „Nicht merken“ geht auch der Code nicht mit; dann tippt
man ihn ab — darum muss er für sich auf dem Flyer stehen (`render.mjs` prüft
das). Wer ihn abtippt, zählt trotzdem zur Kampagne des Flyers
(`herkunftAusAktionscode`). Auf /admin steht je Code, wie viele sich über seine
Kampagne angemeldet haben.

## Prüfungen

`render.mjs` bricht ab, wenn eine davon scheitert (Gegenproben zuletzt am
04.11.2026: alle siebzehn rot, jede Datei danach byte-gleich zurück):

- Schrift geladen, jedes Zeichen in ihrem Bereich, nur die Gewichte 400/600/800
- im PDF keine Type-3-Schrift, mindestens eine eingebettete
- Schrift mindestens 7 pt, Text mindestens 4 mm innerhalb des Schnitts
- kein Text überdeckt anderen Text oder eine Sperrfläche (`data-sperre`): das
  grosse ii (genau über die Pfade), das Handy, das Foto der Chlauslauf-Vorderseite.
  Schrift, die bewusst darauf steht, nennt die Fläche in `data-auf` (Adresse
  und Kleber auf dem Foto) — sonst rutscht ein längerer Slogan unbemerkt aufs
  Foto. `data-abstand` (mm) an der Fläche verlangt Luft: am Foto 4 mm, weil
  das Etikett mit seinem Kasten aufs Foto rutschte, während die Zeile darin
  noch daneben lag (Gegenprobe vom 06.11.). Nur die Zeilen in einem gedrehten Kleber (`data-eigener-grund`) werden
  nicht gegeneinander gemessen, ihre Kästen überlappen durch die Drehung
- kein Text wird von einem Kasten mit `overflow: hidden` still abgeschnitten
- kein Text hebt sich nicht von seinem Grund ab: unter fast jedem Pixel seiner
  Zeile dieselbe Farbe wie die Schrift (weiss auf weiss) — so stand am
  04.11.2026 „30 Tage“ zuerst auf dem Papier statt im roten Band
- Bilder mindestens 240 dpi (Warnung unter 300)
- QR-Code mindestens 20 mm, Ruhezone 4 Module, aus dem gerenderten Bild
  gelesen genau die erwartete Adresse, auf https://sniixx.com, Kanal
  „runclub“, und die Kampagne passt zum „ort“ des Flyers
- mit Aktionscode: der Code im gelesenen Link ist der gedruckte, und er steht
  für sich auf dem Flyer (zum Abtippen nach „Nicht merken“)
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
  Darum steht auf der Chlauslauf-Rückseite kein nachgestellter Chat: eine
  echte Aufnahme des Coach-Chats ist auf A5 nicht lesbar (1200 px breit,
  Schrift unter 3 pt), ein gesetzter Chat wäre erfunden.
- **Fotos nur mit Quelle** in `bilder/QUELLEN.md` (Unsplash-Lizenz), ohne
  Metadaten gespeichert (ein Foto kann den Aufnahmeort im EXIF tragen).
- **Ein Gedankenstrich steht nie am Zeilenanfang:** `esc()` in `render.mjs`
  hängt ihn mit einem geschützten Leerzeichen ans Wort davor.

## Etiketten mit dem Logo (Avery Zweckform J4785)

Seit dem 05.12.2026 (Fynn, mit einem Foto des Bogens: „Mach mir bitte ein pdf
mit unserem logo drauf für die einzelnen placketten“): auf jeder der zehn
Namens-Etiketten des Bogens J4785 (Textil, 80 × 50 mm, Inkjet) das Logo,
58 mm breit und mittig, im Verhältnis von `.logo` in `flyer.css` (Zeichen,
Abstand, Wortmarke wie auf den Flyern), Pfade aus `site/components/Wortmarke.tsx`.

    cd druck
    node etiketten.mjs                     # Druckdatei, Probe, Vorschau
    node etiketten.mjs --versatz 1,-0.5    # alles 1 mm nach rechts, 0,5 mm nach oben

- `ausgabe/sniixx-etiketten-j4785.pdf`: die Druckdatei, eine Seite A4, nur das Logo.
- `ausgabe/sniixx-etiketten-j4785-probe.pdf`: dieselbe Seite mit den Umrissen
  der Etiketten und einer Zeile Anleitung, für Normalpapier.
- `ausgabe/etiketten-vorschau.png`: die Probe als Bild, 150 dpi.

**Drucken:** mit 100 % («Tatsächliche Grösse»), nie «An Seite anpassen», sonst
schrumpft die Seite, und die unteren Reihen rutschen von den Etiketten. Zuerst
die Probe auf Normalpapier drucken, auf den Bogen legen und gegen das Licht
halten. Liegen die grauen Umrisse auf den Stanzlinien, passt es; sonst den
Versatz ablesen und mit `--versatz` neu rendern. Den Bogen einzeln einlegen
(nur Einzelblatteinzug, steht auf dem Bogen), die Kopfzeile «No. J4785» voraus.

**Der Bogen:** A4, 2 × 5 Etiketten mit 4 mm Eckradius, die erste 18 mm von
links und 13 mm von oben, Raster 95 × 55 mm. Die Masse stammen aus der
gLabels-Vorlage «Avery L4785» (J4785 ist dieselbe Etikette für Inkjet) und sind
am Foto des Bogens nachgemessen, an den Stanzlinien je Reihe: Reihenabstand 4,8
bis 5,1 mm, Spaltenabstand 14,5 bis 14,8 mm, Rand oben 12 bis 13 mm, links
17,6 mm (±1 mm, der Bogen war gewölbt). Die Ränder sind links und rechts
(18/17 mm) und oben und unten (13/14 mm) fast gleich: ein um 180° gedreht
eingelegter Bogen verschiebt um höchstens 1 mm. Ein anderer Bogen heisst
`BOGEN`, `ETIKETTE` und `RASTER` oben in `etiketten.mjs` ändern.

**Prüfungen** (Gegenproben am 05.12.2026: alle acht rot): jede Etikette auf
0,05 mm am Platz, das Logo mittig und mindestens 5 mm vom Rand (ein Drucker
zieht den Bogen um 1 bis 2 mm versetzt ein), die Schrift der Probe geladen, das
PDF eine Seite A4 ohne Rasterbild und ohne Type-3-Schrift. Scheitert eine
Prüfung, entsteht für diese Seite kein PDF.

**Am PDF nachgemessen** (mit 300 dpi gerastert): jede Kachel höchstens 0,13 mm
neben ihrem Platz, das ist ein halber CSS-Pixel. Ausserhalb der Etiketten ist
kein Pixel bedruckt. Chromium schreibt die Seite als 209,89 × 297,01 mm, wie bei
den Flyern innerhalb der 0,3 mm, die die Prüfung zulässt.

Playwright 1.62.1 sucht seinen Chromium im Cache von `ms-playwright`. Liegt er
woanders: `CHROMIUM=/pfad/zu/chrome node etiketten.mjs`.
