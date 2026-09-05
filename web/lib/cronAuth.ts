// Zugangsprüfung für die Cron-Endpunkte (app/api/cron/*) — und NUR für die.
//
// Die internen Routen (app/api/internal/*) haben seit dem 05.09.2026 ein
// eigenes Geheimnis und einen eigenen Prüfer (lib/internalAuth.ts): sie nehmen
// eine fremde userId entgegen, und der hier erlaubte Query-Weg landet in Logs.
// Wer isAuthorizedCronCall auf einer internen Route einsetzt, fällt in
// tests/internalAuth.test.mjs.
//
// Neben dem Bearer-Header wird auch ein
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
import { gleich } from "./internalAuth";

export function isAuthorizedCronCall(req: Request): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;

  // Vergleich in konstanter Zeit (siehe lib/internalAuth.ts) — ein === auf
  // Strings verrät über die Laufzeit, wie viele Zeichen stimmten.
  const header = req.headers.get("authorization") ?? "";
  if (gleich(header, `Bearer ${expected}`)) return true;

  const fromQuery = new URL(req.url).searchParams.get("secret") ?? "";
  return gleich(fromQuery, expected);
}
