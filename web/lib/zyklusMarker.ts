// Die Zyklus-KATEGORIEN aus Apple Health, die keine Tageswerte sind:
// unregelmaessige/seltene/verlaengerte Zyklen, Zwischenblutungen,
// Schwangerschaft, Stillzeit, Verhuetung. Sie liegen — nur mit Einwilligung
// (lib/healthkit/verarbeite.ts) — im Tresor und wurden bis hierher von
// niemandem gelesen. Die Schwangerschaft kommt auch aus Garmin Connect
// (merkeZyklus, lib/garminEingang.ts) und liegt an derselben Stelle.
//
// Was sie fuer den Coach heissen (Athletinnen-Dokument, RF-08/RF-16):
//   - Schwangerschaft, Stillzeit, hormonelle Verhuetung: die Menstruation ist
//     dann KEIN Energie-Signal mehr; das RED-S-Zyklussignal darf nicht urteilen.
//   - Seltene oder unregelmaessige Zyklen: genau das Muster, das RF-08 als
//     Warnzeichen fuehrt — als Eintrag der Athletin selbst, nicht abgeleitet.
//
// Importfrei, ohne Datenbank pruefbar.

const C = "HKCategoryTypeIdentifier";

export const ZYKLUS_MARKER_TYPEN: readonly string[] = [
  C + "IrregularMenstrualCycles",
  C + "InfrequentMenstrualPeriods",
  C + "ProlongedMenstrualPeriods",
  C + "PersistentIntermenstrualBleeding",
  C + "IntermenstrualBleeding",
  C + "Pregnancy",
  C + "Lactation",
  C + "Contraceptive",
];

/** Wie weit zurueck ein Eintrag noch als aktuell gilt. */
export const MARKER_FENSTER_TAGE = 180;

/** HKCategoryValueContraceptive */
const VERHUETUNG: Readonly<Record<number, string>> = {
  1: "nicht naeher angegeben",
  2: "Implantat",
  3: "Injektion",
  4: "Spirale",
  5: "Vaginalring",
  6: "Pille",
  7: "Pflaster",
};
/** Formen, die den Zyklus hormonell ueberlagern — die Spirale kann beides sein und zaehlt vorsichtig mit. */
const HORMONELL = new Set([1, 2, 3, 4, 5, 6, 7]);

export type ZyklusMarker = {
  unregelmaessig: boolean;
  selten: boolean;
  verlaengert: boolean;
  zwischenblutung: boolean;
  schwanger: boolean;
  /** Bis wann die juengste eingetragene Schwangerschaft reicht, auch wenn sie vorbei ist (ISO-Datum). */
  schwangerBis: string | null;
  stillend: boolean;
  /** Klartext der Verhuetungsform, null ohne Eintrag. */
  verhuetung: string | null;
  /** true, wenn die Verhuetung den Zyklus hormonell ueberlagern kann. */
  hormonell: boolean;
  /** Juengster Eintrag (ISO-Datum). */
  stand: string | null;
  /** Aus welchen Diensten die Eintraege stammen. */
  quellen: string[];
};

export type MarkerSample = { type: string; startAt: Date; endAt: Date; categoryValue: number | null; quelle?: "Apple Health" | "Garmin" };

function tag(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Ein Zustand (Schwangerschaft, Stillzeit, Verhuetung) gilt, solange sein
 * Eintrag heute noch laeuft — Apple traegt ein offenes Ende als Datum weit
 * in der Zukunft. Die uebrigen Marker gelten, wenn ein Eintrag im Fenster
 * liegt.
 */
export function zyklusMarkerAus(samples: MarkerSample[], heute: string): ZyklusMarker | null {
  const heuteMs = Date.parse(`${heute}T23:59:59Z`);
  const abMs = heuteMs - MARKER_FENSTER_TAGE * 86_400_000;
  const imFenster = samples.filter((s) => s.endAt.getTime() >= abMs && s.startAt.getTime() <= heuteMs);
  if (imFenster.length === 0) return null;
  const laeuft = (t: string) => imFenster.some((s) => s.type === t && s.endAt.getTime() >= Date.parse(`${heute}T00:00:00Z`));
  const hat = (t: string) => imFenster.some((s) => s.type === t);
  const verhuetungSample = imFenster
    .filter((s) => s.type === C + "Contraceptive" && s.endAt.getTime() >= Date.parse(`${heute}T00:00:00Z`))
    .sort((a, b) => b.startAt.getTime() - a.startAt.getTime())[0];
  const stand = imFenster.map((s) => tag(s.startAt)).sort().at(-1) ?? null;
  const m: ZyklusMarker = {
    unregelmaessig: hat(C + "IrregularMenstrualCycles"),
    selten: hat(C + "InfrequentMenstrualPeriods"),
    verlaengert: hat(C + "ProlongedMenstrualPeriods"),
    zwischenblutung: hat(C + "PersistentIntermenstrualBleeding") || hat(C + "IntermenstrualBleeding"),
    schwanger: laeuft(C + "Pregnancy"),
    schwangerBis: imFenster.filter((s) => s.type === C + "Pregnancy").map((s) => tag(s.endAt)).sort().at(-1) ?? null,
    stillend: laeuft(C + "Lactation"),
    verhuetung: verhuetungSample ? (VERHUETUNG[verhuetungSample.categoryValue ?? 0] ?? "nicht naeher angegeben") : null,
    hormonell: verhuetungSample ? HORMONELL.has(verhuetungSample.categoryValue ?? 1) : false,
    stand,
    quellen: [...new Set(imFenster.map((s) => s.quelle ?? "Apple Health"))].sort(),
  };
  const irgendwas = m.unregelmaessig || m.selten || m.verlaengert || m.zwischenblutung || m.schwangerBis != null || m.stillend || m.verhuetung != null;
  return irgendwas ? m : null;
}

/** Eine Zeile fuer den Kontext — nur die gesetzten Marker, als Eintraege der Athletin benannt. */
export function renderZyklusMarker(m: ZyklusMarker | null | undefined): string {
  if (!m) return "";
  const t: string[] = [];
  if (m.schwanger) t.push("Schwangerschaft eingetragen");
  if (m.stillend) t.push("Stillzeit eingetragen");
  if (m.verhuetung) t.push(`Verhuetung: ${m.verhuetung}`);
  if (m.selten) t.push("seltene Perioden");
  if (m.unregelmaessig) t.push("unregelmaessige Zyklen");
  if (m.verlaengert) t.push("verlaengerte Perioden");
  if (m.zwischenblutung) t.push("Zwischenblutungen");
  if (t.length === 0) return "";
  return `Zyklus-Eintraege der Athletin (${m.quellen.join(" und ")}${m.stand ? `, Stand ${m.stand}` : ""}): ${t.join(", ")}.`;
}
