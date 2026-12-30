// Das Garmin-Werkzeug des Coachs (lib/liveGarminTool.ts, lib/garminLesen.ts):
// Antworten aus dem, was Garmin geschickt hat — ohne einen einzigen Abruf, und
// mit klaren Worten fuer das, was es dort nicht gibt.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { alteGarminVerbindung, garminVerbindung, testUmgebung } from "./garminServer.mjs";

testUmgebung();

const { and, eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { activities, athleteProfiles, connections, garminMetrics, healthMetrics, users } = await import("../db/schema.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
const { leererSnapshot } = await import("../lib/garminMetrics.ts");
const { GARMIN_NEU_VERBINDEN } = await import("../lib/garminWeg.ts");
const { LIVE_GARMIN_TOOL, executeLiveGarminTool } = await import("../lib/liveGarminTool.ts");
const { getConnectionOhneToken, leseLieferung } = await import("../lib/repo.ts");
const { nimmPushAn, verarbeiteEingang } = await import("../lib/garminPush.ts");
after(() => db.$client.end?.());

const heute = todayIsoZurich();
const gestern = shiftIsoDate(heute, -1);
const echtesFetch = globalThis.fetch;
let nr = 0;

const TAG = {
  batterieJetzt: { um: "15:00", wert: 44 }, stressMax: 88, stressMinuten: { ruhe: 360, hoch: 45 }, hrvHoechst: 92, hautAbweichungC: 0.4, schrittziel: 9000,
  nacht: { von: "22:41", bis: "06:12", wach: [{ um: "03:10", minuten: 8 }] }, nickerchen: [{ um: "13:00", minuten: 25 }],
  blutdruck: [{ um: "07:10", sys: 118, dia: 76, puls: 52 }, { um: "20:30", sys: 121, dia: 78 }],
  essen: { kcal: 2140, kh: 260, eiweiss: 118, fett: 61, mahlzeiten: [{ um: "07:00", kcal: 620, eiweiss: 31 }] },
};
// Ein Tag in Viertelstunden: von 14 bis 15 Uhr Stress, davor nichts.
const stunde14 = (werte) => Object.assign(new Array(96).fill(null), { 56: werte[0], 57: werte[1], 58: werte[2], 59: werte[3] });
const VERLAUF = { stress: stunde14([60, 70, 80, 90]), puls: stunde14([70, 72, 74, 76]), bodyBattery: stunde14([50, 48, 46, 44]), schritte: stunde14([100, 200, 0, 50]) };

async function konto(t, { leer = false, verbindung = garminVerbindung } = {}) {
  const [u] = await db.insert(users).values({ email: `gle-${Date.now()}-${process.pid}-${++nr}@example.invalid`, name: "L" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id });
  if (verbindung) await db.insert(connections).values(await verbindung(u.id));
  // Kein Abruf: was hier hinausgeht, ist ein Fehler.
  globalThis.fetch = async (url) => {
    throw new Error(`unerwarteter Abruf: ${url}`);
  };
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, u.id));
  });
  if (leer) return u.id;
  await db.insert(garminMetrics).values({ userId: u.id, date: heute, payload: { ...leererSnapshot(heute), vo2maxRunning: 52, ftpWatts: 260, lactateThresholdHr: 171, steps: 8123, averageStress: 31, spo2Avg: 96, tag: TAG, verlauf: VERLAUF } });
  await db.insert(healthMetrics).values([
    { userId: u.id, date: heute, source: "Garmin", sleepHours: 7.4, sleepDetail: { tiefMin: 80, leichtMin: 240, remMin: 95, wachMin: 12, score: 82 }, hrv: 61, restingHr: 47, bodyBattery: 78, stressScore: 4, tagesDetail: { blutdruck: { sys: 121, dia: 78 } } },
    { userId: u.id, date: gestern, source: "Garmin", restingHr: 49, tagesDetail: { blutdruck: { sys: 124, dia: 79 } } },
  ]);
  await db.insert(activities).values([
    {
      userId: u.id, date: heute, title: "Intervalle", type: "Lauf", source: "Garmin", externalId: "garmin-7001", distanceKm: 10, durationMin: 50, avgHr: 158, avgPaceMinPerKm: 5, garminDetailAt: new Date(),
      garminDetail: {
        zonenMinuten: [{ zone: 2, minuten: 20 }, { zone: 4, minuten: 25 }], runden: [{ distanzM: 1000, sekunden: 240, paceMinProKm: 4, puls: 170, frequenz: 184 }, { distanzM: 500, sekunden: 200, paceMinProKm: 6.67, puls: 140 }],
        rundenMehr: [{ maxPuls: 176, bodenkontaktMs: 221 }, {}], trittfrequenz: 174, bodenkontaktMs: 236, atmungAvg: 35, maxHr: 181, trainingseffektAerob: 3.4,
      },
      // 100 Punkte zu 30 s, 100 m je Punkt: durchgehend 5:00/km.
      workoutSeries: { schrittSek: 30, startAt: new Date().toISOString(), reihen: { heartRate: Array.from({ length: 100 }, (_, i) => 140 + Math.floor(i / 10)), distance: Array.from({ length: 100 }, () => 100), altitude: Array.from({ length: 100 }, (_, i) => 400 + Math.floor(i / 10) * 5) } },
    },
    { userId: u.id, date: gestern, title: "Dauerlauf", type: "Lauf", source: "Garmin", externalId: "garmin-7000", distanceKm: 8, durationMin: 45 },
    { userId: u.id, date: gestern, title: "Von Strava", type: "Rad", source: "Strava", externalId: "99", distanceKm: 40, durationMin: 90 },
  ]);
  return u.id;
}

const GIBT_ES_NICHT = /Trainingsstatus, Readiness, Prognosen und Bestleistungen gibt Garmin nicht weiter\.$/;

test("jede Kategorie antwortet ohne Abruf", async (t) => {
  const userId = await konto(t);
  const frage = (category, mehr = {}) => executeLiveGarminTool(userId, { category, ...mehr });
  const erwartet = {
    training_status: [/VO2max Lauf 52/, GIBT_ES_NICHT],
    all: [/VO2max Lauf 52/, /FTP 260 W/, /8123 Schritte/, GIBT_ES_NICHT],
    thresholds: [/Schwellenpuls Lauf 171 bpm/, /FTP 260 W/],
    nutrition_log: [/2.140 kcal, 260 g Kohlenhydrate, 118 g Protein, 61 g Fett/, /07:00 620 kcal \(31 g Protein\)/, /nicht dazuzählen/],
    blood_pressure: [new RegExp(`${heute}: 07:10 118/76 mmHg \\(Puls 52\\), 20:30 121/78 mmHg\\n${gestern}: 124/79 mmHg`)],
    sleep: [/Schlaf .*: 7\.4 h/, /80/, /Von 22:41 bis 06:12, wach um 03:10 \(8 Min\)/, /Hauttemperatur \+0\.4 °C/],
    hrv: [/61 ms, im besten 5-Minuten-Abschnitt 92 ms/],
    resting_heart_rate: [/47 bpm/],
    stress: [/Ø 31\/100/, /höchster 88/, /Ruhe 6 h 0 Min, hoch 45 Min/, /14.*Stress 75/],
    body_battery: [/nach der Nacht: 78\/100, zuletzt 44\/100 um 15:00/, /14.*Body Battery 44/],
    day_detail: [/8123 Schritte/, /SpO2 96%/, /Schrittziel 9.000/, /Nickerchen: 13:00 25 Min/, /14.*Puls 73, 350 Schritte/],
    activity_splits: [/"Intervalle" \(.*\): Lauf, 10 km, 50 Min, Ø Puls 158, 5:00\/km/, /1\. 1\.00 km, 4:00, 4:00\/km, 170 bpm, 184 Schritte\/min \(max\. 176 bpm, Bodenkontakt 221 ms\) \| 2\./],
    activity_extra: [/"Intervalle"/, /Schrittfrequenz: Ø 174 Schritte\/min/, /Laufdynamik \(Ø der ganzen Einheit\): Bodenkontakt 236 ms/, /Atmung: Ø 35\/min/, /höchster 181 bpm/, /Trainingseffekt aerob 3\.4\/5/, /Z2 20, Z4 25/, /Bodenkontakt 221 ms/, /gibt es kein Soll/, /Was hier fehlt/],
    activity_zones: [/Z2 20, Z4 25/],
    activity_stream: [/in 10 Abschnitten/, /0-10%: 140 bpm, 5:00.*400 m ü\. M\./, /90-100%: 149 bpm.*445 m ü\. M\./],
    recent_activities: [/Intervalle .*\[activityId 7001\]/, /Dauerlauf/],
    history: [/Einheiten 1–2/, /start=20/],
    progress: [/Lauf: 2 Einheiten, 1\.6 h, 18 km/, /Messwerte je Einheit, neueste zuerst:\n.* Lauf: 10 km, 5:00\/km, Ø Puls 158, Schrittfrequenz Ø 174 Schritte\/min, Bodenkontakt 236 ms, Atmung Ø 35\/min\n/],
    garmin_plan: [/garmin_plan und date/],
  };
  const alle = LIVE_GARMIN_TOOL.input_schema.properties.category.enum;
  assert.deepEqual(Object.keys(erwartet).sort(), [...alle].sort(), "eine Kategorie ist ohne Antwort");
  for (const [kategorie, muster] of Object.entries(erwartet)) {
    const text = await frage(kategorie);
    for (const m of muster) assert.match(text, m, kategorie);
    assert.doesNotMatch(text, /Strava|Live-Abfrage|undefined|NaN|null/, kategorie);
  }
  assert.match(await frage("resting_heart_rate", { days: 7 }), /\(2 Tage\): Ø 48 bpm, tiefster 47, höchster 49/);
  assert.match(await frage("activity_splits", { activityId: 7000 }), /"Dauerlauf"[^]*Aufzeichnung dazu ist noch nicht da/);
  assert.match(await frage("activity_splits", { activityId: 1 }), /Keine passende/);
  // Modelle rufen auch auf, was nicht in der Liste steht: dann das, was gilt, statt einer Fehlersuche.
  const readiness = await frage("readiness");
  assert.match(readiness, /^Die Kategorie "readiness" gibt es nicht\. .*Training Readiness, .* gibt Garmin nicht weiter; das ist kein Fehler/);
  assert.match(readiness, /schick den Athleten nicht auf Fehlersuche/);
});

test("ein Tag von frueher: was damals gespeichert wurde, bleibt lesbar", async (t) => {
  const userId = await konto(t);
  await db.insert(garminMetrics).values({ userId, date: gestern, payload: { ...leererSnapshot(gestern), vo2maxRunning: 51, readinessScore: 61, race5kSec: 1260 } });
  const text = await executeLiveGarminTool(userId, { category: "all", date: gestern });
  assert.match(text, /VO2max Lauf 51 \| Training Readiness 61\/100 \| Garmin-Prognose \(Laufen\): 5 km 21:00/);
  assert.doesNotMatch(text, /gibt Garmin nicht weiter/, "neben einer Readiness waere der Satz falsch");
});

test("ohne Verbindung, oder nur mit der alten: der Weg zu neuen Werten statt «kommt von selbst»", async (t) => {
  const ohne = await konto(t, { leer: true, verbindung: null });
  assert.equal(await executeLiveGarminTool(ohne, { category: "sleep" }), "Garmin ist nicht verbunden. Verbinden geht unter Verbindungen.");
  const alt = await konto(t, { verbindung: alteGarminVerbindung });
  for (const category of ["sleep", "all", "garmin_plan"]) {
    const text = await executeLiveGarminTool(alt, { category, date: heute });
    assert.ok(text.startsWith(GARMIN_NEU_VERBINDEN), category);
    assert.doesNotMatch(text, /von selbst/, category);
  }
});

test("die Frage nach den Runden bekommt jede, auch bei 60", async (t) => {
  const userId = await konto(t);
  const runden = Array.from({ length: 60 }, (_, i) => ({ sekunden: i % 2 ? 15 : 30, puls: 170 }));
  await db.insert(activities).values({ userId, date: heute, title: "Kurz", type: "Lauf", source: "Garmin", externalId: "garmin-7002", distanceKm: 9, durationMin: 49, garminDetailAt: new Date(), garminDetail: { runden } });
  assert.match(await executeLiveGarminTool(userId, { category: "activity_splits", activityId: 7002 }), /"Kurz".*\n- Runden: 1\. 0:30, 170 bpm.*\| 60\. 0:15, 170 bpm$/);
});

test("fehlt die Frequenz je Runde, steht das da, mit dem Grund, den es gibt", async (t) => {
  const userId = await konto(t, { leer: true });
  const runden = [{ sekunden: 30, puls: 170 }, { sekunden: 15, puls: 165 }];
  const einheit = (id, date, garminDetail, type = "Lauf") => ({ userId, date, title: `Einheit ${id}`, type, source: "Garmin", externalId: `garmin-${id}`, distanceKm: 5, durationMin: 30, garminDetail, garminDetailAt: new Date() });
  await db.insert(activities).values([
    einheit(1, "2026-12-20", { trittfrequenz: 160, runden }),
    einheit(2, "2026-12-26", { trittfrequenz: 160, runden }),
    einheit(3, "2026-12-27", { trittfrequenz: 160, runden: runden.map((r) => ({ ...r, frequenz: 180 })) }),
    einheit(4, "2026-12-28", { runden }),
    einheit(5, "2026-12-29", { trittfrequenz: 82, runden }, "Rad"),
  ]);
  const frage = (activityId) => executeLiveGarminTool(userId, { category: "activity_splits", activityId });
  assert.match(await frage(1), /\| 2\. 0:15, 165 bpm\nSchrittfrequenz je Runde: fehlt\. Was hier fehlt, ist für diese Einheit nicht gespeichert\. .* erst seit dem 25\.12\.2026/);
  assert.match(await frage(2), /\nSchrittfrequenz je Runde: fehlt\. Was hier fehlt, hat die Uhr für diese Einheit nicht geschickt\.$/);
  assert.match(await frage(5), /\nTrittfrequenz je Runde: fehlt\./);
  for (const id of [3, 4]) assert.doesNotMatch(await frage(id), /fehlt/, `Einheit ${id}`);
});

test("jede Einheit laesst sich nachsehen: nach Tag, mit der zweiten des Tages, und ehrlich, was fehlt", async (t) => {
  const userId = await konto(t, { leer: true });
  const einheit = (id, date, garminDetail, mehr = {}) => ({ userId, date, title: `Lauf ${id}`, type: "Lauf", source: "Garmin", externalId: `garmin-${id}`, distanceKm: 10, durationMin: 50, garminDetailAt: new Date(), garminDetail, ...mehr });
  await db.insert(activities).values([
    einheit(1, "2026-12-20", { trittfrequenz: 160 }),
    einheit(2, "2026-12-26", { trittfrequenz: 170, bodenkontaktMs: 240 }, { startedAt: "2026-12-26 07:00:00" }),
    einheit(3, "2026-12-26", null, { type: "Kraft", distanceKm: 0, startedAt: "2026-12-26 18:00:00", createdAt: new Date(Date.now() - 60_000) }),
    // Das Tempo der App, nicht 50 gerundete Minuten durch 10 km.
    einheit(4, "2026-12-27", { trittfrequenz: 172 }, { avgPaceMinPerKm: 5.05 }),
  ]);
  const frage = (category, mehr) => executeLiveGarminTool(userId, { category, ...mehr });
  const alt = await frage("activity_extra", { date: "2026-12-20" });
  assert.match(alt, /"Lauf 1"[^]*Ø 160 Schritte\/min[^]*frühere Einheiten lassen sich nicht nachholen/);
  const neu = await frage("activity_extra", { date: "2026-12-26" });
  assert.match(neu, /"Lauf 2"[^]*Ø 170 Schritte\/min[^]*hat die Uhr für diese Einheit nicht geschickt[^]*Am selben Tag auch:\n- 2026-12-26: Lauf 3 \(Kraft, 50 Min\) \[activityId 3\]$/);
  assert.match(await frage("activity_extra", { activityId: 3 }), /"Lauf 3"[^]*keine Messwerte aufgezeichnet\.$/, "eine genannte Einheit bringt die andere nicht mit");
  const verlauf = await frage("progress", { date: "2026-12-27", days: 30 });
  assert.match(verlauf, /neueste zuerst:\n2026-12-27 [^\n]*5:03\/km[^\n]*172 [^\n]*\n2026-12-26 [^\n]*Bodenkontakt 240 ms\n2026-12-20 [^\n]*160 /);
});

test("R-143: ist die Nacht noch nicht ganz da, steht das neben jedem ihrer Werte", async (t) => {
  const userId = await konto(t);
  const frage = (category, mehr = {}) => executeLiveGarminTool(userId, { category, ...mehr });
  const vorbehalt = /noch nicht vollständig übertragen.*Zwischenstand/;
  for (const kategorie of ["sleep", "hrv", "resting_heart_rate"]) assert.doesNotMatch(await frage(kategorie), vorbehalt, `fertige Nacht: ${kategorie}`);
  await db.update(healthMetrics).set({ sleepHours: 2.4, sleepStatus: "AUTO_TENTATIVE" }).where(and(eq(healthMetrics.userId, userId), eq(healthMetrics.date, heute)));
  for (const kategorie of ["sleep", "hrv", "resting_heart_rate"]) assert.match(await frage(kategorie), vorbehalt, kategorie);
  assert.doesNotMatch(await frage("stress"), vorbehalt, "Stress gehoert zum Tag");
  assert.doesNotMatch(await frage("resting_heart_rate", { date: gestern }), vorbehalt, "gestern ist abgeschlossen");
});

test("ohne Daten: es kommt von selbst, kein Rat zur Fehlersuche", async (t) => {
  const userId = await konto(t, { leer: true });
  for (const category of ["all", "sleep", "hrv", "stress", "body_battery", "day_detail", "nutrition_log", "blood_pressure"]) {
    assert.match(await executeLiveGarminTool(userId, { category }), /kommen von selbst/, category);
  }
  assert.match(await executeLiveGarminTool(userId, { category: "thresholds", date: gestern }), /kommen von selbst/);
});

test("ein sofort verarbeiteter Push gilt als Lieferung auf der Verbindungsseite", async (t) => {
  const userId = await konto(t, { leer: true });
  const conn = await getConnectionOhneToken(userId, "garmin");
  assert.equal(leseLieferung(conn.meta), null);
  await nimmPushAn({ dailies: [{ userId: conn.externalId, summaryId: "d1", calendarDate: heute, steps: 4000, restingHeartRateInBeatsPerMinute: 48 }] });
  const { gespeichert } = await verarbeiteEingang({ userId });
  assert.ok(gespeichert > 0);
  const meta = (await getConnectionOhneToken(userId, "garmin")).meta;
  assert.ok(Date.now() - Date.parse(leseLieferung(meta).at) < 60_000);
  assert.equal(meta.weg, "offiziell");
});
