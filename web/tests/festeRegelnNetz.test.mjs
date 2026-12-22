// Feste Regeln und Abgemachtes an der lokalen Datenbank: das Chat-Werkzeug (lib/planEditTool.ts),
// die Einstellungen (lib/settingsTool.ts) und die Sicherung im Planlauf (lib/festeRegelnNetz.ts).
//
// Der Fall vom 22.12.2026: ein MX-Athlet faehrt am Nachmittag Motocross, im Plan steht am Abend Kraft.
// Und was im Chat abgemacht war, baute der naechste Neuaufbau wieder um.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const { todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");

const konten = [];
let db, users, athleteProfiles, activities, coachMessages, eq, repo, edit, settings, netz;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles, activities, coachMessages } = await import("../db/schema.ts"));
  ({ eq } = await import("drizzle-orm"));
  repo = await import("../lib/repo.ts");
  edit = await import("../lib/planEditTool.ts");
  settings = await import("../lib/settingsTool.ts");
  netz = await import("../lib/festeRegelnNetz.ts");
}
after(async () => {
  if (!LOKAL) return;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const HEUTE = todayIsoZurich();
const tag = (n) => shiftIsoDate(HEUTE, n);

async function konto(sport = "mx", skelett = null) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `regeln-${id}@test.invalid`, name: "Regeln", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(athleteProfiles).values({ userId: id, sport, level: "amateur", weeklyGoalHours: 6, birthYear: 1998, coachIntroCompleted: true, trainingSkeleton: skelett });
  return id;
}
const zeile = (id, date, title, sessionTyp, o = {}) =>
  repo.setPlannedWorkout(id, date, { day: weekdayShortZurich(date), title, detail: o.detail ?? `${title}, Ausführung.`, watchPlan: null, sessionTyp, durationMin: 60, slot: o.slot ?? "ganztags", vereinbart: o.vereinbart === true, note: "Test" });
const setze = (id, ops, text) => edit.executePlanEditTool(id, { reasoning: "", operations: ops }, text);
const op = (date, title, sessionTyp, o = {}) => ({ action: "set", date, title, detail: `${title}, Ausführung wie besprochen.`, sessionTyp, durationMin: 45, ...(sessionTyp === "hit" ? { arbeitMin: 20 } : {}), ...o });
const stand = async (id, date) => (await repo.getPlannedWorkoutsByDate(id, date)).map((w) => w.title);
const FAHRT = "MX Fahrtag: Motos";
const KRAFT = "Krafttraining Oberkörper";

test("Motocross: Kraft am Abend des Fahrtags lehnt das Werkzeug ab, am Tag danach nicht", { skip: !LOKAL }, async () => {
  const id = await konto();
  await zeile(id, tag(2), FAHRT, "hit", { slot: "am" });
  const nein = await setze(id, [op(tag(2), KRAFT, "kraft", { slot: "pm" })]);
  assert.match(nein, /Nichts geändert für/);
  assert.match(nein, /Fahrtag/);
  assert.deepEqual(await stand(id, tag(2)), [FAHRT]);
  assert.match(await setze(id, [op(tag(3), KRAFT, "kraft")]), /gesetzt/);
  assert.deepEqual(await stand(id, tag(3)), [KRAFT]);
  // Andere Sportart, dieselbe Zeile: keine Regel, keine Ablehnung.
  const laeufer = await konto("laufsport");
  await zeile(laeufer, tag(2), FAHRT, "hit", { slot: "am" });
  assert.match(await setze(laeufer, [op(tag(2), KRAFT, "kraft", { slot: "pm" })]), /gesetzt/);
});

test("Heute gefahren, nur aufgezeichnet: die Kraft von heute Abend wird abgelehnt und eine stehende faellt weg", { skip: !LOKAL }, async () => {
  const id = await konto();
  await db.insert(activities).values({ id: randomUUID(), userId: id, date: HEUTE, title: "Motocross", type: "Motocross", durationMin: 90, source: "manual" });
  assert.match(await setze(id, [op(HEUTE, KRAFT, "kraft")]), /Nichts geändert für/);
  await zeile(id, HEUTE, KRAFT, "kraft");
  const { streicheKraftAmFahrtagImPlan } = await import("../lib/wochenvertragNetz.ts");
  assert.equal((await streicheKraftAmFahrtagImPlan(id, HEUTE)).length, 1);
  assert.deepEqual(await stand(id, HEUTE), ["Ruhetag"]);
});

test("Er setzt einen Fahrtag auf einen Tag mit Kraft: die Kraft faellt weg, vereinbarte wird gemeldet", { skip: !LOKAL }, async () => {
  const id = await konto();
  await zeile(id, tag(3), KRAFT, "kraft", { slot: "pm" });
  const frei = await setze(id, [op(tag(3), FAHRT, "hit", { slot: "am" })]);
  assert.match(frei, /gestrichen/);
  assert.deepEqual(await stand(id, tag(3)), [FAHRT]);
  const zwei = await konto();
  await zeile(zwei, tag(3), KRAFT, "kraft", { slot: "pm", vereinbart: true });
  const fest = await setze(zwei, [op(tag(3), FAHRT, "hit", { slot: "am" })]);
  assert.match(fest, /ACHTUNG/);
  assert.equal((await stand(zwei, tag(3))).length, 2, "Vereinbartes loescht der Code nie");
});

test("Reihenfolge im Aufruf: Kraft auf den Fahrtag und die Fahrt weg davon ist als Ganzes in Ordnung", { skip: !LOKAL }, async () => {
  const id = await konto();
  await zeile(id, tag(3), FAHRT, "hit", { slot: "am" });
  const r = await setze(id, [op(tag(3), KRAFT, "kraft", { slot: "pm" }), { action: "move", date: tag(3), toDate: tag(5) }]);
  assert.doesNotMatch(r, /Nichts geändert/);
  assert.deepEqual(await stand(id, tag(3)), [KRAFT], r);
  assert.deepEqual(await stand(id, tag(5)), [FAHRT], r);
});

test("Trotzdem gewollt: nur mit seinen eigenen Worten", { skip: !LOKAL }, async () => {
  const id = await konto();
  await zeile(id, tag(2), FAHRT, "hit", { slot: "am" });
  const abends = (o) => op(tag(2), KRAFT, "kraft", { slot: "pm", ...o });
  assert.match(await setze(id, [abends({ aufWunsch: "ich will trotzdem Kraft machen" })]), /steht so nicht in seinen Nachrichten/);
  await db.insert(coachMessages).values({ userId: id, role: "user", content: "Doch, ich will trotzdem Kraft machen am Abend." });
  assert.match(await setze(id, [abends({ aufWunsch: "ich will trotzdem Kraft machen" })]), /gesetzt/);
  assert.equal((await stand(id, tag(2))).length, 2);
});

test("Im Chat gesetzt heisst abgemacht: 14 Tage voraus geschuetzt, danach und bei ungefragten Nachrichten nicht", { skip: !LOKAL }, async () => {
  const id = await konto("laufsport");
  await setze(id, [op(tag(5), "Lockerer Lauf", "z1z2"), op(tag(14), "Lockerer Lauf", "z1z2"), op(tag(15), "Lockerer Lauf", "z1z2"), op(tag(6), "Lockerer Lauf", "z1z2", { vereinbart: false })]);
  const pin = async (n) => (await repo.getPlannedWorkoutsByDate(id, tag(n)))[0]?.pinned;
  assert.deepEqual([await pin(5), await pin(14), await pin(15), await pin(6)], [true, true, false, false]);
});

test("Eine eigene Regel ueber die Einstellungen: gespeichert, im Plan durchgesetzt, vom Werkzeug gehalten", { skip: !LOKAL }, async () => {
  const id = await konto("fussball");
  await zeile(id, tag(2), "Fussballtraining", "fix", { slot: "pm" });
  await zeile(id, tag(2), KRAFT, "kraft", { slot: "am" });
  const r = await settings.executeSettingsTool(id, { reasoning: "", festeRegeln: [{ art: "paar", einheit: "kraft", lage: "selberTag", bezug: "fussball", wortlaut: "nie kraft am tag vom fussball" }] });
  assert.match(r, /Kraft nie am selben Tag wie Fussball/);
  const profil = await repo.getAthleteProfile(id);
  assert.equal(profil.trainingSkeleton?.festeRegeln?.[0].id, "kraft-selberTag-fussball");
  assert.deepEqual(await stand(id, tag(2)), ["Fussballtraining"], "was schon im Plan stand, ist weg");
  assert.match(await setze(id, [op(tag(2), KRAFT, "kraft", { slot: "am" })]), /nie kraft am tag vom fussball/);
  await settings.executeSettingsTool(id, { reasoning: "", festeRegelnAufheben: ["kraft-selberTag-fussball"] });
  assert.match(await setze(id, [op(tag(2), KRAFT, "kraft", { slot: "am" })]), /gesetzt/);
});

test("«Struktur aufheben» laesst die Regel stehen", { skip: !LOKAL }, async () => {
  const id = await konto("fussball", { eintraege: [{ tag: "Mo", rolle: "ruhe" }], festeRegeln: [{ art: "paar", einheit: "kraft", lage: "tagDavor", bezug: "fussball" }], gesetztAm: "2026-12-01T00:00:00.000Z", quelle: "chat" });
  assert.match(await settings.executeSettingsTool(id, { reasoning: "", trainingSkeletonAufheben: true }), /feste Regeln und Makroplan gelten weiter/);
  const s = (await repo.getAthleteProfile(id)).trainingSkeleton;
  assert.deepEqual([s?.eintraege, s?.festeRegeln?.length], [[], 1]);
});

test("Planlauf: gegen eine Regel steht nach der Sicherung nichts Freies mehr, ein zweiter Lauf aendert nichts", { skip: !LOKAL }, async () => {
  const id = await konto("fussball", { eintraege: [], festeRegeln: [{ art: "paar", einheit: "kraft", lage: "tagDavor", bezug: "fussball" }], gesetztAm: "2026-12-01T00:00:00.000Z", quelle: "chat" });
  await zeile(id, tag(3), "Fussballtraining", "fix");
  await zeile(id, tag(2), KRAFT, "kraft");
  await zeile(id, tag(4), KRAFT, "kraft");
  assert.equal((await netz.regelVerstoesseAn(id, HEUTE)).length, 1);
  assert.equal((await netz.setzeRegelnImPlanDurch(id, HEUTE)).length, 1);
  assert.deepEqual([await stand(id, tag(2)), await stand(id, tag(4))], [["Ruhetag"], [KRAFT]]);
  assert.deepEqual(await netz.setzeRegelnImPlanDurch(id, HEUTE), []);
});

test("Makroplan ueber die Einstellungen: jede Woche ersetzt ihre alte Fassung", { skip: !LOKAL }, async () => {
  const id = await konto();
  await settings.executeSettingsTool(id, { reasoning: "", makroplan: [{ woche: tag(7), stunden: 8, fahrtage: 2 }, { woche: tag(14), stunden: 5 }] }).catch((e) => assert.fail(e));
  await settings.executeSettingsTool(id, { reasoning: "", makroplan: [{ woche: tag(7), stunden: 6, fahrtage: 1 }] });
  const wochen = (await repo.getAthleteProfile(id)).trainingSkeleton?.makroplan?.wochen ?? [];
  assert.deepEqual(wochen.map((w) => [w.stunden, w.fahrtage ?? null]), [[6, 1], [5, null]]);
});
