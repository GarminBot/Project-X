// Ist die letzte Nacht vollstaendig — und wenn nicht, wer darf daraus etwas schliessen? Niemand.
//
// ── DER ANLASS (Auftrag «Gespraech und Glaubwuerdigkeit», 23.12.2026, R-143) ──
// Neun falsche Morgenbilder in sieben Wochen: Werte fehlten, stammten vom Vortag, oder ein
// Ruhepuls war «so hoch wie seit Wochen nicht» und loeste sich Stunden spaeter auf. Der Grund war
// jedes Mal derselbe: die Uhr hatte die Nacht noch nicht (ganz) geliefert, und ein Teilwert ging
// in Bereitschaft, Ueberlastung und Text ein.
//
// Diese Datei beantwortet die Frage EINMAL. Der Zustand (lib/engines/state.ts), der Athletenkontext
// (lib/coach.ts) und das Dashboard rechnen mit `mitFertigerNacht`: solange die Nacht auf heute
// nicht fertig ist, gibt es fuer heute keine Nachtwerte — auch keinen Ruhepuls und keine HRV, denn
// die stammen aus derselben Aufzeichnung.
//
// WANN eine Nachricht raus darf, entscheidet weiterhin lib/engines/wake.ts; es liest denselben
// Stand.
//
// Rein: keine Datenbank, kein Netz.

import { MANUAL_SOURCE } from "./sourcePriority";
import { schlafGuete, schlafNorm, teilscanVerdacht } from "./engines/schlafGuete";
import { shiftIsoDate } from "./time";
import type { NachtMeldung } from "@/db/schema";
import type { GarminTag } from "./garminTag";

export type NachtStand =
  /** Aufgezeichnet, uebertragen, plausibel — oder vom Athleten selbst genannt. */
  | "fertig"
  /** Kein Schlafwert, obwohl sein Geraet sonst einen liefert (oder er sagt, die Uhr lag daneben). */
  | "fehlt"
  /** Ein Teilwert: das Geraet schreibt noch, oder die Zahl passt nicht zu einer ganzen Nacht. */
  | "unvollstaendig"
  /** Er hat gar kein Schlaf-Tracking — dann ist auch nichts unvollstaendig. */
  | "ohne-tracking";

/** Darf aus den Werten der Nacht etwas geschlossen werden? */
export const nachtTraegt = (stand: NachtStand): boolean => stand === "fertig" || stand === "ohne-tracking";

/** Die Felder, die aus der Aufzeichnung der Nacht stammen. */
export const NACHT_FELDER = ["sleepHours", "sleepEndAt", "restingHr", "hrv", "bodyBattery"] as const;

type Herkunft = Partial<Record<string, { quelle: string } | undefined>>;

/** Was dieses Modul von einem Gesundheitstag braucht (HealthTag aus lib/healthMerge.ts erfuellt es). */
export type NachtTag = {
  date: string;
  sleepHours: number | null;
  sleepStatus?: string | null;
  sleepDetail?: unknown;
  sleepEndAt?: Date | string | null;
  restingHr?: number | null;
  restingHrMethod?: string | null;
  hrv?: number | null;
  bodyBattery?: number | null;
  herkunft?: Herkunft;
};

/** So viele Tage zurueck zaehlt ein Schlafwert als «er hat Schlaf-Tracking» (wie SCHLAF_TRACKING_TAGE). */
const TRACKING_TAGE = 7;

const vonHand = (tag: Pick<NachtTag, "herkunft">, feld: string) => tag.herkunft?.[feld]?.quelle === MANUAL_SOURCE;

/** Der Stand der Nacht auf `heute`. `tage` in beliebiger Reihenfolge. */
export function nachtStandAus(tage: readonly NachtTag[], heute: string): NachtStand {
  const tag = tage.find((t) => t.date === heute);
  if (tag?.sleepHours != null && vonHand(tag, "sleepHours")) return "fertig";
  if (tag?.sleepHours == null) {
    const ab = shiftIsoDate(heute, -TRACKING_TAGE);
    const tracking = tage.some((t) => t.date >= ab && t.date < heute && t.sleepHours != null && !vonHand(t, "sleepHours"));
    return tracking ? "fehlt" : "ohne-tracking";
  }
  if (schlafGuete(tag.sleepStatus) === "vorlaeufig") return "unvollstaendig";
  const norm = schlafNorm(tage.filter((t) => t.date < heute).map((t) => t.sleepHours));
  if (teilscanVerdacht({ stunden: tag.sleepHours, status: tag.sleepStatus, norm }).verdacht) return "unvollstaendig";
  return "fertig";
}

/** Ein Tag ohne die Werte seiner Nacht. Was der Athlet selbst genannt hat, bleibt. */
export function ohneNachtwerte<T extends NachtTag>(tag: T): T {
  const herkunft: Herkunft = { ...(tag.herkunft ?? {}) };
  const leer: Partial<NachtTag> = {};
  for (const feld of NACHT_FELDER) {
    if (vonHand(tag, feld)) continue;
    leer[feld] = null;
    delete herkunft[feld];
    if (feld === "restingHr") leer.restingHrMethod = null;
  }
  // Phasen und Status gehoeren immer zur Messung, auch neben einer von Hand genannten Dauer.
  delete herkunft.sleepDetail;
  return { ...tag, ...leer, sleepStatus: null, sleepDetail: null, ...(tag.herkunft ? { herkunft } : {}) };
}

/**
 * Die Tage, mit denen gerechnet und aus denen geschrieben wird: ist die Nacht auf heute nicht
 * fertig, traegt heute keine Nachtwerte. Die Vortage bleiben, wie sie sind.
 *
 * `stand` nur mitgeben, wenn der Aufrufer es besser weiss (lib/proactive.ts nach der
 * Aufwach-Pruefung: dort zaehlt auch, ob der Wert noch waechst).
 */
export function mitFertigerNacht<T extends NachtTag>(tage: readonly T[], heute: string, stand?: NachtStand): { tage: T[]; stand: NachtStand } {
  const s = stand ?? nachtStandAus(tage, heute);
  if (nachtTraegt(s)) return { tage: [...tage], stand: s };
  return { tage: tage.map((t) => (t.date === heute ? ohneNachtwerte(t) : t)), stand: s };
}

/** Was die Uhr im Tagesstand ueber die Nacht mitschickt (lib/garminTag.ts). */
const NACHT_IM_TAG = ["nacht", "hrvHoechst", "schlafUrteile", "hautAbweichungC", "atemVariation"] as const satisfies readonly (keyof GarminTag)[];

/**
 * Garmins eigene Tageswerte, die an der Nacht haengen — ohne sie, solange die Nacht nicht fertig
 * ist. Trainingswerte (akute Last, Erholungszeit nach dem Training, Schritte) bleiben.
 */
export function garminOhneNacht<
  T extends {
    date?: string | null;
    readinessScore?: number | null;
    readinessLevel?: string | null;
    readinessFeedback?: string | null;
    respirationAvg?: number | null;
    spo2Avg?: number | null;
    tag?: GarminTag | null;
  },
>(snap: T | null, heute: string, stand: NachtStand): T | null {
  if (!snap || nachtTraegt(stand) || snap.date !== heute) return snap;
  const tag = snap.tag ? { ...snap.tag } : snap.tag;
  if (tag) for (const feld of NACHT_IM_TAG) delete tag[feld];
  return { ...snap, readinessScore: null, readinessLevel: null, readinessFeedback: null, respirationAvg: null, spo2Avg: null, ...(tag ? { tag } : {}) };
}

/**
 * Ist heute schon eine Aktivitaet eingetroffen, die am Morgen begann? Dann ist er wach, und der
 * Bericht wartet nicht mehr auf die Nacht. Was vor `abStunde` beginnt, gehoert noch zum Abend davor.
 */
export function aktivitaetAmMorgen(
  aktivitaeten: readonly { date: string; startedAt?: string | null }[],
  heute: string,
  abStunde: number,
): boolean {
  return aktivitaeten.some((a) => a.date === heute && Number(/[T ](\d{2}):/.exec(a.startedAt ?? "")?.[1] ?? -1) >= abStunde);
}

/**
 * Gilt die Meldung des Athleten («Uhr nicht getragen», «das ist noch nicht die ganze Nacht») noch?
 * Bis neue Daten da sind: ein anderer Schlafwert oder ein anderes Nachtende als bei der Meldung.
 */
export function nachtMeldungGilt(
  meldung: NachtMeldung | null | undefined,
  jetzt: { sleepHours: number | null | undefined; sleepEndAt?: Date | string | null },
): boolean {
  if (!meldung) return false;
  const ende = jetzt.sleepEndAt == null ? null : new Date(jetzt.sleepEndAt).toISOString();
  const neueDauer = jetzt.sleepHours != null && (meldung.schlafH == null || Math.abs(jetzt.sleepHours - meldung.schlafH) >= 0.05);
  const neuesEnde = ende != null && ende !== (meldung.endeAm ?? null);
  return !(neueDauer || neuesEnde);
}

/**
 * Eine Zeile fuer den Kontext des Coachs, solange die Nacht auf heute nicht traegt. Leer, wenn sie
 * fertig ist oder er gar kein Schlaf-Tracking hat.
 */
export function nachtZeile(stand: NachtStand, meldung: NachtMeldung | null): string {
  if (nachtTraegt(stand)) return "";
  const lage =
    meldung?.art === "ohne_uhr"
      ? "Er hat gesagt, dass er die Uhr in der Nacht auf heute nicht getragen hat."
      : "Die Nacht auf heute ist noch nicht vollstaendig uebertragen.";
  return `${lage} Es gibt dazu keine Werte: nenne keinen Schlaf, keinen Ruhepuls und keine HRV von heute, urteile nicht ueber seine Erholung von heute und aendere deswegen nichts am Plan.\n`;
}
