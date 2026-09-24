# Strecken, Routen und Segmente — Abklärung

**Stand: 17.09.2026.** Auftrag: Ist Routenplanung (z.B. flache Strecke für Intervalle oder
einen Feldtest) möglich? Lassen sich Strava-Segmente anzeigen und in ein Intervalltraining
einbinden? Lässt sich die aufgezeichnete Strecke mit Karte und Verlaufsdiagrammen (Watt,
Puls, Trittfrequenz) darstellen?

Abschnitte A–F sind der Bericht vom Vormittag des 17.09.2026. **Abschnitt H (abends) trägt
die gefallenen Entscheidungen und den Plan und überstimmt A–F, wo er widerspricht** — vor
allem bei der Strava-Frage (entschieden), beim Bestand (die GPS-Spuren sind inzwischen da),
bei der Kartenwahl und bei der Frage, ob eine Route auf die Uhr kann (Abschnitt G: heute
nein). Wer nur eine Stelle liest, liest H.

---

## Kurzfassung

| Wunsch | Technisch | Rechtlich | Aufwand |
|---|---|---|---|
| **1. Route planen, wenig Höhenmeter** | ja | ja — aber **nicht mit Google** | mittel |
| **2. Strava-Segmente anzeigen/einbinden** | ja | **nein** — Stravas Policy verbietet es | — |
| **2b. Eigene Segmente aus eigenen Spuren** | ja | ja | mittel |
| **3. Strecke + Diagramme anzeigen** | ja, Kette ist schon offen | ja (Garmin-Vorbehalt s.u.) | mittel |

**Der wichtigste Befund kam ungefragt dazu und ist dringender als alle drei Fragen:**
Stravas API-Policy vom 1. Juni 2026 verbietet genau das, was dieses Projekt mit Strava-Daten
tut. Details in Abschnitt A. Das ist keine Nebenbemerkung — es betrifft 449 gespeicherte
Einheiten und jede Coach-Nachricht.

---

## A. Der Befund, der alles überlagert: Stravas neue API-Policy

Stravas [API-Policy](https://www.strava.com/legal/api_policy) ist seit **1. Juni 2026** in
Kraft, also seit dreieinhalb Monaten. Zwei Klauseln treffen uns direkt:

> **5.3** — "You may not use the Strava API Materials or Strava Data, directly or
> indirectly, in connection with the development, training, evaluation, or **operation** of
> any AI Application."

Die Aufzählung dessen, was darunter fällt, nennt ausdrücklich **"ingestion into a context
window or working memory"**. Das ist wörtlich das, was `buildAthleteContext` tut: Strava-
Aktivitäten wandern in den Athletenkontext, der an das Modell geht.

> **6.2** — "You may not retain Strava Data in your cache for longer than seven (7) days."

> **5.5** — verbietet "Persistent Index", ausdrücklich inklusive "vector stores, embedding
> stores, search indexes, knowledge graphs, retrieval-augmented data stores".

Dazu: **Standard-Tier verlangt ab 30.06.2026 ein aktives Strava-Abo** (11.99 $/Monat) beim
Entwickler oder den Endnutzern.

**Was bei uns real liegt** (heute gegen die Produktionsdatenbank gemessen, nur lesend):

| | |
|---|---|
| Strava-Aktivitäten gespeichert | **449** |
| davon älter als 7 Tage | **420** |
| davon älter als 30 Tage | 356 |
| gespeicherte Segment-Einträge | **2'161** (in 276 Einheiten) |
| Strava-Verbindungen | 5 |
| Einheiten, die **nur** Strava hat (kein Garmin-Pendant) | 32 |

Die Anzeige selbst ist unproblematisch — 2.3 erlaubt, die Daten eines Athleten **diesem**
Athleten zu zeigen, und genau das tun wir. Das Problem sind die dauerhafte Speicherung und
der Modellkontext.

**Zur Einordnung, ehrlich:** Ich bin kein Anwalt, und ob eine einzelne Formulierung im
konkreten Fall greift, entscheidet nicht dieser Bericht. Was feststeht: die Policy benennt
unseren Anwendungsfall so genau, dass "wir haben es anders gelesen" keine tragfähige
Grundlage ist. Praktisch droht keine Klage, sondern der Entzug des API-Zugangs — und das
würde die Integration ohne Vorwarnung beenden.

**Andere Anbieter im Vergleich** (Quelle: [Sahha-Übersicht, 28.08.2026](https://sahha.ai/blog/health-api-ai-restrictions/)):

- **Garmin** (offizielles Programm): erlaubt KI-Verarbeitung unter Auflagen (Transparenz-
  Erklärung, ausdrückliche Einwilligung, Widerruf möglich). Wir nutzen Garmin allerdings
  **inoffiziell** über den Passwort-Login — dort gilt nicht das Developer-Agreement, sondern
  die Garmin-Connect-Nutzungsbedingungen. Das ist der seit Session 9 dokumentierte, bewusste
  Trade-off und ändert sich durch diesen Bericht nicht.
- **Oura**: Inferenz erlaubt, Training/Embeddings/dauerhafte Speicherung verboten.
- **WHOOP, Apple**: schweigen zu KI. Schweigen ist keine Erlaubnis, aber auch kein Verbot.

### Drei Wege, und was sie kosten

**(a) Strava auf Policy-Treue bringen.** Strava-Aktivitäten nach 7 Tagen löschen, aus dem
Modellkontext heraushalten, Segmente nicht speichern. Folge: die 32 Einheiten ohne Garmin-
Pendant verschwinden dauerhaft aus der Trainingslast, CTL/ATL rechnen auf dünnerer Basis,
die 2'161 Segment-Einträge fallen weg. Für Athleten **mit** Garmin ist der Verlust klein,
für einen reinen Strava-Athleten wäre die App danach weitgehend leer.

**(b) Strava als Datenquelle aufgeben**, nur noch als Auslöser behalten. Der Strava-Webhook
meldet "es gibt etwas Neues", die Daten holt Garmin. Das ist der ehrlichste Weg, und er
kostet real wenig: alle vier aktiven Athleten haben Garmin. Die Sofort-Benachrichtigung
bliebe erhalten.

**(c) Alles lassen und das Risiko tragen.** Das ist eine legitime Entscheidung — aber sie
sollte bewusst fallen, und sie verträgt sich schlecht mit einem Produkt, das verkauft wird.

**Meine Empfehlung: (b).** Nicht aus Vorsicht, sondern weil Strava bei uns ohnehin die
schwächere Quelle ist — Garmin liefert Trainingseffekt, Zonen, Runden, Wetter, und seit dem
09.08. ist Garmin die Leitzeile jeder Duplikat-Gruppe. Strava trägt heute vor allem die
Segmente bei, und die sind laut Abschnitt B ohnehin nicht haltbar.

---

## B. Frage 2: Strava-Segmente

**Technisch** wäre alles da. Strava hat `/segments/explore` (Segmente in einem
Kartenausschnitt suchen), `/segments/{id}` (Details samt Polyline), `/segments/starred`,
`/segments/{id}/all_efforts`. Ein Intervalltraining an einem Segment auszurichten ("6×
dieser Anstieg") wäre eine überschaubare Erweiterung — wir holen die Segmente der letzten
Einheiten bereits mit (`activities.strava_segments`, Struktur: Name, Zeit, Distanz,
Steigung, Höhenmeter, Puls, Watt, PR-Rang).

**Rechtlich ist der Weg zu.** Segmentdaten sind ausdrücklich "Strava Data" ("including
without limitation ... Strava segment and leaderboard data", Agreement 2.3(i)) und fallen
damit unter 5.3, 5.5 und 6.2. Ein Segment dauerhaft zu speichern, um darauf ein Training zu
planen, ist genau die Nutzung, die 6.2 auf sieben Tage begrenzt — und ein Intervallplan, den
das Modell aus Segmentdaten ableitet, ist 5.3.

### Was stattdessen geht: eigene Segmente

Ein Segment ist im Kern ein wiederholt gelaufener Streckenabschnitt mit Vergleichszeiten.
Das lässt sich aus **unseren eigenen GPS-Spuren** rechnen, sobald Abschnitt C steht:

- Der Athlet markiert einen Abschnitt auf der Karte (oder wir erkennen ihn: Teilstücke, die
  in mehreren Einheiten fast deckungsgleich vorkommen).
- Wir rechnen für jede Einheit, die darüber führt, Zeit, Puls, Watt, Steigung.
- Der Coach kann darauf planen ("dein Hausanstieg, 6× mit 3 Min Trab zurück") und danach
  vergleichen.

Das ist mehr Arbeit als Stravas fertige Liste, hat aber drei Vorteile: es gehört dem
Athleten, es ist an keine fremde Policy gebunden, und es funktioniert für jeden Athleten mit
GPS-Aufzeichnung — nicht nur für die mit Strava-Abo.

---

## C. Frage 3: Aufgezeichnete Strecke mit Karte und Diagrammen

**Das ist die Frage mit der besten Antwort: die Kette ist bereits offen, wir nutzen sie nur
minimal.**

`lib/liveGarminTool.ts` ruft heute schon den richtigen Endpunkt auf:

```
/activity-service/activity/{id}/details?maxChartSize=200&maxPolylineSize=0
```

`maxPolylineSize: "0"` heisst: **GPS-Spur ausdrücklich abbestellt.** Und von den gelieferten
Messreihen liest der Code genau drei (Puls, Tempo, Höhe), verdichtet sie auf zehn
Prozentabschnitte für den Chat-Text — und wirft sie danach weg. Nichts davon wird
gespeichert.

**Was heute in der Datenbank liegt** (gemessen):

- `garmin_detail` bei 495 Einheiten: Startzeit, Kalorien, Runden, Max-Puls,
  Trainingseffekt aerob/anaerob, Zonenminuten, Höhenmeter, Wetter, Leistungszonen,
  Kraftsätze — **aber keine Zeitreihe und kein GPS**.
- `activities.workout_series` (Zeitreihen-Spalte, existiert seit dem HealthKit-Ausbau):
  **21 Einheiten, alle von Apple Health**, mit `heartRate`, `distance`, `speed`, `power`.
  Von Garmin kommt dort nichts an.
- Trittfrequenz kommt heute **von keiner Quelle** in einer Zeitreihe an.

### Was nötig wäre

1. **GPS und dichte Zeitreihe holen.** `maxPolylineSize` auf einen echten Wert setzen (die
   Spur kommt dann als Polyline mit), `maxChartSize` erhöhen. Die verfügbaren Messreihen
   nennt Garmin in `metricDescriptors` der Antwort selbst — der Code liest das Feld bereits,
   nutzt aber nur drei Schlüssel. Watt (`directPower`) und Trittfrequenz
   (`directBikeCadence` / `directDoubleCadence`) sind dort zu erwarten.
   **Ehrlich: welche Reihen das Konto wirklich liefert, zeigt erst der erste echte Abruf.**
   Das lässt sich hier nicht messen, und geraten wird in diesem Projekt nicht.
2. **Speichern.** `workout_series` gibt es schon und ist bewusst offen gebaut
   (`reihen: Record<string, (number|null)[]>`) — Garmin passt ohne Schemaänderung hinein.
   Für GPS braucht es eine neue Spalte.
3. **Karte rendern.** Neue Abhängigkeit im Browser.

### Die Grösse, und warum sie zählt

Eine Stunde Aufzeichnung mit 1 Hz sind 3'600 Punkte. Roh als JSON wären das je Einheit
50–100 KB, bei 500 Einheiten also 25–50 MB — **die Produktionsdatenbank ist heute
insgesamt 13 MB gross.** Das würde sie vervielfachen, und Egress war in diesem Projekt
schon zweimal ein eigenes Thema.

Drei Auswege, alle gangbar:

- **Kodierte Polyline statt Koordinatenliste** (Google-Polyline-Format, ~5–10 Byte pro
  Punkt statt ~40): ein 12-km-Lauf auf 10-m-Raster sind 1'200 Punkte ≈ 10 KB.
- **Nur auf Abruf holen**, wie heute das Live-Werkzeug — dann gibt es die Karte nur bei
  bestehender Garmin-Sitzung und mit ein paar Sekunden Wartezeit.
- **Nur für die letzten N Einheiten speichern**, ältere verwerfen (das Muster gibt es im
  Projekt bereits bei `getActivities`: 20 volle Zeilen, der Rest schlank).

Der GPX-Parser (`lib/gpx.ts`) liest lat/lon/ele bereits und kann Distanz, Höhenprofil und
Segmentierung rechnen — **er wirft die Koordinaten heute nur weg**, weil das
`Streckenprofil` für Wettkämpfe nur `km` + `Höhe` braucht. Für eine Karte wäre das die
Grundlage, die schon steht.

### Karte: Womit

- **MapLibre GL JS** (BSD-Lizenz, frei, keine Konto-Bindung) als Renderer.
- Kacheln von **OpenFreeMap** (frei, unbegrenzt, OSM-Ökosystem) oder **Protomaps**
  (selbst gehostet, eine PMTiles-Datei im Objektspeicher). Beide 0 €.
- **MapTiler** wäre die bequeme Variante, aber: Gratis-Stufe ist **nicht-kommerziell**, und
  wir verkaufen ein Abo — ab 29 $/Monat.

### Apple-Nutzer: der saubere Nebenweg

Unsere eigene Sync-App nutzt bereits `@kingstinct/react-native-healthkit`, und die
Bibliothek hat `getWorkoutRoutes` — HealthKit liefert die GPS-Spur einer Einheit über
`HKWorkoutRoute`. Für Apple-Watch-Nutzer wäre die Karte damit **ohne jede fremde API**
erreichbar, über den Weg, den wir ohnehin betreiben. Im Typen-Katalog der Sync-App steht
heute kein Routen-Typ; es wäre eine Erweiterung der App plus ein EAS-Build.

---

## D. Frage 1: Routen planen

### Google Maps: technisch möglich, praktisch die schlechteste Wahl

Drei Hindernisse, alle aus Googles eigenen Bedingungen:

1. **Caching-Verbot.** Google Maps Content darf nicht dauerhaft gespeichert werden;
   ausgenommen sind Place-IDs (unbegrenzt) und Geokoordinaten (30 Tage). Eine geplante Route
   zu speichern, um sie morgen auf die Uhr zu pushen, fällt nicht unter die Ausnahmen.
2. **"No use with a non-Google map".** Routen-Inhalte dürfen nicht zusammen mit einer
   fremden Karte dargestellt werden. Wir müssten also Googles Karte einbetten — und damit
   auch für die Kartendarstellung zahlen.
3. **Kein Höhenprofil im Routing.** Die Routes API kennt `BICYCLE` und `WALK`, aber keine
   Option "wenig Höhenmeter". Höhen kämen nur über die separate Elevation API, Punkt für
   Punkt, nachträglich — und eine Route "flach" zu machen heisst dann: mehrere Alternativen
   anfragen, für jede die Höhen holen, die flachste nehmen. Teuer und ungenau.

Dazu kennt Google kein Laufprofil (nur Fussgänger) und keine Rundkurs-Erzeugung.

### Was tatsächlich passt

**BRouter** ([brouter.de](https://brouter.de/brouter/costfunctions.html)) ist für genau
diese Frage gebaut. Seine Profile sind eine kleine Programmiersprache für die Kostenfunktion,
mit `uphillcostfactor` pro Segment je nach tatsächlicher Steigung. "Flachste sinnvolle
Strecke" ist dort **eine Einstellung, keine Näherung.** Open Source, GPX-Export,
höhenbewusst, selbst hostbar.

Der Haken: BRouter ist ein Java-Dienst mit eigenen Kartendateien — das läuft **nicht** in
Vercels Serverless-Umgebung. Es bräuchte einen eigenen kleinen Server (Fly.io, Hetzner;
5–10 €/Monat) oder den öffentlichen Dienst unter Fair-Use-Vorbehalt.

**OpenRouteService** ([openrouteservice.org](https://openrouteservice.org/restrictions/))
ist der pragmatische Einstieg: gehostete API mit Gratis-Kontingent, Höhenanreicherung
(SRTM, 90 m Raster) und — für unseren Fall entscheidend — **Rundkurs-Erzeugung bis 100 km**.
"Plan mir eine 10-km-Runde ab hier" ist damit ein Aufruf. Es fehlt die feine
Steigungssteuerung von BRouter; man bekommt die Höhenmeter der Route zurück und kann
mehrere Vorschläge vergleichen.

### Was daraus für den Coach folgt

Der interessante Teil ist nicht die Route, sondern die Kopplung an das, was das Projekt schon
kann:

- Der Coach kennt das Training (Abschnitt 8.4, Session-Typ, Dauer) und den Wohnort.
- Eine Routenanfrage lässt sich daraus ableiten: "6×3 Min an der Schwelle" braucht ein
  flaches Stück von etwa 4 km, das man wiederholen kann — nicht eine 12-km-Runde.
- Ein Feldtest (Abschnitt 3.2, die Testbefehle stehen bereits im Framework) braucht
  ausdrücklich eine flache, verkehrsarme Strecke ohne Ampeln. Das ist exakt eine BRouter-
  Kostenfunktion.
- Das Ergebnis ist eine GPX-Datei. **Korrektur (17.09.2026, Abschnitt G): auf die Uhr
  bringen kann das Projekt sie heute NICHT.** Die Push-Kette trägt Workouts, keine Kurse —
  zwei verschiedene Objekte bei jedem Anbieter. Der Weg dorthin ist trotzdem kurz, aber er
  ist zu bauen und nicht vorhanden; Rangfolge und Belege in Abschnitt G.

**Aufwandsschätzung:** Routing anbinden und eine Route erzeugen: überschaubar. Sie auf einer
Karte zeigen, speichern und auf die Uhr bringen: das Mehrfache davon — es ist dieselbe
Karten- und Speicher-Infrastruktur wie Abschnitt C. Deshalb gehören C und D zusammen gebaut,
in dieser Reihenfolge.

---

## E. Reihenfolge, wenn gebaut wird

1. **Strava entscheiden** (Abschnitt A). Das ist keine Feature-Frage, es ist eine
   Betriebsfrage, und sie ist offen, seit die Policy im Juni in Kraft trat.
2. **GPS + Zeitreihe von Garmin holen und speichern** (C, Schritt 1–2). Ohne das gibt es
   weder Karte noch eigene Segmente. Kleinster Schritt mit dem grössten Folgenutzen.
3. **Karte und Diagramme anzeigen** (C, Schritt 3). Erst hier braucht es MapLibre.
4. **Eigene Segmente** (B) — baut auf 2 auf.
5. **Routenplanung** (D) — braucht die Karte aus 3.

---

## F. Was noch offen ist

- **Welche Messreihen Garmin für dieses Konto wirklich liefert**, zeigt erst der erste echte
  Abruf mit erhöhtem `maxChartSize`. Trittfrequenz und Watt sind zu erwarten, nicht belegt.
- **Ob `maxPolylineSize` die Spur im erwarteten Format liefert** — ebenfalls unbelegt, der
  Parameter ist im Katalog dokumentiert, aber nie mit einem Wert > 0 aufgerufen worden.
- **Ob der öffentliche BRouter-Dienst für unseren Umfang zulässig ist** (Fair Use ohne
  zugesicherte Grenzen) — bei regelmässiger Nutzung führt der Weg zum eigenen Server.
- **Ob Google für irgendeinen Teil doch die bessere Wahl ist**: nur, wenn wir ohnehin auf
  Googles Karte setzen wollten. Dann kostet die Kartendarstellung selbst Geld, und die
  Speicherfrage bleibt.

---

## G. Kann eine geplante Route auf die Uhr? (17.09.2026)

**Kurz: heute nicht, und zwar an keinem einzigen der fünf Ziele.** Die Push-Kette trägt
**Workouts**, nicht **Kurse**. Das sind bei jedem Anbieter zwei verschiedene Objekte mit
eigener Speicherung — ein Workout ist „6×800 m bei 4:00/km", ein Kurs ist eine Linie auf der
Karte mit Navigation. Belegt am eigenen Code:

- `lib/uhr/faehigkeiten.ts` beschreibt jedes Ziel über Schritte, Ziele, Wiederholungen,
  Termin — **kein Feld für eine Strecke**, weder als Fähigkeit noch als Verlust.
- `lib/workoutFile.ts` schreibt `file_id { type: "workout" }` plus `workout`/`workout_step`.
  Eine Course braucht `type: "course"` plus `course`/`record`/`course_point` — andere Datei.
- `grep -rn "course\|route\|gpx\|polyline" lib/uhr/` → **0 Treffer.**

### Die Rangfolge, nach Aufwand

| # | Weg | Erreicht | Aufwand | Zugang |
|---|---|---|---|---|
| 1 | **GPX zum Herunterladen**, der Athlet importiert selbst | Garmin, COROS, Polar, Suunto, Wahoo | klein (Textdatei + Knopf) | keiner |
| 2 | **FIT-Course** zusätzlich anbieten | + USB direkt auf Uhr/ELEMNT (ohne Konto) | klein (Bibliothek kann es, **Probe lief**) | keiner |
| 3 | **Wahoo `POST /v1/routes`** (Base64-FIT) | Wahoo-Geräte, automatisch | mittel | Scope `routes_write` im laufenden Antrag |
| 4 | **COROS-Routen-Push** (Partner-API, Abschnitt 7) | COROS-Uhren, automatisch | mittel | Partner-Antrag läuft seit 07.09. |
| 5 | **Garmin Connect Courses API** | Garmin, automatisch | mittel | Antrag, „only for business use" |
| — | Intervals.icu | **nichts** — die API hat kein POST für Routen | — | — |
| — | Strava, Polar, Suunto, Apple | **kein Schreibweg für Routen** | — | — |

### Der Beleg, der die Reihenfolge trägt

Eine FIT-Course lässt sich mit den Bibliotheken erzeugen, die das Projekt **heute schon
hat** — `@markw65/fit-file-writer` (wie `lib/workoutFile.ts`) kennt `course`, `record` und
`course_point`. Probe am 17.09.2026, gegengelesen mit `@garmin/fitsdk` (wie `lib/corosFit.ts`):
391 Bytes, `isFIT: true`, `checkIntegrity: true`, 0 Fehler, `file_id.type: course`, 7 Punkte
mit Höhe, Koordinaten exakt zurück.

**Die Falle dabei, und sie ist genau die Fehlerklasse aus dem Kopf von `lib/workoutFile.ts`:**
`w.latlng()` erwartet **Radiant, nicht Grad**. Mit Grad entsteht eine Datei, die die
Integritätsprüfung besteht, die Garmins Decoder fehlerfrei liest — und deren Punkte bei
−165° liegen statt bei 8.28° Ost. Im ersten Probelauf genau so passiert.

### Was der Athlet heute tun müsste (Weg 1)

Garmin, wörtlich: *„You can import course files from other websites (like Strava or Komoot)
into the Garmin Connect platform using .fit, .gpx, or .tcx formats."* Web: Training &
Planning → Courses → Import; danach „Send to Device". Polar Flow nimmt GPX/TCX (max. 25 MB,
als Favorit speichern und synchronisieren), die Suunto-App GPX über die Kartenansicht, die
COROS-App ebenso. **Apple Watch kann es nativ nicht** — weder WorkoutKit noch die
Workout-App kennen Routen; dort braucht es eine Dritt-App wie WorkOutDoors.

Praxishinweis von Garmin, der in jeden Kursnamen gehört: *„Most Garmin devices only read the
first 15 characters of a course name."*

### Was daraus für Abschnitt E folgt

Die Reihenfolge in E bleibt richtig, bekommt aber einen billigen Zwischenschritt: sobald eine
Route existiert (D), ist **GPX zum Herunterladen** ein Knopf und erreicht alle fünf
Anbieter. Der automatische Push ist danach eine eigene Entscheidung je Anbieter — und für
COROS entfällt die Begründung, mit der er bisher nicht gebaut wurde (CLAUDE.md: „der
GPX-Routen-Push (Abschnitt 7 — wir speichern kein GPX)"): mit Routenplanung gibt es GPX.

### Nicht belegt

- **Ob Wahoos `/v1/routes` eine FIT-COURSE erwartet.** Die Doku sagt nur „Base64 encoded FIT
  file"; welcher `file_id`-Typ, steht nirgends. Klärt der erste Versuch in der Sandbox.
- **COROS Abschnitt 7 im Wortlaut.** Die Support-Seite antwortet auf Abruf mit 403; belegt
  ist der Routen-Push nur über die Suchzusammenfassung („GPX route import/export") und den
  eigenen Vermerk in CLAUDE.md.
- **Ob Garmins Courses API für eine Schweizer Einzelfirma offen ist.** Die FAQ sagt
  „available for enterprise use", „only for business use", keine Gebühren, Antwort in zwei
  Werktagen. Eine Einzelfirma ist ein Unternehmen — ob Garmin das so sieht, sagt nur der Antrag.
- **Ob es einen inoffiziellen `course-service` gibt.** Belegt ist nur: **drei** unabhängige
  Clients kennen ihn nicht — `cyberjunky/python-garminconnect` (3'940 Zeilen, 29 Dienste, 0
  Treffer für „course"), `Pythe1337N/garmin-connect` (12 Dienste, 0 Treffer) und unser
  eigenes `garmin-connect-sdk`. Das ist kein Beweis, dass er fehlt, aber niemand hat ihn
  erschlossen.
- **Ob eine von uns erzeugte FIT-Course auf einer echten Uhr ankommt.** Die Probe ist gegen
  Garmins Decoder geprüft, nicht gegen ein Gerät — dieselbe offene Stelle wie beim
  FIT-Workout seit dem 07.09.

---

---

## H. Entscheidungen und Plan (17.09.2026, abends)

Dieser Abschnitt ist jünger als A–F und **überstimmt sie, wo er widerspricht**. Grundlage:
zwei Recherche-Durchgänge mit je einem Skeptiker, alle Belege in den Unterpunkten.

### H.1 Was der Betreiber entschieden hat

| Frage | Entscheidung | Folge |
|---|---|---|
| Strava als Datenquelle (Abschnitt A) | **bleibt, Status quo** | Das Risiko aus 5.3/5.5/6.2 wird bewusst getragen. Abschnitt A ist damit **kein offener Punkt mehr**, sondern eine dokumentierte Abwägung. |
| Strava-Segmente **auswerten** (nach dem Lauf) | **bleibt wie heute** | Läuft im bestehenden Detailabruf mit, kein zusätzlicher Request. Nichts zu tun. |
| Strava-Segmente **suchen** (`/segments/explore`) für die Planung | **nicht Teil der Routenplanung** | Wäre ein neuer Endpunkt mit eigenem Scope und deutlich mehr Aufrufen. |
| Wann eine Route entsteht | **nur auf ausdrückliche Frage des Athleten** | Als Coach-Werkzeug, kein Automatismus bei der Planerstellung. |

**Zur Trennung „auswerten ja, suchen nein":** rechtlich ist das keine Trennung — beides ist
„Strava Data" und fällt unter dieselben Klauseln. Praktisch ist sie trotzdem richtig, weil
der realistische Schaden nicht eine Klage ist, sondern ein Entzug des Zugangs, und der hängt
an der Auffälligkeit. Ein Feld mehr aus einer ohnehin geholten Antwort ist unauffällig; eine
Segmentsuche je Routenvorschlag wäre es nicht.

**Nachtrag 24.09.2026 (Release-Prüfung, RELEASE-CHECKLISTE.md 5): was die Entscheidung beim Start kostet.**
Die Policy begrenzt die Stufe „Standard" in 3.3 auf **10 registrierte Strava-Nutzer** ohne Review
(darüber bis 9'999 erst nach Stravas Prüfung, 7–10 Arbeitstage). Am 24.09. waren 7 verbunden. Ein
Review legt offen, wofür die Daten verwendet werden; mit dem Risiko aus 5.3 heisst das: Der Status
quo trägt bis etwa zum zehnten Strava-Athleten, danach steht die Entscheidung erneut an. Dazu
verlangt 3.3 für die Stufe „Standard" ein aktives Strava-Abo des Entwicklers oder der Endnutzer. Die
aktuelle Kapazität steht unter strava.com/settings/api („Athlete Capacity").

### H.2 Der Bestand ist besser als A–F annahmen

Gemessen am Code auf `origin/main` (Commit `2321c48`) und lesend gegen die Produktion:

- **`activities.route` existiert** (Migration `0103`), als Google-Polyline, ~10 KB je Einheit.
  **394 Einheiten tragen eine echte Linie** (327 Garmin, 67 Strava), verteilt auf **5 Athleten**;
  388 davon sind ≥ 3 km, 321 haben zusätzlich Höhenmeter in `garmin_detail`
  (Schnitt 258 m, Spanne **13 bis 1682 m**). 63 Startgebiete tragen ≥ 2 Einheiten.
- **`baueStreckenprofil(punkte, meta)`** (`lib/gpx.ts`) nimmt eine reine Punktliste entgegen,
  egal woher: Höhenprofil, Hysterese-Höhenmeter, Segmentierung nach Steigung. `gap.ts`
  (Minetti) und `racePlan.ts` hängen nur am Profil, nicht an einer Datei.
- **Die Karte steht** (`lib/kartenHintergrund.ts`, swisstopo WMS über den eigenen Server) —
  als serverseitig gerendertes Bild, nicht als interaktive Karte.

**Was fehlt, ist nicht Rechnung, sondern Ablage:** ein `Streckenprofil` hat heute genau einen
Speicherort, `races.course` — einen Wettkampf. Eine geplante Trainingsroute hätte keine Zeile.
Und `Streckenprofil` trägt keine Koordinaten; für Karte und Uhr braucht es zusätzlich die
Punktfolge, wofür `Route` bereits das passende Format wäre.

**Korrektur zu Abschnitt C:** der Satz „nichts davon ist gebaut" gilt für die GPS-Spur nicht
mehr. Unverändert gültig bleibt alles zur Zeitreihe (`maxChartSize=0`, `workout_series` bei
21 Apple-Einheiten, Trittfrequenz von keiner Quelle).

**Korrektur zu Abschnitt C, Kartenwahl:** die dortige Empfehlung MapLibre + OpenFreeMap ist
überholt. OpenFreeMaps Vertragstexte untersagen automatisiertes Abholen, während die
kommerzielle Erlaubnis nur auf der Startseite steht; MapTiler und Mapbox verbieten die
Weitergabe „als statisches Bild", also genau das Telegram-Bild. Gebaut ist swisstopo per WMS.

### H.3 Die Anbieterlage (Stand 17.09.2026, jede Zeile mit Zitat belegt)

| Anbieter | kommerziell | Rundkurs | Höhen**steuerung** | Speichern | Urteil |
|---|---|---|---|---|---|
| **openrouteservice** | **nicht belegt** — „commercial" kommt im ToS 0× vor | ja (`length`, `points`, `seed`) | **nein** | erlaubt, aber CC-BY(-SA) auf das Ergebnis | nur nach schriftlicher Klärung |
| **GraphHopper** | ja (bezahlt ab 69 €/Mt) | ja | **ja** (`average_slope`, `max_slope`) | **nein** — „temporarily … client side" | **ausgeschlossen** |
| **BRouter** (selbst gehostet) | MIT-Lizenz, Frage entfällt | **nein** | **ja** (`uphillcostfactor`) | frei | bester Kandidat, braucht eigenen Server |
| **BRouter** (brouter.de) | keine veröffentlichte Regel | — | ja | — | für verkauften Dienst untauglich |
| **Valhalla** | MIT / Stadia ab $20 | **nein** | nur Rad, grob (`use_hills`) | — | passt nicht |
| **Mapbox** | — | — | — | **nein** (1.9) + KI-Verbot (1.5) | **ausgeschlossen** |
| **Google** | — | — | nein | **nein** (Caching) + „no non-Google map" | **ausgeschlossen** |

**Der wichtigste Einzelbefund:** die Kernanforderung „gesteuert über Höhenmeter" erfüllt
**kein gehosteter Anbieter**. ORS kennt keine Steigungs-Kostenfunktion für Laufprofile;
„flach" wäre dort nur über 8–10 Rundkurse mit verschiedenen `seed` und Auswahl des flachsten
erreichbar — eine Näherung, keine Einstellung. Nur BRouter kann es als Zahl im Profil.

### H.4 Der Schweizer Weg: Höhen ja, Routing nein

- **swisstopo hat kein Routing.** Die Dienstliste (docs.geo.admin.ch) kennt Identify, Find,
  Get Features, Search, **Get Point Height**, **Get Elevation Profile** — keine Navigation.
  Bemerkenswert: swisstopo routet in der eigenen App über **Valhalla auf OSM-Daten**
  (eigenes Repo `swisstopo/routing-graph-packager`).
- **Der Profildienst läuft, ohne Schlüssel, ohne Registrierung** (live geprüft):
  `api3.geo.admin.ch/rest/services/profile.json` mit `geom` als GeoJSON-LineString bis 5'000
  Punkte, `elevation_models` = DTM25 / **DTM2 (swissALTI3D)** / COMB.
  **DTM2 ist 0.5–2 m Raster gegen SRTM 90 m bei allen internationalen Anbietern** — für die
  Frage „ist diese Strecke flach" ist das der ganze Unterschied.
- **Kommerziell ausdrücklich erlaubt** (OGD-Bedingungen): „dürfen … auch kommerziell genutzt
  werden", Quellenangabe Pflicht.
- **ABER — die Klausel, die die Architektur bestimmt** (BGDI-Bedingungen 2.3, wörtlich
  nachgeprüft): *„Das automatisches Parsing der Geodienste via Bots mit hohen
  Abfrageintensitäten ist zu unterlassen. Für den Bezug der Datensätze ausserhalb des
  Kontextes der Webdienste (Nutzung in offline Systemen, Datenbanken usw.) ist der
  Downloadservice zu nutzen."*
  Dazu: Servicezeit **Mo–Fr 07:30–12:00 / 13:00–17:00**, Verfügbarkeit 98 % *in* dieser Zeit.
  Ein Trainingscoach braucht Höhen am Sonntagmorgen um 07:00 — dort gibt es kein
  Leistungsversprechen.
  **Folge: wenige Abrufe sind unproblematisch, zehn Kandidaten je Vorschlag wären es nicht.**
- **SchweizMobil**: der OGD-Kanal (ASTRA, „Opendata BY: Freie Nutzung") ist erlaubt, taugt
  aber nicht als Grundlage — 9 nationale, 53 regionale, 59 lokale Routen sind ein Katalog
  benannter Strecken, kein Routinggraph. SchweizMobils eigene API ist Partnern vorbehalten.
- **swissALTI3D herunterladen** wäre der von swisstopo vorgesehene Weg für Datenbank-Nutzung —
  scheitert aber an der Grösse: 2 m COG ≈ **44 GB**, 0.5 m ≈ 770 GB. Die Produktionsdatenbank
  ist 55 MB. Für eine spätere Stufe mit eigenem Server denkbar, heute nicht.

### H.5 Route auf die Uhr: heute an keinem der fünf Ziele

Belegt am Code: `lib/uhr/faehigkeiten.ts` kennt nur `heart_rate | power | pace`, kein Feld für
eine Strecke; `grep` über `lib/uhr/` nach `course|route|gpx|polyline` ergibt **0 Treffer**;
`workoutFile.ts` schreibt `file_id { type: "workout" }`, eine Course bräuchte `type: "course"`.
**Der Satz in Abschnitt D („die kann das Projekt bereits auf die Uhr bringen") war falsch.**

Rangfolge nach Aufwand:

1. **GPX zum Herunterladen** — erreicht Garmin, COROS, Polar, Suunto und Wahoo, alle über
   ihren eigenen Import. Aufwand: eine Textdatei und ein Knopf. Kein Zugang nötig.
2. **FIT-Course** zusätzlich (USB direkt auf Uhr/ELEMNT, ohne Konto). Machbar mit den
   Bibliotheken, die das Projekt schon hat — Probe gegen Garmins eigenen Decoder gelaufen.
   **Falle:** `w.latlng()` erwartet **Radiant, nicht Grad**; mit Grad entsteht eine Datei,
   die alle Integritätsprüfungen besteht und deren Punkte bei −165° liegen.
3. **Wahoo `POST /v1/routes`** — nimmt eine Base64-FIT plus `external_id` (Idempotenz).
   Scope **`routes_read routes_write`**.
4. **COROS-Routen-Push** — Partner-Antrag läuft ohnehin.
5. **Garmin Courses API** — offizielles Programm, keine Gebühren, Antwort in zwei Werktagen,
   „only for business use".
- **Intervals.icu: zu.** Die Routes-Operationen sind alle `GET`/`PUT`, kein `POST` auf einen
  `routes`-Pfad in der ganzen Spezifikation.
- **Ausdrücklich verboten:** ein Kurs-Push über einen inoffiziellen Garmin-Endpunkt. Am
  Garmin-Zugang hängt der gesamte Sync, und Garmins Anti-Bot-Systeme haben in diesem Projekt
  schon nach zwei Fehlversuchen zugeschlagen.

### H.6 Der Plan: drei Stufen, und die erste braucht niemanden

> **Entscheid des Betreibers, 21.09.2026: Routenplanung wird NIE gebaut — keine der drei Stufen.**
> Die Abschnitte bleiben als Recherche stehen; die Anträge in H.7 (Wahoo mit Routen-Rechten,
> Garmin Courses API, openrouteservice) entfallen damit. Wer das wieder aufnehmen will,
> fragt zuerst den Betreiber.

**Stufe 1 — „deine flachste bekannte Runde" (kein fremder Dienst, kein Schlüssel, keine
Lizenzfrage).** Aus den 394 gespeicherten Spuren. Der Coach beantwortet auf ausdrückliche
Frage: „für 6×3 Min flach — nimm die Runde vom 12.08., 4.2 km, 18 Höhenmeter". Zeigt die
Karte (steht), bietet GPX zum Herunterladen (H.5 Rang 1).

Das ist **fachlich nicht der Notnagel, sondern die bessere Antwort** für den genannten Zweck:
ein Feldtest (Abschnitt 3.2 des Frameworks) lebt von der Vergleichbarkeit über Wochen, und
die entsteht gerade dadurch, dass es **dieselbe** Strecke ist. Eine neu geplante Runde ist
beim ersten Mal unbekanntes Gelände.

Was ihr fehlt: nichts Neues (keine Strecke, die der Athlet noch nie gelaufen ist), keine
Zielvorgabe „genau 8 km", nichts für einen fremden Startort (Ferien, Trainingslager).

**Stufe 2 — neue Routen planen.** Erst wenn Stufe 1 steht und der Bedarf belegt ist. Dann ist
der zu prüfende Kandidat **BRouter selbst gehostet** (MIT, echte Höhensteuerung, keine
Speicher- und keine Kommerzfrage), Rundkurse über selbst gesetzte Stützpunkte, Höhen aus
**einem** swisstopo-Profilabruf je fertiger Route — nicht je Kandidat.

**Stufe 3 — automatisch auf die Uhr.** Wahoo und COROS über die laufenden Anträge, Garmin
über die Courses API.

### H.7 Was nur der Betreiber tun kann

1. **Wahoo-Antrag um `routes_read routes_write` ergänzen — jetzt.** Ein Token trägt die
   Rechte, die beim Erteilen galten; später ergänzt kostet es ein Neu-Verbinden aller
   Athleten.
2. **Garmin Connect Developer Program beantragen** (Courses API). Keine Gebühren, Antwort in
   zwei Werktagen. Offen: ob Garmin eine Schweizer Einzelfirma als „business" wertet.
3. **Nur falls Stufe 2 gebaut wird:** schriftliche Anfrage an `enquiry@openrouteservice.org`
   zu (a) kommerzieller Nutzung und (b) der Lizenz der Ergebnisse (CC-BY oder CC-BY-SA, und
   ob gespeicherte Routen ein „Produced Work" oder eine „Derivative Database" im Sinne der
   ODbL sind). **Diese Frage stellt sich bei BRouter nicht** — noch ein Argument dafür.

### H.8 Was weiterhin offen ist

- Ob Wahoos `/v1/routes` eine FIT-**Course** erwartet (die Doku sagt nur „Base64 encoded FIT
  file"). Klärt der erste Sandbox-Versuch.
- COROS Abschnitt 7 im Wortlaut — die Support-Seite antwortet mit 403.
- Ob eine von uns erzeugte FIT-Course auf einer **echten** Uhr ankommt. Gegen Garmins Decoder
  geprüft, nicht gegen ein Gerät — dieselbe offene Stelle wie beim FIT-Workout seit 07.09.
- Die Zeitreihen je Einheit (Watt-, Puls-, Trittfrequenz-Kurve) aus Frage 3 der
  ursprünglichen Abklärung: unverändert nicht gebaut, und unabhängig von der Routenplanung.


## Quellen

- [Strava API Policy (2026)](https://www.strava.com/legal/api_policy) — Abschnitte 5.3, 5.5, 6.2, 2.3, 3.3
- [Strava API Agreement (2026)](https://www.strava.com/legal/api) — Definition "Strava Data", 2.3(i)
- [Updates to Strava's API Agreement](https://press.strava.com/articles/updates-to-stravas-api-agreement)
- [Strava: How Data Appears on 3rd Party Apps](https://support.strava.com/en-us/articles/15401608-api-agreement-update-how-data-appears-on-3rd-party-apps)
- [Strava API Pricing in 2026](https://appsforstrava.com/blog/strava-developer-program-changes-2026)
- [Can You Feed Wearable Data to an AI? (Sahha, 28.08.2026)](https://sahha.ai/blog/health-api-ai-restrictions/)
- [Google Maps Platform Terms of Service](https://cloud.google.com/maps-platform/terms)
- [Policies and attributions for Routes API](https://developers.google.com/maps/documentation/routes/policies)
- [Google Maps Platform Service Specific Terms](https://cloud.google.com/maps-platform/terms/maps-service-terms)
- [BRouter: Freely configurable routing profile](https://brouter.de/brouter/costfunctions.html)
- [BRouter (GitHub)](https://github.com/abrensch/brouter)
- [openrouteservice: API Restrictions](https://openrouteservice.org/restrictions/)
- [openrouteservice: Services](https://openrouteservice.org/services/)
- [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/)
- [OpenFreeMap](https://openfreemap.org/quick_start/)
- [MapTiler Pricing](https://www.maptiler.com/cloud/pricing/)
- [HKWorkoutRoute (Apple)](https://developer.apple.com/documentation/healthkit/hkworkoutroute)
- [react-native-healthkit](https://github.com/kingstinct/react-native-healthkit)
- [FIT SDK: Course-Dateityp](https://developer.garmin.com/fit/file-types/course/) und [Cookbook: Encoding FIT Course Files](https://developer.garmin.com/fit/cookbook/encoding-course-files/)
- [Garmin: Importing a Third-Party Course into Garmin Connect](https://support.garmin.com/en-US/?faq=wKuZXCaZRP4mWPX5aRz5h5) — .fit/.gpx/.tcx, Web und App, 15-Zeichen-Regel
- [Garmin Connect Developer Program: Courses API](https://developer.garmin.com/gc-developer-program/courses-api/) und [Program FAQ](https://developer.garmin.com/gc-developer-program/program-faq/) — „only for business use"
- [Garmin-Blog: Courses API (2020)](https://www.garmin.com/en-US/newsroom/press-release/sports-fitness/2020-garmin-announces-garmin-connect-courses-api/) — „will automatically download to a compatible Garmin device"
- [Wahoo Cloud API](https://cloud-api.wahooligan.com/) — `POST/GET/PUT/DELETE /v1/routes`, Scope `routes_write`
- [Intervals.icu API](https://intervals.icu/api/v1/docs) — vier Routes-Operationen, alle GET/PUT, kein POST
- [Strava Routes API](https://developers.strava.com/docs/reference/) — nur lesend, Anlegen nur im Routebuilder
- [Polar: Route importieren](https://support.polar.com/en/how-to-import-route) — GPX/TCX, 25 MB
- [Suunto: Welche Dateien kann ich importieren?](https://www.suunto.com/Support/faq-articles/suunto-app/what-files-can-i-import-to-the-suunto-app/) — GPX
- [COROS: Partner API Access](https://support.coros.com/hc/en-us/articles/53181766856724-Partner-API-Access) — GPX-Routen-Import/-Export
- [cyberjunky/python-garminconnect](https://github.com/cyberjunky/python-garminconnect) und [Pythe1337N/garmin-connect](https://github.com/Pythe1337N/garmin-connect) — kein `course-service`
