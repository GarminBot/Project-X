// manage_races resultat / zeitbudget / taktik — end-to-end gegen die lokale
// Datenbank ueber den echten Werkzeug-Pfad, dazu setRaceDaten und der
// Schutz im Kalender-Abgleich (eine Zeile mit Renn-Daten wird nie geloescht).
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

process.env.DATABASE_URL ??= /DATABASE_URL="?([^"\n]+)/.exec(readFileSync(new URL("../.env.local", import.meta.url), "utf8"))[1];
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.SESSION_SECRET ??= "x".repeat(40);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, races } = await import("../db/schema.ts");
const { getRaces, addRace, setRaceDaten } = await import("../lib/repo.ts");
const { executeRaceTool } = await import("../lib/raceTool.ts");
const { eq } = await import("drizzle-orm");

async function konto() {
  const [u] = await db.insert(users).values({ email: `renndaten-${randomUUID()}@test.local`, name: "Renn-Test" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "hyrox", level: "amateur", coachIntroCompleted: true });
  return u.id;
}
async function weg(id) {
  await db.delete(users).where(eq(users.id, id));
}

test("Resultat -> Zeitbudget -> Taktik ueber das Werkzeug, je Teil einzeln und ohne die anderen zu verlieren", async () => {
  const userId = await konto();
  try {
    const id = await addRace(userId, { name: "Hyrox Basel", date: "2026-06-01", priority: "A", sport: "hyrox" });

    const r1 = await executeRaceTool(userId, {
      action: "resultat",
      id,
      gesamtSek: 5400,
      segmente: [
        { name: "Laufen total", sek: 2400, perzentil: 22.5 },
        { name: "Wall Balls", sek: 420, perzentil: 66.7, penaltySek: 30, technikregel: "Knie am Boden" },
        { name: "Roxzone", sek: 600, perzentil: 40 },
      ],
    });
    assert.match(r1, /Resultat fuer Hyrox Basel erfasst \(3 Segmente, 1:30:00\)/);
    assert.match(r1, /Trainingsfokus: Wall Balls/);
    assert.match(r1, /Erhaltungsdosis: Laufen total/);

    // Summe geht nicht auf -> abgelehnt, nichts gespeichert.
    const zbFalsch = await executeRaceTool(userId, { action: "zeitbudget", id, zielSek: 4000, komponenten: [{ name: "Stationen", deltaSek: 300, massnahme: "Kraft" }] });
    assert.match(zbFalsch, /nicht gespeichert.*Summe geht nicht auf/);
    let r = (await getRaces(userId)).find((x) => x.id === id);
    assert.equal(r.wettkampfDaten.zeitbudget, undefined);
    assert.equal(r.wettkampfDaten.resultat.segmente.length, 3);

    const zb = await executeRaceTool(userId, {
      action: "zeitbudget",
      id,
      zielSek: 5000,
      stretchSek: 4900,
      komponenten: [{ name: "Stationen", deltaSek: 345, massnahme: "Kniebeuge + Satzplan" }, { name: "Roxzone", deltaSek: 55, massnahme: "Ablauf" }],
    });
    assert.match(zb, /Zeitbudget fuer Hyrox Basel hinterlegt: 1:23:20 \(Stretch 1:21:40\)/);

    const tk = await executeRaceTool(userId, { action: "taktik", id, punkte: [{ art: "pacing", text: "4:28-4:35, Run 1 gedeckelt" }, { art: "technik", text: "Knie am Boden" }] });
    assert.match(tk, /Renntaktik fuer Hyrox Basel fixiert \(2 Punkte\)/);

    r = (await getRaces(userId)).find((x) => x.id === id);
    assert.equal(r.wettkampfDaten.resultat.segmente.length, 3);
    assert.equal(r.wettkampfDaten.zeitbudget.zielSek, 5000);
    assert.equal(r.wettkampfDaten.taktik.punkte.length, 2);

    // Ein Teil loeschen, die anderen bleiben; alle drei weg -> null.
    assert.match(await executeRaceTool(userId, { action: "taktik", id, punkte: [] }), /Renntaktik entfernt/);
    r = (await getRaces(userId)).find((x) => x.id === id);
    assert.equal(r.wettkampfDaten.taktik, undefined);
    assert.equal(r.wettkampfDaten.zeitbudget.zielSek, 5000);
    await setRaceDaten(userId, id, { resultat: null, zeitbudget: null });
    r = (await getRaces(userId)).find((x) => x.id === id);
    assert.equal(r.wettkampfDaten, null);

    // Fremdkonto: nichts.
    const fremd = await konto();
    try {
      assert.match(await executeRaceTool(fremd, { action: "resultat", id, segmente: [{ name: "x", sek: 1 }] }), /Kein Wettkampf mit dieser id/);
    } finally {
      await weg(fremd);
    }
    // Ohne id: klare Absage.
    assert.match(await executeRaceTool(userId, { action: "resultat", segmente: [{ name: "x", sek: 1 }] }), /brauche ich die id/);
  } finally {
    await weg(userId);
  }
});

test("Nur die offizielle Zeit: gespeichert, mit dem Abstand zum Ziel, ohne Segmente zu verlieren und ohne neuen Plan", async () => {
  const userId = await konto();
  try {
    const id = await addRace(userId, { name: "Herbstlauf 10 km", date: "2026-06-01", priority: "B", sport: "laufsport", note: "Ziel 42:00" });
    const daten = async () => (await getRaces(userId)).find((x) => x.id === id).wettkampfDaten;
    // Auch mit der leeren Liste, die sonst loescht.
    for (const mehr of [{}, { segmente: [] }]) {
      const antwort = await executeRaceTool(userId, { action: "resultat", id, gesamtSek: 2561, ...mehr });
      assert.match(antwort, /Offizielle Zeit: 42:41\. Ziel: 42:00\. Das sind 41 Sekunden über dem Ziel\. Am Plan aendert das nichts\./);
      assert.equal((await daten()).resultat.gesamtSek, 2561);
    }
    await setRaceDaten(userId, id, { resultat: { segmente: [{ name: "km 1", sek: 250 }], erfasstAm: "2026-06-01T12:00:00Z" } });
    await executeRaceTool(userId, { action: "resultat", id, gesamtSek: 2519 });
    assert.deepEqual([(await daten()).resultat.gesamtSek, (await daten()).resultat.segmente.length], [2519, 1]);
    // Ohne Ziel nur die Zeit; ohne beides wird geloescht wie bisher.
    const ohneZiel = await addRace(userId, { name: "Waldlauf", date: "2026-06-08", priority: "C", sport: "laufsport" });
    assert.match(await executeRaceTool(userId, { action: "resultat", id: ohneZiel, gesamtSek: 3723 }), /Offizielle Zeit: 1:02:03\. Am Plan/);
    assert.match(await executeRaceTool(userId, { action: "resultat", id, segmente: [] }), /Resultat entfernt/);
    assert.equal(await daten(), null);
    const quelle = readFileSync(new URL("../lib/raceTool.ts", import.meta.url), "utf8");
    const nurZeit = quelle.slice(quelle.indexOf("if (segmente.length === 0 && gesamt)"), quelle.indexOf('return ok ? "Resultat entfernt."'));
    assert.ok(nurZeit.length > 200 && !nurZeit.includes("deferPlanRegeneration"), "eine Zahl von der Rangliste baut keinen Plan um");
  } finally {
    await weg(userId);
  }
});

test("Kalender-Abgleich: eine Zeile mit Renn-Daten wird abgekoppelt, nie geloescht", async () => {
  const userId = await konto();
  try {
    const { calendars, connections } = await import("../db/schema.ts");
    const { uebernehmeKalenderWettkaempfe } = await import("../lib/repo.ts");
    const conn = randomUUID();
    await db.insert(connections).values({ id: conn, userId, provider: "ics_calendar" });
    const [cal] = await db
      .insert(calendars)
      .values({
        userId,
        connectionId: conn,
        provider: "ics_calendar",
        name: "Verein",
        externalId: `https://test.invalid/${randomUUID()}`,
        readEnabled: true,
        includeTitles: true,
        racePriority: "C",
        raceSport: "hyrox",
      })
      .returning({ id: calendars.id });
    const [row] = await db
      .insert(races)
      .values({ userId, name: "Hyrox Test", date: "2026-12-01", priority: "A", sport: "hyrox", sourceCalendarId: cal.id, sourceEventId: "ev-1", wettkampfDaten: { taktik: { fixiertAm: "x", punkte: [{ art: "pacing", text: "y" }] } } })
      .returning({ id: races.id });
    // Der Feed liefert einen ANDEREN Termin im selben Fenster: ev-1 waere zu loeschen.
    const ergebnis = await uebernehmeKalenderWettkaempfe(
      userId,
      cal.id,
      { priority: "C", sport: "hyrox" },
      [{ externalId: "ev-2", name: "Anderes", date: "2026-12-15", endDate: null }],
      { von: "2026-11-20", bis: "2027-12-31" },
    );
    assert.equal(ergebnis.abgekoppelt, 1);
    assert.equal(ergebnis.entfernt, 0);
    const [nachher] = await db.select().from(races).where(eq(races.id, row.id));
    assert.ok(nachher, "die Zeile mit Renn-Daten ist weg");
    assert.equal(nachher.sourceCalendarId, null);
  } finally {
    await weg(userId);
  }
});
