// 16.4.1 bis 16.4.3 (Fassung v5) — MX ist keine Zonen-Sportart.
//
// Das Referenzdokument beschreibt hier einen BESTAETIGTEN Fehlerfall unserer
// Engine: sie stufte eine MX-Einheit auf "Z1/Z2 – ganz submaximal, lockeres
// Warmfahren" herunter und liess gleichzeitig ein volles Rad-Z1 unangetastet.
// Beides ist verkehrt — es gibt keine lockere MX-Einheit, und das Rad ist die
// Ergaenzung, die zuerst faellt (R-42).
import { test } from "node:test";
import assert from "node:assert/strict";
import { MX_MOTOS, MX_RENNEN_AUFSCHLAG, MX_STANDARD_RPE, istMxEinheit, istMxRennen, mxDowngrade } from "../lib/mx.ts";
import { gateText } from "../lib/gating.ts";
import { activityLoad } from "../lib/trainingLoad.ts";

test("MX-Einheiten werden erkannt, die Rad-Grundlage NICHT", async (t) => {
  await t.test("Streckenzeit", () => {
    for (const s of ["Motocross", "MX-Training", "Fahrtechnik", "3 Motos", "Enduro-Runde", "Supercross"]) {
      assert.equal(istMxEinheit(s), true, s);
    }
  });

  await t.test("die Rad-/Lauf-Grundlage desselben Athleten ist KEINE MX-Einheit", () => {
    // Genau die Unterscheidung, an der 16.4 und 9.3 haengen: fuer die
    // Grundlage gilt das Zonenmodell und die Powermeter-Prioritaet normal.
    for (const s of ["Grundlage Rad 90 Min", "Longrun", "Kraft", "Schwelle 4x8", "Radausfahrt"]) {
      assert.equal(istMxEinheit(s), false, s);
    }
  });

  await t.test("ein Rennen wird vom Training unterschieden", () => {
    assert.equal(istMxRennen("MX-Rennen Wohlen"), true);
    assert.equal(istMxRennen("Motocross Meisterschaft"), true);
    assert.equal(istMxRennen("MX-Training"), false);
    // Ein Laufwettkampf ist kein MX-Rennen.
    assert.equal(istMxRennen("10-km-Rennen"), false);
  });
});

test("R-47: die Downgrade-Leiter, in der richtigen Reihenfolge", async (t) => {
  await t.test("Stufe 1 — zuerst die Ergaenzung streichen (R-42)", () => {
    const d = mxDowngrade("eine", true);
    assert.equal(d.art, "support-streichen");
    assert.match(d.text, /Rad-\/Lauf-Ergaenzung/);
  });

  await t.test("ohne Ergaenzung im Plan: Motos reduzieren statt Intensitaet druecken", () => {
    const d = mxDowngrade("eine", false);
    assert.equal(d.art, "motos-reduzieren");
    assert.match(d.text, /Intensitaet der einzelnen Moto bleibt/);
  });

  await t.test("Stufe 2 ohne Ergaenzung: deutlich weniger Motos", () => {
    const d = mxDowngrade("zwei", false);
    assert.equal(d.art, "motos-reduzieren");
    assert.match(d.text, new RegExp(String(MX_MOTOS.min - 1)));
  });

  await t.test("Ruhetag heisst Tag aussetzen — nicht 'lockeres MX'", () => {
    const d = mxDowngrade("ruhetag", true);
    assert.equal(d.art, "tag-aussetzen");
    assert.match(d.text, /Eine 'lockere' MX-Einheit gibt es nicht/);
  });

  await t.test("KEINE der Stufen erzeugt eine Zonen-Angabe", () => {
    for (const s of ["eine", "zwei", "ruhetag"]) {
      for (const sup of [true, false]) {
        assert.doesNotMatch(mxDowngrade(s, sup).text, /Z1|Z2|submaximal|Intensitaetsstufe/);
      }
    }
  });
});

test("gateText uebersetzt die generische Matrix fuer MX", async (t) => {
  const runter = { art: "eine-stufe-runter", grund: "Stress 8/10", regel: "R-15" };

  await t.test("MIT MX-Kontext: keine Intensitaetsstufe, sondern die Leiter", () => {
    const t1 = gateText(runter, { istMx: true, hatSupport: true });
    assert.match(t1, /Rad-\/Lauf-Ergaenzung/);
    assert.match(t1, /R-47/);
    assert.doesNotMatch(t1, /Intensitaetsstufe/);
  });

  await t.test("OHNE MX-Kontext bleibt alles wie bisher (Regression)", () => {
    assert.equal(gateText(runter), "eine Intensitaetsstufe runter (Stress 8/10) [R-15]");
    assert.equal(gateText(runter, { istMx: false, hatSupport: true }), "eine Intensitaetsstufe runter (Stress 8/10) [R-15]");
  });

  await t.test("eine Volumen-Wirkung bleibt auch bei MX eine Volumen-Wirkung", () => {
    // -10 % Umfang ist bei MX umsetzbar (eine Moto kuerzer) — nur die
    // INTENSITAETS-Stufen sind das Problem.
    const v = { art: "volumen", prozent: -10, grund: "Stress 5/10", regel: "R-15" };
    assert.match(gateText(v, { istMx: true, hatSupport: false }), /Volumen -10 %/);
  });

  await t.test("unveraendert bleibt leer", () => {
    assert.equal(gateText({ art: "unveraendert" }, { istMx: true, hatSupport: true }), "");
  });
});

test("R-44/R-49: bei MX fuehrt RPE, und ein Rennen wiegt mehr", async (t) => {
  const settings = { lthrRun: 170, lthrRide: 160 };
  // 60 Min, Puls 165 (nahe Schwelle) — aber RPE nur 5.
  const basis = { date: "2026-08-17", durationMin: 60, avgHr: 165 };

  await t.test("mit RPE gewinnt RPE, nicht der verzerrte Puls", () => {
    const mx = activityLoad({ ...basis, type: "Motocross", rpe: 5 }, settings);
    const lauf = activityLoad({ ...basis, type: "Lauf", rpe: 5 }, settings);
    // Der Lauf rechnet ueber den Puls (165/170 ≈ 0.97), MX ueber RPE (5/7 ≈ 0.71).
    assert.ok(mx < lauf, `MX ${mx} sollte unter Lauf ${lauf} liegen`);
    assert.ok(Math.abs(mx - 60 / 60 * (5 / 7) ** 2 * 100) < 0.01);
  });

  await t.test("ein Rennen bekommt den Aufschlag", () => {
    const training = activityLoad({ ...basis, type: "MX-Training", rpe: 8 }, settings);
    const rennen = activityLoad({ ...basis, type: "MX-Rennen", rpe: 8 }, settings);
    assert.ok(Math.abs(rennen / training - (1 + MX_RENNEN_AUFSCHLAG)) < 1e-9, `${rennen} vs ${training}`);
  });

  await t.test("OHNE RPE gilt der Standardwert — nie der Puls, nie eine Pauschale", () => {
    // Bis zum 14.11.2026 fiel MX hier auf den Puls zurueck ("ohne RPE gibt es nichts
    // Besseres"). Die Trainingsgrundlagen sagen seither ausdruecklich: MX nie ueber
    // Puls oder Dauer, ohne Angabe ein konservativ hoher Standardwert, bis der Athlet
    // seine nennt (tests/lastmethode.test.mjs).
    const mx = activityLoad({ ...basis, type: "Motocross", rpe: null }, settings);
    const lauf = activityLoad({ ...basis, type: "Lauf", rpe: null }, settings);
    assert.ok(Math.abs(mx - (60 / 60) * (MX_STANDARD_RPE / 7) ** 2 * 100) < 0.01, `${mx}`);
    assert.notEqual(Math.round(mx), Math.round(lauf), "der Puls fuehrt bei MX nicht");
    // Ein anderer Puls aendert an der MX-Last nichts.
    assert.equal(activityLoad({ ...basis, avgHr: 120, type: "Motocross", rpe: null }, settings), mx);
  });

  await t.test("die Rad-Grundlage eines MX-Athleten rechnet unveraendert (Regression)", () => {
    const rad = activityLoad({ ...basis, type: "Radfahrt", title: "Grundlage", rpe: 5 }, settings);
    // Puls 165 gegen lthrRide 160 — ueber dem Schwellenwert, also > 100.
    assert.ok(rad > 100, `${rad}`);
  });
});
