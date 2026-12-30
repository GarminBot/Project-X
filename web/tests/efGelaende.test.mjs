// R-80 (Abschnitt 19.12): Tempo je Herzschlag und aerobe Drift nur aus flachen
// Einheiten.
//
// ── DER BEFUND ──────────────────────────────────────────────────────────────
// Am 24.09.2026 in Produktion gemessen (nur lesend): beim Trail-Athleten lagen
// huegelige lockere Laeufe (ab 25 Hm/km) 21 % unter den flachen. Der
// Oekonomie-Trend mischte beide und stand deshalb auf "fallend -18.7 %" — mit
// der Deutung "Ermuedung, Hitze oder Infekt", und derselbe Trend speist den
// Flaschenhals (6.4), RF-11 (Eisen) und die RED-S-Lage. Der Hoehenmeter-Aufbau
// aus Abschnitt 19 haette genau diesen Fehlalarm verstaerkt.
//
// Diese Tests halten fest:
//   1. Huegelige Einheiten auf Tempo-Basis fallen aus dem Trend — und die
//      Testdaten unterscheiden den Fehler: ohne Filter waere der Trend "fallend".
//   2. Watt-Einheiten bleiben drin, auch am Berg.
//   3. Unbekannte Hoehe zaehlt als flach.
//   4. Die Drift wird am Berg nicht bewertet, und der Coach liest warum.
//   5. Tage nach einer belastenden Abfahrt fallen aus dem Trend (R-74c).
//   6. Der Puls-Abgleich nach der Einheit (R-40) vergleicht nur flach mit flach.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FLACH_BIS_HM_PRO_KM,
  autonomBefundNachEinheit,
  berechneExecution,
  efReihe,
  efTrend,
  hmProKm,
  renderEfOhneTrend,
  zuHuegeligFuerTempo,
} from "../lib/execution.ts";

const tag = (i) => {
  const d = new Date(Date.UTC(2026, 5, 1) + i * 86_400_000);
  return d.toISOString().slice(0, 10);
};

// Mit Brustgurt: ohne geprueften Puls gibt es keinen EF (R-130, tests/pulsPruefung.test.mjs).
const GURT = { sensoren: ["Pulssensor"] };
// Flach: 10 km in 60 min bei Puls 150 → 0.001111 km/min je Schlag.
const flach = (i, extra = {}) => ({
  date: tag(i),
  type: "running",
  title: "Lockerer Lauf",
  durationMin: 60,
  distanceKm: 10,
  avgHr: 150,
  elevationGainM: 40,
  garminDetail: GURT,
  ...extra,
});
// Huegelig: gleicher Puls, 30 Hm/km, 72 min fuer 10 km → 16.7 % tieferer EF.
const huegel = (i, extra = {}) => flach(i, { durationMin: 72, elevationGainM: 300, title: "Trail locker", ...extra });

// Die FALSCHE Fassung (vor R-80): dieselbe Reihe, nur ohne Gelaende-Grenze.
function reiheOhneGrenze(einheiten) {
  return einheiten.map((a) => {
    const k = berechneExecution({ ...a, avgWatts: a.avgWatts ?? null, normalizedWatts: a.normalizedWatts ?? null, garminDetail: GURT }, null);
    return { date: a.date, sport: "run", efficiencyFactor: k.efficiencyFactor, efBasis: k.efBasis, lockereEinheit: true };
  });
}

test("R-80: Grenze und Rechnung", () => {
  assert.equal(FLACH_BIS_HM_PRO_KM, 10);
  assert.equal(hmProKm(300, 10), 30);
  assert.equal(hmProKm(null, 10), null);
  assert.equal(hmProKm(100, 0), null, "ohne Distanz keine Quote");
  assert.equal(zuHuegeligFuerTempo(99, 10), false, "9.9 Hm/km ist noch flach");
  assert.equal(zuHuegeligFuerTempo(100, 10), true, "ab 10 Hm/km huegelig");
  assert.equal(zuHuegeligFuerTempo(null, 10), false, "unbekannt zaehlt als flach");
});

test("R-80: huegelige Laeufe ziehen den Tempo-Trend nicht nach unten", () => {
  // Sechs flache Wochen, dann eine Mischung wie beim Trail-Aufbau.
  const einheiten = [
    ...[0, 7, 14, 21, 28, 35].map((i) => flach(i)),
    flach(42),
    huegel(45),
    flach(49),
    huegel(52),
    flach(56),
    huegel(59),
  ];
  const falsch = efTrend(reiheOhneGrenze(einheiten), "run");
  assert.equal(falsch.richtung, "fallend", `die Testdaten muessen den Fehler zeigen (ohne Grenze ${falsch.aenderungPct} %)`);

  const richtig = efTrend(efReihe(einheiten, null), "run");
  assert.equal(richtig.richtung, "stabil", `${richtig.aenderungPct} % — die Form hat sich nicht geaendert`);
  assert.equal(richtig.anzahl, 9, "nur die neun flachen Laeufe zaehlen");
});

test("R-80: Watt-Einheiten bleiben drin, auch am Berg", () => {
  const mitWatt = (e) => ({ ...e, avgWatts: 250, normalizedWatts: 255 });
  const einheiten = [0, 7, 14, 21, 28, 35, 42, 49].map((i) => mitWatt(huegel(i)));
  const reihe = efReihe(einheiten, null);
  assert.ok(reihe.every((e) => e.efBasis === "watt" && e.efficiencyFactor != null), "Watt kennen die Steigung");
  // Dieselben Einheiten ohne Watt fallen dagegen alle raus.
  const ohne = efReihe(einheiten, null, { ohneWatt: true });
  assert.ok(ohne.every((e) => e.efBasis === "tempo" && e.efficiencyFactor == null));
  assert.equal(efTrend(ohne, "run"), null, "keine huegelfreie Reihe, also kein Trend statt eines falschen");
});

test("R-80: unbekannte Hoehe zaehlt als flach, Garmins Detail als Rueckfall", () => {
  const ohneHoehe = flach(0, { elevationGainM: null });
  assert.notEqual(efReihe([ohneHoehe], null)[0].efficiencyFactor, null);
  // Nur Garmins Detail kennt die Hoehe: die Grenze greift trotzdem.
  const nurDetail = flach(0, { elevationGainM: null, durationMin: 72, garminDetail: { ...GURT, hoehenmeter: 320 } });
  assert.equal(efReihe([nurDetail], null)[0].efficiencyFactor, null);
});

test("R-80: die Drift wird am Berg nicht bewertet, und der Coach liest warum", () => {
  // Vier Runden, die zweite Haelfte deutlich langsamer bei gleichem Puls. Eine lange lockere Einheit:
  // kuerzer gibt es keine Drift (tests/drift.test.mjs).
  const runden = [
    { sekunden: 1500, paceMinProKm: 10.0, puls: 150 },
    { sekunden: 1500, paceMinProKm: 10.0, puls: 150 },
    { sekunden: 1500, paceMinProKm: 12.2, puls: 150 },
    { sekunden: 1500, paceMinProKm: 12.2, puls: 150 },
  ];
  const basis = { type: "running", title: "Longrun locker", durationMin: 100, distanceKm: 9, avgHr: 150, avgWatts: null, normalizedWatts: null, garminDetail: { ...GURT, runden } };
  const flachDrift = berechneExecution({ ...basis, hoehenmeter: 40 }, null);
  assert.ok(flachDrift.decouplingPct > 5, "flach: die Drift wird gemeldet");
  assert.ok(flachDrift.hinweise.some((h) => h.startsWith("Aerobe Drift ")));

  const amBerg = berechneExecution({ ...basis, hoehenmeter: 450 }, null);
  assert.equal(amBerg.decouplingPct, null, "am Berg keine Drift-Zahl");
  assert.ok(!amBerg.hinweise.some((h) => /meist Hitze|Ermüdung/.test(h)), "keine Deutung als Hitze oder Ermuedung");
  assert.ok(amBerg.hinweise.some((h) => /nicht bewertet/.test(h) && /50 Hm\/km/.test(h)), amBerg.hinweise.join(" | "));
});

test("R-80: leert das Gelaende die Reihe, sagt der Kontext es statt zu schweigen", () => {
  // Wie beim Trail-Athleten in Produktion: fast nur Bergläufe.
  const trail = [0, 7, 14, 21, 28, 35, 42, 49].map((i) => huegel(i)).concat([flach(52), flach(55)]);
  const reihe = efReihe(trail, null);
  const t = efTrend(reihe, "run");
  assert.equal(t, null, "zwei flache Laeufe sind kein Trend");
  const satz = renderEfOhneTrend(t, reihe);
  assert.match(satz, /zu wenig flache lockere Laeufe \(8 von 10 ab 10 Hm\/km\)/);
  assert.match(satz, /rechne keinen eigenen Trend/);

  // Gibt es einen Trend, oder fehlt das Gelaende als Grund, bleibt es still.
  const flachReihe = efReihe([0, 7, 14, 21, 28, 35].map((i) => flach(i)), null);
  assert.equal(renderEfOhneTrend(efTrend(flachReihe, "run"), flachReihe), "");
  const wenige = efReihe([0, 7, 14].map((i) => flach(i)), null);
  assert.equal(renderEfOhneTrend(efTrend(wenige, "run"), wenige), "", "drei Laeufe: kein Trend, aber nicht wegen des Gelaendes");
});

test("R-80: Tage nach einer belastenden Abfahrt fallen aus dem Trend (R-74c)", () => {
  const einheiten = [0, 7, 14, 21, 28, 35, 42, 49].map((i) => flach(i));
  const ohneTage = new Set([tag(42), tag(49)]);
  const reihe = efReihe(einheiten, null, { ohneTage });
  assert.equal(reihe.filter((e) => e.efficiencyFactor == null).length, 2);
  assert.deepEqual(
    reihe.filter((e) => e.efficiencyFactor == null).map((e) => e.date),
    [tag(42), tag(49)],
  );
});

test("R-80: ohne Vorgabe nimmt efReihe die Tage nach einer belastenden Abfahrt selbst aus", () => {
  // Gewohnte 200-250 m, dann 650 m am Tag 30 (ueber 300 m und neue Spitze):
  // die Laeufe an den Tagen 31-33 fallen raus, der an Tag 34 nicht.
  const einheiten = [
    flach(0, { elevationLossM: 200 }),
    flach(10, { elevationLossM: 250 }),
    flach(20, { elevationLossM: 230 }),
    flach(30, { elevationLossM: 650, elevationGainM: 80 }),
    flach(31),
    flach(33),
    flach(34),
  ];
  const reihe = efReihe(einheiten, null);
  const raus = reihe.filter((e) => e.ausgeschlossen === "nachAbfahrt").map((e) => e.date);
  assert.deepEqual(raus, [tag(31), tag(33)]);
  assert.notEqual(reihe.find((e) => e.date === tag(34)).efficiencyFactor, null);
});

test("R-80: der Puls-Abgleich nach der Einheit vergleicht nur flach mit flach", async (t) => {
  // Bisher: acht flache Laeufe (EF 0.001111) und vier huegelige (EF 0.000926).
  const bisher = [
    ...[1, 3, 5, 7, 9, 11, 13, 15].map((i) => flach(40 - i)),
    ...[2, 4, 6, 8].map((i) => huegel(40 - i)),
  ].sort((a, b) => b.date.localeCompare(a.date));

  await t.test("eine huegelige Einheit wird gar nicht bewertet", () => {
    // Am Berg, bei gleichem Puls deutlich langsamer: frueher "Puls erhoeht".
    const befund = autonomBefundNachEinheit({ einheit: huegel(40, { durationMin: 80 }), bisher, settings: null });
    assert.equal(befund, null);
  });

  await t.test("ein flacher Lauf gegen die flache Grundlage, nicht gegen die Mischung", () => {
    // 9 % langsamer als der flache Schnitt: gegen flach auffaellig (>= 8 %),
    // gegen den Mischschnitt nicht — so unterscheidet der Fall den Fehler.
    const langsamer = flach(40, { durationMin: 66 });
    const befund = autonomBefundNachEinheit({ einheit: langsamer, bisher, settings: null });
    assert.ok(befund, "gegen die flache Grundlage auffaellig");
    assert.equal(befund.richtung, "puls-erhoeht");

    // Gegenrechnung mit der Mischgrundlage: dort waere es unauffaellig.
    const mischSchnitt = reiheOhneGrenze(bisher).reduce((s, e) => s + e.efficiencyFactor, 0) / bisher.length;
    const ef = berechneExecution({ ...langsamer, avgWatts: null, normalizedWatts: null }, null).efficiencyFactor;
    assert.ok(Math.abs((ef - mischSchnitt) / mischSchnitt) * 100 < 8, "mit der Mischgrundlage waere der Fall unauffaellig");
  });
});
