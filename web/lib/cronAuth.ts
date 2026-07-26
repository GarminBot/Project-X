// Zugangsprüfung für die Cron-Endpunkte.
//
// Neben dem Bearer-Header (so ruft GitHub Actions auf) wird auch ein
// secret-Query-Parameter akzeptiert. Grund: ohne das lässt sich von aussen
// NICHT feststellen, woran es liegt, wenn die automatische Prüfung nicht
// läuft — kommt der Aufruf gar nicht an, oder wird er wegen eines falschen
// Geheimnisses abgewiesen? Mit dem Query-Parameter kann der Betreiber die
// Adresse einmal im Browser öffnen und sieht sofort die Antwort.
//
// Sicherheitlich dieselbe Klasse wie das persönliche Token beim
// Apple-Health-Ingest: wer das Geheimnis hat, darf ohnehin auslösen. Es
// steht in der URL statt im Header, taucht also in Server-Logs auf — dafür
// ist es ein Wert, den nur der Betreiber kennt und jederzeit wechseln kann.
export function isAuthorizedCronCall(req: Request): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;

  const header = req.headers.get("authorization");
  if (header === `Bearer ${expected}`) return true;

  const fromQuery = new URL(req.url).searchParams.get("secret");
  return fromQuery === expected;
}
