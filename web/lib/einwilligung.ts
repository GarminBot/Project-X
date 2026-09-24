/**
 * Die Einwilligung vor der Nutzung (24.09.2026, RELEASE-CHECKLISTE.md 6).
 *
 * Bis dahin behauptete die Datenschutzerklaerung eine ausdrueckliche
 * Einwilligung in die Verarbeitung von Gesundheitsdaten, "die du mit dem
 * Verbinden eines Geraets erteilst" — die App holte sie nirgends ein und
 * speicherte nichts. Die Registrierung fragte weder AGB noch Alter ab, und
 * wer sich mit Google anmeldete, sah nicht einmal ein Formular.
 *
 * Entschieden am 24.09.: EIN Schritt (/einwilligung) vor der Einrichtung,
 * fuer neue UND bestehende Konten. Er fragt zwei Dinge, getrennt, weil das
 * eine eine Einwilligung ist und das andere ein Vertrag:
 *   1. Gesundheitsdaten (Art. 9 DSGVO, besonders schuetzenswerte
 *      Personendaten nach DSG) samt Auswertung durch KI-Sprachmodelle,
 *   2. AGB und Mindestalter 16.
 * Gespeichert werden der Zeitpunkt UND die Fassung — der Stand von AGB und
 * Datenschutzerklaerung —, sonst belegt der Nachweis nur, DASS jemand
 * zugestimmt hat, nicht wozu.
 *
 * Wer noch nicht eingewilligt hat, landet beim naechsten Oeffnen von
 * Dashboard, Plan, Coach oder Einrichtung hier (einwilligungsAdresse). Das
 * Profil bleibt ohne Einwilligung erreichbar: exportieren und loeschen muss
 * gehen, auch — gerade — wer nicht einverstanden ist.
 *
 * Importfrei, damit der Test die Regeln direkt ausfuehrt.
 */

const MONATE: Record<string, string> = {
  januar: "01",
  februar: "02",
  märz: "03",
  maerz: "03",
  april: "04",
  mai: "05",
  juni: "06",
  juli: "07",
  august: "08",
  september: "09",
  oktober: "10",
  november: "11",
  dezember: "12",
};

/** "Stand: 24. September 2026" (erste solche Zeile) -> "2026-09-24"; null ohne lesbare Zeile. */
export function standAus(text: string): string | null {
  const m = /^Stand:\s*(\d{1,2})\.\s*([A-Za-zÄÖÜäöü]+)\s+(\d{4})\s*$/m.exec(text);
  if (!m) return null;
  const monat = MONATE[m[2].toLowerCase()];
  if (!monat) return null;
  return `${m[3]}-${monat}-${m[1].padStart(2, "0")}`;
}

/**
 * Welche Texte galten: "agb 2026-09-24 · datenschutz 2026-09-24". Ohne
 * lesbaren Stand steht "unbekannt" da — lieber ehrlich als ein erfundenes Datum.
 */
export function einwilligungsFassung(texte: { agb: string; datenschutz: string }): string {
  return `agb ${standAus(texte.agb) ?? "unbekannt"} · datenschutz ${standAus(texte.datenschutz) ?? "unbekannt"}`;
}

/** Nur die AGB — fuer den Nachweis an der Kasse. */
export function agbFassung(agb: string): string {
  return `agb ${standAus(agb) ?? "unbekannt"}`;
}

/**
 * Wohin es nach der Einwilligung weitergeht. Nur ein Pfad in der App — nie
 * eine fremde Adresse ("//boese.example" ist fuer den Browser eine!) und nie
 * zurueck auf /einwilligung selbst.
 */
export function einwilligungsZiel(weiter: unknown): string {
  if (typeof weiter !== "string") return "/";
  if (!/^\/(?![/\\])[A-Za-z0-9/_\-?=&#.%]*$/.test(weiter)) return "/";
  if (weiter === "/einwilligung" || weiter.startsWith("/einwilligung?") || weiter.startsWith("/einwilligung/")) return "/";
  return weiter;
}

/** Die Adresse des Schritts, wenn er noch fehlt — sonst null. */
export function einwilligungsAdresse(profil: { einwilligungAm: Date | null }, hier: string): string | null {
  if (profil.einwilligungAm) return null;
  return `/einwilligung?weiter=${encodeURIComponent(einwilligungsZiel(hier))}`;
}
