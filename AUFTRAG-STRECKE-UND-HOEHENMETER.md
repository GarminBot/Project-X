# Auftrag: Der Coach holt die Wettkampfstrecke selbst — und bereitet auf ihre Höhenmeter vor

**Stand: 23.09.2026.** Gefragt: *„wir können ja schon die höhendaten oder das streckenprofil von einem wettkampf hochladen. nun ist es so, dass es cool wäre, wenn das der bot selber machen würde/könnte. online recherchieren kann er ja schon. … auch auf hinsicht auf die vorbereitung, dass man zum beispiel für einen traillauf mehr höhenmeter trainiert etc."*

Dieses Dokument ist der Plan. **Noch kein Code, keine Migration.** Grundlage ist eine Abklärung am selben Tag: Code gelesen, echte Rennseiten so abgerufen, wie es unser Server täte, und die Produktion nur lesend abgefragt.

---

## 0. Entscheidungen (getroffen am 23.09.2026)

| Frage | Entscheid | Folge |
|---|---|---|
| Wie selbständig sucht der Coach? | **(b)** Beim Eintragen eines Wettkampfs gleich suchen. Speichern, wenn die Prüfung passt, sonst nachfragen. | Suche als Hintergrundlauf nach jedem Anlegen, siehe Phase 2 |
| Welche Quellen? | **Nur offizielle**: der Veranstalter und seine offizielle Plattform (z.B. utmb.world) | Drittseiten (Tracedetrail, Blogs, Strava-Routen, Komoot) zählen nie, auch wenn die Suche sie findet |
| Eckdaten ohne Datei? | **Ja**, als eigenes strukturiertes Feld am Wettkampf statt Freitext in der Notiz | Neue Spalte, Phase 2 |
| Reihenfolge | **(1)** Strava-Höhenmeter + Hm pro Woche → **(2)** Strecke selbst holen + Eckdaten → **(3)** Anforderung gegen Ist-Stand → **(4)** Regeln im Referenzdokument | Die Phasen unten |

**Was ausdrücklich NICHT Teil davon ist:** Routenplanung. Der Entscheid vom 21.09.2026 (`AUFTRAG-STRECKEN-UND-ROUTEN.md` H.6) bleibt unberührt. Hier gibt es kein Routing und keine neue Strecke, nur die Strecke, die der Veranstalter schon veröffentlicht hat. Auch nicht dabei: konkrete Trainingsrunden aus den eigenen Spuren vorschlagen („nimm die Runde vom 12.08.") — das war Stufe 1 der Routenplanung.

---

## 1. Befund

### 1.1 Produktion (nur lesend, 23.09.2026)

- **19 Wettkämpfe, davon 0 mit Streckenprofil.** Den Upload auf `/plan` benutzt niemand.
- Zwei Trailrennen stehen an: „Trail & Tarmac" (02.10., B, Athlet 53710169) und „Trail do Aqueduto" (11.10., B, Athlet 485e337f). Beim zweiten steht „12.5 km, 550 Hm, Portugal" nur als Freitext in der Notiz.
- **53710169 läuft nur über Strava**: 23 Läufe und 5 Wanderungen in 8 Wochen, **alle ohne Höhenmeter**. Der Coach kann bei ihm nicht wissen, wie viel Höhe er trainiert.
- Zum Vergleich 485e337f über Garmin: 16 Trailläufe in 8 Wochen, rund **1'100 Hm pro Woche**.

### 1.2 Wo die Rennseiten ihre GPX haben (Stichprobe)

Abgerufen ohne JavaScript und ohne Login, also genau so, wie es ein Server kann. Die Dateien liefen durch den echten Parser (`lib/gpx.ts`).

| Rennen | GPX für den Server erreichbar? | offiziell | aus der Datei gerechnet |
|---|---|---|---|
| Eiger Ultra Trail E101 | ja: `"gpxUrl"` in den Seitendaten (`__NEXT_DATA__`) | 100.7 km, +6'391 Hm | 99.1 km, +5'994 Hm |
| Zugspitz Grainau Trail | ja, gleich (UTMB) | 15.9 km, +770 Hm | 15.7 km, +707 Hm |
| Jungfrau-Marathon | ja, Link `…?file=…/Originalstrecke_2024.gpx` | 42.2 km, 1'953 Hm | 42.3 km, +1'837 Hm |
| Swissalpine K42 | ja, Link auf `wp-content/uploads/…gpx` | 42.1 km, ±2'609 Hm | 42.3 km, +2'325 Hm |
| Swissalpine K23 | ja, **aber die falsche Datei**: die Seite verlinkt die K12 | 23.2 km, ±923 Hm | 12.7 km, +304 Hm |
| Sierre-Zinal | nein, die GPX-Seite baut ihren Inhalt per Skript | | |
| Aletsch-Halbmarathon | nein, nur eine eingebettete Outdooractive-Karte | | |
| Swiss Canyon Trail, Glacier 3000, Irontrail | nicht gefunden (eine Ebene tief gesucht) | | |

Alle geladenen Dateien liefen sauber durch (keine als „unsicher" markiert, Profil 5–15 KB). Die Jungfrau-Datei hat 5.2 MB und 67'296 Punkte: zu gross für den Browser-Upload (Vercel-Grenze), für einen Download auf dem Server kein Problem.

**Bei UTMB stehen die offiziellen Zahlen maschinenlesbar daneben**: `"track":{"distance":100726,"gainElevation":6391,"lossElevation":6390}`. Dort braucht es für die Eckdaten kein Modell.

### 1.3 Drei Befunde, die das Design bestimmen

1. **Veranstalter verlinken falsche Dateien.** Ohne Prüfung hätte der Coach für die K23 still die 12.7-km-Strecke hinterlegt. Pacing und Verpflegung wären daraus gerechnet worden. → Die Prüfung gegen die offiziellen Zahlen ist Pflicht, nicht Zierde.
2. **Das Jahr ist unsicher.** Die Jungfrau-Datei heisst „2024". Sie passt vermutlich noch (Zielhöhe 2'330 m, der Eigergletscher liegt laut Seite auf 2'320 m), wissen kann der Coach das aber nicht. → Jahr aus Datei- oder Pfadname lesen und dazusagen.
3. **Unsere Höhenmeter liegen 6–11 % unter den offiziellen.** Ursache ist die 10-m-Hysterese (`SCHWELLE_M` in `lib/gpx.ts`), die GPS- und Höhenmodell-Rauschen absichtlich nicht mitzählt. Veranstalter zählen feiner. → Die Toleranz muss asymmetrisch sein, und dem Athleten nennt man die offizielle Zahl.

### 1.4 Was im Code fehlt

- **Die Recherche liefert keine Adressen.** `lib/recherche.ts` gibt dem Coach eine Textzusammenfassung, keine Links, keine Dateien. Das ist Absicht (Quarantäne, siehe `AUFTRAG-RECHERCHE.md`). OpenRouter liefert die Fundadressen laut Doku als `choices[0].message.annotations[].url_citation.url`. `lib/llm/strukturiert.ts` liest im nicht gestreamten Zweig nur `message.content` und wirft den Rest weg.
- **Strava-Höhenmeter werden verworfen.** `total_elevation_gain` steht in derselben Antwort (SummaryActivity), fehlt aber im Typ `StravaActivity` (`lib/strava.ts`). Das ist dasselbe Muster wie früher bei Watt und Kalorien.
- **Den Abstieg speichert keine Quelle.** Garmin wird nur mit `elevationGain` gelesen (`lib/garminActivityDetail.ts`), die Sync-App liest nur `HKElevationAscended`, Strava kennt keinen Abstieg.
- **Hm pro Woche stehen nirgends im Kontext.** Die Werte je Einheit werden geladen (`GARMIN_SKALAR` in `lib/repo.ts`), aber bewusst nicht gerendert (`lib/coach.ts`, Kommentar bei `zonenZeile`).
- **Die Strecke wirkt nur auf den Renntag**: Pacing und Verpflegung (`lib/racePlan.ts`), und das erst ab 28 Tagen vorher (`STRECKE_DETAIL_TAGE` in `lib/coach.ts`). Davor sieht die Planung eine einzige Zeile.
- **Im Referenzdokument steht keine Regel zur Höhenmeter-Vorbereitung.** Es gibt GAP (7.3), Verpflegung nach Strecke (13.5) und „Anstiegsintervalle" beim MTB (Abschnitt 4). Zu Höhenmeter-Steigerung, Bergab-Training und Gehpassagen steht nichts. Ob die Planung heute Bergtraining einbaut, hängt am Modellwissen — genau das, was das Projekt vermeiden will.

---

## 2. Randbedingungen für alle Phasen

- **Quarantäne bleibt.** Kein Modell mit Werkzeugen liest je eine fremde Seite. Wo ein Modell etwas aus einer Seite auswählen muss, wählt es per Index aus **unserer** Liste (wie bei Europe PMC), und eine Zahl zählt nur, wenn sie wörtlich im abgerufenen Seitentext steht.
- **Eine GPX geht nie durch ein Modell.** Der Parser liest nur Koordinaten und Höhen. `<name>`, `<desc>` und Kommentare erreichen den Coach nie. Damit kann eine Datei keine Anweisung einschleusen.
- **Nur offizielle Quellen** (Entscheid). Die Herkunftskette muss beim Veranstalter beginnen: Die Datei ist direkt auf einer Seite des Veranstalters oder seiner offiziellen Plattform verlinkt. Der Ablageort der Datei selbst darf anders heissen (z.B. `pdf.utmb.world`, `wp-content`).
- **Migrationsrichtung** (CLAUDE.md): Spalte hinzufügen → Migration ZUERST gegen Produktion, dann Code pushen.
- **Die Wächter-Tests bleiben grün.** Vor allem `planAufloesung`, `planGleichheit`, `planFrische`, `modulzustand` (kein Zustand im Modulspeicher, also auch kein Seiten-Cache im Speicher) und `oeffentlichePfade` (neue interne Route).
- **Dateien als UTF-8**, Prüfung wie in CLAUDE.md.
- **Keine echten Veranstalter-Dateien ins Repo.** Die Test-Fixtures werden synthetisch nachgebaut, mit derselben Struktur (Link-Formen, `__NEXT_DATA__`-Ausschnitt, GPX mit `trkpt`/`rtept`/ohne `ele`). Die Rechte an den Originalen liegen beim Veranstalter.
- Nach jeder Phase: tsc, Lint, betroffene Tests plus Wächter, UTF-8-Prüfung, Eintrag unter „Zuletzt" in CLAUDE.md, Commit mit dem **Befund** als Nachricht, Push, **Stopp**.

---

## 3. Die Phasen

### Phase 1 — Höhenmeter, die wir schon bekommen, nicht mehr wegwerfen

**Ziel:** Jede Einheit trägt ihre Höhenmeter, egal aus welcher Quelle, und der Coach sieht die Hm pro Woche.

**Bau:**
1. **Zwei neue Spalten auf `activities`**: `elevation_gain_m` und `elevation_loss_m` (integer, nullable, quellenneutral). Vorbild ist `activities.calories`, das denselben Weg gegangen ist: eigene Spalte, gespiegelt beim Detailabruf, Altbestand per Migration (0091).
   - **Nicht** ins `garmin_detail` schreiben. `mergeDuplicateActivities` (`lib/analyticsShaping.ts`) übernimmt `garminDetail` von der Zweitquelle nur, wenn die Basis keins hat. Ein Strava-Teilobjekt `{hoehenmeter}` würde also bei einem Athleten mit Strava vorn in der Quellen-Reihenfolge Garmins volles Detail (Zonen, Runden, Trainingseffekt) verdrängen.
2. **Befüllen:**
   - Strava: `total_elevation_gain` aus der Summary (0 heisst bei Strava oft „kein Wert", also wie bei Watt nur plausible Werte übernehmen).
   - Garmin: `elevationGain`, dazu `elevationLoss`, beim Detailabruf. Ob Garmins Übersicht `elevationLoss` wirklich liefert, am echten Abruf prüfen.
   - Apple Health: `elevationM` (nur Aufstieg). Den Abstieg nur, wenn die Sync-App `HKElevationDescended` später liefert; das ist nicht Teil dieser Phase.
   - Übrige Quellen (Polar, Suunto, COROS, Wahoo, Google Health): nur, wo die Antwort den Wert ohne zusätzlichen Abruf enthält.
3. **Altbestand:**
   - Garmin und Apple Health per SQL in der Migration aus `garmin_detail->'hoehenmeter'`.
   - Strava: **Korrektur beim Bau** — der Sync liest nach dem Erst-Sync nur **14 Tage** zurück, nicht 90. Deshalb einmal das volle 90-Tage-Fenster, mit Vermerk `connections.meta.hoehenmeterNachtrag`, danach wieder 14. Und die neue Spalte muss in `setWhere` von `upsertActivities` stehen, sonst gilt die Zeile als unverändert und wird nie nachgetragen.
4. **Beide Zusammenführungen ergänzen**: `mergeDuplicateActivities` (`lib/analyticsShaping.ts`) und `mergeGroupForCoaching` (`lib/sync.ts`), je „fehlt → von der Zweitquelle nehmen", wie `calories`. Sonst zählt eine Garmin+Strava-Doppeleinheit entweder doppelt oder gar nicht.
5. **Kontext:**
   - In `aktivitaetsZeile` und `compactActivities` ein „· 820 Hm" ab 50 Hm (dieselbe Schwelle wie im Urteil der Uhr).
   - Unter „## Trainingslast" eine Zeile: „Höhenmeter: Ø X/Woche (4 Wochen), Ø Y/Woche (8 Wochen), grösste Einheit Z Hm". Aus den **zusammengeführten** Einheiten gerechnet (`einheiten`, nicht `activities`).
   - Die Zeile erscheint nur, wenn in 8 Wochen mindestens eine Einheit Höhenmeter hat, und nur für Ausdauer-Sportarten mit Strecke (Laufen, Rad, MTB, Triathlon, Ski). Für Fussball oder MX wäre sie Rauschen.

**Prüfung:**
- Strava-Abbildung (Wert, 0 → null, fehlend → null)
- Zusammenführung: Garmin+Strava-Paar zählt einmal, und der Wert kommt aus der Zweitquelle, wenn die Basis keinen hat
- Upsert trägt bei einer bestehenden Zeile den Wert nach (der `setWhere`-Fall)
- Die Kontextzeile erscheint nur mit Daten und nur für die richtigen Sportarten

**Gegenproben**, jede einzeln belegt und danach byte-gleich zurück:
- Spalte aus `setWhere` nehmen → der Nachtrag-Test wird rot
- Zeile in einer Zusammenführung streichen → der Doppel-Test wird rot

**Nach dem Deploy nachsehen:** Bei 53710169 tragen die Strava-Läufe nach dem nächsten Sync Höhenmeter.

### Phase 2 — Die Strecke selbst holen, plus Eckdaten

**Ziel:** Wird ein Wettkampf eingetragen, sucht der Coach im Hintergrund die offizielle Strecke. Passt sie, speichert er sie. Findet er keine Datei, speichert er wenigstens die Eckdaten. Passt nichts, fragt er nach.

**Bau:**

1. **`lib/fremdAbruf.ts` — sicherer Abruf fremder Adressen.** Das ist neu im Projekt: bisher ruft der Server nur bekannte APIs ab.
   - Nur `https`.
   - Hostname auflösen und verwerfen, was privat, Loopback, Link-Local, CGNAT, ULA oder Multicast ist (inkl. 169.254.169.254).
   - Umleitungen von Hand folgen, höchstens 3, jede neu prüfen.
   - Zeitlimit 10 s. Grössenlimit beim Lesen des Stroms: HTML 3 MB, GPX `MAX_ZEICHEN` (8 MB).
   - Nur GET, keine Cookies, ehrlicher User-Agent mit Kontaktadresse.
   - `robots.txt` des Hosts beachten (Vorschlag, siehe Abschnitt 4).
   - Content-Type **nicht** als Kriterium: die Grainau- und die Jungfrau-Datei kamen als `application/octet-stream`. Ob es eine GPX ist, entscheidet der Parser.
2. **Fundadressen aus der Websuche.** `strukturierterAufruf` gibt im nicht gestreamten OpenRouter-Zweig zusätzlich `annotations` zurück (URL und Titel). An unserem Aufruf zuerst prüfen, ob sie mit Schema-Zwang und GLM wirklich kommen (Gegenprobe wie in `AUFTRAG-RECHERCHE.md`: vor dem Bauen live messen).
3. **`lib/streckenSuche.ts` — der Ablauf je Wettkampf:**
   1. Websuche „*Name* *Jahr* Strecke GPX" (Sprache nach Land des Rennens, sonst Deutsch/Englisch). Ergebnis: die Fundadressen.
   2. **Offizielle Seite bestimmen**: Ein quarantäniertes Modell (ohne Werkzeuge) wählt per Index aus den Fundadressen die Seite des Veranstalters. Dazu kommt eine feste Sperrliste bekannter Sammelseiten (tracedetrail, thepostrace, strava, komoot, outdooractive, wikiloc, alltrails, ahotu, finishers, werun, itra, betrail …). Folgt die Startseite einer Umleitung auf eine Plattform (`zugspitz-ultratrail.com` → `zugspitz.utmb.world`), gilt das Ziel als offiziell. Das hat der Veranstalter selbst so eingerichtet.
   3. **Kandidaten sammeln, ohne Modell**: die offizielle Seite plus die Fundadressen auf derselben Domain, dazu eine Ebene tiefer die internen Links mit Strecken-Stichworten (strecke, parcours, course, route, percorso, trail, races, distanz). Höchstens 10 Seitenabrufe. GPX-Links per Muster: `href`/`src`/`data-*` mit `.gpx`, dazu `"gpxUrl":"…"` aus Seitendaten.
   4. **Eckdaten lesen**: bei UTMB deterministisch aus `"track"`. Sonst liest ein quarantäniertes Modell die Textausschnitte rund um „km"/„Hm"/„D+" und gibt Distanz, Hm auf/ab und den höchsten Punkt mit dem Index der Belegseite zurück. **Belegpflicht:** Jede Zahl muss in einer üblichen Schreibweise (2609, 2'609, 2’609, 2.609, 2 609) wörtlich im Text dieser Seite stehen, sonst fällt sie weg. Eine Seite nennt oft mehrere Distanzen (K12, K23, K42) — das Modell muss die zum Wettkampf passende wählen, die Belegpflicht verhindert nur das Erfinden.
   5. **Dateien prüfen**: höchstens 5 laden, parsen, Profil bauen. Die passende Datei ist die, deren Distanz den offiziellen Wert um höchstens ±10 % verfehlt und deren Hm im Verhältnis 0.75–1.10 zum offiziellen Wert liegen (gemessen: 0.89–0.94, siehe 1.2). Dateinamen mit „schlechtwetter", „bad weather", „mauvais temps", „alternativ", „variante" nur nehmen, wenn nichts anderes passt, und dann dazusagen.
   6. **Jahr** aus Datei- oder Pfadname lesen (`2024`, `GPX 2026`). Liegt es vor dem Renndatum, trotzdem speichern, aber dazusagen („Datei von 2024").
4. **Speichern:**
   - **Neue Spalte `races.eckdaten`** (jsonb): `{ distanzKm, hmAuf, hmAb, hoechsterPunktM, herkunft: "veranstalter" | "athlet" | "datei", url, stand, suche: { am, ergebnis, hinweis } }`.
     - `suche` ist der Vermerk, dass schon gesucht wurde. Ohne ihn suchte der Kalender-Abgleich bei jedem Lauf neu.
     - „athlet" heisst: der Athlet hat die Zahl im Gespräch genannt, der Coach trägt sie über `manage_races` ein.
   - **`Streckenprofil` bekommt ein optionales `fundort`** (`url`, `seite`, `abgerufenAm`, `jahr`). Das ist jsonb, also keine Migration.
   - Bewusst **nicht** in `wettkampf_daten`: `rennBlock` in `lib/coach.ts` behandelt jede Zeile mit `wettkampfDaten` als „Rennen mit Diagnostik". Eckdaten dort würden dieses Urteil verfälschen.
5. **Auslöser (Entscheid b):**
   - Nach jedem Anlegen: Chat-Werkzeug (`lib/raceTool.ts`), Formular auf `/plan` (`lib/actions.ts`), Einrichtung (`lib/einrichtenActions.ts`) und Kalender-Abgleich (`uebernehmeKalenderWettkaempfe`).
   - Nur für Sportarten mit Strecke (Laufen, Rad, MTB, Triathlon, Ski), nur `kind = wettkampf`, nur ohne vorhandenes Profil und ohne `suche`-Vermerk.
   - Der Lauf geht über eine **eigene interne Route** (`/api/internal/strecke-suchen`, nach dem Muster von `plan-regenerate`: angestossen per `after()`, eigenes `maxDuration`). So hängt er weder an der Antwortzeit des Chats noch am Zeitbudget der Formular-Aktion.
6. **Auf Zuruf:** `manage_races` bekommt die Aktion `strecke_suchen` (id, optional `url`).
   - Damit sucht der Coach neu, holt die Strecke für ein C-Rennen oder nimmt die Seite, die der Athlet ihm schickt („hier ist die Strecke: …").
   - Eine vom Athleten genannte Adresse zählt als offiziell; er hat sie ausgesucht.
   - `update` bekommt die Eckdaten-Felder, damit der Coach genannte Zahlen strukturiert ablegt statt in der Notiz.
7. **Nachfragen, wenn nichts passt:**
   - Eine feste Coach-Nachricht im Chat, dazu Telegram, falls verbunden. **Keine Mail** (Vorschlag, siehe Abschnitt 4).
   - Der Text nennt, was gefunden wurde und warum es nicht passt („auf swissalpine.ch liegt für die K23 nur eine 12.7-km-Datei, die K23 hat 23.2 km — schick mir die richtige Datei oder den Link").
   - Auf `/plan` steht am Wettkampf der Stand der Suche.
8. **Anzeige auf `/plan`**:
   - Eckdaten und Fundort am Wettkampf („offiziell 42.1 km · ±2'609 Hm · Strecke von swissalpine.ch, Datei von 2026"), die gerechneten Werte zweitrangig.
   - Sichtprüfung bei 1440 und 390 px. Klassen ohne Breakpoint wirken auf beide Ansichten — daran sind frühere `/plan`-Umbauten schon hängen geblieben.
9. **Einmaliger Nachlauf** nach dem Deploy für alle künftigen A/B-Wettkämpfe mit Strecken-Sportart ohne Profil. In der Produktion heute: Trail & Tarmac, Backyard Ultra, Trail do Aqueduto, Luzern Swiss City Marathon, Gippingen Stauseelauf. Zwei davon sind am 02.10., der Nachlauf gehört also direkt hinter den Deploy.

**Kosten und Zeit:** eine Websuche (gemessen rund $0.0075) plus ein kurzer Auswahl-Aufruf auf GLM je Wettkampf. Seitenabrufe kosten nichts. Geschätzt 10–30 s im Hintergrund. Nebenaufruf mit `notwendig: false`, also fällt er bei erschöpftem Budget weg statt etwas anderes zu verdrängen.

**Prüfung** (Fixtures synthetisch, siehe Abschnitt 2):
- **Link-Extraktion:** Contao-Muster `?file=…gpx`, `wp-content`, `"gpxUrl"` in Seitendaten, relative Pfade.
- **Auswahl und Prüfung:**
  - Die K23-Lage (nur die K12-Datei verlinkt) → nicht gespeichert, Nachfrage mit Begründung
  - K42-Lage (2'325 gegen 2'609 Hm) → angenommen
  - Schlechtwetter-Variante wird zurückgestellt
  - Jahr erkannt
- **Belegpflicht:** eine Zahl, die nicht im Seitentext steht, fällt weg.
- **Offizielle Quellen:**
  - GPX von tracedetrail wird verworfen, auch wenn die Suche sie liefert
  - `pdf.utmb.world`, verlinkt von `eiger.utmb.world`, wird angenommen
- **Sicherheit:**
  - `http://`, `127.0.0.1`, `10.x`, `169.254.169.254`, `[::1]` und eine Umleitung dorthin werden verworfen
  - Grössen- und Zeitlimit greifen
  - `robots.txt`-Verbot wird befolgt
- **Auslöser:**
  - keine Suche für Fussball, Trainingslager, vorhandenes Profil oder vorhandenen Vermerk
  - der Kalender-Abgleich löst nicht zweimal aus

**Gegenproben**, einzeln belegt:
- Distanzprüfung entfernen → K23-Test rot
- `http` zulassen → Sicherheitstest rot
- eine vom Modell genannte Adresse ausserhalb der Fundliste zulassen → Quellentest rot
- Belegpflicht entfernen → Zahlentest rot

**Messung vor dem Commit:** Die neun Rennen aus 1.2 laufen über den echten Pfad (Suche, Abruf, Prüfung). Festgehalten wird die Trefferquote und für jedes Rennen, warum es gespeichert, nur Eckdaten oder nachgefragt wurde.

**Nicht verifizierbar:** das Verhalten über den langen Schwanz der Veranstalterseiten. Die Quote aus neun Rennen ist eine Schätzung, keine Zusage.

### Phase 3 — Was das Rennen verlangt, gegen das, was trainiert wird

**Ziel:** Der Coach und die Planung sehen ab Beginn der spezifischen Vorbereitung, was die Strecke verlangt und wo der Athlet steht. Die Entscheidung trifft der Coach aus diesem Abstand, nicht aus dem Bauch.

**Bau:**
1. **Feinere Einteilung beim Profilbau** (`baueStreckenprofil`, aus dem vollen 25-m-Raster, nicht aus der reduzierten Anzeigekurve): Kilometer je Steigungsklasse bergauf und bergab — laufbar (3–10 %), steil (10–20 %), sehr steil (> 20 %). Die Klassengrenzen sind ein Vorschlag. Phase 4 kann sie aus der Literatur ersetzen, deshalb als benannte Konstanten.
   - Optionale Felder, `version` bleibt 1. In der Produktion gibt es noch kein einziges Profil, also auch keinen Altbestand.
2. **`lib/streckenAnforderung.ts` (rein).** Aus Profil oder Eckdaten:
   - Hm/km
   - grösster Anstieg und grösste Abfahrt am Stück (Länge, Hm, Ø Steigung)
   - Kilometer je Steilheitsklasse
   - höchster Punkt

   Aus den **zusammengeführten** Einheiten der letzten 4 und 8 Wochen: Hm/Woche, Abstieg/Woche (wo bekannt), grösste Einheit in Hm und in Dauer.
   - „Längster Anstieg am Stück" im Training ist **nicht messbar**: wir haben je Einheit nur Summen, kein Profil. Das fehlt ehrlich, statt geschätzt zu werden.
3. **Kontextblock** „## Streckenanforderung *Rennen* (in N Wochen)" mit Anforderung und Ist-Stand, drei bis vier Zeilen.
   - Für das nächste A- oder B-Rennen einer Strecken-Sportart mit Profil oder Eckdaten, ab 16 Wochen vorher (Vorschlag, siehe Abschnitt 4).
   - Nur Zahlen, keine Urteile wie „zu wenig". Das Urteil ist Sache des Coachs, und ab Phase 4 hat er dafür die Regel.
   - Rendern in `buildAthleteContext`. Den Baustein in `beschreibeKontext` (`lib/kontextBausteine.ts`) nachtragen, damit `coach_last_turn.kontext` ihn zeigt.
   - Der Renntag-Block (≤ 28 Tage) bleibt, wie er ist.
4. **Neuplanung anstossen**, wenn Profil oder Eckdaten für ein Rennen innerhalb des Fensters neu dazukommen (`deferPlanRegeneration`, Grund „Streckenprofil hinterlegt"). Sonst wirkt eine gefundene Strecke erst beim nächsten regulären Lauf.

**Prüfung:**
- Die reine Funktion mit synthetischen Profilen: bekannte Klassen-Kilometer, grösster Anstieg, Eckdaten ohne Profil
- Der Block erscheint 16 Wochen vor A/B und nicht davor, nicht für C, nicht für Fussball
- Doppeleinheiten zählen einmal
- Die Neuplanung wird angestossen
- Die Plan-Wächter bleiben unverändert grün

**Gegenprobe:** statt `einheiten` die rohen `activities` nehmen → Doppel-Test rot.

### Phase 4 — Die Regeln: was aus den Höhenmetern fürs Training folgt

**Ziel:** Ein neuer Abschnitt im Referenzdokument, mit Quellen, sodass die Vorbereitung auf eine Bergstrecke hergeleitet ist und nicht Modellwissen.

**Vorgehen:**
1. **Recherche mit Quellen**, wie für die übrigen Abschnitte: Europe PMC zuerst, Fachdomains als Rückfall. Zu jeder Aussage die Beleglage, und wo die Evidenz dünn ist, als „Best Practice" gekennzeichnet (wie bei MX und Hyrox).

   Die Fragen:
   - Wie schnell dürfen die Höhenmeter pro Woche steigen (analog zur Volumenregel)?
   - Wie bereitet man gezielt aufs Bergablaufen vor (Muskelschaden, Wiederholungseffekt), und wie spät vor dem Rennen darf die letzte harte Abfahrt sein?
   - Bergintervalle als Laufform des HIT (bisher nur beim MTB erwähnt)
   - Ab welcher Steigung ist Gehen ökonomischer als Laufen, und was bringen Stöcke?
   - Exzentrische Kraft (Quadrizeps, Waden) in der Kraftperiodisierung (Abschnitt 8)
   - Ersatz für Flachländer: Laufband mit Steigung, Treppen
   - Spezifische lange Läufe im renntypischen Gelände in der spezifischen Vorbereitungsperiode (10.1)
   - Taper bei Bergrennen: Abstiege früher reduzieren?
2. **Entwurf** des Abschnitts (Arbeitstitel „16.7 Streckenspezifische Vorbereitung: Höhenmeter, Bergab, Gehpassagen").
   - Neue Regeln ab R-69 im Register (Abschnitt 0), Belege in `lib/regelEvidenz.ts`, damit „warum gilt das" über `consult_framework` mit `regel` beantwortbar ist.
   - **Fynn entscheidet über den Inhalt, bevor er ins Dokument geht.**
3. **Die Lücke im Lastmodell**: Bergab bleibt der Puls tief, der Muskelschaden ist aber hoch. Die Belege dafür stehen schon in 15.4. Die pulsbasierte Last (hrTSS) unterschätzt Abstiege also.
   - Ob und wie Abstiegsmeter als muskuläre Zusatzlast zählen, entscheidet die Recherche (z.B. in Entlastungswochen stärker kürzen).
   - Wo kein Abstieg gemessen ist: bei Rundläufen Abstieg ≈ Aufstieg, bei Punkt-zu-Punkt unbekannt. Die Regel muss das ehrlich behandeln.
4. **Verdrahten:**
   - Die Planung liest den Abschnitt wie die übrigen.
   - Prüfen, ob die Ausführungskontrolle eine langsame Bergpace als Fehler wertet. 5.7.1 regelt bisher nur das unruhige Wattbild am Berg.
   - Bergintervalle gehen mit Puls- oder RPE-Ziel auf die Uhr statt mit Pace. Das verlangt 7.3 Punkt 3 schon, prüfen, ob die Schritt-Erzeugung es einhält.

**Prüfung:** je Regel ein Test, der die Zusage prüft und nicht eine Formulierung (siehe „hohle Wächter"). Gegenprobe je Regel.

---

## 4. Vorschläge, die du noch kippen kannst

Diese Punkte sind nicht entschieden, ich würde sie so bauen:

1. **Automatische Suche nur für A- und B-Rennen**, C nur auf Zuruf. Das deckt sich mit `/plan`, wo der Upload heute auch nur bei A/B erscheint.
2. **Nachfragen ohne Mail**: Telegram, falls verbunden, sonst nur Chat und der Vermerk auf `/plan`. Eine fehlende Strecke ist nicht dringend genug für eine Mail.
3. **`robots.txt` beachten.** Kostet vielleicht einzelne Treffer, ist aber das, was eine seriöse Anwendung tut. Bei einem Abruf je Rennen fällt es sonst nicht ins Gewicht.
4. **Der Anforderungsblock ab 16 Wochen vor dem Rennen.** Die spezifische Vorbereitung dauert laut 10.1 sechs bis zehn Wochen. Die Höhenmeter müssen vorher schon langsam steigen können.

---

## 5. Stand der Umsetzung

### Phase 1 — gebaut am 23.09.2026

**Was jetzt gilt:**
- `activities.elevation_gain_m` / `elevation_loss_m` (Migration 0106, Altbestand aus `garmin_detail.hoehenmeter`).
- Strava aus der Liste (`stravaHoehenmeter` in `lib/strava.ts`: 0 bleibt 0, negativ und über 9000 m werden null).
- Garmin, Apple Health und COROS über den Spiegel in `setActivityGarminDetail`. Der Abstieg kommt von Garmin (`elevationLoss`) und COROS (`totalDescent`).
- Beide Zusammenführungen ergänzen die Höhenmeter aus der Zweitquelle.
- Der einmalige 90-Tage-Nachtrag für Strava mit Vermerk in `connections.meta`.
- Neues Modul `lib/hoehenmeter.ts` (rein):
  - `hmBereich`: zu Fuss oder Rad. E-Bike zählt nicht, Bergsteigen ist zu Fuss, obwohl `classifySport` „mountain" dem Rad gibt.
  - `hoehenmeterLage`: Schnitt über 4 und 8 Wochen, groesste Einheit, fehlende Werte. Ohne 8 Wochen Historie gibt es keinen 8-Wochen-Schnitt.
  - `STRECKEN_SPORTARTEN`: die Liste, die Phase 2 wieder braucht.
- Im Kontext:
  - „· 805 Hm" in der Einheitszeile ab 50 Hm.
  - Unter „## Trainingslast" die Zeile „Hoehenmeter zu Fuss/Rad …". Sie erscheint nur bei einer Strecken-Sportart als Hauptsport oder als künftigem Wettkampf.
- Die 5.7.1-Ausnahme (unruhige Watt am Berg) und die Kerndaten nach dem Training lesen die Spalte vor dem Detail.

**Verifiziert:**
- 20 Prüfungen in `tests/hoehenmeter.test.mjs`, davon drei Flüsse gegen die lokale Datenbank:
  - der echte `syncStravaForUser` mit abgefangenem Strava: 90 Tage beim ersten Lauf, 14 beim zweiten, die 40 Tage alte Einheit bekommt ihren Wert nach
  - Spalte und Spiegel samt dem SQL der Migration selbst
  - `buildAthleteContext` mit einer an Strava weitergeleiteten Garmin-Einheit: zählt einmal
- **Sechs Gegenproben**, jede einzeln eingebaut und danach byte-gleich zurück. Jede schlägt an:
  - Spalte fehlt in `setWhere` → 4 rot
  - Zusammenführung ohne Ergänzung → rot
  - Kontext aus den rohen statt den zusammengeführten Einheiten → rot
  - Nachtrag ohne Vermerk → rot
  - 5.7.1 nur aus dem Detail → rot
  - Strava-Abbildung ohne den Wert → rot
- tsc 0, Lint 0 Fehler.
- Volle Suite 4'468, davon 5 rot, keine davon durch diese Phase:
  - `stravaRueckblick`: der Wächter prüfte die alte Fenster-Regel am Quelltext. Nachgeführt; das Verhalten prüft jetzt der Sync-Test oben.
  - `kontoExport`: in der gemeinsamen lokalen Datenbank liegt schon die Tabelle `ernaehrungsplaene` aus dem nicht gemergten Worktree essplan.
  - `stripeWebhook`: Verbindungs-Timeout der lokalen Datenbank; scheitert genauso in einem Worktree ohne diese Änderung.

**Zur Migration:** Das `when` von 0106 liegt bewusst 60 s vor `0106_ernaehrungsplan` aus dem Worktree essplan. Die war am 23.09. lokal schon angewendet, aber weder auf main noch in Produktion. Wer essplan mergt, nummeriert auf 0107 um und lässt das `when`. Es ist grösser, also wendet der Migrator sie in Produktion danach noch an. Lokal wurde 0106 von Hand eingespielt, weil der Migrator dort wegen der jüngeren essplan-Migration übersprungen hätte.

**Nach dem Deploy nachgesehen (23.09.2026, 21:01), nur lesend:**
- Migration 0106 in Produktion angewendet. Nachtrag aus dem Detail: 399 Garmin- und 15 Apple-Health-Einheiten, genau die, die einen Wert im Detail hatten.
- Live-Stand f5809e4.
- Alle 7 Strava-Verbindungen haben den Vermerk, die Syncs liefen ohne Fehler.
- 452 von 454 Strava-Einheiten der letzten 90 Tage tragen Höhenmeter. Die zwei ohne liegen am Rand des Abruf-Fensters (25.06.).
- Beim Athleten mit dem Trailrennen (53710169) jetzt 56 von 56 Einheiten mit Wert: zu Fuss Ø 639 Hm/Woche über 4 Wochen, Ø 827 über 8 Wochen, grösste Einheit 2'180 Hm (08.08., 31.6 km). Er trainiert also durchaus Höhe; bisher konnte der Coach das nicht wissen.

**Nicht verifizierbar:** ob Garmins Übersicht `elevationLoss` wirklich liefert (kein echter Abruf aus dieser Umgebung). Fehlt das Feld, bleibt der Abstieg leer, ohne Schaden. Das zeigt der erste Garmin-Detailabruf nach dem Deploy.

**Nachgesehen am 24.09. (nur lesend): Garmin liefert den Abstieg.**
- Beide Garmin-Einheiten zu Fuss, die nach dem Deploy (23.09., 20:53 UTC) angelegt wurden, tragen ihn, in der Spalte und im Detail.
- Die zwei davor haben ihn nicht, darunter die 614 Hm von 485e337f am 23.09. um 18:37 UTC.
- Ältere Einheiten bleiben ohne Abstieg. Strava liefert ihn nie. Für beides schliesst Phase 4 die Lücke über den Rundlauf aus der Spur.

### Phase 2 — gebaut am 23./24.09.2026

**Was jetzt gilt:**
- **`races.eckdaten`** (jsonb, Migration 0107): Distanz, Hm auf/ab, höchster Punkt, `herkunft`, Seite, Stand — und der Suchvermerk `suche: {am, ergebnis, hinweis}`.
  - `herkunft` ist „veranstalter" (auf dessen Seite belegt) oder „athlet" (im Gespräch genannt, über `manage_races`).
- **`lib/fremdAbruf.ts`**, der erste Abruf beliebiger fremder Adressen im Projekt:
  - Nur `https`, keine Zugangsdaten in der Adresse, kein `localhost`/`.local`/`.internal`.
  - Die Adressprüfung sitzt im `lookup` des Sockets und verwirft, sobald IRGENDEINE aufgelöste Adresse intern ist. Eine Prüfung vor dem Abruf allein liesse ein DNS-Rebinding zwischen Prüfung und Verbindung durch.
  - Umleitungen von Hand, höchstens 3, jede neu geprüft; 10 s; Grösse beim Lesen des Stroms begrenzt; `accept-encoding: identity`.
  - `robots.txt` nach RFC 9309: 4xx heisst erlaubt, 5xx oder Netzfehler heisst verboten.
- **Fundadressen:** `strukturierterAufruf` gibt bei einer Websuche die `url_citation`-Annotationen zurück (`fundadressenAus`). Nur Adressen aus dieser Liste können offiziell werden, nie eine, die das Modell selbst hinschreibt.
- **`lib/streckenSuche.ts`** ist der Kern und schreibt nicht in die Datenbank.
  1. Websuche „*Name* *Jahr* Strecke GPX". Ein quarantäniertes Modell wählt die Veranstalterseite. Angenommen wird sie nur, wenn sie in den Fundadressen steht und keine Sammelseite ist. Nach einer Umleitung zählt das Ziel. Formatnamen, die es an vielen Orten gibt (Backyard Ultra, Stadtlauf), soll das Modell ohne eindeutigen Treffer mit null beantworten.
  2. Rundgang ohne Modell, höchstens 10 Seiten und 5 Dateien. Er beginnt auf der Startseite, bei einem 4xx auf der Wurzel der Domain. Dazu kommen die Fundadressen derselben Domain und eine Ebene tiefer die Links mit Strecken-Stichworten.
     - Berücksichtigt: `<base href>` (Contao), Links in Seitendaten (`gpxUrl`, UTMB `track`).
     - Dieselbe Datei aus mehreren Sprachseiten wird nur einmal geladen. PDFs werden nicht als Seite geholt.
  3. Eckdaten liest bei UTMB kein Modell, sie kommen aus `track`. Sonst liest ein quarantäniertes Modell, und die Belegpflicht gilt: jede Zahl muss wörtlich auf der Seite stehen.
  4. Dateiprüfung: Die Distanz darf ±10 % abweichen. Die Höhenmeter müssen im Verhältnis 0.70–1.25 zum offiziellen Wert liegen, gerechnet als Summe im 25-m-Raster ohne Hysterese.
     - Liegt keine offizielle Zahl vor, gilt die Angabe des Athleten, sonst die Zahl aus seiner Notiz.
     - Unter mehreren passenden Dateien gilt diese Reihenfolge: keine Variante vor der Variante, dann das neuere Jahr, dann die Wahl des Modells, dann die kleinste Abweichung.
  5. Steht das Renndatum auf keiner geladenen Seite (Deutsch, Englisch, Französisch, Italienisch, Portugiesisch, Spanisch), sagt der Hinweis das dazu.
  - Ergebnisse: `gespeichert`, `nur_eckdaten`, `unpassend`, `ungeprueft` (Datei da, aber keine Zahl zum Vergleichen), `nichts`, `fehler`.
- **`lib/streckenSucheAblauf.ts`** reserviert, sucht, speichert und meldet.
  - Die Reservierung ist atomar über `suche.ergebnis = "laeuft"`. Hängt ein Lauf länger als 15 min, gilt er als liegen geblieben. Nach einem technischen Fehler wird nach 6 h neu gesucht.
  - Vor dem Speichern wird die Zeile frisch gelesen: Eine Datei, die der Athlet während der Suche hochgeladen hat, gewinnt.
  - Die Meldung geht per Telegram, sonst in den Chat, ohne Mail. Sie kommt einmal je Rennen und Ergebnis. Bei Zuruf antwortet der Coach selbst, und bei einem technischen Fehler kommt keine Meldung.
- **Auslöser:** Formular auf `/plan`, Einrichtung, Chat-Werkzeug beim Anlegen und Kalender-Abgleich. Dazu kommt der **Athleten-Takt als Sicherheitsnetz** mit höchstens 2 Anstössen je Takt.
  - **Nachgeholt wird nur von 8 bis 21 Uhr Ortszeit** (`nachholenErlaubt`), das gilt für Takt und Kalender-Abgleich. Das Fenster ist dasselbe wie beim Quellenausfall.
  - Grund: Das Ergebnis geht per Telegram aufs Telefon, und der erste Takt nach dem Deploy hätte den Bestand um ein Uhr nachts abgearbeitet.
  - Legt der Athlet ein Rennen selbst an, sucht der Coach sofort.
  - Die Suche läuft über die interne Route `/api/internal/strecke-suchen` (maxDuration 300), angestossen per `after()` und fetch mit 10-s-Abbruch.
- **`manage_races`:**
  - `strecke_suchen`: auch für C-Rennen und ein zweites Mal. Eine Adresse, die der Athlet nennt, gilt als offiziell.
  - `update` nimmt `eckdaten` an und legt sie mit Herkunft „athlet" ab.
- **Kontext:** In der Wettkampfliste steht z.B. „· Strecke: 42.1 km, +2609/-2609 Hm laut Veranstalter, Streckendatei hinterlegt", oder warum die Suche nichts fand.
- **`/plan`:** Die Karte zeigt die Zeile „Offiziell: …", den Stand der Suche und den Fundort („Selbst geholt von *host* · Datei von 2024"). Sie erscheint jetzt auch für ein C-Rennen, sobald es Eckdaten hat.

**Abweichungen vom Plan oben, mit Grund:**
- **Höhenmeter 0.70–1.25 gegen die Rastersumme** statt 0.75–1.10 gegen die Profil-Hm. Beim Swiss Canyon Trail zählt der Veranstalter jede Welle: 2'632 Hm offiziell gegen 1'738 aus dem Profil mit 10-m-Hysterese (0.66). Die Rastersumme derselben Datei ergibt 0.77. Mit der Plangrenze wäre die richtige Datei durchgefallen.
- **Datumsprüfung dazu.** Beim Backyard Ultra wählte das Modell zuerst eine Veranstaltung in Loosdorf (AT) mit einer 6.7-km-Runde. Seither gibt es die Formatregel im Prompt, und der Hinweis sagt, wenn das Datum nirgends steht.
- **Kein Nachlauf von Hand** (Punkt 9). Den Bestand erfasst der Takt von selbst, das gilt auch für jeden künftig verpassten Anstoss.
- **Herkunft „datei" gestrichen.** Die Zahlen der Datei stehen im Profil selbst.
- **Ein Suchtext statt einer Sprache je Land.** Die Messung fand die Seiten auch in Portugal und im Wallis. Ein zweiter Suchtext kostet eine zweite Websuche.

**Messung über den echten Pfad** (echte Websuche, echte Veranstalterseiten, lokale Datenbank; 14 Rennen, die neun aus 1.2 plus die fünf aus der Produktion):

| Rennen | Ergebnis | Warum |
|---|---|---|
| Eiger Ultra Trail E101 | gespeichert | 6 Dateien verlinkt, zwei passen. Die von 2026 (99.1 km) gewinnt gegen die genauere von 2024 (100.7 km). |
| Zugspitz Grainau Trail | gespeichert | über die Umleitung auf zugspitz.utmb.world |
| Jungfrau-Marathon | gespeichert | 42.3 km, +1'837 gegen 42.195 km, 1'953 Hm; „Datei von 2024" dazugesagt |
| Swissalpine K42 | gespeichert | |
| Swiss Canyon Trail | gespeichert | 52.9 km gegen 52.7 km; Höhenmeter siehe oben |
| Swissalpine K23 | nicht übernommen, Nachfrage | Verlinkt ist nur die K12-Datei. Sie wird verworfen, die Nachfrage nennt den Grund. |
| Sierre-Zinal | nur Eckdaten | 31 km; die Datei gibt es nur bei tracedetrail mit Login |
| Aletsch-Halbmarathon | nur Eckdaten | |
| Glacier 3000 Run | nur Eckdaten | |
| Trail do Aqueduto | nur Eckdaten | 13 km, ±550 Hm; das Datum „11 de Outubro" wird seit den portugiesischen Monatsnamen gefunden |
| Luzern Swiss City Marathon | nur Eckdaten | 42.195 km, ±190 Hm |
| Gippingen Stauseelauf | nur Eckdaten | 7.53 km; die gefundene Seite war 404, die Zahlen kamen über die Wurzel |
| Trail & Tarmac | nichts | Die Seite ist gefunden und das Datum steht dort, aber es gibt weder Datei noch Zahlen. |
| Backyard Ultra | nichts | keine offizielle Seite unter den Treffern (siehe oben) |

5 Dateien gespeichert, 6 Mal nur Eckdaten, eine richtig abgelehnt, zweimal nichts. **Keine falsche Datei gespeichert.** 4–25 s je Rennen.

**Befunde der Messung, jeder behoben und mit eigenem Test:**
- Zwei passende Dateien: die neuere gewinnt, nicht die genauere (Eiger).
- `<base href>` wurde ignoriert, so lösten relative Links auf `/de/de/strecke.html` auf (Jungfrau).
- Die Höhenmeter-Hysterese gegen das Zählen jeder Welle (Swiss Canyon, siehe oben).
- Eine tote Fundadresse: Weiter geht es über die Wurzel. Ein 404 ohne Wurzel ist `nichts`, nicht `fehler`, sonst liefe die Suche alle 6 h gegen dieselbe tote Adresse (Gippingen).
- `?file=…pdf` wurde als Seite geholt: die Panoramakarte des Jungfrau-Marathons, zu gross.
- `.gpx/` mit Schrägstrich galt als zweiter Link, der Dateiname war leer (UTMB).
- Dieselbe Datei aus drei Sprachseiten wurde dreimal geladen (Jungfrau).
- Formatname trifft fremde Veranstaltung (Backyard Ultra).
- Portugiesisches Datum „11 de Outubro" wurde nicht erkannt (Aqueduto).

**Beim Verifizieren gefunden: ein Importkreis.** `raceTool` und `calendar/sync` importierten `streckenSucheAblauf`, und von dort ging es weiter: `athletenMeldung` → `telegram` → `chatbot` → `coachTools`.
- `coachTools` liest jedes Werkzeug beim Laden. Wer `settingsTool`, `planTool`, `raceTool`, `calendarTool`, `nutritionTool`, `planEditTool` oder `live` zuerst lud, bekam „Cannot access '…_TOOL' before initialization".
- tsc, Lint und die 51 eigenen Tests waren grün; sechs fremde Testdateien der vollen Suite waren rot.
- Behoben mit `await import("./athletenMeldung")` in `sucheUndSpeichere`, das Muster aus `quellenAusfall.ts`.
- Neuer Wächter `tests/werkzeugImportKreis.test.mjs`: Er liest den Graphen der Laufzeit-Importe mit dem TypeScript-Parser und nennt den Pfad. Mitgezählt wird `import { type X }`, das lädt Node wirklich; nicht mitgezählt werden `import type` und `await import()`.
- Er fand nach dem Rebase sofort den zweiten Fall, aus dem Wochen-Ernährungsplan: `essplanTool → essplanRunde → essplanVersand → athletenMeldung`. Dort genauso geschnitten.
- Belegt am echten Laden: Ohne die beiden Schnitte scheitern `essplanTool`, `settingsTool` und `raceTool` als erstes Modul, mit den Schnitten laden alle sieben.

**Verifiziert:**
- 52 Prüfungen in `tests/streckenSuche.test.mjs`:
  - Sicherheit (auch eine Umleitung ins interne Netz, Grösse, Zeit), `robots.txt`, Quellen, Belegpflicht samt Umlaut-Grenze, Dateiprüfung;
  - die Lagen K23, K42 und UTMB sowie jeder Befund der Messung mit eigenem Fall;
  - Flüsse gegen die lokale Datenbank: speichern und melden, nichts Passendes, zwei gleichzeitige Anstösse, ein Upload gewinnt, C-Rennen und Fussball, ein hängender Lauf, nachts kein Nachholen, `manage_races`.
- 3 Prüfungen im Importkreis-Wächter, davon eine Kontrolle, dass er einen bekannten Pfad überhaupt findet.
- **14 Gegenproben**, jede einzeln eingebaut und danach byte-gleich zurück:
  - Distanzprüfung weg → 4 rot
  - http zugelassen → 4
  - Modelladresse ausserhalb der Fundliste → 1
  - Belegpflicht aus → 1
  - `\b` statt Umlaut-Grenze → 1
  - Priorität ignoriert → 5
  - Reservierung ohne Bedingung → 3
  - neueres Jahr nicht bevorzugt → 1
  - `<base href>` ignoriert → 1
  - Upload wird überschrieben → 2
  - Datum gilt immer als belegt → 2
  - Höhenmeter mit Hysterese statt Rastersumme → 1
  - Variante nicht zurückgestellt → 1
  - Nachholen auch nachts → 1
- **Zwei davon blieben zuerst grün:**
  - Der Wellen-Fall war nur an `pruefeDatei` geprüft, nicht an der Aufrufstelle in `sucheStrecke`.
  - Im Schlechtwetter-Fall war die Originaldatei zugleich die genauere, also entschied schon die Abweichung.

  Beide Fälle wurden so geschärft, dass sie den Fehler unterscheiden, und schlagen jetzt an.
- Sichtprüfung `/plan` bei 1440 und 390 px, hell und dunkel: vier Wettkampfkarten mit jedem Suchstand, kein seitliches Rollen, keine Überschneidungen, keine Konsolenfehler.
- tsc 0, Lint 0 Fehler, UTF-8 sauber.
- Volle Suite auf dem gemergten Stand (nach dem Rebase auf den Wochen-Ernährungsplan): **4'706 von 4'706 grün**. Danach kamen nur das Tagesfenster und sein Test dazu; die betroffenen Dateien liefen erneut, 93 von 93.

**Nicht verifizierbar:** der lange Schwanz der Veranstalterseiten; 14 Rennen sind eine Stichprobe. Ausserdem eine echte Telegram-Zustellung der Meldung und die interne Route mit `after()` auf Vercel (lokal läuft nach `after()` nichts nach). Das zeigt der Nachlauf in Produktion.

**Nach dem Deploy nachgesehen (24.09.2026, 01:31 Ortszeit), nur lesend in `BEGIN READ ONLY`:**
- Migration 0107 in Produktion angewendet: Zeile 109 mit `when` …820793, nach 0108. `races.eckdaten` ist vorhanden. Vorher waren alle Worktree-Journale durchsucht, keines wartete mit einer anderen Migration.
- Live-Stand `859d814` ab dem Takt um 01:30. Er lief mit dem neuen Code ohne Fehler, danach waren alle 6 Pool-Backends ohne Read-only.
- **Noch keine Suche angestossen, und das ist richtig so:** 01:30 liegt ausserhalb von 8 bis 21 Uhr. Die fünf A/B-Rennen haben noch keinen Suchvermerk: Trail & Tarmac, Backyard Ultra, Trail do Aqueduto, Luzern Swiss City Marathon und Gippingen Stauseelauf. Der erste Takt ab 8 Uhr stösst alle fünf an, denn kein Athlet hat mehr als zwei davon.
- **Offen:**
  - das Ergebnis dieser fünf Suchen; nach der Messung erwartet: zweimal nichts, dreimal nur Eckdaten;
  - die Kosten je Suche aus `api_usage` (Label `strecke`). Lokal sind sie nicht mehr ablesbar, das Messkonto samt Kostenzeilen ist gelöscht;
  - ob die Meldungen per Telegram ankommen (`sent_notifications`, kind `strecke`).
- **Vorfall dabei, mitverursacht:** Die Prüfskripte dieser Session setzten `SET default_transaction_read_only = on` am Transaction-Pooler, um 22:36 UTC zweimal und um 22:59 einmal. Die 15 Sync-Schreibfehler um 22:40 passen zeitlich zu den Läufen um 22:36. Behoben hat sie die essplan-Session um 22:50, siehe CLAUDE.md, Arbeitsweise, „Nie SET". Um 23:17 waren alle 6 Daten-Backends sauber und jünger als das letzte `SET`. Seither nur `BEGIN READ ONLY`.

**Der Nachlauf um 08:00 Ortszeit (24.09.2026, nachgesehen um 09:44, nur lesend):**
- Alle fünf Rennen wurden im ersten Takt des Tagesfensters gesucht, zwischen 06:00:45 und 06:01:07 UTC.

| Rennen | Ergebnis |
|---|---|
| Backyard Ultra | nichts (wie gemessen) |
| Trail & Tarmac | nichts (wie gemessen) |
| Trail do Aqueduto | nur Eckdaten: 13 km, ±550 Hm |
| Luzern Swiss City Marathon | nur Eckdaten: 42.195 km, ±190 Hm |
| Gippingen Stauseelauf | **nichts**. Lokal hatte die Suche am 23.09. noch 7.53 km als Eckdaten gefunden. |

- Die Suche ist nicht deterministisch: Die Websuche liefert je Lauf andere Treffer, und das Modell wählt daraus.
- 5 Meldungen in `sent_notifications`. Fynn hat die Telegram-Nachricht für Gippingen bestätigt.
- Kosten: 9 GLM-Aufrufe für 0.039 $, also **rund 0.8 Rappen je Suche**. Den Grossteil macht die Websuche aus.

**Zur Migration:** 0107 hat `when` 1790189820793. Die essplan-Migration wurde inzwischen als **0108** mit `when` 1790189800793 gemergt und ist in Produktion angewendet (am 24.09. nachgesehen). Der Migrator vergleicht nur mit dem grössten angewendeten `when`, also läuft 0107 danach noch. Im Journal steht sie nach idx (0106, 0107, 0108), damit die nächste generierte Migration 0109 heisst. Lokal wurde 0107 von Hand eingespielt.

### Phase 3 — gebaut am 24.09.2026

**Was jetzt gilt:**
- **Profilbau** (`baueStreckenprofil`, aus dem vollen 25-m-Raster):
  - `steilheit` ist die Zahl der Kilometer je Klasse, bergauf und bergab: laufbar 3–10 %, steil 10–20 %, sehr steil ab 20 %. Gemessen wird an derselben 200-m-Steigung wie bei den Segmenten.
  - Die Grenzen sind benannte Konstanten (`STEIL_AB_PROZENT`, `SEHR_STEIL_AB_PROZENT`). Sie sind ein Vorschlag, Phase 4 ersetzt sie.
  - `groessterAnstieg` und `groessteAbfahrt` gelten am Stück: Die Richtung kehrt erst, wenn es mehr als 30 m zurückgeht (`AM_STUECK_UNTERBRUCH_M`).
  - Die Höhe zählt netto von Wendepunkt zu Wendepunkt. Die Länge zählt ab der ersten steigenden Zelle bis zur letzten.
  - Die Felder sind optional, `version` bleibt 1. Bei einem Profil von vorher steht im Block, dass ein neuer Upload sie ergänzt.
- **`hoehenmeterLage`** aus Phase 1 rechnet zusätzlich:
  - den Abstieg je Woche, nur aus Einheiten mit gemessenem Abstieg. Wie viele das sind, steht dabei; Strava liefert keinen.
  - die längste Einheit nach Dauer.

  Es bleibt eine Rechnung für die Trainingslast-Zeile und den neuen Block.
- **`lib/streckenAnforderung.ts`** (rein):
  - Fenster: A/B, Strecken-Sportart, Wettkampf, nicht abgesagt, von heute bis in 16 Wochen.
  - Rennwahl: das nächste Rennen im Fenster, das Streckendaten hat.
  - Anforderung: offizielle Zahlen vor der Datei, Hm/km aus einer einzigen Quelle, nie gemischt.
  - dazu der Text.
- **Der Block** `## Streckenanforderung *Rennen* (in N Wochen, Datum)` steht im gecachten Teil direkt nach dem Streckenprofil. Er enthält:
  - die Strecke;
  - die Anstiege am Stück;
  - die Steilheit;
  - den Ist-Stand je Bereich: Lauf zu Fuss, Rad und MTB auf dem Rad, Triathlon beides, Ski zu Fuss;
  - den Satz, dass Anstiege am Stück im Training nicht messbar sind.

  Nur Zahlen, das Urteil trifft der Coach. `beschreibeKontext` liest Überschriften generisch, der Block steht also ohne eigene Zeile in `coach_last_turn.kontext` (Test belegt).
- **Neuplanung** `planeNachStreckeNeu` (Grund „Streckenprofil hinterlegt" bzw. „Eckdaten der Strecke hinterlegt"):
  - Auslöser sind der Upload auf `/plan`, eine GPX-Datei über Telegram, `manage_races update` mit Eckdaten und die Streckensuche.
  - Neu geplant wird nur bei einer neuen Datei oder geänderten Zahlen (`eckdatenGeaendert`), und nur im Fenster, denn ein Neuaufbau kostet 0.12–0.19 $.
  - Der Athlet liest dazu, dass der Plan im Hintergrund darauf ausgerichtet wird.

**Abweichungen vom Plan oben, mit Grund:**
- **Die Länge eines Anstiegs beginnt bei der ersten steigenden Zelle.** Gemessen von Wendepunkt zu Wendepunkt wurde ein 3.5 km langer Anstieg nach einem flachen Kilometer 5.5 km lang, mit 7 % statt 11 %. Gefunden beim Durchrechnen der Testfälle.
- **Ein näheres A/B-Rennen ohne Streckendaten wird übersprungen**, der Block zeigt das nächste mit Daten. Über eine unbekannte Strecke gibt es nichts zu vergleichen, und dass die Suche nichts fand, steht schon in der Wettkampfliste.
- **„Neu dazukommen" heisst: eine neue Datei oder geänderte Zahlen.** Ein zweiter Suchlauf mit denselben Zahlen kostet keinen Neuaufbau.

**Messung gegen Produktion** (nur lesend in `BEGIN READ ONLY`, die Zeilen durch die echten Funktionen des Worktrees gerechnet):
- 485e337f, Trail do Aqueduto in 2 Wochen:
  - Strecke: 13 km, ±550 Hm, also 42 Hm/km.
  - Trainiert zu Fuss: Ø 1'113 Hm/Woche über 4 Wochen, Ø 1'208 über 8 Wochen.
  - Abstieg nicht gemessen, das Konto hat nur Strava.
  - Grösste Einheit 1'806 Hm, längste 10:34 h (eine Wanderung, sie zählt zu Fuss).
  - 72 Zeilen ergeben zusammengeführt 38 Einheiten.
- 53710169, Luzern-Marathon in 4 Wochen:
  - Strecke: flach, 5 Hm/km.
  - Trainiert zu Fuss: Ø 535 und 825 Hm/Woche.
  - Grösste Einheit 2'180 Hm, längste 5:02 h (Sierre-Zinal).
  - Das nähere B-Rennen Trail & Tarmac hat keine Daten und wird übersprungen.
- 134c54ba (Fynn): kein Block, Gippingen hat keine Streckendaten.
- Keines der 15 künftigen Rennen in Produktion hat eine Streckendatei. Steilheit und Anstiege am Stück erscheinen mit der ersten.

**Verifiziert:**
- 20 Prüfungen in `tests/streckenAnforderung.test.mjs`:
  - Steilheit auf einer synthetischen Bergstrecke, dazu ein 400-m-Stich mit 25 % auf 100 km. Den zeigt die Anzeigekurve nicht mehr (höchstens 19 % zwischen zwei Punkten), das Raster zählt ihn.
  - Anstieg und Abfahrt am Stück: Delle gegen Unterbruch, flache Anläufe.
  - Fenster an beiden Grenzen (112 und 113 Tage), Rennwahl, Quellen, Text, Abstieg und längste Einheit.
  - Gegen die lokale Datenbank:
    - der Block im echten Kontext mit einer an Strava weitergeleiteten Garmin-Einheit, die einmal zählt;
    - kein Block für C, Fussball, 113 Tage oder ein Rennen ohne Daten;
    - `beschreibeKontext` zeigt den Block;
    - die Neuplanung über alle vier Wege: Suche, Chat und Telegram über den echten Pfad, der Upload über seine Verdrahtung.
- **14 Gegenproben**, jede einzeln eingebaut und danach byte-gleich zurück, jede schlägt an:
  - Steilheit aus der Anzeigekurve → 1 rot
  - Grenze steil 15 statt 10 % → 2
  - Länge ungetrimmt → 2
  - Unterbruch 10 statt 30 m → 1
  - Fenster 17 Wochen → 3
  - C zugelassen → 5
  - **rohe statt zusammengeführte Einheiten → 1** (die Gegenprobe aus dem Plan)
  - Datei vor den offiziellen Zahlen → 2
  - Neuplanung ohne Fenster → 3
  - Suche plant bei denselben Zahlen → 1
  - Chat plant bei denselben Zahlen → 1
  - jede Einheit gilt als gemessen → 2
  - Upload ohne Anstoss → 1
  - Telegram ohne Anstoss → 1
- Die Plan-Wächter (`planAufloesung`, `planGleichheit`, `planFrische`, `modulzustand`) sind unverändert grün, ebenso der Importkreis-Wächter.
- tsc 0, Lint 0 Fehler.
- Volle Suite 4'757, davon 3 rot, keiner aus dieser Phase:
  - `kontoExport` (2): die Tabellen `uebung_videos` und `uebung_video_urteile` hat eine andere Session in die gemeinsame lokale Datenbank gelegt. Sie stehen in keinem Schema und keiner Migration dieses Stands.
  - `stripeWebhook` (1): der bekannte Verbindungs-Timeout.

**Nicht verifizierbar:**
- Wie die Planung den Block nutzt. Ohne die Regeln aus Phase 4 entscheidet das Modell aus seinem Wissen, und kein echter Neuaufbau lief aus dieser Session.
- Nach dem Deploy nachsehen: Ob der Block ankommt, zeigt `coach_last_turn.kontext` nach dem nächsten Chat von 485e337f oder 53710169 (Abschnitt „Streckenanforderung …").
- Skitouren ordnet `hmBereich` nicht ein, ein Skirennen vergleicht deshalb mit dem Training zu Fuss.

**Nach dem Deploy nachgesehen (24.09.2026, 10:44 Ortszeit, nur lesend):**
- Live-Stand `dbd7da2` ab dem Takt um 08:40 UTC. Dieser erste Takt mit dem neuen Code lief durch, keine Sync-Spur zeigt einen Fehler.
- Eine Migration gab es nicht: Die neuen Profilfelder liegen im bestehenden jsonb `course`.
- **Noch offen:** Seit dem Deploy lief kein Coach-Zug. Der Block muss beim nächsten Chat von 485e337f (Aqueduto) in `coach_last_turn.kontext` stehen. 53710169 hat noch nie mit dem Coach geschrieben. Am 24.09. um 11:50 Ortszeit nachgesehen, nur lesend: Der letzte Zug von 485e337f ist weiterhin vom 23.09., 22:55.
- **Erledigt (nachgesehen am 24.09., nur lesend):** Im Chat von 485e337f um 10:50 UTC stand der Block „Streckenanforderung Trail do Aqueduto (in 2 Wochen, 2026-10-11)“ mit 612 Zeichen in `coach_last_turn.kontext`.

### Phase 4 — entschieden und gebaut am 24.09.2026

**Entscheid (Fynn, 24.09.):** alle neun Punkte aus Teil D des Entwurfs wie vorgeschlagen, Punkt 8 (Einheiten-Spitze für alle Läufer) sofort statt später. Danach ohne Stopp durchgebaut: Dokument `3f96962`, R-80 `da45a90`, alles Weitere `9176e73`.

**Was jetzt gilt:**
- **Abschnitt 19** im Referenzdokument (19.1–19.12, R-69 bis R-80). Dazu 5.4.1 mit R-81, das Register 0.7, 117 Quellen kompakt in 18 und je Regel der Beleg in `lib/regelEvidenz.ts`. Die vollen Quellen und die Prüfung stehen in [ENTWURF-ABSCHNITT-19-GELAENDE.md](ENTWURF-ABSCHNITT-19-GELAENDE.md).
- **R-80 zuerst** (`da45a90`, live):
  - `efReihe` in `lib/execution.ts` ist die eine Eingabe für den Ökonomie-Trend. Vorher bauten Kontext, Flaschenhals, RED-S und /analytics sie viermal fast wortgleich.
  - Tempo-EF ab 10 Hm/km fällt raus, ebenso die Tage nach einer belastenden Abfahrt.
  - Drift am Berg wird nicht bewertet.
  - Der Puls-Abgleich nach der Einheit vergleicht nur flach mit flach.
  - Gemessen: Trail-Athlet vorher „fallend −18.7 %", jetzt kein Trend mit Grund; flache Läufer unverändert.
- **Rechnende Regeln** in `lib/gelaendeRegeln.ts` (rein), eine Lage für Kontext und Neuaufbau (`gelaendeLageFuer`):
  - Spitzen einer Einheit: bergauf R-69a, bergab R-72c, Distanz R-81.
  - Abstiegskanal R-74: gemessen, Rundlauf aus der Spur (Start–Ziel ≤ 200 m), Laufband, sonst unbekannt; Abdeckung nach Minuten; belastende Abfahrten.
  - Abfahrts-Ziel und Fenster (R-72b, R-73a), Auffrischen und Wiedereinstieg (R-72e/f), Taper-Deckel (R-73b–d), nach dem Rennen (R-73h), Wochenhinweis (R-69d).
  - Welche Planungsregeln die Strecke auslöst (R-70, R-71, R-75–R-78).
- **Im Kontext:** Block „## Gelaende-Regeln" hinter der Streckenanforderung; R-81 als Zeile unter „## Trainingslast" für jeden Läufer.
- **Am Ende des Neuaufbau-Kontexts** die harten Zahlen („## Gelaende-Grenzen fuer diese Planung", ohne Gelände nur R-81); im Plan-System-Prompt eine Regelzeile GELAENDE.
- **Spur:** `Route.startZielM` beim Bau. Ältere Spuren der letzten 60 Tage ergänzt der Athleten-Takt einmalig (`ergaenzeStartZiel`). Die schlanke Kontextabfrage trägt nur `routeStartZielM` und `hatSpur`, nicht die ganze Spur.
- **Verletzungsflag 5.4:** Kriterium 1 greift auch bei einer Einheiten-Spitze der letzten 7 Tage, rückwirkend für die NFOR-Wochen genauso.
- **R-79:** `lib/uhr/bergaufZiel.ts` nimmt Anstiegen das Pace-Ziel, auf jedem Weg zur Uhr (`ensureWatchPlan`), auch gespeicherten Strukturen. Die Laufband-Ausnahme bleibt, die RPE steht im Schrittnamen. Dazu die Regel für den Generator.
- **Setzung nachgeschärft:** R-74b zählt eine neue Spitze erst ab 200 m als belastend. Nach dem Wortlaut wäre sonst „210 statt 200 m" eine belastende Einheit gewesen, und ein Test hat genau das gezeigt. Dokument und Register sind angepasst.
- **Recherche und Prüfung (vor dem Entscheid):** vier Recherche-Blöcke, 117 Quellen aus Crossref und PubMed. Ein unabhängiger Prüfer hielt 146 Quellenangaben gegen die Originale, 30 Befunde sind eingearbeitet (Teil F des Entwurfs).

**Aus der Messung gegen Produktion korrigiert, vor dem Deploy** (nur lesend, echte Funktionen, 24.09.2026):
- **Ein Rennen nur mit Eckdaten bekam keine einzige Bergab-Regel.**
  - Betroffen: Aqueduto, 42 Hm/km, keine Datei, 17 Tage vor dem Rennen.
  - Ohne Profil sind Abfahrt und Anstieg am Stück jetzt unbekannt, nicht klein.
  - Ab 20 Hm/km gilt R-78 vorsorglich (wie immer nur für das A-Rennen), ab 300 m Abstieg auch R-72 mit R-73 und R-75.
  - Die halbe Rennabfahrt als Zahl gibt es erst mit dem Profil, bis dahin fragt der Coach nach der Datei.
  - Als Setzung in 19.1, bei R-72, bei R-78 und im Register.
- **Ein Radfahrer bekam Fuss-Regeln:** „höchstens 359 Hm", abgeleitet aus einem einzelnen Lauf.
  - Abschnitt 19 gilt jetzt, wenn die Hauptsportart zu Fuss ist (Laufsport, Triathlon) oder ein Rennen zu Fuss ansteht (`gelaendeFuerFuss`).
- **Das Verletzungsflag meldete bei demselben Lauf eine Spitze ohne Vergleich.**
  - Bergauf und bergab zählt eine Spitze jetzt nur mit einer Vergleichseinheit in den 30 Tagen davor.
  - Die erste hügelige Einheit nach Wochen ist ein Wiedereinstieg (R-07).
- **Flache Läufer ohne Bergrennen bekamen den ganzen Block:** Abdeckungszahlen und „höchstens 160 Hm".
  - Jetzt steht dort die eine Zeile „Flach unterwegs", am Ende des Neuaufbaus nur R-81.
  - Den ganzen Block gibt es bei einem Rennen im Gelände (19.1) oder ab einer Einheit mit 150 Hm bergauf oder 150 m bergab (`imGelaende`).
- **Beim Nachlesen der Auslöser gefunden:**
  - R-70, R-71 und R-78 nennen im Dokument das A-Rennen, der Code wandte sie auch auf B-Rennen an.
  - R-75 verlangt R-72, also 300 m am Stück. Der Code nahm 300 m insgesamt.
  - Ein flaches B-Rennen vor dem Bergrennen verdeckte dessen Bergab-Aufbau.
  - Jetzt gilt das nächste Rennen im Gelände vor einem flachen, und das A-Rennen wird gesondert geführt.
- **Beim Testen gefunden:** 17 Tage vor dem Rennen stand „am besten zwischen So 20.09. und So 27.09.". Der Anfang lag in der Vergangenheit, und R-71 empfahl noch die „grösste Einheit bis 3 Wochen vorher".
  - Das Fenster nennt jetzt nur, was noch vor uns liegt.
  - R-71 sagt in den letzten drei Wochen „keine grössere mehr".
- **Der Planer bekommt Abschnitt 19 ohne dessen Quellenliste** (11'246 Zeichen, `frameworkDocFuerPlanung`).
  - Die Regeln tragen ihren Kurzbeleg selbst.
  - Die Eingabe des Neuaufbaus war mit Abschnitt 19 von 66'572 auf rund 88'000 Tokens gewachsen.

**Verifiziert:**
- **Tests:**
  - `gelaendeRegeln` 23, rein: jede Regel mit einem Fall, der die Zusage prüft; die heiklen Fälle rechnen die falsche Fassung daneben.
  - `gelaendeKontext` 3, gegen die lokale Datenbank: Spur → Rundlauf → Block im echten `buildAthleteContext`. Dazu der Radfahrer und der flache Läufer und der Nachtrag für alte Spuren.
  - `einheitenSpitzeFlag` 2, `bergaufZiel` 6, `planZuKurz` 5. Den Modellaufruf fängt dort ein gestellter OpenRouter ab.
  - Geschärft: `efGelaende`, `frameworkRegister` (der Planer liest Abschnitt 19 ohne die Quellenliste), `uhrSchritteVerdrahtung`, `abgesagtHeisstAbgesagt`, `sportreihe`.
- **66 Gegenproben**, jede einzeln eingebaut, jede mit mindestens einem roten Test samt Namen, jede byte-gleich zurück:
  - 14 für R-80, 25 für die rechnenden Regeln und die Verdrahtung, 20 für die Befunde aus der Produktion, 7 für den zu kurzen Plan.
  - Eine war zuerst hohl: `+= 0` änderte nichts. Sie ist durch einen Defekt ersetzt, der wirklich zählt.
- tsc 0, Lint 0 Fehler. Volle Suite 4'936 von 4'937 grün, rot nur `stripeWebhook` (Verbindungs-Timeout der lokalen Datenbank unter Last, einzeln 9 von 9). Nach dem Rebase 174 von 174 in den betroffenen Dateien und den Plan-Wächtern.
- **Ein echter Neuaufbau vorher und nachher** (GLM, lokales Testkonto mit Swissalpine K42 in 56 Tagen, 860 m Abfahrt am Stück, danach gelöscht):
  - Vorher: keine Bergintervalle, die Schwelle mit Pace-Ziel, als Exzentrik nur Nordic Curls.
  - Nachher:
    - Bergintervalle 6 × 3 Minuten bei 5–10 % mit Puls- und RPE-Ziel statt Pace (R-78, R-79).
    - Die flache Schwelle behält ihr Pace-Ziel „nur weil die Strecke flach ist".
    - Step-downs und exzentrische Wadenheber (R-75).
    - Der lange Lauf mit „550–600 Hm auf, Abfahrt am Stück max. ~350 m, keine neue Abstiegsspitze; R-81-Grenze 23,1 km".
  - Die Eingabe wuchs von 66'572 auf rund 88'000 Tokens. Darum bekommt der Planer jetzt die Quellenliste nicht mehr.
- **Der erste Lauf dieses Vergleichs lieferte genau einen Tag, mit `ok: true`.**
  - Das war ein Aussetzer des Anbieters. Die Füllung endet mit dem letzten gelieferten Tag, der Neuaufbau hätte also den ganzen Plan durch diesen einen Tag ersetzt.
  - Jetzt gilt ein Plan mit weniger als 7 der 14 Tage als Aussetzer (`planZuKurz`, Direkt- und Batch-Weg). Er wird einmal wiederholt, der bisherige Plan bleibt.
- **Gegen Produktion gemessen, nur lesend, mit den echten Funktionen, 8 Athleten:**
  - Nach den Korrekturen bekommt der Radfahrer keinen Block mehr, nur R-81 für seine Läufe.
  - Die vier flachen Läufer bekommen je eine Zeile.
  - Aqueduto: R-72 gilt vorsorglich, mit der Frage nach der GPX-Datei. Das Rennen ist ein B-Rennen, also ohne R-71 und R-78.
  - Luzern ist flach, der Athlet läuft aber selbst bis 924 Hm. Er bekommt deshalb den Block, ohne Rennen im Kopf.
  - Genau eine Einheiten-Spitze der letzten 7 Tage: 485e337f, 15.13 km gegen 13.03 km. Das ist ein echter Fall für R-81.
- **Der offene Punkt aus Phase 3 ist erledigt:** Im Chat von 485e337f am 24.09. um 10:50 UTC stand der Block „Streckenanforderung Trail do Aqueduto" (612 Zeichen) im Kontext (`coach_last_turn.kontext`).

**Nicht verifizierbar:**
- Wie der Coach die Regeln im Chat anwendet. Die Zahlen stehen im Kontext, das Urteil ist Modellwissen mit Abschnitt 19.
- Wie hoch die Abdeckung nach dem Nachtrag wirklich ist. Garmin liefert den Abstieg seit Phase 1 (nachgesehen, siehe dort). Ältere Einheiten und Strava bekommen ihn nur über den Rundlauf aus der Spur. Die Abdeckung steht im Block.
- Der Nachtrag `ergaenzeStartZiel` für alte Spuren läuft erst mit dem Athleten-Takt in Produktion. Nach dem Deploy nachsehen.

**Nach dem Deploy nachgesehen (24.09.2026, 14:25 UTC, nur lesend):**
- Live-Stand `0026846`. Er enthält `9176e73`, eine andere Session hat darüber gepusht.
- Der Takt um 14:20 UTC lief mit `angesehen=8 fehler=1`. Der eine Fehler ist die Google-Health-Verbindung von 6fb0cc8c, die seit dem 21.09. scheitert. Er ist älter als diese Phase.
- Der Nachtrag `ergaenzeStartZiel` ist durch: 446 von 446 Spuren der letzten 60 Tage tragen den Start-Ziel-Abstand, vorher 0.
- **Im echten Chat angekommen (14:45 UTC nachgesehen):** Der erste Zug nach dem Deploy kam von b3c02e08 um 14:24 UTC. Er trug „Gelaende-Regeln (Abschnitt 19)“ mit 198 Zeichen im Kontext: die eine Zeile „Flach unterwegs“ für einen flachen Läufer, wie vorgesehen.
- **Der erste echte Neuaufbau mit Abschnitt 19** lief bei 134c54ba um 15:22 UTC (GLM-5.3 Flash). Der Plan ist vollständig (14 von 14 Tagen), ohne Fehler.
  - Derselbe Athlet vorher (19.–23.09., vier Läufe): 76'989 bis 78'476 Eingabe-Tokens, 1.33 bis 1.44 Rappen je Lauf, 59 bis 87 s.
  - Jetzt: 94'839 Tokens (etwa +21 %), 1.70 Rappen, 124 s.
- **Nebenbefund zum Planer-Prompt, nicht durch diese Phase verursacht:** Mit GLM wird er praktisch nie gecacht.
  - In 24 von 25 Neuaufbauten der letzten fünf Tage war `cache_read_tokens` 0. Nur ein Lauf am 23.09. las 53'760 Tokens aus dem Cache.
  - Die Annahme „byte-gleicher Präfix für alle, also ist das lange Dokument billig“ trägt auf dem Standardweg nicht. Jeder Neuaufbau bezahlt das ganze Dokument: 225'391 Zeichen, davon Abschnitt 19 mit 43'115, die Quellenbasis mit 7'697 und das Trainingslager mit MX und Hyrox mit 33'014.
  - Eine Kürzung je Sportart würde den Entscheid „der Planer bekommt das volle Dokument“ umstossen. Das entscheidet Fynn. Die Kosten sind klein, es geht um Aufmerksamkeit und Dauer.
- **Nebenbefund, behoben (`6350c82`):** Wahoo spielte unsere eigenen Plan-Einheiten als erledigte Aktivitäten zurück.
  - Bei 6fb0cc8c sind alle 27 Wahoo-Zeilen solche Echos: 0 km, kein Puls, Start 12:00, bis zu vier Kopien je Tag, sechs davon in der Zukunft.
  - Die Ursache: `/v1/workouts` führt auch Termine, und `leseWahooEinheit` nahm ein Workout ohne `workout_summary` mit der geplanten Dauer.
  - Für Abschnitt 19 zählten sie nicht (0 km, keine Höhenmeter), in der Trainingslast schon.
  - Jetzt gilt: ohne Messung ein Termin, keine Einheit. Live belegt um 14:40 UTC: Der Sync meldet „keine neuen Daten“, es bleibt bei 27 Zeilen.
  - Die 27 alten Zeilen löscht ein vorbereitetes Skript mit Sicherung erst nach Fynns Bestätigung.
- **Nebenbefund, geklärt (`a0fba97`, `736c933`):** Die einzige Google-Health-Verbindung scheiterte seit dem 21.09. mit „Fehler 400“, ohne Grund.
  - Sichtbar gemacht lautet er `FAILED_PRECONDITION: The account is not linked to Google Health`. Im Fehlerkatalog heisst das `ACCOUNT_NOT_LINKED`.
  - Das ist kein Code-Fehler, das Google-Konto hat kein Fitbit-Konto. Auf /verbindungen steht jetzt der Schritt, der hilft.

---

## Quellen

- [OpenRouter: Web Search](https://openrouter.ai/docs/features/web-search) — `annotations`, `url_citation`, Engines, Preise
- [Eiger Ultra Trail E101](https://eiger.utmb.world/races/e101) — `gpxUrl` und `track` in den Seitendaten
- [Zugspitz Ultratrail: Grainau Trail](https://zugspitz.utmb.world/races/grainau-trail)
- [Jungfrau-Marathon: Strecke](https://www.jungfrau-marathon.ch/de/strecke.html) — 42.195 km, 1'953 Hm, Ziel Eigergletscher 2'320 m
- [Swissalpine K42](https://swissalpine.ch/trails/k42/) und [K23](https://swissalpine.ch/trails/k23/) — die K23-Seite verlinkt die K12-Datei
- [Sierre-Zinal: Parcours](https://www.sierre-zinal.com/fr/parcours-70.html)
- [Trace de Trail: Sierre-Zinal](https://tracedetrail.fr/fr/trace/25180) — Download nur mit Login
- `AUFTRAG-RECHERCHE.md` (Quarantäne, Kosten der Websuche), `AUFTRAG-STRECKEN-UND-ROUTEN.md` (H.4 swisstopo, H.6 Routenplanung nie)
