// Katalog aller Garmin-Abfragen, die der private MCP-Server des Nutzers kennt
// — als reine Datentabelle für die Admin-Seite.
//
// ZUR ANZAHL: Grundlage waren die 126 Einträge aus garmin_mcp_tools.json. Die
// Datei ist aber keine korrekte Inventur des Servers: server.py definiert
// tatsächlich 124 @mcp.tool-Abfragen. Vier JSON-Einträge existieren dort gar
// nicht (get_race_predictions_history, schedule_existing_workout,
// unschedule_workout, get_garmin_raw — bei dreien steht das in luecke), und
// zwei echte Abfragen fehlten in der JSON und sind hier nachgetragen
// (get_heart_rates, get_rhr_day). Diese Liste hat damit 128 Einträge: die 124
// echten plus die vier Karteileichen, die bewusst drinbleiben, damit
// nachvollziehbar ist, warum sie nicht nutzbar sind. Eine davon ist seit dem
// 15.09.2026 trotzdem eingebunden: get_race_predictions_history — der
// Endpunkt existiert in der Bibliothek, nur das MCP hat ihn nie aufgerufen.
//
// WOZU: Auf /admin soll aufklappbar sichtbar sein, welche Werte Garmin
// überhaupt herausgibt, was jeder Wert SPORTLICH bedeutet, und ob wir ihn
// heute schon nutzen. Alles, was hier auf "offen" steht, ist ein Wert, den
// Garmin liefert und den unser Coach nicht kennt — genau die Liste, an der der
// Nutzer entscheiden kann, was als Nächstes eingebunden wird.
//
// WOHER DIE PFADE STAMMEN: aus dem Quelltext der Bibliothek
// cyberjunky/python-garminconnect (MIT), garminconnect/__init__.py — das ist
// die Bibliothek, die der MCP-Server des Nutzers aufruft. Alle Pfade sind
// relativ zu https://connectapi.garmin.com. Wo der Pfad dort nicht eindeutig
// belegbar war (zusammengesetzte Aufrufe, Werte aus der Login-Antwort, im
// MCP gar nicht implementierte Tools), steht pfad: null — NICHTS ist geraten.
// Wo unser eigener Code das SDK garmin-connect-sdk benutzt und der Pfad
// deshalb in unserem Repo nicht sichtbar ist, steht das im Kommentar bzw. in
// verwendetIn ausdrücklich als "SDK-intern".
//
// WARNUNG: Jeder dieser Abrufe geht gegen Garmins INOFFIZIELLE Schnittstelle
// (Passwort-Login, reverse engineered, kein offizielles Developer-Programm).
// Garmins Anti-Bot-Systeme haben in diesem Projekt bereits nach zwei schnellen
// Versuchen zugeschlagen. Deshalb gilt: Abrufe immer EINZELN und SPARSAM, nie
// in Schleifen oder parallel, und auf der Admin-Seite wird aus diesem Katalog
// NICHTS automatisch aufgerufen — er ist eine Liste, kein Ausführer.
// Mutierende Abfragen (status "mutierend") werden grundsätzlich nie
// angetastet, sie stehen hier nur der Vollständigkeit halber.
//
// Diese Datei enthält ausschliesslich Daten: keine Logik, keine Netzwerkaufrufe.

export type KatalogStatus = "eingebunden" | "teilweise" | "offen" | "verzichtet" | "mutierend";

export type KatalogEintrag = {
  /** Name der Abfrage im MCP — stabiler Bezeichner. */
  id: string;
  /** Kurzer deutscher Titel. */
  titel: string;
  /** Grobe Gruppe für die Darstellung, z.B. "Trainingsstatus", "Schlaf". */
  kategorie: string;
  /** Ein bis zwei Sätze: was der Wert sportlich AUSSAGT — nicht, wie der Endpunkt heisst. */
  bedeutung: string;
  /** REST-Pfad mit {Platzhaltern}, relativ zu https://connectapi.garmin.com. null = nicht belegbar. */
  pfad: string | null;
  http: "GET" | "POST" | "PUT" | "DELETE";
  parameter: string[];
  /**
   * eingebunden = der Wert erreicht den Coach. Entweder gespeichert und im Kontext,
   *               oder gezielt über das Live-Werkzeug abrufbar (lib/liveGarminTool.ts)
   *               — beides zählt, weil beides heisst: der Coach kommt an die Zahl
   *               heran, wenn sie gebraucht wird.
   * teilweise   = läuft, aber ein wesentlicher Teil der Antwort bleibt ungenutzt oder
   *               erreicht nur einen Nebenpfad (z.B. nur die Plan-Erstellung).
   * offen       = wir rufen die Abfrage gar nicht auf, obwohl sich das lohnen würde.
   * verzichtet  = wir rufen sie bewusst NICHT auf. Der Unterschied zu "offen" ist
   *               wichtig: offen ist unerledigt, verzichtet ist entschieden. Die
   *               Begründung steht in `luecke`. Fast immer einer von drei Gründen:
   *               kein Nutzen für einen Ausdauercoach (Golf, Abzeichen), redundant zu
   *               einer Abfrage, die wir ohnehin machen, oder das Rate-Limit von
   *               Garmins inoffizieller Schnittstelle ist zu knapp, um sie
   *               regelmässig mitlaufen zu lassen.
   * mutierend   = verändert Daten in Garmins Konto; wird von der Admin-Seite nie aufgerufen.
   */
  status: KatalogStatus;
  /** Wo wir den Wert heute verwenden (Datei:Zeile). null = nirgends. */
  verwendetIn: string | null;
  /** Was noch fehlt. Auch bei "eingebunden" gesetzt, wenn Restfelder derselben Antwort ungenutzt sind. */
  luecke: string | null;
};

export const GARMIN_KATALOG: KatalogEintrag[] = [
  // ------------------------------------------------------------------
  // Aktivitäten
  // ------------------------------------------------------------------
  {
    id: "get_activities",
    titel: "Trainings der letzten N Tage",
    kategorie: "Aktivitäten",
    bedeutung:
      "Die Liste aller aufgezeichneten Einheiten eines Zeitraums — Titel, Sportart, Distanz, Dauer, Datum. Das ist die Grundlage für jede Aussage über Wochenumfang, Trainingslast und Form.",
    // Das MCP-Tool get_activities(days) ruft NICHT die gleichnamige
    // Bibliotheksmethode auf, sondern get_activities_by_date(start, end)
    // (server.py:82-83 über _daterange). Deshalb enthält die Abfrage garantiert
    // startDate UND endDate (gc.py:2380-2386) — sie ist damit derselbe Aufruf
    // wie der Katalog-Eintrag get_activities_by_date.
    pfad:
      "/activitylist-service/activities/search/activities?startDate={startdate}&endDate={enddate}&start={start}&limit=20",
    http: "GET",
    parameter: ["days"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminConnect.ts:308 (Sync, 90 Tage Rückblick, SDK-intern über sdk.activities.listAll) -> Tabelle activities; im Coach-Kontext lib/coach.ts:544; live über die Kategorie recent_activities (lib/liveGarminTool.ts:214). Identischer Aufruf wie get_activities_by_date — im MCP nur ein bequemerer Zweitname mit Tageszahl statt Datumsbereich.",
    luecke:
      "Weitgehend geschlossen: Startuhrzeit, Max-Puls, Kalorien, Hoehenmeter, Trittfrequenz und Trainingseffekt holt jetzt lib/garminActivityDetail.ts einmalig pro Einheit nach (get_activity). Die Listenantwort selbst liefert weiterhin nur Titel, Typ, Distanz, Dauer und Datum.",
  },
  {
    id: "get_activities_by_date",
    titel: "Trainings zwischen zwei Daten",
    kategorie: "Aktivitäten",
    bedeutung:
      "Dieselbe Trainingsliste, aber mit frei wählbarem Start- und Enddatum, optional nur eine Sportart. Damit lässt sich ein bestimmter Block gezielt nachschlagen, etwa die Wochen vor einem Wettkampf.",
    pfad: "/activitylist-service/activities/search/activities?startDate={startdate}&endDate={enddate}&activityType={activitytype}&sortOrder={sortorder}",
    http: "GET",
    parameter: ["startdate", "enddate", "activitytype", "sortorder"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminConnect.ts:308 — unser Sync ruft genau diesen Endpunkt mit startDate/endDate auf (SDK-intern)",
    luecke:
      "Der Zeitraum ist fest auf 90 Tage gesetzt (ACTIVITY_SYNC_LOOKBACK_DAYS, lib/garminConnect.ts:49); Filter nach Sportart und Sortierreihenfolge nutzen wir nicht.",
  },
  {
    id: "get_activities_paginated",
    titel: "Trainings blätternd ab Position N",
    kategorie: "Aktivitäten",
    bedeutung:
      "Blättert durch die komplette Trainingshistorie, unabhängig vom Datum. Der Weg an alles heranzukommen, was älter ist als das übliche Sync-Fenster — etwa um einen Jahresvergleich zu ziehen.",
    pfad: "/activitylist-service/activities/search/activities?start={start}&limit={limit}&activityType={activitytype}",
    http: "GET",
    parameter: ["start", "limit", "activitytype"],
    status: "eingebunden",
    verwendetIn:
      "lib/liveGarminTool.ts history() — Live-Kategorie `history`, blaettert mit `start` in 20er-Schritten",
    luecke:
      "Bewusst nur auf Nachfrage und bewusst blaetternd: eine komplette Jahreshistorie in die Datenbank zu ziehen waeren Hunderte Anfragen an eine inoffizielle Schnittstelle, fuer eine Frage, die selten kommt. Der regulaere Sync bleibt bei 90 Tagen.",
  },
  {
    id: "get_activities_fordate",
    titel: "Trainings eines Tages samt Herzfrequenzkurve",
    kategorie: "Aktivitäten",
    bedeutung:
      "Alle Einheiten eines einzelnen Tages zusammen mit der Herzfrequenz über den ganzen Tag. Zeigt, wie stark eine Einheit den Tag insgesamt belastet hat und wie schnell der Puls danach wieder heruntergekommen ist.",
    pfad: "/mobile-gateway/heartRate/forDate/{fordate}",
    http: "GET",
    parameter: ["fordate"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Redundant: get_activities_by_date deckt denselben Fall mit einem frei waehlbaren Bereich ab und wird bereits synchronisiert. Ein zweiter Endpunkt fuer denselben Wert kostet nur Rate-Limit.",
  },
  {
    id: "get_last_activity",
    titel: "Letzte Einheit",
    kategorie: "Aktivitäten",
    bedeutung:
      "Die zuletzt aufgezeichnete Einheit. Der schnellste Weg zur Frage 'was war mein letztes Training' ohne einen ganzen Zeitraum zu laden.",
    pfad: "/activitylist-service/activities/search/activities?start=0&limit=1",
    http: "GET",
    parameter: [],
    status: "verzichtet",
    verwendetIn:
      "Inhaltlich abgedeckt: die letzte Einheit nehmen wir aus der bereits synchronisierten Liste (lib/liveGarminTool.ts:214, Kategorie recent_activities). Dieselbe URL wie der Sync (lib/garminConnect.ts:308), nur mit start=0&limit=1 statt Datumsbereich.",
    luecke:
      "Redundant: die neueste Einheit ist der erste Eintrag der ohnehin geholten Liste (get_activities). Das Live-Werkzeug waehlt sie ueber waehleAktivitaet() genau so aus.",
  },
  {
    id: "count_activities",
    titel: "Gesamtzahl aller Einheiten",
    kategorie: "Aktivitäten",
    bedeutung:
      "Wie viele Trainings insgesamt im Konto liegen. Vor allem eine Kennzahl für die Trainingsbiografie — wie lange und wie regelmässig jemand schon aufzeichnet.",
    pfad: "/activitylist-service/activities/count",
    http: "GET",
    parameter: [],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Eine reine Zaehlung ohne Trainingsaussage — die Anzahl erfasster Einheiten steht bereits im Coach-Kontext.",
  },
  {
    id: "get_activity_types",
    titel: "Liste aller Sportarten",
    kategorie: "Aktivitäten",
    bedeutung:
      "Alle Sportart-Bezeichnungen, die Garmin kennt. Nützlich, um unsere eigenen Sportart-Namen sauber auf Garmins Bezeichnungen abzubilden.",
    pfad: "/activity-service/activity/activityTypes",
    http: "GET",
    parameter: [],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Stammdaten-Liste ohne Athletenbezug. Die Sportart-Zuordnung laeuft ueber classifySport (lib/trainingLoad.ts) und die Sportarten-IDs fuer den Uhr-Push ueber lib/garminSportTypes.ts, das Garmins eigene Liste bereits zur Laufzeit abfragt.",
  },
  {
    id: "get_full_export",
    titel: "Sammelabruf: alles Wichtige auf einmal",
    kategorie: "Aktivitäten",
    bedeutung:
      "Ein einziger Aufruf, der Trainings, Trainingsstatus, Readiness, Wettkampfprognosen, HRV, Schlaf und Stress zusammen zurückgibt. Gedacht als Komplettbild für eine Beratung.",
    pfad: null,
    http: "GET",
    parameter: ["days"],
    status: "verzichtet",
    verwendetIn:
      "Dieselben Bausteine holen wir einzeln: lib/garminMetrics.ts (Trainingsstatus, Readiness, Prognosen) und lib/garminConnect.ts (Schlaf, HRV, Stress, Body Battery)",
    luecke:
      "Ein Voll-Export ist ein Datenumzug, kein Coaching-Wert. Die einzelnen Bausteine (Aktivitaeten, Schlaf, HRV, Kennzahlen) holen wir gezielt; alles auf einmal zu ziehen wuerde das Rate-Limit fuer nichts aufbrauchen.",
  },

  // ------------------------------------------------------------------
  // Einheit im Detail
  // ------------------------------------------------------------------
  {
    id: "get_activity",
    titel: "Eine Einheit im Überblick",
    kategorie: "Einheit im Detail",
    bedeutung:
      "Die Zusammenfassung einer einzelnen Einheit: Durchschnitts- und Maximalpuls, Kalorien, Höhenmeter, Trittfrequenz, Trainingseffekt — und die Selbsteinschätzung, die der Athlet nach der Einheit auf der Uhr eingibt (Anstrengung 1-10, Gefühl). Erst damit lässt sich beurteilen, wie hart eine Einheit wirklich war — die Liste allein zeigt nur Distanz und Dauer.",
    pfad: "/activity-service/activity/{activity_id}",
    http: "GET",
    parameter: ["activity_id"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminActivityDetail.ts fetchGarminActivityDetail (einmalig pro Einheit) -> activities.garminDetail (Feld \"Einheit-Uebersicht\": Maximalpuls, Kalorien, Hoehenmeter, Trittfrequenz, Trainingseffekt, genaue Startzeit); die Selbsteinschaetzung von der Uhr (directWorkoutRpe/directWorkoutFeel, seit 30.08.) -> activities.rpe/feeling und damit RPE-Trend in lib/overload.ts, Decision Engine und Post-Workout-Nachricht (fragt dann nicht erneut nach dem Empfinden); ausserdem lib/garminConnect.ts syncGarminActivities fuer den fehlenden OE-Puls der 5 neuesten Einheiten",
    luecke:
      "Wird GENAU EINMAL pro Einheit geholt und danach nie wieder (activities.garminDetailAt merkt sich den Versuch) — die Werte aendern sich nach dem Training nicht mehr. Im Chat-Kontext steht davon bewusst nur die Zonen-Zeile; alles Uebrige liegt in der Datenbank und im Live-Werkzeug.",
  },
  {
    id: "get_activity_details",
    titel: "Zeitreihen innerhalb einer Einheit",
    kategorie: "Einheit im Detail",
    bedeutung:
      "Der Verlauf innerhalb der Einheit Sekunde für Sekunde: Puls, Tempo, Höhe, Trittfrequenz. Damit sieht man den Drift über die Distanz — ob jemand am Ende eingebrochen ist oder gleichmässig durchgelaufen ist.",
    pfad: "/activity-service/activity/{activity_id}/details?maxChartSize={maxchart}&maxPolylineSize={maxpoly}",
    http: "GET",
    parameter: ["activity_id", "maxchart", "maxpoly"],
    status: "eingebunden",
    verwendetIn:
      "DREI Verwendungen mit unterschiedlichen Parametern: (1) lib/garminActivityDetail.ts holt EINMAL je Einheit die Streckenspur (maxPolylineSize=4000, maxChartSize=0) -> activities.route, gezeichnet in components/RouteBild.tsx und auf der Karte im Bild nach dem Training; ein Nachlauf (getActivitiesOhneRoute) holt sie fuer bereits bearbeitete Einheiten nach. (2) lib/liveGarminTool.ts activityStream() liest live den Verlauf — Live-Kategorie `activity_stream`, maxPolylineSize=0. (3) lib/einheitBildAblauf.ts holt den Verlauf einmal fuer das Bild nach dem Training (maxChartSize=400, maxPolylineSize=0): Pace-, Puls-, Leistungs- und Hoehenkurve, dazu die Vorschau unter /api/einheit-bild/[id].",
    luecke:
      "Die SPUR wird synchronisiert, die ZEITREIHE nicht. Der Grund ist nicht die Groesse allein, sondern der Zeitschritt: Garmin liefert die Messpunkte ohne festen Abstand (die Antwort ist auf maxChartSize verdichtet, der Zeitstempel steht in directTimestamp), waehrend WorkoutVerlauf in activities.workout_series einen festen schrittSek voraussetzt. Sie halb mitzunehmen hiesse, eine Zeitreihe zu speichern, deren Abstaende niemand geprueft hat — das ist ein eigener Schritt. Live rechnet das Werkzeug sie auf zehn Abschnitte herunter (Puls, Tempo, Hoehe je Abschnitt), damit sie nie unverdichtet in einen Prompt geraet; das Bild nach dem Training bringt sie auf 180 Scheiben (lib/einheitVerlauf.ts) und verwirft sie nach dem Zeichnen.",
  },
  {
    id: "get_activity_splits",
    titel: "Runden und Intervalle einer Einheit",
    kategorie: "Einheit im Detail",
    bedeutung:
      "Jede einzelne Runde mit Distanz, Zeit, Tempo, Puls und beim Rad der Leistung. Nur damit lässt sich prüfen, ob eine geplante Intervall-Einheit tatsächlich getroffen wurde — 6x800 in Zielzeit oder mit jeder Wiederholung langsamer.",
    pfad: "/activity-service/activity/{activity_id}/splits",
    http: "GET",
    parameter: ["activity_id"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminActivityDetail.ts fetchGarminActivityDetail (einmalig pro Einheit) -> activities.garminDetail (Feld \"Runden\") -> activities.garminDetail.runden; zusaetzlich live ueber die Kategorie activity_splits (lib/liveGarminTool.ts)",
    luecke:
      "Gespeichert werden hoechstens 200 Runden pro Einheit (MAX_RUNDEN) — genug fuer jede Intervall-Einheit, deckelt aber die Groesse der jsonb-Spalte bei Autolap ueber einen Ultra.",
  },
  {
    id: "get_activity_typed_splits",
    titel: "Runden nach Schritt-Typ",
    kategorie: "Einheit im Detail",
    bedeutung:
      "Die Runden zusätzlich danach getrennt, was sie im Workout waren: Einlaufen, Belastung, Trabpause, Auslaufen. Damit lässt sich die tatsächliche Struktur direkt mit dem gepushten Workout vergleichen.",
    pfad: "/activity-service/activity/{activity_id}/typedsplits",
    http: "GET",
    parameter: ["activity_id"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Redundant zu den beiden Abfragen, die wir schon machen: die einzelnen Runden kommen aus get_activity_splits (gespeichert), die Gruppierung nach Typ aus get_activity_split_summaries (Live-Kategorie activity_extra). Ein dritter Abruf derselben Einheit waere nur zusaetzliche Last auf einer inoffiziellen Schnittstelle.",
  },
  {
    id: "get_activity_split_summaries",
    titel: "Runden-Zusammenfassung",
    kategorie: "Einheit im Detail",
    bedeutung:
      "Die Runden zu Gruppen zusammengefasst, etwa alle Belastungen gegen alle Pausen. Gibt schnell die Kernzahl einer Intervall-Einheit, ohne jede Runde einzeln lesen zu müssen.",
    pfad: "/activity-service/activity/{activity_id}/split_summaries",
    http: "GET",
    parameter: ["activity_id"],
    status: "eingebunden",
    verwendetIn:
      "lib/liveGarminTool.ts activityExtra() — Live-Kategorie `activity_extra`",
    luecke:
      "Nur auf Nachfrage, nicht gespeichert: die Einzelrunden liegen ohnehin in activities.garminDetail, die Zusammenfassung ist daraus meist ableitbar.",
  },
  {
    id: "get_activity_hr_in_timezones",
    titel: "Zeit je Herzfrequenzzone einer Einheit",
    kategorie: "Einheit im Detail",
    bedeutung:
      "Wie viele Minuten der Einheit in Zone 1 bis 5 lagen, samt der Grenzen in bpm. ACHTUNG: das ist Garmins Geraeteeinteilung, nicht die LIT/HIT-Grenze aus Abschnitt 2 — wo Garmins Z2/Z3-Grenze relativ zur ersten Schwelle liegt, ist unbekannt. Als Anhaltspunkt brauchbar, als 80/20-Kontrolle nicht.",
    pfad: "/activity-service/activity/{activity_id}/hrTimeInZones",
    http: "GET",
    parameter: ["activity_id"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminActivityDetail.ts fetchGarminActivityDetail (einmalig pro Einheit) -> activities.garminDetail (Feld \"Herzfrequenzzonen\") -> activities.garminDetail.zonenMinuten; im Coach-Kontext als EINE Zeile fuer die letzte Einheit (lib/coach.ts zonenZeile -> lib/garminActivityDetail.ts renderZonenZeile); zusaetzlich live ueber activity_zones",
    luecke:
      "Der frueher gerenderte Anteil im lockeren Bereich ist ENTFALLEN: er setzte Garmins Z1+Z2 mit dem LIT-Bereich gleich, und dafuer gibt es keinen Beleg. Eine 80/20-Auswertung ueber Wochen ist mit diesen Daten AUCH NICHT moeglich — die Minuten liegen nur je Zone vor, eine Aufteilung innerhalb der Zone, die die Schwelle ueberspannt, ist daraus nicht rekonstruierbar. Das Referenzdokument nennt in Abschnitt 9 stattdessen Garmins eigenen Training Load Focus (Verteilung der letzten 4 Wochen samt Garmins Zielbaendern) als Soll-Ist-Check; der ist hier noch nicht inventarisiert.",
  },
  {
    id: "get_activity_power_in_timezones",
    titel: "Zeit je Leistungszone einer Einheit",
    kategorie: "Einheit im Detail",
    bedeutung:
      "Dasselbe für Watt statt Puls — bei Rad und Laufleistungsmesser die genauere Grösse, weil Watt sofort reagiert und nicht wie der Puls hinterherhinkt.",
    pfad: "/activity-service/activity/{activity_id}/powerTimeInZones",
    http: "GET",
    parameter: ["activity_id"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminActivityDetail.ts fetchGarminActivityDetail (einmalig pro Einheit) -> activities.garminDetail (Feld \"Leistungszonen\") — nur bei Rad-Einheiten UND bekannter FTP",
    luecke:
      "Bewusst an zwei Bedingungen geknuepft (istRadEinheit + ftpBekannt): ohne Leistungsmesser antwortet Garmin leer, und jede leere Antwort kostet trotzdem eine Anfrage. Fuer Laufleistung (Stryd) gibt es diesen Endpunkt nicht.",
  },
  {
    id: "get_activity_weather",
    titel: "Wetter während der Einheit",
    kategorie: "Einheit im Detail",
    bedeutung:
      "Temperatur, Luftfeuchte und Wind zum Zeitpunkt der Einheit. Erklärt einen ungewöhnlich hohen Puls bei normalem Tempo — bei Hitze ist ein Aufschlag völlig normal und kein Zeichen von Überlastung.",
    pfad: "/activity-service/activity/{activity_id}/weather",
    http: "GET",
    parameter: ["activity_id"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminActivityDetail.ts fetchGarminActivityDetail (einmalig pro Einheit) -> activities.garminDetail (Feld \"Wetter\") -> activities.garminDetail.wetter",
    luecke:
      "Gespeichert, aber bewusst nicht im Chat-Kontext gerendert — Temperatur und Wind erklaeren einen hohen Puls nur im Einzelfall. Der Coach kommt ueber die Datenbank daran, wenn eine Einheit auffaellig war. Einheiten-Falle: dieser Endpunkt liefert IMMER Fahrenheit, auch metrischen Konten — celsius() rechnet deshalb jeden Wert um (seit 23.12.2026), aeltere Zeilen deutet lib/wetterPlausibel.ts beim Lesen.",
  },
  {
    id: "get_activity_gear",
    titel: "Verwendete Ausrüstung einer Einheit",
    kategorie: "Einheit im Detail",
    bedeutung:
      "Welcher Schuh bei dieser Einheit im Einsatz war. Relevant für die Kilometerleistung eines Schuhs und damit für die Frage, ob abgelaufene Schuhe zu Beschwerden beitragen.",
    pfad: "/gear-service/gear/filterGear?activityId={activity_id}",
    http: "GET",
    parameter: ["activity_id"],
    status: "eingebunden",
    verwendetIn:
      "lib/liveGarminTool.ts activityExtra() — Live-Kategorie `activity_extra`",
    luecke:
      "Nur auf Nachfrage. Der fuer die Verletzungspraevention entscheidende Wert ist nicht 'welcher Schuh war das', sondern der Kilometerstand pro Schuh — der kommt aus dem Wochenblock (get_gear_stats).",
  },
  {
    id: "get_activity_exercise_sets",
    titel: "Kraftübungen einer Einheit",
    kategorie: "Einheit im Detail",
    bedeutung:
      "Die einzelnen Sätze einer Krafteinheit mit Übung, Wiederholungen und Gewicht. Ohne das ist eine Krafteinheit für den Coach nur 'Krafttraining, 45 Minuten' — Fortschritt beim Gewicht bleibt unsichtbar.",
    pfad: "/activity-service/activity/{activity_id}/exerciseSets",
    http: "GET",
    parameter: ["activity_id"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminActivityDetail.ts fetchGarminActivityDetail (einmalig pro Einheit) -> activities.garminDetail (Feld \"Kraftsaetze\") -> activities.garminDetail.kraftSaetze — nur bei Kraft-Einheiten (istKraftEinheit)",
    luecke:
      "Gespeichert, im Chat-Kontext aber nicht gerendert (eine Satz-Liste waere bei jeder Nachricht zu teuer). Zwei Fallen sind abgefangen: Gewichte kommen in Gramm (ueber 500 wird durch 1000 geteilt), und REST-Saetze werden verworfen, sonst besteht die Liste zur Haelfte aus Pausen.",
  },

  // ------------------------------------------------------------------
  // Einheit bearbeiten (alle mutierend)
  // ------------------------------------------------------------------
  {
    id: "set_activity_name",
    titel: "Titel einer Einheit ändern",
    kategorie: "Einheit bearbeiten",
    bedeutung:
      "Benennt eine Einheit in Garmin um. Praktisch, um eine Einheit als das zu markieren, was sie im Plan war ('Longrun Zone 1-2' statt 'Lauf am Morgen').",
    pfad: "/activity-service/activity/{activity_id}",
    http: "PUT",
    parameter: ["activity_id", "title"],
    status: "mutierend",
    verwendetIn: null,
    luecke: null,
  },
  {
    id: "set_activity_description",
    titel: "Beschreibung einer Einheit ändern",
    kategorie: "Einheit bearbeiten",
    bedeutung:
      "Schreibt einen Notiztext an die Einheit in Garmin. Damit könnte die Einordnung des Coachs direkt am Training stehen statt nur im Chat.",
    pfad: "/activity-service/activity/{activity_id}",
    http: "PUT",
    parameter: ["activity_id", "description"],
    status: "mutierend",
    verwendetIn: null,
    luecke: null,
  },
  {
    id: "set_activity_type",
    titel: "Sportart einer Einheit korrigieren",
    kategorie: "Einheit bearbeiten",
    bedeutung:
      "Korrigiert eine falsch erkannte Sportart, etwa Laufen zu Trailrunning. Wichtig, weil Trainingslast und Zonen je nach Sportart unterschiedlich gerechnet werden.",
    pfad: "/activity-service/activity/{activity_id}",
    http: "PUT",
    parameter: ["activity_id", "type_id", "type_key", "parent_type_id"],
    status: "mutierend",
    verwendetIn: null,
    luecke: null,
  },
  {
    id: "set_activity_exercise_sets",
    titel: "Kraftsätze einer Einheit überschreiben",
    kategorie: "Einheit bearbeiten",
    bedeutung:
      "Ersetzt die aufgezeichneten Kraftsätze komplett. Nachträgliche Korrektur, wenn die Uhr Wiederholungen falsch gezählt hat.",
    pfad: "/activity-service/activity/{activity_id}/exerciseSets",
    http: "PUT",
    parameter: ["activity_id", "payload"],
    status: "mutierend",
    verwendetIn: null,
    luecke: null,
  },
  {
    id: "add_gear_to_activity",
    titel: "Ausrüstung mit Einheit verknüpfen",
    kategorie: "Einheit bearbeiten",
    bedeutung:
      "Ordnet einer Einheit nachträglich einen Schuh zu, damit dessen Kilometerstand stimmt.",
    pfad: "/gear-service/gear/link/{gearUUID}/activity/{activity_id}",
    http: "PUT",
    parameter: ["gearUUID", "activity_id"],
    status: "mutierend",
    verwendetIn: null,
    luecke: null,
  },
  {
    id: "remove_gear_from_activity",
    titel: "Ausrüstungs-Verknüpfung lösen",
    kategorie: "Einheit bearbeiten",
    bedeutung: "Nimmt einen fälschlich zugeordneten Schuh wieder von einer Einheit weg.",
    pfad: "/gear-service/gear/unlink/{gearUUID}/activity/{activity_id}",
    http: "PUT",
    parameter: ["gearUUID", "activity_id"],
    status: "mutierend",
    verwendetIn: null,
    luecke: null,
  },
  {
    id: "delete_activity",
    titel: "Einheit löschen",
    kategorie: "Einheit bearbeiten",
    bedeutung:
      "Löscht eine Einheit unwiderruflich aus Garmin. Etwa eine versehentlich mitlaufende Aufzeichnung, die sonst die Wochenbilanz verfälscht.",
    pfad: "/activity-service/activity/{activity_id}",
    http: "DELETE",
    parameter: ["activity_id"],
    status: "mutierend",
    verwendetIn: null,
    luecke: null,
  },
  {
    id: "import_activity",
    titel: "Trainingsdatei hochladen",
    kategorie: "Einheit bearbeiten",
    bedeutung:
      "Lädt eine FIT-, TCX- oder GPX-Datei als neue Einheit hoch — etwa ein Training, das auf einem Fremdgerät aufgezeichnet wurde.",
    pfad: "/upload-service/upload/{file_extension}",
    http: "POST",
    parameter: ["activity_path"],
    status: "mutierend",
    verwendetIn: null,
    luecke: null,
  },
  {
    id: "create_manual_activity",
    titel: "Einheit von Hand eintragen",
    kategorie: "Einheit bearbeiten",
    bedeutung:
      "Trägt eine Einheit ohne Aufzeichnung nach, zum Beispiel ein Fussballmatch oder eine Schwimmeinheit ohne Uhr. Damit taucht sie in Garmins eigener Belastungsrechnung auf.",
    pfad: "/activity-service/activity",
    http: "POST",
    parameter: ["start_datetime", "time_zone", "type_key", "distance_km", "duration_min", "activity_name"],
    status: "mutierend",
    verwendetIn:
      "Gegenstück bei uns: das Coach-Werkzeug log_training (lib/trainingLogTool.ts) trägt solche Einheiten in UNSERER Datenbank ein — nicht in Garmin.",
    luecke: null,
  },

  // ------------------------------------------------------------------
  // Trainingsstatus
  // ------------------------------------------------------------------
  {
    id: "get_training_status",
    titel: "Garmins eigenes Urteil zum Training",
    kategorie: "Trainingsstatus",
    bedeutung:
      "Garmins Einstufung des aktuellen Trainings: produktiv, erhaltend, überlastend, unproduktiv oder Formverlust — dazu die akute Belastung. Das ist Garmins Antwort auf 'trainiere ich gerade richtig', gerechnet auf den Rohdaten der Uhr.",
    pfad: "/metrics-service/metrics/trainingstatus/aggregated/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts:284-301 -> garmin_metrics.payload; Coach-Kontext lib/garminMetrics.ts:482 (Status) und :682 (akute Last im flüchtigen Jetzt-Block); Live-Kategorie training_status; Oberfläche components/GarminPanel.tsx:100,120-125",
    luecke:
      "Das Verhältnis akut zu chronisch kommt in der Praxis NICHT an: der Feldname ist bis heute nicht belegt. Bei einem echten Konto stand in acwrPercent 29, während die akute Last 503 betrug — das ist offensichtlich eine andere Grösse. Deshalb akzeptiert lib/garminMetrics.ts:300-301 nur noch Felder, die dem Namen nach ein Verhältnis sind, plus Plausibilitätsgrenze 0.2-3.0; bei den bekannten Konten bleibt loadRatio damit null und wird nirgends gerendert. Ausserdem wird der Fliesstext trainingStatusText (lib/garminMetrics.ts:288) gespeichert, aber nirgends gelesen — er stammt allerdings aus demselben Quellfeld wie der Status selbst.",
  },
  {
    id: "get_training_readiness",
    titel: "Trainingsbereitschaft",
    kategorie: "Trainingsstatus",
    bedeutung:
      "Ein Wert von 0 bis 100 dafür, wie belastbar der Körper heute ist — aus Schlaf, Erholungszeit, HRV und Belastung der Vortage. Sagt zusammen mit der Erholungszeit, ob heute eine harte Einheit sinnvoll ist oder besser locker gelaufen wird.",
    pfad: "/metrics-service/metrics/trainingreadiness/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts fetchGarminSnapshot -> garmin_metrics.payload; Coach-Kontext ueber renderGarminAktuell (fluechtiger <jetzt>-Block, inkl. Garmins eigener Begruendung); Live-Kategorie readiness; Oberflaeche components/GarminPanel.tsx",
    luecke:
      "Score, Stufe, Erholungszeit UND Garmins Begruendung (readinessFeedback) erreichen den Coach jetzt. Sie stehen bewusst im fluechtigen Teil hinter allen Cache-Breakpoints: die Erholungszeit zaehlt herunter, im gecachten Prefix wuerde sie den gesamten Kontext bei jeder neuen Minute entwerten.",
  },
  {
    id: "get_morning_training_readiness",
    titel: "Trainingsbereitschaft direkt nach dem Aufwachen",
    kategorie: "Trainingsstatus",
    bedeutung:
      "Derselbe Wert, aber gezielt der Stand aus Garmins Morgenbericht — bevor Tagesstress und Bewegung ihn wieder verändern. Für eine Morgennachricht ist das der aussagekräftigere Zeitpunkt.",
    pfad: "/metrics-service/metrics/trainingreadiness/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn:
      "Identischer Endpunkt wie get_training_readiness — das MCP-Tool ruft dieselbe Bibliotheksmethode auf und filtert nur clientseitig (gc.py:1811). Bei uns: lib/garminMetrics.ts fetchGarminSnapshot -> garmin_metrics.payload; Coach-Kontext (Jetzt-Block); Live-Kategorie readiness; Oberfläche components/GarminPanel.tsx",
    luecke: null,
  },
  {
    id: "get_race_predictions",
    titel: "Wettkampfprognosen",
    kategorie: "Trainingsstatus",
    bedeutung:
      "Garmins geschätzte Zeiten für 5 km, 10 km, Halbmarathon und Marathon auf Basis der aktuellen Form. Nützlich als Realitätsabgleich für eine Zielzeit und zur Ableitung von Wettkampf-Tempi.",
    pfad: "/metrics-service/metrics/racepredictions/latest/{displayName}",
    http: "GET",
    parameter: ["displayName"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts:357-362 -> garmin_metrics.payload; Coach-Kontext lib/garminMetrics.ts:505-516; Live-Kategorie race_predictions; Oberfläche components/GarminPanel.tsx",
    luecke: null,
  },
  {
    id: "get_race_predictions_history",
    titel: "Verlauf der Wettkampfprognosen",
    kategorie: "Trainingsstatus",
    bedeutung:
      "Wie sich die prognostizierten Zeiten über Wochen entwickelt haben. Die eigentlich interessante Grösse: nicht der heutige Wert, sondern ob es in die richtige Richtung geht.",
    pfad: "/metrics-service/metrics/racepredictions/daily/{displayName}?fromCalendarDate={startdate}&toCalendarDate={enddate}",
    http: "GET",
    parameter: ["displayName", "startdate", "enddate"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts ladePrognoseVerlaufNach -> garmin_metrics (einmalig bis 365 Tage rueckwaerts, danach taeglich aus get_race_predictions; Stand in connections.meta.prognoseVerlauf); Verlauf auf /analytics (lib/prognoseVerlauf.ts, components/analytics/klartext/PrognoseVerlauf.tsx). Im MCP-Server existiert die Abfrage nicht (nur im JSON-Abzug) — der Endpunkt stammt aus der Python-Bibliothek garminconnect (get_race_predictions mit startdate/enddate/_type).",
    luecke: null,
  },
  {
    id: "get_lactate_threshold",
    titel: "Laktatschwelle (Puls und Tempo)",
    kategorie: "Trainingsstatus",
    bedeutung:
      "Der Punkt, ab dem der Körper mehr Laktat bildet als er abbaut — als Herzfrequenz und als Tempo. Die wichtigste einzelne Zahl für die Zoneneinteilung: alle Trainingsbereiche werden daraus abgeleitet.",
    // Achtung: der vom MCP genutzte Zweig (latest=True) feuert ZWEI Requests
    // (gc.py:1420-1433) — zusätzlich zum hier genannten Pfad noch
    // /biometric-service/biometric/powerToWeight/latest/{today}?sport=Running
    // für die Schwellenleistung in Watt.
    pfad: "/biometric-service/biometric/latestLactateThreshold",
    http: "GET",
    parameter: ["latest", "start_date", "end_date", "aggregation"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts:368-373 -> garmin_metrics.payload und athlete_profiles.performance_settings (lthrRun, thresholdPaceMinPerKm, lib/garminMetrics.ts:660); Coach-Kontext lib/garminMetrics.ts:519-520 und lib/coach.ts:728; Live-Kategorie thresholds; Oberfläche components/GarminPanel.tsx:133-134",
    luecke:
      "Zwei Lücken. (1) Der zweite Endpunkt derselben Abfrage fehlt uns komplett: /biometric-service/biometric/powerToWeight/latest/{today}?sport=Running liefert die LAUF-Schwellenleistung in Watt (gc.py:1423). Das ist der einzige belegte Weg zu Watt-Werten fürs Laufen — an mehreren anderen Stellen dieses Katalogs steht, uns fehlten Leistungsdaten. (2) Nur der aktuellste Wert: die Zeitreihen-Variante über einen Zeitraum rufen wir nicht ab — ein Verlauf der Schwelle über die Saison wäre der beste Fortschrittsnachweis.",
  },
  {
    id: "get_endurance_score",
    titel: "Ausdauer-Score",
    kategorie: "Trainingsstatus",
    bedeutung:
      "Garmins Mass für die Grundlagenausdauer aus dem Trainingsvolumen der letzten Wochen. Steigt langsam mit stetigem Umfang und fällt bei Trainingspausen — ein guter Indikator dafür, ob die Basis wirklich wächst.",
    pfad: "/metrics-service/metrics/endurancescore?calendarDate={startdate}",
    http: "GET",
    parameter: ["startdate", "enddate"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts:383-385 -> garmin_metrics.payload; Coach-Kontext lib/garminMetrics.ts:477; Live-Kategorie training_status; Oberfläche components/GarminPanel.tsx:139",
    luecke: "Nur der Tageswert; die Wochen-Statistik-Variante (stats-Pfad) nutzen wir nicht.",
  },
  {
    id: "get_hill_score",
    titel: "Berg-Score",
    kategorie: "Trainingsstatus",
    bedeutung:
      "Wie gut jemand am Berg zurechtkommt, aus Kraftausdauer und Steigungsleistung. Relevant für Trail- und Bergwettkämpfe und dafür, ob Bergtraining überhaupt wirkt.",
    pfad: "/metrics-service/metrics/hillscore?calendarDate={startdate}",
    http: "GET",
    parameter: ["startdate", "enddate"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts:388-390 -> garmin_metrics.payload; Coach-Kontext lib/garminMetrics.ts:478; Live-Kategorie training_status; Oberfläche components/GarminPanel.tsx:140",
    luecke: "Nur der Tageswert, kein Verlauf.",
  },
  {
    id: "get_running_tolerance",
    titel: "Belastungsverträglichkeit beim Laufen",
    kategorie: "Trainingsstatus",
    bedeutung:
      "Wie viel Laufumfang der Körper aktuell verträgt, verglichen mit dem, was tatsächlich gelaufen wurde. Genau die Grösse, an der man einen zu schnellen Umfangsaufbau erkennt, bevor etwas weh tut.",
    pfad: "/metrics-service/metrics/runningtolerance/stats?startDate={startdate}&endDate={enddate}&aggregation={aggregation}",
    http: "GET",
    parameter: ["startdate", "enddate", "aggregation"],
    // "teilweise": abgerufen und gespeichert, aber bewusst NICHT angezeigt,
    // solange die Einheit nicht belegt ist. Siehe luecke.
    status: "teilweise",
    verwendetIn:
      "lib/garminMetrics.ts fetchGarminSnapshot (Tages-Schnappschuss, max. alle 20 Min) -> garmin_metrics.payload.runningToleranceKm / runningToleranceAktuellKm / runningToleranceRoh; sichtbar NUR auf /admin",
    luecke:
      "DIE EINHEIT IST NICHT BELEGT. Der Endpunkt ist undokumentiert und die Feldnamen sind geraten; frueher standen sogar last-benannte Kandidaten (optimalLoad, maxLoad, currentLoad) in der Liste, deren Treffer als 'km/Woche' gerendert worden waeren. Ein FALSCHER Treffer bleibt dabei unsichtbar, weil die ohneWert-Diagnose nur bei null Treffern anschlaegt. Deshalb: nur noch distanz-benannte Kandidaten, die tatsaechlichen Antwort-Schluessel werden IMMER in runningToleranceRoh festgehalten, und der Wert steht weder im Coach-Kontext noch auf /analytics. Sobald der richtige Feldname aus der /admin-Diagnose belegt ist, gehoert er in renderGarminAktuell (den fluechtigen Teil) — der gelaufene Wochenumfang aendert sich im Tagesverlauf und wuerde im gecachten Prefix den Cache entwerten.",
  },
  {
    id: "get_max_metrics",
    titel: "VO2max",
    kategorie: "Trainingsstatus",
    bedeutung:
      "Die maximale Sauerstoffaufnahme, getrennt für Laufen und Radfahren — das klassische Mass für die aerobe Leistungsfähigkeit. Bewegt sich langsam; ein Anstieg über Wochen ist ein echter Formfortschritt.",
    pfad: "/metrics-service/metrics/maxmet/daily/{cdate}/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts:323-334 (Lauf und Rad getrennt) -> garmin_metrics.payload; Coach-Kontext lib/garminMetrics.ts:474-475; Live-Kategorie training_status; Oberfläche components/GarminPanel.tsx",
    luecke: null,
  },
  {
    id: "get_fitnessage_data",
    titel: "Fitnessalter",
    kategorie: "Trainingsstatus",
    bedeutung:
      "Das körperliche Alter im Vergleich zum Kalenderalter, aus VO2max, Ruhepuls und Aktivität. Vor allem ein motivierender Gesamtblick, kein Steuerungswert fürs Training.",
    pfad: "/fitnessage-service/fitnessage/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts:345-351 -> garmin_metrics.payload; Coach-Kontext lib/garminMetrics.ts:476; Live-Kategorie training_status; Oberfläche components/GarminPanel.tsx:119",
    luecke:
      "Achtung, hier lag zweimal ein Fehler: zuerst wurde das KALENDERALTER ausgelesen (chronologicalAge stand in der Feldsuche vorne). Danach hiess es, beim ersten echten Konto rechne Garmin schlicht kein Fitnessalter — auch das war falsch: dieser Endpunkt fuehrt bei aelteren Uhren nur chronologicalAge + components, das echte Fitnessalter liegt dort in der TRAININGSSTATUS-Antwort (mostRecentVO2Max.generic.fitnessAge, dieselbe Antwort wie die VO2max). Seit dem 30.08. wird es von beiden Stellen gelesen; dieser Endpunkt ueberschreibt nur noch, wenn er selbst einen Wert traegt. Die components (Ruhepuls-, Aktivitaets-, BMI-Beitrag) bleiben bewusst ungenutzt: dort stehen die BEITRAEGE, kein Alter.",
  },
  {
    id: "get_cycling_ftp",
    titel: "FTP (Rad)",
    kategorie: "Trainingsstatus",
    bedeutung:
      "Die Leistung in Watt, die über etwa eine Stunde gehalten werden kann. Auf dem Rad die Bezugsgrösse für alle Trainingsbereiche — was die Laktatschwelle beim Laufen ist, ist die FTP beim Radfahren.",
    pfad: "/biometric-service/biometric/latestFunctionalThresholdPower/CYCLING",
    http: "GET",
    parameter: [],
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts:376-378 -> garmin_metrics.payload und athlete_profiles.performance_settings.ftpWatts (lib/garminMetrics.ts:659); Coach-Kontext lib/garminMetrics.ts:521 und lib/coach.ts:726; Live-Kategorie thresholds; Oberfläche components/GarminPanel.tsx:135",
    luecke: null,
  },
  {
    id: "get_personal_record",
    titel: "Persönliche Bestleistungen",
    kategorie: "Trainingsstatus",
    bedeutung:
      "Garmins Bestenliste: schnellster Kilometer, schnellste 5 km, längste Distanz, meiste Höhenmeter. Der ehrlichste Formvergleich, weil es echte Leistungen sind und keine Schätzung.",
    pfad: "/personalrecord-service/personalrecord/prs/{displayName}",
    http: "GET",
    parameter: ["displayName"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts fetchGarminSnapshot -> garmin_metrics.payload.bestleistungen (+ bestleistungenRoh fuer die Diagnose); Coach-Kontext (renderGarminSnapshot, nur die trainings-relevanten Rekorde); Live-Kategorie records (lib/liveGarminTool.ts); Oberfläche components/GarminPanel.tsx",
    luecke:
      "Die typeId-Zuordnung ist seit dem 30.08. an echten Rohwerten BELEGT und vom Athleten gegen die Garmin-App bestaetigt (REKORD_ARTEN in lib/garminMetrics.ts): die laengste Fahrt (typeId 8, 114'940 m) datierte exakt auf die an dem Tag gefahrene 114.94-km-Runde, die schnellsten 5 km (typeId 3) auf den Testlauf vom 17.08., die 20-Minuten-Leistung (typeId 10, 201 W) auf eine Fahrt mit NP 174/max 1'159 W bei FTP 200, die Hoehenmeter (typeId 9, 1'490) auf die Livigno-Bergausfahrt. Eine UNBEKANNTE typeId faellt weiterhin auf 'unbestaetigt' und wird als Rohwert gezeigt statt falsch formatiert (frueher erschienen 63'873 Meter als '17:44:33'). Schritte-Rekorde (12-15) stehen bewusst nur im Live-Werkzeug, nicht im Coach-Kontext — Motivation, keine Trainingssteuerung.",
  },
  {
    id: "get_progress_summary_between_dates",
    titel: "Fortschritt zwischen zwei Daten",
    kategorie: "Trainingsstatus",
    bedeutung:
      "Summen über einen Zeitraum: Gesamtdistanz, Gesamtdauer, Höhenmeter, wahlweise je Sportart. Der schnelle Blick auf 'was habe ich in diesem Block tatsächlich gemacht'.",
    pfad: "/fitnessstats-service/activity?startDate={startdate}&endDate={enddate}&aggregation=lifetime&groupByParentActivityType={bool}&metric={metric}",
    http: "GET",
    parameter: ["startdate", "enddate", "metric", "groupbyactivities"],
    status: "eingebunden",
    verwendetIn:
      "lib/liveGarminTool.ts progress() — Live-Kategorie `progress` (Default 28 Tage)",
    luecke:
      "Nur auf Nachfrage. Unsere eigene Auswertung (CTL/ATL/TSB, Wochensummen, /analytics) beantwortet dieselbe Frage aus den synchronisierten Einheiten — Garmins Version ist der Gegencheck, nicht die Grundlage.",
  },

  // ------------------------------------------------------------------
  // Schlaf
  // ------------------------------------------------------------------
  {
    id: "get_sleep",
    titel: "Schlaf eines Tages",
    kategorie: "Schlaf",
    bedeutung:
      "Schlafdauer, Phasen (Tief, Leicht, REM, Wach), Schlafscore und die Atmung während der Nacht. Die wichtigste Erholungsgrösse überhaupt — zu wenig Tiefschlaf über mehrere Nächte ist ein früheres Warnsignal als ein schlechtes Gefühl.",
    pfad: "/wellness-service/wellness/dailySleepData/{displayName}?date={cdate}&nonSleepBufferMinutes=60",
    http: "GET",
    parameter: ["date"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminConnect.ts:415 (Sync) und lib/garminSleep.ts:54 (Phasen) -> health_metrics.sleep_hours und .sleep_detail; Coach-Kontext lib/coach.ts:303-306; Live-Kategorie sleep",
    luecke:
      "Aus derselben Antwort werden ausserdem der Schlafstatus (AUTO_TENTATIVE, lib/garminConnect.ts:436) und das Nachtende (lib/garminConnect.ts:444) gelesen — die steuern die Morgennachricht (lib/engines/wake.ts:106-114), erscheinen aber in keinem Text. Einschlaf- und Aufwachzeit als Uhrzeit sowie Bewegungsdaten bleiben ungenutzt.",
  },
  {
    id: "get_sleep_data",
    titel: "Schlaf eines Tages (ausführliche Variante)",
    kategorie: "Schlaf",
    bedeutung:
      "Derselbe Wert wie get_sleep — im MCP nur ein zweiter Name für dieselbe Abfrage. Schlafdauer, Phasen, Score und Atmung für ein einzelnes Datum.",
    pfad: "/wellness-service/wellness/dailySleepData/{displayName}?date={cdate}&nonSleepBufferMinutes=60",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn: "Identischer Endpunkt wie get_sleep — siehe dort (lib/garminConnect.ts:415, lib/garminSleep.ts:54)",
    luecke: "Dieselben Lücken wie bei get_sleep — siehe dort.",
  },

  // ------------------------------------------------------------------
  // Erholung
  // ------------------------------------------------------------------
  // Die beiden folgenden Einträge stehen NICHT in garmin_mcp_tools.json, sind
  // aber echte @mcp.tool-Abfragen des Servers (server.py:743-746 und
  // server.py:881-884). Die JSON-Liste ist also keine vollständige Inventur —
  // hier nachgetragen, damit die Auswahlliste stimmt.
  {
    id: "get_rhr_day",
    titel: "Ruhepuls eines Tages (Garmins eigener Verlauf)",
    kategorie: "Erholung",
    bedeutung:
      "Garmins gerechneter Ruhepuls für ein Datum, über einen Von-Bis-Bereich abrufbar. Ein über Wochen steigender Ruhepuls ist neben der HRV das zweite verlässliche Frühwarnzeichen für Überlastung oder einen beginnenden Infekt.",
    pfad: "/userstats-service/wellness/daily/{displayName}?fromDate={cdate}&untilDate={cdate}&metricId=60",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn:
      "lib/liveGarminTool.ts, Kategorie resting_heart_rate MIT Parameter `days` — liefert dann Garmins Ruhepuls fuer einen ganzen Zeitraum in EINER Anfrage",
    luecke:
      "Damit ist die im Katalog beschriebene Luecke geschlossen: eine echte Ruhepuls-Baseline musste bisher aus einzelnen gespeicherten Tageswerten zusammengerechnet werden und reichte nur so weit zurueck, wie synchronisiert wurde. Ohne `days` bleibt es beim Tageswert aus der Tagesuebersicht.",
  },
  {
    id: "get_heart_rates",
    titel: "Herzfrequenzkurve eines Tages",
    kategorie: "Erholung",
    bedeutung:
      "Der Puls über den ganzen Tag samt Tagesminimum, -maximum und Ruhepuls. Zeigt, wie schnell der Puls nach einer harten Einheit wieder heruntergekommen ist — ein direktes Mass für die Erholung nach dem Training.",
    pfad: "/wellness-service/wellness/dailyHeartRate/{displayName}?date={cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn:
      "lib/liveGarminTool.ts dayDetail() — Live-Kategorie `day_detail` (Ruhepuls, Tagesminimum, Tagesmaximum)",
    luecke:
      "Die Minuten-Zeitreihe wird bewusst nicht gespeichert: sie ist gross, aendert sich nie mehr und beantwortet fuer sich genommen keine Trainingsfrage. Der Ruhepuls des Tages kommt ohnehin aus der Tagesuebersicht in health_metrics.",
  },
  {
    id: "get_hrv",
    titel: "Herzratenvariabilität der letzten Nacht",
    kategorie: "Erholung",
    bedeutung:
      "Die Schwankung zwischen zwei Herzschlägen im Schlaf — je höher, desto erholter ist das Nervensystem. Fällt sie mehrere Nächte deutlich unter die eigene Norm, ist das eines der zuverlässigsten Frühwarnzeichen für Überlastung.",
    pfad: "/hrv-service/hrv/{cdate}",
    http: "GET",
    parameter: ["date"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminConnect.ts:510-514 -> health_metrics.hrv; Coach-Kontext lib/coach.ts:560; Überlastungsprüfung lib/overload.ts; Live-Kategorie hrv",
    luecke:
      "Nur lastNightAvg und weeklyAvg. Garmins eigener HRV-STATUS (ausgeglichen / unausgeglichen / schlecht) und der persönliche Normbereich aus derselben Antwort bleiben ungenutzt — wir rechnen die Baseline stattdessen selbst über 60 Tage.",
  },
  {
    id: "get_hrv_data",
    titel: "Herzratenvariabilität (ausführliche Variante)",
    kategorie: "Erholung",
    bedeutung:
      "Derselbe Wert wie get_hrv, im MCP nur ein zweiter Name. Enthält zusätzlich die Einzelmessungen der Nacht statt nur des Mittelwerts.",
    pfad: "/hrv-service/hrv/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn: "Identischer Endpunkt wie get_hrv — siehe dort (lib/garminConnect.ts:510-514)",
    luecke: "Die Einzelmessungen (hrvReadings) und der Baseline-Bereich werden verworfen.",
  },
  {
    id: "get_stress",
    titel: "Stress über den Tag",
    kategorie: "Erholung",
    bedeutung:
      "Garmins Stresswert aus der Herzratenvariabilität im Tagesverlauf. Hoher Dauerstress bei normalem Training zeigt, dass die Belastung ausserhalb des Sports liegt — Arbeit, zu wenig Schlaf, Krankheit im Anmarsch.",
    pfad: "/wellness-service/wellness/dailyStress/{cdate}",
    http: "GET",
    parameter: ["date"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts fetchGarminSnapshot (Tages-Schnappschuss, max. alle 20 Min) -> garmin_metrics.payload.averageStress; Live-Kategorie stress; Oberflaeche components/GarminPanel.tsx",
    luecke:
      "Nur der Tagesdurchschnitt wird gespeichert. Im Chat-Kontext faellt er weg (Tageszaehler-Gruppe) — er waechst ueber den Tag und wuerde den Prompt-Cache bei jeder Nachricht entwerten. Der Wochentrend kommt stattdessen aus get_weekly_stress.",
  },
  {
    id: "get_stress_data",
    titel: "Stressdaten (ausführliche Variante)",
    kategorie: "Erholung",
    bedeutung:
      "Derselbe Endpunkt wie get_stress, im MCP nur ein zweiter Name. Stressverlauf und Tages-Durchschnitt für ein Datum.",
    pfad: "/wellness-service/wellness/dailyStress/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "teilweise",
    verwendetIn: "Identischer Endpunkt wie get_stress — siehe dort",
    luecke:
      "Die Minuten-Serie erreicht den Coach nur ueber die Live-Kategorie stress, sie wird nicht gespeichert. Fuer die Ueberlastungspruefung reicht der Tagesdurchschnitt plus der Wochentrend aus dem Wochenblock.",
  },
  {
    id: "get_all_day_stress",
    titel: "Ganztages-Stress",
    kategorie: "Erholung",
    bedeutung:
      "Dieselbe Ganztages-Auswertung; im MCP der dritte Name für denselben Endpunkt. Enthält neben Stress auch die Ruhe-Anteile des Tages.",
    pfad: "/wellness-service/wellness/dailyStress/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "teilweise",
    verwendetIn: "Identischer Endpunkt wie get_stress — siehe dort",
    luecke:
      "Wie get_stress_data: nur live abrufbar, nicht gespeichert. Der fuer die Steuerung relevante Teil (Tagesschnitt, Wochentrend) liegt in garmin_metrics.",
  },
  {
    id: "get_weekly_stress",
    titel: "Stress über mehrere Wochen",
    kategorie: "Erholung",
    bedeutung:
      "Wochenmittelwerte des Stresslevels. Erst im Wochenvergleich erkennt man, ob eine harte Phase auch neben dem Sport Spuren hinterlässt.",
    pfad: "/usersummary-service/stats/stress/weekly/{end}/{weeks}",
    http: "GET",
    parameter: ["end", "weeks"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminWeekly.ts fetchGarminWeekly (Wochenblock, max. 1x taeglich) -> garmin_metrics.payload.wochenblock -> wochenblock.stressWochen (4 Wochen in EINER Anfrage)",
    luecke:
      "Im Chat-Kontext nicht gerendert — ein Stress-Wochentrend ist ein Hintergrundwert, keine Zahl, die in jeder Nachricht mitgehen muss. Sichtbar auf /admin, abrufbar ueber die Diagnose.",
  },
  {
    id: "get_body_battery",
    titel: "Body Battery",
    kategorie: "Erholung",
    bedeutung:
      "Der Energiehaushalt von 0 bis 100, der sich im Schlaf auflädt und durch Belastung und Stress entleert. Ein niedriger Morgenwert trotz langer Nacht heisst: die Nacht war nicht erholsam.",
    pfad: "/wellness-service/wellness/bodyBattery/reports/daily?startDate={startdate}&endDate={enddate}",
    http: "GET",
    parameter: ["days"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminConnect.ts:455-466 -> health_metrics.body_battery; Coach-Kontext lib/coach.ts:560; Tagesform-Rechnung lib/readiness.ts; Live-Kategorie body_battery",
    luecke:
      "Nur der LETZTE Wert des Tages wird gespeichert. Tagesmaximum (also wie voll der Akku morgens war), Verlauf und Ladephasen fallen weg — dabei ist der Morgenwert der aussagekräftigere.",
  },
  {
    id: "get_body_battery_events",
    titel: "Body-Battery-Ereignisse",
    kategorie: "Erholung",
    bedeutung:
      "Die einzelnen Ereignisse, die den Akku geladen oder entleert haben: Schlaf, Trainings, Nickerchen, Stressphasen. Beantwortet die Frage, WOFUER die Energie an einem Tag draufgegangen ist.",
    pfad: "/wellness-service/wellness/bodyBattery/events/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn:
      "lib/liveGarminTool.ts dayDetail() — Live-Kategorie `day_detail`",
    luecke:
      "Nur auf Nachfrage. Der Body-Battery-Stand selbst wird taeglich gespeichert (health_metrics.bodyBattery); die einzelnen Ereignisse erklaeren ihn, ohne den Wert zu aendern.",
  },
  {
    id: "get_respiration_data",
    titel: "Atemfrequenz",
    kategorie: "Erholung",
    bedeutung:
      "Atemzüge pro Minute, vor allem nachts. Eine erhöhte Ruheatmung über mehrere Nächte gehört zu den frühesten Anzeichen für einen beginnenden Infekt.",
    pfad: "/wellness-service/wellness/daily/respiration/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts fetchGarminSnapshot (Tages-Schnappschuss, max. alle 20 Min) -> garmin_metrics.payload.respirationAvg; Coach-Kontext lib/garminMetrics.ts renderGarminSnapshot (stabiler Block, gerundet)",
    luecke:
      "Erreicht seit dem Ausbau auch den Chat-Coach — vorher stand der Wert in der Tageszaehler-Gruppe, die im Kompaktmodus komplett wegfaellt, und war damit nur bei der Plan-Erstellung sichtbar. Das war falsch einsortiert: eine erhoehte Atemfrequenz ist eine anerkannte Infekt-Fruehwarnung und damit ein GESPRAECHS-Wert. Gerendert wird nur der Tagesschnitt, nicht die Nacht-Kurve.",
  },
  {
    id: "get_spo2_data",
    titel: "Blutsauerstoff",
    kategorie: "Erholung",
    bedeutung:
      "Die Sauerstoffsättigung im Blut, meist nachts gemessen. Interessant bei Höhentraining und als Hinweis auf Atemaussetzer im Schlaf, wenn der Wert regelmässig einbricht.",
    pfad: "/wellness-service/wellness/daily/spo2/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts fetchGarminSnapshot (Tages-Schnappschuss, max. alle 20 Min) -> garmin_metrics.payload.spo2Avg; Coach-Kontext lib/garminMetrics.ts renderGarminSnapshot (stabiler Block, gerundet)",
    luecke:
      "Wie bei der Atemfrequenz: der Nachtdurchschnitt erreicht jetzt den Chat-Coach. Der Minuten-Verlauf und die Tiefstwerte bleiben ungenutzt — fuer Hoehentraining waeren sie interessant, fuer den Normalfall nicht.",
  },

  // ------------------------------------------------------------------
  // Tageswerte
  // ------------------------------------------------------------------
  {
    id: "get_steps_data",
    titel: "Schritte im Tagesverlauf",
    kategorie: "Tageswerte",
    bedeutung:
      "Die Schrittzahl aufgeschlüsselt über den Tag. Zeigt die Alltagsbewegung neben dem Training — ein Steh-Beruf und ein Büroberuf ergeben bei gleichem Trainingsplan sehr unterschiedliche Gesamtbelastung.",
    pfad: "/wellness-service/wellness/dailySummaryChart/{displayName}?date={cdate}",
    http: "GET",
    parameter: ["cdate"],
    // Gleiche Einstufung wie get_floors und get_intensity_minutes_data: der
    // eigene Endpunkt wird nicht gerufen, der Tageswert kommt aber aus dem
    // einen usersummary-Abruf. Deshalb "teilweise", nicht "offen".
    status: "teilweise",
    verwendetIn:
      "Tagessumme aus der Tagesübersicht (lib/garminMetrics.ts:400) -> garmin_metrics.payload.steps; Oberfläche components/GarminPanel.tsx:144 (/analytics, Dashboard)",
    luecke:
      "Nur die Tagessumme (aus der Tagesuebersicht); die Intraday-Serie wird nicht abgerufen. Der fuer die Alltagsbelastung entscheidende Teil kommt jetzt aus get_daily_steps: 14 Tage in EINER Anfrage im Wochenblock.",
  },
  {
    id: "get_daily_steps",
    titel: "Schritte über einen Zeitraum",
    kategorie: "Tageswerte",
    bedeutung:
      "Tagesschritte über mehrere Wochen. Ein guter Zusatzindikator für Erholungstage: wer am Ruhetag 18'000 Schritte läuft, ruht nicht wirklich.",
    pfad: "/usersummary-service/stats/steps/daily/{start}/{end}",
    http: "GET",
    parameter: ["start", "end"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminWeekly.ts fetchGarminWeekly (Wochenblock, max. 1x taeglich) -> garmin_metrics.payload.wochenblock -> wochenblock.schritte (14 Tage in EINER Anfrage)",
    luecke:
      "Im Chat-Kontext nicht gerendert. Die Alltagsbewegung ist ein Hintergrundwert fuer die Gesamtbelastung — sichtbar auf /admin, in den Prompt gehoert sie nicht.",
  },
  {
    id: "get_weekly_steps",
    titel: "Schritte je Woche",
    kategorie: "Tageswerte",
    bedeutung:
      "Wochensummen der Schritte. Der grobe Blick darauf, ob sich das Aktivitätsniveau ausserhalb des Trainings verändert hat.",
    pfad: "/usersummary-service/stats/steps/weekly/{end}/{weeks}",
    http: "GET",
    parameter: ["end", "weeks"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Redundant: get_daily_steps liefert 14 Tage in einer Anfrage, daraus sind Wochensummen ohne weiteren Abruf ableitbar.",
  },
  {
    id: "get_floors",
    titel: "Erklommene Stockwerke",
    kategorie: "Tageswerte",
    bedeutung:
      "Wie viele Etagen der Athlet an einem Tag hochgestiegen ist. Ein grober Hinweis auf Höhenmeter im Alltag — für die Trainingssteuerung eher nebensächlich.",
    pfad: "/wellness-service/wellness/floorsChartData/daily/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "verzichtet",
    verwendetIn:
      "Der Tageswert wird bereits aus der Tagesübersicht mitgespeichert: lib/garminMetrics.ts:401 -> garmin_metrics.payload.floors",
    luecke:
      "Bewusst nicht angezeigt: Stockwerke im Alltag sagen zur Trainingssteuerung nichts, was Hoehenmeter und Belastung nicht besser sagen. Der Tageswert faellt beim ohnehin noetigen Tagesuebersichts-Abruf nebenbei mit an (garmin_metrics.payload.floors) — ein eigener Endpunkt-Aufruf waere reine Rate-Limit-Verschwendung.",
  },
  {
    id: "get_intensity_minutes_data",
    titel: "Intensive Minuten",
    kategorie: "Tageswerte",
    bedeutung:
      "Minuten in moderater und kräftiger Intensität, wobei kräftige doppelt zählen. Entspricht der WHO-Empfehlung von 150 Minuten pro Woche — die Untergrenze für Gesundheit, nicht für Leistung.",
    pfad: "/wellness-service/wellness/daily/im/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts fetchGarminSnapshot (Tages-Schnappschuss, max. alle 20 Min) -> garmin_metrics.payload.intensityMinutes; Oberflaeche components/GarminPanel.tsx",
    luecke:
      "Nur die Tagessumme, kein Verlauf. Im Chat-Kontext faellt sie weg (Tageszaehler) — sie waechst ueber den Tag und wuerde den Prompt-Cache entwerten. Garmins Doppelzaehlung kraeftiger Minuten ist beruecksichtigt.",
  },
  {
    id: "get_weekly_intensity_minutes",
    titel: "Intensive Minuten je Woche inklusive Ziel",
    kategorie: "Tageswerte",
    bedeutung:
      "Die Wochensumme intensiver Minuten samt dem in Garmin hinterlegten Wochenziel. Erst der Vergleich mit dem Ziel macht die Zahl brauchbar.",
    pfad: "/usersummary-service/stats/im/weekly/{start}/{end}",
    http: "GET",
    parameter: ["start", "end"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Redundant: der Tageswert kommt bereits aus der Tagesuebersicht, und die Wochenleistung rechnen wir aus den synchronisierten Einheiten selbst (Wochensummen, CTL/ATL).",
  },
  {
    id: "get_all_day_events",
    titel: "Automatisch erkannte Bewegung",
    kategorie: "Tageswerte",
    bedeutung:
      "Bewegungen, die die Uhr selbst erkannt hat, ohne dass eine Aufzeichnung gestartet wurde — der Spaziergang, die Velofahrt zur Arbeit. Genau die Belastung, die sonst in keiner Trainingsbilanz auftaucht.",
    pfad: "/wellness-service/wellness/dailyEvents?calendarDate={cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn:
      "lib/liveGarminTool.ts dayDetail() — Live-Kategorie `day_detail`",
    luecke:
      "Nur auf Nachfrage und nur als Anzahl. Die einzelnen Ereignisse einzeln auszuwerten waere ohne belegte Feldbedeutungen Raten.",
  },
  {
    id: "get_user_summary",
    titel: "Tagesübersicht",
    kategorie: "Tageswerte",
    bedeutung:
      "Die gebündelten Tageszahlen: Ruhepuls, Schritte, Kalorien, intensive Minuten, Stress, Etagen. Der Ruhepuls daraus ist Garmins eigener, sauber gerechneter Wert — und damit deutlich verlässlicher als jede Näherung.",
    pfad: "/usersummary-service/usersummary/daily/{displayName}?calendarDate={cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts:396-413 -> garmin_metrics.payload; Garmins Ruhepuls überschreibt unsere Näherung (lib/garminConnect.ts:555-559) und landet in health_metrics.resting_hr; Coach-Kontext lib/coach.ts:560",
    luecke:
      "Kalorienverbrauch und aktive Minuten werden nicht gelesen. Schritte, Intensitätsminuten und Stress aus derselben Antwort erreichen den Chat-Coach nicht (nur die Plan-Erstellung und die Oberfläche). Die ETAGEN erreichen gar niemanden: snap.floors wird bei lib/garminMetrics.ts:401 geschrieben und hat im ganzen Repo keinen einzigen Leser — auch nicht in der Plan-Erstellung (siehe get_floors).",
  },
  {
    id: "get_stats",
    titel: "Tagesübersicht (Kompatibilitätsname)",
    kategorie: "Tageswerte",
    bedeutung:
      "Derselbe Wert wie get_user_summary — in der Bibliothek nur ein alter Zweitname. Ruhepuls, Schritte, Kalorien und Stress eines Tages.",
    pfad: "/usersummary-service/usersummary/daily/{displayName}?calendarDate={cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn: "Identischer Endpunkt wie get_user_summary — siehe dort (lib/garminMetrics.ts:396-413)",
    luecke:
      "Dieselbe Lücke wie bei get_user_summary: Kalorienverbrauch und aktive Minuten ungelesen, Schritte/Intensitätsminuten/Stress nicht im Chat-Kontext, Etagen ohne jeden Leser.",
  },
  {
    id: "get_stats_and_body",
    titel: "Tageswerte plus Körperdaten",
    kategorie: "Tageswerte",
    bedeutung:
      "Die Tagesübersicht zusammen mit Gewicht und Körperzusammensetzung. Praktisch, weil Ernährungsbedarf und Belastung beide vom Körpergewicht abhängen.",
    pfad: null,
    http: "GET",
    parameter: ["cdate"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Kein eigener Pfad — die Bibliothek kombiniert zwei Aufrufe, die wir beide einzeln machen: den Tagesteil ueber get_user_summary, das Gewicht ueber get_daily_weigh_ins. Ein kombinierter Abruf braechte keinen zusaetzlichen Wert.",
  },

  // ------------------------------------------------------------------
  // Körper & Ernährung
  // ------------------------------------------------------------------
  {
    id: "get_body_composition",
    titel: "Körperzusammensetzung",
    kategorie: "Körper & Ernährung",
    bedeutung:
      "Gewicht, Körperfettanteil, Muskelmasse und Wasseranteil über einen Zeitraum. Für die Trainingssteuerung ist vor allem das Gewicht zentral — daran hängen Kalorienbedarf, Kohlenhydratmenge pro Kilo und das RED-S-Screening.",
    pfad: "/weight-service/weight/dateRange?startDate={startdate}&endDate={enddate}",
    http: "GET",
    parameter: ["startdate", "enddate"],
    status: "teilweise",
    verwendetIn:
      "Das GEWICHT holen wir ueber den Schwesterendpunkt get_daily_weigh_ins (lib/garminMetrics.ts fetchGarminSnapshot (Tages-Schnappschuss, max. alle 20 Min)) und den 30-Tage-Trend ueber get_weigh_ins (lib/garminWeekly.ts fetchGarminWeekly (Wochenblock, max. 1x taeglich) -> garmin_metrics.payload.wochenblock) — dieser Endpunkt selbst wird nicht gerufen.",
    luecke:
      "Die eigentliche Luecke ist geschlossen: health_metrics.weight_kg wird jetzt aus Garmin befuellt (lib/garminConnect.ts syncGarminForUser uebernimmt snapshot.weightKg), damit stimmen Kalorienbedarf, g/kg-Richtwerte und RED-S-Screening. Koerperfett, Muskelmasse und Wasseranteil bleiben ungenutzt — dafuer braucht es eine Koerperanalyse-Waage, die die wenigsten haben.",
  },
  {
    id: "add_body_composition",
    titel: "Körperzusammensetzung eintragen",
    kategorie: "Körper & Ernährung",
    bedeutung:
      "Trägt eine Messung von Gewicht, Fettanteil und Muskelmasse nach, etwa von einer Waage ohne Garmin-Anbindung.",
    pfad: "/upload-service/upload",
    http: "POST",
    parameter: ["timestamp", "weight", "percent_fat", "percent_hydration", "muscle_mass", "bmi"],
    status: "mutierend",
    verwendetIn: null,
    luecke: null,
  },
  {
    id: "get_weigh_ins",
    titel: "Gewichtsmessungen eines Zeitraums",
    kategorie: "Körper & Ernährung",
    bedeutung:
      "Der Gewichtsverlauf über Wochen. Ein stetiger Rückgang in einer harten Trainingsphase ist ein Warnzeichen für zu wenig Energiezufuhr, nicht automatisch ein Erfolg.",
    pfad: "/weight-service/weight/range/{startdate}/{enddate}?includeAll=true",
    http: "GET",
    parameter: ["startdate", "enddate"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminWeekly.ts fetchGarminWeekly (Wochenblock, max. 1x taeglich) -> garmin_metrics.payload.wochenblock -> wochenblock.gewichtsTrend (30 Tage in EINER Anfrage)",
    luecke:
      "Der Trend liegt in der Datenbank, im Chat-Kontext steht nur das zuletzt bekannte Gewicht (lib/coach.ts gewichtsZeile). Ein schnell fallendes Gewicht ist ein RED-S-Warnzeichen — eine automatische Pruefung darauf gibt es noch nicht.",
  },
  {
    id: "get_daily_weigh_ins",
    titel: "Gewichtsmessungen eines Tages",
    kategorie: "Körper & Ernährung",
    bedeutung:
      "Alle Wägungen eines einzelnen Tages. Der einfachste Weg, das aktuelle Gewicht für die Bedarfsrechnung zu bekommen.",
    pfad: "/weight-service/weight/dayview/{cdate}?includeAll=true",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts fetchGarminSnapshot (Tages-Schnappschuss, max. alle 20 Min) -> garmin_metrics.payload.weightKg, von dort nach health_metrics.weight_kg (lib/garminConnect.ts syncGarminForUser); Coach-Kontext lib/coach.ts gewichtsZeile",
    luecke:
      "Schliesst die groesste Einzelluecke im Koerperbereich: die Spalte health_metrics.weight_kg existierte seit Langem und wurde gerendert, aber von Garmin nie befuellt — deshalb behaupteten alle Ernaehrungs-Prompts, das Gewicht sei unbekannt. Plausibilitaetsgrenze 20-400 kg gegen Einheiten-Verwechslungen (Garmin liefert Gramm).",
  },
  {
    id: "add_weigh_in",
    titel: "Gewicht eintragen",
    kategorie: "Körper & Ernährung",
    bedeutung: "Trägt ein Gewicht in Garmin ein, etwa von einer analogen Waage.",
    pfad: "/weight-service/user-weight",
    http: "POST",
    parameter: ["weight", "unitKey", "timestamp"],
    status: "mutierend",
    verwendetIn:
      "Gegenstück bei uns: das Coach-Werkzeug log_health_metric (lib/healthLogTool.ts) schreibt in UNSERE Datenbank, nicht nach Garmin.",
    luecke: null,
  },
  {
    id: "add_weigh_in_with_timestamps",
    titel: "Gewicht mit Zeitstempel eintragen",
    kategorie: "Körper & Ernährung",
    bedeutung: "Wie add_weigh_in, aber mit ausdrücklichem Datum und Uhrzeit — zum Nachtragen älterer Messungen.",
    pfad: "/weight-service/user-weight",
    http: "POST",
    parameter: ["weight", "unitKey", "dateTimestamp", "gmtTimestamp"],
    status: "mutierend",
    verwendetIn: null,
    luecke: null,
  },
  {
    id: "delete_weigh_in",
    titel: "Einzelne Gewichtsmessung löschen",
    kategorie: "Körper & Ernährung",
    bedeutung: "Entfernt eine einzelne, offensichtlich falsche Wägung, die den Verlauf verzerrt.",
    pfad: "/weight-service/weight/{cdate}/byversion/{weight_pk}",
    http: "DELETE",
    parameter: ["weight_pk", "cdate"],
    status: "mutierend",
    verwendetIn: null,
    luecke: null,
  },
  {
    id: "delete_weigh_ins",
    titel: "Alle Gewichtsmessungen eines Tages löschen",
    kategorie: "Körper & Ernährung",
    bedeutung:
      "Entfernt sämtliche Wägungen eines Tages auf einmal. Nötig, wenn eine Waage einen ganzen Tag lang Unsinn gemeldet hat und der Gewichtsverlauf sonst dauerhaft verzerrt bleibt.",
    pfad: null,
    http: "DELETE",
    parameter: ["cdate", "delete_all"],
    status: "mutierend",
    verwendetIn: null,
    luecke: "Kein eigener Pfad — die Bibliothek liest erst den Tag und löscht dann Eintrag für Eintrag.",
  },
  {
    id: "get_blood_pressure",
    titel: "Blutdruckmessungen",
    kategorie: "Körper & Ernährung",
    bedeutung:
      "Systolischer und diastolischer Druck über einen Zeitraum. Medizinisch relevant, für die Trainingssteuerung aber nur am Rande — hoher Ruheblutdruck kann auf Übertraining oder eine Erkrankung hinweisen.",
    pfad: "/bloodpressure-service/bloodpressure/range/{startdate}/{enddate}?includeAll=true",
    http: "GET",
    parameter: ["startdate", "enddate"],
    status: "eingebunden",
    verwendetIn:
      "lib/liveGarminTool.ts bloodPressure() — Live-Kategorie `blood_pressure`",
    luecke:
      "Nur auf Nachfrage: Blutdruck misst man mit einem separaten Geraet, die allerwenigsten Athleten haben dort Werte. Ein taeglicher Abruf waere fast immer leer und trotzdem eine Anfrage.",
  },
  {
    id: "set_blood_pressure",
    titel: "Blutdruck eintragen",
    kategorie: "Körper & Ernährung",
    bedeutung: "Trägt eine Blutdruckmessung samt Puls und Notiz in Garmin ein.",
    pfad: "/bloodpressure-service/bloodpressure",
    http: "POST",
    parameter: ["systolic", "diastolic", "pulse", "timestamp", "notes"],
    status: "mutierend",
    verwendetIn: null,
    luecke: null,
  },
  {
    id: "delete_blood_pressure",
    titel: "Blutdruckmessung löschen",
    kategorie: "Körper & Ernährung",
    bedeutung:
      "Entfernt eine Blutdruckmessung wieder, etwa einen offensichtlichen Fehlwert. Ohne Bereinigung verzerrt eine einzelne Fehlmessung den ganzen Verlauf.",
    pfad: "/bloodpressure-service/bloodpressure/{cdate}/{version}",
    http: "DELETE",
    parameter: ["version", "cdate"],
    status: "mutierend",
    verwendetIn: null,
    luecke: null,
  },
  {
    id: "get_hydration_data",
    titel: "Trinkmenge eines Tages",
    kategorie: "Körper & Ernährung",
    bedeutung:
      "Wie viel an einem Tag getrunken wurde, gegen das hinterlegte Ziel. Zu wenig Flüssigkeit erklärt erhöhten Puls bei normalem Tempo und schlechte Erholung — besonders an heissen Tagen und nach langen Einheiten.",
    pfad: "/usersummary-service/usersummary/hydration/daily/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    // War "teilweise", solange die Tageszaehler im Kompaktmodus ganz
    // wegfielen. Seit sie im FLUECHTIGEN Block stehen (renderGarminAktuell,
    // hinter allen Cache-Grenzen), erreicht die Trinkmenge auch den
    // Chat-Coach — sie war nie weg, sie stand nur an der falschen Stelle.
    status: "eingebunden",
    verwendetIn:
      "lib/garminMetrics.ts fetchGarminSnapshot (Tages-Schnappschuss, max. alle 20 Min) -> garmin_metrics.payload.hydrationMl / hydrationZielMl; Coach-Kontext lib/garminMetrics.ts renderGarminSnapshot (Tageszaehler-Gruppe, faellt im Chat weg); /analytics und /admin",
    luecke:
      "Erreicht den CHAT-Coach nicht. Die Trinkmenge waechst ueber den Tag und wuerde im gecachten Prefix bei jedem Schluck saemtliche Tokens davor entwerten — deshalb steht sie bewusst in der Tageszaehler-Gruppe, die im Kompaktmodus wegfaellt. Wer sie im Gespraech braucht, braucht dafuer eine eigene Live-Kategorie (bisher nicht gebaut, weil die Frage selten kommt).",
  },
  {
    id: "add_hydration_data",
    titel: "Trinkmenge eintragen",
    kategorie: "Körper & Ernährung",
    bedeutung:
      "Trägt getrunkene Milliliter in Garmin ein. Damit liesse sich nach einer langen Einheit die nachgeholte Flüssigkeit festhalten, an der die Erholung des Folgetags hängt.",
    pfad: "/usersummary-service/usersummary/hydration/log",
    http: "PUT",
    parameter: ["value_in_ml", "timestamp", "cdate"],
    status: "mutierend",
    verwendetIn: null,
    luecke: null,
  },
  {
    id: "get_lifestyle_logging_data",
    titel: "Lifestyle-Notizen",
    kategorie: "Körper & Ernährung",
    bedeutung:
      "Selbst erfasste Tagesnotizen in Garmin, etwa Alkohol, Koffein oder Befinden. Genau die subjektiven Angaben, die einen sonst unerklärlichen HRV-Einbruch erklären.",
    pfad: "/lifestylelogging-service/dailyLog/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn:
      "lib/liveGarminTool.ts nutritionLog() — Live-Kategorie `nutrition_log`",
    luecke:
      "Nur als Hinweis, ob ueberhaupt etwas protokolliert ist. Die Feldbedeutungen sind nicht belegt — sie zu deuten waere Raten.",
  },
  {
    id: "get_nutrition_daily_food_log",
    titel: "Ernährungstagebuch",
    kategorie: "Körper & Ernährung",
    bedeutung:
      "Die in Garmin bzw. einer verknüpften App erfassten Lebensmittel eines Tages. Wäre eine zweite Quelle für die Tagesbilanz neben unseren Foto- und Chat-Einträgen.",
    pfad: "/nutrition-service/food/logs/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn:
      "lib/liveGarminTool.ts nutritionLog() — Live-Kategorie `nutrition_log`",
    luecke:
      "Bewusst nur lesend und nur auf Nachfrage. Unsere Ernaehrungsbilanz (lib/nutritionStore.ts) speist sich aus Fotos, Chat und Cronometer; ein automatischer Abgleich waere eine zweite Wahrheit, die auseinanderlaufen kann.",
  },
  {
    id: "get_nutrition_daily_meals",
    titel: "Mahlzeiten eines Tages",
    kategorie: "Körper & Ernährung",
    bedeutung:
      "Die Mahlzeiten des Tages mit ihren Nährwerten, nach Frühstück, Mittag, Abend gegliedert. Der Zeitpunkt ist trainingsrelevant: dieselbe Kalorienmenge wirkt vor und nach einer Einheit völlig unterschiedlich.",
    pfad: "/nutrition-service/meals/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "eingebunden",
    verwendetIn:
      "lib/liveGarminTool.ts nutritionLog() — Live-Kategorie `nutrition_log`",
    luecke:
      "Wie der Food-Log: nur ein Blick hinueber, keine Quelle fuer unsere eigene Bilanz.",
  },
  {
    id: "get_nutrition_daily_settings",
    titel: "Ernährungsziele in Garmin",
    kategorie: "Körper & Ernährung",
    bedeutung:
      "Die in Garmin hinterlegten Tagesziele für Kalorien und Nährstoffe. Wäre ein Abgleich für die Ziele, die unser Coach selbst ableitet.",
    pfad: "/nutrition-service/settings/{cdate}",
    http: "GET",
    parameter: ["cdate"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Redundant: unsere Tagesziele leitet der Coach selbst aus Training, Plan und Framework ab (lib/nutritionStore.ts) — sie haengen am Trainingstag, nicht an einer in Garmin hinterlegten Konstante.",
  },

  // ------------------------------------------------------------------
  // Zyklus & Schwangerschaft
  // ------------------------------------------------------------------
  {
    id: "get_menstrual_data_for_date",
    titel: "Zyklusdaten eines Tages",
    kategorie: "Zyklus & Schwangerschaft",
    bedeutung:
      "Zyklusphase und Symptome für ein Datum. Sportlich durchaus relevant, weil Belastbarkeit und Erholung über den Zyklus schwanken — für den aktuellen Nutzerkreis dieser App aber ohne Bedeutung.",
    pfad: "/periodichealth-service/menstrualcycle/dayview/{fordate}",
    http: "GET",
    parameter: ["fordate"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Bewusst nicht eingebunden: besonders sensible Gesundheitsdaten ohne Bezug zu den Sportarten, die diese App abdeckt. Erst bauen, wenn eine Athletin es ausdruecklich will.",
  },
  {
    id: "get_menstrual_calendar_data",
    titel: "Zykluskalender",
    kategorie: "Zyklus & Schwangerschaft",
    bedeutung:
      "Der Zyklusverlauf über einen längeren Zeitraum. Bei entsprechender Zielgruppe die Grundlage, um harte Blocks in belastbare Phasen zu legen.",
    pfad: "/periodichealth-service/menstrualcycle/calendar/{startdate}/{enddate}",
    http: "GET",
    parameter: ["startdate", "enddate"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Wie get_menstrual_data_for_date: bewusst nicht eingebunden.",
  },
  {
    id: "get_pregnancy_summary",
    titel: "Schwangerschafts-Übersicht",
    kategorie: "Zyklus & Schwangerschaft",
    bedeutung:
      "Garmins Schwangerschafts-Modus mit angepassten Zielen und Grenzwerten. Für einen Ausdauer-Coach nur relevant, wenn er diese Zielgruppe ausdrücklich betreut.",
    pfad: "/periodichealth-service/menstrualcycle/pregnancysnapshot",
    http: "GET",
    parameter: [],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Bewusst nicht eingebunden: besonders sensible Gesundheitsdaten, fuer die es hier keinen Anwendungsfall gibt.",
  },

  // ------------------------------------------------------------------
  // Geräte & Ausrüstung
  // ------------------------------------------------------------------
  {
    id: "get_devices",
    titel: "Verbundene Geräte",
    kategorie: "Geräte & Ausrüstung",
    bedeutung:
      "Alle Uhren, Sensoren und Waagen des Kontos. Wichtig, um zu wissen, welche Messwerte überhaupt erwartet werden können — ein Gerät ohne HRV-Sensor liefert eben nie HRV.",
    pfad: "/device-service/deviceregistration/devices",
    http: "GET",
    parameter: [],
    status: "eingebunden",
    verwendetIn:
      "lib/garminWeekly.ts fetchGarminWeekly (Wochenblock, max. 1x taeglich) -> garmin_metrics.payload.wochenblock -> wochenblock.geraete",
    luecke:
      "Loest ein echtes Diagnoseproblem: bisher liess sich 'die Uhr misst das gar nicht' nicht von 'der Abruf ist fehlgeschlagen' unterscheiden — genau die Frage, die bei Hill Score, Endurance Score und HRV immer wieder aufkam. Sichtbar auf /admin, nicht im Coach-Kontext.",
  },
  {
    id: "get_primary_training_device",
    titel: "Haupt-Trainingsgerät",
    kategorie: "Geräte & Ausrüstung",
    bedeutung:
      "Welche Uhr Garmin als führend behandelt. Bei mehreren Geräten entscheidet das, welche Messwerte in die Auswertungen einfliessen.",
    pfad: "/web-gateway/device-info/primary-training-device",
    http: "GET",
    parameter: [],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Redundant zu get_device_last_used, das dieselbe Frage praktischer beantwortet (welche Uhr liefert die Daten). Bei einem Athleten mit einer Uhr — dem Normalfall — sagt beides dasselbe.",
  },
  {
    id: "get_device_last_used",
    titel: "Zuletzt genutztes Gerät",
    kategorie: "Geräte & Ausrüstung",
    bedeutung:
      "Welche Uhr zuletzt synchronisiert hat. Ein direkter Hinweis darauf, ob fehlende Daten am Gerät liegen — etwa weil die Uhr seit Tagen nicht synchronisiert wurde.",
    pfad: "/device-service/deviceservice/mylastused",
    http: "GET",
    parameter: [],
    status: "eingebunden",
    verwendetIn:
      "lib/garminWeekly.ts fetchGarminWeekly (Wochenblock, max. 1x taeglich) -> garmin_metrics.payload.wochenblock -> wochenblock.geraete (Feld zuletztGenutzt)",
    luecke:
      "Nur auf /admin sichtbar. Waere die Grundlage fuer einen Hinweis 'deine Uhr hat seit X Tagen nichts geliefert' — noch nicht gebaut.",
  },
  {
    id: "get_device_settings",
    titel: "Einstellungen eines Geräts",
    kategorie: "Geräte & Ausrüstung",
    bedeutung:
      "Die Konfiguration einer bestimmten Uhr, unter anderem die dort hinterlegten Herzfrequenzzonen. Wenn die Uhr andere Zonen kennt als unsere App, widersprechen sich Anzeige und Coach.",
    pfad: "/device-service/deviceservice/device-info/settings/{device_id}",
    http: "GET",
    parameter: ["device_id"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Geraete-Konfiguration ohne Trainingsaussage. Was wir davon brauchen (Zonen, Schwellenwerte), kommt aus dem Nutzerprofil und den Kennzahlen.",
  },
  {
    id: "get_device_solar_data",
    titel: "Solar-Ladedaten",
    kategorie: "Geräte & Ausrüstung",
    bedeutung:
      "Wie viel Sonnenenergie eine Solar-Uhr aufgenommen hat. Für das Training bedeutungslos, höchstens ein grober Hinweis auf Zeit im Freien.",
    pfad: "/web-gateway/solar/{device_id}/{startdate}/{enddate}?singleDayView={bool}",
    http: "GET",
    parameter: ["device_id", "startdate", "enddate"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Ladezustand der Solarzelle — kein Trainingswert.",
  },
  {
    id: "get_device_alarms",
    titel: "Weckzeiten der Geräte",
    kategorie: "Geräte & Ausrüstung",
    bedeutung:
      "Die auf den Uhren gestellten Alarme. Verrät die geplante Aufstehzeit — theoretisch nutzbar, um die Morgennachricht genauer zu legen.",
    pfad: null,
    http: "GET",
    parameter: [],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Weckzeiten auf der Uhr. Fuer die Aufwach-Erkennung nutzen wir das tatsaechliche Schlafende (health_metrics.sleep_end_at), nicht einen gestellten Wecker — der sagt nichts darueber, ob jemand wirklich aufgestanden ist.",
  },
  {
    id: "get_gear",
    titel: "Ausrüstung (Schuhe, Räder)",
    kategorie: "Geräte & Ausrüstung",
    bedeutung:
      "Alle hinterlegten Schuhe und Räder samt gelaufener Kilometer. Ein Schuh jenseits von 700 bis 900 km ist eine der häufigsten und am leichtesten vermeidbaren Verletzungsursachen.",
    pfad: "/gear-service/gear/filterGear?userProfilePk={userProfileNumber}",
    http: "GET",
    parameter: ["userProfileNumber"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminWeekly.ts fetchGarminWeekly (Wochenblock, max. 1x taeglich) -> garmin_metrics.payload.wochenblock -> wochenblock.schuhe",
    luecke:
      "Nur aktive Ausruestung und hoechstens drei Teile pro Durchlauf — ein Schrank voller ausgemusterter Schuhe darf das Anfragen-Kontingent nicht aufbrauchen.",
  },
  {
    id: "get_gear_defaults",
    titel: "Standard-Ausrüstung je Sportart",
    kategorie: "Geräte & Ausrüstung",
    bedeutung:
      "Welcher Schuh oder welches Rad standardmässig für welche Sportart gilt. Nötig, um die Kilometer richtig zuzuordnen, wenn nicht jede Einheit von Hand verknüpft wird.",
    pfad: "/gear-service/gear/user/{userProfileNumber}/activityTypes",
    http: "GET",
    parameter: ["userProfileNumber"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Welcher Schuh bei welcher Sportart voreingestellt ist — eine Bequemlichkeitseinstellung ohne Trainingsaussage.",
  },
  {
    id: "get_gear_stats",
    titel: "Kilometerstand eines Ausrüstungsteils",
    kategorie: "Geräte & Ausrüstung",
    bedeutung:
      "Wie viele Kilometer und Stunden ein bestimmter Schuh hinter sich hat. Die konkrete Zahl, an der sich entscheidet, ob ein Wechsel fällig ist.",
    pfad: "/gear-service/gear/stats/{gearUUID}",
    http: "GET",
    parameter: ["gearUUID"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminWeekly.ts fetchGarminWeekly (Wochenblock, max. 1x taeglich) -> wochenblock.schuhe (km/Stunden); Coach-Kontext lib/garminWeekly.ts renderSchuhWarnung, aber NUR ab 600 km (SCHUH_WARNSCHWELLE_KM)",
    luecke:
      "Bewusst nur als Warnung, nie als Dauerliste: ab rund 600 km verliert ein Laufschuh seine Daempfung und das Verletzungsrisiko steigt — DAS gehoert in den Prompt. Eine staendige Kilometerliste waere den Preis nicht wert.",
  },
  {
    id: "get_gear_activities",
    titel: "Einheiten mit einem bestimmten Schuh",
    kategorie: "Geräte & Ausrüstung",
    bedeutung:
      "Alle Einheiten, in denen ein bestimmter Schuh benutzt wurde. Damit liesse sich prüfen, ob Beschwerden mit einem bestimmten Modell zusammenfallen.",
    pfad: "/activitylist-service/activities/{gearUUID}/gear?start=0&limit={limit}",
    http: "GET",
    parameter: ["gearUUID", "limit"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Die Frage aus `bedeutung` — ob Beschwerden mit einem bestimmten Modell zusammenfallen — beantwortet keine unserer bestehenden Abfragen: get_gear_stats liefert nur den Kilometerstand, get_activity_gear nur den Schuh EINER Einheit. Trotzdem verzichtet, und zwar wegen des Rate-Limits: es waere eine eigene Anfrage PRO SCHUH fuer eine Auswertung, die in der Praxis selten gebraucht wird und die man aus den Einzel-Einheiten ohnehin zusammensetzen koennte. Bewusste Abwaegung, keine Redundanz.",
  },
  {
    id: "set_gear_default",
    titel: "Standard-Ausrüstung setzen",
    kategorie: "Geräte & Ausrüstung",
    bedeutung: "Legt fest, welcher Schuh oder welches Rad künftig automatisch einer Sportart zugeordnet wird.",
    pfad: "/gear-service/gear/{gearUUID}/activityType/{activityType}/default/true",
    http: "PUT",
    parameter: ["activityType", "gearUUID", "defaultGear"],
    status: "mutierend",
    verwendetIn: null,
    luecke:
      "Pfad und Verb gelten nur für defaultGear=true. Bei defaultGear=false ist es ein DELETE auf /gear-service/gear/{gearUUID}/activityType/{activityType} — also OHNE das Segment /default/true (gc.py:2516-2517). Das Tool exponiert diesen Schalter (server.py:1067). Für uns folgenlos, weil mutierende Abfragen nie aufgerufen werden.",
  },

  // ------------------------------------------------------------------
  // Workouts & Pläne
  // ------------------------------------------------------------------
  {
    id: "get_workouts",
    titel: "Gespeicherte Workouts",
    kategorie: "Workouts & Pläne",
    bedeutung:
      "Alle in Garmin abgelegten Trainingsvorlagen. Zeigt, was der Athlet dort bereits an Strukturen hat — und ob unsere eigenen Pushes sich mit Altbestand doppeln.",
    pfad: "/workout-service/workouts?start={start}&limit={limit}",
    http: "GET",
    parameter: ["start", "limit"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminWeekly.ts fetchGarminWeekly (Wochenblock, max. 1x taeglich) -> garmin_metrics.payload.wochenblock -> wochenblock.workoutBestand; zusaetzlich live ueber die Kategorie garmin_plan (lib/liveGarminTool.ts)",
    luecke:
      "Damit ist unser eigener Push-Bestand nachpruefbar: bisher wussten wir zwar, was wir gepusht haben (planned_workouts.garminWorkoutId), aber nicht, was tatsaechlich noch auf dem Konto liegt — Altlasten aus fehlgeschlagenen Aufraeumlaeufen waren unsichtbar.",
  },
  {
    id: "get_workout_by_id",
    titel: "Ein Workout im Detail",
    kategorie: "Workouts & Pläne",
    bedeutung:
      "Die genaue Schrittfolge eines Workouts mit Dauern und Zielbereichen. Damit liesse sich prüfen, ob ein gepushtes Training auf der Uhr wirklich so ankam wie gedacht.",
    pfad: "/workout-service/workout/{workout_id}",
    http: "GET",
    parameter: ["workout_id"],
    status: "eingebunden",
    verwendetIn:
      "lib/liveGarminTool.ts garminPlan() mit `objectId` — Live-Kategorie `garmin_plan`",
    luecke:
      "Nur auf Nachfrage. Die Uebersicht aus dem Wochenblock reicht fuer die Frage 'liegt da noch was rum'; die Schrittfolge einzeln braucht man selten.",
  },
  {
    id: "get_scheduled_workouts",
    titel: "Eingeplante Workouts eines Monats",
    kategorie: "Workouts & Pläne",
    bedeutung:
      "Was in Garmins Kalender für den Monat eingetragen ist. Läuft parallel ein Garmin-Trainingsplan oder hat der Athlet selbst etwas eingeplant, kollidiert das sonst unbemerkt mit unserem Plan.",
    pfad: "/calendar-service/year/{year}/month/{month-1}",
    http: "GET",
    parameter: ["year", "month"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminWeekly.ts fetchGarminWeekly (Wochenblock, max. 1x taeglich) -> garmin_metrics.payload.wochenblock -> wochenblock.geplanteWorkouts (Garmins Kalender)",
    luecke:
      "Wichtig fuer die Abstimmung: laeuft in Garmin parallel etwas anderes als unser Plan, sah der Coach das bisher nicht und plante dagegen an. Im Chat-Kontext steht es noch nicht — sichtbar auf /admin und ueber die Diagnose. Der Kalender-Endpunkt erwartet den Monat NULLBASIERT (Januar = 0).",
  },
  {
    id: "get_scheduled_workout_by_id",
    titel: "Ein eingeplantes Workout im Detail",
    kategorie: "Workouts & Pläne",
    bedeutung: "Details eines konkreten Kalendereintrags, inklusive Datum und zugrundeliegendem Workout.",
    pfad: "/workout-service/schedule/{scheduled_workout_id}",
    http: "GET",
    parameter: ["scheduled_workout_id"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Redundant: der Kalender-Abruf im Wochenblock liefert Datum, Titel und Sportart bereits mit — mehr braucht die Abstimmung nicht.",
  },
  {
    id: "get_training_plans",
    titel: "Verfügbare Trainingspläne",
    kategorie: "Workouts & Pläne",
    bedeutung:
      "Garmins eigene Trainingspläne, die der Athlet abonniert hat. Wenn parallel ein solcher Plan läuft, bekommt der Athlet zwei Meinungen zum selben Tag.",
    pfad: "/trainingplan-service/trainingplan/plans",
    http: "GET",
    parameter: [],
    status: "eingebunden",
    verwendetIn:
      "lib/garminWeekly.ts fetchGarminWeekly (Wochenblock, max. 1x taeglich) -> garmin_metrics.payload.wochenblock -> wochenblock.plaene",
    luecke:
      "Erkennt einen parallel laufenden Garmin-Trainingsplan. Automatisch reagiert der Coach darauf noch nicht — er koennte, sobald es im Kontext steht (heute nur /admin).",
  },
  {
    id: "get_training_plan_by_id",
    titel: "Trainingsplan im Detail",
    kategorie: "Workouts & Pläne",
    bedeutung:
      "Der Aufbau eines Garmin-Plans mit seinen Phasen. Wäre interessant, um einen bestehenden Plan zu übernehmen, statt ihn zu überschreiben.",
    pfad: "/trainingplan-service/trainingplan/phased/{plan_id}",
    http: "GET",
    parameter: ["plan_id"],
    status: "eingebunden",
    verwendetIn:
      "lib/liveGarminTool.ts garminPlan() mit `objectId` — Live-Kategorie `garmin_plan`",
    luecke:
      "Nur der Plan-Name wird gelesen. Die Phasenstruktur einzeln auszuwerten waere ohne belegte Feldnamen Raten — dafuer sind die Diagnose-Ausgaben da.",
  },
  {
    id: "get_adaptive_training_plan_by_id",
    titel: "Adaptiver Trainingsplan im Detail",
    kategorie: "Workouts & Pläne",
    bedeutung:
      "Garmins sich selbst anpassender Plan (Garmin Coach). Passt sich täglich an Readiness und Leistung an — direkte Konkurrenz zu unserer eigenen Planung.",
    pfad: "/trainingplan-service/trainingplan/fbt-adaptive/{plan_id}",
    http: "GET",
    parameter: ["plan_id"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Garmins adaptiver Plan ist ein konkurrierender Coach. Ihn auszulesen um dagegen zu planen loest nichts — die Erkennung ueber get_training_plans reicht, um den Athleten darauf anzusprechen.",
  },
  {
    id: "get_goals",
    titel: "Ziele in Garmin",
    kategorie: "Workouts & Pläne",
    bedeutung:
      "Die in Garmin hinterlegten Ziele, aktiv, künftig oder vergangen — etwa ein Distanzziel pro Woche oder ein Wettkampfdatum. Deckt sich inhaltlich mit unseren Wettkämpfen und Wochenzielen.",
    pfad: "/goal-service/goal/goals?status={status}&start={start}&limit={limit}&sortOrder=asc",
    http: "GET",
    parameter: ["status", "start", "limit"],
    status: "eingebunden",
    verwendetIn:
      "lib/garminWeekly.ts fetchGarminWeekly (Wochenblock, max. 1x taeglich) -> garmin_metrics.payload.wochenblock -> wochenblock.ziele",
    luecke:
      "Findet Wettkaempfe und Ziele, die nur in Garmin stehen. Automatisch uebernommen werden sie NICHT — ein Ziel in unsere races-Tabelle zu schreiben, ohne dass der Athlet es bestaetigt hat, waere eine Annahme mit Folgen fuer Tapering und Periodisierung. Der Coach kann danach fragen und manage_races nutzen.",
  },

  // ------------------------------------------------------------------
  // Workouts schreiben (alle mutierend)
  // ------------------------------------------------------------------
  {
    id: "create_easy_run",
    titel: "Lockeren Dauerlauf anlegen",
    kategorie: "Workouts schreiben",
    bedeutung:
      "Legt einen unstrukturierten Dauerlauf mit optionalem Puls- oder Tempoziel an und plant ihn ein. Der häufigste Einheitentyp überhaupt.",
    pfad: "/workout-service/workout",
    http: "POST",
    parameter: ["name", "duration_min", "target", "schedule_date"],
    status: "mutierend",
    verwendetIn:
      "Gegenstück bei uns: lib/garminWorkouts.ts:186-187 (anlegen und einplanen, SDK-intern), Schrittstruktur aus lib/watchStepGen.ts",
    luecke: null,
  },
  {
    id: "create_interval_workout",
    titel: "Intervall-Workout anlegen",
    kategorie: "Workouts schreiben",
    bedeutung:
      "Baut Einlaufen, N Wiederholungen aus Belastung und Trabpause, Auslaufen — und legt das Ganze auf ein Datum. Die Struktur, an der ein Athlet auf der Uhr tatsächlich entlanglaufen kann.",
    pfad: "/workout-service/workout",
    http: "POST",
    parameter: ["name", "repeats", "work", "recovery", "schedule_date"],
    status: "mutierend",
    verwendetIn: "Gegenstück bei uns: lib/garminWorkouts.ts (Wiederholungsblöcke aus lib/watchStepSchema.ts)",
    luecke: null,
  },
  {
    id: "create_custom_workout",
    titel: "Freies Workout anlegen",
    kategorie: "Workouts schreiben",
    bedeutung:
      "Völlig freie Schrittfolge — Pyramiden, Fahrtspiel, Tempowechsel. Für alles, was sich nicht in das Intervall-Schema pressen lässt.",
    pfad: "/workout-service/workout",
    http: "POST",
    parameter: ["name", "steps", "schedule_date"],
    status: "mutierend",
    verwendetIn:
      "Gegenstück bei uns: lib/garminWorkouts.ts:buildCreateWorkoutInput, unterstützt 13 Sportarten und eine Verschachtelungsebene",
    luecke: null,
  },
  {
    id: "delete_workout",
    titel: "Workout löschen",
    kategorie: "Workouts schreiben",
    bedeutung:
      "Entfernt eine Trainingsvorlage aus Garmin. Nötig beim Umplanen, damit auf der Uhr nicht die alte Einheit stehenbleibt.",
    pfad: "/workout-service/workout/{workout_id}",
    http: "DELETE",
    parameter: ["workout_id"],
    status: "mutierend",
    verwendetIn: "Gegenstück bei uns: lib/garminWorkouts.ts:335-336 (removeWorkoutFromWatch, SDK-intern)",
    luecke: null,
  },
  {
    id: "schedule_existing_workout",
    titel: "Bestehendes Workout einplanen",
    kategorie: "Workouts schreiben",
    bedeutung:
      "Legt eine bereits vorhandene Vorlage auf ein Datum. Spart das Neuanlegen, wenn dieselbe Einheit mehrfach vorkommt.",
    pfad: "/workout-service/schedule/{workout_id}",
    http: "POST",
    parameter: ["workout_id", "date"],
    status: "mutierend",
    verwendetIn: "Gegenstück bei uns: lib/garminWorkouts.ts:187 (SDK-intern)",
    luecke: "Im MCP-Server selbst nicht implementiert; der Pfad stammt aus der Bibliotheksmethode schedule_workout.",
  },
  {
    id: "unschedule_workout",
    titel: "Workout aus dem Kalender nehmen",
    kategorie: "Workouts schreiben",
    bedeutung:
      "Löst den Kalendereintrag, behält die Vorlage aber. Genau der Schritt, der beim Verschieben einer Einheit nötig ist.",
    pfad: "/workout-service/schedule/{scheduled_workout_id}",
    http: "DELETE",
    parameter: ["scheduled_workout_id"],
    status: "mutierend",
    verwendetIn: "Gegenstück bei uns: lib/garminWorkouts.ts:301-302 (SDK-intern)",
    luecke: "Im MCP-Server selbst nicht implementiert; der Pfad stammt aus der Bibliotheksmethode unschedule_workout.",
  },

  // ------------------------------------------------------------------
  // Abzeichen & Challenges
  // ------------------------------------------------------------------
  {
    id: "get_earned_badges",
    titel: "Verdiente Abzeichen",
    kategorie: "Abzeichen & Challenges",
    bedeutung:
      "Garmins Auszeichnungen für erreichte Meilensteine. Reine Motivation ohne Trainingsaussage — allenfalls ein Aufhänger für eine anerkennende Nachricht.",
    pfad: "/badge-service/badge/earned",
    http: "GET",
    parameter: [],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Gamification ohne Trainingsaussage. Ein Abzeichen aendert keine Trainingsentscheidung.",
  },
  {
    id: "get_in_progress_badges",
    titel: "Abzeichen in Arbeit",
    kategorie: "Abzeichen & Challenges",
    bedeutung: "Auszeichnungen, an denen der Athlet gerade dran ist. Kann als kleiner Motivationsschub dienen.",
    pfad: null,
    http: "GET",
    parameter: [],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Wie get_earned_badges: Gamification, kein Trainingswert.",
  },
  {
    id: "get_available_badges",
    titel: "Verfügbare Abzeichen",
    kategorie: "Abzeichen & Challenges",
    bedeutung:
      "Alle noch erreichbaren Auszeichnungen, etwa für eine bestimmte Distanz oder eine Serie an Trainingstagen. Ohne Trainingsbezug — eine Auszeichnung ist kein Grund, eine Einheit zu machen.",
    pfad: "/badge-service/badge/available?showExclusiveBadge=true",
    http: "GET",
    parameter: [],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Wie get_earned_badges: Gamification, kein Trainingswert.",
  },
  {
    id: "get_badge_challenges",
    titel: "Abgeschlossene Challenges",
    kategorie: "Abzeichen & Challenges",
    bedeutung:
      "Bereits beendete Garmin-Challenges, also abgeschlossene Wettbewerbe gegen andere Nutzer. Ohne Trainingsbezug und ohne Aussage über die Form.",
    pfad: "/badgechallenge-service/badgeChallenge/completed?start={start}&limit={limit}",
    http: "GET",
    parameter: ["start", "limit"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Wettbewerbe mit anderen Nutzern — beeinflusst die Trainingssteuerung nicht.",
  },
  {
    id: "get_available_badge_challenges",
    titel: "Verfügbare Challenges",
    kategorie: "Abzeichen & Challenges",
    bedeutung: "Challenges, an denen man teilnehmen könnte. Ohne Trainingsbezug.",
    pfad: "/badgechallenge-service/badgeChallenge/available?start={start}&limit={limit}",
    http: "GET",
    parameter: ["start", "limit"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Wie get_badge_challenges.",
  },
  {
    id: "get_non_completed_badge_challenges",
    titel: "Laufende Challenges",
    kategorie: "Abzeichen & Challenges",
    bedeutung:
      "Noch offene Challenges. Einzige denkbare Relevanz: eine laufende Challenge kann jemanden dazu verleiten, an einem Ruhetag doch zu laufen.",
    pfad: "/badgechallenge-service/badgeChallenge/non-completed?start={start}&limit={limit}",
    http: "GET",
    parameter: ["start", "limit"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Wie get_badge_challenges.",
  },
  {
    id: "get_adhoc_challenges",
    titel: "Spontane Challenges",
    kategorie: "Abzeichen & Challenges",
    bedeutung: "Kurzfristige Wettbewerbe gegen andere Nutzer. Ohne Trainingsbezug.",
    pfad: "/adhocchallenge-service/adHocChallenge/historical?start={start}&limit={limit}",
    http: "GET",
    parameter: ["start", "limit"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Wie get_badge_challenges.",
  },
  {
    id: "get_inprogress_virtual_challenges",
    titel: "Laufende virtuelle Challenges",
    kategorie: "Abzeichen & Challenges",
    bedeutung: "Virtuelle Streckenwettbewerbe, an denen gerade teilgenommen wird. Ohne Trainingsbezug.",
    pfad: "/badgechallenge-service/virtualChallenge/inProgress?start={start}&limit={limit}",
    http: "GET",
    parameter: ["start", "limit"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Wie get_badge_challenges.",
  },

  // ------------------------------------------------------------------
  // Golf
  // ------------------------------------------------------------------
  {
    id: "get_golf_summary",
    titel: "Golf-Übersicht",
    kategorie: "Golf",
    bedeutung:
      "Übersicht der gespielten Golfrunden. Für einen Ausdauer-Coach ohne Nutzen — höchstens als Zeitaufwand, der neben dem Training anfällt.",
    pfad: "/gcs-golfcommunity/api/v2/scorecard/summary?per-page={limit}&start={start}",
    http: "GET",
    parameter: ["start", "limit"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Golf gehoert nicht zu den neun Sportarten dieser App (KONZEPT.md) — es gibt keinen Anwendungsfall.",
  },
  {
    id: "get_golf_scorecard",
    titel: "Golf-Scorecard",
    kategorie: "Golf",
    bedeutung: "Die Schlagzahlen einer einzelnen Runde. Kein Trainingsbezug.",
    pfad: "/gcs-golfcommunity/api/v2/scorecard/detail?scorecard-ids={scorecard_id}&include-longest-shot-distance=true",
    http: "GET",
    parameter: ["scorecard_id"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Wie get_golf_summary.",
  },
  {
    id: "get_golf_shot_data",
    titel: "Golf-Schlagdaten",
    kategorie: "Golf",
    bedeutung: "Einzelne Schläge einer Runde mit Distanzen. Kein Trainingsbezug.",
    pfad: "/gcs-golfcommunity/api/v2/shot/scorecard/{scorecard_id}/hole?hole-numbers={hole_numbers}",
    http: "GET",
    parameter: ["scorecard_id", "hole_numbers"],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Wie get_golf_summary.",
  },

  // ------------------------------------------------------------------
  // Profil
  // ------------------------------------------------------------------
  {
    id: "get_user_profile",
    titel: "Alle Nutzereinstellungen",
    kategorie: "Profil",
    bedeutung:
      "Die Stammdaten des Kontos: Geburtsdatum, Geschlecht, Grösse, Gewicht, Ruhe- und Maximalpuls, Laktatschwelle, FTP und die auf der Uhr hinterlegten Zonen. Der Ort, an dem die Bezugsgrössen für sämtliche Trainingsbereiche stehen.",
    pfad: "/userprofile-service/userprofile/user-settings",
    http: "GET",
    parameter: [],
    status: "eingebunden",
    verwendetIn:
      "lib/thresholds.ts bestimmeSchwellen (Garmin-Zweig) ueber lib/sync.ts fuelleSchwellenAuf -> athlete_profiles.performanceSettings",
    luecke:
      "REPARIERT: fuelleSchwellenAuf brach frueher ab, sobald lthrRun UND thresholdPaceMinPerKm gesetzt waren — genau die beiden setzt aber der Kennzahlen-Schnappschuss bei JEDEM Sync, der Pfad lief also praktisch nie und lthrRide blieb dauerhaft leer. Jetzt zaehlen alle vier Felder, und Garmins Profil wird nur noch befragt, wenn davon ueberhaupt noch etwas fehlen kann (sonst waere es eine Anfrage fuer nichts).",
  },
  {
    id: "get_userprofile_settings",
    titel: "Nutzereinstellungen (kompakt)",
    kategorie: "Profil",
    bedeutung:
      "Die kürzere Variante der Kontoeinstellungen — Anzeigename, Sprache, Zeitzone, Masseinheiten. Die Zeitzone wäre für die Zeitpunkte unserer Nachrichten relevant.",
    pfad: "/userprofile-service/userprofile/settings",
    http: "GET",
    parameter: [],
    status: "eingebunden",
    verwendetIn:
      "lib/liveGarminTool.ts profileSettings() — Live-Kategorie `profile_settings`",
    luecke:
      "Nur auf Nachfrage. Die trainingsrelevanten Felder daraus (Laktatschwelle, VO2max, FTP) holen wir ohnehin ueber die eigenen Kennzahlen-Endpunkte; Alter, Groesse und Einheitensystem aendern sich praktisch nie.",
  },
  {
    id: "get_unit_system",
    titel: "Masseinheiten",
    kategorie: "Profil",
    bedeutung:
      "Ob das Konto metrisch oder imperial rechnet. Entscheidet, ob eine Zahl aus Garmin Kilometer oder Meilen bedeutet.",
    pfad: null,
    http: "GET",
    parameter: [],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Die App rechnet durchgehend metrisch und zeigt metrisch an. Garmins Einheiten-Einstellung ist dort abgefangen, wo sie wirklich stoert (Wetter-Temperatur in lib/garminActivityDetail.ts).",
  },
  {
    id: "get_full_name",
    titel: "Name des Athleten",
    kategorie: "Profil",
    bedeutung:
      "Der in Garmin hinterlegte Name. Nur für die Anrede relevant — inhaltlich ohne Bedeutung.",
    pfad: null,
    http: "GET",
    parameter: [],
    status: "verzichtet",
    verwendetIn: null,
    luecke:
      "Der Name kommt aus der Registrierung. Ihn aus Garmin zu ueberschreiben waere eine Aenderung ohne Nutzen.",
  },

  // ------------------------------------------------------------------
  // Roh-Zugriff
  // ------------------------------------------------------------------
  {
    id: "query_garmin_graphql",
    titel: "Freie GraphQL-Abfrage",
    kategorie: "Roh-Zugriff",
    bedeutung:
      "Ein freier Zugriff auf Garmins GraphQL-Schnittstelle mit selbst formulierter Abfrage. Damit käme man theoretisch an Daten, für die es keinen eigenen Endpunkt gibt.",
    pfad: "/graphql-gateway/graphql",
    http: "POST",
    parameter: ["query"],
    status: "mutierend",
    verwendetIn: null,
    luecke:
      "Im MCP als mutierend geführt, weil eine freie Abfrage auch schreibend sein kann. Bewusst nicht eingebunden: eine selbst geratene Abfrage gegen eine inoffizielle Schnittstelle ist genau die Sorte Vermutung, an der dieses Projekt schon mehrfach gescheitert ist. Hinweis für spätere Prüfungen: in gc.py:551 steht der Pfad OHNE führenden Schrägstrich (\"graphql-gateway/graphql\") — als einziger der ganzen Datei. Nach URL-Auflösung identisch, aber wer den Wert grept, findet ihn sonst nicht.",
  },
  {
    id: "request_reload",
    titel: "Neuladen der Tagesdaten anfordern",
    kategorie: "Roh-Zugriff",
    bedeutung:
      "Bittet Garmin, die Daten eines Tages neu aufzubereiten. Hilft, wenn ältere Tage ausgelagert wurden und leer zurückkommen.",
    pfad: "/wellness-service/wellness/epoch/request/{cdate}",
    http: "POST",
    parameter: ["cdate"],
    status: "mutierend",
    verwendetIn: null,
    luecke:
      "Löst auf Garmins Seite Arbeit aus, deshalb als mutierend eingestuft. Könnte künftig helfen, wenn ein Tag dauerhaft ohne Schlaf- oder HRV-Wert bleibt.",
  },
  {
    id: "get_garmin_raw",
    titel: "Freier Lesezugriff auf beliebige Pfade",
    kategorie: "Roh-Zugriff",
    bedeutung:
      "Ein reiner Lesezugriff auf jeden Garmin-Pfad, für den es kein eigenes Werkzeug gibt. Das Werkzeug, mit dem sich jede der oben offenen Lücken ohne neuen Code ausprobieren liesse.",
    pfad: null,
    http: "GET",
    parameter: ["path"],
    status: "verzichtet",
    verwendetIn:
      "Gegenstück bei uns vorhanden: garminRawGet (lib/garminConnect.ts:240) und garminRawGetAny (lib/garminConnect.ts:209) rufen jeden belegten Pfad mit gültiger Sitzung ab — genutzt für Schlaf, HRV und sämtliche Kennzahlen in lib/garminMetrics.ts",
    luecke:
      "KARTEILEICHE: existiert in server.py gar nicht (nur im JSON-Abzug). Unser Aequivalent ist garminRawGet/garminRawGetAny (lib/garminConnect.ts) plus der Abruf-Knopf in diesem Katalog — beides gezielt, nicht als offene Hintertuer.",
  },
];
