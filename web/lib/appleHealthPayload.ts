// Apple-Health-Payload einer Export-App lesen (Health Auto Export & Co.)
//
// WARUM DAS SO AUSSIEHT: HealthKit hat KEINE Web-API. Apple bietet weder
// OAuth noch einen REST-Zugang — Gesundheitsdaten verlassen das iPhone nur,
// wenn eine App AUF DEM GERAET sie verschickt (developer.apple.com/documentation/healthkit).
// Ein serverseitiger "Apple-Health-Login" ist deshalb prinzipiell unmoeglich,
// egal mit welchem Schluessel. Der einzige Weg ohne eigene iOS-App ist eine
// fertige Export-App aus dem App Store, die im Hintergrund an eine frei
// waehlbare URL postet. Diese Datei versteht deren Format, damit der Athlet
// nur noch die Adresse einfuegen muss — kein Kurzbefehl, keine Feldzuordnung.
//
// FORMAT (Health Auto Export, "REST API"-Automation):
//   { "data": { "metrics": [ { "name": "...", "units": "...", "data": [ ... ] } ],
//               "workouts": [ ... ] } }
// Jeder Datensatz traegt ein "date" ("yyyy-MM-dd" oder "yyyy-MM-dd HH:mm:ss Z")
// und meist ein "qty"; Herzfrequenz nutzt Min/Avg/Max, Schlaf totalSleep/asleep.
//
// BEWUSST TOLERANT statt streng validiert: die exakten Bezeichner sind nicht
// verbindlich dokumentiert, unterscheiden sich zwischen App-Versionen und
// zwischen den konkurrierenden Export-Apps (Health Auto Export, Health Export
// Pro, Health Data Export), und manche haengen die Einheit an den Namen
// ("sleep_analysis_hr", "active_energy_kJ"). Erkannt wird deshalb ueber
// Namens-Praefixe plus Einheiten-Umrechnung; alles Unbekannte wird nur
// GEZAEHLT und zurueckgemeldet, nie als Fehler behandelt. Dieselbe Lektion wie
// beim Garmin-SDK: ein zu strenges Schema laesst gute Tage mitscheitern.

export type AppleHealthTag = {
  date: string;
  sleepHours: number | null;
  sleepEndAt: Date | null;
  /** Schlafphasen in Minuten, Feldnamen wie lib/garminSleep.ts (Apples
   *  "Kernschlaf" zaehlt als Leichtschlaf). Null, wenn keine Phase dabei war. */
  sleepDetail: { tiefMin: number | null; leichtMin: number | null; remMin: number | null; wachMin: number | null } | null;
  restingHr: number | null;
  hrv: number | null;
  calories: number | null;
  carbs: number | null;
  protein: number | null;
  fat: number | null;
  weightKg: number | null;
  steps: number | null;
  /** Apples "Cardio Fitness" (VO2max-Schaetzung, ml/kg/min). */
  vo2max: number | null;
  /**
   * Menstruationsfluss — BESONDERE KATEGORIE (Art. 9 DSGVO).
   *
   * Kategorial, weil die Quelle es so fuehrt: HealthKit und Health Connect
   * kennen "none/light/medium/heavy/unspecified", keine Zahl. Eine daraus
   * abzuleiten waere erfundene Praezision.
   *
   * Der Parser fuellt das Feld IMMER, wenn es im Payload steht — die
   * Einwilligung prueft der Aufrufer (die Route), nicht der Parser. Ein
   * Parser, der je nach Kontostand anders liest, waere schwer zu pruefen.
   */
  menstrualFlow: string | null;
};

export type AppleHealthWorkout = {
  externalId: string;
  name: string;
  startedAt: Date;
  durationMin: number;
  distanceKm: number | null;
  avgHr: number | null;
};

export type AppleHealthPayload = {
  tage: AppleHealthTag[];
  workouts: AppleHealthWorkout[];
  /** Welche Metrik-Namen verwertet wurden — fuer die Rueckmeldung an den Athleten. */
  erkannt: string[];
  /** Mitgeschickt, aber fuer uns ohne Bedeutung. Kein Fehler, nur Information. */
  ignoriert: string[];
};

/** Erkennt das Format, bevor der teure Teil laeuft. */
export function istAppleHealthPayload(body: unknown): boolean {
  const data = (body as { data?: unknown })?.data;
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  // Zyklusdaten kommen je nach App-Version unter "cycleTracking" (so
  // dokumentiert Health Auto Export es) oder unter "symptoms". Fehlt einer der
  // beiden hier, faellt ein reiner Zyklus-Payload in den Legacy-Pfad, der ihn
  // verwirft — der Athlet richtet alles korrekt ein und bekommt HTTP 400.
  //
  // "cycleTracking" fehlte, obwohl es die DOKUMENTIERTE Form ist. Allein
  // geschickt gab es 400, neben metrics kam es als ok:true durch und der Wert
  // war still weg.
  return (
    Array.isArray(d.metrics) ||
    Array.isArray(d.workouts) ||
    Array.isArray(d.symptoms) ||
    Array.isArray(d.cycleTracking)
  );
}

// Namen vergleichbar machen: "Resting Heart Rate", "resting_heart_rate" und
// "restingHeartRate" sind derselbe Wert.
function normalisiere(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

type Ziel = "sleep" | "restingHr" | "hrv" | "calories" | "carbs" | "protein" | "fat" | "weight" | "steps" | "vo2max";

// Praefixe statt exakter Gleichheit, weil manche Apps die Einheit anhaengen
// ("sleep_analysis_hr" -> "sleepanalysishr"). Zusaetzlich gewinnt immer der
// LAENGSTE Treffer, damit "heart_rate" nicht den Platz von
// "resting_heart_rate" oder "heart_rate_variability" einnimmt.
const ALIASE: Array<{ ziel: Ziel; praefix: string }> = [
  { ziel: "sleep", praefix: "sleepanalysis" },
  { ziel: "sleep", praefix: "timeasleep" },
  { ziel: "sleep", praefix: "asleep" },
  { ziel: "restingHr", praefix: "restingheartrate" },
  { ziel: "hrv", praefix: "heartratevariability" },
  { ziel: "hrv", praefix: "hrv" },
  { ziel: "calories", praefix: "dietaryenergy" },
  { ziel: "calories", praefix: "energyconsumed" },
  { ziel: "calories", praefix: "caloriesconsumed" },
  { ziel: "carbs", praefix: "carbohydrates" },
  { ziel: "carbs", praefix: "dietarycarbohydrates" },
  { ziel: "protein", praefix: "protein" },
  { ziel: "protein", praefix: "dietaryprotein" },
  { ziel: "fat", praefix: "totalfat" },
  { ziel: "fat", praefix: "dietaryfattotal" },
  { ziel: "fat", praefix: "dietaryfat" },
  { ziel: "weight", praefix: "weightbodymass" },
  { ziel: "weight", praefix: "bodymass" },
  // Am 27.08.2026 erstmals in Produktion belegt: die App schickt "step_count".
  // Bis zur Schritte-Auswertung (TDEE-Alltagsanteil) war das bewusst ignoriert.
  { ziel: "steps", praefix: "stepcount" },
  { ziel: "steps", praefix: "steps" },
  // Apples "Cardio Fitness" — je nach App-Version vo2_max / vo2max / cardio_fitness.
  { ziel: "vo2max", praefix: "vo2" },
  { ziel: "vo2max", praefix: "cardiofitness" },
];

// Namen, die trotz passendem Praefix NICHT gemeint sind.
//
// "body_mass_index" normalisiert zu "bodymassindex" und beginnt damit mit dem
// Gewichts-Praefix "bodymass" — ein BMI von 22.5 landete so als 22.5 KILOGRAMM
// Koerpergewicht. Am Parser nachgewiesen, bevor es je ausgeloest hat (bis
// heute liefert kein Konto Koerpermasse). Folgenschwer waere es geworden: das
// Gewicht speist den Ernaehrungsbedarf und das RED-S-Screening.
//
// Ausschluss statt eines laengeren Gegen-Praefixes, weil "laengster Treffer
// gewinnt" hier nicht hilft: es gibt kein Ziel, dem der BMI zuzuordnen waere.
const AUSSCHLUSS = ["bodymassindex", "bodymassindexbmi"];

function ordneZu(name: string): Ziel | null {
  const n = normalisiere(name);
  if (AUSSCHLUSS.some((a) => n.startsWith(a))) return null;
  let treffer: Ziel | null = null;
  let laenge = 0;
  for (const a of ALIASE) {
    if (n.startsWith(a.praefix) && a.praefix.length > laenge) {
      treffer = a.ziel;
      laenge = a.praefix.length;
    }
  }
  return treffer;
}

function zahl(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const n = Number(value.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  // Manche Felder kommen als { qty, units } statt als blanke Zahl.
  if (value && typeof value === "object") {
    const q = (value as Record<string, unknown>).qty;
    if (typeof q === "number" && Number.isFinite(q)) return q;
  }
  return null;
}

/** Erster Wert, der als Zahl lesbar ist — Feldnamen unterscheiden sich je App. */
function ersteZahl(rec: Record<string, unknown>, keys: string[]): number | null {
  for (const k of keys) {
    const v = zahl(rec[k]);
    if (v != null) return v;
  }
  return null;
}

function datumTeil(rec: Record<string, unknown>, keys = ["date", "startDate", "start", "day"]): string | null {
  for (const k of keys) {
    const raw = rec[k];
    if (typeof raw !== "string") continue;
    const m = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
  }
  return null;
}

// Felder, in denen das Ende der Nacht stehen kann.
const NACHTENDE_KEYS = ["sleepEnd", "sleepEndDate", "inBedEnd", "endDate", "end"];

function datum(raw: unknown): Date | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  // "2026-08-01 07:12:33 +0200" ist kein ISO-String — Date.parse verdaut es je
  // nach Laufzeit unterschiedlich. Deshalb vorher in ISO-Form bringen.
  const iso = raw.trim().replace(" ", "T").replace(/\s*([+-]\d{2}):?(\d{2})$/, "$1:$2");
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Einheiten-Umrechnung auf unsere Zielgroessen. Die Apps liefern je nach
// Geraeteeinstellung Minuten statt Stunden, kJ statt kcal oder Pfund statt kg.
function inStunden(wert: number, units: string): number {
  const u = normalisiere(units);
  if (u.startsWith("min")) return wert / 60;
  if (u === "s" || u.startsWith("sec")) return wert / 3600;
  if (u.startsWith("ms")) return wert / 3_600_000;
  return wert; // hr / h / hour / leer
}

function inKcal(wert: number, units: string): number {
  const u = normalisiere(units);
  return u.startsWith("kj") ? wert / 4.184 : wert;
}

function inKg(wert: number, units: string): number {
  const u = normalisiere(units);
  if (u.startsWith("lb")) return wert * 0.45359237;
  if (u === "g") return wert / 1000;
  return wert;
}

type Sammler = {
  sleep: number[];
  sleepEnd: Date[];
  /** Schlafphasen in Stunden (Rohform der App), erst am Ende in Minuten. */
  tief: number[];
  leicht: number[];
  rem: number[];
  wach: number[];
  restingHr: number[];
  hrv: number[];
  calories: number[];
  carbs: number[];
  protein: number[];
  fat: number[];
  weight: number[];
  steps: number[];
  vo2: number[];
};

function leererSammler(): Sammler {
  return {
    sleep: [],
    sleepEnd: [],
    tief: [],
    leicht: [],
    rem: [],
    wach: [],
    restingHr: [],
    hrv: [],
    calories: [],
    carbs: [],
    protein: [],
    fat: [],
    weight: [],
    steps: [],
    vo2: [],
  };
}

const summe = (v: number[]): number | null => (v.length ? v.reduce((a, b) => a + b, 0) : null);
const mittel = (v: number[]): number | null => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
const runde = (v: number | null, stellen: number): number | null =>
  v == null ? null : Math.round(v * 10 ** stellen) / 10 ** stellen;

export function parseAppleHealthPayload(body: unknown): AppleHealthPayload {
  const data = ((body as { data?: unknown })?.data ?? {}) as Record<string, unknown>;
  const metrics = Array.isArray(data.metrics) ? data.metrics : [];
  const proTag = new Map<string, Sammler>();
  const erkannt = new Set<string>();
  const ignoriert = new Set<string>();

  for (const roh of metrics) {
    if (!roh || typeof roh !== "object") continue;
    const m = roh as Record<string, unknown>;
    const name = typeof m.name === "string" ? m.name : "";
    const units = typeof m.units === "string" ? m.units : "";
    const ziel = name ? ordneZu(name) : null;
    if (!ziel) {
      if (name) ignoriert.add(name);
      continue;
    }
    const records = Array.isArray(m.data) ? m.data : [];
    let benutzt = false;

    for (const r of records) {
      if (!r || typeof r !== "object") continue;
      const rec = r as Record<string, unknown>;
      // Schlaf gehoert auf den AUFWACH-Tag, nicht auf den Einschlaf-Abend.
      //
      // Der Tagesschluessel kam bisher aus `date`/`startDate`. Setzt die App
      // dort den Abend des Einschlafens, landet die Nacht auf GESTERN — und
      // `hasSleepDataForDate(heute)` bliebe false, die Morgennachricht kaeme
      // nie. WHOOP (lib/whoop.ts) und Polar (lib/polar.ts) buchen aus genau
      // diesem Grund bewusst auf den Aufwach-Tag.
      //
      // Bewusst aus dem ROHTEXT gelesen, nicht aus dem geparsten Date: der
      // String traegt seinen eigenen Zeitzonen-Versatz ("2026-08-08 07:12:33
      // +0200"), sein Datumsteil IST also bereits das lokale Aufwach-Datum.
      // Ueber `new Date(...).toISOString()` waere daraus der UTC-Tag geworden
      // — dieselbe Falle, die bei Apple-Health-Ingest und Oura schon einmal
      // Werte auf den Vortag geschoben hat.
      const tag = ziel === "sleep" ? (datumTeil(rec, NACHTENDE_KEYS) ?? datumTeil(rec)) : datumTeil(rec);
      if (!tag) continue;
      if (!proTag.has(tag)) proTag.set(tag, leererSammler());
      const s = proTag.get(tag)!;

      if (ziel === "sleep") {
        // totalSleep/asleep sind die echte Schlafzeit; inBed waere die Bettzeit
        // und wuerde den Wert systematisch zu hoch ansetzen — bewusst nicht.
        const v = ersteZahl(rec, ["totalSleep", "asleep", "totalSleepTime", "qty", "value"]);
        if (v != null && v > 0) {
          s.sleep.push(inStunden(v, units));
          benutzt = true;
        }
        // Schlafphasen, sofern die App sie aufschluesselt (Apple Watch liefert
        // Kern/Tief/REM). "core" ist Apples Leichtschlaf; "light" schicken
        // manche Apps stattdessen.
        const phasen: Array<[keyof Sammler, string[]]> = [
          ["tief", ["deep", "deepSleep"]],
          ["leicht", ["core", "light", "lightSleep"]],
          ["rem", ["rem", "remSleep"]],
          ["wach", ["awake", "wake"]],
        ];
        for (const [sammelfeld, keys] of phasen) {
          const p = ersteZahl(rec, keys);
          if (p != null && p >= 0) {
            (s[sammelfeld] as number[]).push(inStunden(p, units));
            benutzt = true;
          }
        }
        // Nachtende: braucht die Aufwach-Erkennung des Morgengrusses
        // (lib/engines/wake.ts) — ohne das faellt sie auf die aeltere
        // Stabilitaets-Heuristik zurueck.
        for (const k of NACHTENDE_KEYS) {
          const d = datum(rec[k]);
          if (d) {
            s.sleepEnd.push(d);
            // Auch das ZAEHLT als benutzt. Vorher setzte nur der Dauer-Zweig
            // das Flag — eine Lieferung mit Nachtende, aber ohne lesbare
            // Schlafdauer landete deshalb unter "ignoriert", obwohl wir den
            // Wert sehr wohl verwendet haben. Das ist genau die Diagnose, an
            // der gerade der ganze Fall haengt.
            benutzt = true;
            break;
          }
        }
        continue;
      }

      const v = ersteZahl(rec, ["qty", "Avg", "avg", "value", "average"]);
      if (v == null) continue;
      benutzt = true;
      if (ziel === "restingHr") s.restingHr.push(v);
      else if (ziel === "hrv") s.hrv.push(v);
      else if (ziel === "calories") s.calories.push(inKcal(v, units));
      else if (ziel === "carbs") s.carbs.push(v);
      else if (ziel === "protein") s.protein.push(v);
      else if (ziel === "fat") s.fat.push(v);
      else if (ziel === "weight") s.weight.push(inKg(v, units));
      else if (ziel === "steps") s.steps.push(v);
      else if (ziel === "vo2max") s.vo2.push(v);
    }

    if (benutzt) erkannt.add(name);
    else if (name) ignoriert.add(name);
  }

  const tage: AppleHealthTag[] = [...proTag.entries()]
    .map(([date, s]) => {
      // Phasen (Stunden) -> Minuten, nur wenn ueberhaupt eine dabei war —
      // ein leeres Detail-Objekt wuerde in der DB ein vorhandenes per
      // coalesce zwar nicht loeschen, saehe aber wie eine Aussage aus.
      const phaseMin = (v: number[]): number | null => (v.length ? Math.round(summe(v)! * 60) : null);
      const detail = {
        tiefMin: phaseMin(s.tief),
        leichtMin: phaseMin(s.leicht),
        remMin: phaseMin(s.rem),
        wachMin: phaseMin(s.wach),
      };
      const hatPhasen = Object.values(detail).some((v) => v != null);
      return {
        date,
        // Schlaf und Naehrwerte summieren (mehrere Abschnitte bzw. Mahlzeiten
        // pro Tag), Messwerte mitteln (mehrere Messungen desselben Werts).
        sleepHours: runde(summe(s.sleep), 2),
        sleepEndAt: s.sleepEnd.length ? new Date(Math.max(...s.sleepEnd.map((d) => d.getTime()))) : null,
        sleepDetail: hatPhasen ? detail : null,
        restingHr: runde(mittel(s.restingHr), 0),
        hrv: runde(mittel(s.hrv), 1),
        calories: runde(summe(s.calories), 0),
        carbs: runde(summe(s.carbs), 0),
        protein: runde(summe(s.protein), 0),
        fat: runde(summe(s.fat), 0),
        weightKg: runde(mittel(s.weight), 1),
        // Schritte summieren (Intraday-Scheiben derselben Zaehlung), VO2max
        // mitteln — es ist eine Schaetzung, keine Tagessumme.
        steps: runde(summe(s.steps), 0),
        vo2max: runde(mittel(s.vo2), 1),
        menstrualFlow: null,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  // Zyklus zuletzt: er kommt aus einem EIGENEN datatype ("symptoms") und
  // erzeugt Tage, die in den Metriken gar nicht vorkommen — an einem Tag ohne
  // Schlaf- oder Pulsmessung gibt es trotzdem einen Fluss-Eintrag.
  const zyklus = parseZyklus(data, erkannt);
  for (const [datum, fluss] of zyklus) {
    const vorhanden = tage.find((t) => t.date === datum);
    if (vorhanden) vorhanden.menstrualFlow = fluss;
    else tage.push(leererTag(datum, fluss));
  }
  if (zyklus.size > 0) tage.sort((a, b) => a.date.localeCompare(b.date));

  return { tage, workouts: parseWorkouts(data.workouts), erkannt: [...erkannt], ignoriert: [...ignoriert] };
}

/** Ein Tag, an dem NUR ein Zyklus-Eintrag steht — sonst nichts. */
function leererTag(date: string, menstrualFlow: string | null): AppleHealthTag {
  return {
    date,
    sleepHours: null,
    sleepEndAt: null,
    sleepDetail: null,
    restingHr: null,
    hrv: null,
    calories: null,
    carbs: null,
    protein: null,
    fat: null,
    weightKg: null,
    steps: null,
    vo2max: null,
    menstrualFlow,
  };
}

/**
 * Menstruationsfluss aus dem, was die App liefert.
 *
 * ── WARUM SO TOLERANT ──────────────────────────────────────────────────────
 *
 * Die genaue Nutzlast von Health Auto Export fuer Cycle Tracking ist NICHT
 * dokumentiert (nur die Kategorie als eigener datatype). Belegbar ist nur, was
 * die Plattformen selbst fuehren:
 *   HealthKit       HKCategoryValueMenstrualFlow: unspecified(1) light(2)
 *                   medium(3) heavy(4) none(5)
 *   Health Connect  MenstruationFlow: UNKNOWN(0) LIGHT(1) MEDIUM(2) HEAVY(3)
 *
 * Die beiden Zahlenskalen widersprechen sich also — deshalb werden Zahlen
 * bewusst NICHT gedeutet. Nur Text wird zugeordnet; alles andere wird zu
 * "unbekannt", statt eine Blutungsstaerke zu raten.
 */
export function flussAus(wert: unknown): string | null {
  const roh = typeof wert === "string" ? wert : typeof wert === "object" && wert ? String((wert as Record<string, unknown>).value ?? "") : "";
  const n = roh.toLowerCase().replace(/[^a-z]/g, "");
  if (!n) return null;
  if (n.startsWith("none") || n.startsWith("keine") || n.startsWith("kein")) return "keine";
  if (n.startsWith("light") || n.startsWith("leicht") || n.startsWith("schwach")) return "leicht";
  if (n.startsWith("medium") || n.startsWith("moderate") || n.startsWith("mittel")) return "mittel";
  if (n.startsWith("heavy") || n.startsWith("stark") || n.startsWith("schwer")) return "stark";
  if (n.startsWith("unspecified") || n.startsWith("unknown") || n.startsWith("unbekannt")) return "unbekannt";
  return "unbekannt";
}

/** Erkennt einen Zyklus-Eintrag am Namen — in beiden Sprachen und Schreibweisen. */
function istZyklusName(name: string): boolean {
  const n = name.toLowerCase().replace(/[^a-z]/g, "");
  return n.startsWith("menstrual") || n.startsWith("menstruation") || n.startsWith("periodflow") || n.startsWith("zyklus");
}

/**
 * Zyklus-Eintraege aus der Nutzlast — aus BEIDEN moeglichen Stellen.
 *
 * Health Auto Export fuehrt Cycle Tracking als eigenen datatype ("symptoms"),
 * aber die konkurrierenden Apps legen denselben Wert teils unter "metrics" ab.
 * Beide Wege zu lesen kostet nichts und erspart, dass eine korrekt
 * eingerichtete App stillschweigend nichts liefert.
 */
/**
 * Alle Kalendertage von `von` bis `bis` (einschliesslich).
 *
 * Reine Datums-Arithmetik ueber Date.UTC, nicht ueber Millisekunden-Addition:
 * an den zwei Zeitumstellungen im Jahr ist ein Tag 23 bzw. 25 Stunden lang, und
 * "plus 24 Stunden" ergibt dort einen doppelten oder fehlenden Tag. Genau
 * dieser Fehler steckte schon einmal im Wochenfenster des Ernaehrungsspeichers.
 */
function tageVon(von: string, bis: string | null, maxTage: number): string[] {
  if (!bis || bis <= von) return [von];
  const [jv, mv, tv] = von.split("-").map(Number);
  const [jb, mb, tb] = bis.split("-").map(Number);
  const start = Date.UTC(jv, mv - 1, tv);
  const ende = Date.UTC(jb, mb - 1, tb);
  if (!Number.isFinite(start) || !Number.isFinite(ende)) return [von];
  const out: string[] = [];
  for (let t = start; t <= ende && out.length < maxTage; t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out.length > 0 ? out : [von];
}

function parseZyklus(data: Record<string, unknown>, erkannt: Set<string>): Map<string, string> {
  const raus = new Map<string, string>();
  // cycleTracking ZUERST: das ist die dokumentierte Form. symptoms und metrics
  // bleiben, weil die konkurrierenden Apps denselben Wert dort ablegen — alle
  // drei zu lesen kostet nichts und erspart, dass eine korrekt eingerichtete
  // App stillschweigend nichts liefert.
  const quellen = [data.cycleTracking, data.symptoms, data.metrics].filter(Array.isArray) as unknown[][];
  for (const liste of quellen) {
    for (const roh of liste) {
      if (!roh || typeof roh !== "object") continue;
      const m = roh as Record<string, unknown>;
      const name = typeof m.name === "string" ? m.name : "";
      if (!name || !istZyklusName(name)) continue;
      // ZWEI FORMEN, und die erste Fassung las nur eine.
      //
      //   metrics:  { name, units, data: [ { date, qty|value } ] }   verschachtelt
      //   symptoms: { name, date, value }                            FLACH
      //
      // Der Eintrag wurde angenommen (istAppleHealthPayload kennt "symptoms"),
      // fand dann aber kein `data`-Array und lieferte nichts. Ergebnis: HTTP
      // 200, "ok", und der Wert war weg — die schlimmste Variante, weil sie von
      // "die App hat nichts geschickt" nicht zu unterscheiden ist.
      //
      // Aufgefallen beim Nachpruefen des Clue-Wegs, nicht durch einen Test: der
      // Test von gestern benutzte die metrics-Form, also genau die, die ging.
      const records = Array.isArray(m.data) ? m.data : [m];
      for (const r of records) {
        if (!r || typeof r !== "object") continue;
        const rec = r as Record<string, unknown>;
        const datum = datumTeil(rec);
        if (!datum) continue;
        const fluss = flussAus(rec.value ?? rec.qty ?? rec.flow ?? rec.severity);
        if (!fluss) continue;
        // ── EIN EINTRAG KANN EINEN ZEITRAUM MEINEN ──────────────────────────
        //
        // Die dokumentierte Form spannt Start bis Ende:
        //   { start: "2026-02-01 …", end: "2026-02-05 …", value: "Medium" }
        //
        // Die erste Fassung nahm nur `start`. Aus fuenf Blutungstagen wurde
        // einer — und das ist nicht kosmetisch: das RED-S-Signal verlangt
        // mindestens zwei Blutungstage, bevor es ueberhaupt urteilt. Mit der
        // Bereichsform konnte es also NIE feuern, egal wieviel die Athletin
        // eintrug.
        //
        // Der Deckel ist eine Notbremse gegen eine kaputte Nutzlast, kein
        // fachlicher Wert: eine Blutung ueber mehr als zehn Tage waere selbst
        // ein Befund, aber ein Datumsfehler im Feed wuerde sonst Monate
        // fuellen.
        for (const tag of tageVon(datum, datumTeil(rec, ["end", "endDate"]), 10)) {
          raus.set(tag, fluss);
        }
        erkannt.add(name);
      }
    }
  }
  return raus;
}

// Trainings aus Apple Health (Apple Watch). Streng gefiltert: ohne
// verwertbaren Start und positive Dauer wird uebersprungen statt geraten —
// eine erfundene Aktivitaet verzerrt Trainingslast und Wochenbilanz.
function parseWorkouts(roh: unknown): AppleHealthWorkout[] {
  if (!Array.isArray(roh)) return [];
  const out: AppleHealthWorkout[] = [];
  for (const w of roh) {
    if (!w || typeof w !== "object") continue;
    const rec = w as Record<string, unknown>;
    const start = datum(rec.start) ?? datum(rec.startDate);
    if (!start) continue;
    const ende = datum(rec.end) ?? datum(rec.endDate);

    // Dauer bevorzugt aus Start/Ende: das ist eindeutig. Das duration-Feld
    // allein ist es nicht (Sekunden bei der einen App, Minuten bei der
    // naechsten) — deshalb nur als Rueckfallebene, mit Plausibilitaetsregel.
    let durationMin: number | null = null;
    if (ende && ende.getTime() > start.getTime()) {
      durationMin = (ende.getTime() - start.getTime()) / 60000;
    } else {
      const d = ersteZahl(rec, ["duration"]);
      if (d != null && d > 0) durationMin = d > 300 ? d / 60 : d;
    }
    if (durationMin == null || durationMin <= 0 || durationMin > 24 * 60) continue;

    const name =
      (typeof rec.name === "string" && rec.name.trim()) ||
      (typeof rec.workoutActivityType === "string" && rec.workoutActivityType.trim()) ||
      "Training";

    const distRaw = rec.distance ?? rec.totalDistance;
    let distanceKm = zahl(distRaw);
    if (distanceKm != null) {
      const einheit =
        distRaw && typeof distRaw === "object" ? String((distRaw as Record<string, unknown>).units ?? "") : "";
      const u = normalisiere(einheit);
      if (u.startsWith("mi")) distanceKm *= 1.609344;
      else if (u === "m") distanceKm /= 1000;
      if (distanceKm <= 0) distanceKm = null;
    }

    const hrRaw = rec.avgHeartRate ?? rec.averageHeartRate ?? rec.heartRateAvg ?? rec.heartRate;
    let avgHr = zahl(hrRaw);
    if (avgHr == null && hrRaw && typeof hrRaw === "object") {
      avgHr = ersteZahl(hrRaw as Record<string, unknown>, ["Avg", "avg", "average", "qty"]);
    }
    if (avgHr != null && (avgHr < 30 || avgHr > 230)) avgHr = null;

    out.push({
      // Startzeit + Name identifizieren die Einheit stabil ueber mehrere
      // Uebertragungen hinweg — die Apps vergeben keine eigene ID.
      externalId: `ah-${start.toISOString()}-${normalisiere(name).slice(0, 24)}`,
      name,
      startedAt: start,
      durationMin: Math.round(durationMin),
      distanceKm: runde(distanceKm, 2),
      avgHr: runde(avgHr, 0),
    });
  }
  return out;
}
