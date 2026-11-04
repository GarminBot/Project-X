// Das Cookie, das einen Einladungs- oder Aktionscode über die Anmeldung mit
// Google hinweg festhält.
//
// Wer über den QR-Code eines Flyers kommt, landet auf /login mit gefülltem
// Code-Feld. Wählt er dort „Mit Google anmelden“, geht es über Google zurück
// nach /willkommen — ein Feld im Formular überlebt das nicht, ein Cookie
// schon. Gesetzt wird es von /api/auth/google, gelesen von /willkommen (füllt
// das Feld vor) und gelöscht, sobald das Konto steht (lib/willkommenAction.ts).
// Es trägt nur den Code, keine Personendaten.
//
// Eigenes Modul OHNE Importe, damit Route, Seite, Aktion und Test denselben
// Namen benutzen (wie lib/partnerEinladungCookie.ts).

export const CODE_COOKIE = "sx_code";

/** Eine Stunde — so lange dauert eine Anmeldung über Google, die noch ernst gemeint ist. */
export const CODE_COOKIE_SEKUNDEN = 60 * 60;

/** Gross, ohne Trennzeichen, höchstens 40 Zeichen — dieselbe Form wie im Code-Feld. */
export function normalisiereCookieCode(code: string | null | undefined): string {
  return (code ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 40);
}
