// Helfer — KEIN Test (kein .test.mjs).
//
// Der Test-Runner startet die Dateien parallel. Zwei Dateien lassen denselben
// Durchgang ueber ALLE Konten der Datenbank laufen: pruefePauseErinnerungen
// (lib/aboPauseErinnerung.ts) in tests/aboPause.test.mjs und in
// tests/aboKuendigung.test.mjs. Steht das Konto der einen schon da, waehrend die
// andere gerade durchgeht, verschickt die andere auch dessen Erinnerung. Jede geht nur
// einmal hinaus, der eigene Durchgang findet danach nichts mehr, und "genau eine
// Nachricht" wird "keine" (27.12.2026, in der vollen Suite rot, allein gruen).
// Diese Sperre laesst die zwei Stellen nacheinander laufen — dasselbe Muster wie
// tests/telegramSperre.mjs.
//
// Wer einen weiteren Test baut, der ein Konto mit auslaufender Pause anlegt und den
// Durchgang aufruft, nimmt dieselbe Sperre, VOR dem Anlegen des Kontos.
//
// Ein Advisory Lock auf einer EIGENEN Verbindung: er gilt, solange die
// Verbindung lebt, und faellt mit ihr — auch wenn ein Test abstuerzt.

import pg from "pg";

/** Nimmt die Sperre fuer den Erinnerungs-Durchgang; die Rueckgabe gibt sie frei (t.after). */
export async function pausenDurchgangExklusiv() {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  await c.query("select pg_advisory_lock(hashtext('tests:pausen-durchgang'))");
  return async () => {
    await c.query("select pg_advisory_unlock(hashtext('tests:pausen-durchgang'))").catch(() => null);
    await c.end().catch(() => null);
  };
}
