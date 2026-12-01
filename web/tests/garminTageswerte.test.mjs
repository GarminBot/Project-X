// Garmin-Tageswerte tolerant lesen (Chlauslauf-Audit, 01.12.2026): ein Tag
// ohne Messung ist kein Fehler.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { herzfrequenzWerte } = await import("../lib/garminTageswerte.ts");
const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("Herzfrequenz: heartRateValues null heisst keine Werte, kein Fehler", () => {
  assert.deepEqual(herzfrequenzWerte({ calendarDate: "2026-11-30", heartRateValues: null }), []);
  assert.deepEqual(herzfrequenzWerte({}), []);
  assert.deepEqual(herzfrequenzWerte(null), []);
  assert.deepEqual(herzfrequenzWerte({ heartRateValues: [[1, 52], [2, null], [3, 61], "kaputt", [4]] }), [52, 61]);
});

test("Verdrahtung: die Herzfrequenz geht nicht mehr ueber das Schema des SDK", () => {
  const g = lies("lib/garminConnect.ts");
  assert.doesNotMatch(g, /sdk\.health\.getHeartRate\(/, "das SDK wirft bei heartRateValues: null");
  assert.match(g, /garminRawGet\(userId, `\/wellness-service\/wellness\/dailyHeartRate\/\$\{displayName\}`, \{ date: iso \}\)/);
  assert.match(g, /const values = herzfrequenzWerte\(hr\);/);
});

test("HRV: keine Zusammenfassung oder leere Felder sind kein Fehler, nur ein fremdes Feld ist ein unbekanntes Format", async () => {
  const { hrvAusAntwort } = await import("../lib/garminTageswerte.ts");
  assert.deepEqual(hrvAusAntwort({ hrvSummary: { lastNightAvg: 48, weeklyAvg: 50 } }), { art: "wert", wert: 48 });
  assert.deepEqual(hrvAusAntwort({ hrvSummary: { lastNightAvg: null, weeklyAvg: 51 } }), { art: "wert", wert: 51 });
  assert.deepEqual(hrvAusAntwort(null), { art: "leer" }, "Uhr ohne HRV");
  assert.deepEqual(hrvAusAntwort({}), { art: "leer" });
  assert.deepEqual(hrvAusAntwort({ hrvSummary: { lastNightAvg: null, weeklyAvg: null } }), { art: "leer" });
  assert.deepEqual(hrvAusAntwort({ hrvSummary: { nachtMittel: 48 } }), { art: "unbekannt", felder: ["nachtMittel"] });
});

test("Verdrahtung HRV: kein Fehler mehr bei jedem Takt, das unbekannte Format einmal am Tag", () => {
  const g = lies("lib/garminConnect.ts");
  assert.doesNotMatch(g, /console\.error\(`[^`]*keine einzige HRV-Messung/, "die Meldung fuer Uhren ohne HRV ist zurueck");
  assert.match(g, /const lage = hrvAusAntwort\(payload\);/);
  assert.match(g, /if \(hrvUnbekannt && \(await einmalJeTag\(userId, "garmin", "hrvFormatGemeldet", heuteIso\)\)\) \{/);
});

test("einmalJeTag: einmal je Konto, Schluessel und Tag (gegen die lokale Datenbank)", async () => {
  const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
  for (const zeile of ENV.split(String.fromCharCode(10))) {
    if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
  assert.match(process.env.DATABASE_URL ?? "", /@(localhost|127\.0\.0\.1)/, "nur gegen eine lokale Datenbank");
  const { randomUUID } = await import("node:crypto");
  const { db } = await import("../db/index.ts");
  const { users, connections } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { einmalJeTag } = await import("../lib/repo.ts");
  const id = randomUUID();
  await db.insert(users).values({ id, email: `einmal-${id}@test.invalid`, name: "Einmal" });
  try {
    await db.insert(connections).values({ userId: id, provider: "garmin", meta: { gesperrtBis: null } });
    assert.equal(await einmalJeTag(id, "garmin", "hrvFormatGemeldet", "2026-12-01"), true);
    assert.equal(await einmalJeTag(id, "garmin", "hrvFormatGemeldet", "2026-12-01"), false, "am selben Tag nochmal");
    assert.equal(await einmalJeTag(id, "garmin", "andererSchluessel", "2026-12-01"), true);
    assert.equal(await einmalJeTag(id, "garmin", "hrvFormatGemeldet", "2026-12-02"), true, "am naechsten Tag wieder");
    const [c] = await db.select({ meta: connections.meta }).from(connections).where(eq(connections.userId, id));
    assert.equal(c.meta.gesperrtBis, null, "die anderen Schluessel bleiben stehen");
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});
