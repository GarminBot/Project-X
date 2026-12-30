// Was ein Ziel annehmen kann — die Grundlage dafuer, dass ein Verlust GEMELDET
// wird, statt still zu passieren (lib/uhr/abbildung.ts).
//
// Jede Zeile hier ist eine Aussage ueber ein Geraet oder ein Format. Was
// belegt ist, steht mit Quelle im Kommentar; was aus dem eigenen Code folgt
// (Garmin ueber garmin-connect-sdk, FIT ueber lib/workoutFile.ts), ist an
// den Vorher-Tests festgemacht (tests/uhrPushGarmin.test.mjs,
// tests/uhrFitDatei.test.mjs).

/** Angebunden: garmin (eigene Spalten), fit (Datei), kalender, intervals, wahoo, coros (watch_ziele). */
export type ZielKennung = "garmin" | "fit" | "kalender" | "wahoo" | "intervals" | "coros";
export type ZielTyp = "heart_rate" | "power" | "pace";

export type Faehigkeiten = {
  kennung: ZielKennung;
  /** Wie das Ziel dem Athleten gegenueber heisst. */
  label: string;
  /** Welche Steuergroessen je Schritt angenommen werden. Leer = keine Ziele. */
  ziele: ReadonlySet<ZielTyp>;
  /** Traegt das Ziel ueberhaupt eine Schrittstruktur? (Der Kalender nicht.) */
  struktur: boolean;
  /** Wiederholungsbloecke nativ — sonst werden sie ausgeschrieben. */
  wiederholungen: boolean;
  /** Ueberlebt der Name eines Wiederholungsblocks? */
  blockname: boolean;
  /** Ueberlebt der Name eines Schritts, und wie lang darf er sein? */
  schrittname: { maxZeichen: number } | null;
  /** Ein Schritt ohne Dauer und ohne Distanz ("bis du weiterdrueckst"). */
  offeneSchritte: boolean;
  /** Kann die Einheit auf einen Kalendertag gelegt werden? */
  terminieren: boolean;
  /** Kommt eine Startzeit mit? */
  uhrzeit: boolean;
  /** Laesst sich ein angelegter Eintrag ueber eine externe Kennung wieder aendern oder loeschen? */
  aendernLoeschen: boolean;
  /**
   * Nimmt das Ziel ein Training mit zwei Sportarten an (lib/uhr/koppel.ts)?
   * Fehlt die Angabe, dann nicht. Bei Garmin haengt es an der Uhr des Athleten,
   * deshalb steht es nicht in GARMIN, sondern kommt vom Zugang dazu
   * (lib/uhr/garminGeraete.ts).
   */
  mehrsport?: boolean;
};

export const GARMIN: Faehigkeiten = {
  kennung: "garmin",
  label: "Garmin",
  // garmin-connect-sdk TARGET_TYPES: power, cadence, heartRate, speed, pace.
  // Kadenz kann das Modell nicht setzen (nur ein Ziel je Schritt, siehe
  // lib/watchStepGen.ts), speed nutzen wir nicht — Pace ist die Laufgroesse.
  ziele: new Set<ZielTyp>(["heart_rate", "power", "pace"]),
  struktur: true,
  // WorkoutRepeatStepInput, eine Ebene — deckungsgleich mit WatchPlan.
  wiederholungen: true,
  blockname: true,
  // buildCreateWorkoutInput kappt den Titel auf 80; Schrittnamen gehen roh durch.
  schrittname: { maxZeichen: 80 },
  // validateStep verlangt genau eine Massangabe — ein offener Schritt wirft.
  offeneSchritte: false,
  // POST /workout-service/schedule/{id} mit { date: "YYYY-MM-DD" } — nur der Tag.
  terminieren: true,
  uhrzeit: false,
  aendernLoeschen: true,
};

export const FIT: Faehigkeiten = {
  kennung: "fit",
  label: ".fit-Datei",
  // workout_step: heart_rate, power, speed (Pace wird zu Geschwindigkeit).
  ziele: new Set<ZielTyp>(["heart_rate", "power", "pace"]),
  struktur: true,
  // Nativ moeglich (repeat_until_steps_cmplt), aber bewusst ausgeschrieben —
  // siehe lib/workoutFile.ts. Fuer die Uhr ist das dieselbe Abfolge, nur
  // laenger; fuer den Athleten ein sichtbarer Unterschied in der Vorschau.
  wiederholungen: false,
  blockname: false,
  // wkt_step_name ist auf 30 Zeichen begrenzt (lib/workoutFile.ts, Decoder-Test).
  schrittname: { maxZeichen: 30 },
  offeneSchritte: true,
  // Eine Datei kennt keinen Kalendertag — der Athlet legt sie selbst hin.
  terminieren: false,
  uhrzeit: false,
  aendernLoeschen: false,
};

export const KALENDER: Faehigkeiten = {
  kennung: "kalender",
  label: "Kalender",
  ziele: new Set<ZielTyp>(),
  // Nur Titel und Beschreibung als Text (lib/calendar/write.ts).
  struktur: false,
  wiederholungen: false,
  blockname: false,
  schrittname: null,
  offeneSchritte: false,
  terminieren: true,
  // Ganztaegig, bewusst — "WANN der Athlet trainiert, weiss die App nicht".
  uhrzeit: false,
  aendernLoeschen: true,
};

/** Die angebundenen Ziele. Wahoo fehlt hier bewusst: nur Format, keine Anbindung. */
export const ZIELE: Partial<Record<ZielKennung, Faehigkeiten>> = { garmin: GARMIN, fit: FIT, kalender: KALENDER };
