# Karussells im Bild des Reels

Stand 10.11.2026. Karussell-Folien (1080×1350) entstehen seither in Remotion, mit
derselben Bühne wie das Reel «Selbstversuch» (SELBSTVERSUCH.md), als Standbilder.

Auslöser war Fynns Rückmeldung vom 10.11.: Die Posts bisher seien «noch etwas zu
wenig professionell bzw zu wenig cachend», das Reel vom selben Tag sehe «hammer»
aus, «orientier dich an professionalität». Die Folien davor waren HTML-Vorlagen im
Vollbild-Stil, gerendert mit `marketing-arbeiter/werkzeug/render.mjs`.

## Was gleich ist wie im Reel

- **Bühne** (`Buehne` aus `src/selbstversuch/teile.tsx`): Russ als Grund, ein
  warmes Licht, schräge Lichtbahnen, Korn, Vignette.
- **Glas-Fenster im Raum** (`BildFenster`, `Karte`): leicht gedreht, mit Kante und
  Schatten. Eine App-Ansicht liegt als Ausschnitt in so einem Fenster, nie als
  ganzer Bildschirm.
- **Schlagzeilen** in Schibsted 800, zwei Zeilen, die zweite in Hellrot. Eine
  Zeile mit `*…*` wird Hellrot, `|` bricht um (`zerlege`).
- **Kicker** als Pille oben, **Chips** für Zahlen und Wege.
- Statt des Fortschritts der Tage stehen oben die Abschnitte des Karussells
  (welche Folie von wie vielen), unten Zeichen und Wortmarke, auf Folie 1
  «Wischen».

## Regeln

- **Kein Foto aus der Bibliothek ohne Eintrag** (CLAUDE.md «Jedes Foto nur
  einmal»). Am 10.11. war keines frei. Die Folien tragen deshalb Schrift, Grafik
  und App-Ansichten aus dem Demo-Konto. Kommt später ein Foto dazu, geht es über
  `marketing-arbeiter/werkzeug/fotos.mjs eintragen`, denn dieser Weg läuft nicht
  über `render.mjs`.
- **App-Ansicht heisst Demo-Konto.** Jede Folie mit einem Ausschnitt trägt
  «App-Ansicht aus dem Demo-Konto», die Beschriftung sagt es auch. Die Ansicht
  liegt als Kopie in `public/karussell/`, damit eine gepostete Folie später gleich
  rendert, auch wenn die Website ihr Bild neu aufnimmt.
- **Texte und Zahlen stehen in einer Datei ohne React** (`<name>Daten.ts`). Die
  Folien lesen sie, und `texteImBild()` gibt alles an die Prüfung von Marke &
  Recht (`pruefeText`, Art `instagram`).
- **Eine Zahl im Bild ist gerechnet oder steht in der App-Ansicht.** Beispiele
  sind als Beispiel angeschrieben, mit der Person, für die sie gelten.
- **Standbilder als `<Composition durationInFrames={1} fps={30}>`**, nicht als
  `<Still>` (SELBSTVERSUCH.md, Fallen).
- **JPEG**, weil Instagram nur JPEG nimmt.

## Aufbau

| | |
|---|---|
| Bausteine | `src/karussell/teile.tsx`: `Folie`, `Kicker`, `Schlagzeile`, `Unterzeile`, `Hinweis`, `Geist`, `BildFenster`, `Karte`, `Knopf`. Rand `L` 84 px, Inhalt `B` 912 px. |
| Ein Karussell | `src/karussell/<Name>.tsx` (Folien als Liste) und `<name>Daten.ts` (Texte, Zahlen) |
| Anmeldung | `src/Root.tsx`: je Folie eine Komposition `Karussell<Name><Nummer>` |
| Rendern | `node werkzeug/karussell.mjs <Name> [--folien=1,3]` → `out/karussell-<name>/<name>-folie-<n>.jpg` und `bogen.jpg` |

`BildFenster` nimmt Reihen von Ausschnitten (`{x, y, b, h}` in Pixeln der Ansicht)
und setzt sie im gleichen Massstab untereinander. `striche` unterstreicht eine
Stelle in Hellrot, gemessen ab dem ersten Ausschnitt der Reihe.

## Karussell «Ernährung: Ruhetag oder Long Run?»

Für Mi 11.11.2026, 18:30, anstelle von «Über uns» (Fynn, 10.11.: «ich denke nicht
dass es das schon braucht»; zurückgestellt, nicht gestrichen). Sieben Folien.

| Folie | Inhalt | Beleg im Code |
|---|---|---|
| 1 | «Ruhetag oder Long Run: Isst du gleich viel?» 2'436 gegen 3'952 kcal, Beispiel mit Person und ±10 % | `web/lib/tdee.ts` (`berechneTdee`), nachgerechnet |
| 2 | Der Bedarf in vier Teilen: Grundumsatz, Alltag aus Schritten, Training von Uhr und Plan, Verdauung. Geplante Einheiten zählen am Morgen mit, jede einmal | `web/lib/tdee.ts`, `web/lib/bedarfTraining.ts` |
| 3 | Was heute noch fehlt (App-Ansicht «noch 1'190 kcal»), dasselbe für Kohlenhydrate, Protein, Fett | `web/app/ernaehrung/page.tsx` |
| 4 | Mahlzeiten per Foto, Text oder Sprachnachricht; Portion und Nährwerte schätzt der Coach | `web/lib/meal.ts`, Satz auf `/ernaehrung` |
| 5 | Esstipps nur an Tagen, an denen es zählt; drei Stufen, wörtlich wie auf `/coach` | `web/lib/essensvorschlag.ts` (`ESSEN_HINWEISE_ANZEIGE`) |
| 6 | Essplan für sieben Tage auf Wunsch: aufs Training abgestimmt, jede Woche anders, Einkaufsliste, Allergien, PDF | `web/lib/essplan.ts`, `essplanVielfalt.ts`, `essplanPdf.ts` |
| 7 | Schluss mit Angebot (14 Tage kostenlos, ohne Karte, ab Abschluss der Einrichtung) | `web/lib/probezeit.ts` |

**Die Beispielzahlen** sind mit der Funktion der App gerechnet: Mann, 70 kg,
178 cm, Jahrgang 1996, 6'000 Schritte im Alltag; der Long Run 120 Minuten bei
5:45/km als geplante Einheit. Ruhetag 2'436 kcal, Long Run 3'952 kcal
(Grundumsatz 1'668, Alltag 567, Training 1'391, Verdauung 326). Die App nennt
dazu die Spanne 2'200 bis 2'700 und 3'550 bis 4'350 kcal, auf der Folie «rund
±10 %». Nachrechnen, mit Exit 1 bei einer Abweichung:

```bash
cd web && node --experimental-strip-types --import ./tests/register.mjs ../video/werkzeug/ernaehrung-zahlen.mjs
```

**Bewusst nicht im Bild:** «Ohne das, was du nicht isst» für den Essplan. Hart
geprüft sind Ernährungsform und Allergien, deshalb steht dort «Achtet auf
Allergien». Auch kein Abnehm-Versprechen: Die Beschriftung sagt «eine
Orientierung für dein Training, keine Diät».

**Geprüft am 10.11.:** alle 76 Texte im Bild und die Beschriftung (1'206 Zeichen,
5 Hashtags) durch die echte `pruefeText` ohne Befund; die Gegenprobe mit
«30 Tage kostenlos» wird gesperrt. Jede Folie in voller Grösse angesehen. Die
Beschriftung liegt bei den Folien in der Auslieferung, nicht im Repo.

## Ein neues Karussell

1. `src/karussell/<name>Daten.ts` mit `VON`, den Texten je Folie und
   `texteImBild()`.
2. `src/karussell/<Name>.tsx`: je Folie eine Komponente aus den Bausteinen, am
   Ende die Liste exportieren.
3. In `src/Root.tsx` die Liste wie `ERNAEHRUNG` anmelden.
4. `node werkzeug/karussell.mjs <Name>`, den Bogen und jede Folie in voller
   Grösse ansehen: Überlappt etwas, liegt ein Strich unter dem richtigen Wort?
5. Texte im Bild und Beschriftung durch `pruefeText` (Art `instagram`).
