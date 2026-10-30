// Die gespeicherte Antwort nachholen, wenn der Strom im Browser abriss.
//
// ── DER ANLASS (Alain, Web-Chat, 18.10.2026) ────────────────────────────────
// Der Web-Chat streamt die Antwort. Riss die Verbindung ab — Safari meldet das
// als "Load failed" —, zeigte der Browser einen Fehler und legte die Nachricht
// zurueck ins Feld. Auf dem Server lief der Zug aber weiter, und die Antwort
// stand gespeichert im Verlauf. Alain schickte dieselbe Nachricht deshalb
// dreimal, der Coach antwortete dreimal, und Alain las: "Dein System haengt
// sich immer auf."
//
// Jetzt fragt der Browser nach einem Abriss nach (app/api/coach/antwort): ist
// die Nachricht angekommen, und steht schon eine Antwort dahinter? Erst wenn
// sie gar nicht angekommen ist, geht sie zurueck ins Feld.
//
// ── NUR DIESE NACHRICHT, NICHT EINE FRUEHERE GLEICHE ────────────────────────
// Ein Antwort-Chip "Ja", neun Minuten nach einem "Ja, aber nur 45 Min": mit
// einem Anfangsvergleich ueber 15 Minuten haette das Nachholen die ALTE Antwort
// als Antwort auf das neue "Ja" gezeigt (unabhaengige Pruefung vom 30.10.).
// Deshalb gilt nur eine Nachricht mit GENAU diesem Text, und nur aus dem
// Fenster seit dem Senden: der Browser schickt mit, wie lange das her ist
// (`seitMs`, auf seiner eigenen Uhr gemessen — so spielt ein Uhrenversatz
// zwischen Browser und Server keine Rolle).

export type VerlaufZeile = { role: string; content: string; createdAt: Date };

export type Nachgeholt = {
  /** Die Nachricht des Athleten steht im Verlauf — der Server hat sie bekommen. */
  angekommen: boolean;
  /** Die erste Coach-Nachricht danach, oder null, solange der Zug noch laeuft. */
  antwort: string | null;
};

/** Ohne `seitMs` (alter Browser-Stand): so weit zurueck. */
export const NACHHOLEN_FENSTER_MS = 15 * 60_000;
/** Spielraum fuer Netz und Verarbeitung vor dem Speichern. */
export const NACHHOLEN_SPIELRAUM_MS = 30_000;

/** Der Text, wie der Athlet ihn geschickt hat — ohne den Anhang-Hinweis, den der Server anhaengt. */
function ohneAnhangHinweis(gespeichert: string): string {
  return gespeichert.split("\n\n📎")[0].trim();
}

/**
 * Sucht im Verlauf (aufsteigend nach Zeit) die JUENGSTE Nachricht des
 * Athleten mit genau `text` (der Server haengt "\n\n📎 Name" fuer Anhaenge an)
 * und die erste Coach-Nachricht danach.
 *
 * Ohne Text (nur ein Anhang) zaehlt eine Nachricht, die nur aus dem
 * Anhang-Hinweis besteht.
 */
export function antwortNachNachricht(
  verlauf: VerlaufZeile[],
  text: string,
  opt: { jetzt?: Date; seitMs?: number } = {},
): Nachgeholt {
  const jetzt = opt.jetzt ?? new Date();
  const fenster = opt.seitMs != null && Number.isFinite(opt.seitMs) && opt.seitMs >= 0 ? opt.seitMs + NACHHOLEN_SPIELRAUM_MS : NACHHOLEN_FENSTER_MS;
  const ab = jetzt.getTime() - fenster;
  const gesucht = text.trim();
  let index = -1;
  for (let i = verlauf.length - 1; i >= 0; i--) {
    const z = verlauf[i];
    if (z.role !== "user" || z.createdAt.getTime() < ab) continue;
    const passt = gesucht ? ohneAnhangHinweis(z.content) === gesucht : ohneAnhangHinweis(z.content) === "" && z.content.includes("📎");
    if (passt) {
      index = i;
      break;
    }
  }
  if (index < 0) return { angekommen: false, antwort: null };
  const antwort = verlauf.slice(index + 1).find((z) => z.role === "assistant" && z.content.trim());
  return { angekommen: true, antwort: antwort?.content ?? null };
}
