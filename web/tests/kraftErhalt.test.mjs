// R-66: der Kraft-Slot faellt im Taper nicht auf null.
// R-68: unter muskuloskelettalem Injury-Flag wird Kraft nicht gestrichen.

import test from "node:test";
import assert from "node:assert/strict";

import { rolleZuSessionTyp } from "../lib/skeleton.ts";
import { gateFuerEinheit, gateText } from "../lib/gating.ts";

test("R-66: Athletik bleibt im Taper Kraft — vorher wurde sie zu z1z2", () => {
  // 8.5: "in der Wettkampfphase wird der Kraft-Slot NIE auf null gesetzt,
  // sondern auf die 1x/Woche-Erhaltungsdosis". Der Taper senkt den Umfang
  // (Saetze halbieren, Gewichte halten), nicht die Einheit.
  assert.equal(rolleZuSessionTyp("athletik", { blockwoche: false, taper: true }), "kraft");
  assert.equal(rolleZuSessionTyp("athletik", { blockwoche: false, taper: false }), "kraft");
  // Die uebrigen Rollen sind unveraendert.
  assert.equal(rolleZuSessionTyp("schluessel", { blockwoche: true, taper: false }), "hit");
  assert.equal(rolleZuSessionTyp("schluessel", { blockwoche: false, taper: true }), "schwelle");
  assert.equal(rolleZuSessionTyp("grundlage", { blockwoche: false, taper: true }), "z1z2");
});

const ruhig = { richtung: "stabil", aktuell: -10 };

test("R-68: Kraft unter muskuloskelettalem Injury-Flag — Praevention erhoehen, nicht streichen", async (t) => {
  const basis = {
    typ: "kraft",
    stress: null,
    returnToTraining: false,
    nfor: false,
    erholungssignale: false,
    hrvZweiTageTief: false,
    trend: ruhig,
    phase: "aufbau",
  };

  await t.test("mit Flag: eigene Wirkung, Regel R-68, im Text", () => {
    const w = gateFuerEinheit({ ...basis, mskFlag: true });
    assert.equal(w.art, "praevention-erhoehen");
    assert.equal(w.regel, "R-68");
    const text = gateText(w);
    assert.match(text, /BEHALTEN/);
    assert.match(text, /Nordic Hamstring/);
    assert.match(text, /R-68/);
  });

  await t.test("das Flag schlaegt sogar NFOR fuer die Krafteinheit — Kraft ist Teil der Loesung", () => {
    const w = gateFuerEinheit({ ...basis, mskFlag: true, nfor: true });
    assert.equal(w.art, "praevention-erhoehen");
  });

  await t.test("aber NICHT die Krankheit: ein Infekt schlaegt alles", () => {
    const w = gateFuerEinheit({ ...basis, mskFlag: true, krankheit: "unterhalb" });
    assert.equal(w.art, "ruhetag-anbieten");
    assert.equal(w.regel, "R-07");
  });

  await t.test("ohne Flag: Regression, die Kraft wird wie bisher gegatet", () => {
    assert.equal(gateFuerEinheit({ ...basis }).art, "unveraendert");
    assert.equal(gateFuerEinheit({ ...basis, stress: 8 }).art, "eine-stufe-runter");
    assert.equal(gateFuerEinheit({ ...basis, nfor: true }).art, "ruhetag-anbieten");
  });

  await t.test("das Flag wirkt NUR auf Kraft — HIT bleibt unter NFOR ein Ruhetag-Angebot", () => {
    assert.equal(gateFuerEinheit({ ...basis, typ: "hit", mskFlag: true, nfor: true }).art, "ruhetag-anbieten");
    assert.equal(gateFuerEinheit({ ...basis, typ: "z1z2", mskFlag: true }).art, "unveraendert");
  });
});
