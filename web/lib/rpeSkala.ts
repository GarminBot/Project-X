// Die Skala fuer das Empfinden nach dem Training (Session-RPE, Abschnitt 5.3).
//
// EINE Stelle fuer Wort und Hinweis: die Knoepfe in Telegram, die Skala im
// Web-Chat und die Schnellantwort auf eine getippte Zahl sagen dasselbe. Vor
// dem 25.09.2026 stand die Einordnung nur in lib/engines/quickReply.ts.
//
// IMPORTFREI: der Web-Chat (Client) laedt sie genauso wie der Server.

export const RPE_MIN = 1;
export const RPE_MAX = 10;

/** Steht bei der Frage, damit die Zahl etwas heisst. */
export const RPE_HINWEIS = "1 = sehr locker · 10 = am Limit";

/** Eine ganze Zahl von 1 bis 10? */
export function istRpe(wert: unknown): wert is number {
  return typeof wert === "number" && Number.isInteger(wert) && wert >= RPE_MIN && wert <= RPE_MAX;
}

/** Das Wort zur Zahl — dieselben Stufen wie seit jeher in der Schnellantwort. */
export function rpeWort(wert: number): string {
  return wert <= 3 ? "locker" : wert <= 5 ? "moderat" : wert <= 7 ? "fordernd" : wert <= 9 ? "hart" : "am Limit";
}

/** "Anstrengung 7/10 · fordernd" — am Knopf nach dem Tipp und in der Skala im Web-Chat. */
export function rpeBestaetigung(wert: number): string {
  return `Anstrengung ${wert}/10 · ${rpeWort(wert)}`;
}
