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

test("Body Battery beim Erst-Sync: Abschnitte von hoechstens 28 Tagen, lueckenlos", async () => {
  const { bodyBatteryAbschnitte, BODY_BATTERY_MAX_TAGE } = await import("../lib/garminTageswerte.ts");
  assert.equal(BODY_BATTERY_MAX_TAGE, 28);
  const tag = (d) => d.toISOString().slice(0, 10);
  const teile = bodyBatteryAbschnitte(new Date("2026-09-26T10:00:00Z"), new Date("2026-11-25T10:00:00Z"));
  assert.deepEqual(
    teile.map((t) => [tag(t.start), tag(t.end)]),
    [
      ["2026-09-26", "2026-10-23"],
      ["2026-10-24", "2026-11-20"],
      ["2026-11-21", "2026-11-25"],
    ],
    "der Zeitraum, der mit 400 scheiterte",
  );
  for (const t of teile) assert.ok((t.end - t.start) / 86_400_000 + 1 <= 28);
  const kurz = bodyBatteryAbschnitte(new Date("2026-11-24T10:00:00Z"), new Date("2026-12-01T10:00:00Z"));
  assert.equal(kurz.length, 1, "der normale Lauf (7 Tage) bleibt eine Abfrage");

  const g = lies("lib/garminConnect.ts");
  assert.match(g, /for \(const abschnitt of bodyBatteryAbschnitte\(healthSince, new Date\(\)\)\) \{/);
  assert.doesNotMatch(g, /getBodyBattery\(\{ start: healthSince, end: new Date\(\) \}\)/, "wieder alles in einer Abfrage");
});

test("Body Battery: scheitert ein Abschnitt, bleiben die gelungenen — der Fehler kommt einmal", () => {
  const g = lies("lib/garminConnect.ts");
  const schleife = g.slice(g.indexOf("for (const abschnitt of bodyBatteryAbschnitte("), g.indexOf("const bodyBattery: unknown = teile;"));
  assert.match(schleife, /try \{\n\s*const r = await sdk\.health\.getBodyBattery\(abschnitt\);/, "der Abruf steht nicht im eigenen try");
  assert.match(schleife, /abschnittFehler \?\?= err;/, "nur der erste Fehler wird gemeldet");
  assert.match(g, /if \(abschnittFehler\) meldeBodyBatteryFehler\(abschnittFehler\);\n\s*const bodyBattery: unknown = teile;/, "die gelungenen Teile gehen trotzdem weiter");
});
