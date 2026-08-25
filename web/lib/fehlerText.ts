// Die AUSSAGEKRAEFTIGEN Zeichen einer Fehlermeldung.
//
// ── WARUM DAS EINE EIGENE DATEI IST ────────────────────────────────────────
//
// Sie hat KEINE Importe. Das ist Absicht: gebraucht wird sie in lib/sync.ts
// UND in lib/calendar/sync.ts, und sync.ts importiert calendar/sync.ts bereits
// (ueber die SYNCERS-Karte). Ein Rueckimport waere ein Zyklus.
//
// ── DAS PROBLEM ────────────────────────────────────────────────────────────
//
// Die Sync-Spur behaelt 200 Zeichen. Bei einem Datenbankfehler stammen die von
// Drizzle und lauten:
//
//   Failed query: insert into "calendar_events" ("id", "user_id", "calendar_id",
//   "external_id", "start_date", "start_time", "end_date", "end_time", …
//
// Also reiner SQL-Rumpf. Die eigentliche Ursache — "NULL-Wert verletzt
// Not-Null-Constraint", "doppelter Schluessel", was auch immer — steht in
// `cause` und war damit NIE zu sehen.
//
// In Produktion am 25.08. angetroffen: der Apple-Kalender "Privat" hatte seit
// dem 13.08. keinen einzigen Termin mehr geschrieben. Zwoelf Tage, unbemerkt.
// Die Spur existierte die ganze Zeit — sie zeigte nur die falsche Haelfte.
//
// Das ist dieselbe Fehlerklasse, die dieses Projekt schon mehrfach beschaeftigt
// hat: nicht "es gibt keine Diagnose", sondern "die Diagnose misst das
// Falsche".

/**
 * Fehlertext mit der Ursache zuerst.
 *
 * Beides bleibt erhalten: die Ursache sagt WAS, der aeussere Text sagt WO.
 * Wird der Text spaeter gekuerzt, ueberlebt damit der wichtigere Teil.
 */
export function fehlerText(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const ursache = err.cause;
  if (ursache instanceof Error && ursache.message && ursache.message !== err.message) {
    return `${ursache.message} — ${err.message}`;
  }
  return err.message;
}
