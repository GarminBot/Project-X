/**
 * Uhrzeit und Dauer als Text.
 *
 * WARUM EINE EIGENE DATEI: beide Funktionen standen in
 * components/dashboard/TagesAchse.tsx, und lib/tagesachse.ts importierte sie
 * von dort. Eine Bibliothek, die von einer Komponente abhaengt, ist die
 * verkehrte Richtung — und praktisch faellt sie sofort auf: der Test-Loader
 * kann eine .tsx mit JSX nicht laden, also war die Urteilslogik ueber diesen
 * Umweg gar nicht pruefbar.
 */

/** Dezimalstunden als "HH:MM". 18.5 wird zu "18:30". */
export function uhrzeit(std: number): string {
  const h = Math.floor(std);
  const m = Math.round((std - h) * 60);
  if (m === 60) return `${String(h + 1).padStart(2, "0")}:00`;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Eine Dauer als Text: "45 Min", "1 Std 18 Min", "2 Std".
 *
 * NIE als Dezimalstunde. "1,3 h" stand an jedem Block des Wochenbandes und
 * ist die Angabe, die niemand im Kopf umrechnet — 78 Minuten oder 90?
 * Verwendet ueberall, wo eine einzelne Dauer oder eine Summe benannt wird:
 * Tagesachse, Wochenband, Wochenkacheln, Wochenvergleich.
 *
 * AUSNAHME sind Diagramm-ACHSEN (Wochenvolumen auf /analytics): eine Achse
 * braucht eine skalierbare Zahl, "1 Std 54 Min" als Achsenbeschriftung waere
 * unlesbar. Dort bleibt die Dezimalstunde — und die Vorlese-Zeile spiegelt
 * nur, was das Bild zeigt.
 */
export function dauerText(minuten: number): string {
  const m = Math.round(minuten);
  if (m < 60) return `${m} Min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  // Die Restminuten brauchen ihre Einheit: "1 Std 4" liest sich wie ein
  // abgeschnittener Satz, nicht wie eine Dauer.
  return rest === 0 ? `${h} Std` : `${h} Std ${rest} Min`;
}

/**
 * Die Tageszeit als Wort — fuer alles, was keine Uhrzeit behaupten darf.
 *
 * Liegt hier statt in der Achsen-Komponente, weil auch lib/tagesachse.ts sie
 * braucht: ein unscharfer Block traegt sein Wort aus dem PLAN mit, nicht aus
 * der Stelle, an der er gerade gezeichnet ist.
 */
export function tageszeitWort(std: number): string {
  if (std < 11) return "vormittags";
  if (std < 14) return "mittags";
  if (std < 18) return "nachmittags";
  return "abends";
}
