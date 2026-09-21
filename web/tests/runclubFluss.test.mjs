// Runclub von Anfang bis Ende — gegen die lokale Datenbank. Ein Runclub ist
// KEIN Freund: der Beitritt ist Information, in den Plan kommt ein Lauf erst,
// wenn der Athlet sich eintraegt (ganze Regel oder ein Tag).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, runclubs } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const {
  addRunclubLauf,
  ladeRunclubTermine,
  ladeTeilnahmen,
  legeRunclubAn,
  loescheRunclub,
  setzeAbsage,
  setzeLaufAusnahme,
  setzeTeilnahme,
  tritteBei,
  verlasse,
} = await import("../lib/runclubRepo.ts");
const { clubTermineAlle } = await import("../lib/runclubAnzeige.ts");
const { ladePlanSicht } = await import("../lib/plan.ts");
const { fehlenderFixTermin } = await import("../lib/planNormalize.ts");
const { istAktiv } = await import("../lib/partnerTermine.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
const { wochentagIso } = await import("../lib/tagesbloecke.ts");

const HEUTE = todayIsoZurich();
function naechster(wochentag) {
  let d = shiftIsoDate(HEUTE, 1);
  while (wochentagIso(d) !== wochentag) d = shiftIsoDate(d, 1);
  return d;
}
const DI = naechster(2);
const DI2 = shiftIsoDate(DI, 7);

test("Runclub: Information, nicht Freund", async (t) => {
  const [u] = await db.insert(users).values({ email: `club-${randomUUID()}@example.invalid`, name: "Clara Club" }).returning({ id: users.id });
  const userId = u.id;
  await db.insert(athleteProfiles).values({ userId, sport: "laufsport", level: "amateur", coachIntroCompleted: true, memberSince: new Date("2026-08-03T00:00:00Z") });
  const clubId = await legeRunclubAn({ name: `Testclub ${randomUUID().slice(0, 6)}`, ort: "Zürich", niveau: "alle", kosten: "gratis" });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
    await loescheRunclub(clubId);
  });
  const profil = async () => (await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId)))[0];

  const regel = await addRunclubLauf(clubId, { titel: "Dienstagslauf", weekdays: [2], startTime: "18:30", dauerMin: 60, typ: "locker" });
  const einzel = await addRunclubLauf(clubId, { titel: "Longrun am See", datum: shiftIsoDate(DI, 4), startTime: "08:00", dauerMin: 120, typ: "lang" });

  await t.test("ohne Mitgliedschaft: nichts im Plan, aber die Laeufe sind als Info anzeigbar", async () => {
    assert.equal((await ladeRunclubTermine(userId, HEUTE, shiftIsoDate(HEUTE, 27))).length, 0);
    assert.equal(await setzeTeilnahme(userId, regel, true), false, "eintragen geht nur als Mitglied");
    const alle = await clubTermineAlle([clubId], HEUTE, 14);
    assert.ok(alle.length >= 2);
    assert.ok(alle.every((x) => x.eingetragen === false));
  });

  await t.test("Beitritt traegt NICHTS ein — die Laeufe erscheinen als Info", async () => {
    assert.equal(await tritteBei(userId, clubId), true);
    assert.equal((await ladeTeilnahmen(userId)).size, 0, "der Beitritt allein traegt niemanden ein");
    const termine = await ladeRunclubTermine(userId, HEUTE, shiftIsoDate(HEUTE, 27));
    assert.ok(termine.length >= 3, `Info-Termine: ${termine.length}`);
    assert.ok(termine.every((x) => x.eingetragen === false && !istAktiv(x)));
    // In der Plansicht sichtbar, aber nicht erzwungen.
    const sicht = await ladePlanSicht(userId, await profil());
    const tag = sicht.tage.find((x) => x.date === DI);
    assert.ok(tag, "der Dienstag liegt im Fenster");
    assert.equal(tag.gemeinsam.length, 1);
    assert.equal(tag.gemeinsam[0].eingetragen, false);
    assert.equal(fehlenderFixTermin([], null, "Di", tag.gemeinsam), null, "Information wird nicht erzwungen");
  });

  await t.test("Eintrag fuer EINEN Tag: nur dieser Dienstag steht als Termin", async () => {
    assert.equal(await setzeTeilnahme(userId, regel, true, DI), true);
    const termine = await ladeRunclubTermine(userId, DI, DI2);
    const erster = termine.find((x) => x.datum === DI);
    const zweiter = termine.find((x) => x.datum === DI2);
    assert.equal(erster.eingetragen, true);
    assert.equal(zweiter.eingetragen, false);
    const fehlt = fehlenderFixTermin([], null, "Di", [erster]);
    assert.ok(fehlt, "ein eingetragener Lauf wird erzwungen");
    assert.equal(fehlt.sessionTyp, "fix");
    assert.match(fehlt.titel, /Dienstagslauf/);
    // Ein Datum fuer einen Einzellauf ist sinnlos.
    assert.equal(await setzeTeilnahme(userId, einzel, true, DI), false);
    assert.equal(await setzeTeilnahme(userId, regel, true, "kein-datum"), false);
  });

  await t.test("Eintrag fuer die ganze Regel, Absage an einem Tag, Club-Ausnahme", async () => {
    assert.equal(await setzeTeilnahme(userId, regel, false, DI), true);
    assert.equal(await setzeTeilnahme(userId, regel, true), true);
    let termine = await ladeRunclubTermine(userId, DI, DI2);
    assert.ok(termine.filter((x) => x.regelId === regel).every((x) => x.eingetragen));
    assert.equal(await setzeAbsage(userId, regel, DI, true), true);
    termine = await ladeRunclubTermine(userId, DI, DI2);
    assert.equal(termine.find((x) => x.datum === DI).status, "abgesagt");
    assert.equal(istAktiv(termine.find((x) => x.datum === DI)), false);
    assert.equal(termine.find((x) => x.datum === DI2).status, "offen");
    // Der Club sagt den zweiten Dienstag ab: der Tag verschwindet ganz.
    assert.equal(await setzeLaufAusnahme(regel, DI2, { entfaellt: true }), true);
    termine = await ladeRunclubTermine(userId, DI, DI2);
    assert.equal(termine.find((x) => x.datum === DI2), undefined);
  });

  await t.test("Einzellauf eintragen, Austritt raeumt alles", async () => {
    assert.equal(await setzeTeilnahme(userId, einzel, true), true);
    assert.ok((await ladeTeilnahmen(userId)).has(einzel));
    assert.equal(await verlasse(userId, clubId), true);
    assert.equal((await ladeTeilnahmen(userId)).size, 0);
    assert.equal((await ladeRunclubTermine(userId, HEUTE, shiftIsoDate(HEUTE, 27))).length, 0);
    const [club] = await db.select().from(runclubs).where(eq(runclubs.id, clubId));
    assert.equal(club.kosten, "gratis");
    assert.equal(club.niveau, "alle");
  });
});
