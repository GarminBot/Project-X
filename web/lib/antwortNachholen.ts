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

export type VerlaufZeile = { role: string; content: string; createdAt: Date };

export type Nachgeholt = {
  /** Die Nachricht des Athleten steht im Verlauf — der Server hat sie bekommen. */
  angekommen: boolean;
  /** Die erste Coach-Nachricht danach, oder null, solange der Zug noch laeuft. */
  antwort: string | null;
};

/** Wie weit zurueck die Nachricht des Athleten gesucht wird. */
export const NACHHOLEN_FENSTER_MS = 15 * 60_000;

/**
 * Sucht im Verlauf (aufsteigend nach Zeit) die JUENGSTE Nachricht des
 * Athleten, die mit `text` beginnt (der Server haengt einen Anhang-Hinweis
 * an), und die erste Coach-Nachricht danach.
 *
 * Ohne Text (nur ein Anhang) zaehlt die juengste Nachricht mit Anhang-Hinweis.
 */
export function antwortNachNachricht(verlauf: VerlaufZeile[], text: string, jetzt: Date = new Date()): Nachgeholt {
  const ab = jetzt.getTime() - NACHHOLEN_FENSTER_MS;
  const gesucht = text.trim();
  let index = -1;
  for (let i = verlauf.length - 1; i >= 0; i--) {
    const z = verlauf[i];
    if (z.role !== "user" || z.createdAt.getTime() < ab) continue;
    const passt = gesucht ? z.content.trim().startsWith(gesucht) : z.content.includes("📎");
    if (passt) {
      index = i;
      break;
    }
  }
  if (index < 0) return { angekommen: false, antwort: null };
  const antwort = verlauf.slice(index + 1).find((z) => z.role === "assistant" && z.content.trim());
  return { angekommen: true, antwort: antwort?.content ?? null };
}
