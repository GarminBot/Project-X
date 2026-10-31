// Health Connect → unsere Zeilen (lib/healthConnect/abbildung.ts), rein und
// ohne Datenbank. Festgehalten werden die Regeln, in denen ein Samsung-Athlet
// dasselbe sehen muss wie ein Apple-Athlet:
//   - eine Nacht gehoert zum Tag des AUFWACHENS in Ortszeit (Offset des
//     Datensatzes vor dem des Telefons);
//   - Schlafphasen nur, wenn Tief oder REM gemessen ist;
//   - Wach und "aus dem Bett" zaehlen nie als Schlaf;
//   - SpO2 und Atmung nur aus der Nacht;
//   - eine nicht vollstaendig gelesene Art bleibt leer statt halb;
//   - ein direkt verbundener Anbieter (Garmin) kommt nicht doppelt.
import { test } from "node:test";
import assert from "node:assert/strict";

const { parseHcBatch } = await import("../lib/healthConnect/format.ts");
const { projiziereEinheit, projiziereNacht, projiziereTage, appName, direktVerbunden, externalIdFuer, hatWert, tageImFenster, HC_QUELLE } = await import(
  "../lib/healthConnect/abbildung.ts"
);

const VOLL = { einheiten: true, naechte: true, messungen: true, tage: true };
function batch(teile = {}) {
  const r = parseHcBatch({
    format: "hc1",
    app: { version: "0.2.0" },
    device: { tzOffsetMin: 60 },
    trigger: "test",
    fenster: { von: "2026-10-29", bis: "2026-10-31" },
    vollstaendig: VOLL,
    ...teile,
  });
  assert.equal(r.ok, true, r.fehler);
  return r.batch;
}

test("Einheit: Sportart, Titel mit App, Bewegungszeit, Distanz, Pace, Puls, Kennung", () => {
  const b = batch({
    einheiten: [
      { id: "e-1", herkunft: "com.sec.android.app.shealth", start: "2026-10-30T16:00:00Z", ende: "2026-10-30T16:50:00Z", startOffsetMin: 60, typ: "RUNNING", aktivSek: 2700, distanzM: 9000, pulsMittel: 151.6, pulsMax: 178, kcal: 610.4 },
    ],
  });
  const a = projiziereEinheit(b.einheiten[0], 60);
  assert.equal(a.externalId, externalIdFuer("e-1"));
  assert.equal(a.externalId, "hc-e-1");
  assert.equal(a.source, HC_QUELLE);
  assert.equal(a.type, "Lauf");
  assert.equal(a.title, "Lauf (Samsung Health)");
  assert.equal(a.durationMin, 45, "Bewegungszeit vor Spanne");
  assert.equal(a.distanceKm, 9);
  assert.equal(a.avgPaceMinPerKm, 5);
  assert.equal(a.avgHr, 152);
  assert.equal(a.detail.maxHr, 178);
  assert.equal(a.calories, 610);
  assert.equal(a.date, "2026-10-30");
  assert.equal(a.startedAt, "2026-10-30 17:00:00", "Ortszeit aus dem Offset des Datensatzes");
  assert.equal(a.detail.quelle, "Health Connect");
});

test("Einheit: der Offset des DATENSATZES schlaegt den des Telefons — ein Lauf in New York faellt nicht auf den Folgetag", () => {
  // 23:30 in New York (UTC-4) ist 03:30 UTC des Folgetags. Mit dem Offset
  // des Telefons (Zuerich, +60) waere es der Folgetag; der Datensatz kennt
  // seine Zone und bleibt am richtigen Tag.
  const b = batch({ einheiten: [{ id: "ny", start: "2026-10-31T03:30:00Z", ende: "2026-10-31T04:00:00Z", startOffsetMin: -240, typ: "RUNNING" }] });
  assert.equal(projiziereEinheit(b.einheiten[0], 60).date, "2026-10-30");
  // Ohne Offset am Datensatz gilt der des Telefons.
  const ohne = batch({ einheiten: [{ id: "x", start: "2026-10-30T23:30:00Z", ende: "2026-10-31T00:00:00Z", typ: "RUNNING" }] });
  assert.equal(projiziereEinheit(ohne.einheiten[0], 60).date, "2026-10-31");
});

test("Einheit: Health-Connect-Namen der Sportarten landen auf unseren Typen", () => {
  const typ = (t) => projiziereEinheit(batch({ einheiten: [{ id: "t", start: "2026-10-30T16:00:00Z", ende: "2026-10-30T17:00:00Z", typ: t }] }).einheiten[0], 60).type;
  assert.equal(typ("RUNNING_TREADMILL"), "Lauf");
  assert.equal(typ("BIKING"), "Rad");
  assert.equal(typ("BIKING_STATIONARY"), "Rad");
  assert.equal(typ("SWIMMING_POOL"), "Schwimmen");
  assert.equal(typ("STRENGTH_TRAINING"), "Kraft");
  assert.equal(typ("WEIGHTLIFTING"), "Kraft");
  assert.equal(typ("HIKING"), "Wandern");
  assert.equal(typ("WALKING"), "Gehen");
  assert.equal(typ("SOCCER"), "Fussball");
  assert.equal(typ("OTHER_WORKOUT"), "Sonstiges");
});

test("Einheit: unplausibler Puls faellt weg, ein Stub wird nicht abgebildet", () => {
  const b = batch({ einheiten: [{ id: "p", start: "2026-10-30T16:00:00Z", ende: "2026-10-30T17:00:00Z", typ: "RUNNING", pulsMittel: 310 }] });
  assert.equal(projiziereEinheit(b.einheiten[0], 60).avgHr, null);
  const s = batch({ einheiten: [{ id: "s", stub: true, start: "2026-10-30T16:00:00Z", ende: "2026-10-30T17:00:00Z" }] });
  assert.equal(projiziereEinheit(s.einheiten[0], 60), null);
});

test("Einheit mit Pulskurve: Detail mit Runden aus dem Verlauf, wie bei der iOS-App", () => {
  const n = 600; // 50 Minuten in 5-s-Schritten
  const verlauf = {
    schrittSek: 5,
    startAt: "2026-10-30T16:00:00Z",
    reihen: {
      heartRate: Array.from({ length: n }, (_, i) => 130 + Math.round((i / n) * 30)),
      distance: Array.from({ length: n }, () => 15), // 3 m/s
    },
  };
  const b = batch({ einheiten: [{ id: "v", start: "2026-10-30T16:00:00Z", ende: "2026-10-30T16:50:00Z", typ: "RUNNING", distanzM: 9000, verlauf }] });
  const a = projiziereEinheit(b.einheiten[0], 60);
  assert.ok(Array.isArray(a.detail.runden) && a.detail.runden.length >= 8, "Kilometer-Runden");
  assert.ok(a.detail.runden[0].puls < a.detail.runden[a.detail.runden.length - 1].puls);
  assert.deepEqual(a.verlauf, b.einheiten[0].verlauf);
});

test("Nacht: Tag des Aufwachens in Ortszeit, nur Schlaf-Stufen zaehlen, Phasen nur mit Tief oder REM", () => {
  const nacht = {
    id: "n",
    herkunft: "com.huami.watch.hmwatchmanager",
    start: "2026-10-30T21:30:00Z",
    ende: "2026-10-31T05:30:00Z",
    phasen: [
      { start: "2026-10-30T21:30:00Z", ende: "2026-10-30T21:45:00Z", stufe: "AWAKE_IN_BED" },
      { start: "2026-10-30T21:45:00Z", ende: "2026-10-30T23:45:00Z", stufe: "LIGHT" },
      { start: "2026-10-30T23:45:00Z", ende: "2026-10-31T01:15:00Z", stufe: "DEEP" },
      { start: "2026-10-31T01:15:00Z", ende: "2026-10-31T01:30:00Z", stufe: "AWAKE" },
      { start: "2026-10-31T01:30:00Z", ende: "2026-10-31T03:30:00Z", stufe: "REM" },
      { start: "2026-10-31T03:30:00Z", ende: "2026-10-31T05:15:00Z", stufe: "SLEEPING" },
      { start: "2026-10-31T05:15:00Z", ende: "2026-10-31T05:30:00Z", stufe: "OUT_OF_BED" },
    ],
  };
  const b = batch({ naechte: [nacht] });
  const w = projiziereNacht(b.naechte[0], 60);
  assert.equal(w.date, "2026-10-31");
  // Schlaf: 120 + 90 + 120 + 105 = 435 Minuten; Wach (15+15) und aus dem Bett (15) nicht.
  assert.equal(w.schlafMin, 435);
  assert.deepEqual(w.detail, { tiefMin: 90, remMin: 120, leichtMin: 225, wachMin: 30 });
  assert.equal(w.origin, "Zepp");
});

test("Nacht ohne Phasen zaehlt die Spanne; eine Uhr, die nur SLEEPING kennt, bekommt KEINE Phasen", () => {
  const ohne = projiziereNacht(batch({ naechte: [{ id: "a", start: "2026-10-30T22:00:00Z", ende: "2026-10-31T06:00:00Z" }] }).naechte[0], 60);
  assert.equal(ohne.schlafMin, 480);
  assert.deepEqual(ohne.detail, {});
  const nurSchlaf = projiziereNacht(
    batch({ naechte: [{ id: "b", start: "2026-10-30T22:00:00Z", ende: "2026-10-31T06:00:00Z", phasen: [{ start: "2026-10-30T22:00:00Z", ende: "2026-10-31T06:00:00Z", stufe: "SLEEPING" }] }] }).naechte[0],
    60,
  );
  assert.equal(nurSchlaf.schlafMin, 480);
  assert.deepEqual(nurSchlaf.detail, {}, "kein 'Leicht 480 Min' fuer eine Uhr ohne Phasenmessung");
});

test("Nacht, die um 00:30 Ortszeit endet, gehoert zum Tag des Endes — nicht zum Vortag in UTC", () => {
  // Ende 23:30 UTC = 00:30 in Zuerich (Winterzeit +60): der Tag ist der 31.
  const w = projiziereNacht(batch({ naechte: [{ id: "c", start: "2026-10-30T20:00:00Z", ende: "2026-10-30T23:30:00Z", endeOffsetMin: 60 }] }).naechte[0], 60);
  assert.equal(w.date, "2026-10-31");
});

test("Tage: laengste Nacht, SpO2 und Atmung nur aus der Nacht, juengster Ruhepuls, HRV-Mittel, Gewicht, Fett in Prozent, Schritte", () => {
  const b = batch({
    naechte: [
      { id: "nap", start: "2026-10-31T12:00:00Z", ende: "2026-10-31T12:30:00Z" },
      { id: "nacht", herkunft: "com.sec.android.app.shealth", start: "2026-10-30T22:00:00Z", ende: "2026-10-31T05:00:00Z" },
    ],
    messungen: [
      { id: "s1", art: "spo2", zeit: "2026-10-31T01:00:00Z", wert: 0.95 },
      { id: "s2", art: "spo2", zeit: "2026-10-31T03:00:00Z", wert: 97 },
      { id: "s3", art: "spo2", zeit: "2026-10-31T14:00:00Z", wert: 88, herkunft: "spotcheck" },
      { id: "a1", art: "atemfrequenz", zeit: "2026-10-31T02:00:00Z", wert: 14.4 },
      { id: "r1", art: "ruhepuls", zeit: "2026-10-31T05:00:00Z", wert: 52 },
      { id: "r2", art: "ruhepuls", zeit: "2026-10-31T09:00:00Z", wert: 49 },
      { id: "h1", art: "hrv_rmssd", zeit: "2026-10-31T02:00:00Z", wert: 40 },
      { id: "h2", art: "hrv_rmssd", zeit: "2026-10-31T04:00:00Z", wert: 50 },
      { id: "g1", art: "gewicht", zeit: "2026-10-31T06:00:00Z", wert: 71.234 },
      { id: "f1", art: "koerperfett", zeit: "2026-10-31T06:00:00Z", wert: 0.142 },
      { id: "v1", art: "vo2max", zeit: "2026-10-31T06:00:00Z", wert: 51.27 },
    ],
    tage: [{ datum: "2026-10-31", schritte: 10234, aktivKcal: 640, herkunft: ["com.sec.android.app.shealth"] }],
  });
  const tage = projiziereTage(b);
  assert.deepEqual(tage.map((t) => t.date), ["2026-10-29", "2026-10-30", "2026-10-31"], "jeder Tag im Fenster");
  const t = tage.find((x) => x.date === "2026-10-31");
  assert.equal(t.sleepHours, 7, "die laengste Nacht, nicht das Nickerchen");
  assert.equal(t.sleepDetail.spo2Prozent, 96, "0.95 und 97 → 96; der Spotcheck am Nachmittag zaehlt nicht");
  assert.equal(t.sleepDetail.atmungProMin, 14.4);
  assert.equal(t.restingHr, 49, "der juengste Ruhepuls des Tages");
  assert.equal(t.hrv, 45);
  assert.equal(t.weightKg, 71.23);
  assert.equal(t.bodyFatPct, 14.2, "0.142 heisst 14.2 %");
  assert.equal(t.vo2max, 51.3);
  assert.equal(t.steps, 10234);
  assert.equal(t.activeKcal, 640);
  assert.equal(t.origin, "Samsung Health");
  assert.equal(hatWert(tage[0]), false, "ein leerer Tag hat keinen Wert");
  assert.equal(hatWert(t), true);
});

test("Tage: eine nicht vollstaendig gelesene Art bleibt leer — lieber nichts als ein halber Tag", () => {
  const b = batch({
    vollstaendig: { einheiten: true, naechte: false, messungen: true, tage: false },
    naechte: [{ id: "n", start: "2026-10-30T22:00:00Z", ende: "2026-10-31T05:00:00Z" }],
    messungen: [{ id: "r", art: "ruhepuls", zeit: "2026-10-31T06:00:00Z", wert: 50 }],
    tage: [{ datum: "2026-10-31", schritte: 5000 }],
  });
  const t = projiziereTage(b).find((x) => x.date === "2026-10-31");
  assert.equal(t.sleepHours, null);
  assert.equal(t.steps, null);
  assert.equal(t.restingHr, 50);
});

test("Direkt verbundener Anbieter: seine Datensaetze in Health Connect kommen nicht doppelt", () => {
  const verbunden = new Set(["garmin"]);
  assert.equal(direktVerbunden("com.garmin.android.apps.connectmobile", verbunden), "garmin");
  assert.equal(direktVerbunden("com.sec.android.app.shealth", verbunden), null);
  assert.equal(direktVerbunden("com.garmin.android.apps.connectmobile", new Set()), null, "nur wenn wirklich verbunden");
  const b = batch({
    naechte: [{ id: "g", herkunft: "com.garmin.android.apps.connectmobile", start: "2026-10-30T22:00:00Z", ende: "2026-10-31T05:00:00Z" }],
    messungen: [{ id: "r", art: "ruhepuls", herkunft: "com.garmin.android.apps.connectmobile", zeit: "2026-10-31T06:00:00Z", wert: 44 }],
  });
  const t = projiziereTage(b, verbunden).find((x) => x.date === "2026-10-31");
  assert.equal(t.sleepHours, null);
  assert.equal(t.restingHr, null);
  // Ohne Garmin-Verbindung zaehlen sie.
  const ohne = projiziereTage(b).find((x) => x.date === "2026-10-31");
  assert.equal(ohne.sleepHours, 7);
  assert.equal(ohne.restingHr, 44);
});

test("App-Namen: bekannte Pakete, umbenannte Hersteller, Unbekanntes so wie es ist", () => {
  assert.equal(appName("com.sec.android.app.shealth"), "Samsung Health");
  assert.equal(appName("com.huami.watch.hmwatchmanager"), "Zepp");
  assert.equal(appName("com.mi.health"), "Mi Fitness");
  assert.equal(appName("com.fitbit.FitbitMobile"), "Fitbit");
  assert.equal(appName("com.ouraring.oura"), "Oura");
  assert.equal(appName("com.example.neu"), "com.example.neu");
  assert.equal(appName(null), null);
});

test("Fenster: alle Tage einschliesslich, auch ueber den Monatswechsel", () => {
  assert.deepEqual(tageImFenster("2026-10-30", "2026-11-02"), ["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02"]);
  assert.deepEqual(tageImFenster("2026-10-31", "2026-10-31"), ["2026-10-31"]);
});

test("Polar schreibt Ruhepuls, VO2max und Gewicht aus den EINSTELLUNGEN — sie zaehlen nicht als Messung", async () => {
  const { istProfilwert } = await import("../lib/healthConnect/abbildung.ts");
  assert.equal(istProfilwert({ art: "ruhepuls", herkunft: "fi.polar.polarflow" }), true);
  assert.equal(istProfilwert({ art: "spo2", herkunft: "fi.polar.polarflow" }), false, "SpO2 misst Polar wirklich");
  assert.equal(istProfilwert({ art: "ruhepuls", herkunft: "com.sec.android.app.shealth" }), false);
  const b = batch({
    messungen: [
      { id: "p1", art: "ruhepuls", herkunft: "fi.polar.polarflow", zeit: "2026-10-31T06:00:00Z", wert: 60 },
      { id: "p2", art: "gewicht", herkunft: "fi.polar.polarflow", zeit: "2026-10-31T06:00:00Z", wert: 70 },
      { id: "s1", art: "ruhepuls", herkunft: "com.ouraring.oura", zeit: "2026-10-31T05:00:00Z", wert: 47 },
    ],
  });
  const t = projiziereTage(b).find((x) => x.date === "2026-10-31");
  assert.equal(t.restingHr, 47, "der gemessene Wert von Oura, nicht Polars Einstellung");
  assert.equal(t.weightKg, null);
});

test("Telefon-Schritte heissen 'Telefon' — alter und neuer Paketname", () => {
  assert.equal(appName("android"), "Telefon");
  assert.equal(appName("com.android.healthconnect.phone.3f9a"), "Telefon");
});
