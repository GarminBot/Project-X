// Katalog aller Garmin-Abfragen, die der private MCP-Server des Nutzers kennt
// — als reine Datentabelle für die Admin-Seite.
//
// ZUR ANZAHL: Grundlage waren die 126 Einträge aus garmin_mcp_tools.json. Die
// Datei ist aber keine korrekte Inventur des Servers: server.py definiert
// tatsächlich 124 @mcp.tool-Abfragen. Vier JSON-Einträge existieren dort gar
// nicht (get_race_predictions_history, schedule_existing_workout,
// unschedule_workout, get_garmin_raw — bei jedem steht das in luecke), und
// zwei echte Abfragen fehlten in der JSON und sind hier nachgetragen
// (get_heart_rates, get_rhr_day). Diese Liste hat damit 128 Einträge: die 124
// echten plus die vier Karteileichen, die bewusst drinbleiben, damit
// nachvollziehbar ist, warum sie nicht nutzbar sind.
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

export type KatalogStatus = "eingebunden" | "teilweise" | "offen" | "mutierend";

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
   * eingebunden = zentraler Wert wird gespeichert UND erreicht den Coach.
   * teilweise   = läuft, aber der Wert erreicht den Coach nicht (nur gespeichert / nur live /
   *               nur bei der Plan-Erstellung) oder ein wesentlicher zweiter Wert fehlt.
   * offen       = wir rufen die Abfrage gar nicht auf.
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
      "Übernommen werden nur Titel, Typ, Distanz, Dauer und Datum (lib/garminConnect.ts:310-334). Startuhrzeit, Max-Puls, Kalorien, Höhenmeter, Trittfrequenz und Trainingseffekt aus derselben Antwort werden verworfen.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Wir blättern nie über das 90-Tage-Fenster hinaus. Alles, was der Athlet vor mehr als 90 Tagen trainiert hat, ist für den Coach nicht vorhanden. Bleibt bewusst auf 'offen', obwohl unser Sync dieselbe URL trifft: es geht hier um eine Fähigkeit (Historie ohne Datumsgrenze), die wir tatsächlich nicht haben — anders als bei get_last_activity, wo nur der sparsamere Aufrufweg fehlt.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Weder die Tages-Herzfrequenzkurve noch die Erholung nach einer Einheit werden bei uns ausgewertet.",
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
    status: "teilweise",
    verwendetIn:
      "Inhaltlich abgedeckt: die letzte Einheit nehmen wir aus der bereits synchronisierten Liste (lib/liveGarminTool.ts:214, Kategorie recent_activities). Dieselbe URL wie der Sync (lib/garminConnect.ts:308), nur mit start=0&limit=1 statt Datumsbereich.",
    luecke:
      "Der sparsame Einzelabruf selbst wird nicht genutzt. Relevant nur, wenn einmal wirklich nur die letzte Einheit gebraucht wird, ohne den ganzen Zeitraum zu laden.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Wird nirgends abgefragt.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Für Uhr-Workouts holen wir Garmins Sportart-IDs über einen anderen Endpunkt (lib/garminSportTypes.ts:84, SDK-intern). Die Aktivitäts-Typenliste selbst nutzen wir nicht — unsere Zuordnung deutscher/englischer Sportartnamen (lib/trainingLoad.ts) ist von Hand gepflegt.",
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
    status: "teilweise",
    verwendetIn:
      "Dieselben Bausteine holen wir einzeln: lib/garminMetrics.ts (Trainingsstatus, Readiness, Prognosen) und lib/garminConnect.ts (Schlaf, HRV, Stress, Body Battery)",
    luecke:
      "Kein eigener Pfad — das MCP ruft acht Methoden nacheinander auf. Ein gebündelter Abruf existiert bei uns nicht und wäre gegen die inoffizielle Schnittstelle auch riskanter als die verteilten Einzelabrufe.",
  },

  // ------------------------------------------------------------------
  // Einheit im Detail
  // ------------------------------------------------------------------
  {
    id: "get_activity",
    titel: "Eine Einheit im Überblick",
    kategorie: "Einheit im Detail",
    bedeutung:
      "Die Zusammenfassung einer einzelnen Einheit: Durchschnitts- und Maximalpuls, Kalorien, Höhenmeter, Trittfrequenz, Trainingseffekt. Erst damit lässt sich beurteilen, wie hart eine Einheit wirklich war — die Liste allein zeigt nur Distanz und Dauer.",
    pfad: "/activity-service/activity/{activity_id}",
    http: "GET",
    parameter: ["activity_id"],
    status: "teilweise",
    verwendetIn:
      "lib/garminConnect.ts:357-359 (SDK-intern) — aber nur für die 5 neuesten Einheiten (ACTIVITY_DETAIL_LIMIT, lib/garminConnect.ts:285) und daraus nur summaryDTO.averageHR",
    luecke:
      "Maximalpuls, Kalorien, Höhenmeter, Trittfrequenz, Trainingseffekt und die genaue Startuhrzeit bleiben ungelesen. Ältere Einheiten als die 5 neuesten werden nie im Detail geholt und haben deshalb dauerhaft keinen Puls.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Die grösste inhaltliche Lücke im Einheits-Detail: Pulsdrift, Tempoverlauf und Höhenprofil sind für den Coach nicht sichtbar. Achtung, die Antwort ist gross — nur gezielt für eine einzelne Einheit sinnvoll.",
  },
  {
    id: "get_activity_splits",
    titel: "Runden und Intervalle einer Einheit",
    kategorie: "Einheit im Detail",
    bedeutung:
      "Jede einzelne Runde mit Distanz, Zeit, Tempo und Puls. Nur damit lässt sich prüfen, ob eine geplante Intervall-Einheit tatsächlich getroffen wurde — 6x800 in Zielzeit oder mit jeder Wiederholung langsamer.",
    pfad: "/activity-service/activity/{activity_id}/splits",
    http: "GET",
    parameter: ["activity_id"],
    status: "teilweise",
    verwendetIn: "lib/liveGarminTool.ts:136 — Kategorie activity_splits des Coach-Werkzeugs",
    luecke:
      "Nur live im Gespräch und nur, wenn das Modell von sich aus danach fragt. Nichts wird gespeichert — ein Soll-Ist-Vergleich der Intervalle über Wochen ist damit nicht möglich.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Wäre der präziseste Abgleich für die von uns auf die Uhr gepushten Workouts (lib/garminWorkouts.ts) — wird bisher nicht abgerufen.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Wird nicht abgerufen.",
  },
  {
    id: "get_activity_hr_in_timezones",
    titel: "Zeit je Herzfrequenzzone einer Einheit",
    kategorie: "Einheit im Detail",
    bedeutung:
      "Wie viele Minuten der Einheit in Zone 1 bis 5 lagen. Die entscheidende Kontrolle für die 80/20-Regel: ob ein lockerer Dauerlauf wirklich locker war oder unbemerkt in die Grauzone gerutscht ist.",
    pfad: "/activity-service/activity/{activity_id}/hrTimeInZones",
    http: "GET",
    parameter: ["activity_id"],
    status: "teilweise",
    verwendetIn: "lib/liveGarminTool.ts:162 — Kategorie activity_zones des Coach-Werkzeugs",
    luecke:
      "Nur live abrufbar, nie gespeichert. Eine Auswertung über die Woche ('wie viel Prozent lagen im lockeren Bereich') ist damit nicht möglich.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Wir kennen die FTP (lib/garminMetrics.ts:376) und pushen Watt-Ziele auf die Uhr, können aber nicht prüfen, ob sie eingehalten wurden.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Ohne diesen Wert kann der Coach einen hitzebedingten Pulsanstieg nicht von echter Ermüdung unterscheiden.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Ausrüstung ist bei uns durchgängig kein Thema — siehe auch get_gear und get_gear_stats.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Wir pushen Krafteinheiten auf die Uhr (lib/garminWorkouts.ts), lesen aber nie, was tatsächlich gemacht wurde. Eine Progression im Kraftbereich kann der Coach dadurch nicht begleiten.",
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
    status: "teilweise",
    verwendetIn:
      "lib/garminMetrics.ts:308-318 -> garmin_metrics.payload; Coach-Kontext lib/garminMetrics.ts:678-681 (Jetzt-Block); Live-Kategorie readiness; Oberfläche components/GarminPanel.tsx:176",
    luecke:
      "Garmins eigene Begründung (readinessFeedback, lib/garminMetrics.ts:313) steht NICHT im Coach-Kontext — nur im Dashboard-Panel und im Live-Werkzeug. Genau dieser Satz wäre aber der Grund, den der Coach weitergeben könnte.",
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
    status: "teilweise",
    verwendetIn:
      "Identischer Endpunkt wie get_training_readiness — das MCP-Tool ruft dieselbe Bibliotheksmethode auf und filtert nur clientseitig (gc.py:1811). Bei uns: lib/garminMetrics.ts:308-318 -> garmin_metrics.payload; Coach-Kontext lib/garminMetrics.ts:678-681 (Jetzt-Block); Live-Kategorie readiness; Oberfläche components/GarminPanel.tsx:176",
    luecke:
      "Wir nehmen den ersten Eintrag der Liste (lib/garminMetrics.ts:309), nicht gezielt den Morgen-Schnappschuss (inputContext = AFTER_WAKEUP_RESET). Der MCP tut bei fehlendem inputContext genau dasselbe (gc.py:1805-1808, Fallback auf den ersten Eintrag) — es fehlt also nur der Filter, nicht der Abruf. Für das Morgen-Briefing wäre die Filterung trotzdem die genauere Wahl.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Im MCP-Server selbst nicht implementiert (server.py kennt keine Funktion dieses Namens); der Bereichs-Pfad ist aber in der Bibliothek belegt. Bei uns wächst seit Migration 0026 ohnehin ein eigener Tagesverlauf in garmin_metrics — der wird nur noch nirgends angezeigt (repo.getGarminSnapshots hat keinen Aufrufer).",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Wäre die direkteste Ergänzung zu unserer eigenen Überlastungsprüfung (lib/overload.ts) — Garmin rechnet sie auf den Rohdaten der Uhr, wir nur auf dem, was synchronisiert wurde.",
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
      "Achtung, hier lag ein Fehler: bis vor kurzem wurde das KALENDERALTER ausgelesen, weil chronologicalAge in der Feldsuche vorne stand. Die übrigen Bausteine der Antwort (Ruhepuls-, Aktivitäts- und Körperfett-Beitrag) bleiben ungenutzt.",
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
    status: "teilweise",
    verwendetIn:
      "lib/garminMetrics.ts:425-433 -> garmin_metrics.payload.personalRecords; Live-Kategorie records (lib/liveGarminTool.ts:307-319); Oberfläche components/GarminPanel.tsx:149",
    luecke:
      "Faktisch leer: der typeLabel-Filter (lib/garminMetrics.ts:431) lässt bei beiden echten Konten alles durchfallen. Im Coach-Kontext wird die Liste ohnehin nicht gerendert, und der Live-Zweig trägt einen offenen Einheiten-Fehler im Kommentar.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Wir rechnen Wochensummen selbst aus den synchronisierten Einheiten (lib/coach.ts). Garmins Summen umfassen aber auch alles, was älter ist als unser 90-Tage-Fenster.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Wird nicht abgerufen. Wir nehmen Garmins Ruhepuls aus der Tagesübersicht (lib/garminMetrics.ts, überschreibt unsere Näherung in lib/garminConnect.ts:555-559) — das ist derselbe Wert, aber immer nur für EINEN Tag. Dieser Endpunkt kann einen ganzen Zeitraum am Stück liefern und wäre damit der sauberste Weg zu einer echten Ruhepuls-Baseline, die wir heute selbst aus einzelnen Tageswerten zusammenrechnen.",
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
    status: "teilweise",
    verwendetIn:
      "Nur mittelbar: unser Sync leitet aus dieser Zeitreihe das Tagesminimum als Ruhepuls-Näherung ab (lib/garminConnect.ts:493-494, SDK-intern) — Garmins eigener Wert aus der Tagesübersicht überschreibt sie danach (lib/garminConnect.ts:555-559). Live-Kategorie resting_heart_rate.",
    luecke:
      "Die Kurve selbst wird nie gespeichert. Damit ist die Erholung nach einer Einheit (wie schnell fällt der Puls) für den Coach unsichtbar, obwohl die Daten bei jedem Sync durch die Hände laufen.",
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
    status: "teilweise",
    verwendetIn:
      "Tages-Durchschnitt aus der Tagesübersicht (lib/garminMetrics.ts:409), Live-Kategorie stress (lib/liveGarminTool.ts:194, SDK-intern) und Oberfläche components/GarminPanel.tsx:146 (/analytics, Dashboard)",
    luecke:
      "Der Tages-Durchschnitt erreicht den Chat-Coach NICHT (lib/garminMetrics.ts:530 läuft nur bei der Plan-Erstellung — im Chat bewusst weggelassen, weil Tageszähler sich im Minutentakt ändern und den Prompt-Cache entwerten würden). Die Stresskurve selbst wird nie gespeichert — Erholungsphasen über den Tag sind unsichtbar.",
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
    luecke: "Siehe get_stress: nur der Tages-Durchschnitt, und der nicht im Chat.",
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
    luecke: "Siehe get_stress.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Wird nicht abgerufen; ein Stress-Trend über Wochen existiert bei uns nicht.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Wird nicht abgerufen. Damit kann der Coach nicht unterscheiden, ob ein leerer Akku vom Training oder vom Alltag kommt.",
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
    status: "teilweise",
    verwendetIn: "lib/garminMetrics.ts:418-419 -> garmin_metrics.payload.respirationAvg; Live-Kategorie all",
    luecke:
      "Erreicht den Chat-Coach nicht (lib/garminMetrics.ts:531 läuft nur bei der Plan-Erstellung) und ist in keiner Oberfläche sichtbar. Als Infekt-Frühwarnung wäre gerade der Nachtwert im Morgengruss sinnvoll.",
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
    status: "teilweise",
    verwendetIn: "lib/garminMetrics.ts:420-421 -> garmin_metrics.payload.spo2Avg; Live-Kategorie all",
    luecke: "Wie bei der Atemfrequenz: nur bei der Plan-Erstellung im Kontext, in keiner Oberfläche sichtbar.",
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
      "Nur die Tagessumme, kein Verlauf über den Tag — dieser Endpunkt selbst wird nicht abgerufen. Im Chat-Kontext fehlt auch die Summe (lib/garminMetrics.ts:527-533 läuft nur bei der Plan-Erstellung, bewusst wegen des Prompt-Caches).",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Wird nicht abgerufen — die Alltagsbelastung fliesst nirgends in die Überlastungsprüfung ein.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Wird nicht abgerufen.",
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
    status: "teilweise",
    verwendetIn:
      "Der Tageswert wird bereits aus der Tagesübersicht mitgespeichert: lib/garminMetrics.ts:401 -> garmin_metrics.payload.floors",
    luecke:
      "KARTEILEICHE: dieser Wert hat null Leser im ganzen Repo — er steht in keinem Kontext, keiner Oberfläche und keinem Werkzeug. Entweder einbinden oder beim Abruf weglassen.",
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
    status: "teilweise",
    verwendetIn:
      "lib/garminMetrics.ts:410-413 -> garmin_metrics.payload.intensityMinutes; Live-Kategorie all; Oberfläche components/GarminPanel.tsx:145 (/analytics, Dashboard)",
    luecke:
      "Erreicht den Chat-Coach nicht (lib/garminMetrics.ts:529 läuft nur bei der Plan-Erstellung — im Chat bewusst weggelassen wegen des Prompt-Caches). Der eigene Endpunkt wird nie aufgerufen; der Wert stammt aus der Tagesübersicht.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Wird nicht abgerufen — Garmins eigenes Wochenziel kennt unser Coach nicht.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Wird nicht abgerufen. Ein Athlet, der viel unaufgezeichnet unterwegs ist, wirkt in unserer Trainingslast erholter als er ist.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Kein eigener Pfad — die Bibliothek kombiniert zwei Aufrufe. Den Tagesteil holen wir bereits (get_user_summary), den Körperteil gar nicht: siehe get_body_composition.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "WICHTIGSTE OFFENE LUECKE im Körperbereich: die Spalte health_metrics.weight_kg existiert und würde im Coach-Kontext gerendert (lib/coach.ts:321-326), wird von Garmin aber nie befüllt. Deshalb steht in allen Ernährungs-Prompts, das Gewicht sei unbekannt — obwohl Garmin es hat.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Wird nicht abgerufen — siehe get_body_composition, das Gewicht fehlt dem Coach komplett.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Wäre der kleinste mögliche Eingriff, um health_metrics.weight_kg endlich zu füllen — ein Abruf pro Sync statt gar keiner.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Wird nicht abgerufen; bewusst niedrige Priorität, weil kaum jemand regelmässig misst.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Unser Ernährungsteil (lib/nutritionStore.ts) kennt Kalorien und Makros, aber keine Flüssigkeit — obwohl der Framework-Abschnitt zu Hydration ausdrücklich im Coach-Kontext steht.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Wird nicht abgerufen. Subjektive Angaben sammeln wir stattdessen im Gespräch (memory_entries, activities.rpe/feeling).",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Wird nicht abgerufen. Wir holen Cronometer-Daten stattdessen über Apple Health (lib/appleHealthPayload.ts) — über Garmin wäre es womöglich der direktere Weg.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Wird nicht abgerufen; unser Ernährungsspeicher (lib/nutritionStore.ts) speist sich allein aus Foto, Chat und Apple Health.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Wird nicht abgerufen. Unsere Tagesziele leitet der Coach selbst ab (lib/nutritionStore.ts) — ein Abgleich mit Garmins Zielen findet nicht statt.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Bewusst nicht eingebunden — kein Anwendungsfall im aktuellen Nutzerkreis.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Bewusst nicht eingebunden.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Bewusst nicht eingebunden.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Würde ein echtes Problem lösen: heute können wir 'Uhr misst diesen Wert nicht' nicht von 'Abruf fehlgeschlagen' unterscheiden — genau daran haben sich in diesem Projekt mehrere Fehlersuchen aufgehalten.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Wird nicht abgerufen.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Wäre ein günstiger Gesundheitscheck für die Verbindungsseite: 'Uhr seit 3 Tagen nicht synchronisiert' statt stillschweigend fehlender Daten.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Wird nicht abgerufen; unsere Zonen kommen aus lib/framework.ts und den Profil-Schwellen.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Bewusst ohne Priorität — kein Trainingsbezug.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Kein eigener Pfad — die Bibliothek liest alle Geräte und dann je Gerät die Einstellungen. Unsere Aufwacherkennung stützt sich stattdessen auf das gemessene Nachtende (lib/engines/wake.ts:106).",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Nach dem Trainingsinhalt selbst die naheliegendste Erweiterung: der Coach könnte von sich aus auf abgelaufene Schuhe hinweisen. Bisher kennt er Ausrüstung überhaupt nicht.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Wird nicht abgerufen.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Wird nicht abgerufen — siehe get_gear.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Wird nicht abgerufen.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Wir SCHREIBEN Workouts (lib/garminWorkouts.ts:186, SDK-intern), lesen den Bestand aber nie. Ohne Leseabgleich können alte, von uns erzeugte Workouts in Garmin liegenbleiben, ohne dass wir es merken.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Genau die fehlende Rückmeldung zum Uhr-Push: heute wissen wir nur, dass der Aufruf keinen Fehler warf, nicht ob die Struktur korrekt angekommen ist.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Blinder Fleck: unser Coach plant, ohne zu wissen, was auf der Uhr sonst noch steht. Achtung, der Monat wird nullbasiert übergeben (Januar = 0).",
  },
  {
    id: "get_scheduled_workout_by_id",
    titel: "Ein eingeplantes Workout im Detail",
    kategorie: "Workouts & Pläne",
    bedeutung: "Details eines konkreten Kalendereintrags, inklusive Datum und zugrundeliegendem Workout.",
    pfad: "/workout-service/schedule/{scheduled_workout_id}",
    http: "GET",
    parameter: ["scheduled_workout_id"],
    status: "offen",
    verwendetIn: null,
    luecke:
      "Wird nicht abgerufen. Die Termin-ID unserer eigenen Pushes merken wir uns zwar in planned_workouts.garmin_schedule_id (lib/garminWorkouts.ts), lesen sie aber nie zurück.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Wird nicht abgerufen — ein parallel laufender Garmin-Plan ist für unseren Coach unsichtbar.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Passt direkt zur bestehenden Anforderung 'Fremdplan sanft übernehmen' (Onboarding-Frage 3) — der Import läuft heute nur über PDF oder Text im Chat.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Wird nicht abgerufen.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Ein Wettkampf, den der Athlet nur in Garmin eingetragen hat, kommt bei unserem Coach nie an — und damit auch kein Tapering. Gegenstück bei uns ist die Tabelle races und athlete_profiles.weekly_goal_hours, gepflegt über /plan und das Werkzeug manage_races (lib/raceTool.ts) — beides ohne jeden Abgleich mit Garmin.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Bewusst ohne Priorität — kein Steuerungswert fürs Training.",
  },
  {
    id: "get_in_progress_badges",
    titel: "Abzeichen in Arbeit",
    kategorie: "Abzeichen & Challenges",
    bedeutung: "Auszeichnungen, an denen der Athlet gerade dran ist. Kann als kleiner Motivationsschub dienen.",
    pfad: null,
    http: "GET",
    parameter: [],
    status: "offen",
    verwendetIn: null,
    luecke: "Kein eigener Pfad — die Bibliothek vergleicht verdiente und verfügbare Abzeichen im Speicher.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Bewusst ohne Priorität.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Bewusst ohne Priorität.",
  },
  {
    id: "get_available_badge_challenges",
    titel: "Verfügbare Challenges",
    kategorie: "Abzeichen & Challenges",
    bedeutung: "Challenges, an denen man teilnehmen könnte. Ohne Trainingsbezug.",
    pfad: "/badgechallenge-service/badgeChallenge/available?start={start}&limit={limit}",
    http: "GET",
    parameter: ["start", "limit"],
    status: "offen",
    verwendetIn: null,
    luecke: "Bewusst ohne Priorität.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Bewusst ohne Priorität.",
  },
  {
    id: "get_adhoc_challenges",
    titel: "Spontane Challenges",
    kategorie: "Abzeichen & Challenges",
    bedeutung: "Kurzfristige Wettbewerbe gegen andere Nutzer. Ohne Trainingsbezug.",
    pfad: "/adhocchallenge-service/adHocChallenge/historical?start={start}&limit={limit}",
    http: "GET",
    parameter: ["start", "limit"],
    status: "offen",
    verwendetIn: null,
    luecke: "Bewusst ohne Priorität.",
  },
  {
    id: "get_inprogress_virtual_challenges",
    titel: "Laufende virtuelle Challenges",
    kategorie: "Abzeichen & Challenges",
    bedeutung: "Virtuelle Streckenwettbewerbe, an denen gerade teilgenommen wird. Ohne Trainingsbezug.",
    pfad: "/badgechallenge-service/virtualChallenge/inProgress?start={start}&limit={limit}",
    http: "GET",
    parameter: ["start", "limit"],
    status: "offen",
    verwendetIn: null,
    luecke: "Bewusst ohne Priorität.",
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
    status: "offen",
    verwendetIn: null,
    luecke: "Bewusst nicht eingebunden.",
  },
  {
    id: "get_golf_scorecard",
    titel: "Golf-Scorecard",
    kategorie: "Golf",
    bedeutung: "Die Schlagzahlen einer einzelnen Runde. Kein Trainingsbezug.",
    pfad: "/gcs-golfcommunity/api/v2/scorecard/detail?scorecard-ids={scorecard_id}&include-longest-shot-distance=true",
    http: "GET",
    parameter: ["scorecard_id"],
    status: "offen",
    verwendetIn: null,
    luecke: "Bewusst nicht eingebunden.",
  },
  {
    id: "get_golf_shot_data",
    titel: "Golf-Schlagdaten",
    kategorie: "Golf",
    bedeutung: "Einzelne Schläge einer Runde mit Distanzen. Kein Trainingsbezug.",
    pfad: "/gcs-golfcommunity/api/v2/shot/scorecard/{scorecard_id}/hole?hole-numbers={hole_numbers}",
    http: "GET",
    parameter: ["scorecard_id", "hole_numbers"],
    status: "offen",
    verwendetIn: null,
    luecke: "Bewusst nicht eingebunden.",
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
    status: "teilweise",
    verwendetIn:
      "lib/sync.ts:270 (Abruf über garminRawGet) -> lib/thresholds.ts:99-102 liest Laktatschwelle (Puls und Tempo) und FTP -> athlete_profiles.performance_settings; Coach-Kontext lib/coach.ts:726-729",
    luecke:
      "Zwei Lücken. (1) Der Abruf läuft für ein Konto mit funktionierendem Garmin-Schnappschuss in der Praxis NIE: fuelleSchwellenAuf bricht bei lib/sync.ts:259 sofort ab, sobald lthrRun und thresholdPaceMinPerKm gesetzt sind — und genau diese zwei Werte setzt uebernehmeSchwellenwerte (lib/garminMetrics.ts:660-661) bei jedem Sync aus den dedizierten Endpunkten. Der Pfad ist also nur die Rückfallebene für Konten ohne Schnappschuss und liefert dann auch nur dieselben drei Werte wie get_lactate_threshold und get_cycling_ftp. (2) Geburtsdatum, Geschlecht, Grösse, GEWICHT, Ruhe- und Maximalpuls sowie die auf der Uhr hinterlegten Herzfrequenz- und Leistungszonen werden verworfen (lib/thresholds.ts:99-102 liest nur drei Felder). Besonders schade beim Gewicht und beim Maximalpuls: beide würden direkt in Zonen und Ernährungsbedarf einfliessen.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Die Zeitzone pflegt der Athlet bei uns selbst (athlete_profiles.timezone, /profil) — Garmin kennt sie ohnehin und könnte sie liefern.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Kein eigener Pfad — der Wert fällt bei der Anmeldung mit ab. Wir rechnen durchgängig metrisch; bei einem imperial eingestellten Konto könnten Distanzen falsch interpretiert werden.",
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
    status: "offen",
    verwendetIn: null,
    luecke:
      "Kein eigener Pfad — der Wert fällt bei der Anmeldung mit ab (gc.py:870 gibt nur self.full_name zurück). Wir lesen stattdessen den displayName aus dem Sozialprofil (lib/garminMetrics.ts:242-243), aber nur als Pfadbaustein für andere Abfragen, nie als Anrede; die Anrede im Coach kommt aus unserem eigenen Konto.",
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
    status: "teilweise",
    verwendetIn:
      "Gegenstück bei uns vorhanden: garminRawGet (lib/garminConnect.ts:240) und garminRawGetAny (lib/garminConnect.ts:209) rufen jeden belegten Pfad mit gültiger Sitzung ab — genutzt für Schlaf, HRV und sämtliche Kennzahlen in lib/garminMetrics.ts",
    luecke:
      "Im MCP-Server selbst nicht implementiert (server.py kennt keine Funktion dieses Namens), deshalb kein belegter Pfad. Bei uns nur intern im Code aufrufbar, nicht als Coach-Werkzeug freigegeben — bewusst, damit das Modell keine geratenen Pfade abfeuert.",
  },
];
