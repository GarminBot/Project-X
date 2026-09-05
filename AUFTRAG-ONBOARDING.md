# Auftrag: Onboarding — Einrichtung in Schritten statt Kennenlernen im Chat

**Stand:** 2026-09-05 · **Status:** Phasen 1–4 gebaut und im Browser durchgespielt (Commits `3f3453e`, `e9244aa`, `18f0610` und der Rückbau). Entscheidungen E1–E5 und D1–D5 getroffen (05.09.): D1 a (eigene statische Website), D2 a (Probezeit ohne Karte), D3 a (nach 30 Tagen: Modellaufrufe aus, Sync 14 Tage weiter, Lesen bleibt), D4 a (Restlaufzeit ab Tag 23), D5 a (Gedächtnis-Quelle `onboarding`). Phase 5 wartet auf Infrastruktur Phase 4/5.

**Was beim Bauen vom Plan abwich:** (1) Die Körperdaten sind Schritt 2 der Einrichtung, der eigene Schritt auf `/login` ist weg — Registrierung ist damit nur noch Name, E-Mail, Passwort. (2) Der mitgebrachte Plan (Schritt 9) läuft INLINE mit sichtbarem Fortschritt statt im Hintergrund; die Seite trägt `maxDuration = 300`. Ein Plan, den der Athlet gerade hochlädt, ist der Inhalt seines Schritts — ein Ergebnis, das niemand sieht, ist keins. Damit entfällt auch die Bedingung im Neuplanungs-Anstoss. (3) Die Willkommensnachricht entsteht ebenfalls inline (Frist 20 s), damit sie beim Sprung aufs Dashboard schon im Protokoll steht. (4) `router.refresh()` direkt nach `router.push()` liess die Navigation im Browser hängen — nur push. (5) Der Neustart über „Coach-Wissen löschen" setzt `setup_schritt` auf `koerper` (weiter ab Schritt 3) und lässt `setup_completed_at` stehen: der Probezeit-Anker startet nicht neu.

**Ziel in einem Satz:** Ein neuer Athlet richtet sich in elf kurzen Schritten selbst ein — Geräte, Körper, Sport, Erfahrung, Ziel, Zeit, Coach, Gesundheit, mitgebrachter Plan — jeder Schritt speichert sofort und ist ohne Modell prüfbar; die KI kommt nur noch dort vor, wo Text zu deuten ist (Freitext ins Gedächtnis, mitgebrachter Plan) und wo Ton zählt (die erste Nachricht des Coachs).

**Was das NICHT ist:** kein neues Datenmodell und keine neue Trainingslogik. Alles, was die Schritte speichern, hat heute schon Spalte, Schreibweg und Regel (Abschnitt 2). Es ist auch nicht die Bezahlschranke — die steht in [AUFTRAG-INFRASTRUKTUR.md](AUFTRAG-INFRASTRUKTUR.md) Phase 5; hier wird nur festgelegt, wo sie ansetzt (Abschnitt 5).

| Phase | Inhalt | Modellaufrufe | Stand |
|---|---|---|---|
| 0 | Entscheidungen | — | E1–E5 getroffen, D1–D5 offen |
| 1 | Gerüst: Route, Schritt-Feld, Weiterleitungen, Sperre der proaktiven Nachrichten | 0 | erledigt (`3f3453e`, Migration `0090` lokal und produktiv) |
| 2 | Schritte 1–7: Geräte, Körper, Sport, Level, Ziel, Zeit, Coach | 0 | erledigt (`e9244aa`) |
| 3 | Schritte 8–10: Freitext ins Gedächtnis, mitgebrachter Plan, Abschluss mit Willkommensnachricht | 2 (+1 je Dokument) | erledigt (`18f0610`); gemessen 0.00015 $ für die Zerlegung, 0.002 $ für die Willkommensnachricht |
| 4 | Rückbau des Chat-Onboardings, Tests, Doku | 0 | erledigt (siehe Abschnitt 6) |
| 5 | Anschluss an die Bezahlschranke (Probezeit-Anker, Sperren) | 0 | 🚪 Tor: Infrastruktur Phase 4/5 |

**Arbeitsweise:** Phasen einzeln, nach jedem Block Stopp und Rückmeldung. Höchstens ein Agent gleichzeitig. Migrationen ZUERST gegen Produktion, dann Code. Produktionsdaten nur lesend. Sichtprüfung mit einem Wegwerf-Konto auf 390 und 1600 px, hell und dunkel — die Handy-Ansicht ist die, die ein neuer Athlet zuerst sieht.

---

## 1. Befund — warum das Kennenlernen im Chat scheitert

Das Chat-Onboarding entstand am 01.08. auf ausdrücklichen Wunsch ("einfacher und besser, wenn wir das direkt über den Chat lösen"). Es wurde dreimal nachgebessert (Chips am 12.08., Abschlussprüfung und geladene Werkzeuge am 13.08.). Der Grund, warum es trotzdem nicht trägt, ist struktureller Art: **das Kennenlernen ist ein Fragebogen mit Reihenfolge, Pflichtfeldern und Abschluss — eine Zustandsmaschine.** Genau das führt ein Sprachmodell unzuverlässig aus, und der Katalog dafür ist inzwischen rund 1'400 Wörter Prompt.

Belegt an allen vier Produktionskonten (Chatverlauf und Profil, nur lesend, 05.09.2026):

- **Vorgabewerte werden als Fakten präsentiert.** Erste Coach-Nachricht bei Fynn (13.08., 09:16): *"du bist in Zürich, Laufsport, Einsteiger"* — das sind die Spaltenvorgaben `city`, `sport`, `level` des leeren Profils. Bei Christof (17.08., 18:08) nach seiner ersten Antwort: *"Ah, das ist was ganz anderes als ich gedacht habe! Du trainierst also Rad"* — er war als Läufer geführt worden, weil das die Vorgabe ist.
- **Fragen werden übersprungen, Regeln nicht angewendet.** Fynn wurde trotz "über 10 Jahre Fussball, 20 km locker" als Einsteiger geführt und musste sich korrigieren — obwohl `lib/levelRule.ts` genau diesen Fall als Regel kennt. Christofs "mind. 1x Kraft Oberkörper dazu" wurde nie als Zweitsportart gespeichert (`secondary_sports` ist null), obwohl der Prompt diesen Fall wörtlich nennt. Noes "Montag ist immer Ruhetag, MX nur Di oder Do" wurde nie zum Wochenskelett (`training_skeleton` ist null). Trainingsjahre, Geburtsjahr, Grösse und Geschlecht fehlen bei Erich und Noe bis heute.
- **Proaktive Nachrichten platzen mitten hinein.** Rückmeldung nach dem Training, Morgengruss und Nährstoff-Check prüfen nicht, ob das Kennenlernen läuft (`lib/sync.ts`, `lib/briefing.ts`, `lib/nutrition.ts`: kein Bezug auf `coachIntroCompleted`). Christof bekam zwischen 18:11 und 18:34 vier Trainings-Rückmeldungen, während er Fragen beantwortete — drei davon zu Duplikaten derselben Zwift-Fahrt; auf sein "1971" (Antwort auf die Geburtsjahr-Frage) kam eine davon als Antwort.
- **Fehler des Systems landen als Text beim Athleten.** Fynn, 09:45: *"zwei Ruhetage sind gescheitert (brauchten title und detail)"*. Christof, 18:31: eine Antwort beginnt mit *" culturales klar"*, ein Aussetzer des günstigen Modells. Erich schickte dieselbe Nachricht dreimal innerhalb von zwei Minuten — vermutlich, weil keine Antwort kam.
- **Es kostet, ohne dass es besser wird.**

| Konto | Chat-Aufrufe am ersten Tag | Kosten | Nie oder falsch gespeichert |
|---|---|---|---|
| Erich (01.08.) | vor der Kostenerfassung | — | Trainingsjahre, Geburtsjahr, Grösse, Geschlecht |
| Noe (03.08.) | vor der Kostenerfassung | — | Trainingsjahre, Körperdaten, Wochenskelett |
| Fynn (13.08.) | 22 | 0.33 $ | Level zuerst Einsteiger, Wochenstunden 0 statt gefragt |
| Christof (17.08.) | 41 | 0.28 $ | Zweitsportart Kraft |

Die Kosten sind klein. Der Schaden ist der erste Eindruck: ein Coach, der die Vorgaben für Fakten hält, Antworten verliert und zwischendurch über Duplikate redet.

**Die Konsequenz ist dieselbe Arbeitsteilung, die im Projekt sonst überall gilt:** Regeln rechnen, das Modell formuliert. Ein Ablauf in Code kann keinen Schritt vergessen, keine Vorgabe für einen Fakt halten, kostet null Tokens, ist ohne Modell testbar und ist wiederaufnehmbar — wer den Tab schliesst, macht beim selben Schritt weiter.

---

## 2. Was schon steht — und wiederverwendet wird

Am Code geprüft am 05.09.2026. Rund vier Fünftel des Backends existieren; neu sind die Bildschirme, ein Schritt-Feld und eine Sperre.

| Baustein | Wo | Für welchen Schritt |
|---|---|---|
| Auto-Save mit Erlaubnisliste (`patchProfil`, 17 Felder) | `lib/actions.ts` | Sport, Level, Ziel, Wohnort, Zeitzone, Stunden, Zweitsportarten, Coach-Stil, Körperdaten, Trainingsjahre. **Fehlt:** Morgengruss an/aus und Uhrzeit — nachziehen. |
| Level-Regel (`schlageLevelVor`, `eingabenAusHistorie`) | `lib/levelRule.ts` | Schritt 4: Level wird gerechnet und begründet, Vorbelegung aus der Gerätehistorie |
| Trainingsrealität (Median je Sportart und Band) | `lib/trainingsRealitaet.ts` | Schritt 4: Einheiten pro Woche, längste Einheit aus den Daten |
| Wochenskelett (`normalisiereSkelett`, `mergeSkelett`, `TrainingSkeleton`) | `lib/skeleton.ts`, `db/schema.ts` | Schritt 6: feste Termine und Ruhetage je Wochentag |
| Eigene Zeitangaben (`tagesbloecke`, Regel je Wochentag) | `lib/tagesbloecke.ts` | Schritt 6, optional: Arbeitszeiten |
| Wettkampf anlegen (`addRace`, Validierung in `addRaceAction`) | `lib/repo.ts`, `lib/actions.ts` | Schritt 5: Ziel mit Datum |
| Gedächtnis (`addMemoryEntry`, Kategorien der Memory Engine) | `lib/repo.ts`, `lib/engines/memory.ts` | Schritt 8 |
| Strukturierter Modellaufruf (`strukturierterAufruf`, GLM über die Routing-Schicht) | `lib/llm/strukturiert.ts` | Schritt 8: Freitext in Einträge zerlegen |
| Prosa-Aufruf (`frageModell`, Kanal proaktiv) | `lib/llm/aufruf.ts` | Schritt 10: Willkommensnachricht |
| PDF/Text-Auswertung und Fremdplan-Regel ("Übergang SANFT") | `lib/trainingHistory.ts`, `lib/phasePlan.ts` | Schritt 9 |
| Verbindungs-Karte im Chat, Rückweg-Cookie | `components/ChatVerbindungen.tsx`, `lib/oauthReturn.ts` | Schritt 1 (Rückweg zeigt neu auf `/einrichten`) |
| Körperdaten-Schritt der Registrierung | `app/api/auth/koerperdaten/route.ts`, `app/login/page.tsx` | Schritt 2 (wird Teil des Ablaufs) |
| Zyklus-Einwilligung (`cycleConsentAt`, Text auf /profil) | `db/schema.ts`, `app/profil` | Schritt 2, bei "weiblich" |
| Charaktere mit Namen (`COACH_STIL_ANZEIGE`: Kai, Ruben, Mila; `laengeFuerStil`) | `lib/coachStil.ts` | Schritt 7 |
| Telegram-Verknüpfungscode (`generateLinkCode`) | `lib/actions.ts` | Schritt 7, optional |
| Das Gate (`coachIntroCompleted`), Neuplanung beim Abschluss (`needsReplan`), Standardplan wartet auf den Abschluss (`saeeStandardplan`) | `app/page.tsx`, `app/plan/page.tsx`, `lib/settingsTool.ts`, `lib/plan.ts` | Schritt 10 |
| Google-Anmeldung mit Einladungsschranke | `app/willkommen/page.tsx` | Schritt 0: führt danach ebenfalls nach `/einrichten` |
| Versand-Dedup (`sent_notifications`, `claimNotification`) | `lib/repo.ts` | Schritt 10: die Willkommensnachricht geht genau einmal raus |

**Was der Chat NICHT verliert:** die Antwort-Chips (`lib/chatMarker.ts`) bleiben für spätere Rückfragen, `update_athlete_settings` bleibt für Änderungen nach dem Setup, der PDF-Weg im Chat bleibt.

---

## 3. Entscheidungen

### Entschieden (05.09.2026)

| Nr. | Frage | Entscheidung | Folge |
|---|---|---|---|
| **E1** | Geräte am Anfang oder am Ende? | **Am Anfang.** | Der Erst-Sync (90 Tage) läuft, während der Athlet die nächsten Schritte ausfüllt; Level und Einheiten pro Woche werden aus der Historie vorbelegt. |
| **E2** | Erste Nachricht des Coachs per Modell? | **Ja, von Anfang an mit dem Coach-Modell.** | Ein Aufruf aus dem fertigen Profil, im gewählten Charakter. Sie behauptet nur, was gespeichert ist (Faktenblock aus Code). |
| **E3** | Charakterwahl | **Drei Karten mit Beispielnachrichten**, die die Wahl erleichtern. | Die Beispiele sind feste Texte im Code, kein Modellaufruf. Dieselbe Situation, dieselbe Entscheidung, drei Tonlagen (Abschnitt 4, Schritt 7). |
| **E4** | Langer Freitext ("Gesundheit und Sonstiges") | **Per KI ins Gedächtnis.** | Roher Text wird SOFORT gespeichert (nichts geht verloren), danach zerlegt ein strukturierter GLM-Aufruf ihn in einzelne, kategorisierte Einträge. |
| **E5** | Abo-Modell | **Eine Marketing-Website davor erklärt und verkauft das Abo; 30 Tage alles kostenlos, danach Abo.** | In der App gibt es keinen Gratis-Modus. Wer in der App ist, ist in der Probezeit oder zahlt. Die Probezeit beginnt mit dem Abschluss der Einrichtung (Abschnitt 5). |

### Offen

| Nr. | Frage | Optionen | Empfehlung |
|---|---|---|---|
| **D1** | Wo läuft die Marketing-Website? | (a) eigenes, statisches Projekt auf der Hauptdomain, die App auf `app.` (b) Route-Gruppe im selben Next-Projekt | **(a).** Der Proxy sperrt heute jede Route hinter dem Sitzungs-Cookie; eine öffentliche Seite im selben Projekt hiesse, die Ausnahmeliste zu erweitern — und die ist die Stelle, an der zwei Cron-Routen monatelang tot waren. Ein statisches Projekt kann ausserdem von jemand anderem gepflegt werden, ohne die App anzufassen. Hängt an der Domain (Infrastruktur D2). |
| **D2** | Zahlungsmittel schon bei der Registrierung? | (a) nein — 30 Tage ohne Karte, Stripe erst beim Abschluss des Abos (b) Karte vorab, Stripe-Probezeit | **(a).** "30 Tage kostenlos" heisst ohne Hürde. Der Probezeit-Zustand liegt dann bei uns (eine Spalte), Stripe kommt erst mit der ersten Zahlung — ein Webhook weniger, den man falsch behandeln kann. |
| **D3** | Was ruht nach 30 Tagen ohne Abo? | (a) Modellaufrufe aus (Chat, proaktiv, Plan), Sync läuft 14 Tage weiter, Dashboard/Plan/Export bleiben lesbar (b) alles aus ausser Export | **(a).** Deckt sich mit Infrastruktur D7a. Der Sync kostet kein Modell und sorgt dafür, dass ein später Abschluss keine Lücke hat. |
| **D4** | Ab wann zeigt das Dashboard die Restlaufzeit? | (a) ab Tag 23 ("noch 7 Tage") (b) ab Tag 1 (c) gar nicht, nur die Sperre | **(a).** Ein Zähler ab Tag 1 wirkt wie eine Uhr am Handgelenk; sieben Tage Vorlauf reichen, um sich zu entscheiden. |
| **D5** | Gedächtnis-Quelle für die zerlegten Einträge | (a) neue Quelle `onboarding`, quotenfrei wie `coach-memo` (b) `manual` | **(a).** Sie ist auf /profil als Herkunft erkennbar ("beim Einrichten gesagt"), unterliegt nicht der 25er-Chat-Quote, und ein späteres "Coach-Wissen löschen" kann sie gezielt behandeln. |

---

## 4. Der Ablauf — Schritt für Schritt

**Route:** `/einrichten` (neu). Bis zum Abschluss leiten Dashboard, `/plan` und `/coach` dorthin — heute leiten sie nach `/coach`. Erreichbar bleiben `/verbindungen` (für Garmin, Apple Health, iCloud) und `/api/*`. `/kennenlernen` wird zur Weiterleitung auf `/einrichten`.

**Wiederaufnahme:** neue Spalte `athlete_profiles.setup_schritt` (Kennung des letzten abgeschlossenen Schritts) und `setup_completed_at` (Zeitstempel; er ist zugleich der Anker der Probezeit, Abschnitt 5). Migration additiv, ZUERST Produktion. Jeder Schritt speichert beim Weiterklicken über `patchProfil` und die genannten Funktionen — kein Sammeln bis zum Ende, kein Zustand im Browser.

**Grundregel für jeden Schritt:** eine Frage, eine Antwortform, "Später" wo die Angabe optional ist, und nie eine Vorgabe, die wie eine Angabe aussieht. Die Spaltenvorgaben (`Zürich`, `laufsport`, `einsteiger`) werden im Ablauf NICHT als vorausgewählt gezeigt — das ist genau der Fehler aus Abschnitt 1. Gezeigt wird eine Vorbelegung nur, wenn sie aus Gerätedaten stammt, und dann steht es dabei ("laut deiner Uhr").

### Schritt 0 — Konto (bleibt)

Name, E-Mail, Passwort, Einladungscode auf `/login`, oder Google mit Einladungscode auf `/willkommen`. Danach geht es nach `/einrichten` statt nach `/coach` (`app/api/auth/signup/route.ts` gibt heute `redirect: "/coach"`, `app/login/page.tsx` springt nach dem Körperdaten-Schritt selbst dorthin — beides umstellen). Sobald Infrastruktur Phase 4 steht: Häkchen für AGB und Datenschutz genau hier, vor der ersten gespeicherten Angabe.

### Schritt 1 — Geräte verbinden (E1)

Die Karte aus `components/ChatVerbindungen.tsx` als Seitenbaustein, gleicher Inhalt: OAuth-Anbieter mit einem Klick, Garmin/Apple Health/iCloud über `/verbindungen` mit `?zurueck=/einrichten`. Das Rückweg-Cookie (`lib/oauthReturn.ts`) erlaubt `/einrichten` als Ziel. Nach jeder Verbindung stösst die Seite `syncAllProviders` im Hintergrund an — der Erst-Sync holt 90 Tage, die nächsten Schritte lesen davon. "Später verbinden" ist ein normaler Weiterklick.

**Die Sperre, ohne die dieser Schritt Schaden anrichtet:** solange `setup_completed_at` leer ist, laufen KEINE proaktiven Nachrichten — `proaktiveArbeit` in `lib/proactive.ts` und `postWorkoutRueckmeldung` in `lib/sync.ts` bekommen je eine Bedingung mit Spur-Grund ("Einrichtung läuft"). Und nach dem Abschluss dürfen die während der Einrichtung synchronisierten Einheiten KEINE nachträgliche Rückmeldung mehr auslösen: die Rückmeldung nach dem Training betrachtet nur Aktivitäten, die nach `setup_completed_at` begonnen haben. Ohne diese zweite Regel käme Christofs Fall genau eine Stunde später — vier Nachrichten zu drei Duplikaten, direkt nach dem Abschluss.

### Schritt 2 — Über dich

Geburtsdatum, Grösse, Gewicht, Geschlecht (heute Schritt 2 der Registrierung; Route `koerperdaten` bleibt, die Seite wandert). Alle Felder optional, mit dem Satz, wofür sie gebraucht werden (gerechneter Kalorienbedarf, Abschnitt 6.5). Bei "weiblich" folgt ein eigener Bildschirm mit der Zyklus-Einwilligung — derselbe Text wie auf /profil, ausdrücklich zustimmen oder überspringen. Nie aus dem Geschlecht abgeleitet (RF-16).

### Schritt 3 — Sportarten

Hauptsportart als neun Kacheln (`SPORTS`), Zweitsportarten als Mehrfachauswahl. Vorbelegung nur aus Gerätedaten: die häufigste Aktivitätsart der letzten 90 Tage (`classifySport`) als Vorschlag mit "laut deiner Uhr" — keine Vorauswahl ohne Daten. Speichert `sport`, `secondarySports`.

### Schritt 4 — Erfahrung, daraus das Level

Drei Angaben: seit wie vielen Jahren regelmässig (unter 1 · 1–2 · 3–5 · 5–10 · über 10), längste Distanz, die sicher geht (Auswahl je Sportart), Einheiten pro Woche. Vorbelegung aus `eingabenAusHistorie` und `trainingsRealitaet`, markiert als "laut deinen Daten der letzten 8 Wochen".

Das Level wird GERECHNET (`schlageLevelVor`) und mit dem Satz aus der Regel angezeigt: *"Wir führen dich als Amateur — 10 Jahre Training, 20 km sicher. Passt das?"* Zwei Knöpfe: passt / anders (dann Einsteiger oder Amateur wählbar). Elite gibt es nur über ein eigenes Häkchen "ich trainiere laktatgesteuert nach einem Stufentest" — nie automatisch. Speichert `level`, `trainingAgeYears`.

### Schritt 5 — Ziel

Art wählen (Wettkampf · Bestzeit · Fitter werden · etwas anderes), dazu ein Satz als Freitext (`goal`). Bei Wettkampf: Name, Datum, Priorität A/B/C, Sportart (nur bei Zweitsportarten wählbar, wie auf /plan) — wird direkt eine Zeile in `races` über die bestehende Validierung. Hinweis auf den Wettkampfkalender (Vereins-ICS) als Link, nicht als Schritt.

### Schritt 6 — Zeit und feste Termine

Wochenstunden: 3–5 · 5–8 · 8–12 · mehr als 12 · "der Coach bestimmt" (= `weeklyGoalHours` 0; `null` bleibt "nie gefragt" und kommt hier nicht vor). Feste Termine als Mo–So-Raster, je Tag: frei · fester Termin (Text plus optionale Uhrzeit, "Vereinstraining 19:30") · Ruhetag. Daraus das Wochenskelett (`normalisiereSkelett`, Quelle `profil`), Termine mit Uhrzeit zusätzlich als `sessionTyp: "fix"`-Rolle, damit sie in jeder Woche stehen (die Lektion vom weggefallenen Social Ride). Optional darunter: Arbeitszeiten je Werktag als Regel in `tagesbloecke`.

### Schritt 7 — Dein Coach (E3)

Drei Karten nebeneinander (auf dem Handy untereinander): Name, ein Satz aus `COACH_STIL_ANZEIGE`, darunter zwei Beispielnachrichten. **Die Beispiele zeigen dieselbe Situation und dieselbe Entscheidung in drei Tonlagen** — sonst suggeriert die Auswahl, der Charakter ändere das Training. Das verbietet AUFTRAG-CHARAKTERE Abschnitt 0, und `tests/coachStil.test.mjs` prüft die Stil-Texte auf Grenzwerte und Zonen; die Beispiele kommen als `beispiele` an `COACH_STIL_ANZEIGE` und fallen unter denselben Wächter.

Vorschlag (feste Texte, im Code endgültig zu formulieren):

*Situation A — kurze Nacht, Intervalle geplant. Entscheidung in allen drei: heute locker, Intervalle am Donnerstag.*

- **Kai:** "5.8 Stunden Schlaf sind zu wenig für Intervalle. Heute 40 Minuten locker, die Intervalle am Donnerstag. Das ist der Preis der kurzen Nacht."
- **Ruben:** "Die Nacht war mit 5.8 Stunden kurz, deshalb tausche ich: heute 40 Minuten locker, die Intervalle am Donnerstag. So bleibt die harte Einheit eine gute. Fühlst du dich trotzdem frisch, sag es mir."
- **Mila:** "Kurze Nacht, 5.8 Stunden. Ich habe dir für heute eine lockere Runde eingetragen und die Intervalle auf Donnerstag gelegt, dann bist du ausgeruhter. Kein Grund zur Sorge, das ist ganz normal."

*Situation B — der Longrun von gestern ist ausgefallen. Entscheidung in allen drei: er steht am Sonntag.*

- **Kai:** "Der Longrun von gestern fehlt. Er steht jetzt am Sonntag, 80 Minuten. Diese Woche hängt daran."
- **Ruben:** "Gestern ist der Longrun ausgefallen, das kommt vor. Ich habe ihn auf Sonntag gelegt, 80 Minuten, damit die Woche ihre Grundlage behält. Passt das mit deinen Plänen?"
- **Mila:** "Der Longrun hat gestern nicht geklappt, kein Vorwurf. Ich habe ihn auf Sonntag geschoben, 80 Minuten. Wird dir das zu viel, sag Bescheid, dann finden wir etwas Kürzeres."

Unter den Karten ein Satz: "Der Charakter ändert, wie dein Coach spricht — nicht, was er entscheidet. Du kannst ihn jederzeit auf deinem Profil wechseln." Speichert `coachStyle`; `replyLength` folgt über `laengeFuerStil`, wie im Werkzeug. Der Wächter `coachStilOberflaeche` (was hier steht, wird auch geschrieben) wird auf `/einrichten` erweitert.

Auf derselben Seite darunter: Morgengruss an/aus mit Uhrzeit (Felder in die `patchProfil`-Erlaubnisliste aufnehmen) und "Coach auch auf Telegram" mit Verknüpfungscode und Deep-Link (`generateLinkCode`), optional.

### Schritt 8 — Gesundheit und Sonstiges (E4)

Ein Freitextfeld mit der Frage: "Gibt es etwas, das dein Coach wissen sollte? Verletzungen, Einschränkungen, was du magst und was nicht, Ausrüstung, dein Alltag." Ablauf beim Weiterklicken:

1. Der rohe Text wird SOFORT als Gedächtnis-Eintrag gespeichert (Quelle nach D5). Damit ist nichts verloren, egal was danach passiert.
2. `strukturierterAufruf` (GLM, Kanal intern) zerlegt ihn in Einträge: Schema `{ eintraege: [{ kategorie, text }], anweisungen: string | null, einschraenkungen: string | null }` mit den sieben Kategorien der Memory Engine. Grenzen in Code, nicht im Schema (die F-04-Klasse): höchstens 12 Einträge, je 300 Zeichen. Jeder Eintrag ersetzt am Ende den rohen Sammeleintrag; `anweisungen` ("erklär mir immer das Warum") landet in `methodologyPreference`, `einschraenkungen` (ärztlich, orthopädisch) zusätzlich in `constraints`.
3. Läuft inline mit Spinner "Ich lese das gerade" und Frist 20 Sekunden. Scheitert der Aufruf, bleibt der rohe Eintrag stehen und der Athlet geht weiter — Ergebnis statt Ausnahme, wie bei `lib/trainingHistory.ts`.
4. Die Zusammenfassung in Schritt 10 zeigt die Einträge einzeln, jeder löschbar. So sieht der Athlet, was der Coach sich gemerkt hat, BEVOR der Coach je etwas daraus macht.

Ein leeres Feld ist kein Fehler: dann gibt es keinen Aufruf.

### Schritt 9 — Bestehender Plan

"Trainierst du schon nach einem Plan — anderer Coach, App, eigener?" Nein · Ja, hochladen (PDF, Foto, Text). Der Upload nimmt denselben Weg wie heute im Chat: `extractTrainingHistoryFromPdf` (Bilder über den Vision-Pfad) → Gedächtnis-Eintrag `pdf:<name>` → die Fremdplan-Regel aus `lib/phasePlan.ts` ("genau weiterführen, höchstens eine spürbare Änderung pro Woche, mit Grund") greift bei der Planerstellung in Schritt 10. Läuft im Hintergrund; der Athlet geht weiter. Ist die Auswertung beim Abschluss noch nicht fertig, wartet die Planerstellung darauf (eine Bedingung im Neuplanungs-Anstoss), nicht der Athlet.

### Schritt 10 — Zusammenfassung und Start (E2)

"Das habe ich verstanden": jede Angabe in einer Zeile mit Link zurück zum Schritt, dazu die Gedächtnis-Einträge aus Schritt 8. Knopf "Los geht's":

1. setzt `coachIntroCompleted = true` und `setup_completed_at = now()` in EINEM Update,
2. stösst die Neuplanung an (bestehender Weg über `needsReplan`/`deferPlanRegeneration`; die Standardplan-Saat wartet ohnehin auf das Flag),
3. erzeugt die **Willkommensnachricht**: ein Aufruf über `frageModell` im gewählten Charakter, mit einem in Code gebauten Faktenblock (Level samt Begründung, Ziel, Wochenstunden, feste Termine, verbundene Geräte, Morgengruss-Zeit, was als Nächstes passiert). Regel im Prompt: nur nennen, was im Faktenblock steht; nichts fragen; zwei bis fünf Sätze. Wird als Coach-Nachricht persistiert, über `zustellen()` an Telegram geschickt, falls verknüpft, und über `sent_notifications` (Art `willkommen`) genau einmal reserviert. Scheitert der Aufruf, steht ein fester Satz ("Dein Plan entsteht gerade, ich melde mich morgen früh") — die Einrichtung ist trotzdem abgeschlossen.
4. leitet aufs Dashboard, wo der bestehende Banner "Der Coach erstellt gerade deinen Plan" erscheint.

Der Neustart über "Coach-Wissen löschen" (setzt das Flag zurück) führt wieder in den Ablauf, aber ab Schritt 3 — die Geräte bleiben verbunden, die Körperdaten bleiben.

---

## 5. Abo — wie das Setup mit der Website und den 30 Tagen zusammenspielt (E5)

- **Die Website davor** erklärt und verkauft. Sie verlinkt auf die Registrierung der App (`/login?modus=registrieren`); bis zum Start bleibt die Einladungsschranke davor (Infrastruktur D3), danach fällt sie mit `COACH_INVITE_REQUIRED=0`. Die Website selbst braucht keinen Zugriff auf die App.
- **Die 30 Tage beginnen mit `setup_completed_at`**, nicht mit der Registrierung. Wer sich registriert und die Einrichtung liegen lässt, verbraucht keine Probetage — und kostet nichts, weil bis Schritt 8 kein Modell läuft. Infrastruktur Phase 5 leitet das Ende der Probezeit aus dieser Spalte ab; es braucht dafür keine zweite.
- **Ohne Karte** (D2a): der Zustand "Probezeit / zahlt / ruht" liegt bei uns, Stripe kommt erst mit der ersten Zahlung über Checkout. Nach 30 Tagen ohne Abo: `/abo` mit dem Checkout-Knopf, Konto ruht nach D3.
- **Die Einwilligungen haben einen Ort.** AGB und Datenschutz in Schritt 0, die Art.-9-Einwilligung in Schritt 2 — beides Voraussetzung, bevor Stripe je ins Spiel kommt (Infrastruktur Phase 4).
- **Ein Trichter entsteht von selbst.** `setup_schritt` je Konto auf `/admin` zeigt, wo Fremde aussteigen — das ist die Zahl, die man vor dem Öffnen der Registrierung braucht.
- **Der erste Eindruck hängt nicht am Modellanbieter.** Ein Aussetzer wie " culturales klar" kann die Einrichtung nicht mehr beschädigen; er könnte höchstens die Willkommensnachricht treffen, und die hat einen festen Rückfalltext.

---

## 6. Was wegfällt, was bleibt

**Weg:** `ONBOARDING_SUFFIX` in `lib/coach.ts` samt Level-Regel-Prosa (die Regel bleibt in `lib/levelRule.ts`); die zusätzliche Werkzeug-Runde im Kennenlernen (`lib/chatbot.ts`, `app/api/coach/route.ts`: `imKennenlernen`); das Feld `introCompleted` in `update_athlete_settings` und `pruefeAbschluss` (das Flag setzt nur noch Schritt 10); die Kennenlern-Begrüssung auf `/coach`; die "Fertig mit dem Verbinden"-Nachricht.

**Bleibt:** das Gate-Flag `coachIntroCompleted` (alle Leser unverändert), `update_athlete_settings` für Änderungen nach dem Setup, die Chips, der PDF-Weg im Chat, `/profil` für alles, was man später ändert.

**Bestandskonten** sind nicht betroffen: bei allen vier steht das Flag auf `true`, `setup_completed_at` wird in der Migration auf `created_at` des Kontos gesetzt, damit die Rückmeldungs-Regel aus Schritt 1 dort nichts ausschliesst.

**Stand nach Phase 4 (05.09.):** alles unter „Weg" ist entfernt (`lib/onboardingAbschluss.ts` samt Test gelöscht, `update_athlete_settings` ohne `introCompleted`, beide Chat-Pfade ohne Extrarunde und Suffix, die Chat-Karte ohne „Fertig"-Knopf). Dazu, was der Plan nicht genannt hatte: ein verknüpfter, aber noch nicht eingerichteter Athlet bekommt per Telegram einen Hinweis mit dem Weg zu `/einrichten` statt einer Coach-Antwort (kein Modellaufruf), und `/admin` zeigt je Konto den Trichter („Einrichtung offen — Schritt 4 von 10 erledigt"). Wächter in `tests/einrichten.test.mjs` (Phase 4) halten das fest.

---

## 7. Verifikation — was den Abschluss belegt

- **Ohne Modell:** die Level-Regel (Tests vorhanden), die Skelett-Normalisierung (vorhanden), neu: ein Wächter, dass jedes Feld jedes Schritts einen Schreibweg in der Erlaubnisliste hat ("was hier steht, wird auch geschrieben", nach dem Muster von `coachStilOberflaeche`); ein Test, dass ein Konto ohne `setup_completed_at` in `proaktiveArbeit` und `postWorkoutRueckmeldung` KEINEN Modellaufruf auslöst; die Zerlegung des Freitexts (Schema, Deckel, Rückfall auf den rohen Eintrag); die Beispielnachrichten (jeder Charakter mindestens zwei, keine Zonen oder Grenzwerte, in Situation A und B dieselbe Entscheidung — per Stichwort "Donnerstag" bzw. "Sonntag").
- **Im Browser, Wegwerf-Konto:** kompletter Durchlauf auf 390 und 1600 px, hell und dunkel; Abbruch nach Schritt 4 und Wiederaufnahme im neuen Tab; Gerät zuerst verbunden (lokal über eine geseedete Historie), Vorbelegung sichtbar und als solche beschriftet; Google-Weg über `/willkommen`; Ende-zu-Ende bis zum Dashboard-Banner. Null Überschneidungen (Zeilenfragment-Audit wie auf /plan).
- **In Produktion, nach dem Deploy, nur lesend:** beim nächsten neuen Konto in `api_usage` KEIN Aufruf mit Etikett `chat` vor `setup_completed_at`, höchstens zwei Aufrufe für Zerlegung und Willkommensnachricht (Erwartung unter 0.01 $ statt 0.28–0.33 $), und in `coach_messages` keine Rückmeldung nach dem Training mit Zeitstempel vor dem Abschluss.

---

## 8. Was diese Arbeit NICHT anfassen darf

- Keine Trainingsregel, keine Prompt-Regel ausserhalb des Kennenlern-Abschnitts.
- Kein Feld auf `/profil` entfernen: es bleibt der Ort, an dem man nachträglich ändert.
- Die Werkzeuge des Coachs bleiben unverändert, mit Ausnahme des Felds `introCompleted`.
- Keine zweite Wahrheit: der Ablauf schreibt in dieselben Spalten und über dieselben Funktionen wie Chat und Profil. Ein eigener Zwischenspeicher für die Einrichtung wäre genau die zweite Auflösung, die der Datenbank-Auftrag abgeschafft hat.
