/**
 * Anker aus einer Ueberschrift: "Der Coach" -> "der-coach", "Ernährung" ->
 * "ernaehrung". Dieselbe Funktion fuer die Karten auf der Startseite (die
 * auf /funktionen#… verlinken) und die Abschnitte dort — sonst zeigt ein
 * Link ins Leere, sobald jemand eine Ueberschrift umschreibt.
 */
export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
