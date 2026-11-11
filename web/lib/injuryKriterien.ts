// Die drei Kriterien des Injury-Risk-Flags (5.4) — rein, an EINER Stelle.
//
// Bis zum 11.11.2026 standen sie nur in detectOverload (lib/overload.ts), und das
// Modul laedt Datenbank und Coach. Die Fundamentphase (lib/fundament.ts) braucht
// dieselbe Frage fuer jede Woche ihres Fensters ("ohne muskuloskelettales Flag",
// 11.4 Kriterium 1) — eine zweite Fassung haette dort anders gerechnet als der
// Coach. Jetzt lesen beide hier.

/** 5.6: Load Ratio > 1,5. */
export const ACWR_THRESHOLD = 1.5;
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
}): InjuryKriterien {
  const acwrHigh = a.acwr != null && a.acwr > ACWR_THRESHOLD;
  const volumeJump = (a.wochenSprungPct != null && a.wochenSprungPct > VOLUME_JUMP_PCT) || a.einheitenSpitze === true;
  const tsbLongNegative = tsbFaelltLange(a.tsbSeries);
  return { volumeJump, tsbLongNegative, acwrHigh, anzahl: [volumeJump, tsbLongNegative, acwrHigh].filter(Boolean).length };
}

/**
 * Das Flag mit muskuloskelettalem Muster (R-68, 15.4): mindestens zwei Kriterien,
 * und der (muskuloskelettal gewichtete) Volumensprung ist eines davon. Dieselbe
 * Frage wie `mskFlag` in lib/coach.ts.
 */
export function mskFlagAus(k: InjuryKriterien): boolean {
  return k.anzahl >= 2 && k.volumeJump;
}
