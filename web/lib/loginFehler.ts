// Die Texte hinter ?fehler=… auf /login.
//
// ── WARUM EIN EIGENES MODUL ────────────────────────────────────────────────
// Mehrere Stellen leiten mit ?fehler=… auf /login um (die Google-Routen, der
// Bestaetigungslink, der Proxy). Die Texte lagen im Formular, und zwar nur
// fuer EINEN der Werte — die beiden Google-Faelle wurden verschluckt: der
// Athlet landete auf der Anmeldemaske und sah gar nichts, als haette sein
// Klick nichts getan.
//
// Als eigenes Modul ohne Importe, damit ein Waechter-Test die Gegenrichtung
// pruefen kann: dass zu jedem ?fehler=…, das im Code erzeugt wird, hier ein
// Text steht. Eine neue Weiterleitung ohne Text faellt dann auf, statt
// stillschweigend nichts anzuzeigen.

export const LOGIN_FEHLER: Record<string, string> = {
  // Kommt aus /api/auth/bestaetigen, wenn ein Link abgelaufen, schon benutzt
  // oder gefaelscht war. Die drei Faelle werden bewusst nicht unterschieden.
  bestaetigung:
    "Dieser Bestätigungslink gilt nicht mehr. Registrier dich einfach nochmal mit derselben Adresse — dann kommt ein neuer.",
  // Der Rueckweg von Google ist gescheitert. Der Grund steht serverseitig im
  // Log; dem Athleten hilft er nicht, ihm hilft der zweite Weg.
  google:
    "Die Anmeldung über Google hat nicht geklappt. Versuch es nochmal — oder melde dich mit E-Mail und Passwort an.",
  // Der Knopf war da, der Anbieter ist aber nicht eingerichtet. Das ist ein
  // Fehler des Betreibers, nicht des Athleten — deshalb kein Rat, es erneut
  // zu versuchen.
  "google-aus":
    "Die Anmeldung über Google ist auf dieser Instanz nicht eingerichtet. Nimm E-Mail und Passwort.",
};

export function loginFehlerText(schluessel: string | null | undefined): string | null {
  if (!schluessel) return null;
  return LOGIN_FEHLER[schluessel] ?? null;
}
