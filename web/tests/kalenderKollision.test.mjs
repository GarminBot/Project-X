// Ein Kalender stand zwoelf Tage still, weil DELETE und Unique-Key
// verschiedene Schluessel benutzten.
//
// replaceCalendarEvents raeumt nach DATUM ab (startDate <= bis && endDate >=
// von), der Unique-Key gilt aber ueber (calendarId, externalId). Eine Zeile
// ausserhalb des Fensters ueberlebt das DELETE — und kollidiert trotzdem,
// wenn der Anbieter dieselbe Kennung erneut liefert.
//
// In Produktion am 25.08. belegt: der Apple-Kalender hatte vier JAEHRLICHE
// Wiederholungen mit Datum 2019 und 2022 gespeichert (CalDAV meldet den
// Serien-Kopf mit dem URSPRUNGSdatum), das Fenster war 25.08.-15.09. Weil das
// eine Transaktion ist, blieb der GANZE Kalender auf dem Stand vom 13.08.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Kalenderdaten an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, calendars, calendarEvents, connections } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { replaceCalendarEvents } = await import("../lib/repo.ts");

async function aufbau() {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `kal-${id}@test.invalid`, passwordHash: "x", name: "Kal-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
  const conn = randomUUID();
  await db.insert(connections).values({ id: conn, userId: id, provider: "apple_calendar" });
  const kal = randomUUID();
  await db.insert(calendars).values({
    id: kal, userId: id, connectionId: conn, provider: "apple_calendar", externalId: "https://test.invalid/privat",
    name: "Privat", readEnabled: true, includeTitles: true,
  });
  return { id, kal };
}
const weg = (id) => db.delete(users).where(eq(users.id, id));

const termin = (externalId, startDate, title) => ({
  externalId, startDate, endDate: startDate, startTime: null, endTime: null,
  allDay: true, busy: false, title, location: null, ownedByUs: false, updatedAt: new Date(),
});

test("der Produktionsfall: eine Serie von 2019 blockiert das Fenster von 2026", async (t) => {
  const { id, kal } = await aufbau();
  try {
    // Erster Abruf, so wie er am 13.08. passierte: CalDAV meldet den
    // Serien-Kopf mit dem URSPRUNGSdatum.
    await replaceCalendarEvents(id, kal, "2026-08-13", "2026-09-03", [
      termin("6F4D6B1C-MAMI", "2019-02-28", "Mami Geburi"),
      termin("A87A4CF1-LAUF", "2026-08-14", "Gippingen Anmeldung"),
    ]);

    await t.test("beide Zeilen liegen da", async () => {
      const r = await db.select().from(calendarEvents).where(eq(calendarEvents.calendarId, kal));
      assert.equal(r.length, 2);
    });

    // Zweiter Abruf, zwoelf Tage spaeter: Fenster verschoben, die Serie kommt
    // mit DERSELBEN Kennung wieder — liegt aber ausserhalb des DELETE-Bereichs.
    await replaceCalendarEvents(id, kal, "2026-08-25", "2026-09-15", [
      termin("6F4D6B1C-MAMI", "2019-02-28", "Mami Geburi"),
      termin("NEU-TERMIN", "2026-08-28", "Zahnarzt"),
    ]);

    await t.test("der zweite Abruf wirft NICHT — das war zwoelf Tage lang der Ausfall", async () => {
      const r = await db.select().from(calendarEvents).where(eq(calendarEvents.calendarId, kal));
      const ids = r.map((x) => x.externalId).sort();
      // Alle drei, und das ist richtig so:
      // - MAMI: kam erneut, wurde aktualisiert statt zu kollidieren (der Fix).
      // - NEU-TERMIN: neu im zweiten Fenster.
      // - LAUF (14.08.): liegt AUSSERHALB des zweiten Fensters (25.08.-15.09.)
      //   und ueberlebt korrekt — das DELETE raeumt nur das abgerufene
      //   Fenster. Daten zu loeschen, die dieser Lauf gar nicht gesehen hat,
      //   waere Datenverlust, kein Aufraeumen.
      assert.deepEqual(ids, ["6F4D6B1C-MAMI", "A87A4CF1-LAUF", "NEU-TERMIN"]);
    });

    await t.test("und die ueberlebende Zeile wurde AKTUALISIERT, nicht verdoppelt", async () => {
      const r = await db.select().from(calendarEvents).where(eq(calendarEvents.calendarId, kal));
      const serie = r.filter((x) => x.externalId === "6F4D6B1C-MAMI");
      assert.equal(serie.length, 1, "die Kennung liegt doppelt in der Tabelle");
    });
  } finally {
    await weg(id);
  }
});

test("ein geaenderter Termin wird uebernommen, nicht nur geduldet", async (t) => {
  const { id, kal } = await aufbau();
  try {
    await replaceCalendarEvents(id, kal, "2026-08-25", "2026-09-15", [
      termin("X", "2019-03-01", "Alter Titel"),
    ]);
    await replaceCalendarEvents(id, kal, "2026-08-25", "2026-09-15", [
      termin("X", "2019-03-01", "Neuer Titel"),
    ]);
    await t.test("der Titel ist der neue", async () => {
      const [r] = await db.select().from(calendarEvents).where(eq(calendarEvents.calendarId, kal));
      assert.equal(r.title, "Neuer Titel");
    });
  } finally {
    await weg(id);
  }
});

test("REGRESSION: der Normalfall verhaelt sich unveraendert", async (t) => {
  const { id, kal } = await aufbau();
  try {
    await replaceCalendarEvents(id, kal, "2026-08-25", "2026-09-15", [
      termin("A", "2026-08-26", "Eins"),
      termin("B", "2026-08-27", "Zwei"),
    ]);
    await t.test("beide angelegt", async () => {
      const r = await db.select().from(calendarEvents).where(eq(calendarEvents.calendarId, kal));
      assert.equal(r.length, 2);
    });

    // Termin B verschwindet beim Anbieter — er MUSS weg sein.
    await replaceCalendarEvents(id, kal, "2026-08-25", "2026-09-15", [termin("A", "2026-08-26", "Eins")]);
    await t.test("ein geloeschter Termin verschwindet weiterhin", async () => {
      const r = await db.select().from(calendarEvents).where(eq(calendarEvents.calendarId, kal));
      assert.deepEqual(r.map((x) => x.externalId), ["A"]);
    });

    // Doppel INNERHALB eines Abrufs (die frueher behobene Ursache).
    await replaceCalendarEvents(id, kal, "2026-08-25", "2026-09-15", [
      termin("C", "2026-08-29", "Erst"),
      termin("C", "2026-08-29", "Dann"),
    ]);
    await t.test("ein Doppel im Stapel wirft weiterhin nicht", async () => {
      const r = await db.select().from(calendarEvents).where(eq(calendarEvents.calendarId, kal));
      assert.equal(r.length, 1);
      assert.equal(r[0].title, "Dann", "der letzte soll gewinnen");
    });

    await t.test("ein leerer Abruf leert das Fenster", async () => {
      await replaceCalendarEvents(id, kal, "2026-08-25", "2026-09-15", []);
      const r = await db.select().from(calendarEvents).where(eq(calendarEvents.calendarId, kal));
      assert.equal(r.length, 0);
    });
  } finally {
    await weg(id);
  }
});
