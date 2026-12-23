// Ein Leistungstest ohne Zielwert in Pruefung, Neuaufbau, Planlauf und Edit-Werkzeug
// (lib/testOhneZiel.ts, lib/planSanity.ts, lib/wochenvertragNetz.ts, lib/planEditTool.ts).
//
// Gegen die lokale Datenbank: geschrieben werden Planzeilen eines Wegwerf-Kontos.
// Alle Daten erfunden. Heute ist Sonntag, 08.11.2026; die Woche Mo 09.11. bis So 15.11.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

const { pruefePlan, athletenZeile } = await import("../lib/planSanity.ts");
const { baueWochenKontext } = await import("../lib/planPruefKontext.ts");
const { OHNE_ZIEL_SATZ } = await import("../lib/testOhneZiel.ts");

const konten = [];
let db, users, athleteProfiles, eq, setPlannedWorkout, getPlannedWorkoutsByDate, erzwingeTestOhneZielImPlan, netzFuerNeuaufbau, testZielwerteAn;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles } = await import("../db/schema.ts"));
  ({ eq } = await import("drizzle-orm"));
  ({ setPlannedWorkout, getPlannedWorkoutsByDate } = await import("../lib/repo.ts"));
  ({ erzwingeTestOhneZielImPlan, netzFuerNeuaufbau, testZielwerteAn } = await import("../lib/wochenvertragNetz.ts"));
}
after(async () => {
  if (!LOKAL) return;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const HEUTE = "2026-11-08";
const MO = "2026-11-09";
const DI = "2026-11-10";
const MI = "2026-11-11";
const TAG = { [HEUTE]: "So", [MO]: "Mo", [DI]: "Di", [MI]: "Mi" };

const MIT_ZIEL = "10 Min einlaufen, 3–4 kurze Steigerungen, dann 20 Min im Testblock — zieh gleichmässig durch, orientier dich an deinem Wert vom 21.10. (4:30/km bei 160 bpm). 10 Min auslaufen.";
const OHNE_ZIEL = "10 Min einlaufen, 3–4 kurze Steigerungen, dann 20 Min im Testblock — zieh gleichmässig durch. 10 Min auslaufen.";
// Gespeichert geht der Text durch den Schreibfilter (lib/nurAusfuehrung.ts, 23.11.2026): der streicht
// "orientier dich an deinem Wert vom 21.10." schon als Bezug auf einen frueheren Tag. Damit der Planlauf
// hier etwas zu tun hat, traegt die gespeicherte Fassung einen Zielwert ohne Bezug.
const MIT_ZIEL_GESPEICHERT = "10 Min einlaufen, 3–4 kurze Steigerungen, dann 20 Min im Testblock — zieh gleichmässig durch, Zielbereich 4:30–4:35/km bei 160 bpm. 10 Min auslaufen.";

async function konto() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `testziel-${id}@test.invalid`, name: "Test", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", weeklyGoalHours: 6, birthYear: 1990, coachIntroCompleted: true });
  return id;
}

async function zeile(id, datum, titel, detail, o = {}) {
  await setPlannedWorkout(id, datum, {
    day: TAG[datum] ?? "x",
    title: titel,
    detail,
    sessionTyp: o.typ ?? "schwelle",
    durationMin: 60,
    arbeitMin: o.typ === "z1z2" ? null : 20,
    slot: "ganztags",
    watchPlan: o.uhr ? { sport: "running", steps: [{ dummy: true }] } : null,
    vereinbart: o.vereinbart === true,
    note: "Test",
  });
}

test("Die Plan-Pruefung: ein Befund fuer den Coach und ein Satz fuer den Athleten", () => {
  const ctx = baueWochenKontext({
    profile: { sport: "laufsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: 1990, weeklyGoalHours: 6, trainingSkeleton: null },
    races: [],
    heute: HEUTE,
    aktivitaeten: [],
    krank: false,
    terminTage: [],
    rennserien: [],
    vergangen: [],
  }).kontext;
  const plan = [
    { date: MO, title: "Feldtest 20 Min", detail: MIT_ZIEL, sessionTyp: "schwelle", durationMin: 60, arbeitMin: 20 },
    { date: DI, title: "Lockerer Dauerlauf", detail: "Locker.", sessionTyp: "z1z2", durationMin: 50 },
  ];
  const befunde = pruefePlan(plan, { einheiten: 0, gruppen: [] }, ctx);
  const test = befunde.filter((b) => b.art === "test");
  assert.equal(test.length, 1, JSON.stringify(befunde.map((b) => b.text)));
  assert.equal(test[0].stufe, "warnung");
  assert.match(test[0].text, /Mo 09\.11\. \("Feldtest 20 Min"\): der Leistungstest nennt einen Zielwert/);
  assert.match(athletenZeile(test[0]), /^Im Test am Mo 09\.11\. steht eine Vorgabe\. Mach ihn ohne: so schnell, wie du es gleichmässig durchhältst/);
  // Ohne Zielwert, vor heute und ausgefallen: kein Befund.
  const ohne = pruefePlan([{ ...plan[0], detail: OHNE_ZIEL }], { einheiten: 0, gruppen: [] }, ctx);
  assert.deepEqual(ohne.filter((b) => b.art === "test"), []);
  const vorbei = pruefePlan([{ ...plan[0], date: "2026-11-07" }], { einheiten: 0, gruppen: [] }, ctx);
  assert.deepEqual(vorbei.filter((b) => b.art === "test"), []);
  const ausgefallen = pruefePlan([{ ...plan[0], outcome: "ausgefallen" }], { einheiten: 0, gruppen: [] }, ctx);
  assert.deepEqual(ausgefallen.filter((b) => b.art === "test"), []);
});

test("Gespeicherter Plan: der Planlauf streicht den Zielwert, und was nie angefasst wird", { skip: !LOKAL }, async () => {
  const id = await konto();
  await zeile(id, MO, "Feldtest 20 Min", MIT_ZIEL_GESPEICHERT, { uhr: true });
  assert.equal((await testZielwerteAn(id, HEUTE, [MO])).length, 1, "das Edit-Werkzeug sieht denselben Befund");
  const h = await erzwingeTestOhneZielImPlan(id, HEUTE);
  assert.deepEqual(h, [`${MO}: Zielwert aus dem Test "Feldtest 20 Min" gestrichen.`]);
  const [mo] = await getPlannedWorkoutsByDate(id, MO);
  assert.equal(mo.detail, `${OHNE_ZIEL} ${OHNE_ZIEL_SATZ}`);
  assert.equal(mo.title, "Feldtest 20 Min");
  assert.equal(mo.sessionTyp, "schwelle");
  assert.equal(mo.arbeitMin, 20);
  assert.equal(mo.pinned, false);
  assert.equal(mo.note, "Angepasst: Test ohne Zielwert");
  assert.deepEqual(mo.watchPlan, { sport: "running", steps: [] }, "die Schritte mit dem Zielwert gehen nicht auf die Uhr");
  // Danach ist nichts mehr zu tun.
  assert.deepEqual(await erzwingeTestOhneZielImPlan(id, HEUTE), []);
  assert.deepEqual(await testZielwerteAn(id, HEUTE, [MO]), []);

  // Heute, Vereinbartes und ein Test, dessen Protokoll der Code nicht kennt, bleiben stehen.
  const heute = await konto();
  await zeile(heute, HEUTE, "Feldtest 20 Min", MIT_ZIEL_GESPEICHERT);
  assert.deepEqual(await erzwingeTestOhneZielImPlan(heute, HEUTE), [], "heute hat der Athlet vielleicht schon angefangen");
  const vereinbart = await konto();
  await zeile(vereinbart, MO, "Feldtest 20 Min", MIT_ZIEL_GESPEICHERT, { vereinbart: true });
  assert.deepEqual(await erzwingeTestOhneZielImPlan(vereinbart, HEUTE), []);
  assert.equal((await testZielwerteAn(vereinbart, HEUTE, [MO])).length, 1, "gemeldet wird es weiterhin");
  const schwimmen = await konto();
  await zeile(schwimmen, MO, "CSS-Test", "Nach dem Einschwimmen 2x400 m, Ziel 1:45/100 m.");
  assert.deepEqual(await erzwingeTestOhneZielImPlan(schwimmen, HEUTE), []);
});

test("Neuaufbau: vor dem Schreiben faellt der Zielwert, vereinbarte Zeilen bleiben", { skip: !LOKAL }, async () => {
  const id = await konto();
  const tag = (date, title, detail, extra = {}) => ({ date, day: TAG[date], title, detail, watchEligible: true, watchSport: "running", slot: "ganztags", sessionTyp: "schwelle", durationMin: 60, arbeitMin: 20, ...extra });
  const r = await netzFuerNeuaufbau(id, [tag(MO, "Feldtest 20 Min", MIT_ZIEL), tag(DI, "Lockerer Dauerlauf", "Locker.", { sessionTyp: "z1z2", arbeitMin: null }), tag(MI, "Lockerer Dauerlauf", "Locker.", { sessionTyp: "z1z2", arbeitMin: null })], HEUTE, []);
  assert.deepEqual(r.test, [`${MO} ("Feldtest 20 Min")`]);
  assert.equal(r.zeilen.find((w) => w.date === MO).detail, `${OHNE_ZIEL} ${OHNE_ZIEL_SATZ}`);
  const v = await netzFuerNeuaufbau(id, [tag(MO, "Feldtest 20 Min", MIT_ZIEL, { id: "vereinbart-1" })], HEUTE, []);
  assert.deepEqual(v.test, []);
  assert.equal(v.zeilen[0].detail, MIT_ZIEL);
});

// Seit dem 23.12.2026 (lib/planAenderung.ts) wird ein solcher Test gar nicht erst gespeichert.
test("Edit-Werkzeug: einen Test mit Zielwert speichert es nicht, der Coach schreibt ihn in derselben Antwort neu", { skip: !LOKAL }, async () => {
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
  const id = await konto();
  const antwort = await executePlanEditTool(id, {
    // Mit Zielwert ohne Bezug: "orientier dich an deinem Wert vom 21.10." streicht schon der Schreibfilter.
    operations: [{ action: "set", date: shiftIsoDate(todayIsoZurich(), 2), title: "Feldtest 20 Min", detail: MIT_ZIEL_GESPEICHERT, sessionTyp: "schwelle", durationMin: 60, arbeitMin: 20 }],
  });
  assert.match(antwort, /^Nichts geändert/);
  assert.match(antwort, /Das ist deine Formulierung, nicht sein Wunsch: schreib die Einheit in DIESER Antwort richtig/);
  assert.doesNotMatch(antwort, /aufWunsch/, "den Athleten fragt niemand nach einem Schreibfehler des Coachs");
  const ok = await konto();
  const ruhig = await executePlanEditTool(ok, {
    operations: [{ action: "set", date: shiftIsoDate(todayIsoZurich(), 2), title: "Feldtest 20 Min", detail: OHNE_ZIEL, sessionTyp: "schwelle", durationMin: 60, arbeitMin: 20 }],
  });
  assert.match(ruhig, /^Direkt im Trainingsplan geändert/);
  assert.doesNotMatch(ruhig, /Leistungstest nennt jetzt einen Zielwert/);
});

test("Verdrahtet: Auftrag, Zweitversuch, Protokoll, Planlauf, Pruefung und Edit-Werkzeug", () => {
  const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const plan = lies("../lib/plan.ts");
  assert.ok(plan.includes("wochenAuftrag += TEST_AUFTRAG;"), "der Auftrag nennt die Regel");
  assert.ok(plan.includes("...testsMitZielwert(verschmelzeMitPins(r.workouts, gepinnt)),"), "der Zielwert zaehlt fuer den zweiten Versuch");
  assert.ok(plan.includes("if (netz.test.length > 0) console.warn("), "was das Netz streicht, steht im Protokoll");
  const route = lies("../app/api/cron/plan-review/route.ts");
  const kraft = route.indexOf("await erzwingeKraftAbstandImPlan(userId, heute)");
  const testSchritt = route.indexOf("await erzwingeTestOhneZielImPlan(userId, heute)");
  assert.ok(kraft > 0 && testSchritt > kraft, "der Text zuletzt, nach Abstand und Kraft");
  assert.ok(route.includes("...kraftAbstandHinweise, ...hinweise, ...testHinweise]"), "der Planlauf meldet, was er gestrichen hat");
  assert.ok(lies("../lib/planSanity.ts").includes("befunde.push(...pruefeTestOhneZiel(plan, ctx));"));
  assert.ok(lies("../lib/planEditTool.ts").includes('const testZiel = planGeaendert ? await testZielVerletzt(userId, operations) : "";'));
});
