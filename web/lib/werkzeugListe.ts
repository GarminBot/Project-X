// Eine Liste aus einer Werkzeug-Eingabe, so wie das Modell sie schickt.
//
// Das Schema verlangt eine Liste, die Modelle halten sich aber nicht immer
// daran. GLM-5.3 Flash schickte am 30.10.2026 im Web-Chat (Nachricht mit Bild)
// eine einzelne Plan-Operation als Objekt statt als Liste. `input.operations
// ?? []` liess das durch: `.length` war undefined, die Leer-Pruefung griff
// nicht, und `for … of` warf "is not iterable". Der Aufruf scheiterte als
// "unerwarteter Fehler", das Modell brauchte drei Runden.
//
// Ein einzelnes Objekt ist eindeutig gemeint, eine Liste als JSON-Text auch.
// Alles andere — Zahl, freier Text, null oder ein Text als Listeneintrag — ist
// keine Operation und faellt weg, statt spaeter beim Lesen eines Feldes zu
// werfen.
//
// Ohne Importe: lib/massnahmeHorizont.ts liegt neben coachTools und darf nichts
// Schweres laden (tests/werkzeugImportKreis.test.mjs).

export function listeAusEingabe<T extends object>(roh: unknown): T[] {
  let wert = roh;
  if (typeof wert === "string") {
    try {
      wert = JSON.parse(wert);
    } catch {
      return [];
    }
  }
  if (Array.isArray(wert)) {
    return wert.filter((x): x is T => x !== null && typeof x === "object" && !Array.isArray(x));
  }
  if (wert !== null && typeof wert === "object") return [wert as T];
  return [];
}

/** Eine ausdruecklich leere Liste, auch als JSON-Text. Eine, aus der nichts zu lesen war («verschieb den Lauf»), ist keine. */
export const leereListe = (roh: unknown): boolean => (Array.isArray(roh) ? roh.length === 0 : typeof roh === "string" && /^\s*\[\s*\]\s*$/.test(roh));

/**
 * Rechnet dieser Aufruf von edit_planned_workouts nur durch, ohne zu speichern (28.12.2026)? Auch
 * «"true"» als Text: im Zweifel wird nichts geschrieben. Eine leere Liste aendert nichts und ist
 * die Frage nach dem Stand der Wochen (lib/planAenderungNetz.ts rechneDurch).
 */
export const nurProbe = (input: unknown): boolean => {
  const e = input as { nurPruefen?: unknown; operations?: unknown } | null | undefined;
  return e?.nurPruefen === true || e?.nurPruefen === "true" || leereListe(e?.operations);
};
