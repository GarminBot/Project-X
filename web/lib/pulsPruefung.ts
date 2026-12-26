// Traegt der Puls dieser Einheit ein Urteil (R-130)?
//
// Am Handgelenk misst die Uhr mit Licht. Bei Kaelte, bei lockerem Band und im Takt der Schritte zeigt
// sie regelmaessig etwas Falsches, beim Laufen oft genau die Schrittfrequenz. Daraus wurde «zu hart»
// und «deine Oekonomie faellt». Beides gibt es deshalb nur noch, wenn ein Gurt gemessen hat oder wenn
// die Runden der Einheit diese Pruefung bestehen. Der Wert selbst bleibt ueberall stehen, und die
// Trainingslast rechnet weiter damit.
//
// Rein, ohne Datenbank. Die Zahlen stehen in lib/startwerte.ts.

import type { GarminActivityDetail, PerformanceSettings } from "@/db/schema";
import { STARTWERTE } from "./startwerte";
import { classifySport } from "./trainingLoad";

const P = STARTWERTE.pulsPruefung;

/** So heisst ein verbundener Gurt in garminDetail.sensoren (lib/fitWerte.ts). */
export const PULSSENSOR = "Pulssensor";

export type PulsAufzeichnung = {
  type: string;
  /** Fehlt er, gilt seine Angabe zum Gurt, wie sie heute steht. */
  date?: string;
  durationMin: number;
  avgHr?: number | null;
  garminDetail?: Pick<GarminActivityDetail, "runden" | "pulsRunden" | "sensoren" | "trittfrequenz"> | null;
};

export type PulsStand = {
  /** null: der Puls traegt ein Urteil. Sonst warum nicht, als Satzteil fuer Coach und Athlet. */
  grund: string | null;
  /** Weder die Aufzeichnung noch er selbst sagt, ob ein Gurt dabei war: dann lohnt sich die Frage danach. */
  gurtUnbekannt: boolean;
};

/**
 * Manche Geraete melden Schritte PRO FUSS statt gesamt.
 *
 * OPERATIONALISIERUNG, im Dokument nicht geregelt: unter 120 kann es kein
 * Gesamtwert sein (das waere langsamer als Gehen), ueber 120 kein Wert pro
 * Fuss (das waere ueber 240 gesamt). Die beiden Bereiche ueberlappen bei
 * keinem realen Laeufer.
 */
export const kadenzGesamt = (wert: number): number => (wert < 120 ? wert * 2 : wert);

const SPORTARTEN = ["lauf", "rad"] as const;
const angaben = (type: string): readonly ("lauf" | "rad")[] => {
  const sport = classifySport(type);
  return sport === "run" ? ["lauf"] : sport === "ride" ? ["rad"] : SPORTARTEN;
};

/** Er sagt, er misst mit Gurt: fuer eine andere Sportart nur, wenn nichts dagegen spricht. */
function sagtGurt(ps: PerformanceSettings | null | undefined, e: PulsAufzeichnung): boolean {
  const genannt = angaben(e.type).flatMap((s) => ps?.pulsmessung?.[s] ?? []);
  return genannt.length > 0 && genannt.every((a) => a.womit === "brustgurt" && !(e.date && a.seit && e.date < a.seit));
}

type Runde = { puls: number; sek: number; ab: number; tempo: number; frequenz: number; watt: number };

function rundenMitPuls(d: PulsAufzeichnung["garminDetail"]): Runde[] {
  // Aeltere Einheiten kommen schlank aus der Datenbank: dieselben fuenf Zahlen je Runde (lib/repo.ts).
  const roh = d?.runden ? d.runden.map((r) => [r.puls, r.sekunden, r.paceMinProKm, r.frequenz, r.watt]) : (d?.pulsRunden ?? []);
  const out: Runde[] = [];
  let ab = 0;
  for (const [puls, sek, tempo, frequenz, watt] of roh) {
    if (puls && sek && sek >= P.mindestSekunden) out.push({ puls, sek, ab, tempo: tempo ?? 0, frequenz: frequenz ?? 0, watt: watt ?? 0 });
    ab += sek ?? 0;
  }
  return out;
}

const summeSek = (r: readonly Runde[]) => r.reduce((s, x) => s + x.sek, 0);
const nahe = (a: number, b: number, prozent: number) => a > 0 && b > 0 && Math.abs(a / b - 1) <= prozent / 100;
/** Gleich viel geleistet? Watt wissen es besser als das Tempo, sie rechnen Steigung und Wind mit ein. */
const gleichHart = (a: Runde, b: Runde) => (a.watt > 0 && b.watt > 0 ? nahe(a.watt, b.watt, P.gleicheWattProzent) : nahe(a.tempo, b.tempo, P.gleichesTempoProzent));
const wieSchritte = (frequenz: number, puls: number) => Math.abs(kadenzGesamt(frequenz) - puls) <= P.schrittAbstand;

const GLEICH_DEN_SCHRITTEN = "er ist gleich hoch wie die Schrittfrequenz, die Uhr hat wohl Schritte gezählt";

/** Was an den Runden auffaellt; null, wenn sie den Puls tragen. */
function bedenken(e: PulsAufzeichnung): string | null {
  const d = e.garminDetail;
  const r = rundenMitPuls(d);
  if (r.length < P.mindestRunden || summeSek(r) < (e.durationMin * 60 * P.deckungProzent) / 100) return "es gibt zu wenige Runden, um ihn zu prüfen";
  for (let i = 1; i < r.length; i++) {
    const sprung = Math.abs(r[i].puls - r[i - 1].puls);
    if (r[i - 1].ab >= P.einlaufSekunden && sprung >= P.sprungSchlaege && gleichHart(r[i - 1], r[i])) {
      return `er springt zwischen zwei gleich schnellen Runden um ${Math.round(sprung)} Schläge`;
    }
  }
  const sport = classifySport(e.type);
  if (sport === "ride" || sport === "swim") return null;
  const mitSchritten = r.filter((x) => x.frequenz > 0);
  if (mitSchritten.length > 0) {
    const gleich = mitSchritten.filter((x) => wieSchritte(x.frequenz, x.puls)).length;
    return gleich * 100 > mitSchritten.length * P.schrittRundenProzent ? GLEICH_DEN_SCHRITTEN : null;
  }
  const puls = e.avgHr ?? r.reduce((s, x) => s + x.puls * x.sek, 0) / summeSek(r);
  if (d?.trittfrequenz) return wieSchritte(d.trittfrequenz, puls) ? GLEICH_DEN_SCHRITTEN : null;
  return sport === "run" && puls >= P.schrittbereichAb ? "ohne Schrittfrequenz bleibt offen, ob die Uhr Schritte statt Herzschläge gezählt hat" : null;
}

export function pulsStand(e: PulsAufzeichnung, ps: PerformanceSettings | null | undefined): PulsStand {
  const sensoren = e.garminDetail?.sensoren;
  // Sagt die Aufzeichnung selbst, was verbunden war, gilt das: der Gurt kann auch zuhause geblieben sein.
  const gurt = sensoren ? sensoren.includes(PULSSENSOR) : sagtGurt(ps, e);
  return { grund: gurt ? null : bedenken(e), gurtUnbekannt: !sensoren && !angaben(e.type).some((s) => ps?.pulsmessung?.[s]) };
}

/** Fuer den Coach, bei den Schwellen: was er dazu gesagt hat. Leer ohne Angabe. */
export function pulsmessungZeile(ps: PerformanceSettings | null | undefined): string {
  const teile = SPORTARTEN.flatMap((s) => {
    const a = ps?.pulsmessung?.[s];
    return a ? [`${s === "lauf" ? "beim Laufen" : "auf dem Rad"} ${a.womit === "brustgurt" ? "mit Brustgurt" : "am Handgelenk"}`] : [];
  });
  return teile.length > 0 ? `misst den Puls ${teile.join(", ")}` : "";
}

/**
 * Fuer den Browser: die kurzen Listen je Runde braucht nur die Rechnung auf dem Server, die Karte einer
 * Einheit holt sich beim Oeffnen die ganzen Runden (components/ActivitiesPanel.tsx).
 */
export function ohnePulsRunden<T extends { garminDetail?: GarminActivityDetail | null }>(a: T): T {
  if (!a.garminDetail?.pulsRunden) return a;
  const garminDetail = { ...a.garminDetail };
  delete garminDetail.pulsRunden;
  return { ...a, garminDetail };
}
