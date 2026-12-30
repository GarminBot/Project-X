// Die Frage nach der Startzeit (R-155): einmal je Rennen, aus dem Planlauf, nie aus dem Kontext des Coachs.
// Gegen die lokale Datenbank, das Netz ist gestellt. Alle Personen erfunden.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("Dieser Test legt Zeilen an: nur gegen eine lokale Datenbank.");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.INTERNAL_SECRET ??= "test-geheimnis-startzeit";
for (const k of ["ANTHROPIC_API_KEY", "TELEGRAM_BOT_TOKEN", "RESEND_API_KEY", "ENABLE_OPENROUTER", "COACH_PROBEZEIT_AKTIV"]) delete process.env[k];
const echtesFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  throw new Error(`unerwarteter Abruf: ${url}`);
};

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const schema = await import("../db/schema.ts");
const repo = await import("../lib/repo.ts");
const { executeRaceTool } = await import("../lib/raceTool.ts");
const { startzeitOffen } = await import("../lib/renntag.ts");
const { startzeitBesprochen, startzeitFrageText } = await import("../lib/startzeitFrage.ts");
const { pflegeStartzeitFrage } = await import("../lib/startzeitFragePflege.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
after(async () => {
  globalThis.fetch = echtesFetch;
  await db.$client.end?.();
});

const NAME = "Gippingen Stauseelauf 7.53 km";
const LAEUFER = { level: "amateur", sport: "laufsport" };
const am = (datum, mehr = {}) => ({ id: "r", name: NAME, date: datum, sport: "laufsport", kind: "wettkampf", priority: "A", ...mehr });

// ── Rein ────────────────────────────────────────────────────────────────────

test("startzeitOffen: in den letzten vier Tagen, bei Rennen, solange sie niemand kennt", () => {
  const heute = "2026-12-27";
  assert.equal(startzeitOffen(am("2026-12-31"), heute, LAEUFER), true);
  assert.equal(startzeitOffen(am("2027-01-01"), heute, LAEUFER), false, "in fuenf Tagen noch nicht");
  assert.equal(startzeitOffen(am("2026-12-26"), heute, LAEUFER), false, "vorbei");
  assert.equal(startzeitOffen(am("2026-12-31", { note: "Start 11:20" }), heute, LAEUFER), false, "steht in der Notiz");
  assert.equal(startzeitOffen(am("2026-12-31", { wettkampfDaten: { renntag: { startzeit: "11:20" } } }), heute, LAEUFER), false);
  assert.equal(startzeitOffen(am("2026-12-31", { cancelledAt: new Date() }), heute, LAEUFER), false, "abgesagt");
  assert.equal(startzeitOffen(am("2026-12-31", { kind: "trainingslager" }), heute, LAEUFER), false);
  assert.equal(startzeitOffen(am("2026-12-31", { name: "Match gegen Aarau", sport: "fussball" }), heute, LAEUFER), false, "das Team weiss es");
  for (const sport of ["radsport", "mtb", "triathlon", "hyrox", "ski", "mx"]) assert.equal(startzeitOffen(am("2026-12-31", { name: "Rennen", sport }), heute, { sport }), true, sport);
});

test("startzeitBesprochen: er hat sie genannt oder der Coach hat gefragt, und es ging um dieses Rennen", () => {
  const r = am("2026-12-31");
  const sagt = (role, content, tag = "2026-12-27") => startzeitBesprochen([{ role, content, createdAt: `${tag}T10:00:00Z` }], r, [r]);
  for (const ja of [
    "Der Stauseelauf startet um 11:20",
    "Das Rennen ist am Donnerstag. Start 11.20 Uhr.",
    "Startzeit ist 11 Uhr",
    "am donnerstag starte ich um 11:20",
  ]) assert.equal(sagt("user", ja), true, ja);
  for (const nein of [
    "Morgen starte ich um 7 Uhr mit dem Longrun, am Donnerstag ist ja das Rennen",
    "Ich freue mich auf den Stauseelauf!",
    "Beim Rennen will ich mit 3:55/km starten",
    "Ich starte um 18 Uhr mit dem Lauf",
    "Im Rennen letztes Jahr lief ich 30:45",
  ]) assert.equal(sagt("user", nein), false, nein);
  assert.equal(sagt("assistant", "Freust du dich auf den Stauseelauf? Um wie viel Uhr startest du?"), true);
  assert.equal(sagt("assistant", "Wann ist am Donnerstag der Startschuss?"), true);
  assert.equal(sagt("assistant", "Am Donnerstag ist dein Rennen. Die Startzeit steht noch nicht fest."), false, "keine Frage");
  assert.equal(sagt("assistant", "Wann startest du morgen den Longrun vor dem Rennen?"), false, "ein anderer Tag");
});

test("startzeitBesprochen: bei mehreren Rennen gilt eine Nachricht dem genannten, sonst dem naechsten", () => {
  const [a, b] = [am("2026-12-31"), am("2027-01-02", { id: "b", name: "Neujahrslauf" })];
  const alle = [b, am("2026-12-28", { id: "c", name: "Trainingslager", kind: "trainingslager" }), a, am("2026-12-20", { id: "d", name: "Chlauslauf" })];
  const gilt = (role, content) => [a, b].map((r) => startzeitBesprochen([{ role, content, createdAt: "2026-12-28T10:00:00Z" }], r, alle));
  // Mit Uhr steht in der eigenen Frage «auch das Rennen mit deiner Zielpace».
  assert.deepEqual(gilt("assistant", startzeitFrageText(a, LAEUFER, true)), [true, false]);
  assert.deepEqual(gilt("assistant", startzeitFrageText(b, LAEUFER, true)), [false, true]);
  assert.deepEqual(gilt("user", "Startzeit ist 11:20"), [true, false], "ohne Namen das naechste");
  assert.deepEqual(gilt("user", "Der Neujahrslauf startet um 13 Uhr"), [false, true]);
  assert.deepEqual(gilt("user", "Das Rennen am 2.1. startet um 13 Uhr"), [false, true]);
  assert.deepEqual(gilt("user", "Das Rennen am Samstag startet um 13 Uhr"), [false, true]);
});

test("die Frage nennt Tag und Rennen, und was es fuer die Uhr sonst noch gibt", () => {
  const r = am("2026-12-31");
  assert.equal(
    startzeitFrageText(r, LAEUFER, true),
    "Am Do, 31.12. steht «Gippingen Stauseelauf 7.53 km» an. Um wie viel Uhr startest du? Dann sage ich dir, wann du mit dem Einlaufen beginnst.\n\n" +
      "Für deine Uhr ist nur das Einlaufen vorgesehen. Willst du dort auch das Rennen mit deiner Zielpace, sag es mir.",
  );
  assert.doesNotMatch(startzeitFrageText(r, LAEUFER, false), /Uhr ist/, "ohne verbundenes Geraet");
  assert.doesNotMatch(startzeitFrageText(am("2026-12-31", { wettkampfDaten: { renntag: { uhr: "nichts" } } }), LAEUFER, true), /Uhr ist/, "er hat schon gewaehlt");
  assert.doesNotMatch(startzeitFrageText(am("2026-12-31", { eckdaten: { hmAuf: 400 } }), LAEUFER, true), /Zielpace/, "huegelig");
  assert.match(startzeitFrageText(am("2026-12-31", { name: "HYROX Zürich", sport: "hyrox" }), { sport: "hyrox" }, true), /alle Läufe und Stationen als Liste/);
  const rad = startzeitFrageText(am("2026-12-31", { name: "Zeitfahren Biel", sport: "radsport" }), { sport: "radsport" }, true);
  assert.match(rad, /mit dem Einfahren beginnst\.$/);
  // Vor einem Marathon laeuft er nicht ein.
  assert.match(startzeitFrageText(am("2026-12-31", { name: "Zürich Marathon" }), { level: "beginner", sport: "laufsport" }, false), /startest du\?$/);
  assert.match(
    startzeitFrageText(am("2026-12-31", { name: "Zürich Marathon" }), LAEUFER, true),
    /startest du\?\n\nFür deine Uhr ist nichts vorgesehen\. Willst du dort das Rennen mit deiner Zielpace, sag es mir\.$/,
  );
});

// ── Im Planlauf ─────────────────────────────────────────────────────────────

const HEUTE = todayIsoZurich();
const MITTAG = Date.parse(`${HEUTE}T11:30:00Z`);
const inTagen = (n) => shiftIsoDate(HEUTE, n);

async function konto(t, profil = {}, rennen = [{}]) {
  const id = randomUUID();
  await db.insert(schema.users).values({ id, email: `startzeit-${id}@test.invalid`, name: "Test" });
  t.after(() => db.delete(schema.users).where(eq(schema.users.id, id)));
  await db.insert(schema.athleteProfiles).values({ userId: id, ...LAEUFER, coachIntroCompleted: true, setupCompletedAt: new Date(), ...profil });
  for (const r of rennen) await db.insert(schema.races).values({ userId: id, name: NAME, date: inTagen(4), priority: "A", sport: "laufsport", ...r });
  const lauf = async (o = {}) =>
    pflegeStartzeitFrage(id, { profil: await repo.getAthleteProfile(id), heute: HEUTE, races: await repo.getRaces(id), krankheit: { zustand: "frei" }, jetztMs: MITTAG, ...o });
  const chat = async () => (await db.select().from(schema.coachMessages).where(eq(schema.coachMessages.userId, id))).map((m) => m.content);
  return { id, lauf, chat };
}

test("einmal je Rennen, und nur tagsueber", async (t) => {
  const { id, lauf, chat } = await konto(t);
  assert.equal(await lauf({ jetztMs: Date.parse(`${HEUTE}T03:30:00Z`) }), null);
  assert.equal(await lauf({ jetztMs: Date.parse(`${HEUTE}T19:30:00Z`) }), null);
  assert.match(await lauf(), /^Startzeit: nach «Gippingen Stauseelauf 7\.53 km» gefragt/);
  const [frage, ...mehr] = await chat();
  assert.match(frage, /^Am \w\w, \d\d\.\d\d\. steht «Gippingen Stauseelauf 7\.53 km» an\. Um wie viel Uhr startest du\?/);
  assert.equal(mehr.length, 0);
  assert.equal(await lauf(), null);
  // Auch wenn er nicht antwortet und der Verlauf weg ist: kein zweites Mal.
  await db.delete(schema.coachMessages).where(eq(schema.coachMessages.userId, id));
  assert.equal(await lauf(), null);
  assert.equal((await chat()).length, 0);
});

test("zwei Rennen: zuerst nach dem naechsten, dann nach dem anderen, auch mit verbundener Uhr", async (t) => {
  const { id, lauf, chat } = await konto(t, {}, [{ date: inTagen(4), name: "Silvesterlauf 10 km" }, { date: inTagen(3), name: "Chlauslauf 5 km" }, { date: inTagen(9), name: "Neujahrslauf" }]);
  await db.insert(schema.connections).values({ userId: id, provider: "garmin", meta: { weg: "offiziell" } });
  assert.match(await lauf(), /Chlauslauf/);
  assert.match((await chat())[0], /das Rennen mit deiner Zielpace/);
  assert.equal(await lauf(), null, "heute nicht noch eine Frage");
  await db.update(schema.coachMessages).set({ createdAt: new Date(Date.now() - 30 * 3_600_000) }).where(eq(schema.coachMessages.userId, id));
  assert.match(await lauf(), /Silvesterlauf/);
  assert.equal(await lauf(), null);
  assert.equal((await chat()).length, 2);
});

test("er wartet neben einer anderen Frage, ausser das Rennen ist morgen", async (t) => {
  const { id, lauf } = await konto(t);
  assert.equal(await lauf({ andereMeldung: true }), null);
  await repo.addCoachMessage(id, "assistant", "Wie fühlen sich deine Beine an?");
  assert.equal(await lauf(), null, "der Coach hat heute schon gefragt");

  const knapp = await konto(t, {}, [{ date: inTagen(1) }]);
  await repo.addCoachMessage(knapp.id, "assistant", "Wie fühlen sich deine Beine an?");
  assert.match(await knapp.lauf({ andereMeldung: true }), /gefragt/);
  const heuteSchon = await konto(t, {}, [{ date: HEUTE }]);
  assert.equal(await heuteSchon.lauf(), null, "am Renntag selbst nicht");
});

test("keine Frage, wenn die Antwort dasteht oder das Rennen in Frage steht", async (t) => {
  const besprochen = await konto(t);
  await repo.addCoachMessage(besprochen.id, "user", "Der Stauseelauf startet um 11:20");
  assert.equal(await besprochen.lauf(), null);

  const { lauf } = await konto(t);
  for (const zustand of ["krank", "einstieg"]) assert.equal(await lauf({ krankheit: { zustand } }), null, zustand);

  const pause = [{ id: "b1", art: "schmerz", ort: "linke Wade", sportarten: ["lauf"], stufe: "pause", seit: HEUTE, stufeSeit: HEUTE, verlauf: [], geaendertAm: new Date().toISOString() }];
  const verletzt = await konto(t, { beschwerden: pause });
  assert.equal(await verletzt.lauf(), null, "das Laufen pausiert");
  assert.match(await lauf(), /gefragt/, "ohne all das schon");
});

test("mit abgelaufener Probezeit schreibt er nicht von sich aus", async (t) => {
  const { lauf, chat } = await konto(t, { setupCompletedAt: new Date(Date.now() - 190 * 86_400_000) });
  const { probezeitCacheLeeren } = await import("../lib/probezeit.ts");
  process.env.COACH_PROBEZEIT_AKTIV = "1";
  probezeitCacheLeeren();
  const zurueck = () => {
    delete process.env.COACH_PROBEZEIT_AKTIV;
    probezeitCacheLeeren();
  };
  t.after(zurueck);
  assert.equal(await lauf(), null);
  assert.equal((await chat()).length, 0);
  zurueck();
  assert.match(await lauf(), /gefragt/, "mit Abo geht sie beim naechsten Lauf hinaus");
});

// ── Beim Eintragen ──────────────────────────────────────────────────────────

test("kurz vor dem Rennen eingetragen: der Coach fragt in dieser Antwort, und danach fragt niemand mehr", async (t) => {
  const { id, lauf } = await konto(t, {}, []);
  const eintragen = (mehr) => executeRaceTool(id, { action: "add", priority: "C", sport: "laufsport", ...mehr });
  assert.match(await eintragen({ name: "Silvesterlauf 10 km", date: inTagen(3) }), /Die Startzeit fehlt noch: frag ihn danach\.$/);
  assert.doesNotMatch(await eintragen({ name: "Kerzerslauf", date: inTagen(60) }), /Startzeit/);
  assert.doesNotMatch(await eintragen({ name: "Chlauslauf 5 km", date: inTagen(2), startzeit: "14:00" }), /Startzeit fehlt/);
  assert.doesNotMatch(await eintragen({ name: "Neujahrslauf", date: inTagen(4), note: "Start 13:00" }), /Startzeit fehlt/);
  await repo.addCoachMessage(id, "assistant", "Eingetragen. Um wie viel Uhr startest du beim Silvesterlauf?");
  await db.update(schema.coachMessages).set({ createdAt: new Date(Date.now() - 30 * 3_600_000) }).where(eq(schema.coachMessages.userId, id));
  assert.equal(await lauf(), null);
});

test("verdrahtet im Planlauf: nach der Fahrtag-Frage, und die Meldungen danach warten", () => {
  const route = readFileSync(new URL("../app/api/cron/plan-review/route.ts", import.meta.url), "utf8");
  const [vor, hier, nach] = ["await pflegeFahrtagFrage(", "await pflegeStartzeitFrage(", "await pflegeLangzeit("].map((s) => route.indexOf(s));
  assert.ok(vor > 0 && vor < hier && hier < nach);
  const wartet = [...route.matchAll(/andereMeldung: gingHinaus\(([^)]*)\)/g)].filter((m) => m[1].split(", ").includes("startzeitFrage"));
  assert.equal(wartet.length, 3, "Langzeitwert, Ende der Kalibrierung, Aufnahme");
});
