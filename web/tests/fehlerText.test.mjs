// Ein Kalender fiel zwoelf Tage lang aus, und die Spur zeigte nur SQL.
//
// Die Sync-Spur behaelt 200 Zeichen. Bei einem Datenbankfehler stammen die von
// Drizzle: "Failed query: insert into "calendar_events" ("id", "user_id", …" —
// reiner SQL-Rumpf. Die eigentliche Ursache steht in `cause`.
//
// In Produktion am 25.08. angetroffen: der Apple-Kalender "Privat" hatte seit
// dem 13.08. keinen Termin mehr geschrieben, waehrend der ICS-Feed desselben
// Athleten am selben Tag sauber lief. Die Diagnose existierte die ganze Zeit —
// sie mass nur das Falsche.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fehlerText } from "../lib/fehlerText.ts";

test("die Ursache steht vorn, nicht das SQL", async (t) => {
  await t.test("der echte Produktionsfall", () => {
    const drizzle = new Error(
      'Failed query: insert into "calendar_events" ("id", "user_id", "calendar_id", "external_id", "start_date", "start_time", "end_date", "end_time", "all_day", "busy", "title", "location", "owned_by_us", "updated_at") values ($1, $2, ...)',
      { cause: new Error('doppelter Schlüsselwert verletzt Unique-Constraint »calendar_events_calendar_external_unique«') },
    );
    const t200 = fehlerText(drizzle).slice(0, 200);
    // Der Punkt: nach dem Kuerzen auf 200 Zeichen muss die URSACHE noch da sein.
    assert.match(t200, /doppelter Schlüsselwert/);
  });

  await t.test("und das SQL bleibt trotzdem erhalten", () => {
    // Die Ursache sagt WAS, der aeussere Text sagt WO. Beides wird gebraucht.
    const e = new Error("Failed query: insert into x", { cause: new Error("NOT NULL verletzt") });
    assert.match(fehlerText(e), /NOT NULL verletzt/);
    assert.match(fehlerText(e), /Failed query/);
  });
});

test("ohne Ursache aendert sich nichts", async (t) => {
  await t.test("ein gewoehnlicher Fehler bleibt wie er ist", () => {
    assert.equal(fehlerText(new Error("Garmin-Sitzung abgelaufen")), "Garmin-Sitzung abgelaufen");
  });
  await t.test("eine Ursache mit demselben Text wird nicht verdoppelt", () => {
    const e = new Error("gleich", { cause: new Error("gleich") });
    assert.equal(fehlerText(e), "gleich");
  });
  await t.test("eine leere Ursache wird uebergangen", () => {
    assert.equal(fehlerText(new Error("aussen", { cause: new Error("") })), "aussen");
  });
  await t.test("eine Nicht-Fehler-Ursache ebenfalls", () => {
    assert.equal(fehlerText(new Error("aussen", { cause: "irgendwas" })), "aussen");
  });
  await t.test("und was gar kein Fehler ist, wird zu Text", () => {
    assert.equal(fehlerText("kaputt"), "kaputt");
    assert.equal(fehlerText(null), "null");
  });
});

test("beide Sync-Wege benutzen ihn", async (t) => {
  await t.test("der Anbieter-Sync", () => {
    const s = readFileSync(new URL("../lib/sync.ts", import.meta.url), "utf8");
    assert.match(s, /const text = fehlerText\(err\);/);
  });
  await t.test("und der Kalender-Sync, wo der Ausfall auftrat", () => {
    const s = readFileSync(new URL("../lib/calendar/sync.ts", import.meta.url), "utf8");
    assert.match(s, /const text = fehlerText\(err\);/);
  });
  await t.test("das Modul selbst hat keine Importe", () => {
    // Absicht: sync.ts importiert calendar/sync.ts bereits (SYNCERS). Laege
    // der Helfer in einer der beiden, waere der Rueckimport ein Zyklus.
    const s = readFileSync(new URL("../lib/fehlerText.ts", import.meta.url), "utf8");
    assert.equal(/^import /m.test(s), false, "fehlerText.ts hat Importe — damit ist ein Zyklus moeglich");
  });
});
