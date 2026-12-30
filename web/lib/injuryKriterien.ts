// Die drei Kriterien des Injury-Risk-Flags (5.4) — rein, an EINER Stelle.
//
// Bis zum 11.11.2026 standen sie nur in detectOverload (lib/overload.ts), und das
// Modul laedt Datenbank und Coach. Die Fundamentphase (lib/fundament.ts) braucht
// dieselbe Frage fuer jede Woche ihres Fensters ("ohne muskuloskelettales Flag",
// 11.4 Kriterium 1) — eine zweite Fassung haette dort anders gerechnet als der
// Coach. Jetzt lesen beide hier.

/** 5.6: Load Ratio > 1,5. */
export const ACWR_THRESHOLD = 1.5;

/**
 * Unter dieser chronischen Last (Fitness) ist die Load Ratio ein Rechenartefakt: ein
 * hoher Quotient aus zwei kleinen Zahlen sagt nichts ueber Belastung (kalibrierbar).
 */
export const ACWR_MIN_CTL = 25;
/** So viele Tage Daten braucht die Load Ratio, bevor sie zaehlt — sechs Wochen. */
export const ACWR_MIN_TAGE = 42;

/**
 * Traegt die Load Ratio heute? Nur mit mindestens sechs Wochen Daten und einer
 * chronischen Last ab 25. Darunter loest sie nichts aus (kein Kriterium des
 * Injury-Risk-Flags, keine Massnahme): es gelten die Rampe des Wochenumfangs
 * (lib/wochenumfang.ts) und die Mehrsignal-Logik.
 *
 * `tageslast`: die Tageslast je Datum, wie sie die Load Ratio rechnet — ihr erster
 * Tag bis `bis` ist der Beginn der Daten. `ctl`: die Fitness an `bis`.
 */
export function acwrTragfaehigAus(tageslast: ReadonlyMap<string, number>, ctl: number | null | undefined, bis: string): boolean {
  if (ctl == null || ctl < ACWR_MIN_CTL) return false;
  return (datenTage(tageslast, bis, null) ?? 0) >= ACWR_MIN_TAGE;
}

/** Tage vom Beginn der Daten bis `bis`: ab dem ersten Tag mit Last, nach einer Luecke ab ihrem Ende. */
function datenTage(tageslast: ReadonlyMap<string, number>, bis: string, ohnePauseBis: string | null): number | null {
  let erster: string | null = null;
  for (const [datum, last] of tageslast) if (datum <= bis && last > 0 && (erster == null || datum < erster)) erster = datum;
  if (!erster) return null;
  const ab = ohnePauseBis && ohnePauseBis > erster ? ohnePauseBis : erster;
  return Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${ab}T00:00:00Z`)) / 86_400_000);
}

/**
 * Traegt der Anstieg der Fitness je Woche (Ramp Rate)? Erst mit sechs Wochen Daten. Die Fitness beginnt mit der
 * ersten Aufzeichnung bei null und steigt danach steil, auch wenn er trainiert wie immer: nach drei Tagen Daten
 * las der Coach am 28.12.2026 «ueber der Sicherheitsgrenze, naechste Woche Entlastung».
 *
 * Anders als die Load Ratio haengt sie NICHT an der Hoehe der Fitness: ein Quotient aus zwei kleinen Zahlen sagt
 * nichts, sieben Punkte in einer Woche sind auch von zehn auf siebzehn ein grosser Sprung.
 *
 * `ohnePauseBis` (profile.fundament): bis dahin hat er trainiert, ohne alles aufzuzeichnen. Pflicht, damit kein
 * Aufrufer es vergisst.
 */
export function rampeTraegt(tageslast: ReadonlyMap<string, number>, bis: string, ohnePauseBis: string | null): boolean {
  return (datenTage(tageslast, bis, ohnePauseBis) ?? 0) >= ACWR_MIN_TAGE;
}

/** Der Zusatz, wo sie genannt wird und nicht traegt. */
export const RAMPE_NICHT_TRAGFAEHIG = "sagt noch nichts: weniger als 6 Wochen Daten, die Fitness startet bei null";

/** Der Satz dazu, wo die Load Ratio genannt wird und nicht traegt. */
export const ACWR_NICHT_TRAGFAEHIG = `nicht aussagekraeftig: weniger als 6 Wochen Daten oder Fitness unter ${ACWR_MIN_CTL} — kein Grund fuer eine Entlastung`;
/** Der Satz bei Volumensprung und Form, wenn das Flag ruht. */
export const FLAG_RUHT = `zaehlt nicht: bei weniger als 6 Wochen Daten oder Fitness unter ${ACWR_MIN_CTL} gilt die Grenze des Wochenumfangs`;
/** 5.4: Wochenvolumen-Sprung > 10 %. */
export const VOLUME_JUMP_PCT = 10;
/** 5.4: TSB faellt seit > 5 Tagen. */
export const TSB_NEGATIVE_DAYS = 5;

/**
 * 5.4, drittes Kriterium: TSB FAELLT seit mehr als 5 Tagen — nicht "ist negativ".
 * Negatives TSB ist im Aufbau der erwartete Zustand (5.1/16.1). Monoton fallend
 * (kleine Gegenbewegungen erlaubt) UND insgesamt deutlich tiefer als am Anfang.
 */
export function tsbFaelltLange(tsbSeries: readonly number[]): boolean {
  const tail = tsbSeries.slice(-(TSB_NEGATIVE_DAYS + 1));
  return (
    tail.length === TSB_NEGATIVE_DAYS + 1 &&
    tail[tail.length - 1] < tail[0] - 2 &&
    tail.every((v, i) => i === 0 || v <= tail[i - 1] + 1)
  );
}

export type InjuryKriterien = {
  volumeJump: boolean;
  tsbLongNegative: boolean;
  acwrHigh: boolean;
  /** Wie viele der drei aktiv sind — ab zwei steht das Flag (5.4). */
  anzahl: number;
  /**
   * Bei tiefer Grundlast ruht das ganze Flag (Trainingsgrundlagen, Load Ratio bei tiefer Grundlast), nicht nur die Load Ratio: dann sind
   * alle drei Kriterien aus, und es gelten die Grenze des Wochenumfangs und die
   * Mehrsignal-Logik (5.2). Bis zum 16.11.2026 fiel nur die Load Ratio weg, und
   * Volumensprung plus fallende Form ergaben bei Fitness 14 trotzdem "reduzieren"
   * (Pruefer-Befund).
   */
  ruht: boolean;
};

/**
 * Die drei Kriterien. `einheitenSpitze`: die Einheiten-Spitze der letzten 7 Tage
 * (5.4.1) zaehlt wie der Wochensprung als Volumen-Kriterium.
 */
export function injuryKriterien(a: {
  acwr: number | null;
  tsbSeries: readonly number[];
  wochenSprungPct: number | null;
  einheitenSpitze?: boolean;
  /** Traegt die Load Ratio (acwrTragfaehigAus)? false: sie ist kein Kriterium. Ohne Angabe zaehlt sie wie bisher. */
  acwrTragfaehig?: boolean;
}): InjuryKriterien {
  if (a.acwrTragfaehig === false) return { volumeJump: false, tsbLongNegative: false, acwrHigh: false, anzahl: 0, ruht: true };
  const acwrHigh = a.acwr != null && a.acwr > ACWR_THRESHOLD;
  const volumeJump = (a.wochenSprungPct != null && a.wochenSprungPct > VOLUME_JUMP_PCT) || a.einheitenSpitze === true;
  const tsbLongNegative = tsbFaelltLange(a.tsbSeries);
  return { volumeJump, tsbLongNegative, acwrHigh, anzahl: [volumeJump, tsbLongNegative, acwrHigh].filter(Boolean).length, ruht: false };
}

/**
 * Das Flag mit muskuloskelettalem Muster (R-68, 15.4): mindestens zwei Kriterien,
 * und der (muskuloskelettal gewichtete) Volumensprung ist eines davon. Dieselbe
 * Frage wie `mskFlag` in lib/coach.ts.
 */
export function mskFlagAus(k: InjuryKriterien): boolean {
  return k.anzahl >= 2 && k.volumeJump;
}
