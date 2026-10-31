// Das Format, in dem die App auf ANDROID mit dem Server spricht (hc1).
//
// Gegenstueck: web/lib/healthConnect/format.ts. Die Feldnamen sind woertlich
// dieselben und duerfen nur gemeinsam geaendert werden. Wie wire.ts ohne
// Import ueber die Ordnergrenze und ohne React Native — pruefbar mit
// node:test (das Teilen in tests/hcLauf.test.mjs, „zu grosser Batch“).
//
// Warum ein eigenes Format und nicht das der iOS-App, steht im Kopf von
// web/lib/healthConnect/format.ts: Health Connect liefert fertige Naechte,
// Einheiten und entdoppelte Tageszaehler, keine Samples.

import type { WireProtokoll, WireVerlauf } from "./wire";

export const HC_FORMAT = "hc1";

export type HcMessart = "ruhepuls" | "hrv_rmssd" | "gewicht" | "koerperfett" | "vo2max" | "spo2" | "atemfrequenz";
export type HcStufe = "AWAKE" | "SLEEPING" | "OUT_OF_BED" | "LIGHT" | "DEEP" | "REM" | "AWAKE_IN_BED" | "UNKNOWN";

export type HcWireEinheit = {
  id: string;
  /** Unveraendert seit dem letzten vollen Versand — nur die Kennung zaehlt. */
  stub?: boolean;
  herkunft: string | null;
  geraet: string | null;
  start: string;
  ende: string;
  startOffsetMin: number | null;
  typ?: string;
  titel?: string | null;
  aktivSek?: number | null;
  distanzM?: number | null;
  /** AKTIVE Kalorien (ActiveCaloriesBurned) — nie der Gesamtwert. */
  kcal?: number | null;
  hoehenmeterAuf?: number | null;
  pulsMittel?: number | null;
  pulsMax?: number | null;
  leistungMittel?: number | null;
  verlauf?: WireVerlauf | null;
};

export type HcWireNacht = {
  id: string;
  herkunft: string | null;
  geraet: string | null;
  start: string;
  ende: string;
  endeOffsetMin: number | null;
  phasen: { start: string; ende: string; stufe: HcStufe }[];
};

export type HcWireMessung = {
  id: string;
  herkunft: string | null;
  geraet: string | null;
  art: HcMessart;
  zeit: string;
  offsetMin: number | null;
  wert: number;
};

export type HcWireTag = { datum: string; schritte: number | null; aktivKcal: number | null; herkunft: string[] };

export type HcVollstaendig = { einheiten: boolean; naechte: boolean; messungen: boolean; tage: boolean };

export type HcWireBatch = {
  format: typeof HC_FORMAT;
  app: { version: string; build: string | null; android: string | null };
  device: { tzOffsetMin: number; model: string | null; hersteller: string | null };
  trigger: string;
  fenster: { von: string; bis: string };
  vollstaendig: HcVollstaendig;
  einheiten: HcWireEinheit[];
  naechte: HcWireNacht[];
  messungen: HcWireMessung[];
  tage: HcWireTag[];
  protokoll: WireProtokoll[];
};

export type HcServerAntwort = {
  ok: true;
  einheiten: { geschrieben: number; uebersprungen: number; geloescht: number; fehlend: string[] };
  tage: number;
  rejected: { id: string; grund: string }[];
  verworfen: string[];
  fensterTage: number;
  serverTime: string;
  dauerMs: number;
};

export function istHcAntwort(x: unknown): x is HcServerAntwort {
  if (typeof x !== "object" || x === null) return false;
  const a = x as Record<string, unknown>;
  const e = a.einheiten as Record<string, unknown> | undefined;
  return a.ok === true && typeof e === "object" && e !== null && Array.isArray(e.fehlend) && typeof a.fensterTage === "number";
}

/** ISO-Datum eines Zeitpunkts bei diesem Versatz (Minuten). */
export function lokalesDatum(d: Date, offsetMin: number): string {
  return new Date(d.getTime() + offsetMin * 60_000).toISOString().slice(0, 10);
}

/** Das Datum `tage` Tage vor/nach `datum`. */
export function verschiebeDatum(datum: string, tage: number): string {
  return new Date(Date.parse(`${datum}T00:00:00Z`) + tage * 86_400_000).toISOString().slice(0, 10);
}

/** Beginn des lokalen Tages als UTC-Zeitpunkt. */
export function tagesBeginn(datum: string, offsetMin: number): Date {
  return new Date(Date.parse(`${datum}T00:00:00Z`) - offsetMin * 60_000);
}

/** Groesse des Batches als JSON in Bytes (UTF-8 genau genug: Umlaute zaehlen doppelt, das ist Reserve). */
export function hcGroesse(b: HcWireBatch): number {
  return JSON.stringify(b).length * 1.05;
}

/**
 * Einen zu grossen Batch teilen, OHNE dass der Server unterwegs loescht.
 *
 * Der Server loescht im Fenster jede Einheit, die in einem Batch mit
 * `vollstaendig.einheiten` fehlt. Kaemen die Einheiten auf drei Stuecke
 * verteilt und jedes Stueck behauptete "vollstaendig", loeschte das erste die
 * des zweiten und dritten. Deshalb: die vollen Einheiten gehen in Stuecken
 * OHNE diesen Anspruch voraus, und das LETZTE Stueck traegt jede Kennung als
 * Stub, dazu Naechte, Messungen, Tage und die echten Vollstaendig-Angaben.
 */
export function teileHcBatch(b: HcWireBatch, maxBytes: number): HcWireBatch[] {
  if (hcGroesse(b) <= maxBytes) return [b];
  const voll = b.einheiten.filter((e) => !e.stub);
  const stuecke: HcWireBatch[] = [];
  const leer = { ...b, vollstaendig: { einheiten: false, naechte: false, messungen: false, tage: false }, naechte: [], messungen: [], tage: [], protokoll: [] };
  let aktuell: HcWireEinheit[] = [];
  for (const e of voll) {
    const probe = { ...leer, einheiten: [...aktuell, e] };
    if (aktuell.length > 0 && hcGroesse(probe) > maxBytes) {
      stuecke.push({ ...leer, einheiten: aktuell });
      aktuell = [e];
    } else {
      aktuell.push(e);
    }
  }
  if (aktuell.length > 0) stuecke.push({ ...leer, einheiten: aktuell });
  const alsStub = (e: HcWireEinheit): HcWireEinheit => ({ id: e.id, stub: true, herkunft: e.herkunft, geraet: e.geraet, start: e.start, ende: e.ende, startOffsetMin: e.startOffsetMin });
  stuecke.push({ ...b, einheiten: b.einheiten.map(alsStub) });
  return stuecke;
}
