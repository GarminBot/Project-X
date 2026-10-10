// Helfer — KEIN Test (kein .test.mjs).
//
// Der Test-Runner startet die Dateien parallel. Drei Dateien stellen aber
// dieselben GLOBALEN Zeilen um: die Marketing-Einstellungen, den Schluessel
// der Claude-Code-Routinen und das Takt-Ergebnis (engine_settings). Lief
// eine, waehrend die andere einen neuen Schluessel erzeugte oder den Motor
// einer Rolle umstellte, scheiterte sie mit 401 oder 409 — allein liefen
// beide gruen (10.10.2026). Diese Sperre laesst sie nacheinander laufen.
//
// Ein Advisory Lock auf einer EIGENEN Verbindung: er gilt, solange die
// Verbindung lebt, und faellt mit ihr — auch wenn ein Test abstuerzt.

import pg from "pg";

/** Nimmt die Sperre fuer die globalen Marketing-Zeilen; die Rueckgabe gibt sie frei. */
export async function marketingExklusiv() {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  await c.query("select pg_advisory_lock(hashtext('tests:marketing-global'))");
  return async () => {
    await c.query("select pg_advisory_unlock(hashtext('tests:marketing-global'))").catch(() => null);
    await c.end().catch(() => null);
  };
}
