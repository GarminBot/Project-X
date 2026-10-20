# Auftrag: Marketing-Website — sniixx.com vor der App

**Stand:** 2026-09-21 · **Umbau vom 21.09.2026:** die Seite hat jetzt Fotos, Bewegung und ein eigenes, kleines Skript — auf ausdruecklichen Wunsch, gegen die Entscheide M3 und M11 vom 15.09., die damit revidiert sind. Was genau, warum und was es kostet, steht in **Abschnitt 9**. Der Rest dieses Dokuments beschreibt den Stand davor und bleibt als Begruendung stehen.

**Nachtrag 26.09.2026:** alle Fotos in der Schweiz aufgenommen (Ort im Manifest, Wächter), ein Panorama-Band als Bildpause, und die Parallaxe läuft wieder. Sie stand seit dem 21.09. still, **Abschnitt 10**.

**Nachtrag 20.10.2026:** die Kacheln der Sportarten tragen Fotos, die Fynn selbst gewählt hat — sechs davon aus dem Ausland, damit gilt die Schweiz-Regel für `sport-*` nicht mehr; Hyrox und Fitness sind nicht mehr Sprung und Kletterer. „Skifahren (Langlauf)“ heisst „Langlauf“. **Abschnitt 11.**

**Stand davor:** 2026-09-16 · **Status:** Phase 0 bis 4 gebaut und abgenommen. Geruest, Texte, Bilder, Feinschliff und die Wechsel-Vorbereitung. **Der offene Punkt aus Phase 3 ist geloest:** mit `"framework": null` faellt Vercels Next-Builder weg, der den Export nach unserem Build Command neu erzeugt hatte — die Startseite liefert jetzt 66'560 statt 172'413 Zeichen und kein einziges Skript aus. 54 Waechter gruen. **Offen ist nur noch eine Einstellung:** `app.sniixx.com` dem App-Projekt zuweisen (Punkt 1.1 der [WECHSEL-CHECKLISTE.md](WECHSEL-CHECKLISTE.md)). Danach ist der Wechsel ein Abend.

**Entschieden am 15.09.2026:** Richtung A mit Schibsted Grotesk und der Wortmarke „sniixx" (die beiden i in Grün) als Logo. Keine Fotos, kein Video, kein fremdes Logo — Bilder sind ausschliesslich Screenshots aus einem Demo-Konto und selbst gesetzte Grafiken (als HTML, nicht als SVG — Abschnitt 4 sagt warum). Die Vorschau der zwei Richtungen liegt als Artefakt vor (claude.ai/artifact/VrwhehNPeCDfJF1XZ2hhsE).

**Ziel in einem Satz:** Eine eigenständige, statische Website unter sniixx.com, die erklärt, was Sniixx anders macht, Vertrauen aufbaut (Wissenschaft, Daten, Ehrlichkeit), die Probezeit verkauft und jede Frage beantwortet, bevor sie im Chat landet — gebaut, während die App unverändert auf sniixx.com weiterläuft, und umgeschaltet erst, wenn die Seite fertig ist.

**Was das NICHT ist:** kein Umbau der App, keine Migration, kein Anfassen der Anmeldung. Die App bleibt bis zum Wechsel exakt so, wie sie ist; die Startseite `/start` in der App bleibt bis dahin die echte Startseite. Der Wechsel selbst (Domains tauschen, `APP_URL`, Anbieter) ist ein eigener Termin, Abschnitt 6.

| Phase | Inhalt | Ergebnis | Stand |
|---|---|---|---|
| 0 | Gerüst: eigenes Projekt, Übergangsadresse, Tokens, Rechtstexte, Wächter | leere, aber deployte Seite mit Kopf, Fuss, Datenschutz/Impressum/AGB | offen |
| 1 | Text: Startseite und Unterseiten als Markdown, FAQ, Preise, Geräte | vollständiger Inhalt, Bilder als Platzhalter | offen |
| 2 | Bilder: Screenshots aus einem Demo-Konto, SVG-Grafiken, OG-Bild, Wortmarke als SVG | jede Fläche hat ihr Bild | offen |
| 3 | Feinschliff: Design, Responsive-Audit, Dunkelmodus, Barrierefreiheit, SEO, Performance | abnahmefertig | **gebaut** |
| 4 | Wechsel-Vorbereitung: `app.sniixx.com`, Wechsel-Zweig in der App, Checkliste | der Wechsel dauert einen Abend | **gebaut** (ausser `app.sniixx.com` — das ist eine Einstellung im Vercel-Projekt) |
| 5 | später: Wissens-Seiten aus dem Referenzdokument, Englisch | — | nach dem Wechsel |

**Arbeitsweise:** Phasen einzeln, nach jedem Block Zusammenfassung und Stopp. Null Agenten — Texte, Grafiken und Prüfungen mache ich selbst. Eigener Worktree `marketing` (`sh scripts/worktree.sh marketing`), Commits nur mit expliziten Pfaden. Produktionsdaten nur lesend; Screenshots ausschliesslich aus einem Wegwerf-Konto mit erfundenen Daten, nie von einem echten Athleten.

---

## 1. Befund — was heute da ist

- **Die Startseite ist Text.** `web/content/landing.md`, 81 Zeilen, neun Abschnitte, ein Knopf, keine Bilder, keine FAQ, keine Unterseiten. Sie erfüllt heute die TWINT-Bedingung (erreichbar, Preise in CHF) und mehr nicht.
- **Ein Wächter schützt sie vor unbelegten Zusagen.** `web/tests/startseite.test.mjs` führt eine Verbotsliste („DSGVO", „kostenlos starten", „offizielle Garmin", „jede Uhr", „Athleten vertrauen" …) und prüft die genannte Probezeit gegen `PROBEZEIT_TAGE` im Code. Dieses Prinzip bleibt und wird auf die neue Seite übertragen.
- **Die Rechtstexte sind Markdown** in `web/content/` (Datenschutz, Impressum, AGB) und bei Google, Stripe und Apple unter sniixx.com hinterlegt. Sie müssen nach dem Wechsel dort erreichbar bleiben — in einer Kopie.
- **Die App hat ein Design-System, die Website bekommt ein eigenes.** Die App nutzt Space Grotesk und Geist auf kühlem Grau mit Moosgrün. Für die Website war die Vorgabe: andere Schrift, anderes Design, nichts, was nach KI aussieht. Entschieden ist Richtung A („Fahrplan", M11): Schibsted Grotesk als einzige Familie, Weiss und Tinte statt Grau, dasselbe Tannengrün als einziger Akzent, damit Website und App als ein Produkt erkennbar bleiben.
- **Bilder gibt es keine.** Im Repo liegt nur das Zeichen (`web/public/marke/`, SVG und PNG). Kein Foto, kein Screenshot, kein Video. Alles Visuelle entsteht neu (Abschnitt 4).
- **Was Dritte von der Seite verlangen:** TWINT (erreichbar, nicht passwortgeschützt, Impressum mit Name/Rechtsform/Adresse, Preise in CHF), Google-Verifizierung (Startseite und Datenschutz unter sniixx.com), Apple (öffentliche Datenschutz-URL), COROS-Antrag (sniixx.com als Domain). Alles davon ist mit dieser Seite erfüllbar, nichts davon zwingt zu einem Kompromiss.

## 2. Entscheidungen — Empfehlung gilt, wenn du nichts anderes sagst

| Nr. | Frage | Empfehlung | Warum |
|---|---|---|---|
| **M1** | Technik | **Next.js, statisch exportiert, im Ordner `site/` als eigenes Vercel-Projekt** (Root-Verzeichnis `site`). Alternative: Astro. | Gleiche Werkzeuge wie die App (TypeScript, Tailwind, node:test), gleicher Markdown-Leser, gleiche Wächter-Tests. Kein Server, keine Datenbank, kein Cookie: die Seite liest per Konstruktion keine Athletendaten. Astro wäre für reine Inhaltsseiten das schlankere Werkzeug, ist aber ein zweites Ökosystem für ein Ein-Personen-Projekt. |
| **M2** | Inhaltsformat | **Jeder Abschnitt eine Markdown-Datei unter `site/content/`**, FAQ als Frage-Antwort-Datei, Layout und Bilder in TSX. Rechtstexte werden aus `web/content/` gelesen, nicht kopiert. | Du änderst Texte weiter direkt auf GitHub, wie heute bei `landing.md`. Eine Wahrheit für die drei Rechtstexte; die App und die Website rendern dieselben Dateien. |
| **M3** | Bilder | **(a) Echte Screenshots der App** aus einem Demo-Konto mit glaubwürdigen, erfundenen Daten — hell und dunkel, Handy und Laptop. **(b) Selbst gezeichnete SVG-Grafiken** (Datenfluss Uhr → Tresor → Regeln → Coach, der Trainingsbogen, die Tagesachse). ~~Keine Fotos, kein Video, keine Stockfotos~~ — **revidiert am 21.09.2026 (Abschnitt 9): Fotos ja, aus Unsplash, als austauschbare Plaetze; eigene Fotos ersetzen sie unter demselben Namen.** | Screenshots sind bei einem Produkt das stärkste Bild, weil sie nicht lügen können. SVG-Grafiken skalieren, sind im Dunkelmodus richtig und wiegen nichts. Stockfotos waren der sicherste Weg, wie jede andere Seite auszusehen — deshalb tragen sie jetzt nur die Stimmung (Hero, Schluss, Koepfe der Unterseiten, die Fotowand der Sportarten), waehrend jeder Beweis weiterhin ein Screenshot ist. |
| **M4** | Geräte-Logos | **Wortmarken als Text**, keine fremden Logos; die Geräte-Tabelle nennt den Stand ehrlich (im Einsatz / vorbereitet). | Garmin, WHOOP und Oura verlangen für Logos eine Freigabe. Strava schreibt seine Attribution vor — die steht in der App, wo sie hingehört. Ein Text-Streifen mit Status sagt mehr als sechs Logos. |
| **M5** | Kontakt | **Entschieden (15.09.): iCloud+ mit eigener Domain**, Adressen `coach@sniixx.com` und `hallo@sniixx.com`; dazu dein Telegram-Kanal, kein Formular. Die DNS-Schritte stehen in DEPLOYMENT.md Abschnitt 15; du richtest es selbst ein. | Eine statische Seite hat kein Backend für Formulare; ein Formular-Dienst wäre ein weiterer Drittanbieter mit Datenschutz-Absatz. iCloud+ ist schon bezahlt, die Adressen liegen im Postfach, das du ohnehin liest. Heute landet Post an `@sniixx.com` beim Resend-Empfang und ist nur im Resend-Dashboard lesbar — bis zur Umstellung steht die Adresse deshalb schon auf der Seite, aber die Antwort kommt erst, wenn du dort nachsiehst. |
| **M6** | Sprache | **Deutsch, Schweizer Schreibweise, Du.** Struktur so anlegen, dass Englisch später ein zweiter Inhaltsordner ist, nicht ein Umbau. | Die App ist Deutsch, die Tester sind Schweizer, die Rechtstexte sind Deutsch. Eine halbe Übersetzung wäre schlechter als keine. |
| **M7** | Messung | **Vercel Web Analytics** — cookielos, aggregiert, ohne Banner. Kein Google Analytics, kein Pixel. Ein Absatz dazu in die Datenschutzerklärung. | Du willst wissen, ob jemand kommt und wo er abspringt. Alles, was ein Cookie braucht, braucht einen Banner, und ein Banner ist auf einer Seite, die Datenschutz als Argument führt, ein Widerspruch. |
| **M8** | Übergangsadresse | **`neu.sniixx.com`** mit `noindex`, ohne Passwort. | Auf der Seite steht nichts Geheimes. `noindex` verhindert, dass Google die halbfertige Seite vor der echten kennt. Falls du sie ganz privat willst: Vercel Authentication ist kostenlos und lässt nur dich rein. |
| **M9** | Gründer | **Ein kurzer Abschnitt „Wer dahinter steht"** mit deinem Text (fünf bis acht Sätze), ohne Foto. | Sniixx ist eine Einzelfirma. Ein Gesicht und der Grund, warum es das Produkt gibt, sind bei einem neuen Anbieter das glaubwürdigste Vertrauenssignal, glaubwürdiger als jede Zahl. |
| **M10** | Wissens-Seiten | **Nach dem Wechsel** (Phase 5): eigene Seiten zu Periodisierung, Zonen, Tapering, Erholung, RED-S, abgeleitet aus dem Referenzdokument. | Das ist der Inhalt, den Suchmaschinen finden, und er liegt schon im Repo. Vor dem Wechsel wäre er Ballast auf dem Weg zur fertigen Seite. |
| **M11** | Designrichtung | **Entschieden (15.09.): A, „Fahrplan".** Schibsted Grotesk für alles (400 im Text, 800 im Titel), tabellarische Ziffern nur in Tabellen und Preisen; Papier Weiss, Tinte `#121615`, Grau mit Grünstich `#505854`, Haarlinie `#dadfdb`, Akzent Tannengrün `#1e5c3f`; Linien nur in Tabellen, keine Karten, keine Rundungen ausser Knöpfen; ~~keine Bewegung ausser einem leisen Einblenden~~. Logo ist die Wortmarke „sniixx", die beiden i in Grün. **Revidiert am 21.09.2026 (Abschnitt 9):** dieselben Farben und dieselbe Schrift, dazu Bewegung (Einblenden, Staffelung, Parallaxe, Seitenwechsel), ein Nacht-Abschnitt in Tannengruen, Fotos mit Schleier, weiche Tafeln fuer Preise. Verlauf nur als Schleier ueber Fotos, Glas nur auf der Kopfzeile, EIN Schatten als Token — der Waechter haelt das fest. | Am Bild entschieden, nicht am Text: beide Richtungen lagen als Vorschau mit echten Schriften vor. Die Verbotsliste (kein Verlauf, kein Violett, kein Creme mit Serifen, keine Icon-Karten, keine Emojis, nichts zentriert, keine Inter oder Space Grotesk, keine Stockfotos, keine Superlative) gilt als Wächter für Phase 3 — seit dem 21.09. mit den zwei Ausnahmen aus Abschnitt 9 (Schleier, Schatten) und ohne das Stockfoto-Verbot. |

Offen ist noch **M9** (dein Text, fünf bis acht Sätze — kann auch später kommen, der Abschnitt wartet dann). M5 ist entschieden: iCloud+, `coach@` und `hallo@sniixx.com`. M3 ist entschieden: keine Fotos, kein Video.

## 3. Die Seiten — Abschnitt für Abschnitt

### Startseite (eine lange Seite)

1. **Kopfzeile:** Zeichen, Navigation (Funktionen, Geräte, Wissenschaft, Preise, FAQ), rechts „Anmelden" und der Knopf „30 Tage kostenlos testen". Beide Knöpfe zeigen auf die App-Adresse aus EINER Variable — heute `sniixx.com`, nach dem Wechsel `app.sniixx.com`.
2. **Hero:** Titel („Ein Trainingsplan, der weiss, was gestern war" bleibt der Ausgangspunkt), Untertitel, ein Knopf, darunter der Satz zur Probezeit (ohne Karte, beginnt mit der Einrichtung). Rechts oder darunter das Dashboard als Screenshot, Handy im Vordergrund.
3. **Vertrauensstreifen:** die Geräte als Text mit Stand, dazu drei Fakten, die stimmen: Regeln als Dokument, eine Quelle für jede Zahl, Daten in Zürich.
4. **Das Problem:** der Plan hält, bis das Leben dazwischenkommt (der bestehende Text, gekürzt). Daneben die Beispielwoche als Raster: Match, kurze Nacht, Sitzung — und was der Plan daraus macht.
5. **So funktioniert es, in vier Schritten:** Geräte verbinden — zehn Schritte einrichten, fünf Minuten — der Coach plant — er meldet sich von selbst. Jeder Schritt mit einem kleinen Screenshot.
6. **Was anders ist:** drei Absätze mit Grafik: die Regeln stehen im Dokument (Datenfluss-Grafik), eine Zahl hat eine Quelle, der Coach ändert deinen Plan statt ihn zu kommentieren (Chat-Ausschnitt als Screenshot).
7. **Funktionen als Tagesfahrplan:** sechs Zeilen mit Uhrzeit, Titel, zwei Sätzen und Bild — ein Dienstag aus dem Demo-Konto in der Reihenfolge, in der es passiert (06:50 Überlastung, 06:52 Morgennachricht, 07:05 Plan, 12:11 Coach, 15:30 Ernährung, Analyse jederzeit). Der Reihe nach: Trainingsplan auf die Uhr, Coach im Chat und auf Telegram (Text, Sprache, Foto), Analyse (Fitness, Ermüdung, Form, Zonen), Morgennachricht, Ernährung (Foto, Cronometer, Nährwerte gerechnet), Überlastung (gerechnet, nicht geraten). Jede Zeile verlinkt auf ihren Abschnitt in `/funktionen`.
8. **Für wen:** die neun Sportarten als Liste aus dem Code, Einsteiger bis Elite, Hybrid ausdrücklich. Ehrlich dazu: die Trainingslogik ist für alle neun real, die Tester sind heute Läufer, Radfahrer und ein MX-Fahrer.
9. **Die Wissenschaft dahinter:** das Referenzdokument als Argument — rund fünfzig nummerierte Regeln, jede mit Begründung, in Code gerechnet; das Sprachmodell formuliert. Mit Link auf `/wissenschaft`.
10. **Deine Daten:** kurz, in drei Sätzen, mit Link auf die Datenschutzerklärung — Schweiz, verschlüsselte Zugangsdaten, Export und Löschung selbst, und der ehrliche Satz, dass Trainingsdaten an ein Sprachmodell gehen.
11. **Preise:** zwei Karten (Monat 39 CHF, Jahr 399 CHF), Probezeit ohne Karte, Anrechnung der Resttage, Karte und TWINT, jederzeit kündbar zum Periodenende, Einladung bringt Probetage extra. Alle Zahlen aus dem Code (`lib/abo.ts`, `lib/probezeit.ts`, `lib/empfehlungen.ts`), nicht getippt.
12. **FAQ, die acht häufigsten**, aufklappbar, mit Link auf `/faq`.
13. **Wer dahinter steht** (M9).
14. **Schluss-Aufruf** und **Fusszeile:** Impressum, Datenschutz, AGB, Kontakt, Anmelden, Sprache.

### Unterseiten

- **`/funktionen`** — jeder Bereich ausführlich mit Screenshots hell/dunkel: Plan (Wochenband, Uhr-Übertragung, Wettkämpfe, Taper, GPX-Strecke), Coach (Chat, Telegram, Sprachnachrichten, Fotos, Werkzeuge), Analyse (die Klartext-Diagramme), Ernährung, Gesundheit und Überlastung, Athletinnen (Zyklus nur mit Einwilligung, RF-Regeln), Kalender.
- **`/geraete`** — die Geräte-Tabelle mit Stand und einem Absatz je Gerät, inklusive der ehrlichen Absätze zu Garmin (inoffizieller Zugang) und Apple Health (eigene Sync-App, TestFlight).
- **`/wissenschaft`** — das Referenzdokument erklärt: Aufbau, was gerechnet wird (Trainingslast, Überlastung, Tages-Gate), was das Modell darf und was nicht. Kein Auszug des Dokuments, das bleibt in der App unter `/framework`.
- **`/preise`** — die Preiskarten, das Empfehlungsprogramm, Antworten zu Zahlung und Kündigung.
- **`/faq`** — die vollständige Liste, gruppiert: Geräte, Coach, Daten und Sicherheit, Probezeit und Abo, Gesundheit. Mindestens zwanzig Fragen, darunter: Brauche ich eine Uhr? Warum Garmin ohne offizielle API? Ersetzt Sniixx einen Trainer oder Arzt? Wer sieht meine Daten? Was passiert nach der Probezeit? Gibt es eine iPhone-App? Was ist mit Apple Watch? Mehrere Sportarten? Was passiert bei Verletzung oder Krankheit? Wie kommt das Training auf die Uhr? Was, wenn ich Telegram nicht nutze?
- **`/ueber`** — Sniixx Intelligence, Künten, dein Text, Kontakt.
- **`/datenschutz`, `/impressum`, `/agb`** — aus `web/content/`, unverändert.
- **404-Seite**, `sitemap.xml`, `robots.txt`.

## 4. Bilder — was entstanden ist (Phase 2, gebaut am 15.09.2026)

- **Screenshots** aus dem Demo-Konto „Mara Wensch" (`mwensch@test.local`, nur in der lokalen Datenbank; die Saat mit 16 Wochen erfundener Trainings, Nächte, Plan, Chat und Mahlzeiten liegt in `site/werkzeug/bilder/seed-demo.mjs`): 14 Ausschnitte, je hell und dunkel, als WebP unter `site/public/bilder/` — das Dashboard auf dem Handy (Hero), die Zahlenreihe des Dashboards, die Verbindungen, Schritt 6 der Einrichtung, Wochenband und Saison auf `/plan`, drei Chat-Ausschnitte (die Planänderung, die Tempo-Frage, die Kilometer-Frage), Trainingslast und Tages-Urteile auf `/analytics`, die Ernährungs-Bilanz, die Kalender-Freigaben, die Zyklus-Einstellung auf `/profil`. Ausschnitte bei 1024 px Breite fotografiert (auf 1200 px verkleinert), das Handy bei 390 px. Die hellen Bilder aller Seiten zusammen: 590 KB, das Budget wäre 1.5 MB je Seite (Wächter `site/tests/bilder.test.mjs`: Manifest gleich Dateien, beide Themen gleich gross, nichts auf Vorrat, kein echter Name).
- **Grafiken als HTML, nicht als SVG** (`site/components/grafik/`): die Beispielwoche als Fahrplan-Tabelle (was dazwischenkommt, Plan vorher, Plan danach — an Stelle der Tagesachse als Illustration), die Regelkette R-14 (im Dokument, im Code, im Plan), der Datenfluss in voller Breite, das Sportarten-Raster aus `ZAHLEN.sportarten`. Entschieden, weil Text in einer SVG auf 350 px unlesbar wird — als HTML bricht er um, folgt dem Thema, und ein Vorleser bekommt Text statt eines Bilds. Den Trainingsbogen gibt es nicht als Illustration: er ist in den Screenshots echt.
- **Die Morgennachricht** als nachgestellte Messenger-Ansicht (`site/components/Telegram.tsx`, Texte in `site/lib/nachrichten.ts`): der Wortlaut ist die Morgennachricht des Demo-Kontos vom 15.09.; für „Gesundheit und Krankheit" eine nachgestellte Unterhaltung nach Abschnitt 11.2 des Referenzdokuments, so beschriftet.
- **OG-Bild** 1200 × 630 (`site/public/og.png`: Wortmarke, Hero-Titel, Adresse — bewusst ohne Screenshot, damit es in jeder Vorschau lesbar bleibt), **Touch-Icon** (180 px) und **32-px-Favicon** aus `favicon.svg`; im Layout eingetragen, jede Seite erbt Titel und Beschreibung in die Vorschaukarte.
- **Neu schiessen:** `site/werkzeug/bilder/README.md` — eigenes Paket für Playwright (damit es nicht in den Vercel-Bau wandert), sharp aus `web/node_modules`, Ausschnitte an Ankern statt Pixeln, Bypass nur lokal.
- **Zwei Layout-Entscheidungen dabei:** die vier Schritte stehen in zwei Spalten statt vier (in vier wären die Bilder unlesbar), der Datenfluss unter dem Wissenschafts-Text in voller Breite statt daneben (fünf Kästen passen in keine halbe Spalte). Und ein Fund aus Phase 1: bei 768 px rollte jede Seite seitlich, weil im Kopf der Knopf neben die Navigation nicht passte — dort zeigt der Kopf jetzt nur „Anmelden".
- **Nach der ersten Sichtung überarbeitet, selber Tag:** die Beispielwoche ist ein Raster statt einer Tabelle (`table-fixed` stapelte im Dunkelmodus die Wochentage senkrecht: M/o, T/A/G), die Funktionen sind ein Tagesfahrplan statt einer Kartenreihe, und die Saat reicht 16 statt 8 Wochen zurück — die Trainingslast zeigt 84 Tage und begann sonst am linken Rand bei null. Das Bild steht dabei bis 1024 px unter dem Text: mit drei Spalten blieben dem Text bei 768 px keine 170 px, und „Morgennachricht" lief ins Bild.
- **Die längere Saat hatte einen Preis, und der ist die Lehre daraus:** alle Zufallswerte kommen aus EINER Folge, acht zusätzliche Wochen davor verschieben jede spätere Ziehung. Der Faktor je Kalenderwoche blieb gleich, die gezogenen Werte nicht — im Bild stand danach „91.3 km", während das Dashboard daneben 83.2 km zeigte. Genau diese zwei Bilder stellt die Startseite als „dieselbe Zahl" nebeneinander. Behoben an der Wurzel: die Saat rechnet jetzt, was der Coach im Chat nennt, aus den erzeugten Einheiten (Kilometer der letzten sieben Tage, Longrun-Schnitt, die Nacht vor dem Longrun) statt es zu tippen, und bricht laut ab, wenn die Woche nicht mehr zum Satz passt. Zwei Wächter halten es fest: die zwei Bildbeschreibungen von `DieselbeZahl` müssen dieselbe Zahl nennen, und im Chat-Block der Saat darf keine getippte Kilometerzahl stehen.
- **Phase 3 hatte genau eine Bremse, und es war nicht das Layout.** Die drei Audits (Überschneidung bei 320/390/768/1024/1440/1920 px in beiden Themen, Kontrast, Tastatur) liefen ohne Befund, aber Lighthouse gab der Startseite eine Leistungsnote von **65**. Gemessen gegen die echte Auslieferung: 636 KB JavaScript in acht Teilen plus 103 KB RSC-Nutzlast im HTML, 1'410 ms blockierter Hauptthread — auf einer Seite, auf der nichts interaktiv ist. Jeder Aufklapper ist ein natives `<details>`, jedes Bild ein `<picture>`, jede Navigation ein `<a>`; es gibt im ganzen Projekt kein `"use client"`.
- **Deshalb nimmt `site/scripts/ohne-js.mjs` dem fertigen Export die Hydrierung ab** (als `postbuild` verdrahtet, läuft also auch bei Vercel): die Chunk-Tags, die RSC-Nutzlast und ihr Anstoss. **Was das kostet:** `next/link` navigiert nicht mehr im Browser, sondern lädt die Zielseite neu — bei zehn statischen Seiten von einem CDN kein Verlust. **Und die Grenze:** sobald irgendwo `"use client"` steht, braucht die Seite ihre Hydrierung, und das Skript würde sie stillschweigend kaputtmachen. Es bricht dann ab statt zu arbeiten, und ein Wächter hält dieselbe Bedingung schon vorher fest — ein toter Aufklapper fällt sonst erst dem Besucher auf.
- **Der zweite Fund kam erst beim Nachmessen:** nach den entfernten Tags sah Lighthouse weiterhin 17 KB Skript. Es war ein `<link rel="preload" as="script">` — ohne Tag wird nichts davon ausgeführt, der Browser holt es aber trotzdem. Ein Vorladen für etwas, das nie gebraucht wird, ist reine Last; Stripper und Wächter zählen deshalb beide Formen.
- **Der Live-Check hat den Fix zurückgeholt, und das ist der wichtigste Befund der Phase.** Nach dem ersten Deploy stand jedes Skript wieder in der ausgelieferten Seite, obwohl `out/` nachweislich sauber war. Gemessen statt vermutet: die Live-Fassung war Zeichen für Zeichen die aus `.next/server/app/` — **Next schreibt dieselben Seiten an zwei Orte**, und welchen der Host serviert, entscheidet er selbst. Der Kommentar in `next.config.ts` („Vercel liefert die Dateien aus `out/` aus") war schlicht falsch. Der Stripper bearbeitet jetzt beide Verzeichnisse und prüft am Ende beide; dazu steht `"buildCommand": "npm run build"` in `site/vercel.json`, weil ein `next build` keinen npm-Hook auslöst und der Ausfall nirgends auffällt.
- **Die verbleibende Bremse war Layout, nicht Skript.** Von 2'081 ms Hauptthread entfielen die meisten auf Stil und Layout einer sehr langen Seite. `content-visibility: auto` auf allen Abschnitten ausser dem ersten (in `globals.css`, mit `contain-intrinsic-size`, damit der Rollbalken nicht springt) bringt sie auf 1'521 ms. Der erste Abschnitt bleibt aussen vor: dort steht die Überschrift, die der Browser als grösstes Element misst.
- **Ergebnis, viermal gemessen:** Startseite 98/98/99/100, `/funktionen` und `/preise` je 100 — Barrierefreiheit und Best Practices durchgehend 100. SEO steht bei 69, und zwar allein wegen des gewollten `noindex`: ein Bau mit `NEXT_PUBLIC_SITE_INDEXIEREN=1` ergibt auf allen geprüften Seiten **100**. Gemessen gegen einen Testserver, der wie Vercel komprimiert und Cache-Köpfe setzt — ohne das misst Lighthouse die Schwächen des Testservers statt die der Seite.
- **Und der Stripper greift beim Host NICHT — das ist der ehrliche Stand von Phase 3.** Sechs Deploys, vier Wege: `postbuild`-Hook, `build`-Skript, `buildCommand` in `vercel.json`, und ein `process.on("exit")` in `next.config.ts`. Lokal wirkt jeder davon (belegt mit einem direkten `npx next build`: Marker gesetzt, beide Verzeichnisse skriptfrei, 24 Seiten von 1371 auf 509 KB). Live trug die ausgelieferte Seite den Marker **kein einziges Mal** und blieb bei 172'413 Zeichen mit RSC-Nutzlast. Der Marker ist dabei das Werkzeug, das die Frage überhaupt beantwortbar gemacht hat: ohne ihn war „live stehen die Skripte noch da" nicht von „der Host serviert ein anderes Verzeichnis" zu unterscheiden.
- **Was daraus folgt, und es ist eine Einstellung, kein Code:** im Vercel-Projekt der Website muss der **Build Command** auf `next build && node scripts/ohne-js.mjs` stehen (Project Settings → Build & Development Settings → Build Command, den Schalter „Override" setzen). Das ist der einzige Ort, an den diese Arbeit nicht herankommt. Danach steht der Marker in der ausgelieferten Seite, die Startseite fällt von 172 auf 67 KB, und die Leistungsnote steigt von 65 auf die lokal gemessenen 98-100. **Bis dahin ist Phase 3 in allem ausser Lighthouse abgeschlossen** — Layout, Kontrast, Tastatur, Metadaten und die kanonischen Adressen wirken live.
- **Eine eigene Fehldeutung dabei, festgehalten weil sie Zeit gekostet hat:** zwei Deploys blieben über zwanzig Minuten aus, und ich habe daraus geschlossen, die jeweilige Änderung blockiere den Bau — einmal `buildCommand`, einmal `outputDirectory`. Nachgerechnet an den Zeitstempeln kamen alle sechs Deploys durch, nur mit 10 bis 25 Minuten Verzug. Aus „es ist noch nicht da" wurde vorschnell „es ist kaputt", und die Rücknahme danach war unnötig.
- **Eine Seite, eine Adresse.** Die Sitemap schrieb `https://sniixx.com/`, der Seitenkopf `https://sniixx.com` — für ein Suchprogramm zwei Kandidaten derselben Seite. Beide lesen jetzt `kanonisch()` aus `lib/app.ts`. Nachgemessen am Export: Next schreibt das canonical nach `trailingSlash`, und das steht auf `false` — der Schrägstrich der Wurzel wird entfernt, auch wenn man ihn als absolute Adresse vorgibt. Also folgt die Sitemap dem Seitenkopf, nicht umgekehrt. Ein Wächter hält den gebauten Export gegen die gebaute Sitemap.
- **Der Stripper laeuft beim Host weiterhin nicht — aber die Frage ist jetzt entschieden statt offen.** Die Vorgaenger-Session hatte sechs Deploys darauf verwendet und konnte am Ende zwei Erklaerungen nicht trennen: laeuft er nicht, oder laeuft er und der Host serviert das HTML von woanders. Beides sah von aussen gleich aus. **`public/ohne-js.txt`** loest das: die Datei liegt als Platzhalter im Repo, wird beim Bauen nach `out/` kopiert (steht damit im Manifest und ist abrufbar) und vom Stripper als letztem Schritt mit Zeitstempel, Commit und dem WEG ueberschrieben, ueber den er gerufen wurde. Ein Abruf von `/ohne-js.txt` trennt die Faelle.
- **Gemessen am 16.09.:** die Datei kam als PLATZHALTER zurueck. Der Host serviert also nicht aus einem fremden Verzeichnis — das Skript lief dort schlicht nie. Dazu `<meta name="x-bau">` in jeder Seite, das den gebauten Commit traegt: live stand der jeweils neueste, der Bau war also nie das Problem. **Das war noetig, weil der naheliegende Messpunkt nicht traegt:** `Last-Modified` ist bei Vercel der Zeitpunkt, an dem die Edge die Datei geholt hat, nicht der des Baus — ein 25 Minuten alter Deploy sieht dadurch aus wie ein frischer.
- **Die wahrscheinliche Ursache, gefunden durch Ausschluss:** der exit-Hook in `next.config.ts` hing an `process.argv.some((a) => a === "build")`. Diese Bedingung setzt voraus, dass jemand `next build` als BEFEHL aufruft; startet der Host Next programmatisch, steht in argv sein eigener Pfad und der Hook wird **gar nicht erst registriert**. Lokal war das unsichtbar, weil dort immer `next build` getippt wird — deshalb hat die Messung "lokal wirkt jeder Weg" nichts bewiesen. Die Bedingung ist jetzt umgekehrt (registrieren ausser im Entwicklungsserver, und der Hook entscheidet am Dasein von `out/`, ob es etwas zu tun gibt), und der Stripper haengt zusaetzlich am npm-Skript und am `buildCommand` in vercel.json. Beide Aufrufe fangen einen Fehlschlag ab: eine Optimierung darf keinen Deploy verhindern.
- **So pruefst du es nach einem Deploy** (ein Abruf, keine Schlusskette):
  ```bash
  curl -s https://neu.sniixx.com/ohne-js.txt | head -3   # Zeitstempel = gelaufen, Platzhalter = nicht
  curl -s https://neu.sniixx.com/ | grep -o 'x-bau" content="[^"]*"'   # welcher Commit gebaut wurde
  ```
  Steht dort weiterhin der Platzhalter, bleibt genau eine Stelle, an die diese Arbeit nicht herankommt: der **Build Command im Vercel-Projekt der Website**. Er muss `npm run build` oder `next build && node scripts/ohne-js.mjs` lauten — und der Override-Schalter muss aktiv sein. Solange er das nicht tut, ist die Seite schwer (172 statt 67 KB, Leistungsnote 65 statt 98), aber vollstaendig funktionsfaehig: Layout, Kontrast, Tastatur, Metadaten und die kanonischen Adressen wirken live.

- **Zwei Funde in der App, hier nicht behoben** (als Aufgaben notiert): auf dem Desktop kollidiert die Nacht-Beschriftung der Tagesachse mit einer frühen Einheit (deshalb zeigt die Website die Tagesachse nur in der Handy-Liste); die Tagesbedarf-Beschreibung hängt an ein Detail mit Satzpunkt einen zweiten an.

## 5. Regeln für den Inhalt

- **Nur Belegtes.** Die Verbotsliste des heutigen Wächters wird übernommen und wächst mit jeder Formulierung, die sich beim Schreiben als unbelegt herausstellt. Zahlen kommen aus dem Code: Probezeit, Preise, Bonus-Tage, Sportarten-Liste, Geräte-Stand. Ein Wächter-Test in `site/tests/` fällt, wenn die Seite eine andere Zahl nennt als die App.
- **Ehrlich, wo es weh tut:** Garmin läuft inoffiziell, Apple Health braucht die Beta-App, WHOOP/Oura/Polar sind vorbereitet und bei niemandem in Betrieb, Sniixx ist keine medizinische Beratung. Diese Sätze stehen sichtbar, nicht im Kleingedruckten — sie sind das, was einen späteren Vorwurf verhindert.
- **Keine Superlative, keine Kundenzahlen, keine Testimonials**, solange es keine gibt. Wenn Tester zitiert werden sollen, dann mit Namen und Einwilligung, sonst gar nicht.
- **Schweizer Schreibweise**, Du, kurze Sätze. Der Ton der bestehenden Startseite bleibt: sachlich, konkret, ohne Werbe-Vokabular.

## 6. Der Wechsel — nur vorbereitet, nicht ausgeführt

**Gebaut am 16.09.2026.** Die Weiterleitungen fuer alte App-Links stehen in `site/vercel.json` — vier Regeln, alle mit `has` auf den Host `sniixx.com`, also wirkungslos, solange die Website unter der Uebergangsadresse liegt. Die Liste der Pfade ist aus den `page.tsx` beider Projekte gelesen, nicht getippt, und ein Waechter (`site/tests/wechsel.test.mjs`) faellt, sobald in der App eine Seite dazukommt, die hier fehlt. Der Wechsel-Zweig der App liegt als `wechsel-app` bereit (Wurzel auf `/login`, TWINT-Waechter auf die Website, Fusszeile auf die Rechtstexte der Hauptdomain) und ist bewusst klein gehalten, damit er nicht veraltet. Die Schritt-fuer-Schritt-Anleitung steht in [WECHSEL-CHECKLISTE.md](WECHSEL-CHECKLISTE.md); ihr Kern ist eine Reihenfolge — alles, was zwei Adressen gleichzeitig zulaesst, wird Tage vorher doppelt eingetragen, sodass am Abend nur bleibt, was genau eine kennt. **Offen und nur von dir zu tun:** `app.sniixx.com` dem App-Projekt als Domain zuweisen (Punkt 1.1 der Checkliste).

## 7. Verifikation — was den Abschluss jeder Phase belegt

- **Phase 0:** die Seite ist unter der Übergangsadresse erreichbar, `noindex` steht im Header, die drei Rechtstexte rendern byte-gleich zur App, der Wächter läuft, `next build` ist grün.
- **Phase 1:** jeder Abschnitt aus Abschnitt 3 existiert als Datei, der Wächter findet keine verbotene Formulierung, alle Zahlen stimmen mit dem Code überein, du hast jeden Text einmal gelesen.
- **Phase 2:** jede vorgesehene Fläche hat ein Bild in beiden Themen, kein Bild zeigt echte Daten, alle Bilder zusammen unter 1.5 MB je Seite.
- **Phase 3:** Überschneidungs-Audit bei 320, 390, 768, 1024, 1440 und 1920 px ohne Treffer und ohne seitliches Rollen; Lighthouse in allen vier Kategorien über 95; Kontrast überall über 4.5; jede Seite hat Titel, Beschreibung, OG-Bild, kanonische Adresse; `sitemap.xml` listet alle Seiten; Tastatur-Bedienung der FAQ und der Navigation.
- **Phase 4:** die Checkliste liegt vor, der Wechsel-Zweig baut grün, `app.sniixx.com` antwortet mit gültigem Zertifikat.

## 8. Was diese Arbeit NICHT anfassen darf

`web/` bleibt bis Phase 4 unberührt — keine Änderung am Proxy, an `oeffentlichePfade.ts`, an `landing.md`, an den Rechtstexten. Keine Migration. Kein Agent. Keine Bilder aus einem echten Konto. Keine Aussage auf der Seite, die nicht im Code oder in einem Dokument dieses Repos belegt ist.

## 9. Der Umbau vom 21.09.2026 — Fotos, Bewegung, ein eigenes Skript

**Auftrag, woertlich:** „überarbeite die Seite neu.sniixx.com vollständig. füge animationen hinzu, übergänge, schönere fotos. […] wenn du fragen hast, spekuliere nicht, sondern frage mich." Vier Fragen gestellt, vier Antworten erhalten, und sie sind die Grundlage von allem hier:

| Frage | Antwort |
|---|---|
| Woher Fotos? (kein Bildgenerator in der Sitzung) | **Stockfotos jetzt (Unsplash), eigene spaeter** — jedes Foto ein austauschbarer Platz in einem Manifest. |
| Wie viel Technik fuer Bewegung? | **CSS plus ein kleines eigenes Skript**, kein Framework, keine React-Hydrierung. |
| Welche Richtung? | **Hell, Weiterentwicklung der Richtung A** — Papier, Tinte, Tannengruen, Schibsted Grotesk bleiben. |
| Was mit den Texten? | **Kuerzen und neu schneiden erlaubt**, die Waechter (keine unbelegte Zusage, Zahlen aus dem Code) bleiben. |

### 9.1 Fotos

- **17 Motive von Unsplash**, gewaehlt am Bild: fuer jedes Motiv 14 Kandidaten als nummerierter Kontaktbogen, dann die Wahl. Premium-Fotos (Unsplash+) fielen von selbst heraus — ihre CDN-Adresse antwortet ohne Signatur mit 404, und genau die 404 sind die, die man nicht nehmen darf. Jedes gewaehlte Foto ist auf seiner Seite als „Kostenloses Foto" bestaetigt; Name und Adresse stehen in `site/public/fotos/QUELLEN.md` und auf `/ueber#bildnachweise`. Die Lizenz verlangt keine Nennung; wir nennen trotzdem.
- **Zwei davon sind belegbar Schweiz:** der Radfahrer am Buerkliplatz in Zuerich (Abschnitt „Deine Daten") und die Nebelhuegel bei Hirzel (Kopf von /ueber) — beides aus den Ortsangaben der Fotoseiten.
- **Werkzeug im Repo:** `site/werkzeug/fotos/verarbeite.cjs` mit `fotos.json` (Name, Unsplash-Kennung, Fotograf, Seitenverhaeltnis, Breiten, Bildfokus, Bildtext). Es laedt ueber den offiziellen Download-Endpunkt (zaehlt fuer die Urheberin), schneidet auf das Seitenverhaeltnis, schreibt AVIF und WebP in zwei bis drei Breiten nach `public/fotos/` und erzeugt `lib/fotos.ts` (Manifest) und `QUELLEN.md`. **Ein eigenes Foto ersetzt ein Stockfoto, indem man die Originaldatei in den Roh-Ordner legt und den Eintrag anpasst — die Seite kennt nur den Namen.**
- **Der Hero liegt in zwei Beschnitten** (breit 1.6, hoch 0.8), gewaehlt per `<source media>`: auf dem Handy bleibt der Laeufer im Bild, statt dass ein Breitbild auf Hochformat beschnitten wird.
- **Budget, gemessen:** die groessten AVIF-Fassungen aller Startseiten-Fotos zusammen 1144 KB (der Browser waehlt nach `sizes` meist kleinere); der Hero 61 KB als AVIF, 86 KB als WebP. Die acht kleinen Sportarten-Kacheln liegen nur bis 800 px vor — 1200 px hatte das Budget auf 1797 KB getrieben, fuer Kacheln von 300 px Breite.
- **Waechter** `tests/fotos.test.mjs`: Manifest gleich Dateien (jede Breite, beide Formate), nichts auf Vorrat, jedes Foto von einer Seite gebraucht, jeder Bildtext ueber 30 Zeichen, jeder Urheber genannt, Budget unter 1.4 MB, Hero unter 300 KB, genau EIN Foto laedt sofort (der Hero — alles andere waere ein Wettlauf um die Leitung).

### 9.2 Bewegung

- **Ein Skript, `public/bewegung.js`** (2.4 KB, 1.1 KB komprimiert): setzt `html.bewegt`, blendet `.hebe`-Elemente per IntersectionObserver ein (einmalig, `.staffel` staffelt Geschwister um 70 ms), zaehlt `data-zaehler`-Zahlen hoch. **Was beim Start im Bild steht, wird sofort gezeigt** — einmal gemessen, bevor irgendetwas versteckt wird; sonst haengt der sichtbare Teil der Seite daran, wann der Browser nach einem Seitenwechsel die erste Beobachtung liefert (in der Vorschau waren das mehrere Sekunden). Ohne Skript ist alles von Anfang an sichtbar.
- **Ohne Skript, in CSS:** der Hero-Auftritt ueber `@starting-style`; Parallaxe, die gezogene Linie am Tagesfahrplan und der langsame Zoom der Fotokoepfe ueber Scroll-Animationen (`animation-timeline: view()`, hinter `@supports` und `prefers-reduced-motion: no-preference` — Firefox zeigt den Endzustand); Seitenwechsel ueber `@view-transition { navigation: auto }` (Kopfzeile bleibt stehen, Inhalt blendet ueber); Aufklapper mit gedrehtem Plus; Knoepfe mit Druckpunkt und wanderndem Pfeil. Zwei Kurven (`--ease-out`, `--ease-in-out`), drei Dauern; ein Waechter verbietet jede weitere Kurve in einer Komponente.
- **Weniger Bewegung:** unter `prefers-reduced-motion: reduce` bleibt nur das Ueberblenden (200 ms), keine Wege, keine Parallaxe, kein Seitenwechsel, kein Zaehlen.
- **Der Stripper laesst genau ein Skript stehen.** `scripts/ohne-js.mjs` entfernt weiterhin die gesamte Hydrierung von Next (1533 KB → 564 KB HTML ueber 24 Seiten) und zaehlt `/bewegung.js` nicht als fremd; `tests/export.test.mjs` verlangt es genau einmal je Seite (ausser Nexts eigener `_global-error.html`, die ohne unser Layout entsteht und nie ausgeliefert wird).

### 9.3 Gestaltung

- **Die Nacht** (`.nacht`): ein Abschnitt in tiefem Tannengruen fuer „Was anders ist". Kein zweites Thema — die Klasse setzt nur die Tokens neu (`--papier`, `--tinte`, `--grau`, `--linie`, `--akzent` …), jede Komponente bleibt dieselbe. Screenshots darin erzwingen die dunkle Fassung (`thema="dunkel"`), sonst staende ein heller Screenshot als Leuchtkasten auf Gruen. `.nacht-text` setzt nur die Tokens, ohne Grund — fuer Text ueber einem Foto.
- **Der Schleier** (`.schleier`, `.schleier-stark`, `.schleier-links`): der einzige Verlauf der Seite, ueber Fotos, damit Text darauf liest. Der Waechter laesst `gradient(` in globals.css nur in diesen Regeln zu und in keiner Komponente.
- **Ein Schatten** (`--schatten`, Klasse `.schwebt`), in der Tinte getoent, fuer das Handy im Hero und herausgehobene Screenshots. `box-shadow` darf genau einmal in globals.css stehen.
- **Glas** nur auf der festen Kopfzeile (`.kopf`), nie auf rollendem Inhalt.
- **Startseite, Rhythmus der Flaechen:** Foto (Hero, Handy schwebt) — drei Zahlen aus dem Code und die Geraete — Text mit Foto und Wochen-Fahrplan — vier Schritte in zwei Spalten — Nacht mit drei Fakten und drei Beweisen (Text/Grafik, breit, Grafik/Text — kein Zickzack) — Tagesfahrplan an der gezogenen Linie — Fotowand der neun Sportarten (eine grosse Kachel, acht kleine — am Laptop zwoelf Zellen in drei Spalten, die grosse ueber 2×2; auf dem Handy zehn Zellen in zwei Spalten, die grosse quer ueber beide; so bleibt in keiner Breite eine Luecke) — Datenfluss — Text mit dem Zuerich-Foto — Preistafeln — Fragen mit stehendem Titel — Foto (Schluss).
- **Unterseiten:** Fotokoepfe fuer Funktionen, Geraete, Wissenschaft, Ueber; Preise und FAQ ohne — ein Preis braucht kein Foto, und eines ohne Aussage waere Fuellung. /funktionen mit Sprungleiste ueber neun Bereiche, /ueber mit Bildnachweisen.
- **Kicker nur, wo er ordnet** (Hero, Funktionen, Preise) — ein Kicker ueber jedem Titel ist der Rhythmus jeder generierten Seite.

### 9.4 Drei Dinge, die erst beim Messen sichtbar wurden

1. **Eigene Klassen schlagen Utilities, wenn sie keine Schicht haben.** `.foto { position: relative }` haette `absolute inset-0` im Hero still ausgehebelt — unlayered CSS gewinnt gegen Tailwinds `@layer utilities`. Alle eigenen Klassen liegen deshalb in `@layer components`.
2. **`content-visibility: auto` und Sprungmarken vertragen sich nicht.** Solange ein Abschnitt nicht gerendert ist, gilt seine geschaetzte Hoehe; ein Sprung auf `#funktionen` landete gemessen im Nacht-Abschnitt davor, weil sich die Schaetzfehler aller Abschnitte darueber addierten. Die Regel ist raus; sie hatte rund 500 ms Layout gespart. /funktionen haengt eine ganze Sprungleiste an solchen Ankern.
3. **Im Entwicklungsserver setzt Fast Refresh die Klassen zurueck,** die das Skript vergeben hat (`.da`) — nach einer Aenderung sind eingeblendete Elemente wieder unsichtbar, bis man neu laedt. Im Export gibt es keine Hydrierung, also auch das nicht. Wer die Seite lokal ansieht und sich wundert: neu laden.

### 9.5 Verifiziert, und was nicht

- 63 Waechter gruen (davon 9 neue in `tests/fotos.test.mjs`, 3 neue in `tests/design.test.mjs`), Typecheck, Lint (eine Altwarnung zu `<img>`, die es vorher schon gab). Export gebaut, Stripper lief auf beiden Verzeichnissen, genau ein Skript je Seite, Beleg in `out/ohne-js.txt`.
- Im Browser gegen den Export: Startseite und alle Unterseiten bei 1440 px hell und dunkel, Startseite bei 390 px; Einblendungen, Zaehler, Menue, Seitenwechsel, 404. Kein seitliches Rollen (scrollWidth gleich clientWidth), keine Ueberschneidung von Text und Screenshot (Audit nach dem Muster von `werkzeug/bilder/pruefe.mjs`, Text ueber Fotos ist Absicht und ausgenommen).
- Groessen: Startseite 75 KB HTML (14 KB gz), CSS 35 KB (8 KB gz), Skript 2.4 KB (1.1 KB gz), Hero-AVIF 61 KB.
- **Nicht verifizierbar hier:** eine Lighthouse-Zahl (kein Lighthouse in der Umgebung; der vorherige Stand hatte 98–100, und die Seite ist jetzt schwerer — Fotos, laengeres HTML, kein content-visibility), Firefox (dort keine Scroll-Animationen, nur der Endzustand), echte Geraete. Die erste Messung nach dem Deploy ist der Beweis.
- **Nebenbefund am Repo, behoben:** `tests/wechsel.test.mjs` fiel, weil die App inzwischen `/freunde` und `/runclubs` hat, die in den Weiterleitungen von `site/vercel.json` fehlten — sie sind aufgenommen.

## 10. Schweizer Fotos und eine Bildpause (26.09.2026)

**Auftrag, woertlich:** „ich möchte alle bilder, welche auf der marketing seite sind, dass es schweizer bilder sind (nur die, wo personen zu sehen sind, die screenshots natürlich nicht) überabreite das mal und vielleicht kannst du es noch ein wenig cooler gestalten und noch ein zwei bilder mehr benutzen."

**Per Rückfrage entschieden (nicht neu aufrollen):** Zwei Entwürfe lagen als Screenshot vor, einmal das Panorama-Band, einmal ein Bildstreifen, der beim Scrollen seitwärts fährt. Dazu die Frage nach Ortsmarken auf den Fotos. Gewählt:
1. **Nur das Panorama-Band.** Der Bildstreifen ist verworfen.
2. **Keine Ortsmarken im Bild.** Der Ort steht nur in den Bildnachweisen auf `/ueber`.
3. **Hyrox und Fitness bleiben** beim Sprung in Basel und beim Kletterer bei Nendaz. Unter rund 4'000 Gym-Fotos auf Unsplash waren nur zwei in der Schweiz aufgenommen. Eigene Fotos ersetzen sie später unter demselben Namen.
4. **Der Satz** auf dem Band: „Der Berg bleibt, wie er ist. Der Plan passt sich an." (`content/start/panorama.md`).

### 10.1 Alle Fotos sind in der Schweiz aufgenommen

- **Der Nachweis ist die Ortsangabe der Fotoseite** (`location` auf Unsplash), nicht der Eindruck vom Bild. Gesucht wurde in der Browser-Pane. `napi/search` antwortet dort ohne Schlüssel, liefert aber höchstens 20 Treffer je Seite. Danach wurde für jeden Kandidaten `napi/photos/<id>` einzeln abgefragt, um den Ort zu lesen. Insgesamt waren es rund 9'300 Fotos, behalten wurden die mit Land Schweiz.
- **Ein Foto hat zwei Orte:** `uq2E2V4LhCY` (Hero) nennt als Ort Guttannen und in der Beschreibung Mürren. Beide liegen im Berner Oberland, deshalb steht „Berner Oberland" da. Steht auf der Fotoseite nur das Land, heisst der Ort „Schweiz" (Schwimmer, Pass).
- **Neu im Manifest:** das Feld `ort` (Ort plus Kanton). Es steht in `lib/fotos.ts`, in `QUELLEN.md` und auf `/ueber#bildnachweise`. Das Werkzeug bricht ohne Ort ab. Der Wächter in `tests/fotos.test.mjs` verlangt ein Kantonskürzel oder eine der wenigen Angaben ohne Kanton, ein Foto aus Chamonix fällt dort auf (Gegenprobe belegt).
- **Belegung:** Hero Berner Oberland · Problem Zürich (S-Bahn) · Schluss Tremola am Gotthard · Sportarten Martigny, Zürich, Leysin, Schweiz, Basel, Nendaz, Bronschhofen, Luzern, Bern · Zürich-Foto unverändert · Köpfe Spiez, Bern (Hand mit Sportuhr), Beringen (Hochsprung), Hirzel unverändert · Panorama Balmeregghorn, Hasliberg.
- **Budget:** Die Schweizer Fotos haben mehr feines Muster (Laub, Fels, Wasser), der Hero wuchs von 61 auf 156 KB AVIF. Dagegen hilft zweierlei. AVIF läuft jetzt mit 4:2:0 statt 4:4:4, das spart rund 10 %. Und `qualitaet` je Foto, gesetzt nur bei den fünf mit viel Muster. Die Startseite liegt mit Panorama bei rund 1'320 KB (Grenze 1'400).

### 10.2 Das Panorama-Band

- `components/Panorama.tsx`, zwischen „Vier Schritte" und der Nacht. Ein Foto im Format 2.4:1 über die volle Breite, darauf ein Satz. Beim Hereinrollen zieht es vom gerahmten Bild zur vollen Breite auf (`.aufziehen`, `clip-path` über `animation-timeline: view()`, hinter `@supports` und `no-preference`). Unter „weniger Bewegung" steht es gleich voll da, gemessen: `clip-path: none`.
- Der Fokus liegt auf 30 % der Breite, damit auf dem Handy der Fahrer im Bild bleibt. Bei 50 % zeigte das Handy nur Wiese und Wolken.

### 10.3 Beim Messen gefunden: die Parallaxe stand seit dem 21.09. still

- `.foto { overflow: hidden }` macht den Rahmen zum Scroll-Container. `view()` nimmt den nächsten Scroll-Container als Zeitleiste, also einen Rahmen, der sich nie bewegt. Auf neu.sniixx.com blieb die Transformation des Hero-Fotos bei 0, 300 und 600 px Scroll dieselbe, dasselbe galt für den langsamen Zoom der Fotoköpfe.
- **Behoben mit `overflow: clip`:** Es beschneidet genauso, ist aber kein Scroll-Container. Geändert an `.foto` und an den Abschnitten um Hero, Schluss, Panorama und Fotoköpfe. Nachher lief die Parallaxe mit 1, 22 und 43 px.
- Wächter in `tests/design.test.mjs`: `.foto` muss `overflow: clip` haben, und keine Datei mit `parallax`, `zoom-langsam` oder `aufziehen` darf `overflow-hidden` enthalten. Zwei Gegenproben sind am richtigen Test rot.

### 10.4 Verifiziert, und was nicht

- Website-Tests 73 von 73 grün nach `npm run build` (vorher 10 übersprungen ohne Export), tsc 0, Lint 0 Fehler (die bekannte `<img>`-Warnung). Drei Gegenproben für die neuen Wächter, jede rot und danach byte-gleich zurück.
- Playwright gegen den Export: 7 Seiten bei 1440 hell und dunkel, 390 hell und dunkel und 320. Kein seitliches Rollen, keine Konsolenfehler, keine 4xx, alle Fotos geladen. Sichtprüfung der Köpfe, des Panoramas (Handy, dunkel, weniger Bewegung) und der Kacheln.
- **Nicht verifizierbar hier:** Lighthouse (die Seite ist durch die detailreicheren Fotos schwerer), Firefox (dort zeigen Scroll-Animationen den Endzustand), echte Geräte.

## 11. Die Kacheln der Sportarten, von Fynn gewählt (20.10.2026)

**Auftrag, wörtlich:** „die bilder gefallen mir hier noch nicht. für jede sportart, zeige mir verschiedene passende fotos, und ich wähle dann aus.“

**So gewählt:** Neun Auswahlbögen mit 11–16 Vorschlägen je Sportart, von Auge vorsortiert aus rund 2'700 freien Unsplash-Fotos; das heutige Foto stand jeweils daneben. Fynn wählte acht neue, Fussball blieb. Danach erst die Ortsprüfung: sechs der acht liegen nicht in der Schweiz. Auf die Rückfrage, ob die Regel aus Abschnitt 10 bleibt: „Deine Wahl so nehmen“.

| Kachel | Foto | Ort laut Fotoseite |
|---|---|---|
| Laufsport | Läuferin am Zugersee, Ilia Bronskiy | Zug ZG |
| Radsport | Rennvelofahrer vor dem Gipfel, Urs Golling (Maloja Pushbikers) | Grossglockner-Hochalpenstrasse, Österreich |
| Mountainbike | Trail vom Jochpass zum Engstlensee, Kay Liedl | Jochpass BE (Unsplash: Wolfenschiessen) |
| Triathlon | Schwimmstart, Markus Spiske | Erlangen, Deutschland |
| Hyrox | Ausfallschritte mit Sandsack, Grace Anne Bobadilla | Brisbane, Australien |
| Fitness | Klimmzug, Edgar Chaparro | Albuquerque, USA |
| Fussball | unverändert, Janosch Jost | Bronschhofen SG |
| Motocross | Fahrer 351 in der Kurve, viklundvisuals | ohne Ortsangabe |
| Langlauf | Langläufer von oben, Tom Dils | Mount Van Hoevenberg, USA |

**Was sich damit geändert hat:**
- **Punkt 3 aus Abschnitt 10 ist überholt:** Hyrox und Fitness tragen nicht mehr den Sprung in Basel und den Kletterer bei Nendaz.
- **Die Schweiz-Regel gilt für die Kacheln nicht mehr, für alle anderen Fotos weiter.** Bei `sport-*` steht der Ort wie auf der Fotoseite als „<Ort>, <Land>“ oder „ohne Ortsangabe“ (`tests/fotos.test.mjs`).
- **Kein Text behauptet mehr „alle in der Schweiz“:** /ueber („Die meisten …, einige Fotos der Sportarten im Ausland“), `QUELLEN.md`, die Bildliste der Marketing-Rollen (Land in Klammern) und ihre ANWEISUNG.md. Ein neuer Test hält den Satz auf /ueber am Manifest.
- **„Skifahren (Langlauf)“ heisst „Langlauf“** — in `web/lib/framework.ts`, also in App und Website zugleich.
- **Das Foto-Werkzeug:** `--nur-manifest` überspringt Fotos, deren Dateien schon da sind (kein Original nötig), und QUELLEN.md behält deren Ladedatum. Unsplash prüft seit Oktober mit Anubis; wie man ein Original trotzdem lädt, steht im Kopf von `verarbeite.cjs`.

**Verifiziert:** Website 169/169 mit Export, tsc und Lint ohne Fehler; die App-Tests rund um site/, Marketing und Sportarten grün. Drei Gegenproben für die Ort-Wächter rot. Playwright gegen den Export bei 1440, 390 und 320, hell und dunkel: alle neun Kacheln geladen, kein seitliches Rollen. Die acht neuen Fotos sind zusammen etwas leichter als die alten (564 statt 596 KB).
