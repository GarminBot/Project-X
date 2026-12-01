// Wann "Weiter" in einem Schritt der Einrichtung gesperrt ist — rein, damit
// ein Test es pruefen kann (die Schritte selbst sind Client-Komponenten).

/**
 * Schritt "Ziel": es braucht einen Satz oder einen eingetragenen Wettkampf.
 * Gezaehlt wird der GETIPPTE Text, nicht der gespeicherte: gespeichert wird
 * vor dem Weitergehen ohnehin (lib/feldSpeicher.ts). Vorher hing die Sperre am
 * gespeicherten Wert, der erst bei onBlur kam — am Handy sah der Neue nach dem
 * Tippen einen grauen Knopf.
 */
export function zielBlockiert(z: { text: string; rennen: number; formOffen: boolean; name: string; datum: string }): string | null {
  // Ein offenes Wettkampfformular mit Inhalt ging beim Weitergehen still
  // verloren. Still eintragen waere die andere Luege (vielleicht wollte er
  // abbrechen) — also fragt der Knopf, bis er sich entschieden hat.
  if (z.formOffen && (z.name.trim() || z.datum)) return "Trag den Wettkampf ein oder brich ab.";
  if (z.text.trim() || z.rennen > 0) return null;
  return "Sag in einem Satz, worauf du hinarbeitest.";
}

/** Eine Zahl aus einem Feld der Einrichtung ("72,5" wie "72.5"); leer = keine Angabe. */
export function koerperZahl(s: string): number | null {
  const n = Number(s.replace(",", "."));
  return s.trim() && Number.isFinite(n) ? n : null;
}

/**
 * Eine Wahl (Sportart, Stunden, Coach) gilt erst, wenn sie gespeichert ist:
 * solange sie offen ist, bleibt "Weiter" gesperrt. Vorher stand im Funkloch
 * nur "nicht gespeichert" daneben, und es ging mit der Spaltenvorgabe weiter.
 */
export function wahlBlockiert(f: { offen: boolean; zustand: "ruht" | "laeuft" | "fertig" | "fehler" }): string | null {
  if (!f.offen) return null;
  return f.zustand === "fehler"
    ? "Deine Wahl ist noch nicht gespeichert. Tipp auf «Nochmal versuchen»."
    : "Einen Moment, deine Wahl wird gespeichert…";
}

/**
 * Schritt "Erfahrung": was schon gespeichert ist (Browser-Pruefung 01.12.2026).
 * Nach "Zurück" aus Schritt 5 standen die Antworten leer und "Weiter" war
 * gesperrt, obwohl das Level gespeichert und der Schritt erledigt war. Die
 * Seite und die Nachfrage beim Mount (leseErfahrungsStand) lesen beide hier:
 * ein Level nur, wenn der Schritt erledigt ist; vorbelegt wird nur, was
 * gespeichert ist (Trainingsjahre, Pause aus der Einrichtung) — Distanz und
 * Einheiten speichert der Schritt nicht, sie werden nicht geraten.
 */
export function erfahrungsStand(p: {
  erledigt: boolean;
  level: string | null | undefined;
  trainingAgeYears: number | null | undefined;
  fundament?: { quelle?: string | null; art?: string | null; pauseWochen?: number | null } | null;
}): { level: "einsteiger" | "amateur" | "elite" | null; jahre: number | null; pauseWochen: number | null } {
  const level = p.erledigt && (p.level === "einsteiger" || p.level === "amateur" || p.level === "elite") ? p.level : null;
  const f = p.fundament;
  return {
    level,
    jahre: p.trainingAgeYears ?? null,
    pauseWochen: f?.quelle === "einrichtung" && f.art === "wiedereinstieg" ? (f.pauseWochen ?? null) : null,
  };
}

export const LEVEL_NAME: Record<"einsteiger" | "amateur" | "elite", string> = {
  einsteiger: "Einsteiger",
  amateur: "Amateur",
  elite: "Elite",
};
