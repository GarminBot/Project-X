// Eine offene Krankheit gilt im Neuaufbau, egal was das Modell schreibt (lib/krankheitSperre.ts).
//
// Der Fall (22.12.2026): Husten offen, im Kontext "Trainingsstopp" — und der Vorschlag plante
// am naechsten Tag 65 Minuten mit Antritten und am uebernaechsten Schwelle.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { krankheitAus } = await import("../lib/krankheit.ts");
const { imTrainingsstopp, krankheitsFenster, krankheitsAuftrag, krankheitsVerstoesse, wendeKrankheitAn } = await import("../lib/krankheitSperre.ts");
const { executeHealthLogTool } = await import("../lib/healthLogTool.ts");
const { wendePlanAn } = await import("../lib/plan.ts");
const { planFenster } = await import("../lib/planFenster.ts");
const repo = await import("../lib/repo.ts");
const { todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");

const konten = [];
after(async () => {
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const HEUTE = "2026-12-22";
const husten = krankheitAus([{ date: "2026-12-19", tagesDetail: { symptome: { Husten: 2, Halsschmerzen: 2 } } }], HEUTE);
const schnupfen = krankheitAus([{ date: HEUTE, tagesDetail: { symptome: { "Schnupfen": 1 } } }], HEUTE);
const z = (date, title, sessionTyp, mehr = {}) => ({ date, day: "", title, detail: "x", sessionTyp, watchEligible: true, watchSport: "cycling", slot: "am", startTime: "07:00", durationMin: 60, arbeitMin: sessionTyp === "schwelle" ? 32 : null, ...mehr });
const AN = { heute: HEUTE };

// Vier Tage krank (19. bis 22.), also vier Tage Wiedereinstieg ab dem 24.: zwei kurz, dann locker (R-122).
// Bis zum 23.12.2026 galt nach dem Stopp eine feste Woche ohne Intensitaet.
test("der Fall: Husten offen, also Ruhe bis 23.12. und ein Wiedereinstieg so lang wie die Krankheit", () => {
  assert.equal(husten.lage, "unterhalb");
  // Freigegeben hat er nicht: im ganzen Plan nichts ueber locker, der 28. ist nur das frueheste Datum fuer den Satz an ihn.
  assert.deepEqual(krankheitsFenster(husten, HEUTE), { ruheVor: "2026-12-24", kurzAb: "2026-12-24", kurzVor: "2026-12-26", lockerVor: "9999-12-31", bisAbklaerung: false, bisFreigabe: true, fruehestens: "2026-12-28" });
  const plan = [
    z("2026-12-23", "Lockere Ausfahrt — Antritte am Ende", "z1z2"),
    z("2026-12-24", "Schwelle — Sweet-Spot-Intervalle", "schwelle"),
    z("2026-12-26", "Kraft leicht", "kraft"),
    z("2026-12-31", "Schwelle — Bakken-Kurzintervalle", "schwelle"),
  ];
  const v = krankheitsVerstoesse(plan, husten, { heute: HEUTE });
  assert.equal(v.length, 3, v.join("\n"));
  assert.match(v[0], /23\.12\..*Ruhetag/);
  assert.match(v[1], /24\.12\..*bis und mit 25\.12\. nur kurz und locker/);
  assert.match(v[2], /31\.12\..*keine Intensität bevor er bestätigt, dass er 48 Stunden beschwerdefrei ist/);
  const r = wendeKrankheitAn(plan, husten, AN);
  assert.deepEqual(r.zeilen.map((x) => [x.date, x.title, x.sessionTyp]), [
    ["2026-12-23", "Ruhetag", "ruhe"],
    ["2026-12-24", "Lockere Ausfahrt", "z1z2"],
    ["2026-12-26", "Kraft leicht", "kraft"],
    ["2026-12-31", r.zeilen[3].title, "z1z2"],
  ]);
  assert.doesNotMatch(r.zeilen[3].title, /^Schwelle/);
  assert.deepEqual([r.zeilen[0].durationMin, r.zeilen[0].startTime, r.zeilen[0].watchEligible, r.zeilen[0].watchSport], [0, null, false, undefined]);
  assert.deepEqual(krankheitsVerstoesse(r.zeilen, husten, { heute: HEUTE }), [], "nach der Sperre bleibt kein Verstoss");
});

test("ein Doppeltag wird EIN Ruhetag, neben einem festen Termin keiner", () => {
  const doppel = wendeKrankheitAn([z("2026-12-23", "Lauf", "z1z2"), z("2026-12-23", "Kraft", "kraft", { slot: "pm" })], husten, AN);
  assert.deepEqual(doppel.zeilen.map((x) => [x.title, x.slot]), [["Ruhetag", "ganztags"]]);
  assert.equal(doppel.geaendert.length, 2);
  const mitTermin = wendeKrankheitAn([z("2026-12-23", "Lauf", "z1z2"), z("2026-12-23", "Vereinstraining", "fix", { slot: "pm" })], husten, AN);
  assert.deepEqual(mitTermin.zeilen.map((x) => x.title), ["Vereinstraining"]);
});

// Vereinbartes (id) steht schon in der Datenbank: das ersetzt lib/krankheitAblauf.ts nach dem Schreiben.
test("Gespeichertes, Wettkampf, Vergangenes und heute schon Trainiertes fasst der Vorschlag nicht an", () => {
  const bleibt = [z("2026-12-21", "Lauf gestern", "hit"), z("2026-12-23", "Vereinbart", "hit", { id: "p1" }), z("2026-12-23", "Rennen", "wettkampf")];
  assert.deepEqual(wendeKrankheitAn(bleibt, husten, AN).zeilen, bleibt);
  const heutige = [z(HEUTE, "Longride", "z1z2")];
  assert.deepEqual(wendeKrankheitAn(heutige, husten, { ...AN, gemacht: new Set(heutige.map((x) => x.slot ?? "ganztags")) }).zeilen, heutige);
  assert.equal(wendeKrankheitAn(heutige, husten, AN).zeilen[0].title, "Ruhetag");
});

test("oberhalb des Halses: locker geht, Intensitaet nicht; gesund gemeldet: nichts", () => {
  assert.equal(schnupfen.lage, "oberhalb");
  // Einen Tag Schnupfen: fruehestens ab dem 24. frei, dann drei Tage Einstieg (einer davon kurz).
  assert.deepEqual(krankheitsFenster(schnupfen, HEUTE), { ruheVor: null, kurzAb: "2026-12-25", kurzVor: "2026-12-26", lockerVor: "9999-12-31", bisAbklaerung: false, bisFreigabe: true, fruehestens: "2026-12-28" });
  const plan = [z(HEUTE, "Lockerer Lauf", "z1z2"), z("2026-12-23", "VO2max", "hit", { watchSport: "running" }), z("2026-12-28", "VO2max", "hit")];
  assert.deepEqual(wendeKrankheitAn(plan, schnupfen, AN).zeilen.map((x) => x.sessionTyp), ["z1z2", "z1z2", "z1z2"]);
  // Kopfweh allein verfaellt nach einem Tag: das sperrt nur die naechsten zwei Tage, nicht den ganzen Plan.
  const kopfweh = krankheitAus([{ date: HEUTE, tagesDetail: { symptome: { Kopfschmerzen: 2 } } }], HEUTE);
  assert.deepEqual([kopfweh.lage, krankheitsFenster(kopfweh, HEUTE).bisFreigabe], ["oberhalb", false]);
  assert.deepEqual(wendeKrankheitAn(plan, kopfweh, AN).zeilen.map((x) => x.sessionTyp), ["z1z2", "z1z2", "hit"]);
  assert.doesNotMatch(krankheitsAuftrag(schnupfen, HEUTE), /KEIN Training/);
  const gesund = krankheitAus([{ date: "2026-12-10", tagesDetail: { symptome: { Husten: 2 } } }], HEUTE);
  assert.equal(gesund.lage, "keine");
  assert.equal(krankheitsAuftrag(gesund, HEUTE), "");
  assert.deepEqual(krankheitsVerstoesse(plan, gesund, { heute: HEUTE }), []);
  assert.deepEqual(wendeKrankheitAn(plan, gesund, AN).zeilen, plan);
});

test("Ruhe im Trainingsstopp ist kein Verstoss gegen die vereinbarten Ruhetage", () => {
  assert.deepEqual(["2026-12-21", HEUTE, "2026-12-23", "2026-12-24"].map((d) => imTrainingsstopp(husten, d, HEUTE)), [false, true, true, false]);
  assert.equal(imTrainingsstopp(schnupfen, HEUTE, HEUTE), false, "oberhalb des Halses gibt es keinen Stopp");
  const s = readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8");
  const zaehlend = s.slice(s.indexOf("const zaehlend = "), s.indexOf("wochenLueckenImVorschlag(r.workouts"));
  assert.match(zaehlend, /\.filter\(\(v\) => v\.art !== "ruhetag" \|\| !imTrainingsstopp\(krankheit, v\.datum, today\)\)/);
});

test("der Auftrag nennt die Tage und keine Regelnummer", () => {
  const t = krankheitsAuftrag(husten, HEUTE);
  assert.match(t, /Bis und mit 23\.12\.: KEIN Training/);
  assert.match(t, /Ab 24\.12\. nur locker/);
  assert.match(t, /Vom 24\.12\. bis und mit 25\.12\.: kurz und locker/);
  assert.match(t, /im ganzen Plan keine Schwelle.*erst er selbst frei, wenn er 48 Stunden beschwerdefrei war/);
  assert.match(t, /geht vor vereinbarten Ruhetagen, Wochenzahlen und Makroplan/);
  assert.doesNotMatch(t, /R-\d|Abschnitt|docs/);
});

test("der Neuaufbau schreibt kein Training in den Trainingsstopp — auch wenn das Modell es liefert", async () => {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `krank-${id}@test.local`, passwordHash: "x", name: "Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "radsport", secondarySports: [], level: "amateur", setupCompletedAt: new Date() });
  await executeHealthLogTool(id, { action: "add", symptome: [{ name: "Husten" }] });
  const heute = todayIsoZurich();
  const fenster = planFenster(new Date(), "neuaufbau");
  const tage = [];
  for (let d = fenster.von; d <= fenster.bis; d = shiftIsoDate(d, 1)) tage.push(d);
  // Auch ein vereinbarter Tag weicht: Gesundheit steht ueber jeder Abmachung (Fynns Rangfolge vom
  // 22.12.2026, R-120). Bis dahin blieb er stehen, und der Athlet haette ihn absagen muessen.
  const morgen = shiftIsoDate(heute, 1);
  await repo.setPlannedWorkout(id, morgen, { day: weekdayShortZurich(morgen), title: "Vereinbarte Ausfahrt", detail: "60 Min.", sessionTyp: "z1z2", durationMin: 60, vereinbart: true });
  const workouts = tage.map((date) => ({ date, title: "Schwelle auf dem Rad 3×10 Min", detail: "3×10 Min.", durationMin: 60, sessionTyp: "schwelle", arbeitMin: 30, watchEligible: false, watchSport: "cycling", slot: null, startTime: null }));
  const r = await wendePlanAn(id, { ok: true, workouts, currentPhase: { label: "Aufbau", focus: "Grundlage" }, macroOutlook: [] }, false, [], fenster, "Test", new Date());
  assert.equal(r.ok, true, JSON.stringify(r));
  const zeilen = (await repo.getPlannedWorkouts(id)).filter((w) => w.date >= heute);
  const am = (d) => zeilen.filter((w) => w.date === d).map((w) => w.title);
  assert.deepEqual(am(heute), ["Ruhetag"]);
  assert.deepEqual(am(morgen), ["Ruhetag"]);
  assert.equal(zeilen.find((w) => w.date === morgen).pinned, false, "der Ruhetag ist keine Abmachung");
  const lockerVor = shiftIsoDate(heute, 2 + 3);
  const hart = zeilen.filter((w) => w.sessionTyp === "schwelle" || w.sessionTyp === "hit");
  assert.deepEqual(hart.filter((w) => w.date < lockerVor).map((w) => w.date), []);
});

test("der Neuaufbau kennt die Sperre an allen drei Stellen: Auftrag, Zweitversuch, vor dem Schreiben", () => {
  const s = readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8");
  assert.match(s, /krankheitsAuftrag\(krankheit, today\)/);
  assert.match(s, /\.\.\.krankheitsVerstoesse\(verschmelzeMitPins\(r\.workouts, gepinnt\), krankheit/);
  assert.match(s, /wendeKrankheitAn\(normalisiert, krankheit/);
});
