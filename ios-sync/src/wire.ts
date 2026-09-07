// Das Format, in dem die App mit dem Server spricht (v1).
//
// Gegenstueck: web/lib/healthkit/batch.ts. Diese Datei erzeugt genau das, was
// der Server dort parst — deshalb sind die Feldnamen woertlich dieselben, und
// sie duerfen nur gemeinsam geaendert werden.
//
// Bewusst OHNE Import aus dem Server-Ordner: ein Metro-watchFolder ueber die
// Ordnergrenze macht jeden Build von der Web-App abhaengig und bricht, sobald
// dort ein Modul Drizzle oder Next mitzieht. Was die App wirklich braucht,
// holt sie stattdessen bei jedem Lauf vom Server (typesWanted) — ein neuer
// HealthKit-Typ kostet damit einen Deploy statt eines EAS-Builds.
//
// Diese Datei importiert NICHTS aus React Native und ist deshalb mit node:test
// pruefbar (tests/wire.test.mjs).

export type WireFamilie = "quantity" | "category" | "workout" | "correlation" | "characteristic";

export type WireVerlauf = {
  schrittSek: number;
  startAt: string;
  reihen: Record<string, (number | null)[]>;
};

export type WireWorkout = {
  activityType: string | number;
  name: string | null;
  durationSec: number;
  distanceM: number | null;
  energyKcal: number | null;
  avgHr: number | null;
  maxHr: number | null;
  avgPower: number | null;
  normalizedPower: number | null;
  elevationM: number | null;
  verlauf: WireVerlauf | null;
};

export type WireSample = {
  uuid: string;
  type: string;
  start: string;
  end: string;
  value?: number | null;
  unit?: string | null;
  categoryValue?: number | null;
  sourceBundle?: string | null;
  sourceName?: string | null;
  device?: string | null;
  metadata?: Record<string, unknown> | null;
  workout?: WireWorkout | null;
};

export type WireProtokoll = {
  at: string;
  trigger: string;
  dauerMs: number | null;
  samples: number | null;
  ergebnis: string;
};

export type WireBatch = {
  app: { version: string; build: string | null; ios: string | null };
  device: { tzOffsetMin: number; model: string | null; name: string | null };
  trigger: string;
  samples: WireSample[];
  deleted: string[];
  protokoll: WireProtokoll[];
};

export type ServerAntwort = {
  ok: true;
  accepted: number;
  neu: number;
  aktualisiert: number;
  uebersprungen: number;
  deleted: number;
  rejected: { uuid: string; grund: string }[];
  abgebildet: { tage: number; einheiten: number; bilanzen: number };
  verworfen: string[];
  typesWanted: string[];
  /** Einheit je Typ, soweit der Server eine erwartet (siehe hk.ts). */
  typeUnits?: Record<string, string>;
  /** Rueckblick in Tagen je Typ (Hochfrequenz): Anker-Abfragen bekommen einen Startdatum-Filter. */
  typeLookbackDays?: Record<string, number>;
  consent: { cycle: boolean };
  serverTime: string;
  dauerMs: number;
};

/**
 * Die Familie steckt im Apple-Praefix — deshalb braucht die App keine
 * Typentabelle und keinen Import ueber die Ordnergrenze. `typesWanted` ist
 * eine reine Liste von Kennungen; welche Abfrage dazu gehoert, steht im Namen.
 */
export function familieAus(type: string): WireFamilie | null {
  if (type.startsWith("HKQuantityTypeIdentifier")) return "quantity";
  if (type.startsWith("HKCategoryTypeIdentifier")) return "category";
  if (type.startsWith("HKCharacteristicTypeIdentifier")) return "characteristic";
  if (type.startsWith("HKCorrelationTypeIdentifier")) return "correlation";
  if (type === "HKWorkoutTypeIdentifier") return "workout";
  return null;
}

/** Zeitzonen-Versatz in Minuten, wie ihn der Server erwartet (Zuerich Sommer = 120). */
export function tzOffsetMin(d: Date = new Date()): number {
  // getTimezoneOffset() zaehlt andersherum: UTC minus Ortszeit. Der Server
  // rechnet Ortszeit = UTC + offset, also Vorzeichen drehen.
  return -d.getTimezoneOffset();
}

/**
 * Batches so gross wie noetig, so klein wie erlaubt.
 *
 * Der Server nimmt bis 4 MB, die App teilt bei 2 MB — der Abstand ist Absicht:
 * die Groesse wird HIER geschaetzt (JSON.stringify je Sample waere bei 5000
 * Samples teuer), und eine Schaetzung darf sich irren, ohne dass ein Upload
 * mit 413 zurueckkommt. Zusaetzlich eine Stueckzahl-Grenze, weil der Server
 * bei 5000 Samples abweist.
 */
export const BATCH_MAX_BYTES = 2_000_000;
export const BATCH_MAX_SAMPLES = 2_000;

/** Grobe Groesse eines Samples in Bytes — Zeichen zaehlen reicht fuer die Teilung. */
export function sampleGroesse(s: WireSample): number {
  let n = 220; // Grundgeruest: uuid, Typ, zwei Zeitpunkte, Quelle
  if (s.metadata) n += JSON.stringify(s.metadata).length;
  if (s.workout?.verlauf) {
    for (const werte of Object.values(s.workout.verlauf.reihen)) n += werte.length * 5;
  }
  return n;
}

/** Samples in Stuecke teilen, die der Server sicher annimmt. */
export function teileSamples(samples: WireSample[]): WireSample[][] {
  const stuecke: WireSample[][] = [];
  let aktuell: WireSample[] = [];
  let bytes = 0;
  for (const s of samples) {
    const g = sampleGroesse(s);
    if (aktuell.length > 0 && (aktuell.length >= BATCH_MAX_SAMPLES || bytes + g > BATCH_MAX_BYTES)) {
      stuecke.push(aktuell);
      aktuell = [];
      bytes = 0;
    }
    aktuell.push(s);
    bytes += g;
  }
  if (aktuell.length > 0) stuecke.push(aktuell);
  return stuecke;
}

/**
 * Ein einzelnes Sample, das GROESSER ist als ein ganzer Batch, gibt es nur in
 * einem Fall: ein Workout mit sehr langem Verlauf. Statt es zu verwerfen (die
 * Einheit ist die wertvollste Zeile ueberhaupt) wird der Verlauf gekuerzt —
 * lieber ein Workout mit gerastertem Verlauf als gar keines.
 */
export function kuerzeVerlauf(s: WireSample, maxPunkte = 3000): WireSample {
  const v = s.workout?.verlauf;
  if (!v) return s;
  const gesamt = Object.values(v.reihen).reduce((a, r) => a + r.length, 0);
  if (gesamt <= maxPunkte) return s;
  const faktor = Math.ceil(gesamt / maxPunkte);
  const reihen: Record<string, (number | null)[]> = {};
  for (const [name, werte] of Object.entries(v.reihen)) {
    reihen[name] = werte.filter((_, i) => i % faktor === 0);
  }
  return { ...s, workout: { ...s.workout!, verlauf: { ...v, schrittSek: v.schrittSek * faktor, reihen } } };
}
