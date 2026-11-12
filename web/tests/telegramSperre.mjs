// Helfer — KEIN Test (kein .test.mjs).
//
// Der Test-Runner startet die Dateien parallel. Zwei Dateien schreiben dieselbe
// GLOBALE Zeile: engine_settings mit id "telegram" (lib/telegramWebhook.ts,
// TELEGRAM_SETTINGS_ID) — tests/telegramKnoepfe.test.mjs setzt sie fuer die
// Webhook-Faelle und stellt sie danach zurueck, tests/telegramSelbstsicherung.test.mjs
// loescht und setzt sie in fast jedem Test. Lief die zweite, waehrend die erste
// zwischen zwei Aufrufen von pruefeWebhookAdresse stand, war der gemerkte Stand weg,
// und "danach kein Netzaufruf mehr" wurde "neu-registriert" (12.11.2026, in der
// vollen Suite rot, allein gruen; nachgestellt: 1 von 8 gemeinsamen Laeufen rot).
// Es trifft auch die andere Richtung: am 10.11. war in telegramSelbstsicherung
// "aus 20 Aufrufen wird EIN setWebhook" rot. Diese Sperre laesst die zwei
// nacheinander laufen — dasselbe Muster wie tests/marketingSperre.mjs.
//
// Wer einen weiteren Test baut, der diese Zeile schreibt (auch ueber
// istEchterTelegramAufruf oder pruefeWebhookAdresse), nimmt dieselbe Sperre.
//
// Ein Advisory Lock auf einer EIGENEN Verbindung: er gilt, solange die
// Verbindung lebt, und faellt mit ihr — auch wenn ein Test abstuerzt.

import pg from "pg";

/** Nimmt die Sperre fuer die globale Telegram-Zeile; die Rueckgabe gibt sie frei. */
export async function telegramExklusiv() {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  await c.query("select pg_advisory_lock(hashtext('tests:telegram-global'))");
  return async () => {
    await c.query("select pg_advisory_unlock(hashtext('tests:telegram-global'))").catch(() => null);
    await c.end().catch(() => null);
  };
}
