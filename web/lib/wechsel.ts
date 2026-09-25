/**
 * Was sich beim Wechsel allein ueber APP_URL umstellt (WECHSEL-CHECKLISTE.md).
 *
 * Heute liegt die App auf sniixx.com und ist dort das oeffentliche Gesicht.
 * Nach dem Wechsel liegt dort die Website, die App auf app.sniixx.com. Bis zum
 * 25.09.2026 standen die zwei Unterschiede, die das fuer die App bedeutet, in
 * einem eigenen Zweig (wechsel-app), der am Wechselabend haette nachgezogen
 * werden muessen — er lag da schon 111 Commits hinter main. Jetzt liest die
 * App sie an APP_URL ab, wie schon den Suchindex (lib/indexierung.ts): wer
 * die Variable umstellt, stellt alles um, und zurueck genauso.
 *
 * Importfrei (bis auf indexierung.ts, das selbst importfrei ist), damit der
 * Test die Regel direkt ausfuehrt.
 */
import { HAUPTDOMAIN, appIstGesicht } from "./indexierung";

/**
 * Wohin die Wurzel fuehrt, wenn niemand angemeldet ist.
 *
 * Auf sniixx.com zur Startseite: TWINT verlangt, dass die Domain ohne Konto
 * eine Website zeigt (tests/twintAnforderungen.test.mjs). Auf app.sniixx.com
 * zur Anmeldung — die Startseite liegt dann auf der Website, und wer die App
 * direkt aufruft, will sich anmelden.
 */
export function wurzelOhneSitzung(appUrl: string): "/start" | "/login" {
  return appIstGesicht(appUrl) ? "/start" : "/login";
}

export type Rechtstext = "/impressum" | "/agb" | "/datenschutz";

/**
 * Wohin die Fusszeile der App fuer einen Rechtstext verlinkt.
 *
 * Solange die App die Hauptdomain ist, auf die eigene Seite. Danach auf die
 * Fassung der Website: zwei Fassungen desselben Textes unter zwei Adressen
 * waeren ein vermeidbares Risiko. Die Seiten der App bleiben trotzdem
 * bestehen — Apple, Stripe und Google haben sie verlinkt.
 */
export function rechtstextAdresse(pfad: Rechtstext, appUrl: string): string {
  return appIstGesicht(appUrl) ? pfad : `https://${HAUPTDOMAIN}${pfad}`;
}

/** Dasselbe als volle Adresse — fuer Mails, die keinen relativen Link kennen. */
export function rechtstextAbsolut(pfad: Rechtstext, appUrl: string): string {
  const ziel = rechtstextAdresse(pfad, appUrl);
  return ziel.startsWith("/") ? `${appUrl.replace(/\/+$/, "")}${ziel}` : ziel;
}
