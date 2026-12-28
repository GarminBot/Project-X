// Ein Plan vom Trainer, ueber die echten Werkzeuge und gegen die lokale Datenbank (R-127; Auftrag
// «Stabilisierung nach Audit» R-114, Szenarien S-19 und S-20). Die reine Rechnung steht in
// vorgegebenerPlan.test.mjs und folgetage.test.mjs.
//
// Alle Daten erfunden, an einem festen Montag weit vorn oder ab der naechsten ganzen Woche.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const mitDb = { skip: !LOKAL };
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities, coachMessages } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const { dispatchCoachTool } = await import("../lib/coachTools.ts");
const { executePlanEditTool } = await import("../lib/planEditTool.ts");
const { pruefeAenderung, neuGebrochen } = await import("../lib/planAenderungNetz.ts");
const { laufLastpruefung } = await import("../lib/lastpruefungAblauf.ts");
const { netzFuerNeuaufbau } = await import("../lib/wochenvertragNetz.ts");
const { ungemeldeteAenderungen } = await import("../lib/planProtokoll.ts");
const { makroInhalt } = await import("../lib/makroplan.ts");
const { shiftIsoDate, todayIsoZurich, weekdayShortZurich, wochenMontag } = await import("../lib/time.ts");

const konten = [];
after(async () => {
  if (LOKAL) for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const HEUTE = todayIsoZurich();
/** Die naechste ganze Woche: jeder Tag liegt vor uns. */
const MO = shiftIsoDate(wochenMontag(HEUTE), 7);
const [DI, MI, DO, FR, SA, SO, MO2] = [1, 2, 3, 4, 5, 6, 7].map((n) => shiftIsoDate(MO, n));

const fahrt = (date, mehr = {}) => ({ date, title: "MX Fahrtag: Motos", detail: "3×12 Min fahren.", sessionTyp: "hit", durationMin: 120, arbeitMin: 36, ...mehr });
const kraft = (date, mehr = {}) => ({ date, title: "Krafttraining Oberkörper", detail: "3×8 Klimmzüge, 3×8 Rudern.", sessionTyp: "kraft", durationMin: 60, ...mehr });
const locker = (date, min, mehr = {}) => ({ date, title: "Lockerer Lauf", detail: `${min} Min locker.`, sessionTyp: "z1z2", durationMin: min, ...mehr });
const ruhe = (date) => ({ date, title: "Ruhetag", detail: "Frei.", sessionTyp: "ruhe", durationMin: 0 });

async function konto({ plan = [], einheiten = [], ...profil } = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `trainer-${id}@test.invalid`, name: "Trainerplan", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(athleteProfiles).values({ userId: id, sport: "mx", level: "amateur", weeklyGoalHours: 8, birthYear: 1998, coachIntroCompleted: true, planPhaseLabel: "Aufbau", ...profil });
  if (einheiten.length > 0) await db.insert(activities).values(einheiten.map((e) => ({ userId: id, title: "Lauf", type: "Lauf", source: "Manuell", ...e })));
  for (const { pinned, ...z } of plan) await repo.setPlannedWorkout(id, z.date, { day: weekdayShortZurich(z.date), vereinbart: pinned === true, note: "Test", ...z });
  return id;
}
const skelettVon = async (id) => (await repo.getAthleteProfile(id)).trainingSkeleton;
const planVon = async (id, von = MO, bis = SO) => (await repo.getPlannedWorkouts(id)).filter((w) => w.date >= von && w.date <= bis).map((w) => `${w.date.slice(8)} ${w.title}`);
let uhr = Date.now() - 3_600_000;
const sagt = (id, role, content) => db.insert(coachMessages).values({ userId: id, role, content, createdAt: new Date((uhr += 1000)) });
const stellt = (id, input, text, anhang) => dispatchCoachTool(id, { type: "tool_use", id: "x", name: "update_athlete_settings", input }, text, anhang);

// ── S-19 ────────────────────────────────────────────────────────────────────

const TRAINERPLAN = {
  reasoning: "Plan des Trainers uebernehmen",
  makroplanVon: "trainer",
  makroplan: [
    { woche: MO, stunden: 8, fahrtage: 2, anzahl: { kraft: 1 } },
    { woche: MO2, stunden: 9, fahrtage: 2, anzahl: { kraft: 1 } },
  ],
  festeRegeln: [{ art: "folge", einheit: "mx", hoechstens: 2, danach: "ruhe" }],
};

test("S-19: einlesen, bestaetigen lassen, Widersprueche entfernen, einmal zum Trainer fragen, dann mit vermerkter Abweichung ausfuehren", mitDb, async () => {
  const alt = {
    eintraege: [{ tag: "Mo", rolle: "athletik", hinweis: "Kraft" }, { tag: "Mi", rolle: "fix", sport: "mx", hinweis: "Motocross" }, { tag: "Sa", rolle: "fix", sport: "mx", hinweis: "Motocross" }, { tag: "So", rolle: "fix", sport: "mx", hinweis: "Motocross" }],
    wochenregeln: [{ typ: "kraft", min: 3 }],
    gesetztAm: "2026-01-10T00:00:00.000Z",
    quelle: "chat",
  };
  const id = await konto({ trainingSkeleton: alt, plan: [ruhe(MO), kraft(DI), fahrt(MI), locker(DO, 60), ruhe(FR), fahrt(SA), ruhe(SO)] });

  // 1. Das Foto: nichts gilt, bevor er die Werte bestaetigt hat.
  const erst = await stellt(id, TRAINERPLAN, "Hier der Plan von meinem Trainer", true);
  assert.match(erst, /NICHT gespeichert: diese Werte hat er noch nicht bestätigt/);
  assert.equal((await skelettVon(id)).makroplan, undefined);
  assert.equal((await skelettVon(id)).festeRegeln?.length ?? 0, 0, "auch die Regel daraus nicht");

  // 2. Bestaetigt: Wochen und Regel stehen als Vorgabe des Trainers da, der alte Rest faellt weg.
  await sagt(id, "user", "Hier der Plan von meinem Trainer");
  await sagt(id, "assistant", "Das lese ich: erste Woche 8 h, 2 Fahrtage, 1x Kraft. Zweite Woche 9 h, 2 Fahrtage, 1x Kraft. Nach zwei Fahrtagen ein Ruhetag. Stimmt das?");
  const ja = await stellt(id, TRAINERPLAN, "Ja, stimmt");
  assert.doesNotMatch(ja, /NICHT gespeichert/, ja);
  assert.match(ja, /AUS DEM ALTEN WOCHENSKELETT ENTFERNT, weil es dem vorgegebenen Plan widersprach: Wochenzahl 3 Krafteinheiten pro Woche/);
  const s = await skelettVon(id);
  assert.deepEqual(s.makroplan.wochen.map((w) => [w.montag, w.von, w.stunden, w.fahrtage, w.anzahl.kraft]), [[MO, "trainer", 8, 2, 1], [MO2, "trainer", 9, 2, 1]]);
  assert.deepEqual(s.festeRegeln.map((r) => [r.id, r.von, r.bis]), [["folge-mx", "trainer", shiftIsoDate(MO2, 6)]], "die Regel gilt so lange wie der Plan");
  assert.equal(s.eintraege.filter((e) => e.rolle === "fix").length, 2, "drei feste Fahrtage gegen zwei im Plan");
  assert.equal(s.wochenregeln?.length ?? 0, 0);

  // 3. Er will zwei Fahrtage mehr, vier in Folge, und die Kraft weglassen: zuerst die eine Frage.
  const wunsch = "Ich will diese Woche am Donnerstag und Freitag auch fahren und die Kraft lasse ich weg";
  const ops = [
    { action: "set", ...fahrt(DO), aufWunsch: "am Donnerstag und Freitag auch fahren" },
    { action: "set", ...fahrt(FR), aufWunsch: "am Donnerstag und Freitag auch fahren" },
    { action: "clear", date: DI, aufWunsch: "die Kraft lasse ich weg" },
  ];
  const vorher = await planVon(id);
  const frage = await executePlanEditTool(id, { reasoning: "", operations: ops }, wunsch);
  assert.match(frage, /«Ist das mit dem Trainer abgesprochen\?»/, frage);
  assert.deepEqual(await planVon(id), vorher, "nichts geschrieben, bevor er geantwortet hat");

  // 4. Nach der Antwort gilt sein Wort, und die Abweichung steht neben dem Plan des Trainers.
  await sagt(id, "user", wunsch);
  await sagt(id, "assistant", "Das wären vier Fahrtage in Folge statt zwei, und die Kraft fiele weg. Ist das mit dem Trainer abgesprochen?");
  const gesetztAm = s.gesetztAm;
  const ausgefuehrt = await executePlanEditTool(id, { reasoning: "", operations: ops }, "Ja, passt");
  assert.doesNotMatch(ausgefuehrt, /NICHT geaendert|Nichts geändert/, ausgefuehrt);
  assert.match(ausgefuehrt, /Die Abweichung vom vorgegebenen Plan ist vermerkt/);
  assert.equal((await planVon(id)).filter((t) => /Fahrtag/.test(t)).length, 4);
  const danach = await skelettVon(id);
  assert.equal(danach.gesetztAm, gesetztAm, "eine Abweichung loest keinen Neuaufbau aus");
  assert.deepEqual([danach.makroplan.wochen[0].fahrtage, danach.makroplan.wochen[0].anzahl.kraft], [2, 1], "der Plan des Trainers bleibt stehen");
  const abweichung = Object.fromEntries(danach.makroplan.abweichungen.map((a) => [a.was, [a.soll, a.ist]]));
  assert.deepEqual([abweichung.fahrtage, abweichung.kraft], [[2, 4], [1, 0]]);
  assert.match(makroInhalt(danach.makroplan.wochen[0], danach.makroplan.abweichungen), /4 Fahrtage statt 2, gewünscht am/);

  // 5. Danach haelt die Pruefung still: eine andere Aenderung bricht nichts neu, und kein Netz traegt die Kraft wieder ein.
  assert.deepEqual((await neuGebrochen(id, [{ action: "edit", date: MI, durationMin: 100, detail: "3×10 Min fahren." }], HEUTE)).filter((b) => b.stufe <= 2), []);
});

test("Bricht er nur eine Regel seines Trainers, kommt dieselbe Frage, und danach steht die laengere Folge daneben", mitDb, async () => {
  // Acht Stunden, sonst keine Zahl: der dritte Fahrtag haelt den Wochenplan ein und bricht nur die Regel.
  const trainingSkeleton = {
    eintraege: [],
    makroplan: { am: HEUTE, wochen: [{ montag: MO, stunden: 8, von: "trainer" }] },
    festeRegeln: [{ id: "folge-mx", art: "folge", einheit: "mx", hoechstens: 2, danach: "ruhe", von: "trainer" }],
    gesetztAm: "2026-01-10T00:00:00.000Z",
    quelle: "chat",
  };
  const id = await konto({ trainingSkeleton, plan: [ruhe(MO), kraft(DI), ruhe(MI), fahrt(DO), fahrt(FR), ruhe(SA), locker(SO, 90)] });
  const wunsch = "Am Samstag will ich auch fahren";
  const ops = [{ action: "set", ...fahrt(SA), aufWunsch: wunsch }];
  const vorher = await planVon(id);
  const frage = await executePlanEditTool(id, { reasoning: "", operations: ops }, wunsch);
  assert.match(frage, /«Ist das mit dem Trainer abgesprochen\?»/, frage);
  assert.deepEqual(await planVon(id), vorher);
  await sagt(id, "user", wunsch);
  await sagt(id, "assistant", "Dein Trainer will nach zwei Fahrtagen einen Ruhetag. Ist das mit dem Trainer abgesprochen?");
  const ja = await executePlanEditTool(id, { reasoning: "", operations: ops }, "Ja");
  assert.match(ja, /Die Abweichung vom vorgegebenen Plan ist vermerkt/, ja);
  assert.equal((await planVon(id)).filter((t) => /Fahrtag/.test(t)).length, 3);
  const { makroplan, festeRegeln } = await skelettVon(id);
  assert.deepEqual([makroplan.abweichungen.map((a) => [a.was, a.soll, a.ist]), festeRegeln[0].hoechstens], [[["folge-mx", 2, 3]], 2]);
});

test("Will er eine Woche seines Trainers in den Einstellungen aendern, fragt der Coach auch dort zuerst", mitDb, async () => {
  const makroplan = { am: HEUTE, wochen: [{ montag: MO, stunden: 8, fahrtage: 2, von: "trainer" }] };
  const id = await konto({ trainingSkeleton: { eintraege: [], makroplan, gesetztAm: "2026-01-10T00:00:00.000Z", quelle: "chat" } });
  const neu = { reasoning: "mehr fahren", makroplan: [{ woche: MO, fahrtage: 3 }], preferences: "faehrt gern auf Sand" };
  const nein = await stellt(id, neu, "Ich will drei Fahrtage und fahre gern auf Sand");
  assert.match(nein, /kommt von seinem Trainer/);
  assert.match((await repo.getAthleteProfile(id)).preferences ?? "", /Sand/, "der Rest des Aufrufs gilt trotzdem");
  assert.deepEqual((await skelettVon(id)).makroplan.wochen, makroplan.wochen);
  const ja = await stellt(id, { reasoning: "mehr fahren", makroplan: [{ woche: MO, fahrtage: 3 }] }, "Ich will drei Fahrtage, mein Trainer weiss Bescheid");
  const m = (await skelettVon(id)).makroplan;
  assert.deepEqual([m.wochen[0].fahrtage, m.abweichungen.map((a) => [a.was, a.soll, a.ist])], [2, [["fahrtage", 2, 3]]], ja);
});

test("Verlangt der Plan deutlich mehr als sein Schnitt, nennt der Coach beide Zahlen, gespeichert wird er trotzdem", mitDb, async () => {
  const einheiten = [1, 2, 3, 4].flatMap((w) => [0, 2, 4].map((n) => ({ date: shiftIsoDate(wochenMontag(HEUTE), -7 * w + n), durationMin: 60, distanceKm: 10 })));
  const id = await konto({ sport: "laufsport", einheiten });
  const r = await stellt(id, { reasoning: "", makroplanVon: "athlet", makroplan: [{ woche: MO, stunden: 7 }] }, "Nächste Woche mache ich 7 Stunden");
  assert.match(r, /MEHR ALS BISHER: Woche ab \d\d\.\d\d\. 7 h statt höchstens [34](?:\.\d)? h \(Schnitt seiner letzten normalen Wochen: 3 h\)/, r);
  assert.equal((await skelettVon(id)).makroplan.wochen[0].von, "athlet");
});

// ── S-20 ────────────────────────────────────────────────────────────────────

const LMO = "2031-03-03";
const [LDI, LMI, LDO, LFR, LSA, LSO] = [1, 2, 3, 4, 5, 6].map((n) => shiftIsoDate(LMO, n));
const GRUND = "Deine Load Ratio liegt bei 1.62 (über 1.5 ist zu viel).";
const URTEIL = { level: "reduzieren", nfor: false, grund: GRUND, signals: [], activeCount: 2, action: "", hasData: true, nacht: "fertig" };
const rad = (date, min, mehr = {}) => ({ date, title: "Lockere Radfahrt", detail: `${min} Min locker.`, sessionTyp: "z1z2", durationMin: min, ...mehr });
const WOCHE = [ruhe(LMO), rad(LDI, 60), { date: LMI, title: "Schwelle Rad", detail: "15 Min einfahren, 5×6 Min an der Schwelle mit 2 Min lockerem Treten dazwischen, 10 Min ausfahren.", sessionTyp: "schwelle", durationMin: 65, arbeitMin: 30 }, ruhe(LDO), rad(LFR, 50), rad(LSA, 120, { title: "Lange Radfahrt" }), ruhe(LSO)];
const FRAG = { eintraege: [], festeRegeln: [{ id: "rueckfrage-kuerzen", art: "rueckfrage", am: "2031-02-01" }], gesetztAm: "2031-02-01", quelle: "chat" };
const lauf = async (id, urteil = URTEIL) => laufLastpruefung(id, { heute: LMO, profil: await repo.getAthleteProfile(id), urteil, darf: async () => true, stunde: 12 });
const dauern = async (id) => (await repo.getPlannedWorkouts(id)).filter((w) => w.date >= LMO).map((w) => w.durationMin);

test("S-20: «nicht ohne Ruecksprache kuerzen» — die Lastpruefung aendert nichts, der Coach nennt die Zahl und fragt", mitDb, async () => {
  const id = await konto({ sport: "radsport", trainingSkeleton: FRAG, plan: WOCHE });
  const hinweise = await lauf(id);
  assert.match(hinweise.join(), /Lastpruefung ausgesetzt, der Coach fragt: er will gefragt werden/);
  assert.deepEqual(await dauern(id), [0, 60, 65, 0, 50, 120, 0]);
  const m = (await repo.getAthleteProfile(id)).lastMassnahme;
  assert.deepEqual([m.geaendert, m.grund], [false, GRUND]);
  assert.match(m.was, /^nichts geaendert, denn er will gefragt werden, bevor etwas gekuerzt oder gestrichen wird\. Nenn ihm die Zahl und frag ihn einmal, ob er trotzdem kuerzen will$/);
  assert.deepEqual(await ungemeldeteAenderungen(id), [], "ohne Aenderung keine Meldung ueber eine");
  // Die Wochenplanung kuerzt in dieser Zeit auch nichts still.
  const neu = WOCHE.map((z) => ({ ...z, date: shiftIsoDate(z.date, 1), day: weekdayShortZurich(shiftIsoDate(z.date, 1)), slot: "ganztags", watchEligible: false }));
  assert.deepEqual((await netzFuerNeuaufbau(id, neu, LMO, [])).gekuerzt, []);
  // Ohne die Regel haette dieselbe Lage gekuerzt.
  const ohne = await konto({ sport: "radsport", plan: WOCHE });
  await lauf(ohne);
  assert.notDeepEqual(await dauern(ohne), [0, 60, 65, 0, 50, 120, 0]);
  assert.ok((await netzFuerNeuaufbau(ohne, neu, LMO, [])).gekuerzt.length > 0);
});

test("Auch das Werkzeug kuerzt von sich aus nichts, wenn er gefragt werden will; sein Ja genuegt", mitDb, async () => {
  const id = await konto({ sport: "radsport", trainingSkeleton: FRAG, plan: WOCHE });
  const kuerzer = { action: "set", ...rad(LFR, 30), vereinbart: false };
  assert.match((await pruefeAenderung(id, [kuerzer], LMO)).ablehnung ?? "", /^NICHT geaendert: er will gefragt werden/);
  assert.match((await pruefeAenderung(id, [{ action: "clear", date: LFR, vereinbart: false }], LMO)).ablehnung ?? "", /er will gefragt werden/);
  assert.doesNotMatch((await pruefeAenderung(id, [{ ...kuerzer, vereinbart: true }], LMO)).ablehnung ?? "", /er will gefragt werden/);
  assert.doesNotMatch((await pruefeAenderung(id, [{ action: "move", date: LFR, toDate: LSO, vereinbart: false }], LMO)).ablehnung ?? "", /er will gefragt werden/, "verschoben ist nicht gekuerzt");
});

test("Die Grenze je Sportart haelt dieselbe Abmachung, und einen vorgegebenen Umfang kuerzt niemand still", mitDb, async () => {
  const einheiten = [1, 2, 3, 4].flatMap((w) => [1, 4].map((n) => ({ date: shiftIsoDate(LMO, -7 * w + n), durationMin: 100, distanceKm: 17 })));
  const plan = [ruhe(LMO), locker(LDI, 60), { date: LMI, title: "Schwelle Lauf", detail: "5×6 Min an der Schwelle.", sessionTyp: "schwelle", durationMin: 65, arbeitMin: 30 }, ruhe(LDO), locker(LFR, 60), locker(LSA, 120, { title: "Longrun" }), ruhe(LSO)];
  const geplant = [0, 60, 65, 0, 60, 120, 0];
  const RUHIG = { ...URTEIL, level: "ok", grund: null };
  const fragt = await konto({ sport: "laufsport", einheiten, plan, trainingSkeleton: FRAG });
  assert.match((await lauf(fragt, RUHIG)).join(), /ausgesetzt — er will gefragt werden/);
  assert.deepEqual(await dauern(fragt), geplant);
  // Sein Trainer gibt fuer diese Woche fuenf Stunden vor.
  const makro = (von) => ({ eintraege: [], makroplan: { am: "2031-02-01", wochen: [{ montag: LMO, stunden: 5, ...(von ? { von } : {}) }] }, gesetztAm: "2031-02-01", quelle: "chat" });
  const vorgabe = await konto({ sport: "laufsport", einheiten, plan, trainingSkeleton: makro("trainer") });
  assert.deepEqual(await lauf(vorgabe, RUHIG), []);
  const hoch = await konto({ sport: "laufsport", einheiten, plan, trainingSkeleton: makro("trainer") });
  assert.match((await lauf(hoch)).join(), /der Coach fragt: der Umfang dieser Tage ist so vorgegeben/);
  assert.deepEqual(await dauern(vorgabe), geplant);
  // Ein Neuaufbau in dieser Woche haelt es ebenso, an der Grenze wie waehrend der Massnahme. Eine gemeinsam
  // abgemachte Woche folgt der Grenze.
  const neu = plan.map((z) => ({ ...z, day: weekdayShortZurich(z.date), slot: "ganztags", watchEligible: false }));
  const gekuerzt = async (id) => (await netzFuerNeuaufbau(id, neu, LMO, [])).gekuerzt;
  assert.deepEqual([await gekuerzt(vorgabe), await gekuerzt(hoch)], [[], []]);
  assert.ok((await gekuerzt(await konto({ sport: "laufsport", einheiten, plan, trainingSkeleton: makro() }))).length > 0);
});
