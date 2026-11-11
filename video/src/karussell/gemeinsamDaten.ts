/**
 * Was in jedem Karussell gleich steht (KARUSSELL.md). Kein React hier: die Texte
 * liest auch die Pruefung (Marke & Recht).
 */

/** Das Angebot der Schlussfolie: die Probezeit, wie sie seit dem 05.11.2026 gilt. */
export const ANGEBOT = "14 Tage kostenlos, ohne Karte,|ab Abschluss der Einrichtung.";
export const KNOPF = "sniixx.com";

/** Steht auf jeder Folie mit einem Ausschnitt aus der App. */
export const APP_HINWEIS = "App-Ansicht aus dem Demo-Konto";

/** Die Reihe «Was sagt die Forschung?». */
export const FORSCHUNG = "Was sagt die Forschung?";

/** Markierungen der Schlagzeile entfernen (`|` bricht, `*…*` Hellrot), fuer die Pruefung. */
export const ohne = (t: string) => t.replace(/\*/g, "").replace(/\|/g, " ");
