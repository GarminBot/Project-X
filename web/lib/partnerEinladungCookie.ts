// Das Cookie, das eine Trainingspartner-Einladung ueber Anmeldung oder
// Registrierung hinweg festhaelt.
//
// Der Link kommt per WhatsApp und wird meist von jemandem geoeffnet, der noch
// kein Konto hat. Registrierung, Mailbestaetigung, Google-Anmeldung und die
// Einrichtung in zehn Schritten liegen dazwischen — ein Query-Parameter
// ueberlebt das nicht, ein Cookie schon. Gesetzt wird es von
// /api/freunde/einladung/merken, gelesen und geloescht von
// /api/freunde/einladung/weiter (vom Dashboard aufgerufen). Es traegt nur den
// Code, keine Personendaten.
//
// Eigenes Modul OHNE Importe, damit die Seite, die Routen und der Test
// denselben Namen benutzen, statt ihn dreimal zu tippen.

export const PARTNER_EINLADUNG_COOKIE = "partner_einladung";

/** Sieben Tage — laenger dauert keine Registrierung, die noch ernst gemeint ist. */
export const PARTNER_EINLADUNG_COOKIE_SEKUNDEN = 7 * 24 * 60 * 60;

/** Gross, ohne Trennzeichen — dieselbe Form, in der die Codes gespeichert sind (lib/invites.ts). */
export function normalisierePartnerCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 40);
}
