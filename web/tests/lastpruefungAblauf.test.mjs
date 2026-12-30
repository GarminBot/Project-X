// Die Lastpruefung am gespeicherten Plan (lib/lastpruefungAblauf.ts, R-128; Auftrag «Stabilisierung
// nach Audit» R-115, S-21): einmal am Tag, Umfang vor Dichte vor Intensitaet, EINE Nachricht mit der
// Zahl, und sieben Tage lang nichts dazu.
//
// Gegen die lokale Datenbank, an einem festen Montag weit vorn: jeder Lauf dieser Tests liegt davor.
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

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities, healthMetrics, sentNotifications } = await import("../db/schema.ts");
const { and, eq } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const { laufLastpruefung, LASTPRUEFUNG_KIND } = await import("../lib/lastpruefungAblauf.ts");
const { ungemeldeteAenderungen } = await import("../lib/planProtokoll.ts");
const { planMeldungText } = await import("../lib/planMeldung.ts");
const { pruefeAenderung } = await import("../lib/planAenderungNetz.ts");
const { ladeSportSchnitte, netzFuerNeuaufbau } = await import("../lib/wochenvertragNetz.ts");
const { mergeDuplicateActivities } = await import("../lib/analyticsShaping.ts");
const { planRefreshNeed } = await import("../lib/plan.ts");
const { shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");

const konten = [];
after(async () => {
  if (LOKAL) for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const MO = "2031-03-03";
const [DI, MI, DO, FR, SA, SO] = [1, 2, 3, 4, 5, 6].map((n) => shiftIsoDate(MO, n));
const GRUND = "Deine Form fällt seit über 7 Tagen (heute -31) und deine Load Ratio liegt bei 1.62 (über 1.5 ist zu viel).";
const URTEIL = { level: "reduzieren", nfor: false, grund: GRUND, signals: [], activeCount: 2, action: "", hasData: true, nacht: "fertig" };
const RUHIG = { ...URTEIL, level: "ok", grund: null };

const locker = (date, min, mehr = {}) => ({ date, title: "Lockere Radfahrt", detail: `${min} Min locker.`, sessionTyp: "z1z2", durationMin: min, ...mehr });
const schwelle = (date, mehr = {}) => ({ date, title: "Schwelle Rad", detail: "15 Min einfahren, 5×6 Min an der Schwelle mit 2 Min lockerem Treten dazwischen, 10 Min ausfahren.", sessionTyp: "schwelle", durationMin: 65, arbeitMin: 30, ...mehr });
const ruhe = (date, mehr = {}) => ({ date, title: "Ruhetag", detail: "Frei.", sessionTyp: "ruhe", durationMin: 0, ...mehr });
const WOCHE = [ruhe(MO), locker(DI, 60), schwelle(MI), ruhe(DO), locker(FR, 50), locker(SA, 120, { title: "Lange Radfahrt" }), ruhe(SO)];

async function konto(plan, { sport = "radsport", einheiten = [], ...profil } = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `last-${id}@test.invalid`, name: "Last", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(athleteProfiles).values({ userId: id, sport, level: "amateur", weeklyGoalHours: 6, coachIntroCompleted: true, planPhaseLabel: "Aufbau", ...profil });
  if (einheiten.length > 0) await db.insert(activities).values(einheiten.map((e) => ({ userId: id, title: "Lauf", type: "Lauf", source: "Manuell", ...e })));
  for (const { date, pinned, ...z } of plan) await repo.setPlannedWorkout(id, date, { day: weekdayShortZurich(date), vereinbart: pinned === true, note: "Test", ...z });
  return id;
}
const lauf = async (id, { urteil = URTEIL, urteilAm = async () => URTEIL, heute = MO, stunde = 12, darf = async () => true } = {}) =>
  laufLastpruefung(id, { heute, profil: await repo.getAthleteProfile(id), urteil, urteilAm, darf, stunde });
const planVon = async (id) => Object.fromEntries((await repo.getPlannedWorkouts(id)).map((w) => [w.date, w]));
const dauern = (plan) => [DI, MI, DO, FR, SA, SO].map((d) => plan[d]?.durationMin ?? null);
const massnahme = async (id) => (await repo.getAthleteProfile(id)).lastMassnahme;

test("Umfang zuerst: lockere kuerzer, die harte und die lange bleiben, EINE Nachricht mit der Zahl, und danach nichts mehr", mitDb, async () => {
  const id = await konto(WOCHE);
  const hinweise = await lauf(id);
  assert.equal(hinweise.length, 2, hinweise.join("\n"));
  const plan = await planVon(id);
  // 295 Minuten geplant, 15 % weniger: 45 in Fuenferschritten.
  assert.deepEqual(dauern(plan), [30, 65, 0, 35, 120, 0]);
  assert.equal(plan[DI].detail, "30 Min locker.");
  assert.equal(plan[DI].note, "Angepasst: weniger Umfang");
  assert.equal(plan[DI].pinned, false, "die Kuerzung ist keine Abmachung");

  const offen = await ungemeldeteAenderungen(id);
  assert.deepEqual(offen.map((e) => [e.quelle, e.stufe, e.datum]), [["lastpruefung", 4, DI], ["lastpruefung", 4, FR]]);
  const text = planMeldungText(offen, Object.values(plan), MO);
  assert.equal(text.split("heute -31").length, 2, `der Grund steht genau einmal da: ${text}`);
  assert.match(text, /Darum nehme ich bis So 09\.03\. rund 45 Minuten lockeren Umfang heraus\. Die harten Einheiten bleiben\./);

  const m = await massnahme(id);
  assert.deepEqual([m.am, m.bis, m.geaendert, m.grund], [MO, SO, true, GRUND]);
  assert.match(m.was, /kuerzer sind Di 04\.03\. "Lockere Radfahrt" \(30 Min\), Fr 07\.03\. "Lockere Radfahrt" \(35 Min\); alles andere bleibt/);

  // Der naechste Durchgang am selben Tag und jeder Tag, solange die Massnahme gilt.
  assert.deepEqual(await lauf(id), []);
  for (const heute of [DI, MI, SA]) assert.deepEqual(await lauf(id, { heute }), [], heute);
  assert.deepEqual(dauern(await planVon(id)), [30, 65, 0, 35, 120, 0]);
});

test("Reicht der Umfang nicht, kommt die harte Einheit einen Tag spaeter", mitDb, async () => {
  const id = await konto([schwelle(DI), locker(MI, 30), ruhe(DO), locker(FR, 30), locker(SA, 35), ruhe(SO)]);
  const hinweise = await lauf(id);
  const plan = await planVon(id);
  assert.deepEqual([plan[DI].title, plan[MI].title], ["Lockere Radfahrt", "Schwelle Rad"], hinweise.join("\n"));
  assert.equal(plan[MI].detail, schwelle(MI).detail, "die Einheit selbst bleibt, wie sie ist");
  assert.equal(plan[MI].pinned, false);
  const offen = await ungemeldeteAenderungen(id);
  assert.ok(offen.every((e) => e.quelle === "lastpruefung") && offen.some((e) => e.art === "verschoben"));
  assert.match(planMeldungText(offen, Object.values(plan), MO), /Darum kommt die nächste harte Einheit später, dazwischen liegt mehr Erholung\. Sie selbst bleibt gleich\./);
  // Reicht der Umfang nicht, sagt die Kuerzung davor trotzdem, was erhalten bleibt, und behauptet
  // nicht, die harten Einheiten blieben: eine davon aendert sich im selben Durchgang.
  assert.ok(!offen.some((e) => /Die harten Einheiten bleiben/.test(e.grund ?? "")), JSON.stringify(offen.map((e) => e.grund)));
  for (const e of offen.filter((x) => /lockeren Umfang heraus/.test(x.grund ?? ""))) assert.match(e.grund, /heraus\. Keine Einheit fällt weg\.$/);
  assert.match((await massnahme(id)).was, /"Schwelle Rad" liegt neu am Mi 05\.03\. statt am Di 04\.03\./);
});

test("Geht auch das nicht, hat sie eine Wiederholung weniger, nie «locker statt hart»", mitDb, async () => {
  const id = await konto([schwelle(DI), locker(MI, 30, { pinned: true }), locker(DO, 30, { pinned: true }), ruhe(FR), locker(SA, 30), ruhe(SO)]);
  await lauf(id);
  const plan = await planVon(id);
  assert.match(plan[DI].detail, /^15 Min einfahren, 4×6 Min an der Schwelle/);
  assert.deepEqual([plan[DI].sessionTyp, plan[DI].durationMin, plan[DI].arbeitMin, plan[DI].title], ["schwelle", 57, 24, "Schwelle Rad"]);
  assert.deepEqual([plan[MI].durationMin, plan[DO].durationMin], [30, 30]);
  const [eintrag, ...mehr] = await ungemeldeteAenderungen(id);
  assert.equal(mehr.length, 0);
  assert.match(eintrag.grund, /eine Wiederholung weniger\. Das Tempo bleibt\.$/);
});

test("Liegt der Plan schon tiefer oder ist alles vereinbart, aendert sie nichts, und der Coach weiss es", mitDb, async () => {
  const fest = await konto(WOCHE.map((z) => ({ ...z, pinned: true })));
  assert.match((await lauf(fest)).join(), /nichts geaendert/);
  assert.deepEqual(dauern(await planVon(fest)), [60, 65, 0, 50, 120, 0]);
  const m = await massnahme(fest);
  assert.deepEqual([m.geaendert, m.bis], [false, SO]);
  assert.deepEqual(await ungemeldeteAenderungen(fest), []);

  const wenig = await konto([locker(DI, 40), ruhe(MI), ruhe(DO), locker(FR, 40), ruhe(SA), ruhe(SO)], {
    einheiten: [[-6, 120], [-3, 120], [-2, 60]].map(([n, durationMin]) => ({ date: shiftIsoDate(MO, n), type: "Radfahrt", title: "Rad", durationMin, distanceKm: 40 })),
  });
  assert.match((await lauf(wenig)).join(), /schon deutlich weniger geplant/);
  assert.deepEqual(dauern(await planVon(wenig)), [40, 0, 0, 40, 0, 0]);
});

test("Braeche die Kuerzung eine Vorgabe von ihm, bleibt der Plan, und der Coach fragt", mitDb, async () => {
  // Sechs Stunden sind fuer diese Woche vereinbart: 295 Minuten liegen in der Toleranz, 250 nicht mehr.
  const id = await konto(WOCHE, { trainingSkeleton: { eintraege: [], makroplan: { am: "2031-02-01", wochen: [{ montag: MO, stunden: 6 }] }, gesetztAm: "2031-02-01", quelle: "chat" } });
  assert.match((await lauf(id)).join(), /braeche eine Vorgabe/);
  assert.deepEqual(dauern(await planVon(id)), [60, 65, 0, 50, 120, 0]);
  const m = await massnahme(id);
  assert.equal(m.geaendert, false);
  assert.match(m.was, /frag ihn einmal, ob er trotzdem kuerzen will/);
  assert.deepEqual(await ungemeldeteAenderungen(id), [], "ohne Aenderung keine Nachricht");
});

test("Zu frueh, ohne fertige Nacht, ohne Erlaubnis oder ohne Plan des Coachs geschieht nichts, und der Tag bleibt offen", mitDb, async () => {
  const id = await konto(WOCHE);
  assert.deepEqual(await lauf(id, { stunde: 9 }), []);
  for (const nacht of ["fehlt", "unvollstaendig"]) assert.deepEqual(await lauf(id, { urteil: { ...URTEIL, nacht }, stunde: 17 }), [], nacht);
  assert.deepEqual(await lauf(id, { darf: async () => false }), []);
  const ohnePlan = await konto(WOCHE, { planPhaseLabel: null });
  assert.deepEqual(await lauf(ohnePlan), []);
  for (const k of [id, ohnePlan]) assert.deepEqual([dauern(await planVon(k)), await massnahme(k)], [[60, 65, 0, 50, 120, 0], null]);
  // Am Abend wartet niemand mehr auf die Nacht.
  assert.equal((await lauf(id, { urteil: { ...URTEIL, nacht: "fehlt" }, stunde: 18 })).length, 2);
});

test("Geprueft wird einmal am Tag, und die dritte Woche in Folge ueberlaesst sie der Planung", mitDb, async () => {
  const id = await konto(WOCHE);
  assert.deepEqual(await lauf(id, { urteil: RUHIG }), []);
  assert.deepEqual(await lauf(id), [], "am selben Tag kein zweites Urteil");
  assert.deepEqual(dauern(await planVon(id)), [60, 65, 0, 50, 120, 0]);
  assert.ok((await lauf(id, { heute: DI })).length > 0, "am naechsten Tag schon");
  // Eine volle Entlastungswoche baut planRefreshNeed, hier wird nicht zusaetzlich gekuerzt.
  const nfor = await konto(WOCHE);
  assert.deepEqual(await lauf(nfor, { urteil: { ...URTEIL, nfor: true } }), []);
  assert.deepEqual([dauern(await planVon(nfor)), await massnahme(nfor)], [[60, 65, 0, 50, 120, 0], null]);
});

test("Scheitert ein Durchgang, versucht es der naechste am selben Tag wieder", mitDb, async () => {
  const id = await konto(WOCHE);
  const kaputt = { planPhaseLabel: "Aufbau", get lastMassnahme() { throw new Error("Verbindung weg"); } };
  assert.match((await laufLastpruefung(id, { heute: MO, profil: kaputt, urteil: URTEIL, darf: async () => true, stunde: 12 })).join(), /gescheitert/);
  const belegt = await db.select().from(sentNotifications).where(and(eq(sentNotifications.userId, id), eq(sentNotifications.kind, LASTPRUEFUNG_KIND)));
  assert.equal(belegt.length, 0);
  assert.equal((await lauf(id)).length, 2);
});

test("Hat sie nur gefragt und steht ihr Grund nicht mehr, gilt sie nicht weiter: zu jeder Stunde, ohne neue Frage", mitDb, async () => {
  const gefragt = { am: MO, bis: SO, grund: GRUND, was: "nichts geaendert, frag ihn einmal", geaendert: false };
  const danach = async (lastMassnahme, mehr) => {
    const id = await konto(WOCHE, { lastMassnahme });
    const hinweise = await lauf(id, { heute: DI, urteil: RUHIG, ...mehr });
    return { hinweise: hinweise.join("\n"), m: await massnahme(id), id };
  };
  const tage = [];
  // Um drei Uhr nachts prueft sie noch nichts, raeumt aber auf. Gerechnet wird der Tag, an dem sie anschlug.
  const weg = await danach(gefragt, { stunde: 3, urteilAm: async (tag) => (tage.push(tag), { ...RUHIG, level: "beobachten" }) });
  assert.deepEqual([weg.m, tage], [null, [MO]]);
  assert.match(weg.hinweise, /die Massnahme vom 2031-03-03 gilt nicht mehr/);
  assert.deepEqual(dauern(await planVon(weg.id)), [60, 65, 0, 50, 120, 0]);
  assert.deepEqual(await ungemeldeteAenderungen(weg.id), [], "der Athlet bekommt keine Nachricht darueber");

  // Der Grund steht noch: er hat sich seither nur erholt. Oder sie hat etwas geaendert: das gilt sieben Tage.
  assert.deepEqual((await danach(gefragt, { stunde: 3 })).m, gefragt);
  const geaendert = { ...gefragt, geaendert: true };
  assert.deepEqual((await danach(geaendert, { stunde: 3, urteilAm: async () => RUHIG })).m, geaendert);
  // Laesst sich der Tag nicht nachrechnen, bleibt sie, und der Lauf geht weiter.
  assert.deepEqual((await danach(gefragt, { urteilAm: async () => { throw new Error("Verbindung weg"); } })).m, gefragt);

  // Am selben Tag gilt das Urteil dieses Laufs. Und schlaegt sie heute aus einem neuen Grund an, nimmt sie wie sonst Last heraus.
  const heute = await danach({ ...gefragt, am: DI }, { stunde: 3, urteilAm: async () => URTEIL });
  assert.equal(heute.m, null);
  const neu = await danach(gefragt, { urteil: URTEIL, urteilAm: async () => RUHIG });
  assert.deepEqual([neu.m.am, neu.m.geaendert], [DI, true], neu.hinweise);
});

test("Am Sonntag plant erst die Wochenplanung; ihr Netz nimmt denselben Umfang heraus", mitDb, async () => {
  const id = await konto([locker(SO, 60)]);
  assert.match((await lauf(id, { heute: SO })).join(), /erst noch geplant/);
  const m = await massnahme(id);
  assert.equal(m.geaendert, false);
  assert.match(m.was, /die Tage danach plant die Wochenplanung mit weniger lockerem Umfang/);

  const neu = WOCHE.map((z) => ({ ...z, date: shiftIsoDate(z.date, 7), day: weekdayShortZurich(z.date), slot: "ganztags", watchEligible: false }));
  const mit = await netzFuerNeuaufbau(id, neu, SO, []);
  assert.ok(mit.gekuerzt.length > 0 && mit.gekuerzt.every((x) => x.includes(`Lastpruefung vom ${SO}`)), mit.gekuerzt.join("\n"));
  // Sie gilt bis Samstag; die Schwelle bleibt.
  const zeile = (z, d) => z.zeilen.find((w) => w.date === shiftIsoDate(d, 7));
  assert.ok(zeile(mit, DI).durationMin < 60);
  assert.equal(zeile(mit, MI).durationMin, 65);
  // Ohne laufende Massnahme bleibt derselbe Plan, wie er ist.
  await repo.updateAthleteProfile(id, { lastMassnahme: null });
  const ohne = await netzFuerNeuaufbau(id, neu, SO, []);
  assert.deepEqual(ohne.gekuerzt, []);
});

test("S-21: die Laufwoche liegt weit ueber dem Schnitt — der Umfang wird kuerzer, ohne dass sonst etwas anschlaegt", mitDb, async () => {
  const einheiten = [1, 2, 3, 4].flatMap((w) => [1, 4].map((n) => ({ date: shiftIsoDate(MO, -7 * w + n), durationMin: 100, distanceKm: 17 })));
  const lockerLauf = (date, min) => ({ ...locker(date, min), title: "Lockerer Lauf" });
  const id = await konto([ruhe(MO), lockerLauf(DI, 60), { ...schwelle(MI), title: "Schwelle Lauf", detail: "5×6 Min an der Schwelle." }, ruhe(DO), lockerLauf(FR, 60), { ...lockerLauf(SA, 120), title: "Longrun" }, ruhe(SO)], { sport: "laufsport", einheiten });
  const hinweise = await lauf(id, { urteil: RUHIG });
  assert.ok(hinweise.length > 0 && hinweise.every((h) => h.includes("Grenze je Sportart")), hinweise.join("\n"));
  const plan = await planVon(id);
  // 305 Minuten geplant, im Schnitt 200 gelaufen: hoechstens 220.
  assert.deepEqual(dauern(plan), [30, 65, 0, 30, 95, 0], "zuerst die lockeren, dann die lange; die Qualitaet bleibt");
  const offen = await ungemeldeteAenderungen(id);
  const text = planMeldungText(offen, Object.values(plan), MO);
  assert.match(text, /305 Minuten Laufen, im Schnitt deiner letzten normalen Wochen waren es 200/);
  assert.equal(text.split("im Schnitt deiner letzten normalen Wochen").length, 2, "ein Grund, einmal");
  assert.equal(await massnahme(id), null, "die Grenze je Sportart ist keine Massnahme fuer sieben Tage");
  // Die Einheit von heute bleibt: er kann schon unterwegs sein.
  const dienstag = await konto([ruhe(MO), lockerLauf(DI, 60), ruhe(MI), ruhe(DO), lockerLauf(FR, 90), { ...lockerLauf(SA, 120), title: "Longrun" }, ruhe(SO)], { sport: "laufsport", einheiten });
  assert.ok((await lauf(dienstag, { urteil: RUHIG, heute: DI })).length > 0);
  assert.deepEqual(dauern(await planVon(dienstag)), [60, 0, 0, 40, 120, 0]);

  // «Jede Kuerzung nennt die Zahl, die auch in der App steht»: dieselbe auf der Analyse-Seite.
  const [profile, races, roh] = await Promise.all([repo.getAthleteProfile(id), repo.getRaces(id), repo.getActivities(id, 200)]);
  assert.deepEqual(await ladeSportSchnitte(id, { profile, races, aktivitaeten: mergeDuplicateActivities(roh), heute: MO }), [{ wort: "Laufen", minuten: 200 }]);
  const seite = readFileSync(new URL("../app/analytics/page.tsx", import.meta.url), "utf8");
  assert.match(seite, /ladeSportSchnitte\(/);
  assert.match(seite, /Im Schnitt deiner letzten normalen Wochen/);
});

// ── NACH EINER KRANKHEIT (Fynn, 28.12.2026): der Umfang kommt in Stufen zurueck ──

/** Fuenf Wochen mit je 300 Minuten, die letzte vor MO ohne Training. */
const FUENF_WOCHEN = (type, title) => [2, 3, 4, 5, 6].flatMap((w) => [1, 4].map((n) => ({ date: shiftIsoDate(MO, -7 * w + n), type, title, durationMin: 150, distanceKm: 25 })));
const melde = (id, tage) => db.insert(healthMetrics).values(tage.map(([n, tagesDetail]) => ({ userId: id, date: shiftIsoDate(MO, n), source: "Apple Health", tagesDetail })));
/** Sieben Tage krank, am Montag wieder gesund gemeldet. */
const ZURUECK = [...[-9, -7, -5, -3].map((n) => [n, { symptome: { Husten: 2 } }]), [-2, { symptomfrei: true }], [0, { symptomfrei: true }]];
const vorschlag = (zeilen) => [...zeilen, ...zeilen.map((z) => ({ ...z, date: shiftIsoDate(z.date, 7) }))].map((z) => ({ ...z, day: weekdayShortZurich(z.date), slot: "ganztags", watchEligible: false }));
const minutenAb = (zeilen, montag) => zeilen.filter((z) => z.date >= montag && z.date < shiftIsoDate(montag, 7)).reduce((s, z) => s + (z.durationMin ?? 0), 0);

test("Der Neuaufbau nach einer Krankheit legt die Stufen fest, auch gegen eine Vorgabe; ohne Krankheit kuerzt er den ganzen Umfang nicht", mitDb, async () => {
  const einheiten = FUENF_WOCHEN("Radfahrt", "Rad");
  const VIEL = [ruhe(MO), locker(DI, 70), locker(MI, 70), ruhe(DO), locker(FR, 70), locker(SA, 120, { title: "Lange Radfahrt" }), ruhe(SO)];
  const vorgabe = { trainingSkeleton: { eintraege: [], makroplan: { am: "2031-02-01", wochen: [{ montag: MO, stunden: 5.5 }, { montag: shiftIsoDate(MO, 7), stunden: 5.5 }] }, gesetztAm: "2031-02-01", quelle: "chat" } };
  for (const mehr of [{}, vorgabe]) {
    const id = await konto([], { einheiten, ...mehr });
    await melde(id, ZURUECK);
    const { zeilen, gekuerzt } = await netzFuerNeuaufbau(id, vorschlag(VIEL), MO, []);
    // Ueblich 300: zuerst 180, dann 270. Geplant waren je 330.
    assert.ok(minutenAb(zeilen, MO) <= 190 && minutenAb(zeilen, MO) >= 165, `${minutenAb(zeilen, MO)} Min: ${gekuerzt.join(", ")}`);
    assert.ok(minutenAb(zeilen, shiftIsoDate(MO, 7)) <= 280 && minutenAb(zeilen, shiftIsoDate(MO, 7)) >= 255, String(minutenAb(zeilen, shiftIsoDate(MO, 7))));
  }
  const gesund = await konto([], { einheiten: einheiten.map((e) => ({ ...e, date: shiftIsoDate(e.date, 7) })) });
  const ohne = await netzFuerNeuaufbau(gesund, vorschlag(VIEL.map((z) => ({ ...z, durationMin: z.durationMin * 2 }))), MO, []);
  assert.deepEqual(ohne.gekuerzt, []);
  assert.ok(ohne.umfang.length > 0, "zu viel waere es, das steht im Protokoll");
});

test("Solange er krank ist, zaehlen die gesperrten Tage nicht mit: die Tage danach werden nicht doppelt gekuerzt", mitDb, async () => {
  const id = await konto([], { einheiten: FUENF_WOCHEN("Radfahrt", "Rad") });
  await melde(id, [[-1, { symptome: { Husten: 2 } }], [0, { symptome: { Husten: 2 } }]]);
  const plan = [ruhe(MO), locker(DI, 90), locker(MI, 90), ruhe(DO), locker(FR, 40), locker(SA, 50), ruhe(SO)];
  const { zeilen, gekuerzt } = await netzFuerNeuaufbau(id, vorschlag(plan).slice(0, 7), MO, []);
  // Fruehestens am Donnerstag beschwerdefrei: vier Tage zu 60 % von 300 sind 103 Minuten, geplant sind danach 90.
  assert.deepEqual(gekuerzt, []);
  assert.deepEqual(zeilen.map((z) => z.durationMin), [0, 0, 0, 0, 40, 50, 0]);
});

test("Die taegliche Pruefung haelt die Stufe erst ab der Freigabe: vorher gilt die Sperre, und mit der Freigabe entsteht der Plan neu", mitDb, async () => {
  const lockerLauf = (date, min) => ({ ...locker(date, min), title: "Lockerer Lauf" });
  const plan = [ruhe(MO), lockerLauf(DI, 60), lockerLauf(MI, 60), ruhe(DO), lockerLauf(FR, 60), { ...lockerLauf(SA, 110), title: "Longrun" }, ruhe(SO)];
  const einheiten = FUENF_WOCHEN("Lauf", "Lauf");
  const offen = await konto(plan, { sport: "laufsport", einheiten });
  await melde(offen, [[-1, { symptome: { Husten: 2 } }], [0, { symptome: { Husten: 2 } }]]);
  assert.deepEqual(await lauf(offen, { urteil: RUHIG }), []);
  assert.deepEqual(dauern(await planVon(offen)), [60, 60, 0, 60, 110, 0]);

  const frei = await konto(plan, { sport: "laufsport", einheiten });
  await melde(frei, ZURUECK);
  assert.ok((await lauf(frei, { urteil: RUHIG })).length > 0);
  const nachher = dauern(await planVon(frei)).reduce((s, m) => s + m, 0);
  assert.ok(nachher >= 165 && nachher <= 190, String(nachher));
  const text = planMeldungText(await ungemeldeteAenderungen(frei), Object.values(await planVon(frei)), MO);
  assert.match(text, /290 Minuten Laufen, im Schnitt deiner letzten normalen Wochen waren es 300\. Nach deiner Krankheit kommt der Umfang in Stufen zurück, darum sind die lockeren Einheiten kürzer\./);
});

test("Waehrend der Massnahme nimmt der Coach von sich aus nichts mehr heraus; was der Athlet will, gilt", mitDb, async () => {
  const id = await konto(WOCHE);
  await lauf(id);
  const kuerzer = { action: "set", date: MI, title: "Schwelle Rad", detail: "3×6 Min an der Schwelle.", sessionTyp: "schwelle", durationMin: 50, arbeitMin: 18, vereinbart: false };
  const nein = await pruefeAenderung(id, [kuerzer], MO);
  assert.match(nein.ablehnung ?? "", /^NICHT geaendert: ueber die Last hat die Lastpruefung am 2031-03-03 entschieden/);
  for (const op of [{ action: "clear", date: FR, vereinbart: false }, { ...kuerzer, sessionTyp: "z1z2", title: "Lockere Radfahrt", detail: "65 Min locker.", durationMin: 65 }]) {
    assert.match((await pruefeAenderung(id, [op], MO)).ablehnung ?? "", /Lastpruefung/, op.action);
  }
  const lastSperre = async (op) => /Lastpruefung am/.test((await pruefeAenderung(id, [op], MO)).ablehnung ?? "");
  assert.equal(await lastSperre({ ...kuerzer, vereinbart: true }), false, "er will es so");
  assert.equal(await lastSperre({ ...kuerzer, durationMin: 65, arbeitMin: 30, detail: "3×10 Min an der Schwelle." }), false, "gleich viel, nur anders");
  assert.equal(await lastSperre({ action: "move", date: FR, toDate: SO, vereinbart: false }), false, "verschoben ist nicht herausgenommen");
  // Ohne Massnahme gilt die Sperre nicht.
  await repo.updateAthleteProfile(id, { lastMassnahme: null });
  assert.equal(await lastSperre(kuerzer), false);
});

test("Der Planlauf prueft die Last vor der Planung; neu gebaut wird erst beim Verdacht der dritten Woche", () => {
  const quelle = readFileSync(new URL("../app/api/cron/plan-review/route.ts", import.meta.url), "utf8");
  const [pruefung, bedarf] = [quelle.indexOf("await laufLastpruefung("), quelle.indexOf("= planRefreshNeed(")];
  assert.ok(pruefung > 0 && bedarf > pruefung, "vorher, damit ein Neuaufbau dieses Laufs die Massnahme schon kennt");
  // Ob der Grund einer frueheren Frage noch steht, sagt dieselbe Rechnung fuer ihren Tag.
  assert.match(quelle.slice(pruefung, bedarf), /urteilAm: \(tag\) => loadOverloadVerdict\(userId, profile\.performanceSettings, tag, /);
  assert.match(quelle.slice(bedarf, bedarf + 400), /overload\.nfor/);
  // Mit festem Tag: die Sperre von 20 Stunden rechnet gegen den Mittag, und mit der echten Uhr war der Test ab 23 Uhr rot.
  const seit = { coachIntroCompleted: true, planLastRegeneratedAt: new Date("2026-10-06T08:00:00Z"), planLastAttemptAt: null, trainingSkeleton: null, settingsChangedAt: null };
  assert.equal(planRefreshNeed(seit, "2099-01-01", "2026-10-07", [], [], false).needed, false);
  const nfor = planRefreshNeed(seit, "2099-01-01", "2026-10-07", [], [], true);
  assert.deepEqual([nfor.needed, /Entlastungswoche/.test(nfor.reason)], [true, true], nfor.reason);
});
