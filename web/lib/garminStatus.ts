/**
 * Garmins Trainingsstatus als Wort — EINE Uebersetzung fuer Dashboard,
 * /analytics und /admin.
 *
 * Garmin liefert englische Konstanten (PRODUCTIVE, MAINTAINING_6,
 * OVERREACHING_...). Die deutschen Woerter sind die aus Garmins eigener App:
 * der Athlet liest auf der Uhr "Formerhalt", also steht hier nicht
 * "erhaltend". Ein ungemappter Schluessel bleibt lesbar, statt zu
 * verschwinden.
 *
 * Bewusst ohne Importe — die Datei wird von Server-Komponenten UND vom
 * Panel gelesen, und ein Modul ohne Abhaengigkeiten kann keinen Zyklus
 * erzeugen.
 */

export type StatusTon = "gut" | "warn" | "schlecht" | "neutral";

const STATUS_TEXT: Record<string, string> = {
  PRODUCTIVE: "produktiv",
  MAINTAINING: "Formerhalt",
  RECOVERY: "Erholung",
  UNPRODUCTIVE: "unproduktiv",
  DETRAINING: "Formverlust",
  OVERREACHING: "Überlastung",
  PEAKING: "Formhoch",
  NO_STATUS: "kein Urteil",
};

export function statusText(roh: string): { text: string; ton: StatusTon } {
  // WORTGRENZE, kein Teilstring: "UNPRODUCTIVE" enthaelt "PRODUCTIVE", und
  // ein reines includes() haette den unproduktiven Status gruen als
  // "produktiv" ausgegeben — genau das Urteil, das der Athlet sehen muesste,
  // in sein Gegenteil verkehrt. Garmin haengt Varianten-Nummern an
  // ("MAINTAINING_6"), deshalb zaehlt alles Nicht-Alphabetische als Grenze.
  const gross = roh.toUpperCase();
  const schluessel = Object.keys(STATUS_TEXT).find((k) => new RegExp(`(^|[^A-Z])${k}([^A-Z]|$)`).test(gross));
  const text = schluessel ? STATUS_TEXT[schluessel] : roh.replace(/_/g, " ").toLowerCase();
  const ton: StatusTon =
    schluessel === "PRODUCTIVE" || schluessel === "PEAKING"
      ? "gut"
      : schluessel === "OVERREACHING" || schluessel === "UNPRODUCTIVE" || schluessel === "DETRAINING"
        ? "schlecht"
        : schluessel === "RECOVERY"
          ? "warn"
          : "neutral";
  return { text, ton };
}
