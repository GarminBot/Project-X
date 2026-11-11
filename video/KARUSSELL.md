# Karussells im Bild des Reels

Stand 11.11.2026. Karussell-Folien (1080×1350) und die Titelbilder der Reels
(1080×1920) entstehen in Remotion, mit derselben Bühne wie das Reel
«Selbstversuch» (SELBSTVERSUCH.md), als Standbilder.

Auslöser war Fynns Rückmeldung vom 10.11.: Die Posts bisher seien «noch etwas zu
wenig professionell bzw zu wenig cachend», das Reel vom selben Tag sehe «hammer»
aus, «orientier dich an professionalität». Zum ersten Karussell in diesem Bild
(Ernährung) am 11.11.: «Der ernährungsplst sieht hammer aus!!», die weiteren Posts
sollen gleich aussehen. Die Folien davor waren HTML-Vorlagen im Vollbild-Stil,
gerendert mit `marketing-arbeiter/werkzeug/render.mjs`. Die Routinen in der Cloud
bauen weiter so, Remotion läuft dort nicht.

## Was gleich ist wie im Reel

- **Bühne** (`Buehne` aus `src/selbstversuch/teile.tsx`): Russ als Grund, ein
  warmes Licht, schräge Lichtbahnen, Korn, Vignette.
- **Glas-Fenster im Raum** (`BildFenster`, `Karte`): leicht gedreht, mit Kante und
  Schatten. Eine App-Ansicht liegt als Ausschnitt in so einem Fenster, nie als
  ganzer Bildschirm.
- **Schlagzeilen** in Schibsted 800, zwei oder drei Zeilen, das Ende in Hellrot.
  `*…*` färbt Wörter Hellrot, `|` bricht um (`zerlege`).
- **Kicker** als Pille oben, **Chips** für Zahlen und Wege.
- Statt des Fortschritts der Tage stehen oben die Abschnitte des Karussells
  (welche Folie von wie vielen), unten Zeichen und Wortmarke, auf Folie 1
  «Wischen».

## Regeln

- **Kein Foto aus der Bibliothek ohne Eintrag** (CLAUDE.md «Jedes Foto nur
  einmal»). Die Folien tragen Schrift, Grafik und App-Ansichten aus dem
  Demo-Konto. Kommt später ein Foto dazu, geht es über
  `marketing-arbeiter/werkzeug/fotos.mjs eintragen`, denn dieser Weg läuft nicht
  über `render.mjs`. Wird ein Beitrag ohne seine Fotos neu gebaut, gibt
  `fotos.mjs freigeben <beitrag>` sie zurück.
- **App-Ansicht heisst Demo-Konto.** Jede Folie mit einem Ausschnitt trägt
  «App-Ansicht aus dem Demo-Konto», die Beschriftung sagt es auch.
- **Ein Ausschnitt bleibt scharf.** Im Fenster steht er höchstens rund 1.5-fach
  vergrössert. Die Ansichten der Website (`site/public/bilder`) sind 1200 px
  breit: für grosse Ausschnitte die doppelt aufgelöste Aufnahme nehmen
  (`public/screens/plan-desktop.png`, 2880 px, aus dem Launch-Video) oder die
  Ansicht einmal sauber hochrechnen (`node werkzeug/karussell-ansicht.mjs <name>`,
  schreibt `public/karussell/<name>-gross.png`). Eine Kopie der Ansicht liegt in
  `public/karussell/`, damit eine gepostete Folie später gleich rendert.
- **Texte und Zahlen stehen in einer Datei ohne React** (`<name>Daten.ts`). Die
  Folien lesen sie, und `texteImBild()` gibt alles an die Prüfung von Marke &
  Recht (`pruefeText`, Art `instagram`).
- **Eine Zahl im Bild ist gerechnet, steht in der App-Ansicht oder im Abstract
  der genannten Studie.** Beispiele und Schemas sind so angeschrieben.
- **Standbilder als `<Composition durationInFrames={1} fps={30}>`**, nicht als
  `<Still>` (SELBSTVERSUCH.md, Fallen).
- **JPEG**, weil Instagram nur JPEG nimmt.

## Was die Prüfung sperrt, auch wenn es harmlos gemeint ist

Gefunden am 11.11.2026, jeweils umformuliert statt übergangen:

- Eine Quellenzeile wie «Rønnestad & Mujika 2014 · Scand J Med Sci Sports»: acht
  Wörter am Stück wie im internen Quellenverzeichnis. Das Jahr steht deshalb
  hinten.
- «Die App stellt Diagnosen.» und «Die App ersetzt den Arzt.», auch als Zitat
  eines Mythos, der gleich widerlegt wird. Der Mythos heisst jetzt «Die KI weiss,
  was mir fehlt.», und die Beschriftung sagt «Sniixx stellt keine Diagnosen.»
  Die Beschriftung im Postingplan trug den alten Satz, sie ist mit angepasst.

## Aufbau

| | |
|---|---|
| Bausteine | `src/karussell/teile.tsx`: `Folie`, `Kicker`, `Schlagzeile`, `Unterzeile`, `Hinweis`, `Geist`, `BildFenster`, `Karte`, `Knopf`. Rand `L` 84 px, Inhalt `B` 912 px. |
| Muster | `src/karussell/muster.tsx`: `Schluss` (Schlussfolie), `ZeilenKarte`, `WerteKarte`, `BalkenKarte`, `MythosKarte`, `FaktMarke`, `Chips` |
| Gemeinsame Texte | `src/karussell/gemeinsamDaten.ts`: das Angebot der Schlussfolie, der Hinweis zur App-Ansicht |
| Ein Karussell | `src/karussell/<Name>.tsx` (Folien als Liste) und `<name>Daten.ts` (Texte, Zahlen, Belege) |
| Anmeldung | `src/karussell/index.ts`: Name und Folien. `src/Root.tsx` macht daraus je Folie die Komposition `Karussell-<Name>-<Nummer>`. |
| Rendern | `node werkzeug/karussell.mjs <Name> [--folien=1,3]` → `out/karussell-<name>/<name>-folie-<n>.jpg` und `bogen.jpg` |

`BildFenster` nimmt Reihen von Ausschnitten (`{x, y, b, h}` in Pixeln der Ansicht)
und setzt sie im gleichen Massstab untereinander. `striche` unterstreicht eine
Stelle in Hellrot, `rahmen` zieht einen roten Rahmen um eine Karte oder ein Band,
`ausblenden` lässt den Inhalt unten auslaufen (ein Chat geht weiter).

## Was es gibt

| Name | Folien | Für | Inhalt |
|---|---|---|---|
| `Ernaehrung` | 7 | Mi 11.11.2026 | «Ruhetag oder Long Run: Isst du gleich viel?» |
| `Forschung-4` | 5 | Mo 16.11. | Kraft: Laufökonomie (Rønnestad & Mujika 2014), Verletzungen (Lauersen et al. 2014) |
| `Mythen` | 8 | Mi 18.11. | Sechs Mythen zu den Daten, je Mythos und Fakt |
| `Forschung-5` | 4 | Mo 23.11. | Tapering (Bosquet et al. 2007) |
| `Dazwischen` | 3 | Mi 25.11. | Eine Änderung sagt man dem Coach, mit dem Chat aus dem Demo-Konto |
| `Gleiche-Frage-Titel` | 6 | Reels ab Fr 13.11. | Titelbilder der Folgen 1 bis 5 und die Schlusskarte, 1080×1920 |

Die vier Karussells vom 16. bis 25.11. und die Titelbilder ersetzen die Fassungen
vom 25.10. Aussagen und Zahlen sind dieselben; im jeweiligen `<name>Daten.ts`
steht, wo sie belegt sind (Abstracts, Datenschutzerklärung, FAQ). Neu sind die
Schlussfolien mit 14 statt 30 Tagen und der Verzicht auf Fotos: `sport-fitness`,
`sport-hyrox` und `laeufer-paar` sind dadurch im Register wieder frei.

Offen: Das Video der Folge 5 von «Gleiche Frage» endet noch mit der alten
Schlusskarte (Foto der Hängebrücke, `src/gleiche-frage/GleicheFrage.tsx`, `Ende`).

### Ernährung: die Beispielzahlen

Gerechnet mit der Funktion der App: Mann, 70 kg, 178 cm, Jahrgang 1996, 6'000
Schritte im Alltag; der Long Run 120 Minuten bei 5:45/km als geplante Einheit.
Ruhetag 2'436 kcal, Long Run 3'952 kcal (Grundumsatz 1'668, Alltag 567, Training
1'391, Verdauung 326). Die App nennt dazu die Spanne 2'200 bis 2'700 und 3'550
bis 4'350 kcal, auf der Folie «rund ±10 %». Nachrechnen, mit Exit 1 bei einer
Abweichung:

```bash
cd web && node --experimental-strip-types --import ./tests/register.mjs ../video/werkzeug/ernaehrung-zahlen.mjs
```

Bewusst nicht im Bild: «Ohne das, was du nicht isst» für den Essplan. Hart
geprüft sind Ernährungsform und Allergien, deshalb steht dort «Achtet auf
Allergien». Auch kein Abnehm-Versprechen: Die Beschriftung sagt «eine
Orientierung für dein Training, keine Diät».

## Ein neues Karussell

1. `src/karussell/<name>Daten.ts` mit `VON`, den Texten je Folie, den Belegen im
   Kopfkommentar und `texteImBild()`.
2. `src/karussell/<Name>.tsx`: je Folie eine Komponente aus Bausteinen und
   Mustern, am Ende die Liste exportieren.
3. In `src/karussell/index.ts` eintragen.
4. `node werkzeug/karussell.mjs <Name>`, den Bogen und jede Folie mit einer
   App-Ansicht in voller Grösse ansehen: Überlappt etwas, sitzt ein Rahmen auf
   der richtigen Karte, ist der Ausschnitt scharf?
5. Texte im Bild und Beschriftung durch `pruefeText` (Art `instagram`). Ein
   Befund wird umformuliert, nicht übergangen.
6. Im Postingplan nur den eigenen Eintrag ändern, aus der gelesenen
   veröffentlichten Fassung, und die Prüfsummen der neuen Bilder vergleichen.
