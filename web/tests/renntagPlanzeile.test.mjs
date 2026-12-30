// Die Zeile des Rennens (R-155) ueber die Datenbank: wie der Planlauf sie schreibt, wie /plan sie zeigt und
// was der Coach im Chat daran aendern kann. Datum, Startzeit und Absage gehoeren in den Rennkalender.
import { test } from "node:test";
import assert from "node:assert/strict";
import { konto, lies, zeile } from "./renntagHilfe.mjs";

const { executePlanEditTool } = await import("../lib/planEditTool.ts");
const { executeRaceTool } = await import("../lib/raceTool.ts");
const { ladePlanSicht, wendePlanAn } = await import("../lib/plan.ts");
const repo = await import("../lib/repo.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");

const DO = shiftIsoDate(todayIsoZurich(), 3);
const NAME = "Gippingen Stauseelauf";
const TEXT = "12 Min locker einlaufen, dann 3 Steigerungen über 20 Sek mit 1 Min Trabpause. Danach in 4:00/km.";
const am = async (userId) => (await repo.getPlannedWorkoutsByDate(userId, DO)).map((w) => [w.title, w.slot, w.sessionTyp]);
const fuehre = (userId, op, text) => executePlanEditTool(userId, { operations: [{ date: DO, ...op }] }, text);
/** Ein Konto mit dem Rennen in drei Tagen und seiner Zeile im Plan. */
async function renntag(t, renntagDaten, zeilenwerte = {}) {
  const k = await konto(t, renntagDaten, { name: NAME, date: DO });
  const z = await zeile(k.userId, { date: DO, title: NAME, detail: TEXT, watchPlan: { sport: "running", steps: [] }, ...zeilenwerte });
  return { ...k, z };
}

test("Chat: die Beschreibung des Rennens aendern, der Rest folgt der Regel", async (t) => {
  const { userId, z } = await renntag(t);
  const neu = "20 Min locker einlaufen, dann 4 Steigerungen. Danach in 4:00/km.";
  const antwort = await fuehre(userId, { action: "edit", detail: neu, sessionTyp: "hit", watchEligible: false }, "Ich will mich 20 Minuten einlaufen");
  const jetzt = await lies(z.id);
  assert.equal(jetzt.detail, neu);
  assert.equal(jetzt.sessionTyp, "wettkampf");
  assert.equal(jetzt.watchEligible, true);
  assert.equal(jetzt.watchPlan.sport, "running");
  assert.match(antwort, /angepasst \(Beschreibung/);
  assert.match(antwort, /Auf die Uhr kommt nur das Einlaufen, das Rennen startet er selbst als eigene Aktivität\./);
});

test("Chat: eine andere Einheit am Renntag kommt neben das Rennen, nie an seine Stelle", async (t) => {
  const { userId } = await renntag(t);
  await fuehre(userId, { action: "set", title: "Rad locker", detail: "45 Min locker.", sessionTyp: "z1z2", durationMin: 45, watchEligible: true, watchSport: "cycling" }, "Am Renntag noch 45 Minuten Rad");
  const zeilen = await am(userId);
  assert.equal(zeilen.length, 2);
  assert.ok(zeilen.some(([titel, , typ]) => titel === NAME && typ === "wettkampf"), JSON.stringify(zeilen));
});

test("Chat: heisst das Rennen im Aufruf anders, bleibt es eine Zeile", async (t) => {
  const { userId, z } = await renntag(t);
  await fuehre(userId, { action: "set", title: "Stauseelauf: 7.5 km Rennen", detail: TEXT, sessionTyp: "wettkampf", durationMin: 50 }, "Nenn das Rennen anders");
  assert.deepEqual(await am(userId), [["Stauseelauf: 7.5 km Rennen", "ganztags", "wettkampf"]]);
  assert.equal((await lies(z.id)).title, "Stauseelauf: 7.5 km Rennen");
});

test("Chat: Einlaufen als eigene Einheit, Loeschen und Verschieben gehen nicht am Kalender vorbei", async (t) => {
  const { userId, rennen, z } = await renntag(t);
  const vorher = await lies(z.id);
  const faelle = [
    [{ action: "set", title: "Einlaufen", detail: "15 Min locker.", sessionTyp: "z1z2", durationMin: 15, slot: "am" }, /gehoeren in die Zeile des Rennens/],
    [{ action: "clear" }, new RegExp(`action cancel, id ${rennen.id}`)],
    [{ action: "move", toDate: shiftIsoDate(DO, 1) }, new RegExp(`action update, id ${rennen.id}, date ${shiftIsoDate(DO, 1)}`)],
    [{ action: "edit", startTime: "11:20" }, new RegExp(`action renntag, id ${rennen.id}, startzeit 11:20`)],
    [{ action: "set", title: "Ruhetag", detail: "Kein Training.", sessionTyp: "ruhe" }, /das Rennen aus dem Kalender.*action cancel/],
    [{ action: "swap", toDate: shiftIsoDate(DO, 1) }, /Nichts geändert/],
  ];
  await zeile(userId, { date: shiftIsoDate(DO, 1), title: "Lauf locker", detail: "Locker.", sessionTyp: "z1z2" });
  for (const [op, erwartet] of faelle) {
    const antwort = await fuehre(userId, op, "Mach das bitte so");
    assert.match(antwort, erwartet, JSON.stringify(op));
    assert.match(antwort, /Nichts geändert/, JSON.stringify(op));
    assert.deepEqual(await lies(z.id), vorher, JSON.stringify(op));
  }
});

test("Chat: nach der Absage ist der Tag wieder frei", async (t) => {
  const { userId, rennen } = await renntag(t);
  assert.match(await executeRaceTool(userId, { action: "cancel", id: rennen.id, grund: "erkältet" }), /als abgesagt gekennzeichnet/);
  await fuehre(userId, { action: "set", title: "Lauf locker", detail: "40 Min locker.", sessionTyp: "z1z2", durationMin: 40, watchEligible: true, watchSport: "running" }, "Mach mir stattdessen 40 Minuten locker");
  assert.deepEqual(await am(userId), [["Lauf locker", "ganztags", "z1z2"]]);
});

test("Plan: die Rennzeile zeigt Start und Einlaufen, und nur sie", async (t) => {
  const { userId } = await renntag(t, { startzeit: "11:20", gesetztAm: "2026-12-26T00:00:00Z" }, { startTime: "09:00" });
  await zeile(userId, { date: shiftIsoDate(DO, 1), title: "Lauf locker", detail: "Locker.", sessionTyp: "z1z2", startTime: "07:00" });
  const profil = await repo.getAthleteProfile(userId);
  const { tage } = await ladePlanSicht(userId, profil, await repo.getRaces(userId));
  const rennzeile = tage.find((p) => p.date === DO);
  // Die Startzeit am Rennen gilt vor der Uhrzeit an der Zeile. 16 Min Einlaufen, 10 Min vorher fertig, auf fuenf Minuten abgerundet.
  assert.equal(rennzeile.startTime, "11:20");
  assert.deepEqual(rennzeile.rennzeiten, { start: "11:20", ab: "10:50", wort: "Einlaufen" });
  const danach = tage.find((p) => p.date === shiftIsoDate(DO, 1));
  assert.equal(danach.startTime, "07:00");
  assert.equal("rennzeiten" in danach, false);

  // Ohne Startzeit am Rennen bleibt alles, wie es war.
  const ohne = await renntag(t, undefined, { startTime: "09:00" });
  const sicht = await ladePlanSicht(ohne.userId, await repo.getAthleteProfile(ohne.userId), await repo.getRaces(ohne.userId));
  const z = sicht.tage.find((p) => p.date === DO);
  assert.equal(z.startTime, "09:00");
  assert.equal("rennzeiten" in z, false);
});

test("Distanz nur im Titel der Zeile: Karte, Coach und Uhr rechnen mit ihr", async (t) => {
  const { userId } = await konto(t, { startzeit: "11:20", uhr: "zielpace", gesetztAm: "2026-12-26T00:00:00Z" }, { name: "Hallwilerseelauf", date: DO, note: "Ziel 1:45" });
  await zeile(userId, { date: DO, title: "Hallwilerseelauf 21.1 km", detail: "Ruhig anlaufen, ab km 5 im Renntempo.", watchPlan: { sport: "running", steps: [] } });
  // 10 Min und 2 Steigerungen sind 13 Min, dazu 10 Min Reserve: 10:57, abgerundet 10:55. Ohne die Distanz waeren es 16 Min.
  const { tage } = await ladePlanSicht(userId, await repo.getAthleteProfile(userId), await repo.getRaces(userId));
  assert.deepEqual(tage.find((p) => p.date === DO).rennzeiten, { start: "11:20", ab: "10:55", wort: "Einlaufen" });
  // 1:45 ueber 21.1 km sind 4:59/km.
  assert.match(await fuehre(userId, { action: "edit", detail: "Gleichmässig laufen, die letzten 3 km Druck." }, "Ändere die Beschreibung"), /Auf die Uhr kommt nur das Rennen mit Zielpace 4:55–5:05\/km/);

  // 1200 Höhenmeter auf 20 km: ohne die Distanz weiss niemand, dass das zu steil ist.
  const steil = await konto(t, undefined, { name: "Weissensteinlauf", date: DO, eckdaten: { hmAuf: 1200, herkunft: "athlet" } });
  await zeile(steil.userId, { date: DO, title: "Weissensteinlauf 20 km" });
  assert.match(await executeRaceTool(steil.userId, { action: "renntag", id: steil.rennen.id, uhr: "zielpace", zielPace: "5:00" }), /zu viele Höhenmeter.*Nichts geändert/);
});

test("Planlauf: was das Modell am Renntag liefert, steht als eine Zeile in der Datenbank", async (t) => {
  const { userId } = await konto(t, undefined, { name: NAME, date: DO, note: "Ziel 4:00/km", eckdaten: { distanzKm: 7.53 } });
  const tag = (n, title, mehr = {}) => ({ date: shiftIsoDate(todayIsoZurich(), n), day: "", title, detail: "45 Min locker.", durationMin: 45, sessionTyp: "z1z2", slot: "ganztags", watchEligible: true, watchSport: "running", ...mehr });
  const workouts = [
    tag(0, "Lauf locker"), tag(1, "Lauf locker"), tag(2, "Lauf locker"),
    tag(3, "Einlaufen", { slot: "am", detail: "15 Min locker einlaufen, 3 Steigerungen.", durationMin: 15 }),
    tag(3, "Stauseelauf", { slot: "pm", detail: "Gleichmässig in 4:00/km.", durationMin: 35, sessionTyp: "hit", arbeitMin: 30 }),
    ...[4, 5, 6].map((n) => tag(n, "Lauf locker")),
  ];
  const fenster = { von: todayIsoZurich(), bis: shiftIsoDate(todayIsoZurich(), 6), genauBis: shiftIsoDate(todayIsoZurich(), 6), tage: 7 };
  const r0 = await wendePlanAn(userId, { ok: true, workouts, currentPhase: { label: "Taper", focus: "Frische" }, macroOutlook: [] }, false, [], fenster, "Test", new Date());
  assert.equal(r0.ok, true, JSON.stringify(r0));
  const zeilen = await repo.getPlannedWorkoutsByDate(userId, DO);
  assert.equal(zeilen.length, 1, JSON.stringify(zeilen.map((z) => z.title)));
  const [r] = zeilen;
  assert.equal(r.sessionTyp, "wettkampf");
  assert.equal(r.slot, "ganztags");
  assert.equal(r.detail, "15 Min locker einlaufen, 3 Steigerungen. Gleichmässig in 4:00/km.");
  assert.equal(r.watchEligible, true);
  assert.equal(r.watchPlan.sport, "running");
});
