// Die Aufnahme und die Kalibrierphase im Ablauf, gegen die lokale Datenbank (lib/aufnahme.ts,
// lib/aufnahmePflege.ts, lib/kalibrierungPflege.ts, lib/einrichtenActions.ts). Netz und Modell sind
// gestellt. Alle Personen erfunden.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const skip = !LOKAL;
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.INTERNAL_SECRET ??= "test-geheimnis-aufnahme";
for (const k of ["ANTHROPIC_API_KEY", "TELEGRAM_BOT_TOKEN", "RESEND_API_KEY", "ENABLE_OPENROUTER"]) delete process.env[k];
const echtesFetch = globalThis.fetch;
let modell = 0;
globalThis.fetch = async (url) => {
  if (String(url).includes("openrouter.ai") || String(url).includes("anthropic.com")) modell += 1;
  return new Response("{}", { status: 503 });
};

const { shiftIsoDate, todayIsoZurich, weekdayShortZurich } = await import("../lib/time.ts");
const HEUTE = todayIsoZurich();
const MITTAG = Date.parse(`${HEUTE}T11:00:00Z`);
const konten = [];
let db, schema, eq, repo;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  schema = await import("../db/schema.ts");
  ({ eq } = await import("drizzle-orm"));
  repo = await import("../lib/repo.ts");
}
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(schema.users).where(eq(schema.users.id, id));
});

/** `tag`: der wievielte Tag seit der Einrichtung heute ist. */
const abAm = (tag) => new Date(Date.parse(`${shiftIsoDate(HEUTE, 1 - tag)}T09:00:00Z`)).toISOString();
async function konto(felder = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(schema.users).values({ id, email: `aufnahme-${id}@test.invalid`, name: "Test" });
  await db.insert(schema.athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, setupCompletedAt: new Date(), ...felder });
  return id;
}
const nachrichten = async (id) => (await db.select().from(schema.coachMessages).where(eq(schema.coachMessages.userId, id))).map((m) => m.content);
const zeilen = async (id) => (await repo.getPlannedWorkouts(id)).filter((w) => w.date >= HEUTE);

// ── S-26 ────────────────────────────────────────────────────────────────────
// «Neuer Athlet: zwei Sportarten, keine Tests, kein Leistungsmesser, Ziel ohne Datum, frühere Verletzung →
// Aufnahme vollständig, Vorgaben nach Anstrengung, Test in Woche 2, Zielleiter mit Stufen, Plan aus realem
// Umfang, keine Sprünge vor der Antwort zur Verletzung.»

test("S-26: vom leeren Konto bis zu dem, was die Planung bekommt und was im Plan steht", { skip }, async () => {
  const id = await konto({ coachIntroCompleted: false, setupCompletedAt: null });
  const { stdout } = await promisify(execFile)(process.execPath, ["--import", "tsx", "tests/aufnahmeLauf.mjs", id], { cwd: fileURLToPath(new URL("..", import.meta.url)), encoding: "utf8", maxBuffer: 5e7 });
  const o = JSON.parse(stdout.split("@@")[1]);

  assert.equal(o.leer.ok, false, "das leere Konto kommt nicht durch");
  assert.match(o.leer.text, /^Für deinen Plan fehlt noch: .*deine Zeit pro Woche\.$/);
  assert.ok(o.schritte.every(Boolean), JSON.stringify(o.schritte));
  assert.deepEqual(o.vorAbschluss, { ab: null, intro: false }, "bis zum Abschluss gilt noch nichts");
  assert.equal(o.abschluss.ok, true);
  assert.equal(o.anstoesse[0], "Einrichtung abgeschlossen");

  // Die Aufnahme: es fehlen nur die Antwort zum Springen und der Test.
  assert.ok(o.profil.aufnahme.ab);
  assert.deepEqual(o.profil.aufnahme.rollen, { radsport: "ernsthaft" });
  assert.deepEqual(o.stand.fehlt, ["beschwerden", "schwellen"]);
  assert.equal(o.stand.darfPlanen, true);
  assert.deepEqual(o.profil.regeln.map((r) => r.id).sort(), ["fenster-training", "ohne-burpees-in-kraft"]);
  assert.equal(o.profil.replyLength, "kurz");

  // Was die Planung bekommt.
  assert.equal(o.plan.ok, true, JSON.stringify(o.plan));
  const [auftrag, zweiter] = o.auftrag;
  assert.match(auftrag, /KEINE Watt und keine % FTP/, "Vorgaben nach Anstrengung, Rad");
  assert.match(auftrag, /Laufen: KEINE Pace/, "Vorgaben nach Anstrengung, Laufen");
  assert.match(auftrag, /trainierte er zuletzt rund 150 Min je Woche/, "Plan aus realem Umfang");
  assert.match(auftrag, /TEST IN DER ZWEITEN WOCHE.*Laufen und Rad/);
  assert.match(auftrag, /AUFNAHME \(neues Konto\).*Keine Sprünge/);
  assert.match(auftrag, /10 km unter 50 Minuten/);
  assert.ok(zweiter, "der Vorschlag mit Watt und Tempo geht mit Befund zurueck");
  assert.match(zweiter, /6:10/);
  assert.match(zweiter, /150 ?W/);

  // Was im Plan steht: die Sprünge hat das Modell zweimal geliefert, der Code nimmt sie heraus.
  const kraft = o.zeilen.filter((z) => z.sessionTyp === "kraft");
  assert.ok(kraft.length > 0 && o.zeilen.length >= 8);
  for (const z of o.zeilen) assert.doesNotMatch(`${z.title} ${z.detail}`, /sprung|sprüng|jump|Watt|\/km/i, `${z.date} ${z.title}: ${z.detail}`);
  assert.ok(kraft.every((z) => /Kniebeugen/.test(z.detail)), "der Rest der Krafteinheit bleibt");

  // Die Antwort zur Verletzung hebt die Sperre auf.
  assert.equal(o.danach.vorher, true);
  assert.equal(o.danach.gesperrt, false);
  assert.deepEqual(o.danach.fehlt, ["schwellen"]);
  assert.match(o.werkzeug, /Aufnahme/);
  assert.deepEqual(o.frei, [{ ok: true }, { radsport: "ernsthaft", Rudern: "ausgleich" }], "eine Sportart ohne eigenes Profil bekommt ihre Rolle auch in der Einrichtung");
});

test("S-26: in der zweiten Woche setzt der Code je Zielsportart einen Test ohne Zielwert, genau einmal", { skip }, async () => {
  const { setzeKalibrierTests } = await import("../lib/kalibrierungPflege.ts");
  const { zielwerteImTest } = await import("../lib/testOhneZiel.ts");
  // Heute ist der siebte Tag: die zweite Woche beginnt morgen.
  const id = await konto({
    secondarySports: ["radsport"], weeklyGoalHours: 6, planPhaseLabel: "Grundlage", planLastRegeneratedAt: new Date(),
    aufnahme: { ab: abAm(7), rollen: { radsport: "ernsthaft" }, beschwerden: { antwort: "nein", am: HEUTE } },
  });
  const art = [null, ["Lockerer Lauf", "z1z2"], ["Rad locker", "z1z2"], ["Ruhetag", "ruhe"], ["Schwelle Laufen", "schwelle"], ["Ruhetag", "ruhe"], ["Rad locker", "z1z2"], ["Langer Lauf", "z1z2"]];
  for (let i = 1; i <= 7; i++) {
    const tag = shiftIsoDate(HEUTE, i);
    const [title, sessionTyp] = art[i];
    await repo.setPlannedWorkout(id, tag, { day: weekdayShortZurich(tag), title, detail: sessionTyp === "ruhe" ? "Frei." : "Nach Gefühl.", sessionTyp, durationMin: sessionTyp === "ruhe" ? 0 : i === 7 ? 90 : 50, arbeitMin: sessionTyp === "schwelle" ? 20 : null, slot: "ganztags", watchPlan: null });
  }
  const a = { heute: HEUTE, races: [], krankheit: null };
  await setzeKalibrierTests(id, { ...a, krankheit: { zustand: "krank" } });
  assert.ok(!(await zeilen(id)).some((w) => /^Feldtest/.test(w.title)), "wer krank ist, bekommt keinen Test");
  const h = await setzeKalibrierTests(id, a);
  const tests = (await zeilen(id)).filter((w) => /^Feldtest/.test(w.title));
  assert.deepEqual(tests.map((w) => w.title.replace(/ \(.*/, "")).sort(), ["Feldtest Laufen", "Feldtest Rad"], h.join(" | "));
  for (const t of tests) {
    assert.deepEqual(zielwerteImTest({ title: t.title, detail: t.detail, sessionTyp: t.sessionTyp }), []);
    assert.ok(t.date > HEUTE && t.date <= shiftIsoDate(HEUTE, 7));
  }
  const [x, y] = tests.map((t) => Date.parse(t.date));
  assert.ok(Math.abs(x - y) >= 3 * 86_400_000, "drei Tage dazwischen");
  assert.equal((await zeilen(id)).length, 7, "ersetzt, nicht dazugestellt");
  assert.deepEqual(await setzeKalibrierTests(id, a), [], "der zweite Lauf tut nichts");
  const prot = await db.select().from(schema.planAenderungen).where(eq(schema.planAenderungen.userId, id));
  assert.ok(prot.length >= 2, "jede Aenderung steht im Protokoll");
});

test("S-26: nach vierzehn Tagen eine Zusammenfassung mit Standort, Abstand und Stufen, und nur eine", { skip }, async () => {
  const { pflegeKalibrierEnde } = await import("../lib/kalibrierungPflege.ts");
  const am = shiftIsoDate(HEUTE, -3);
  const id = await konto({
    goal: "10 km unter 45 Minuten", trainingAgeYears: 3, planPhaseLabel: "Grundlage", planLastRegeneratedAt: new Date(),
    performanceSettings: { thresholdPaceMinPerKm: 5.2, paceProtokoll: { protokoll: "20min_lauf", wert: 5.2 }, testVerlauf: [{ datum: am, feld: "thresholdPaceMinPerKm", wert: 5.2, protokoll: "20min_lauf", faktor: 0.95 }] },
    aufnahme: { ab: abAm(15), rollen: {} },
  });
  const lauf = async (o = {}) =>
    pflegeKalibrierEnde(id, { profil: await repo.getAthleteProfile(id), heute: HEUTE, einheiten: [{ date: am, durationMin: 60, type: "running" }, { date: am, durationMin: 300, type: "resort_skiing" }], ausblick: [1, 2, 3].map((weekOffset) => ({ weekOffset, label: `Block ${weekOffset}` })), jetztMs: MITTAG, ...o });
  assert.equal(await lauf({ jetztMs: Date.parse(`${HEUTE}T02:00:00Z`) }), null, "nicht in der Nacht");
  assert.match(await lauf({ andereMeldung: true }), /wartet/);
  assert.match(await lauf(), /Zusammenfassung/);
  const [text, ...mehr] = await nachrichten(id);
  assert.equal(mehr.length, 0);
  // Dieselbe Rechnung wie im Chat (lib/zielleiter.ts), hier ohne eine Aufzeichnung: der Test allein traegt sie.
  assert.match(text, /\*\*Standort:\*\* Nach heutigem Stand läufst du 10 km in \d\d:\d\d bis \d\d:\d\d \(aus deinem Test vom \d\d\.\d\d\.\)\./, "Standort");
  assert.match(text, / 1 Einheit, im Schnitt 30 Minuten pro Woche, dazu ein Tag auf der Piste\./, "der Umfang ohne den Skitag, und dass es einen gab (R-156)");
  assert.match(text, /\*\*Dein Ziel:\*\* Bis 45:00 fehlen rund /, "Abstand");
  assert.match(text, /\*\*Nächste Stufen:\*\* .*Je Testzyklus \(rund 4 Wochen\)/, "Stufen");
  assert.match(text, /Block 1/, "die naechsten Wochen");
  assert.equal(await lauf(), null);
  assert.equal((await nachrichten(id)).length, 1);
});

// ── DAS TOR UND DIE BESTANDSKONTEN ──────────────────────────────────────────

test("ein neues Konto ohne Rolle oder Zeit bekommt keinen Plan: kein Modellaufruf, keine Zeile, kein Standardplan", { skip }, async () => {
  const { regeneratePlanFromFullContext, ladePlanSicht, planRefreshNeed } = await import("../lib/plan.ts");
  for (const felder of [{ weeklyGoalHours: 5, secondarySports: ["radsport"] }, { weeklyGoalHours: null }]) {
    const id = await konto({ ...felder, aufnahme: { ab: abAm(1) } });
    const vorher = modell;
    const r = await regeneratePlanFromFullContext(id, "Test", false, Date.now() + 120_000, true);
    assert.equal(r.ok, false);
    assert.equal(r.ausgesetzt, true);
    assert.match(r.error, /^Für deinen Plan fehlt noch/);
    assert.equal(modell, vorher, "kein Modellaufruf");
    const p = await repo.getAthleteProfile(id);
    assert.equal(planRefreshNeed(p, null, HEUTE).needed, false);
    assert.equal((await ladePlanSicht(id, p)).plan.length, 0);
    assert.equal((await zeilen(id)).length, 0, "auch keine Saat");
  }
});

test("ein Bestandskonto verliert nichts: ohne Rolle und ohne Zeit gibt es weiter einen Plan, und niemand fragt", { skip }, async () => {
  const { regeneratePlanFromFullContext, ladePlanSicht, planRefreshNeed } = await import("../lib/plan.ts");
  const { pflegeAufnahme } = await import("../lib/aufnahmePflege.ts");
  const { setzeKalibrierTests, pflegeKalibrierEnde } = await import("../lib/kalibrierungPflege.ts");
  for (const aufnahme of [null, {}]) {
    const id = await konto({ secondarySports: ["radsport"], weeklyGoalHours: null, goal: "", aufnahme });
    const p = await repo.getAthleteProfile(id);
    assert.equal(planRefreshNeed(p, null, HEUTE).needed, true);
    assert.ok((await ladePlanSicht(id, p)).plan.length > 0, "der Standardplan steht");
    const vorher = (await zeilen(id)).length;
    assert.ok(vorher > 0);
    process.env.ENABLE_OPENROUTER = "1";
    process.env.OPENROUTER_API_KEY = "test-schluessel";
    const m = modell;
    const r = await regeneratePlanFromFullContext(id, "Test", false, Date.now() + 120_000, true);
    delete process.env.ENABLE_OPENROUTER;
    assert.ok(modell > m, "der Neuaufbau kommt bis zum Modell");
    assert.notEqual(r.ausgesetzt, true);
    assert.equal((await zeilen(id)).length, vorher, "und nimmt bei einem Fehlschlag nichts weg");
    const q = { profil: p, einheiten: [], heute: HEUTE, jetztMs: MITTAG };
    assert.equal(await pflegeAufnahme(id, { ...q, races: [] }), null);
    assert.deepEqual(await setzeKalibrierTests(id, { heute: HEUTE, races: [], krankheit: null }), []);
    assert.equal(await pflegeKalibrierEnde(id, { ...q, ausblick: [] }), null);
    assert.equal((await nachrichten(id)).length, 0);
    assert.equal((await repo.getAthleteProfile(id)).aufnahme?.ab ?? null, null);
  }
});

test("ohne Antwort zum Springen faellt nur der Sprungteil, und niemand liest von einer Beschwerde", { skip }, async () => {
  const { setzeSperreDurch } = await import("../lib/beschwerdenAblauf.ts");
  const morgen = shiftIsoDate(HEUTE, 1);
  const lauf = async (aufnahme) => {
    const id = await konto({ aufnahme });
    await repo.setPlannedWorkout(id, morgen, { day: weekdayShortZurich(morgen), title: "Kraft Beine mit Plyometrie", detail: "Zu Beginn Plyometrie mit 30 Bodenkontakten, dann Kniebeuge 3×6 und Rumpf, ca. 50 Min.", sessionTyp: "kraft", durationMin: 50 });
    await setzeSperreDurch(id, { ohneUhr: true });
    return (await zeilen(id)).find((w) => w.date === morgen);
  };
  const neu = await lauf({ ab: abAm(2) });
  assert.equal(neu.title, "Kraft Beine");
  assert.equal(neu.detail, "Kniebeuge 3×6 und Rumpf, ca. 50 Min.");
  assert.match(neu.note, /Neues Konto/);
  assert.doesNotMatch(neu.note, /Beschwerde/);
  assert.equal((await lauf(null)).title, "Kraft Beine mit Plyometrie", "ein Bestandskonto ohne Beschwerde bleibt unberuehrt");
});

test("wer schon einen Plan hat, behaelt ihn, wenn spaeter eine Sportart dazukommt", { skip }, async () => {
  const { ladePlanSicht, planRefreshNeed } = await import("../lib/plan.ts");
  const id = await konto({ weeklyGoalHours: 5, secondarySports: ["radsport"], planPhaseLabel: "Aufbau", planLastRegeneratedAt: new Date(), aufnahme: { ab: abAm(20), rollen: {} } });
  await repo.setPlannedWorkout(id, HEUTE, { day: weekdayShortZurich(HEUTE), title: "Lockerer Lauf", detail: "40 Min.", sessionTyp: "z1z2", durationMin: 40, slot: "ganztags", watchPlan: null });
  const p = await repo.getAthleteProfile(id);
  assert.equal(planRefreshNeed(p, null, HEUTE).needed, true);
  assert.ok((await ladePlanSicht(id, p)).plan.some((d) => d.title === "Lockerer Lauf"));
});

// ── DIE NACHFRAGEN ──────────────────────────────────────────────────────────

test("die Nachfrage im Planlauf: eine am Tag, nicht neben einer Frage des Coachs, nicht nachts", { skip }, async () => {
  const { pflegeAufnahme } = await import("../lib/aufnahmePflege.ts");
  const id = await konto({ weeklyGoalHours: 5, planPhaseLabel: "Aufbau", aufnahme: { ab: abAm(3) } });
  const lauf = async (o = {}) => pflegeAufnahme(id, { profil: await repo.getAthleteProfile(id), einheiten: [], races: [], heute: HEUTE, jetztMs: MITTAG, ...o });
  assert.equal(await lauf({ jetztMs: Date.parse(`${HEUTE}T03:00:00Z`) }), null);
  assert.match(await lauf({ andereMeldung: true }), /wartet/);
  await repo.addCoachMessage(id, "assistant", "Wie war der Lauf heute?");
  assert.match(await lauf(), /wartet/, "der Coach hat heute schon gefragt");
  await db.delete(schema.coachMessages).where(eq(schema.coachMessages.userId, id));
  assert.match(await lauf(), /nach «umfang» gefragt/);
  const [frage] = await nachrichten(id);
  assert.match(frage, /in den letzten vier Wochen etwa trainiert/);
  assert.equal(await lauf(), null, "heute keine zweite");
  assert.equal((await nachrichten(id)).length, 1);
  assert.deepEqual((await repo.getAthleteProfile(id)).aufnahme.fragen, [{ feld: "umfang", am: HEUTE, mal: 1 }]);
});

test("das Werkzeug traegt Antworten nur bei einem neuen Konto ein, ohne Text zur Gesundheit", { skip }, async () => {
  const { executeSettingsTool } = await import("../lib/settingsTool.ts");
  const neu = await konto({ weeklyGoalHours: 5, secondarySports: ["radsport"], aufnahme: { ab: abAm(2) } });
  const r = await executeSettingsTool(neu, { aufnahme: { beschwerden: "ja, das linke Knie", trainer: true, rollen: { radsport: "ausgleich" }, umfangMinuten: { laufsport: 100 } } });
  const a = (await repo.getAthleteProfile(neu)).aufnahme;
  assert.equal(a.beschwerden, undefined);
  assert.equal(a.trainer.ja, true);
  assert.deepEqual(a.rollen, { radsport: "ausgleich" });
  assert.deepEqual(a.umfang.minuten, { laufsport: 100 });
  assert.doesNotMatch(r + JSON.stringify(a), /Knie/);
  // Er schreibt die Sportart, wie er redet; was nicht im Profil steht, faellt nicht still weg.
  const s = await executeSettingsTool(neu, { aufnahme: { trainer: false, rollen: { velo: "ernsthaft", tennis: "ausgleich" } } });
  assert.deepEqual((await repo.getAthleteProfile(neu)).aufnahme.rollen, { radsport: "ernsthaft" });
  assert.match(s, /tennis steht nicht in seinem Profil/);
  assert.match(s, /Trainer/);
  const alt = await konto({ weeklyGoalHours: 5 });
  assert.match(await executeSettingsTool(alt, { aufnahme: { trainer: true } }), /nur fuer neue Konten/);
  assert.equal((await repo.getAthleteProfile(alt)).aufnahme ?? null, null);
});

// In der Probe vom 27.12.2026 nannte die erfundene Person nur, wie oft sie trainiert. Der Coach hielt die
// Wochenzahlen fest, liess neu planen und versprach einen Plan «auf deinem echten Umfang»; der Code nahm
// weiter das untere Ende.
test("wird ein neues Konto ohne bekannten Umfang neu geplant, sagt das Werkzeug, womit der Plan beginnt", { skip }, async () => {
  const { executeSettingsTool } = await import("../lib/settingsTool.ts");
  const { startUmfang } = await import("../lib/aufnahme.ts");
  const wieOft = (min) => ({ reasoning: "so oft trainiert er", wochenregeln: [{ typ: "sport", sport: "radsport", min }, { typ: "kraft", min }] });
  const FEHLT = /Umfang der letzten vier Wochen fehlt noch: .* bei rund (\d+) Min pro Woche/;
  const felder = { weeklyGoalHours: 6, secondarySports: ["radsport"] };

  const neu = await konto({ ...felder, aufnahme: { ab: abAm(2) } });
  const r = await executeSettingsTool(neu, wieOft(2));
  assert.equal(Number(r.match(FEHLT)?.[1]), startUmfang(await repo.getAthleteProfile(neu)).minuten, r);
  assert.match(r, /wie viele Stunden pro Woche/);
  // Eine Aenderung, die nichts neu plant, sagt dazu nichts.
  assert.doesNotMatch(await executeSettingsTool(neu, { reasoning: "kuerzer", replyLength: "kurz" }), FEHLT);

  // Nennt er ihn im selben Zug, ist nichts offen. Danach auch nicht mehr.
  const genannt = await executeSettingsTool(neu, { ...wieOft(1), aufnahme: { umfangMinuten: { laufsport: 120, radsport: 150 } } });
  assert.match(genannt, /neu erstellt/);
  assert.doesNotMatch(genannt, FEHLT);

  // Steht er schon in den Aufzeichnungen, braucht es ihn nicht von ihm.
  const gemessen = await konto({ ...felder, aufnahme: { ab: abAm(2) } });
  await db.insert(schema.activities).values(
    [3, 5, 10, 12, 17, 19, 24, 26].map((tage) => ({ userId: gemessen, date: shiftIsoDate(HEUTE, -tage), type: "run", title: "Lauf", durationMin: 60, source: "garmin", externalId: `umfang-${gemessen}-${tage}` }))
  );
  const daten = await executeSettingsTool(gemessen, wieOft(2));
  assert.match(daten, /neu erstellt/);
  assert.doesNotMatch(daten, FEHLT);

  // Ein Bestandskonto hat keine Aufnahme: der Umfang kommt dort aus dem Verlauf.
  const bestand = await executeSettingsTool(await konto(felder), wieOft(2));
  assert.match(bestand, /neu erstellt/);
  assert.doesNotMatch(bestand, FEHLT);
});
