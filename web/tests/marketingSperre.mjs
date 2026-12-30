// Helfer — KEIN Test (kein .test.mjs).
//
// Der Test-Runner startet die Dateien parallel. Mehrere Dateien stellen aber
// dieselben GLOBALEN Zeilen um: die Marketing-Einstellungen (Kurse, Konten)
// und den Stand des Marketing-Bots (engine_settings). Diese Sperre laesst sie
// nacheinander laufen.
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
