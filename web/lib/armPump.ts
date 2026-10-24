// R-82 — Arm-Pump-Praevention fuer MX-Athleten (Abschnitt 16.4.10).
//
// R-55 und Muster A (16.4.8) verweisen bei hohem Grip-Decay auf "lokale
// Haltearbeit" — ohne zu sagen, was das ist. 16.4.10 fuellt das: ein
// 10-15-Min-Baustein im BESTEHENDEN Kraft-Slot, 2x pro Woche, kein eigenes
// Modul. Die Wirkung wird nicht geglaubt, sondern am Grip-Decay-Trend (16.4.6)
// ueber 4-8 Wochen geprueft: sinkt der Decay bei vergleichbaren Motos nicht,
// wird das Protokoll angepasst statt stur fortgesetzt.
//
// AUSLOESER laut Register: "MX-Athlet, Kraft-Slot-Planung ODER Muster A /
// wiederholt hoher Grip-Decay". Jeder MX-Athlet hat einen Kraft-Slot (8.7,
// R-68) — fuer ihn ist der Baustein also Standard; Muster A macht ihn zum
// Fokus (lib/mxMessung.ts, erkenneMuster).
//
// IMPORTFREI: reine Rechnung, ohne Datenbank pruefbar.

export type ArmPumpBaustein = { name: string; uebungen: string; dosierung: string; zweck: string };

/** Die Tabelle aus 16.4.10, Zeile fuer Zeile. */
export const ARM_PUMP_BAUSTEINE: readonly ArmPumpBaustein[] = [
  {
    name: "Isometrische Haltekraft",
    uebungen: "Farmers Hold (schwer), Dead Hang, Handtuch-Griff-Haenge",
    dosierung: "2-3 Saetze x max. Haltezeit, Pause 90 s",
    zweck: "direktes Abbild der Lenker-Haltearbeit",
  },
  {
    name: "Exzentrische Unterarm-Arbeit",
    uebungen: "langsame exzentrische Handgelenk-Curls (3-4 s ablassen), Reverse Curls",
    dosierung: "3 x 8-10",
    zweck: "Sehnen- und Gewebetoleranz gegen Vibrationslast",
  },
  {
    name: "Griff-Kraftausdauer",
    uebungen: "hohe Wiederholungen leichter Grip-Arbeit (Gripper, Reisgriff), bewusst unter Ermuedung",
    dosierung: "2 x 20-30 bzw. Zeitintervalle 30-45 s",
    zweck: "Ermuedungsresistenz statt nur Maximalgriff",
  },
  {
    name: "Schulterguertel-Stabilitaet",
    uebungen: "Face Pulls, Y-T-W am Kabel/Band, Ueberkopf-Halten",
    dosierung: "2-3 x 10-15",
    zweck: "Kraftuebertragung Lenker-Rumpf, entlastet die Unterarme",
  },
];

/** 16.4.10: "2x/Woche". */
export const ARM_PUMP_PRO_WOCHE = 2;

/**
 * Der kurze Satz fuer den Kraft-Satz im Framework-Block — er geht in JEDEN
 * Kontext eines MX-Athleten, deshalb ohne die Tabelle (die steht im
 * Planungsblock und ueber consult_framework).
 */
export const ARM_PUMP_SATZ =
  "Arm-Pump-Praevention (R-82, 16.4.10): 2x/Woche ein 10-15-Min-Baustein im Kraft-Slot, kein eigenes Modul — Haltekraft, " +
  "exzentrische Unterarm-Arbeit, Griff-Kraftausdauer, Schulterguertel. Ergaenzt die Streckenzeit, ersetzt sie nicht. Keine " +
  "generischen Off-Bike-Neuro-Tools als eigenes Modul: die Wahrnehmung laeuft ueber die Drills MX01-MX12.";

// ── 16.4.6: der Grip-Decay-Trend als Wirkungspruefung ──────────────────────

/** Ein Fenster der Wirkungspruefung: vier Wochen, verglichen mit den vier davor (16.4.10: "ueber 4-8 Wochen"). */
export const TREND_FENSTER_TAGE = 28;
/** Unter zwei Messungen je Fenster ist ein Mittelwert ein Einzelwert. */
export const TREND_MIN_MESSUNGEN = 2;

export type GripDecayMessung = { date: string; decayPct: number };

export type GripTrend = {
  jetzt: number;
  vorher: number;
  anzahlJetzt: number;
  anzahlVorher: number;
  /** Ist der Griffkraftverlust gesunken? */
  sinkt: boolean;
  text: string;
};

const TAG_MS = 86_400_000;
const minus = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) - n * TAG_MS).toISOString().slice(0, 10);
const mittel = (w: number[]) => Math.round((w.reduce((a, b) => a + b, 0) / w.length) * 10) / 10;

/**
 * Sinkt der Grip-Decay? Die letzten vier Wochen gegen die vier davor.
 *
 * null, wenn eines der Fenster weniger als zwei Messungen hat — dann gibt es
 * nichts zu pruefen, und "das Protokoll wirkt nicht" waere eine erfundene
 * Aussage. Ohne Hand-Dynamometer ist das der Normalfall.
 *
 * Die Sprache ist die aus R-57: beobachtet, nicht bewiesen. "Vergleichbare
 * Motos" kann der Code nicht pruefen — der Satz sagt es, damit der Coach es tut.
 */
export function gripDecayTrend(messungen: readonly GripDecayMessung[], heute: string): GripTrend | null {
  const grenze = minus(heute, TREND_FENSTER_TAGE);
  const anfang = minus(heute, 2 * TREND_FENSTER_TAGE);
  const jetzt = messungen.filter((m) => m.date > grenze && m.date <= heute).map((m) => m.decayPct);
  const vorher = messungen.filter((m) => m.date > anfang && m.date <= grenze).map((m) => m.decayPct);
  if (jetzt.length < TREND_MIN_MESSUNGEN || vorher.length < TREND_MIN_MESSUNGEN) return null;
  const j = mittel(jetzt);
  const v = mittel(vorher);
  const sinkt = j < v;
  return {
    jetzt: j,
    vorher: v,
    anzahlJetzt: jetzt.length,
    anzahlVorher: vorher.length,
    sinkt,
    text: sinkt
      ? `Griffkraftverlust Ø ${j} % in den letzten 4 Wochen gegen ${v} % davor (${jetzt.length} bzw. ${vorher.length} Messungen) — er sinkt, das Protokoll weiterfuehren.`
      : `Griffkraftverlust Ø ${j} % in den letzten 4 Wochen gegen ${v} % davor (${jetzt.length} bzw. ${vorher.length} Messungen) — er sinkt NICHT. Das Protokoll anpassen statt stur fortsetzen (16.4.10), vorher pruefen, ob die Motos vergleichbar waren.`,
  };
}

/**
 * Der Block fuer die Planung: die vier Bausteine samt Dosierung, und — wo
 * Messungen da sind — die Wirkungspruefung.
 */
export function armPumpBlock(trend?: GripTrend | null): string {
  return [
    `## Arm-Pump-Protokoll (R-82, 16.4.10)`,
    `${ARM_PUMP_PRO_WOCHE}x pro Woche als 10-15-Min-Baustein in einer Krafteinheit, kein eigenes Modul. Im detail benennen:`,
    ...ARM_PUMP_BAUSTEINE.map((b) => `- ${b.name}: ${b.uebungen}; ${b.dosierung} — ${b.zweck}`),
    "Das Fahren bleibt der spezifischste Reiz: der Baustein ergaenzt die Streckenzeit, er ersetzt keine Moto. Evidenz: Griff-Relevanz A, das Protokoll selbst B/C (allgemeine Kraftwissenschaft, auf MX uebertragen).",
    trend ? `Wirkung: ${trend.text}` : "Wirkung: noch keine Griffkraft-Messungen fuer einen Vergleich ueber 4-8 Wochen (16.4.6).",
  ].join("\n");
}

/** Traegt eine Krafteinheit den Baustein? Fuer Check 12 in lib/planSanity.ts. */
export function istArmPumpBaustein(text: string): boolean {
  return /unterarm|griff-?kraft|\bgrip\b|farmers?\s*(?:hold|walk|carry)|dead\s*hang|handtuch|gripper|reisgriff|face\s*pulls?|\by-?t-?w\b|arm-?pump/i.test(text);
}
