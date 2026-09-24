/**
 * Wer Sniixx anbietet — die EINE Stelle im Code.
 *
 * Gelesen vom Fuss jeder Mail (lib/mailLayout.ts) und als Vorgabe fuer die
 * Antwortadresse (lib/mail.ts). Die Rechtstexte (content/impressum.md,
 * datenschutz.md, agb.md), die Kontaktadresse der Website
 * (site/content/kontakt.md) und /.well-known/security.txt nennen dieselben
 * Angaben als Text; tests/anbieter.test.mjs haelt alle gleich.
 *
 * Bis zum 24.09.2026 standen drei Kontaktadressen nebeneinander: die private
 * iCloud-Adresse in den Rechtstexten, info@ als Antwortadresse der Mails und
 * hallo@ auf der Website. Entschieden: info@sniixx.com, ueberall.
 */
export const ANBIETER = {
  firma: "Sniixx Intelligence",
  strasse: "Haltenstrasse 10",
  ort: "5444 Künten",
  land: "Schweiz",
  mail: "info@sniixx.com",
} as const;

/** "Sniixx Intelligence, Haltenstrasse 10, 5444 Künten, Schweiz" */
export function anbieterZeile(): string {
  return `${ANBIETER.firma}, ${ANBIETER.strasse}, ${ANBIETER.ort}, ${ANBIETER.land}`;
}
