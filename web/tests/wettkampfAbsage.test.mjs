/**
 * Ein abgesagter Wettkampf: sichtbar, aber ohne Wirkung.
 *
 * Der Kern ist die Filterregel in getRaces — 21 Stellen lesen Wettkaempfe, und
 * genau deshalb darf die Absage nicht dort einzeln geprueft werden muessen.
 * Was hier zaehlt, ist die Gegenprobe: wer normal liest, sieht ihn NICHT, und
 * wer ihn sehen will, muss es ausdruecklich sagen.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

process.env.DATABASE_URL ??= /DATABASE_URL="?([^"\n]+)/.exec(readFileSync(new URL("../.env.local", import.meta.url), "utf8"))[1];
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.SESSION_SECRET ??= "x".repeat(40);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, races } = await import("../db/schema.ts");
const { getRaces, getAbgesagteRaces, setRaceCancelled, addRace } = await import("../lib/repo.ts");
const { eq } = await import("drizzle-orm");
const { baueSaisonstrahl, baueWochenband } = await import("../lib/planKlartext.ts");

async function konto() {
  const [u] = await db.insert(users).values({ email: `absage-${randomUUID()}@test.local`, name: "Absage-Test" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  return u.id;
}
async function weg(id) {
  await db.delete(users).where(eq(users.id, id));
}

test("getRaces liefert abgesagte NICHT — und mit Option doch", async () => {
  const u = await konto();
  try {
    await addRace(u, { name: "Stadtlauf", date: "2026-10-11", priority: "A", sport: "laufsport" });
    await addRace(u, { name: "Vereinsmatch", date: "2026-09-12", priority: "C", sport: "laufsport" });
    const vorher = await getRaces(u);
    assert.equal(vorher.length, 2);

    const match = vorher.find((r) => r.name === "Vereinsmatch");
    assert.equal(await setRaceCancelled(u, match.id, true, "Platz gesperrt"), true);

    const normal = await getRaces(u);
    assert.deepEqual(
      normal.map((r) => r.name),
      ["Stadtlauf"],
      "wer normal liest, sieht den abgesagten gar nicht — das ist der Schutz fuer alle 21 Lesestellen",
    );

    const alle = await getRaces(u, { mitAbgesagten: true });
    assert.equal(alle.length, 2);
    const ab = alle.find((r) => r.name === "Vereinsmatch");
    assert.ok(ab.cancelledAt instanceof Date, "der Zeitpunkt der Absage steht fest");
    assert.equal(ab.cancelNote, "Platz gesperrt");
  } finally {
    await weg(u);
  }
});

test("die Absage laesst sich zuruecknehmen — dann zaehlt der Termin wieder", async () => {
  const u = await konto();
  try {
    await addRace(u, { name: "Herbstlauf", date: "2026-10-04", priority: "B", sport: "laufsport" });
    const [r] = await getRaces(u);
    await setRaceCancelled(u, r.id, true, "krank");
    assert.equal((await getRaces(u)).length, 0);

    await setRaceCancelled(u, r.id, false);
    const zurueck = await getRaces(u);
    assert.equal(zurueck.length, 1);
    assert.equal(zurueck[0].cancelledAt, null);
    assert.equal(zurueck[0].cancelNote, null, "der alte Grund bleibt nicht stehen");
  } finally {
    await weg(u);
  }
});

test("getAbgesagteRaces liefert nur Abgesagtes im Fenster — als Gedaechtnis fuer den Coach", async () => {
  const u = await konto();
  try {
    await addRace(u, { name: "Im Fenster", date: "2026-09-12", priority: "C", sport: "laufsport" });
    await addRace(u, { name: "Weit weg", date: "2027-05-01", priority: "C", sport: "laufsport" });
    await addRace(u, { name: "Findet statt", date: "2026-09-13", priority: "C", sport: "laufsport" });
    const alle = await getRaces(u);
    for (const n of ["Im Fenster", "Weit weg"]) {
      await setRaceCancelled(u, alle.find((r) => r.name === n).id, true);
    }
    const treffer = await getAbgesagteRaces(u, "2026-09-01", "2026-09-30");
    assert.deepEqual(
      treffer.map((r) => r.name),
      ["Im Fenster"],
      "ausserhalb des Fensters und stattfindende Termine bleiben draussen",
    );
  } finally {
    await weg(u);
  }
});

test("der Kalender-Abgleich: eine VERSCHIEBUNG hebt die Absage auf, eine Namenskorrektur nicht", async () => {
  const u = await konto();
  try {
    // Eine Zeile mit Kalender-Herkunft anlegen (wie sie der Abgleich erzeugt).
    const [zeile] = await db
      .insert(races)
      .values({
        userId: u,
        name: "FC A - FC B",
        date: "2026-09-12",
        priority: "C",
        sport: "fussball",
        kind: "wettkampf",
        sourceEventId: "ev-1",
      })
      .returning({ id: races.id });
    await setRaceCancelled(u, zeile.id, true, "Platz gesperrt");

    // Ohne Kalender-Id laeuft der Abgleich nicht — deshalb hier direkt die
    // beiden Faelle nachstellen, die der Abgleich unterscheidet.
    // (a) Namenskorrektur: Absage bleibt.
    await db.update(races).set({ name: "FC A 1a - FC B 2" }).where(eq(races.id, zeile.id));
    assert.equal((await getRaces(u)).length, 0, "nach einer Namenskorrektur bleibt der Termin abgesagt");

    // (b) Verschiebung: Absage faellt weg, der Termin zaehlt wieder.
    await db
      .update(races)
      .set({ date: "2026-09-19", updatedAt: new Date(), cancelledAt: null, cancelNote: null })
      .where(eq(races.id, zeile.id));
    const nachher = await getRaces(u);
    assert.equal(nachher.length, 1, "ein neu angesetztes Spiel findet statt");
    assert.equal(nachher[0].date, "2026-09-19");
  } finally {
    await weg(u);
  }
});

test("Saisonstrahl: ein abgesagter A-Termin bekommt kein Taper-Band und keinen Namens-Vorrang", () => {
  const strahl = baueSaisonstrahl(
    [
      { id: "a", name: "Zielrennen", date: "2026-10-11", priority: "A", abgesagt: true },
      { id: "b", name: "Ersatzrennen", date: "2026-10-18", priority: "A" },
    ],
    "2026-09-04",
    14,
  );
  const abgesagt = strahl.marker.find((m) => m.id === "a");
  const aktiv = strahl.marker.find((m) => m.id === "b");
  assert.equal(abgesagt.taperVon, null, "kein Band: es gibt nichts, worauf hingefuehrt wuerde");
  assert.ok(aktiv.taperVon != null, "der stattfindende Termin behaelt sein Band");
  assert.equal(abgesagt.abgesagt, true, "die Anzeige kann ihn kennzeichnen");
});

test("Wochenband: ein abgesagter Wettkampf vereinnahmt die Ersatz-Einheit nicht", () => {
  const tag = (extra) => ({
    date: "2026-09-04",
    day: "Fr",
    title: extra.title,
    detail: "",
    status: "heute",
    id: `id-${extra.title}`,
    durationMin: 80,
    sessionTyp: extra.sessionTyp,
    slot: "ganztags",
    startTime: null,
    herkunft: "coach",
    wettkaempfe: extra.wettkaempfe ?? [],
    grob: false,
    pinned: false,
    watchEligible: false,
    watchStatus: "none",
  });
  const wk = { raceId: "r1", name: "FC A - FC B", priority: "C", kind: "wettkampf", abgesagt: true };
  // Der reale Fall: Spiel abgesagt, der Coach hat eine Radtour eingetragen.
  const band = baueWochenband({
    tage: [tag({ title: "Radtour mit Papa", sessionTyp: "z1z2", wettkaempfe: [wk] })],
    heute: "2026-09-04",
    budgetStunden: null,
    rueckblick: [],
  });
  const t = band.wochen.flatMap((w) => w.tage).find((x) => x.date === "2026-09-04");
  assert.equal(t.einheiten[0].wettkampf, null, "die Radtour ist nicht das Spiel");
  assert.equal(t.wettkaempfe.length, 1, "der abgesagte Termin steht als eigene Zeile daneben");
  assert.equal(t.wettkaempfe[0].abgesagt, true);
});

test("Wochenband: ein STATTFINDENDER Wettkampf wird weiterhin von seiner Einheit getragen", () => {
  const wk = { raceId: "r1", name: "FC A - FC B", priority: "C", kind: "wettkampf", abgesagt: false };
  const band = baueWochenband({
    tage: [
      {
        date: "2026-09-12",
        day: "Sa",
        title: "Meisterschaftsspiel",
        detail: "",
        status: "geplant",
        id: "x",
        durationMin: 105,
        sessionTyp: "fix",
        slot: "ganztags",
        startTime: null,
        herkunft: "coach",
        wettkaempfe: [wk],
        grob: false,
        pinned: false,
        watchEligible: false,
        watchStatus: "none",
      },
    ],
    heute: "2026-09-04",
    budgetStunden: null,
    rueckblick: [],
  });
  const t = band.wochen.flatMap((w) => w.tage).find((x) => x.date === "2026-09-12");
  assert.equal(t.einheiten[0].wettkampf?.raceId, "r1", "Regression: die Zuordnung von gestern gilt weiter");
  assert.equal(t.wettkaempfe.length, 0);
});

test("Waechter: jede Aktion des Werkzeugs wird in der Beschreibung auch ERKLAERT", async () => {
  // Der Fehler, den dieser Test verhindert: cancel und reinstate standen im
  // enum, aber die Beschreibung erklaerte sie nicht — das Modell sah zwei
  // Aktionen ohne Bedeutung. Aufgefallen ist es erst, als der Coach nach
  // "streich den Match" die Einheit ersetzte und den Wettkampf stehen liess.
  const { RACE_TOOL } = await import("../lib/raceTool.ts");
  const text = String(RACE_TOOL.description).toLowerCase();
  // Geprueft werden die Aktionen, deren Name NICHT fuer sich spricht. add,
  // update und delete stehen als "eintragen, aendern, loeschen" da und
  // brauchen ihren englischen Namen nicht; cancel, reinstate und clear_course
  // muss die Beschreibung benennen, sonst sieht das Modell einen enum-Wert
  // ohne Bedeutung.
  for (const a of ["cancel", "reinstate", "clear_course", "strecke_suchen", "strecke_auf_uhr"]) {
    assert.ok(RACE_TOOL.input_schema.properties.action.enum.includes(a), `Aktion "${a}" fehlt im Schema`);
    assert.ok(text.includes(a), `Aktion "${a}" kommt in der Beschreibung nicht vor`);
  }
  // Die Abgrenzung, an der der reale Fall gescheitert ist.
  assert.ok(text.includes("delete nur"), "cancel gegen delete muss abgegrenzt sein");
  assert.ok(text.includes("reicht nicht"), "dass die Einheit zu ersetzen nicht genuegt, muss dastehen");
  // Die Woerter, mit denen ein Athlet eine Absage tatsaechlich ausdrueckt.
  for (const w of ["absagen", "abgesagt", "faellt aus", "gestrichen", "match", "spiel"]) {
    assert.ok(text.includes(w), `Suchwort "${w}" fehlt`);
  }
});

test("Waechter: der System-Prompt verlangt cancel, wenn ein Termin ausfaellt", async () => {
  const { coachSystemPrompt } = await import("../lib/coach.ts");
  const p = String(coachSystemPrompt).toLowerCase();
  assert.ok(p.includes("action cancel"), "die Regel muss das Werkzeug beim Namen nennen");
  assert.ok(p.includes("reicht nicht"), "die Einheit zu ersetzen genuegt nicht — das muss dastehen");
});
