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

/**
 * Wohin es nach einem abgebrochenen oder gescheiterten Rueckruf von Google
 * geht. Lag ein Code im Cookie, geht er mit, und das Formular steht wieder
 * auf "Registrieren" mit dem Code im Feld: vorher landete der Neue auf /login
 * OHNE Code, registrierte sich per E-Mail und bekam 14 statt 30 Tage.
 */
export function loginNachGoogleAbbruch(cookieCode: string | null | undefined, gescheitert: boolean): string {
  const code = normalisiereCookieCode(cookieCode);
  const teile: string[] = [];
  if (gescheitert) teile.push("fehler=google");
  if (code) teile.push("neu=1", `einladung=${code}`);
  return teile.length > 0 ? `/login?${teile.join("&")}` : "/login";
}
