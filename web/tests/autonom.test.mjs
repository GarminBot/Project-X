// R-40 / Abschnitt 5.7.2 — Autonomic-Konsistenz-Check, und Abschnitt 5.13
// (Geraete-VO2max gegen den eigenen EF-Trend).
//
// Der Kern von 5.7.2: BEIDE Richtungen zaehlen. Ein erhoehter Puls bei
// gleichem Tempo ist der haeufigere Overreaching-Marker, ein UNTERDRUECKTER
// bei gleichzeitig schlechten Morgenwerten die seltenere autonome
// Dysregulation. Bisher konnte die Engine nur die erste Richtung ueberhaupt
// benennen, und beides lief unverbunden neben dem Morgensignal her.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  autonomKonsistenz,
  AUTONOM_ABWEICHUNG_PCT,
  AUTONOM_WIEDERHOLUNG,
  efBaseline,
  vo2VsEfDivergenz,
} from "../lib/execution.ts";

const morgenAuffaellig = { hrvUnterBaseline: true, rhrUeberBaseline: true };
const basis = { wert: 0.1, basis: "tempo" };

test("R-40: BEIDE Bedingungen muessen zusammenkommen", async (t) => {
  await t.test("nur HRV tief reicht nicht", () => {
    assert.equal(
      autonomKonsistenz({ hrvUnterBaseline: true, rhrUeberBaseline: false, ef: 0.08, efBasis: "tempo", baseline: basis }),
      null,
    );
  });

  await t.test("nur Ruhepuls hoch reicht nicht", () => {
    assert.equal(
      autonomKonsistenz({ hrvUnterBaseline: false, rhrUeberBaseline: true, ef: 0.08, efBasis: "tempo", baseline: basis }),
      null,
    );
  });

  await t.test("auffaelliger Morgen, aber unauffaellige Einheit — nichts", () => {
    // 3 % Abweichung liegt im Rauschen von Wetter, Untergrund und Tagesform.
    assert.equal(autonomKonsistenz({ ...morgenAuffaellig, ef: 0.103, efBasis: "tempo", baseline: basis }), null);
  });

  await t.test("ohne Vergleichsgrundlage wird NICHT geraten", () => {
    assert.equal(autonomKonsistenz({ ...morgenAuffaellig, ef: 0.08, efBasis: "tempo", baseline: null }), null);
  });

  await t.test("Watt-EF gegen Tempo-Baseline waere eine Zahl ohne Bedeutung", () => {
    assert.equal(
      autonomKonsistenz({ ...morgenAuffaellig, ef: 0.08, efBasis: "watt", baseline: { wert: 0.1, basis: "tempo" } }),
      null,
    );
  });
});

test("R-40: beide Richtungen werden erkannt", async (t) => {
  await t.test("EF gefallen = Puls erhoeht bei gleichem Tempo (der haeufigere Fall)", () => {
    const b = autonomKonsistenz({ ...morgenAuffaellig, ef: 0.088, efBasis: "tempo", baseline: basis });
    assert.equal(b.richtung, "puls-erhoeht");
    assert.match(b.text, /hoeher als sonst/);
  });

  await t.test("EF gestiegen = Puls unterdrueckt (die seltenere Dysregulation)", () => {
    const b = autonomKonsistenz({ ...morgenAuffaellig, ef: 0.112, efBasis: "tempo", baseline: basis });
    assert.equal(b.richtung, "puls-unterdrueckt");
    assert.match(b.text, /tiefer als sonst/);
  });

  await t.test("die Schwelle selbst liegt bei 8 %", () => {
    const knappDrunter = autonomKonsistenz({
      ...morgenAuffaellig,
      ef: 0.1 * (1 - (AUTONOM_ABWEICHUNG_PCT - 1) / 100),
      efBasis: "tempo",
      baseline: basis,
    });
    assert.equal(knappDrunter, null);
  });
});

test("Sprachregel: vorsichtig beim Einzeltag, bestimmter bei Wiederholung", async (t) => {
  await t.test('ein einzelner Tag sagt "spricht fuer", nicht "ist"', () => {
    const b = autonomKonsistenz({ ...morgenAuffaellig, ef: 0.088, efBasis: "tempo", baseline: basis });
    assert.equal(b.wiederholt, false);
    assert.match(b.text, /VORSICHTIG/);
    assert.match(b.text, /spricht fuer/);
    assert.match(b.text, /kein Muster/);
    // Das Dokument verbietet diese Formulierungen ausdruecklich.
    assert.doesNotMatch(b.text, /Sparmodus|kein Zufall/i);
  });

  await t.test("ab der dritten Einheit in Folge darf es bestimmter werden (12.2)", () => {
    const b = autonomKonsistenz({
      ...morgenAuffaellig,
      ef: 0.088,
      efBasis: "tempo",
      baseline: basis,
      wiederholungen: AUTONOM_WIEDERHOLUNG,
    });
    assert.equal(b.wiederholt, true);
    assert.match(b.text, /bestimmter/);
    // Auch dann bleibt es eine Beobachtung, keine Diagnose.
    assert.match(b.text, /nicht als Diagnose/);
  });
});

test("efBaseline: die Vergleichsgrundlage", async (t) => {
  const reihe = (n, wert = 0.1) =>
    Array.from({ length: n }, (_, i) => ({
      date: `2026-08-${String(i + 1).padStart(2, "0")}`,
      efficiencyFactor: wert,
      efBasis: "tempo",
      lockereEinheit: true,
    }));

  await t.test("unter fuenf Einheiten gibt es keinen Schnitt", () => {
    assert.equal(efBaseline(reihe(4)), null);
  });

  await t.test("fuenf reichen", () => {
    const b = efBaseline(reihe(5));
    assert.equal(b.anzahl, 5);
    assert.equal(b.basis, "tempo");
  });

  await t.test("die zu bewertende Einheit zieht ihre eigene Grundlage NICHT mit", () => {
    const mitAusreisser = [...reihe(5), { date: "2026-08-20", efficiencyFactor: 1, efBasis: "tempo", lockereEinheit: true }];
    const b = efBaseline(mitAusreisser, "2026-08-20");
    assert.equal(b.anzahl, 5);
    assert.equal(Math.round(b.wert * 1000) / 1000, 0.1);
  });

  await t.test("harte Einheiten zaehlen nicht", () => {
    const gemischt = reihe(5).map((e, i) => (i < 2 ? { ...e, lockereEinheit: false } : e));
    assert.equal(efBaseline(gemischt), null);
  });
});

test("5.13: Geraete-VO2max gegen den eigenen EF-Trend", async (t) => {
  const ef = (richtung, aenderungPct) => ({ richtung, aenderungPct, basis: "tempo", anzahl: 8 });
  // Neueste zuerst, so wie die Schnappschuesse aus der Datenbank kommen.
  const steigend = [54, 54, 53, 51, 51, 50];
  const fallend = [50, 51, 51, 53, 54, 54];

  await t.test("gleiche Richtung ist kein Hinweis", () => {
    assert.equal(vo2VsEfDivergenz(steigend, ef("steigend", 6)), null);
  });

  await t.test("gegenlaeufig ist ein Pruefhinweis", () => {
    const txt = vo2VsEfDivergenz(steigend, ef("fallend", -7), "Laufen");
    assert.match(txt, /Pruefhinweis \(5\.13\) fuer Laufen/);
    assert.match(txt, /Test/);
    // KEINE Quellenwertung — das verbietet der Abschnitt ausdruecklich.
    assert.match(txt, /keine der\s+beiden Zahlen ist damit falsch/);
  });

  await t.test("auch andersherum", () => {
    assert.match(vo2VsEfDivergenz(fallend, ef("steigend", 6)), /runter/);
  });

  await t.test("stabiler EF-Trend loest nichts aus", () => {
    assert.equal(vo2VsEfDivergenz(steigend, ef("stabil", 1)), null);
  });

  await t.test("stabiler VO2max loest nichts aus", () => {
    assert.equal(vo2VsEfDivergenz([51, 51, 51, 51, 51, 51], ef("fallend", -7)), null);
  });

  await t.test("zu wenige Messpunkte ergeben keinen Trend", () => {
    assert.equal(vo2VsEfDivergenz([54, 53, 51], ef("fallend", -7)), null);
  });

  await t.test("Luecken in der Reihe stoeren nicht", () => {
    assert.match(vo2VsEfDivergenz([54, null, 54, 53, undefined, 51, 51, 50], ef("fallend", -7)), /Pruefhinweis/);
  });
});
