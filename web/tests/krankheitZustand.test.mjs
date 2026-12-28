// Krankheit als Zustand: krank → Freigabe offen → Wiedereinstieg → frei (R-122, Auftrag
// «Stabilisierung» vom 22.12.2026, dort Szenario S-14).
//
// Der Anlass: der Plan gab sich nach zwei Tagen von selbst wieder frei, auch wenn der Athlet nicht
// geantwortet hatte, und nach einer guten Nacht stand die harte Einheit wieder da.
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
const { users, athleteProfiles, healthMetrics } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { krankheitAus, krankheitsNachfrage } = await import("../lib/krankheit.ts");
const { krankheitsFenster, krankheitsErsatz, krankheitsHinweis, krankheitsVerstoesse, wendeKrankheitAn, ausnahmeBis } = await import("../lib/krankheitSperre.ts");
const { setzeKrankheitDurch, freigegeben } = await import("../lib/krankheitAblauf.ts");
const { pruefePlan } = await import("../lib/planSanity.ts");
const { gateFuerEinheit } = await import("../lib/gating.ts");
const { planRefreshNeed } = await import("../lib/plan.ts");
const { baueWochenKontext } = await import("../lib/planPruefKontext.ts");
const { STARTWERTE } = await import("../lib/startwerte.ts");
const repo = await import("../lib/repo.ts");
const { todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");

const krank = (date, ...namen) => ({ date, tagesDetail: { symptome: Object.fromEntries(namen.map((n) => [n, 2])) } });
const gesund = (date) => ({ date, tagesDetail: { symptomfrei: true } });
const z = (date, title, sessionTyp, mehr = {}) => ({ date, day: "", title, detail: "x", sessionTyp, watchEligible: true, watchSport: "running", slot: "ganztags", startTime: null, durationMin: 60, arbeitMin: null, ...mehr });

// ── S-14 als Rechnung ───────────────────────────────────────────────────────

const HUSTEN = [krank("2027-01-04", "Husten", "Halsschmerzen"), krank("2027-01-05", "Husten"), krank("2027-01-06", "Husten")];
const WOCHE = (ab) => [0, 1, 2, 3, 4, 5, 6].map((i) => z(shiftIsoDate(ab, i), i % 2 ? "Schwelle 3×10" : "Lockerer Lauf mit Steigerungen", i % 2 ? "schwelle" : "z1z2", { detail: i % 2 ? "3×10 Min" : "50 Min locker, am Ende 6 Steigerungen." }));

test("S-14: keine Antwort, drei Tage und eine sehr gute Nacht spaeter ist der Plan weiter gesperrt, und er fragt einmal am Tag", () => {
  const nacht = { date: "2027-01-09", tagesDetail: { stehstunden: 11 }, sleepHours: 9, hrv: 95 };
  for (const heute of ["2027-01-07", "2027-01-08", "2027-01-09"]) {
    const k = krankheitAus([...HUSTEN, nacht], heute);
    assert.equal(k.lage, "unterhalb", heute);
    assert.notEqual(k.zustand, "wiedereinstieg", heute);
    assert.match(krankheitsNachfrage(k, heute), /in EINEM kurzen Satz/, heute);
    const plan = wendeKrankheitAn(WOCHE(heute), k, { heute }).zeilen;
    assert.deepEqual(plan.filter((x) => x.date < k.freiAb).map((x) => x.sessionTyp), ["ruhe", "ruhe"], heute);
    // Im GANZEN Plan, nicht nur bis zum fruehesten Tag: ohne sein Ja rueckt eine harte Einheit sonst naeher.
    const spaeter = { ...WOCHE(heute).find((x) => x.sessionTyp === "schwelle"), date: "2027-01-30" };
    const alles = [...plan, ...wendeKrankheitAn([spaeter], k, { heute }).zeilen];
    assert.ok(alles.every((x) => x.sessionTyp !== "schwelle" && !/Steigerung/.test(x.detail)), heute);
  }
  assert.equal(krankheitAus([...HUSTEN, nacht], "2027-01-09").zustand, "freigabeOffen", "seit zwei Tagen kein Symptom gemeldet, aber auch kein Ja");
});

test("S-14: gesund gemeldet am 9., gefragt ab dem 11., erst sein Ja gibt frei — und dann gestuft", () => {
  const gemeldet = [...HUSTEN, gesund("2027-01-09")];
  const am = (h, mehr = []) => krankheitAus([...gemeldet, ...mehr], h);
  assert.equal(am("2027-01-10").zustand, "freigabeOffen");
  assert.equal(am("2027-01-10").freigabeFrage, false, "die 48 h laufen noch");
  assert.equal(krankheitsNachfrage(am("2027-01-10"), "2027-01-10"), null);
  for (const h of ["2027-01-11", "2027-01-14"]) {
    assert.equal(am(h).freigabeFrage, true, h);
    assert.match(krankheitsNachfrage(am(h), h), /48 Stunden beschwerdefrei/, h);
    assert.equal(am(h).lage, "unterhalb", "ohne Ja bleibt der Plan gesperrt");
  }
  const ja = [gesund("2027-01-11")];
  const frei = am("2027-01-11", ja);
  // Fuenf Tage krank (4. bis 9.): fuenf Tage Einstieg, die ersten zwei kurz.
  assert.deepEqual([frei.lage, frei.zustand], ["keine", "wiedereinstieg"]);
  assert.deepEqual(frei.einstieg, { ab: "2027-01-11", kurzVor: "2027-01-13", ende: "2027-01-16", intensitaetAb: "2027-01-16", krankTage: 5 });
  assert.equal(am("2027-01-15", ja).zustand, "wiedereinstieg");
  assert.equal(am("2027-01-16", ja).zustand, "frei");
  assert.equal(am("2027-01-16", ja).text, "");
});

test("sein Ja darf ein frueheres Datum nennen: «seit Montag beschwerdefrei», am Donnerstag gesagt", () => {
  const donnerstag = { date: "2027-01-14", tagesDetail: { gesundGemeldetAm: "2027-01-14T07:00:00.000Z" } };
  const k = krankheitAus([...HUSTEN, gesund("2027-01-11"), donnerstag], "2027-01-14");
  assert.equal(k.zustand, "wiedereinstieg");
  assert.equal(k.einstieg.ab, "2027-01-14");
  assert.equal(k.freigegebenAm, "2027-01-14T07:00:00.000Z");
});

test("der Wiedereinstieg: Dauer der Krankheit, mindestens drei, hoechstens vierzehn Tage", () => {
  const nach = (tage) => {
    const ab = "2027-02-01";
    const bis = shiftIsoDate(ab, tage);
    const ja = shiftIsoDate(bis, 2);
    return krankheitAus([krank(ab, "Schnupfen"), krank(shiftIsoDate(bis, -1), "Schnupfen"), gesund(bis), gesund(ja)], ja).einstieg;
  };
  const dauer = (e) => (Date.parse(e.ende) - Date.parse(e.ab)) / 86_400_000;
  assert.equal(dauer(nach(1)), STARTWERTE.krankheit.wiedereinstiegMinTage);
  assert.equal(dauer(nach(6)), 6);
  assert.equal(dauer(nach(20)), STARTWERTE.krankheit.wiedereinstiegMaxTage);
});

test("im Wiedereinstieg: erst kurz und locker, dann locker, ohne Steigerungen, Spruenge und schwere Kraft", () => {
  const k = krankheitAus([...HUSTEN, gesund("2027-01-09"), gesund("2027-01-11")], "2027-01-11");
  const o = { heute: "2027-01-11" };
  const ersatz = (zeile) => krankheitsErsatz(zeile, k, o);
  const kurz = ersatz(z("2027-01-11", "Longrun", "z1z2", { durationMin: 110, detail: "110 Min locker." }));
  assert.equal(kurz.was, "kurz");
  assert.equal(kurz.neu.durationMin, STARTWERTE.krankheit.kurzMaxMin);
  assert.doesNotMatch(kurz.neu.detail, /110/, "der Text nennt die neue Dauer");
  assert.equal(ersatz(z("2027-01-13", "Longrun", "z1z2", { durationMin: 110, detail: "110 Min locker." })), null, "danach kuerzt die Sperre keine einzelne Einheit mehr, den Umfang haelt lib/wochenumfang.ts");
  assert.equal(ersatz(z("2027-01-14", "VO2max", "hit")).neu.sessionTyp, "z1z2");
  assert.equal(ersatz(z("2027-01-16", "VO2max", "hit")), null, "nach Ablauf ist die Intensitaet frei");
  const sprints = ersatz(z("2027-01-14", "Lockerer Lauf", "z1z2", { detail: "50 Min locker, am Ende 6 Steigerungen." }));
  assert.equal(sprints.was, "baustein");
  assert.match(sprints.neu.detail, /50 Min locker/);
  assert.doesNotMatch(sprints.neu.detail, /Steigerung/);
  assert.equal(ersatz(z("2027-01-14", "Vereinstraining", "fix")), null, "feste Termine sagt er selbst ab");
});

test("laenger als zehn Tage krank oder zurueck nach dem Einstieg: Intensitaet wartet auf die Abklaerung", () => {
  const lang = [krank("2027-01-04", "Husten"), krank("2027-01-14", "Husten"), gesund("2027-01-15"), gesund("2027-01-17")];
  const k = krankheitAus(lang, "2027-02-10");
  assert.equal(k.zustand, "wiedereinstieg", "auch vier Wochen spaeter");
  assert.equal(k.abklaerung, "dauer");
  assert.equal(krankheitsErsatz(z("2027-03-01", "Schwelle", "schwelle"), k, { heute: "2027-02-10" }).was, "locker");
  const bestaetigt = krankheitAus([...lang, { date: "2027-02-10", tagesDetail: { arztAbgeklaert: true } }], "2027-02-10");
  assert.equal(bestaetigt.zustand, "frei");
  assert.equal(freigegeben(k, bestaetigt), true, "dann plant der Coach neu");

  const zurueck = [krank("2027-01-04", "Husten"), gesund("2027-01-06"), gesund("2027-01-08"), krank("2027-01-12", "Husten"), gesund("2027-01-13"), gesund("2027-01-15")];
  assert.equal(krankheitAus(zurueck, "2027-01-20").abklaerung, "rueckkehr");
  // Wochen spaeter ist es eine neue Krankheit.
  const neu = [krank("2027-01-04", "Husten"), gesund("2027-01-06"), gesund("2027-01-08"), krank("2027-02-20", "Husten"), gesund("2027-02-21"), gesund("2027-02-23")];
  assert.equal(krankheitAus(neu, "2027-02-23").abklaerung, null);
});

test("eine Bremse, die nur eine Abklaerung loest, fragt woechentlich danach und nicht taeglich", () => {
  const lang = [krank("2027-01-04", "Husten"), krank("2027-01-14", "Husten"), gesund("2027-01-15"), gesund("2027-01-17")];
  const gefragt = [];
  for (let h = "2027-01-18"; h <= "2027-02-17"; h = shiftIsoDate(h, 1)) if (krankheitsNachfrage(krankheitAus(lang, h), h)) gefragt.push(h);
  assert.ok(gefragt.length >= 3 && gefragt.length <= 5, gefragt.join(", "));
  for (let i = 1; i < gefragt.length; i++) assert.equal((Date.parse(gefragt[i]) - Date.parse(gefragt[i - 1])) / 86_400_000, 7);
});

test("Kopfweh neben einer freigegebenen Krankheit oeffnet diese nicht wieder", () => {
  const vorbei = [...HUSTEN, gesund("2027-01-09"), gesund("2027-01-11"), krank("2027-01-20", "Kopfschmerzen")];
  const spaet = krankheitAus(vorbei, "2027-01-20");
  assert.deepEqual([spaet.lage, spaet.zustand, spaet.freigabeFrage, spaet.einstieg], ["oberhalb", "krank", false, null]);
  assert.doesNotMatch(spaet.text, /Gesund gemeldet/);
  const mitten = krankheitAus([...HUSTEN, gesund("2027-01-09"), gesund("2027-01-11"), krank("2027-01-12", "Kopfschmerzen")], "2027-01-12");
  assert.equal(mitten.einstieg.intensitaetAb, "2027-01-16", "der laufende Einstieg gilt weiter");
  assert.doesNotMatch(mitten.text, /Freigabe fehlt/);
});

test("der Satz auf /plan nennt Bedingung und Datum, ohne Regelnummer", () => {
  const offen = krankheitsHinweis(krankheitAus(HUSTEN, "2027-01-07"), "2027-01-07");
  assert.match(offen, /kein Training.*48 Stunden beschwerdefrei.*frühestens ab \d\d\.\d\d\./s);
  const einstieg = krankheitsHinweis(krankheitAus([...HUSTEN, gesund("2027-01-09"), gesund("2027-01-11")], "2027-01-11"), "2027-01-11");
  assert.match(einstieg, /^Wiedereinstieg nach deiner Krankheit: bis 12\.01\. kurz und locker, danach locker, zuerst mit rund 60 % deines üblichen Umfangs\..*16\.01\./);
  for (const t of [offen, einstieg]) assert.doesNotMatch(t, /R-\d|Abschnitt|ß/);
  assert.equal(krankheitsHinweis(krankheitAus([], "2027-01-07"), "2027-01-07"), null);
});

// ── Validator, Gate, Wochenvertrag ──────────────────────────────────────────

const PROFIL = { sport: "laufsport", level: "amateur", memberSince: new Date("2026-06-01T08:00:00Z"), birthYear: 1995, weeklyGoalHours: 6, trainingSkeleton: null, fundament: null, setupCompletedAt: new Date("2026-06-01T08:00:00Z"), beschwerden: null, performanceSettings: null };
const kontextFuer = (krankheit, heute) =>
  baueWochenKontext({ profile: PROFIL, races: [], heute, vergangen: [], aktivitaeten: [], krankheit, terminTage: [], rennserien: [], wiedereinstiegBis: null });

test("Validator 21: eine Einheit ueber der erlaubten Stufe ist eine Warnung, nach der Sperre keine mehr", () => {
  const heute = "2027-01-11";
  const k = krankheitAus([...HUSTEN, gesund("2027-01-09"), gesund(heute)], heute);
  const { kontext } = kontextFuer(k, heute);
  const gesundheit = (plan) => pruefePlan(plan, { einheiten: 0, gruppen: [] }, kontext).filter((b) => b.art === "gesundheit");
  const plan = WOCHE(heute);
  const vorher = gesundheit(plan);
  assert.ok(vorher.length >= 3, JSON.stringify(vorher));
  assert.ok(vorher.every((b) => b.stufe === "warnung" && b.athletenText && !/R-\d/.test(b.athletenText)));
  assert.deepEqual(gesundheit(wendeKrankheitAn(plan, k, { heute }).zeilen), []);
  assert.deepEqual(pruefePlan(plan, { einheiten: 0, gruppen: [] }, kontextFuer(krankheitAus([], heute), heute).kontext).filter((b) => b.art === "gesundheit"), []);
});

test("solange er krank ist oder einsteigt, verlangt keine Woche Kraft oder Reize", () => {
  const heute = "2027-01-11";
  const k = krankheitAus([...HUSTEN, gesund("2027-01-09"), gesund(heute)], heute);
  assert.equal(ausnahmeBis(k, heute), "2027-01-15");
  const { ausnahmen } = kontextFuer(k, heute);
  assert.deepEqual(ausnahmen.filter((a) => a.art === "krank").map((a) => [a.von, a.bis, a.gilt]), [[heute, "2027-01-17", ["kraft", "qualitaet"]]]);
  assert.deepEqual(kontextFuer(krankheitAus([], heute), heute).ausnahmen.filter((a) => a.art === "krank"), []);
});

test("das Gate stuft im Wiedereinstieg herab, auch bei besten Signalen", () => {
  const e = { typ: "hit", stress: null, returnToTraining: false, nfor: false, erholungssignale: false, hrvZweiTageTief: false, trend: "stabil", phase: "aufbau" };
  assert.equal(gateFuerEinheit(e).art, "unveraendert", "ohne Krankheit bliebe sie stehen");
  assert.equal(gateFuerEinheit({ ...e, krankheit: "wiedereinstieg" }).art, "eine-stufe-runter");
  assert.equal(gateFuerEinheit({ ...e, typ: "z1z2", krankheit: "wiedereinstieg" }).art, "unveraendert");
});

test("die Freigabe loest einen Neuaufbau aus, wenn er sofort nicht gelang", () => {
  const profil = { coachIntroCompleted: true, planLastRegeneratedAt: new Date("2027-01-10T18:00:00Z"), planLastAttemptAt: new Date("2027-01-10T18:00:00Z"), trainingSkeleton: null, settingsChangedAt: null };
  const need = (am) => planRefreshNeed(profil, "2027-01-31", "2027-01-11", [], [], false, [{ date: "2027-01-10" }], 5, [], null, [], null, am);
  assert.equal(need(null).needed, false);
  assert.match(need(new Date("2027-01-11T07:00:00Z")).reason, /freigegeben/);
  assert.equal(need(new Date("2027-01-09T07:00:00Z")).needed, false, "der Plan ist juenger als die Freigabe");
});

// ── Im gespeicherten Plan ───────────────────────────────────────────────────

const konten = [];
after(async () => {
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

test("im gespeicherten Plan weicht auch Abgemachtes, feste Termine bleiben, und ein zweiter Lauf aendert nichts", async () => {
  const id = randomUUID();
  konten.push(id);
  const heute = todayIsoZurich();
  const tag = (n) => shiftIsoDate(heute, n);
  await db.insert(users).values({ id, email: `krank-zustand-${id}@test.invalid`, name: "Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
  const setze = (n, title, sessionTyp, mehr = {}) => repo.setPlannedWorkout(id, tag(n), { day: weekdayShortZurich(tag(n)), title, detail: "50 Min.", sessionTyp, durationMin: 50, ...mehr });
  await setze(0, "Schwelle 3×10", "schwelle", { vereinbart: true });
  await setze(1, "Morgenlauf", "z1z2", { slot: "am" });
  await setze(1, "Kraft Beine", "kraft", { slot: "pm" });
  await setze(20, "Schwelle 4×8", "schwelle", { vereinbart: true });
  await db.insert(healthMetrics).values({ userId: id, date: heute, source: "Apple Health", tagesDetail: { symptome: { Fieber: 3 } } });
  const ersetzt = await setzeKrankheitDurch(id, { heute, ohneUhr: true });
  assert.equal(ersetzt.length, 4, ersetzt.join(" | "));
  const zeilen = async () => (await repo.getPlannedWorkouts(id)).filter((w) => w.date >= heute).map((w) => [w.date, w.title, w.slot, w.pinned]);
  assert.deepEqual(await zeilen(), [
    [heute, "Ruhetag", "ganztags", false],
    [tag(1), "Ruhetag", "ganztags", false],
    // Ohne sein Ja steht im ganzen Plan nichts ueber locker, auch in drei Wochen nicht. Er erfaehrt es (lib/planMeldung.ts).
    [tag(20), "Lockere Einheit", "ganztags", false],
  ]);
  assert.deepEqual(await setzeKrankheitDurch(id, { heute, ohneUhr: true }), []);
  assert.deepEqual(krankheitsFenster(krankheitAus([krank(heute, "Fieber")], heute), heute).ruheVor, tag(3));
});

test("die Sperre laeuft auf jedem Weg: Werkzeug, Neuaufbau, Planpflege, proaktiver Lauf", () => {
  const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  for (const p of ["../lib/healthLogTool.ts", "../lib/plan.ts", "../app/api/cron/plan-review/route.ts", "../lib/proactive.ts"]) assert.match(lies(p), /await setzeKrankheitDurch\(userId/, p);
  assert.match(lies("../app/api/cron/plan-review/route.ts"), /krankheit\?\.freigegebenAm \? new Date\(krankheit\.freigegebenAm\) : null/);
  assert.ok(krankheitsVerstoesse([], krankheitAus([], "2027-01-01"), { heute: "2027-01-01" }).length === 0);
});
