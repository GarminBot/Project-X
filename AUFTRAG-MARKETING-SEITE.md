# Auftrag: Marketing-Website — sniixx.com vor der App

**Stand:** 2026-09-15 · **Status:** Phase 0, 1 und 2 gebaut — Gerüst, alle Texte unter `site/content/`, und die Bilder (14 Screenshots aus dem Demo-Konto je hell und dunkel, vier Grafiken als HTML, Morgennachricht als nachgestellte Nachricht, OG-Bild und Icons; Abschnitt 4 sagt, was und wie). Nach der ersten Sichtung überarbeitet: die Beispielwoche als Raster, die Funktionen als Tagesfahrplan, die Saat auf 16 Wochen — der letzte Absatz von Abschnitt 4 sagt, was dabei schiefging. 37 Wächter grün, `next build` mit 13 statischen Routen, Export-Prüfung bei 390/768/1440 px in beiden Themen ohne seitliches Rollen, kaputtes Bild oder Überschneidung. Das Vercel-Projekt ist angelegt, `neu.sniixx.com` liefert die Website. Wartet auf das Lesen von Texten und Bildern (Abnahme laut Abschnitt 7) und das Go für Phase 3.

**Entschieden am 15.09.2026:** Richtung A mit Schibsted Grotesk und der Wortmarke „sniixx" (die beiden i in Grün) als Logo. Keine Fotos, kein Video, kein fremdes Logo — Bilder sind ausschliesslich Screenshots aus einem Demo-Konto und selbst gesetzte Grafiken (als HTML, nicht als SVG — Abschnitt 4 sagt warum). Die Vorschau der zwei Richtungen liegt als Artefakt vor (claude.ai/artifact/VrwhehNPeCDfJF1XZ2hhsE).

**Ziel in einem Satz:** Eine eigenständige, statische Website unter sniixx.com, die erklärt, was Sniixx anders macht, Vertrauen aufbaut (Wissenschaft, Daten, Ehrlichkeit), die Probezeit verkauft und jede Frage beantwortet, bevor sie im Chat landet — gebaut, während die App unverändert auf sniixx.com weiterläuft, und umgeschaltet erst, wenn die Seite fertig ist.

**Was das NICHT ist:** kein Umbau der App, keine Migration, kein Anfassen der Anmeldung. Die App bleibt bis zum Wechsel exakt so, wie sie ist; die Startseite `/start` in der App bleibt bis dahin die echte Startseite. Der Wechsel selbst (Domains tauschen, `APP_URL`, Anbieter) ist ein eigener Termin, Abschnitt 6.

| Phase | Inhalt | Ergebnis | Stand |
|---|---|---|---|
| 0 | Gerüst: eigenes Projekt, Übergangsadresse, Tokens, Rechtstexte, Wächter | leere, aber deployte Seite mit Kopf, Fuss, Datenschutz/Impressum/AGB | offen |
| 1 | Text: Startseite und Unterseiten als Markdown, FAQ, Preise, Geräte | vollständiger Inhalt, Bilder als Platzhalter | offen |
| 2 | Bilder: Screenshots aus einem Demo-Konto, SVG-Grafiken, OG-Bild, Wortmarke als SVG | jede Fläche hat ihr Bild | offen |
| 3 | Feinschliff: Design, Responsive-Audit, Dunkelmodus, Barrierefreiheit, SEO, Performance | abnahmefertig | offen |
| 4 | Wechsel-Vorbereitung: `app.sniixx.com`, Wechsel-Zweig in der App, Checkliste | der Wechsel dauert einen Abend | offen |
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
| **M3** | Bilder | **(a) Echte Screenshots der App** aus einem Demo-Konto mit glaubwürdigen, erfundenen Daten — hell und dunkel, Handy und Laptop. **(b) Selbst gezeichnete SVG-Grafiken** (Datenfluss Uhr → Tresor → Regeln → Coach, der Trainingsbogen, die Tagesachse). **Keine Fotos, kein Video, keine Stockfotos** — entschieden am 15.09., es gibt keine. | Screenshots sind bei einem Produkt das stärkste Bild, weil sie nicht lügen können. SVG-Grafiken skalieren, sind im Dunkelmodus richtig und wiegen nichts. Stockfotos sind der sicherste Weg, wie jede andere Seite auszusehen. |
| **M4** | Geräte-Logos | **Wortmarken als Text**, keine fremden Logos; die Geräte-Tabelle nennt den Stand ehrlich (im Einsatz / vorbereitet). | Garmin, WHOOP und Oura verlangen für Logos eine Freigabe. Strava schreibt seine Attribution vor — die steht in der App, wo sie hingehört. Ein Text-Streifen mit Status sagt mehr als sechs Logos. |
| **M5** | Kontakt | **Entschieden (15.09.): iCloud+ mit eigener Domain**, Adressen `coach@sniixx.com` und `hallo@sniixx.com`; dazu dein Telegram-Kanal, kein Formular. Die DNS-Schritte stehen in DEPLOYMENT.md Abschnitt 15; du richtest es selbst ein. | Eine statische Seite hat kein Backend für Formulare; ein Formular-Dienst wäre ein weiterer Drittanbieter mit Datenschutz-Absatz. iCloud+ ist schon bezahlt, die Adressen liegen im Postfach, das du ohnehin liest. Heute landet Post an `@sniixx.com` beim Resend-Empfang und ist nur im Resend-Dashboard lesbar — bis zur Umstellung steht die Adresse deshalb schon auf der Seite, aber die Antwort kommt erst, wenn du dort nachsiehst. |
| **M6** | Sprache | **Deutsch, Schweizer Schreibweise, Du.** Struktur so anlegen, dass Englisch später ein zweiter Inhaltsordner ist, nicht ein Umbau. | Die App ist Deutsch, die Tester sind Schweizer, die Rechtstexte sind Deutsch. Eine halbe Übersetzung wäre schlechter als keine. |
| **M7** | Messung | **Vercel Web Analytics** — cookielos, aggregiert, ohne Banner. Kein Google Analytics, kein Pixel. Ein Absatz dazu in die Datenschutzerklärung. | Du willst wissen, ob jemand kommt und wo er abspringt. Alles, was ein Cookie braucht, braucht einen Banner, und ein Banner ist auf einer Seite, die Datenschutz als Argument führt, ein Widerspruch. |
| **M8** | Übergangsadresse | **`neu.sniixx.com`** mit `noindex`, ohne Passwort. | Auf der Seite steht nichts Geheimes. `noindex` verhindert, dass Google die halbfertige Seite vor der echten kennt. Falls du sie ganz privat willst: Vercel Authentication ist kostenlos und lässt nur dich rein. |
| **M9** | Gründer | **Ein kurzer Abschnitt „Wer dahinter steht"** mit deinem Text (fünf bis acht Sätze), ohne Foto. | Sniixx ist eine Einzelfirma. Ein Gesicht und der Grund, warum es das Produkt gibt, sind bei einem neuen Anbieter das glaubwürdigste Vertrauenssignal, glaubwürdiger als jede Zahl. |
| **M10** | Wissens-Seiten | **Nach dem Wechsel** (Phase 5): eigene Seiten zu Periodisierung, Zonen, Tapering, Erholung, RED-S, abgeleitet aus dem Referenzdokument. | Das ist der Inhalt, den Suchmaschinen finden, und er liegt schon im Repo. Vor dem Wechsel wäre er Ballast auf dem Weg zur fertigen Seite. |
| **M11** | Designrichtung | **Entschieden (15.09.): A, „Fahrplan".** Schibsted Grotesk für alles (400 im Text, 800 im Titel), tabellarische Ziffern nur in Tabellen und Preisen; Papier Weiss, Tinte `#121615`, Grau mit Grünstich `#505854`, Haarlinie `#dadfdb`, Akzent Tannengrün `#1e5c3f`; Linien nur in Tabellen, keine Karten, keine Rundungen ausser Knöpfen; keine Bewegung ausser einem leisen Einblenden. Logo ist die Wortmarke „sniixx", die beiden i in Grün. | Am Bild entschieden, nicht am Text: beide Richtungen lagen als Vorschau mit echten Schriften vor. Die Verbotsliste (kein Verlauf, kein Violett, kein Creme mit Serifen, keine Icon-Karten, keine Emojis, nichts zentriert, keine Inter oder Space Grotesk, keine Stockfotos, keine Superlative) gilt als Wächter für Phase 3. |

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
- **Zwei Funde in der App, hier nicht behoben** (als Aufgaben notiert): auf dem Desktop kollidiert die Nacht-Beschriftung der Tagesachse mit einer frühen Einheit (deshalb zeigt die Website die Tagesachse nur in der Handy-Liste); die Tagesbedarf-Beschreibung hängt an ein Detail mit Satzpunkt einen zweiten an.

## 5. Regeln für den Inhalt

- **Nur Belegtes.** Die Verbotsliste des heutigen Wächters wird übernommen und wächst mit jeder Formulierung, die sich beim Schreiben als unbelegt herausstellt. Zahlen kommen aus dem Code: Probezeit, Preise, Bonus-Tage, Sportarten-Liste, Geräte-Stand. Ein Wächter-Test in `site/tests/` fällt, wenn die Seite eine andere Zahl nennt als die App.
- **Ehrlich, wo es weh tut:** Garmin läuft inoffiziell, Apple Health braucht die Beta-App, WHOOP/Oura/Polar sind vorbereitet und bei niemandem in Betrieb, Sniixx ist keine medizinische Beratung. Diese Sätze stehen sichtbar, nicht im Kleingedruckten — sie sind das, was einen späteren Vorwurf verhindert.
- **Keine Superlative, keine Kundenzahlen, keine Testimonials**, solange es keine gibt. Wenn Tester zitiert werden sollen, dann mit Namen und Einwilligung, sonst gar nicht.
- **Schweizer Schreibweise**, Du, kurze Sätze. Der Ton der bestehenden Startseite bleibt: sachlich, konkret, ohne Werbe-Vokabular.

## 6. Der Wechsel — nur vorbereitet, nicht ausgeführt

In Phase 4 entsteht alles, was den Wechsel auf einen Abend verkürzt: `app.sniixx.com` wird dem App-Projekt zugewiesen (Zertifikat fertig, niemand nutzt es), ein Wechsel-Zweig in der App liegt bereit (Wurzel auf `/login` statt `/start`, der TWINT-Wächter auf die Website, Fusszeilen-Links auf die Rechtstexte der Hauptdomain), und die Weiterleitungsregeln für alte App-Links stehen in `site/vercel.json`, wirksam erst, wenn das Projekt die Hauptdomain trägt. Der Wechsel selbst — Domains tauschen, `APP_URL`, Supabase, Stripe, Strava, cron-job.org, Polar, COROS, iPhones neu koppeln — ist ein eigener Termin mit Checkliste und bleibt umkehrbar.

## 7. Verifikation — was den Abschluss jeder Phase belegt

- **Phase 0:** die Seite ist unter der Übergangsadresse erreichbar, `noindex` steht im Header, die drei Rechtstexte rendern byte-gleich zur App, der Wächter läuft, `next build` ist grün.
- **Phase 1:** jeder Abschnitt aus Abschnitt 3 existiert als Datei, der Wächter findet keine verbotene Formulierung, alle Zahlen stimmen mit dem Code überein, du hast jeden Text einmal gelesen.
- **Phase 2:** jede vorgesehene Fläche hat ein Bild in beiden Themen, kein Bild zeigt echte Daten, alle Bilder zusammen unter 1.5 MB je Seite.
- **Phase 3:** Überschneidungs-Audit bei 320, 390, 768, 1024, 1440 und 1920 px ohne Treffer und ohne seitliches Rollen; Lighthouse in allen vier Kategorien über 95; Kontrast überall über 4.5; jede Seite hat Titel, Beschreibung, OG-Bild, kanonische Adresse; `sitemap.xml` listet alle Seiten; Tastatur-Bedienung der FAQ und der Navigation.
- **Phase 4:** die Checkliste liegt vor, der Wechsel-Zweig baut grün, `app.sniixx.com` antwortet mit gültigem Zertifikat.

## 8. Was diese Arbeit NICHT anfassen darf

`web/` bleibt bis Phase 4 unberührt — keine Änderung am Proxy, an `oeffentlichePfade.ts`, an `landing.md`, an den Rechtstexten. Keine Migration. Kein Agent. Keine Bilder aus einem echten Konto. Keine Aussage auf der Seite, die nicht im Code oder in einem Dokument dieses Repos belegt ist.
