/**
 * Der Trainingsbogen (lib/trainingsbogen.ts): gemessene Fitness, Prognose
 * aus dem Plan, Wochenlast, Baender bis zum Rennen.
 *
 * Geprueft wird vor allem die EHRLICHKEIT der Vorausschau: geplant heisst
 * aus dem Plan, angenommen heisst fortgeschrieben — und beides steht so an
 * der Woche. Und dass die Vergangenheit exakt die Reihe ist, die auch
 * /analytics rechnet.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { baueTrainingsbogen, geplanteLast, wochenstart } from "../lib/trainingsbogen.ts";
import { activityLoad, computeLoadSeries } from "../lib/trainingLoad.ts";

const heute = "2026-09-02"; // Mittwoch

function einheiten(tage, dauer = 60) {
  const liste = [];
  for (let i = 0; i < tage; i++) {
    const d = new Date(Date.UTC(2026, 8, 2));
    d.setUTCDate(d.getUTCDate() - i);
    if (i % 2 === 0) liste.push({ date: d.toISOString().slice(0, 10), type: "running", durationMin: dauer, avgHr: 140, title: "Lauf" });
  }
  return liste;
}

test("wochenstart ist der Montag, auch am Sonntag", () => {
  assert.equal(wochenstart("2026-09-02"), "2026-08-31");
  assert.equal(wochenstart("2026-09-06"), "2026-08-31");
  assert.equal(wochenstart("2026-08-31"), "2026-08-31");
});

test("geplanteLast: Stunden x IF² x 100, Ruhetag null, unbekannter Typ mittel", () => {
  assert.equal(geplanteLast(60, "z1z2"), Math.round(0.68 * 0.68 * 100));
  assert.equal(geplanteLast(60, "hit"), Math.round(0.98 * 0.98 * 100));
  assert.equal(geplanteLast(60, "ruhe"), 0);
  assert.equal(geplanteLast(0, "hit"), 0);
  assert.equal(geplanteLast(null, "hit"), 0);
  assert.equal(geplanteLast(60, undefined), 49);
});

test("die Vergangenheit ist exakt die Reihe aus computeLoadSeries", () => {
  const e = einheiten(70);
  const bogen = baueTrainingsbogen({ einheiten: e, settings: null, heute, plan: [], rennen: null, level: "amateur" });
  assert.ok(bogen);
  const daily = new Map();
  for (const a of e) daily.set(a.date, (daily.get(a.date) ?? 0) + activityLoad(a, null));
  const reihe = computeLoadSeries(daily, bogen.von, heute, "voll");
  assert.deepEqual(
    bogen.vergangen.map((p) => p.ctl),
    reihe.map((d) => d.ctl),
    "keine zweite Fitness-Rechnung",
  );
  assert.equal(bogen.ctlHeute, reihe[reihe.length - 1].ctl);
});

test("ohne Einheiten kein Bogen", () => {
  assert.equal(baueTrainingsbogen({ einheiten: [], settings: null, heute, plan: [], rennen: null, level: "amateur" }), null);
});

test("geplant und angenommen sind getrennt beschriftet, die Annahme beginnt nach dem Plan", () => {
  const plan = [];
  for (let i = 1; i <= 14; i++) {
    const d = new Date(Date.UTC(2026, 8, 2 + i)).toISOString().slice(0, 10);
    plan.push({ date: d, durationMin: 60, sessionTyp: "z1z2" });
  }
  const bogen = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan, rennen: null, level: "amateur" });
  assert.ok(bogen);
  assert.equal(bogen.annahmeAb, "2026-09-17", "erster Tag nach dem Plan");
  const laufend = bogen.wochen.find((w) => w.start === "2026-08-31");
  assert.equal(laufend?.art, "laufend");
  const geplant = bogen.wochen.find((w) => w.start === "2026-09-07");
  assert.equal(geplant?.art, "geplant");
  const angenommen = bogen.wochen.find((w) => w.start === "2026-09-21");
  assert.equal(angenommen?.art, "angenommen");
  // Die Prognose laeuft bis zum Ende des Horizonts und knuepft an heute an.
  assert.equal(bogen.prognose[0].date, "2026-09-03");
  assert.equal(bogen.prognose[bogen.prognose.length - 1].date, bogen.bis);
});

test("mit A-Rennen im Horizont: Bogen endet am Rennen, Taper 14 Tage, Peak davor, Aufbau zuerst", () => {
  const rennen = { name: "Marathon", date: "2026-10-18", priority: "A" };
  const bogen = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan: [], rennen, level: "amateur" });
  assert.ok(bogen);
  assert.equal(bogen.bis, "2026-10-18");
  assert.deepEqual(
    bogen.baender.map((b) => b.art),
    ["aufbau", "peak", "taper"],
  );
  const taper = bogen.baender.find((b) => b.art === "taper");
  assert.equal(taper.von, "2026-10-04");
  assert.equal(taper.bis, "2026-10-18");
  const peak = bogen.baender.find((b) => b.art === "peak");
  assert.equal(peak.bis, "2026-10-03");
  assert.equal(peak.von, "2026-09-20");
  // Im Taper sinkt die angenommene Last — die letzte Woche traegt weniger als eine Aufbauwoche.
  const aufbauWoche = bogen.wochen.find((w) => w.start === "2026-09-14");
  const taperWoche = bogen.wochen.find((w) => w.start === "2026-10-12");
  assert.ok(taperWoche.last < aufbauWoche.last, `Taper ${taperWoche.last} < Aufbau ${aufbauWoche.last}`);
});

test("ein Rennen ausserhalb des Horizonts zeichnet keinen Taper", () => {
  const rennen = { name: "Weit weg", date: "2027-03-01", priority: "A" };
  const bogen = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan: [], rennen, level: "amateur" });
  assert.equal(bogen.rennen, null);
  assert.equal(bogen.baender.length, 0);
});

test("ein C-Rennen gibt keine Baender (steuert keinen Taper)", () => {
  const rennen = { name: "Volkslauf", date: "2026-09-20", priority: "C" };
  const bogen = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan: [], rennen, level: "amateur" });
  assert.ok(bogen.rennen, "das Rennen selbst steht am Bogen");
  assert.equal(bogen.baender.length, 0, "C steuert keinen Taper — keine Baender");
});

test("Plan ohne Dauerangaben (Standardplan): Trainingstage tragen die typische Einheit, keine Null-Prognose", () => {
  const plan = [];
  for (let i = 1; i <= 14; i++) {
    const d = new Date(Date.UTC(2026, 8, 2 + i)).toISOString().slice(0, 10);
    plan.push({ date: d, durationMin: null, sessionTyp: i % 7 === 0 ? "ruhe" : "z1z2" });
  }
  const bogen = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan, rennen: null, level: "amateur" });
  assert.ok(bogen);
  assert.equal(bogen.unbeziffertTage, 12, "zwei Ruhetage zaehlen nicht als unbeziffert");
  const geplant = bogen.wochen.find((w) => w.start === "2026-09-07");
  assert.ok(geplant.last > 0, `geplante Woche traegt Last, nicht null (${geplant.last})`);
  const angenommen = bogen.wochen.find((w) => w.start === "2026-09-21");
  assert.ok(angenommen.last > 0, "die Annahme baut auf der bezifferten Planwoche auf");
  const ende = bogen.prognose[bogen.prognose.length - 1].ctl;
  assert.ok(ende > bogen.ctlHeute * 0.5, `die Prognose faellt nicht gegen null (${ende} vs heute ${bogen.ctlHeute})`);
});

test("Plan mit Dauerangaben zaehlt keinen Tag als unbeziffert", () => {
  const plan = [{ date: "2026-09-03", durationMin: 60, sessionTyp: "z1z2" }, { date: "2026-09-04", durationMin: null, sessionTyp: "ruhe" }];
  const bogen = baueTrainingsbogen({ einheiten: einheiten(70), settings: null, heute, plan, rennen: null, level: "amateur" });
  assert.equal(bogen.unbeziffertTage, 0);
});
