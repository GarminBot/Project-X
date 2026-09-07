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
- E2: Telegram-Nachricht bei dauerhaft scheiterndem Auto-Push? (Nicht gebaut.)
- E3: Tabelle `watch_ziele` für ein zweites Fernziel — erst, wenn Phase B eines belegt.

## 4. Phase B und D

Siehe Abschnitt 5 und 6 unten (werden nach der Recherche gefüllt).
