// Rangfolge und ein Weg fuer jede Planaenderung (lib/planAenderung.ts, lib/planAenderungNetz.ts).
//
// Der Auftrag (22.12.2026): «Die ganze betroffene Woche durch den Validator schicken, nicht nur die
// geaenderte Einheit … Verstoesst das Ergebnis gegen den Validator, wird es nicht gespeichert. Der
// Coach nennt den Konflikt und bietet hoechstens zwei Varianten an.»
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { STUFE_DER_QUELLE } from "../lib/aenderungsQuelle.ts";
import {
  abmachungenImWeg,
  ablehnungsText,
  entscheide,
  istVerstoss,
  neueVerstoesse,
  skelettNach,
  spieleDurch,
  stufeDesBefunds,
  varianten,
} from "../lib/planAenderung.ts";

const HEUTE = "2026-11-02"; // Montag
const TAG = (i) => new Date(Date.parse(HEUTE) + i * 86_400_000).toISOString().slice(0, 10);
const z = (i, typ, mehr = {}) => ({ date: TAG(i), title: typ === "ruhe" ? "Ruhetag" : `Einheit ${typ}`, detail: "x", sessionTyp: typ, durationMin: typ === "ruhe" ? 0 : 60, arbeitMin: null, slot: "ganztags", pinned: false, ...mehr });
const befund = (b) => ({ stufe: "warnung", text: "x", ...b });
const kurz = (zs) => zs.map((x) => `${x.date.slice(8)}:${x.slot}:${x.title}${x.pinned ? "*" : ""}`);

// ── DIE RANGFOLGE ───────────────────────────────────────────────────────────

test("Rangfolge: Sicherheit vor Vorgabe vor Mindestreiz vor Last vor Feinschliff", () => {
  assert.deepEqual([STUFE_DER_QUELLE.krankheit, STUFE_DER_QUELLE.beschwerde, STUFE_DER_QUELLE.trainer, STUFE_DER_QUELLE.athlet, STUFE_DER_QUELLE.lastpruefung, STUFE_DER_QUELLE.planer], [1, 1, 2, 2, 4, 5]);
  assert.equal(stufeDesBefunds(befund({ art: "gesundheit" })), 1);
  assert.equal(stufeDesBefunds(befund({ art: "struktur", vereinbarung: "laenger" })), 2);
  assert.equal(stufeDesBefunds(befund({ art: "pflichttermin" })), 2);
  assert.equal(stufeDesBefunds(befund({ art: "intensitaet", wochenregel: "qualitaet" })), 2, "eine vereinbarte Wochenzahl ist eine Abmachung");
  assert.equal(stufeDesBefunds(befund({ art: "kraft", woche: HEUTE })), 3, "Kraft nie auf null");
  assert.equal(stufeDesBefunds(befund({ art: "intensitaet", abstand: { vor: TAG(1), nach: TAG(2), ziel: null } })), 4);
  assert.equal(stufeDesBefunds(befund({ art: "umfang" })), 4);
});

test("Entscheid: Sicherheit haelt immer auf, auch gegen seinen belegten Wunsch", () => {
  const op = { action: "set", date: TAG(1), aufWunsch: "ich will aber laufen" };
  const e = entscheide([befund({ art: "gesundheit", datum: TAG(1) })], [op], () => true);
  assert.equal(e.sperrt.length, 1);
  assert.equal(e.genannt.length, 0);
});

test("Entscheid: Abmachung, Mindestreiz und Last fragen zuerst — und gelten danach auf seinen Wunsch", () => {
  const faelle = [
    befund({ art: "struktur", vereinbarung: "laenger", datum: TAG(1) }),
    befund({ art: "kraft", woche: HEUTE, datum: HEUTE }),
    befund({ art: "intensitaet", datum: TAG(1), abstand: { vor: TAG(0), nach: TAG(1), ziel: TAG(1) } }),
    befund({ art: "umfang", datum: HEUTE }),
  ];
  for (const b of faelle) {
    const op = { action: "set", date: TAG(1) };
    assert.equal(entscheide([b], [op], () => false).sperrt.length, 1, `${b.art}: ohne Wunsch zuerst fragen`);
    assert.equal(entscheide([b], [op], () => true).genannt.length, 1, `${b.art}: sein Wunsch geht vor, aber nicht still`);
  }
});

test("Entscheid: was er streicht, gilt ohne Rueckfrage — ausser es bricht eine Abmachung", () => {
  const clear = { action: "clear", date: TAG(1) };
  assert.equal(entscheide([befund({ art: "kraft", woche: HEUTE, datum: HEUTE })], [clear], () => false).sperrt.length, 0);
  assert.equal(entscheide([befund({ art: "struktur", vereinbarung: "doppeltag", datum: TAG(1) })], [clear], () => false).sperrt.length, 1);
});

test("Entscheid: von sich aus bricht der Coach nichts — auch ein Zitat hilft ihm nicht", () => {
  const op = { action: "clear", date: TAG(1), vereinbart: false, aufWunsch: "egal" };
  assert.equal(entscheide([befund({ art: "kraft", woche: HEUTE, datum: HEUTE })], [op], () => true).sperrt.length, 1, "Qualitaet und Kraft werden verschoben, nicht gestrichen");
});

test("Entscheid: eine falsche Vorgabe schreibt das Modell neu; nennt er selbst eine Zahl, gilt sie", () => {
  const b = befund({ art: "zielwert", datum: TAG(1), text: "4:10/km passt nicht zum Test" });
  const op = (aufWunsch) => ({ action: "set", date: TAG(1), aufWunsch });
  assert.equal(entscheide([b], [op("mach es trotzdem bitte")], () => true).sperrt.length, 1);
  assert.equal(entscheide([b], [op("ich will 4:10 laufen")], () => true).genannt.length, 1);
  const text = ablehnungsText({ sperrt: [b], genannt: [] }, [], false);
  assert.match(text, /^Nichts geändert/, "daran erkennt das Nachfassen eine Ablehnung (lib/engines/speicherBehauptung.ts)");
  assert.doesNotMatch(text, /aufWunsch/);
});

test("Hinweise, Vergleiche mit der Historie und der weiche lange Lauf halten nichts auf", () => {
  assert.equal(istVerstoss(befund({ art: "intensitaet", stufe: "hinweis" })), false);
  for (const art of ["tempo", "puls", "volumen", "dauer", "kontinuitaet", "tonalitaet"]) assert.equal(istVerstoss(befund({ art })), false, art);
  assert.equal(istVerstoss(befund({ art: "struktur", wochenregel: "langerLauf" })), false);
  assert.equal(istVerstoss(befund({ art: "struktur", stufe: "fehler" })), true);
});

test("Eine Abmachung aendert der Coach nie von sich aus", () => {
  const zeilen = [z(1, "schwelle", { pinned: true }), z(2, "z1z2")];
  for (const op of [{ action: "set", date: TAG(1), title: "Locker", detail: "x" }, { action: "clear", date: TAG(1) }, { action: "move", date: TAG(1), toDate: TAG(3) }]) {
    assert.equal(abmachungenImWeg(zeilen, { ...op, vereinbart: false }).length, 1, op.action);
    assert.equal(abmachungenImWeg(zeilen, op).length, 0, "auf seine Bitte schon");
  }
  assert.equal(abmachungenImWeg(zeilen, { action: "clear", date: TAG(2), vereinbart: false }).length, 0);
  assert.equal(abmachungenImWeg([z(1, "ruhe", { pinned: true })], { action: "set", date: TAG(1), title: "Lauf", detail: "x", vereinbart: false }).length, 1, "abgesagt heisst abgesagt");
});

// ── WAS IST NEU? ────────────────────────────────────────────────────────────

const woche = (mehr = {}) => [0, 1, 2, 3, 4, 5, 6].map((i) => mehr[i] ?? z(i, "z1z2"));
const neu = (vorher, nachher, zv, zn, tage) => neueVerstoesse({ vorher, nachher, zeilenVorher: zv, zeilenNachher: zn, beruehrt: new Set(tage), heute: HEUTE });

test("Gezaehlt wird nur, was die Aenderung neu bricht", () => {
  const alt = befund({ art: "kraft", woche: HEUTE, datum: HEUTE, text: "keine Krafteinheit. Am ehesten passt sie auf: Fr 6.11." });
  const gleich = { ...alt, text: "keine Krafteinheit. Am ehesten passt sie auf: Mi 4.11." };
  assert.equal(neu([alt], [gleich], woche(), woche(), [TAG(1)]).length, 0, "fehlte schon vorher");
  assert.equal(neu([], [gleich], woche(), woche(), [TAG(1)]).length, 1);
  assert.equal(neu([], [gleich], woche(), woche(), [TAG(8)]).length, 0, "eine andere Woche");
  const halb = woche().slice(0, 4);
  assert.equal(neu([], [gleich], halb, woche(), [TAG(4), TAG(5), TAG(6)]).length, 0, "wer eine halbe Woche fertig plant, hat die Kraft nicht gestrichen");
});

test("Schlimmer als vorher zaehlt auch: mehr Minuten, eine harte Einheit mehr, eine Kraft weniger", () => {
  const u = befund({ art: "umfang", datum: HEUTE, text: "Woche ab 2.11.: 420 Min geplant — hoechstens 300 Min" });
  const mit = (min) => woche({ 3: z(3, "z1z2", { durationMin: min }) });
  assert.equal(neu([u], [u], mit(60), mit(65), [TAG(3)]).length, 0, "fuenf Minuten sind keine neue Entscheidung");
  assert.equal(neu([u], [u], mit(60), mit(150), [TAG(3)]).length, 1);
  assert.equal(neu([u], [u], mit(150), mit(60), [TAG(3)]).length, 0, "weniger ist besser");
  const h = befund({ art: "intensitaet", datum: HEUTE, text: "3 harte Einheiten, vorgesehen sind hoechstens 2" });
  assert.equal(neu([h], [h], woche({ 1: z(1, "hit") }), woche({ 1: z(1, "hit"), 3: z(3, "hit") }), [TAG(3)]).length, 1);
  const k = befund({ art: "kraft", woche: HEUTE, datum: HEUTE });
  assert.equal(neu([k], [k], woche({ 1: z(1, "kraft"), 4: z(4, "kraft") }), woche({ 1: z(1, "kraft") }), [TAG(4)]).length, 1);
});

test("«Fester Termin fehlt» gilt nur fuer einen Tag, den die Aenderung anfasst", () => {
  const f = befund({ art: "struktur", stufe: "fehler", datum: TAG(9) });
  assert.equal(neu([], [f], woche(), woche(), [TAG(12)]).length, 0, "ein Tag weit voraus macht aus dem leeren Rest keine Luecke");
  assert.equal(neu([], [f], woche(), woche(), [TAG(9)]).length, 1);
});

// ── DIE SIMULATION ──────────────────────────────────────────────────────────

test("Simulation: verschieben raeumt den Tag, setzen loest einen Ganztag ab, streichen laesst einen Ruhetag", () => {
  const basis = [z(0, "z1z2"), z(1, "kraft", { slot: "am" }), z(1, "z1z2", { slot: "pm" })];
  assert.deepEqual(kurz(spieleDurch(basis, [{ action: "move", date: TAG(0), toDate: TAG(2) }], HEUTE)), ["02:ganztags:Ruhetag", "03:am:Einheit kraft", "03:pm:Einheit z1z2", "04:ganztags:Einheit z1z2*"]);
  const neueEinheit = (i, mehr = {}) => ({ action: "set", date: TAG(i), title: "Neu", detail: "x", sessionTyp: "z1z2", ...mehr });
  assert.deepEqual(kurz(spieleDurch(basis, [neueEinheit(0)], HEUTE)), ["02:ganztags:Neu", "03:am:Einheit kraft", "03:pm:Einheit z1z2"]);
  assert.deepEqual(kurz(spieleDurch(basis, [neueEinheit(1)], HEUTE)), kurz(basis), "auf ein Paar ohne Tageshaelfte: niemand hat gesagt, welche weg soll (R-148)");
  assert.deepEqual(kurz(spieleDurch(basis, [neueEinheit(1, { slot: "pm" })], HEUTE)), ["02:ganztags:Einheit z1z2", "03:am:Einheit kraft", "03:pm:Neu"]);
  assert.deepEqual(kurz(spieleDurch(basis, [{ action: "clear", date: TAG(1) }, neueEinheit(1)], HEUTE)), ["02:ganztags:Einheit z1z2", "03:ganztags:Neu"]);
  assert.deepEqual(kurz(spieleDurch(basis, [{ action: "clear", date: TAG(1), slot: "am" }], HEUTE)), ["02:ganztags:Einheit z1z2", "03:pm:Einheit z1z2"]);
  assert.deepEqual(kurz(spieleDurch(basis, [{ action: "clear", date: TAG(0) }], HEUTE))[0], "02:ganztags:Ruhetag*");
  assert.equal(spieleDurch(basis, [{ action: "set", date: TAG(3), title: "Schwelle", detail: "x", sessionTyp: "schwelle" }], HEUTE).length, 3, "ohne Arbeitszeit schreibt auch das Werkzeug nichts");
  assert.deepEqual(kurz(spieleDurch(basis, [{ action: "pin", date: TAG(1), slot: "pm" }], HEUTE)), ["02:ganztags:Einheit z1z2", "03:am:Einheit kraft", "03:pm:Einheit z1z2*"], "festhalten aendert nichts am Inhalt");
  const fest = [z(0, "z1z2"), z(2, "z1z2", { pinned: true })];
  assert.deepEqual(kurz(spieleDurch(fest, [{ action: "move", date: TAG(0), toDate: TAG(2) }], HEUTE)), kurz(fest), "auf eine Abmachung schiebt nichts");
});

test("Skelett danach: ein abgesagter Termin und eine neue Wiederholung gelten in derselben Pruefung", () => {
  const s = { eintraege: [{ tag: "Di", rolle: "fix", hinweis: "Fussball" }], quelle: "chat", bestaetigtAm: null };
  assert.equal(skelettNach(s, [{ action: "set", date: TAG(1), title: "Schwelle", fixFaelltAus: true }]).ausfaelle.length, 1);
  const frei = skelettNach(s, [{ action: "clear", date: TAG(4), jedeWoche: true }]);
  assert.ok(frei.eintraege.some((e) => e.tag === "Fr" && e.rolle === "ruhe"));
  assert.equal(skelettNach(s, [{ action: "clear", date: TAG(4) }]), s);
});

// ── VARIANTEN ───────────────────────────────────────────────────────────────

test("Varianten: hoechstens zwei, beide durchgerechnet", () => {
  const zeilen = [z(0, "hit"), z(1, "z1z2"), z(2, "ruhe"), z(3, "ruhe"), z(4, "z1z2")];
  const op = { action: "set", date: TAG(1), title: "Schwellenlauf", detail: "3x8", sessionTyp: "schwelle", durationMin: 60, arbeitMin: 24 };
  const geprueft = [];
  const v = varianten({ ops: [op], zeilen, heute: HEUTE, sperrt: [befund({ art: "intensitaet", abstand: { vor: TAG(0), nach: TAG(1), ziel: TAG(1) } })], gehtDurch: (o) => (geprueft.push(o[0].date), true) });
  assert.equal(v.length, 2);
  assert.match(v[0], /«Schwellenlauf» am Mi 4\.11\. statt am Di 3\.11\./, "der naechstgelegene freie Tag");
  assert.match(v[1], /am Di 3\.11\. locker statt hart/);
  assert.ok(geprueft.includes(TAG(2)));
  assert.deepEqual(varianten({ ops: [op], zeilen, heute: HEUTE, sperrt: [befund({ art: "umfang" })], gehtDurch: () => false }), [], "was selbst bricht, wird nicht angeboten");
  assert.deepEqual(varianten({ ops: [op, { ...op, date: TAG(3) }], zeilen, heute: HEUTE, sperrt: [befund({ art: "umfang" })], gehtDurch: () => true }), [], "bei mehreren Einheiten waere es geraten");
  const lang = varianten({ ops: [{ action: "set", date: TAG(3), title: "Langer Lauf", detail: "x", sessionTyp: "z1z2", durationMin: 180 }], zeilen: woche(), heute: HEUTE, sperrt: [befund({ art: "umfang" })], gehtDurch: (o) => o[0].durationMin <= 135 });
  assert.deepEqual(lang, ["«Langer Lauf» am Do 5.11., aber 135 statt 180 Minuten"]);
});

// ── GEGEN DIE DATENBANK ─────────────────────────────────────────────────────

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const konten = [];
after(async () => {
  if (konten.length === 0) return;
  const { db } = await import("../db/index.ts");
  const { users } = await import("../db/schema.ts");
  const { inArray } = await import("drizzle-orm");
  await db.delete(users).where(inArray(users.id, konten));
});

async function konto(profil = {}) {
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `aenderung-${id}@test.invalid`, name: "Aenderung" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "einsteiger", birthYear: 1995, coachIntroCompleted: true, ...profil });
  return id;
}

test("Die Simulation und das Werkzeug kommen zum selben Plan", { skip: !LOKAL }, async () => {
  const { ordneOperationen } = await import("../lib/planTausch.ts");
  const { setPlannedWorkout, getPlannedWorkouts } = await import("../lib/repo.ts");
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const { mitDauerAusAblauf } = await import("../lib/planDauerOperation.ts");
  const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
  const heute = todayIsoZurich();
  const T = (i) => shiftIsoDate(heute, i);
  /** Wie das Werkzeug: geordnet, dann die Dauer aus dem Ablauf (R-135). Damit rechnet auch seine eigene Simulation. */
  const bereit = (ops, vorher) => ordneOperationen(ops, vorher).map((op) => mitDauerAusAblauf(op, vorher.filter((z) => z.date === op.date)).op);
  const lauf = (date, mehr = {}) => ({ action: "set", date, title: "Lockerer Lauf", detail: "30 Min locker.", sessionTyp: "z1z2", durationMin: 30, ...mehr });
  const faelle = [
    [{ action: "move", date: T(1), toDate: T(3) }],
    [{ action: "move", date: T(2), slot: "am", toDate: T(5) }],
    [{ action: "move", date: T(1), toSlot: "pm", startTime: "18:00" }],
    [{ action: "clear", date: T(2), slot: "pm" }],
    [{ action: "clear", date: T(2) }],
    [{ action: "clear", date: T(2) }, lauf(T(2))],
    [lauf(T(2), { slot: "pm" })],
    [lauf(T(1), { slot: "pm" }), { action: "move", date: T(1), toSlot: "am" }],
    [{ action: "move", date: T(1), toDate: T(3) }, lauf(T(1))],
    [lauf(T(1)), { action: "move", date: T(1), toDate: T(3) }],
    [{ action: "clear", date: T(1), vereinbart: false }],
    // R-148: tauschen, einzelne Felder, ueber Kreuz, raeumen und dann verschieben.
    [{ action: "swap", date: T(1), toDate: T(4) }],
    [{ action: "swap", date: T(1), toDate: T(2) }],
    [{ action: "swap", date: T(2), slot: "pm", toDate: T(4) }],
    [{ action: "swap", date: T(2), toDate: T(2) }],
    [{ action: "swap", date: T(1), toDate: T(3) }],
    [{ action: "move", date: T(1), toDate: T(4) }, { action: "move", date: T(4), toDate: T(1) }],
    [{ action: "clear", date: T(4) }, { action: "move", date: T(1), toDate: T(4) }],
    [{ action: "move", date: T(1), toDate: T(4), toSlot: "pm" }, { action: "move", date: T(4), toSlot: "am" }],
    [{ action: "edit", date: T(1), durationMin: 25 }],
    [{ action: "edit", date: T(2), slot: "am", detail: "25 Min sehr locker.", durationMin: 25, startTime: "07:00" }],
    [{ action: "edit", date: T(1), startTime: "18:30" }],
  ];
  for (const ops of faelle) {
    const id = await konto();
    for (const [i, slot] of [[1, "ganztags"], [2, "am"], [2, "pm"], [4, "ganztags"]]) {
      await setPlannedWorkout(id, T(i), { day: "x", title: `Lauf ${i}${slot}`, detail: "30 Min locker.", sessionTyp: "z1z2", durationMin: 30, slot, note: "coach" });
    }
    const lies = async () => (await getPlannedWorkouts(id)).map((w) => ({ date: w.date, slot: w.slot, title: w.title, detail: w.detail ?? "", sessionTyp: w.sessionTyp, durationMin: w.durationMin, startTime: w.startTime, pinned: w.pinned }));
    const form = (zs) => zs.map((w) => `${w.date} ${w.slot} ${w.startTime ?? "-"} ${w.title} ${w.durationMin} ${w.detail}`).sort();
    const vorher = await lies();
    const erwartet = form(spieleDurch(vorher, bereit(ops, vorher), heute));
    assert.notDeepEqual(spieleDurch(vorher, bereit(ops, vorher), heute), vorher, `${JSON.stringify(ops)}: ohne Aenderung verglichen wir nichts`);
    const antwort = await executePlanEditTool(id, { operations: ops });
    assert.match(antwort, /^Direkt im Trainingsplan geändert/, `${JSON.stringify(ops)}\n${antwort}`);
    assert.deepEqual(form(await lies()), erwartet, JSON.stringify(ops));
  }
});

test("Werkzeug: bricht eine von zwei Aenderungen, bleibt der ganze Plan stehen — die Rueckmeldung zu gestern gilt trotzdem", { skip: !LOKAL }, async () => {
  const { setPlannedWorkout, getPlannedWorkoutsByDate } = await import("../lib/repo.ts");
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
  const T = (i) => shiftIsoDate(todayIsoZurich(), i);
  const id = await konto();
  await setPlannedWorkout(id, T(-1), { day: "x", title: "Lauf gestern", detail: "x", sessionTyp: "z1z2", durationMin: 30 });
  await setPlannedWorkout(id, T(2), { day: "x", title: "VO2max-Intervalle", detail: "x", sessionTyp: "hit", durationMin: 60, arbeitMin: 16 });
  const antwort = await executePlanEditTool(id, {
    operations: [
      { action: "mark", date: T(-1), outcome: "ausgefallen", outcomeNote: "keine Zeit" },
      { action: "set", date: T(3), title: "Schwellenlauf", detail: "3x8 Min an der Schwelle.", sessionTyp: "schwelle", durationMin: 60, arbeitMin: 24 },
      { action: "set", date: T(6), title: "Lockerer Lauf", detail: "30 Min locker.", sessionTyp: "z1z2", durationMin: 30 },
    ],
  });
  assert.match(antwort, /mindestens 48 h/);
  assert.equal((await getPlannedWorkoutsByDate(id, T(3))).length + (await getPlannedWorkoutsByDate(id, T(6))).length, 0);
  assert.equal((await getPlannedWorkoutsByDate(id, T(-1)))[0].outcome, "ausgefallen");
  assert.match(antwort, /Nichts geändert — so gespeichert würde der Plan eine Grenze brechen/);
});

test("Werkzeug: auch wer eine Einheit anpasst oder zwei Tage tauscht, bricht keine Grenze", { skip: !LOKAL }, async () => {
  const { setPlannedWorkout, getPlannedWorkoutsByDate } = await import("../lib/repo.ts");
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
  const T = (i) => shiftIsoDate(todayIsoZurich(), i);
  const id = await konto();
  const setze = (i, w) => setPlannedWorkout(id, T(i), { day: "x", detail: "x", durationMin: 45, ...w });
  await setze(2, { title: "VO2max-Intervalle", sessionTyp: "hit", arbeitMin: 16 });
  await setze(3, { title: "Lockerer Lauf", sessionTyp: "z1z2" });
  await setze(6, { title: "Schwellenlauf", sessionTyp: "schwelle", arbeitMin: 24 });
  const stand = async () => (await Promise.all([2, 3, 6].map((i) => getPlannedWorkoutsByDate(id, T(i))))).flat().map((w) => `${w.date} ${w.title} ${w.sessionTyp} ${w.detail}`);
  const vorher = await stand();
  for (const op of [
    { action: "edit", date: T(3), title: "Schwellenlauf kurz", detail: "3x8 Min an der Schwelle.", sessionTyp: "schwelle", arbeitMin: 24 },
    { action: "swap", date: T(3), toDate: T(6) },
  ]) {
    const antwort = await executePlanEditTool(id, { operations: [op] });
    assert.match(antwort, /^Nichts geändert — so gespeichert würde der Plan eine Grenze brechen[\s\S]*mindestens 48 h/, op.action);
    assert.deepEqual(await stand(), vorher, op.action);
  }
});

test("Werkzeug: von sich aus ruehrt der Coach eine Abmachung nicht an", { skip: !LOKAL }, async () => {
  const { setPlannedWorkout, getPlannedWorkoutsByDate } = await import("../lib/repo.ts");
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
  const d = shiftIsoDate(todayIsoZurich(), 1);
  const id = await konto();
  await setPlannedWorkout(id, d, { day: "x", title: "Lauf mit Anna", detail: "x", sessionTyp: "z1z2", durationMin: 60, vereinbart: true });
  const op = { action: "set", date: d, title: "Ruhetag", detail: "Erholen.", sessionTyp: "ruhe", durationMin: 0 };
  assert.match(await executePlanEditTool(id, { operations: [{ ...op, vereinbart: false }] }), /ist mit ihm abgemacht/);
  assert.equal((await getPlannedWorkoutsByDate(id, d))[0].title, "Lauf mit Anna");
  assert.match(await executePlanEditTool(id, { operations: [op] }), /^Direkt im Trainingsplan geändert/, "auf seine Bitte schon");
});

test("Verdrahtet: geprueft wird vor der ersten Schreibstelle", () => {
  const s = readFileSync(new URL("../lib/planEditTool.ts", import.meta.url), "utf8");
  const pruefung = s.indexOf("await pruefeAenderung(userId, erlaubt");
  assert.ok(pruefung > 0);
  for (const schreibt of ["await setPlannedWorkout(", "await verschiebePlannedWorkout(", "await deletePlannedWorkoutsById(", "await tauschePlannedWorkouts("]) assert.ok(s.indexOf(schreibt) > pruefung, schreibt);
});
