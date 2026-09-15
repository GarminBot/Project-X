// COROS-Lesepfad (lib/coros.ts), rein und ohne Netz.
//
// Die Einheiten-Fallen der Referenz V2.1.1 sind genau die Stellen, an denen
// ein Fehler still bleibt: avgSpeed ist eine PACE in s/km, Kalorien kommen in
// Kleinkalorien, Zeitzonen in Viertelstunden, Abfragen hoechstens 30 Tage
// breit und 90 Tage zurueck. Jede dieser Regeln hat hier einen Fall — und
// wo die Referenz ein Beispiel liefert, ist es der Fall.
import test from "node:test";
import assert from "node:assert/strict";
import {
  COROS_FENSTER_TAGE,
  COROS_MAX_RUECKBLICK_TAGE,
  corosDatum,
  corosFehler,
  corosFenster,
  corosOrtszeit,
  corosSportart,
  kcalAusCoros,
  leseCorosEinheit,
  leseCorosTag,
} from "../lib/coros.ts";

// ── Einheiten ───────────────────────────────────────────────────────────────

test("eine Einheit aus der Listenform: Pace aus Distanz und Dauer, Kalorien geteilt, Ortszeit aus der Zone", () => {
  // 2026-09-14 22:30 UTC bei UTC+8 (32 Viertelstunden) ist der 15.09., 06:30 Ortszeit.
  const start = Date.UTC(2026, 8, 14, 22, 30, 0) / 1000;
  const a = leseCorosEinheit(
    {
      labelId: "4181e7a4",
      mode: 8,
      subMode: 1,
      deviceName: "APEX 2 Pro",
      distance: 10000,
      calorie: 500_000,
      avgSpeed: 999, // Pace in s/km — DARF nicht gewinnen, weil Distanz und Dauer da sind
      avgFrequency: 172,
      startTime: start,
      endTime: start + 3000,
      startTimezone: 32,
      endTimezone: 32,
      duration: 3000,
      fitUrl: "https://ossmedia.coros.com/x.fit",
    },
    "Europe/Zurich",
  );
  assert.ok(a);
  assert.equal(a.externalId, "4181e7a4");
  assert.equal(a.date, "2026-09-15");
  assert.equal(a.startedAt, "2026-09-15 06:30:00");
  assert.equal(a.type, "Lauf");
  assert.equal(a.title, "Lauf (APEX 2 Pro)");
  assert.equal(a.distanceKm, 10);
  assert.equal(a.durationMin, 50);
  assert.equal(a.avgPaceMinPerKm, 5);
  assert.equal(a.calories, 500);
  assert.equal(a.avgHr, null, "die Liste traegt keinen Puls");
  assert.equal(a.cadence, 172);
  assert.equal(a.source, "Coros");
  assert.equal(a.fitUrl, "https://ossmedia.coros.com/x.fit");
});

test("avgSpeed ist eine PACE (s/km) und nur der Rueckfall ohne Distanz", () => {
  const a = leseCorosEinheit({ labelId: "x", mode: 8, startTime: 1_800_000_000, avgSpeed: 300 }, null);
  assert.equal(a.distanceKm, 0);
  assert.equal(a.avgPaceMinPerKm, 5, "300 s/km sind 5:00 min/km — keine 300 km/h");
});

test("ohne Zone gilt die des Athleten; eine negative Zone rechnet zurueck", () => {
  // 2026-09-15 02:00 UTC: in Zuerich (Sommerzeit) 04:00 am 15., bei UTC-5 21:00 am 14.
  const start = Date.UTC(2026, 8, 15, 2, 0, 0) / 1000;
  const zh = corosOrtszeit(start, null, "Europe/Zurich");
  assert.deepEqual(zh, { iso: "2026-09-15", hh: "04", mm: "00" });
  const west = corosOrtszeit(start, -20, "Europe/Zurich");
  assert.deepEqual(west, { iso: "2026-09-14", hh: "21", mm: "00" });
  // Eine unplausible Zone (mehr als 15 Stunden) wird verworfen.
  assert.equal(corosOrtszeit(start, 99, "Europe/Zurich").iso, "2026-09-15");
});

test("unbrauchbare Eintraege ergeben null statt einer Zeile", () => {
  assert.equal(leseCorosEinheit(null, null), null);
  assert.equal(leseCorosEinheit({ mode: 8, startTime: 1_800_000_000 }, null), null, "ohne labelId");
  assert.equal(leseCorosEinheit({ labelId: "x", mode: 8 }, null), null, "ohne startTime");
});

// ── Kalorien ────────────────────────────────────────────────────────────────

test("kcalAusCoros: das Triathlon-Beispiel der Referenz und die Plausibilitaetsgrenzen", () => {
  // Referenz: 748 m Schwimmen in 15 Min = 117'738 "calorie" -> 118 kcal.
  assert.equal(kcalAusCoros(117_738, 15), 118);
  // 19.9 km Rad in 46 Min = 391'220 -> 391 kcal.
  assert.equal(kcalAusCoros(391_220, 46), 391);
  // Kommt der Wert schon in kcal, bleibt er.
  assert.equal(kcalAusCoros(500, 50), 500);
  // Passt keins in 1-40 kcal/min, gibt es keinen Wert — kein Zehntausendfaches.
  assert.equal(kcalAusCoros(5, 50), null);
  assert.equal(kcalAusCoros(0, 50), null);
  assert.equal(kcalAusCoros(null, 50), null);
  // Tagessummen ohne Minuten: ab 20'000 sind es Kleinkalorien.
  assert.equal(kcalAusCoros(2_500_000), 2500);
  assert.equal(kcalAusCoros(2500), 2500);
});

// ── Sportarten ──────────────────────────────────────────────────────────────

test("mode/subMode -> Sportart: Familien passen zu Strava, E-Bike bleibt eigen, Unbekanntes faellt sichtbar", () => {
  assert.deepEqual(corosSportart(8, 2), { type: "Lauf", label: "Laufband" });
  assert.deepEqual(corosSportart(15, null), { type: "Lauf", label: "Trailrun" });
  assert.deepEqual(corosSportart(20, null), { type: "Lauf", label: "Bahnlauf" });
  assert.deepEqual(corosSportart(9, 1), { type: "Rad", label: "Rad" });
  assert.deepEqual(corosSportart(9, 3), { type: "E-Bike", label: "E-Bike" });
  assert.deepEqual(corosSportart(9, 6), { type: "Rad", label: "Gravel" });
  assert.deepEqual(corosSportart(10, 2), { type: "Schwimmen", label: "Schwimmen" });
  assert.deepEqual(corosSportart(13, 1), { type: "Triathlon", label: "Triathlon" });
  assert.deepEqual(corosSportart(23, 2), { type: "Krafttraining", label: "Krafttraining" });
  assert.deepEqual(corosSportart(77, null), { type: "Sonstiges", label: "Training" });
  assert.deepEqual(corosSportart(null, null), { type: "Sonstiges", label: "Training" });
});

// ── Fenster ─────────────────────────────────────────────────────────────────

test("corosFenster: hoechstens 30 Tage je Fenster, lueckenlos, nie weiter als 90 Tage zurueck", () => {
  assert.equal(COROS_FENSTER_TAGE, 30);
  assert.equal(COROS_MAX_RUECKBLICK_TAGE, 90);

  const f = corosFenster("2026-06-17", "2026-09-15"); // 91 Tage inklusive -> gedeckelt auf 90 zurueck
  assert.equal(f[0].start, "2026-06-17", "90 Tage vor dem 15.09. ist der 17.06.");
  assert.equal(f[f.length - 1].end, "2026-09-15");
  for (let i = 1; i < f.length; i++) {
    const vorher = new Date(f[i - 1].end + "T00:00:00Z");
    vorher.setUTCDate(vorher.getUTCDate() + 1);
    assert.equal(f[i].start, vorher.toISOString().slice(0, 10), "Fenster stossen aneinander");
  }
  for (const w of f) {
    const tage = (Date.parse(w.end) - Date.parse(w.start)) / 86_400_000 + 1;
    assert.ok(tage <= 30 && tage >= 1, `Fenster ${w.start}..${w.end} hat ${tage} Tage`);
  }

  // Aelter als 90 Tage wird abgeschnitten, nicht angefragt.
  const alt = corosFenster("2026-01-01", "2026-09-15");
  assert.equal(alt[0].start, "2026-06-17");

  // Genau 30 Tage: ein Fenster. 31: zwei.
  assert.equal(corosFenster("2026-08-17", "2026-09-15").length, 1);
  assert.equal(corosFenster("2026-08-16", "2026-09-15").length, 2);
  assert.deepEqual(corosFenster("2026-09-15", "2026-09-15"), [{ start: "2026-09-15", end: "2026-09-15" }]);
  assert.equal(corosDatum("2026-09-15"), "20260915");
});

// ── Tagesdaten ──────────────────────────────────────────────────────────────

test("leseCorosTag: das Beispiel der Referenz — Schlafdauer aus Ortszeiten, Ruhepuls als Geraetewert, HRV, Schritte", () => {
  const aufrufe = [];
  const ortszeitZuDate = (lokal, zone) => {
    aufrufe.push([lokal, zone]);
    return new Date("2020-06-15T04:27:00Z");
  };
  const t = leseCorosTag(
    {
      happenDay: 20200615,
      sleepStartTime: "2020-06-14 22:00:01",
      sleepEndTime: "2020-06-15 06:27:33",
      calorie: 2_300_000,
      step: 12345,
      rhr: 51,
      hrvList: [{ hrv: 55, timestamp: 1592200000, hr: 52 }],
      ppgHrv: 58,
      sleepAvgHr: 49,
    },
    "Europe/Zurich",
    ortszeitZuDate,
  );
  assert.ok(t);
  assert.equal(t.date, "2020-06-15");
  assert.equal(t.sleepHours, 8.5, "8 h 27 min 32 s -> 8.5");
  assert.equal(t.restingHr, 51);
  assert.equal(t.restingHrMethod, "device");
  assert.equal(t.hrv, 58, "ppgHrv ist die naechtliche HRV, nicht ein Einzelwert der Liste");
  assert.equal(t.steps, 12345);
  assert.ok(t.sleepEndAt instanceof Date);
  assert.deepEqual(aufrufe, [["2020-06-15T06:27", "Europe/Zurich"]], "das Nachtende wird in der Zone des Athleten gelesen");
});

test("leseCorosTag: fehlender Ruhepuls heisst KEINE Methode; unplausible Nacht heisst keine Dauer", () => {
  const t = leseCorosTag({ happenDay: "20260915", step: 0 }, "Europe/Zurich", () => null);
  assert.equal(t.restingHr, null);
  assert.equal(t.restingHrMethod, null);
  assert.equal(t.sleepHours, null);
  assert.equal(t.sleepEndAt, null);
  assert.equal(t.steps, 0);
  const verkehrt = leseCorosTag(
    { happenDay: "20260915", sleepStartTime: "2026-09-15 08:00:00", sleepEndTime: "2026-09-15 06:00:00" },
    "Europe/Zurich",
    () => new Date(),
  );
  assert.equal(verkehrt.sleepHours, null);
  assert.equal(verkehrt.sleepEndAt, null, "ohne Dauer auch kein Nachtende — sonst wuerde die Aufwach-Erkennung feuern");
  assert.equal(leseCorosTag({ happenDay: "gestern" }, "Europe/Zurich", () => null), null);
});

// ── Fehlercodes ─────────────────────────────────────────────────────────────

test("COROS-Ergebniscodes werden zu Klartext mit dem richtigen Status", () => {
  assert.equal(corosFehler("5006", null).status, 401);
  assert.match(corosFehler("5006", null).message, /neu verbinden/);
  const p = corosFehler("30009", null);
  assert.equal(p.status, 403);
  assert.match(p.message, /Partnerportal/);
  assert.match(corosFehler("5028", "the data push failed").message, /5028: the data push failed/);
});
