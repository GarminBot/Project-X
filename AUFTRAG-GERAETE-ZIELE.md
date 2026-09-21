# Geplante Workouts auf Uhren und Trainingsgeräte — Befund, Entwurf, Umsetzung

Stand: 2026-09-07. Vier Phasen: A Befund, B Machbarkeit (mit Quellen), C Entwurf und Umsetzung, D was vom Betreiber kommen muss.

## 1. Befund (Phase A) — Kurzfassung

Ein Gerät mit direktem Pfad: **Garmin** über die inoffizielle Login-Anbindung (`lib/garminWorkouts.ts`, `garmin-connect-sdk`). Daneben zwei Wege ohne Gerätebezug: der **`.fit`-Download** je Einheit (`lib/workoutFile.ts`) und die **Kalender-Spiegelung** (CalDAV, ganztägig, ohne Struktur — `lib/calendar/write.ts`).

- Die Struktur (`WatchPlan`) entsteht erst beim Push per Modellaufruf aus dem `detail`-Text (`lib/watchStepGen.ts`) und wird an der Zeile gespeichert.
- Externe Kennung: `garminWorkoutId` + `garminScheduleId` an der Planzeile, dazu `[ref:<Zeilen-id>]` in der Garmin-Beschreibung als Rückweg.
- Ändern = erst räumen (unschedule, delete; 404 gilt als "schon weg"), dann neu anlegen. Reservierung je Zeile gegen parallele Läufe. Nach fünf Fehlversuchen kein Auto-Push mehr.
- Token abgelaufen → Klartext an der Zeile (`push_failed`). Rate-Limit → anwendungsweite Garmin-Pause, Bulk bricht ab. Uhr seit Wochen nicht synchronisiert → **unsichtbar**: "auf der Uhr" heisst "in Garmin Connect".
- Zeitzone: Terminierung über `YYYY-MM-DD` (richtig), aber die Fenster rechnen fest mit Zürich statt `athlete_profiles.timezone`.

Drei Fehler, am Code belegt:

1. **Jede volle Neuplanung löscht die Garmin-Einträge auch von Zeilen, die überleben** (gepinnt oder vergangen): `wendePlanAn` gibt `removeStaleWatchEntries` alle Zeilen; die Überlebenden behalten Status `pushed` und tote IDs, der Bulk-Push überspringt sie. Eine vereinbarte, gepushte Einheit verschwindet damit von der Uhr und zeigt weiter "Auf der Uhr".
2. **Der `.fit`-Knopf ist für Nicht-Garmin-Athleten tot**: die Struktur entsteht nur in den Garmin-Push-Pfaden, die Route antwortet ohne `watchPlan` mit 409.
3. **Kein ausführender Test über den Garmin-Push.** Die in CLAUDE.md genannten FIT-Decoder-Tests existieren nicht im Repo.

Punkt 3 ist behoben, bevor irgendetwas umgebaut wurde: `tests/uhrPushGarmin.test.mjs` (22 Charakterisierungen mit aufzeichnender SDK-Attrappe gegen die lokale DB) und `tests/uhrFitDatei.test.mjs` (6, gegen Garmins eigenen Decoder). Sie sind die Messlatte: nach dem Umbau müssen sie unverändert grün sein.

## 2. Entwurf (Phase C)

### 2.1 Das kanonische Modell bleibt `WatchPlan`

`{ sport, steps }`, eine Wiederholungsebene, je Schritt genau Zeit ODER Distanz, optional ein Ziel (`heart_rate` | `power` | `pace`, min/max), optional ein Name. Kein neues Modell, keine Migration — jeder Push, jede Datei, jeder Kalendereintrag geht davon aus.

Was das Modell heute NICHT trägt und deshalb an keinem Ziel ankommen kann: Kadenz als Ziel (nur als Text im Schrittnamen), mehr als ein Ziel je Schritt, Verschachtelung über eine Ebene, Uhrzeit (steht an der Planzeile, nicht im Plan).

### 2.2 Fähigkeiten je Ziel (`lib/uhr/faehigkeiten.ts`)

Jedes Ziel beschreibt, was es annimmt: welche Zieltypen, ob Wiederholungen nativ, ob Blocknamen und Schrittnamen überleben, ob offene Schritte möglich sind, ob es terminiert werden kann, ob eine Uhrzeit ankommt, ob es per externer Kennung geändert/gelöscht werden kann.

| Ziel | Ziele | Wdh. nativ | Blockname | Schrittname | offene Schritte | Termin | Uhrzeit | ändern/löschen |
|---|---|---|---|---|---|---|---|---|
| Garmin (Connect, inoffiziell) | HF, Watt, Pace | ja | ja | ja | nein | ja (Tag) | nein | ja |
| FIT-Datei | HF, Watt, Pace(→Speed) | nein (ausgeschrieben) | nein | ja (30 Zeichen) | ja | nein | nein | nein (Datei) |
| Kalender (CalDAV) | keine | — | — | — | — | ja (ganztags) | nein | ja (Kennung) |

Zeilen für weitere Ziele kommen aus Phase B (nur, was dort belegt ist).

### 2.3 Abbildung mit sichtbarem Verlust (`lib/uhr/abbildung.ts`)

`bildeAb(plan, faehigkeiten, schwellen, sport) → { plan, verluste, unmoeglich? }` — eine reine Funktion, ohne Netz, ohne Datenbank.

- **Nie still.** Jede Abweichung vom kanonischen Plan ist ein `Verlust` mit Art und Klartext: `ziel-umgerechnet`, `ziel-entfaellt`, `blockname`, `wiederholung-ausgeschrieben`, `uhrzeit`, `termin`, `struktur`. Was sich gar nicht abbilden lässt (offener Schritt auf Garmin), ist `unmoeglich` mit Grund — kein Push, kein halbes Workout.
- **Fallback-Kette der Steuergrössen**, je Schritt, nur wenn das Ziel den Wunschtyp nicht annimmt:
  - Wunsch Watt: Watt → Pace (nur Laufen, nur mit Stryd-CP und Schwellenpace; Annahme: Laufleistung ist auf der Ebene proportional zur Geschwindigkeit, also `pace = Schwellenpace / (Watt/CP)`) → Herzfrequenz (über die Zone: Anteil an der Schwelle → dieselbe Zone in %LTHR) → entfällt.
  - Wunsch Pace: Pace → Herzfrequenz (über die Zone, Anteil an der Schwellenpace) → entfällt.
  - Wunsch Herzfrequenz: HF → Watt (Coggan-Zone aus dem %LTHR-Band) → Pace (nur Laufen) → entfällt.
  - Die Zonentabellen sind dieselben wie auf /analytics und im Zonenrechner (`PCT_LTHR`, Coggan-`PCT_FTP`) — sie ziehen aus dem Bauteil in `lib/uhr/zielUmrechnung.ts`, das Bauteil importiert sie von dort. Eine Regel, drei Stellen.
  - Jede Umrechnung ist ein `Verlust` mit dem Rechenweg im Text ("Watt 200-250 → Puls 142-158 über Zone 3, weil das Ziel keine Watt annimmt"). Fehlt die nötige Schwelle, entfällt das Ziel — mit dem Grund.
- **Garmin ist die Nullprobe:** für jeden Plan ohne offenen Schritt ist `bildeAb(plan, GARMIN).plan` deep-equal zum Eingang. Ein Test hält das fest — damit bleibt der Garmin-Pfad byte-gleich zu vorher.

### 2.4 Ziele als Adapter (`lib/uhr/ziele.ts`)

Ein Ziel = Fähigkeiten + `verfuegbar(userId)` + `anlegen(userId, zeile, plan)` + `entfernen(userId, zeile)`. Garmin delegiert an die bestehenden Funktionen (Verhalten unverändert, dieselbe Reservierung, dieselben IDs). FIT liefert Bytes statt einer Kennung. Der Kalender bleibt beim Plan-Spiegel (ganze Woche), weil ein Termin ohne Struktur keinen Einzel-Push braucht.

Idempotenz ist Sache des Adapters, nicht des Aufrufers: die externe Kennung liegt an der Zeile (`garminWorkoutId`/`garminScheduleId`), ein zweiter Push räumt ab, bevor er anlegt. **Ein zweites Fernziel** (z.B. Apple Watch über die eigene iOS-App, oder eine Zwischenplattform) bräuchte Kennungen JE ZIEL an der Zeile — also eine Tabelle `watch_ziele (planned_workout_id, ziel, kennung, status, fehler)`. Das ist eine Migration und wird erst gebaut, wenn ein solches Ziel belegt erreichbar ist (Phase B).

### 2.5 Struktur beschaffen, unabhängig vom Ziel (`lib/uhr/struktur.ts`)

`beschaffeStruktur(userId, zeile)` — gespeichert oder frisch erzeugt, ohne den Status der Zeile anzufassen. Damit bekommt auch der `.fit`-Download seine Struktur (Fehler 2). Der Garmin-Pfad behält sein Verhalten (bei Fehlschlag `push_failed`), er ruft nur dieselbe Funktion.

### 2.6 Wie ein Fehlschlag ankommt

- Auf /plan an der Zeile: Status, Grund, Knopf — wie heute. NEU: die Verluste des jeweiligen Ziels als Zeile darunter ("Datei: Wiederholungen ausgeschrieben, Blockname entfällt, den Tag legst du selbst fest").
- Im Chat: die Werkzeugantwort nennt Verluste und Umrechnungen ("auf die Uhr gelegt — Watt-Ziel als Puls 142-158 übersetzt, weil …").
- Auf /verbindungen: die Garmin-Pause (Rate-Limit) wie heute.
- **Nicht gebaut, Entscheidung offen:** eine ungefragte Telegram-Nachricht bei dauerhaft scheiterndem Auto-Push. Heute sieht das nur, wer /plan öffnet.

### 2.7 Was sich am Garmin-Verhalten ändert — und was bewusst nicht

Unverändert (durch die 22 Charakterisierungen belegt): Payload, Reihenfolge der Garmin-Aufrufe, Reservierung, Zustandsübergänge, Fehlertexte, Bulk-Fenster, Rate-Limit-Abbruch.

Bewusst als EIGENE, einzeln revertierbare Commits NACH dem Umbau:

- Fehler 1: `removeStaleWatchEntries` bekommt nur noch die Zeilen, die die Neuplanung wirklich löscht (ab heute, nicht gepinnt). Gepinnte, gepushte Einheiten bleiben auf der Uhr.
- Zeitzone: Bulk-Fenster und Aufhol-Netz rechnen mit der Zeitzone des Athleten. Für Zürich-Athleten identisch.

## 3. Entscheidungen, die nur der Betreiber treffen kann (laufend ergänzt)

- E1: Fehler 1 beheben, obwohl es Garmin-Verhalten ändert? (Umgesetzt als eigener Commit — ein `git revert` weg.)
- E2: Telegram-Nachricht bei dauerhaft scheiterndem Auto-Push? (**Entschieden und gebaut am 21.09.2026:** nach dem letzten der `WATCH_PUSH_MAX_VERSUCHE` Versuche meldet `lib/uhr/pushAufgegeben.ts` die Einheit mit ihren Daten — Telegram, sonst Mail, immer im Chat.)
- E3: Tabelle `watch_ziele` für ein zweites Fernziel — erst, wenn Phase B eines belegt.

## 4. Machbarkeitsmatrix (Phase B)

Vier Rechercheure, nur offizielle Dokumentation als Beleg; was nur in Foren oder Drittquellen steht, ist als *nicht verifiziert* markiert. Stand 07.09.2026. „Erreichbar" heisst: ohne Partnerprogramm, ohne Firma, heute.

### 4.1 Geräte

| Ziel | Weg | Zugang | Was an Struktur ankommt | Steuergrössen | Betreiber muss | Beleg | Status |
|---|---|---|---|---|---|---|---|
| **Garmin** | inoffiziell über `garmin-connect-sdk` (Login mit Passwort) | kein Antrag, reverse-engineered, Anti-Bot-Sperren beobachtet | volle Struktur, Wiederholungen, Namen; Termin auf den Tag | HF, Watt, Pace | nichts — Risiko Kontosperre | keine offizielle Quelle | **läuft, echte Athleten** |
| Garmin | Training API (Connect Developer Program) | Partner, „only for business use", kostenlos; Antragslink derzeit entfernt, Forum: Anträge pausiert | Endpunkte nur hinter Login | nicht öffentlich | Firma; die Bewerbung dieses Projekts ist seit Monaten offen | developer.garmin.com/gc-developer-program/training-api/, …/program-faq/ | nicht erreichbar |
| Garmin | FIT-Workout per USB in `Garmin/NewFiles` | Dateiimport, kostenlos | volle Struktur laut FIT-Spec; **kein Kalendertag**; Uhr max. 25 unterminierte Workouts | HF, Watt, Speed, Kadenz | nichts; Athlet: Kabel + Rechner, kein Handy-Weg | developer.garmin.com/fit/file-types/workout/, Garmin-FAQ (Edge), TrainingPeaks-Hilfe (Uhren) | erreichbar (Uhren nur über TP-Hilfe belegt) |
| Garmin Connect Web/App | Workout-Datei importieren | gar nicht (Import nur für Aktivitäten) | — | — | — | support.garmin.com (Custom Workout), TP-Hilfe „not through Garmin Connect" | existiert nicht |
| **Wahoo** (ELEMNT, RIVAL, App) | Cloud API: `POST /v1/plans` (plan.json, external_id) + `POST /v1/workouts` (Termin mit Uhrzeit), PUT/DELETE | **offene API mit Selbstregistrierung**: Sandbox sofort, Produktion nach Wahoo-Review, kostenlos, Einzelperson zulässig | Warmup/Cooldown, Wiederholungen (repeat = n−1), Namen; sichtbar heute + 6 Tage; nur Rad und Laufen | absolut hr/watts/speed/rpm/rpe; relativ %FTP; relative HF/Speed **nicht** auf ELEMNT/RIVAL; Bike-Computer nur erster Zieltyp je Intervall | App mit `plans_write workouts_write`, Review; Athlet OAuth | cloud-api.wahooligan.com, docs/plan-json-format.pdf (1.0.0), eu.wahoofitness.com/wahoo-api-agreement | verifiziert; **Format gebaut** (`lib/uhr/wahooPlan.ts`), Anbindung offen |
| Wahoo ELEMNT ACE/BOLT 3/ROAM 3 | FIT per USB in den Ordner `plans` | Dateiimport | Struktur ja, kein Termin, nicht in der App verwaltbar | FIT-Ziele; welche der ELEMNT auswertet, undokumentiert | nichts; Athlet: USB in der App freischalten | support.wahoofitness.com 28544587410450 | erreichbar |
| **COROS** | Open API V2.1.1: `POST /coros/tp/workout/push` (neu: legt an ODER aktualisiert, eigene Id), `tp/list/push`, `tp/workout/deleteById` | Partner: „registered company", „demonstrated user base"; Antrag am 07.09.2026 eingereicht, Referenz-PDF liegt vor | Struktur mit `Repetition`, Schrittnamen, offene Schritte (`EndManually`), Termin per `WorkoutDay` + `StartTime`; nur run/bike/swim/strength/trailRun; Ziele nur bei run/bike/trailRun | HF bpm (`RangeOfThresholdHr`), Watt (`RangeOfFtp`), Pace m/s (`RangeOfThresholdSpeed`) oder % der Schwelle | Partner-Freigabe; Athlet OAuth | COROS API Reference V2.1.1 (September 2026) | **gebaut** (`lib/uhr/corosZiel.ts`, `lib/corosSchreiben.ts`, `lib/uhr/corosPlan.ts`), wartet auf die Freigabe |
| COROS | MCP mit OAuth (`mcp.coros.com`) | kein Antrag — aber Schreib-Tools laut README „coming soon", Hilfeseiten widersprechen sich | unbekannt | unbekannt | MCP-Client serverseitig | support.coros.com 53181619102996, github.com/coroslab/COROS-MCP | **nicht verifizierbar**; nach Sept. 2026 neu prüfen |
| COROS App/Hub | Datei-Import geplanter Einheiten | gar nicht (nur Aktivitäten) | — | — | — | Training-Hub-Manual | existiert nicht |
| **Suunto** | SuuntoPlus Guides API (`POST/PUT/DELETE /v2/guides/files`, ZIP mit guide.json, externalId, localDate) | Partner, „not for personal use", Antwort binnen 2 Wochen, kostenlos | 1–1000 Schritte, Repeat 1–100, Termin per localDate, ändern/löschen | HF bpm, Speed/Pace m/s, Watt, Kadenz (min/max) | Partnerantrag als Organisation | SuuntoplusGuideCloudAPI.pdf, apizone.suunto.com/faq | verifiziert, nicht erreichbar |
| Suunto App | Datei-Import | gar nicht („not currently possible") | — | — | — | suunto.com FAQ | existiert nicht |
| **Polar** | AccessLink v3 / v4 | **nur lesend** (calendar-targets GET) | — | — | — | polar.com/accesslink-api, polar.com/polar-api-v4 | kein Schreibweg |
| Polar | Flow „Phased target" von Hand / Flow for Coach | manuell | Phasen, Wiederholungen, Termin | HF-/Speed-/Power-Zonen | ein Mensch tippt | support.polar.com | kein API |
| Polar | über TrainingPeaks (offiziell seit 18.03.2025) | Zwischenplattform, Betreiber bräuchte TP-Partner-API | Phasen inkl. Wiederholungen, max. 20 Phasen, 1× täglich | Zonen HF/Speed/Power (Custom Zones in Flow) | siehe TrainingPeaks | polar.com media-room, support.polar.com | nur mit TP |
| **Huawei** | Health Kit REST „Importing Running Courses" (`POST/PUT /healthkit/v2/trainingplan/workouts`, Scope `healthplan.write`) | Partner: Bewerbung ~15 Werktage, Test 100 Nutzer, Verifizierung mit Video; Einzelentwickler nur mit AppGallery-App; Enterprise ≥ CNY 1 Mio. | Wiederholungen, Warm up/Run/Walk/Rest/Relax; **nur Laufen**, kein Termin, kein DELETE, Uhr-Sync manuell | HF bpm, Pace ms/km, Schrittfrequenz; **kein Watt** | praktisch verschlossen für eine Web-App | developer.huawei.com HMSCore running-course-import | verifiziert, nicht erreichbar |
| **Apple Watch** | WorkoutKit in eigener iOS-App (CustomWorkout → WorkoutPlan → WorkoutScheduler) | App-SDK, Apple Developer 99 USD/Jahr (Einzelperson ok), iOS 17+/watchOS 10+ | Warmup, IntervalBlock(iterations), Cooldown, Goals open/time/distance; ein Alert je Schritt; Schwimmen **seit iOS 18 möglich** (Pool); Limit `maxAllowedScheduledWorkoutCount` — Wert nicht dokumentiert, WWDC23 nennt 15, Fenster ±7 Tage | HF range/zone, Power range/zone/threshold, Speed (Pace als Speed), Kadenz | eigene App — die geplante iOS-Sync-App ist der Träger; Athlet: `requestAuthorization()` | developer.apple.com/documentation/workoutkit, WWDC23 10016, WWDC24 10084, Forum 767737 | API verifiziert; **Zustellung unzuverlässig, `schedule` wirft nicht** — siehe 5.1 |
| Apple Watch | von aussen (HealthKit/REST) | gar nicht | — | — | — | developer.apple.com/documentation/healthkit | existiert nicht |

### 4.2 Zwischenplattformen und Dateiformate

| Ziel | Weg | Zugang | Reicht weiter an | Betreiber muss | Beleg | Status |
|---|---|---|---|---|---|---|
| **Intervals.icu** | Open API: `POST /api/v1/athlete/{id}/events/bulk?upsert=true` (external_id), PUT/DELETE, bulk-delete; Text-DSL oder fit/zwo/mrc/erg | **API-Key sofort** (nur eigenes/gecoachtes Konto); OAuth-App per Antrag, „Pending until approved"; kostenlos | Garmin (7 Tage), Wahoo, Suunto (Guides), COROS, Zwift — **nicht Polar, nicht Apple** | nichts (Key) bzw. OAuth-Antrag; **Kernfrage offen:** ob per API angelegte Events weitergereicht werden (ein Nutzerbericht: nein für FIT-Upload) | intervals.icu/api/v1/docs, features/open-api, Betreiber-Forum | API verifiziert, Weiterleitung nicht verifiziert |
| TrainingPeaks | Partner API `POST /v2/workouts/plan` (Structure-Objekt), PUT, DELETE | Partner: „not accepting any new API partners at this time", nicht für personal use | Garmin (15 Tage), Apple, Wahoo, Polar, COROS, Suunto, Zwift | Firma + Freigabe; Athlet Premium für künftige Workouts | github.com/TrainingPeaks/PartnersAPI/wiki, api.trainingpeaks.com/request-access | nicht erreichbar |
| Final Surge, TrainerRoad, Xert, Strava | — | kein Schreibweg für Dritte | — | — | jeweilige Hilfeseiten | existiert nicht |
| Today's Plan | — | Dienst eingestellt | — | — | todaysplan.com.au | existiert nicht |
| Zwift | .zwo im Ordner `Documents/Zwift/Workouts/{ID}` | Handarbeit am Rechner | — | — | support.zwift.com | erreichbar, manuell |
| Hammerhead Karoo | Dashboard: ZWO/FIT hochladen (Zonenziele nicht) | Handarbeit | — | — | support.hammerhead.io 4416694669851 | erreichbar, manuell |
| Kalender (CalDAV/ICS) | Termin mit Titel und Beschreibung | läuft im Projekt | kein Gerät führt daraus ein Workout aus | — | — | läuft |
| FIT-Workout (Datei) | Träger für Garmin (USB), Wahoo ELEMNT (USB), Karoo (Dashboard) | frei | — | — | developer.garmin.com/fit/… | läuft (`.fit laden`) |

**Fazit (Stand 09.09.2026):** ohne Partnerstatus gibt es genau vier automatisierbare Wege. Drei davon sind gebaut — Garmin inoffiziell (läuft seit je), Intervals.icu als Verteiler an Garmin/Wahoo/Suunto/COROS/Zwift (braucht nur den API-Key des Athleten; ob die Weiterleitung per API angelegte Events erfasst, ist weiterhin nicht belegt — siehe 6.2) und Wahoo Cloud API (wartet auf die App-Registrierung des Betreibers). Der vierte, Apple WorkoutKit, ist technisch erreichbar, aber seine Zustellung ist unzuverlässig — Begründung in 5.1. Alles andere ist Partnerprogramm, Handarbeit des Athleten oder existiert nicht. **Nachtrag 15.09.2026:** COROS ist seither als fünfter Weg gebaut — Lesen (Trainings mit FIT-Detail, Tagesdaten, zwei Push-Empfänger) UND Schreiben über die Partner-API; er braucht die Partner-Freigabe, die beantragt ist.

## 5. Was umgesetzt ist (Phase C, Stand 09.09.2026)

- **COROS (15.09.2026):** `lib/coros.ts` (OAuth mit Token-VERLÄNGERUNG statt -Erneuerung, Trainingsliste in 30-Tage-Fenstern bis 90 Tage zurück, Tagesdaten, Sync), `lib/corosFit.ts` (FIT-Datei der Einheit mit Garmins Decoder → dieselbe Detailansicht wie Garmin und Apple Health; nur von `*.coros.com`, 25 MB), `lib/corosWebhook.ts` (client/secret in konstanter Zeit, Zeitstempel gegen Wiedereinspielung, Nutzlast nur als Auslöser), `lib/corosSchreiben.ts` + `lib/uhr/corosPlan.ts` + `lib/uhr/corosZiel.ts` (Push als Upsert über eine aus der Planzeile abgeleitete 31-Bit-Id, 14 Tage, absolute Ziele, Verluste bei Kraft/Schwimmen sichtbar). Vier Routen (authorize, callback, Workout-Push, Tagesdaten-Push), Status-Check auf `ready`. 34 Prüfungen in sechs Testdateien, davon die FIT-Übersetzung gegen Garmins eigenen Encoder/Decoder.

- Vorher-Tests: `tests/uhrPushGarmin.test.mjs` (22), `tests/uhrFitDatei.test.mjs` (6).
- Abstraktion: `lib/uhr/faehigkeiten.ts`, `lib/uhr/abbildung.ts` (Verluste, Fallback-Kette, Nullprobe Garmin), `lib/uhr/zielUmrechnung.ts` (Zonentabellen, jetzt eine Stelle für Analyse, Zonenrechner und Uhr), `lib/uhr/struktur.ts` (Struktur beschaffen, zielunabhängig), `lib/uhr/wahooPlan.ts` (Format).
- Sichtbare Verluste: /plan unter der Uhr-Zeile, Werkzeugantwort, FIT-Route (Header).
- `.fit`-Download erzeugt die Struktur bei Bedarf (Fehler 2 behoben).
- Zwei Bugfix-Commits, einzeln revertierbar: Neuplanung räumt nur noch, was sie löscht (Fehler 1); Bulk-Push und Aufhol-Netz in der Zeitzone des Athleten.
- **E3 entschieden und gebaut:** Tabelle `watch_ziele` (Migration `0096`, produktiv vor dem Code) — eine Zeile je (geplante Einheit, Ziel), mit `ON DELETE SET NULL`, damit eine gelöschte Planzeile die externe Kennung als Waise stehen lässt statt sie mitzunehmen. Garmin bleibt bewusst auf seinen Spalten: er läuft bei echten Athleten und hat 22 Charakterisierungstests.
- **Ziel 1: Intervals.icu** (`f7e01a1`) — Text-DSL, `upsert=true`, `bulk-delete`, Verbinden über API-Key auf /verbindungen.
- **Ziel 2: Wahoo** (`53a8057`) — zweistufig (Plan, dann Termin), Fenster 7 Tage, Scopes erweitert.
- Der Ziel-Zustand steht auf /plan unter der Einheit („Auch bei Intervals.icu", Fehlschlag im Klartext).
- Tests: 22 + 6 + 22 (Abbildung) + 7 (Neuplanung) + 8 (Wahoo-Format) + 15 (Ziel-Push, echte DB) + 15 (Intervals-DSL) + 14 (Intervals-API) + 16 (Wahoo-Schreiben) + 6 (Anzeigetext).

### 5.1 Apple WorkoutKit — belegt, und der Befund spricht gegen einen schnellen Bau

Die Recherche gegen Apples eigene Doku-API, die WWDC-Transkripte und das Entwicklerforum (09.09.2026) hat das Bild gedreht. Was gut aussieht: das Datenmodell passt fast eins zu eins auf unseren `WatchPlan` (Warmup, `IntervalBlock(steps, iterations)`, Cooldown; Ziele open/time/distance; ein Alert je Schritt für Puls, Watt, Tempo, Kadenz), **eine watchOS-App braucht es nicht** (Apples eigener Beispielcode hat kein watchOS-Target — die Einheit landet in Apples Workout-App), und `WorkoutPlan(_:id:)` nimmt eine selbst vergebene UUID, also dieselbe Kennungs-Mechanik wie bei Garmin. Das **Schwimm-Verbot ist seit iOS 18 aufgehoben** (die Zeile in der Matrix unten stammt aus WWDC23).

Was dagegen spricht, und zwar deutlich:

1. **`schedule(_:at:)` wirft nicht.** Die Signatur ist `async` ohne `throws` — es gibt keinen Fehlerkanal, auch nicht bei fehlender Berechtigung, überschrittenem Limit oder unbrauchbarem Datum. Ein Fehlschlag ist nur dadurch von einem Erfolg zu unterscheiden, dass man anschliessend `scheduledWorkouts` liest und nachsieht. Für uns hiesse das: „auf der Uhr" dürfte dort nicht stehen, nur „an das System übergeben".
2. **Der Sync zur Uhr ist seit iOS 18.2 wiederholt gebrochen** ([Forum 767737](https://developer.apple.com/forums/thread/767737)): November 2024 gemeldet, Juli 2025 von einem Apple-Ingenieur mit iOS 26 Beta 3 behoben, Oktober 2025 durch 26.0.1 wieder gebrochen, **letzte Meldung April 2026**. Mehrere unabhängige Entwickler über 17 Monate, betroffen ist auch Apples eigener Beispielcode.
3. **Nicht dokumentiert:** ob zweimaliges Planen derselben UUID ein Duplikat erzeugt, welche Felder in `DateComponents` Pflicht sind, der Wert von `maxAllowedScheduledWorkoutCount` (die „15" stammt aus WWDC23; ein Entwickler berichtet 50), was beim Überschreiten passiert (anekdotisch: alle bestehenden werden gelöscht), Info.plist-Schlüssel und Entitlement, die Liste unterstützter Sportarten.
4. **Es kostet einen EAS-Build je Änderung.** Ein natives Modul ist kein JavaScript — anders als Phase 3 der Sync-App, die bewusst reines JS blieb. Und `expo-modules-core` setzt das Deployment-Target auf 16.4, WorkoutKit verlangt 17.0; der saubere Weg ist `@available(iOS 17.0, *)` plus Laufzeitprüfung, nicht das Target anzuheben (das schlösse iOS-16-Geräte aus).

**Empfehlung:** nicht als nächstes bauen. Der ursprüngliche Reiz war „das Gerät, das die meisten Athleten ohnehin tragen" — aber ein Kanal, dessen Zustellung seit anderthalb Jahren wackelt und bei dem ein Fehlschlag von aussen unsichtbar bleibt, ist schlechter als die `.fit`-Datei, die es heute schon gibt. Wenn er kommt, dann mit `remove` vor `schedule` (die Idempotenz-Regel, die bei Garmin die Doppel beseitigt hat) und mit einer Erfolgskontrolle über `scheduledWorkouts` statt eines angenommenen Erfolgs.

## 6. Was vom Betreiber kommen muss (Phase D), nach Aufwand

1. **Nichts (0 Min):** Garmin läuft; die `.fit`-Datei deckt Garmin per USB, neue Wahoo ELEMNT per USB und Karoo per Dashboard ab.
2. **Intervals.icu — nichts (0 Min):** der Adapter ist gebaut und braucht nur den API-Key des Athleten, den er selbst auf /verbindungen einträgt (Intervals.icu → Settings → Developer). Kein Antrag, keine Freigabe, keine Umgebungsvariable. Wir lesen beim Verbinden aus, ob „Upload planned workouts" für sein Gerät angehakt ist, und sagen es ihm — fehlt der Haken, kommt bei uns alles gut an und auf der Uhr nichts.
   **Die Kernfrage ist damit NICHT beantwortet, nur eingegrenzt.** Belegt ist die Weiterleitung geplanter Einheiten überhaupt (Betreiber-Zitat: „Only the next 7 days of planned workouts are uploaded to Garmin (and other integrations)"). NICHT belegt ist, dass ein über `events/bulk` angelegtes Event denselben Weg nimmt — der Nutzerbericht, der Zweifel geweckt hat, betraf einen FIT-Upload, also einen anderen Weg. Beantworten kann das nur ein Athlet mit Intervals-Konto UND verbundener Uhr: Einheit pushen, am nächsten Tag auf der Uhr nachsehen. **Bis dahin steht auf /plan „Auch bei Intervals.icu" — was stimmt: sie liegt dort. Ob sie weitergereicht wurde, wissen wir nicht und behaupten es nicht.**
3. **Wahoo (~30 Min + Wartezeit):** App auf developers.wahooligan.com beantragen — **Sandbox und Produktion sind GETRENNTE Anwendungen und lassen sich nicht ineinander umwandeln, also beide gleich beantragen.** Scopes `user_read workouts_read workouts_write plans_read plans_write offline_data`. Wer schon verbunden ist, muss danach einmal neu verbinden: ein Token trägt die Rechte, die beim Erteilen galten (der 403 sagt genau das). Der Code steht.
4. **Apple (99 USD/Jahr): vorerst nicht.** Die Mitgliedschaft läuft ohnehin für die iOS-Sync-App, und das WorkoutKit-Modell passt auf unseren `WatchPlan` — aber die Zustellung zur Uhr ist seit anderthalb Jahren wiederholt gebrochen und ein Fehlschlag bleibt unsichtbar, weil `schedule()` nicht wirft (Abschnitt 5.1). Solange das so ist, ist die `.fit`-Datei der ehrlichere Weg. Neu prüfen, wenn Forum 767737 länger ruhig bleibt.
5. **COROS (~0 Min nach der Freigabe):** der Partner-Antrag ist eingereicht (07.09.2026), der Code steht vollständig (DEPLOYMENT.md 10g). Nach der Freigabe `COROS_CLIENT_ID`/`SECRET` setzen, die Anbindung erst gegen `opentest.coros.com` prüfen (`COROS_TEST_UMGEBUNG=1`), dann `COROS_PUSH_CLIENT`/`SECRET` eintragen, sobald COROS den Push freischaltet. Der MCP-Weg ist damit gegenstandslos.
6. **Suunto:** Partnerantrag über suunto.com/welcomepartners (kostenlos, 2 Wochen, „not for personal use" — braucht einen Auftritt als Organisation).
7. **TrainingPeaks:** derzeit „not accepting new API partners"; Firma; Athleten bräuchten Premium.
8. **Garmin offiziell:** business-only, Anträge laut Forum pausiert — die offene Bewerbung bleibt, nichts zu tun.
9. **Polar:** kein Weg ausser über TrainingPeaks (siehe 7). **Huawei:** für eine Web-App nach den dokumentierten Regeln praktisch verschlossen.

Entscheidungen offen: keine mehr — **E2 ist seit dem 21.09.2026 gebaut** (`lib/uhr/pushAufgegeben.ts`, siehe oben). **E3 ist entschieden und gebaut** (Tabelle `watch_ziele`, siehe 5).
