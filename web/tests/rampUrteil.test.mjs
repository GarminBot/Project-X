// R-05: baut er zu schnell auf?
//
// Die Ramp Rate stand im Coach-Kontext bisher nur als nackte Zahl ("Ramp
// 8.2/Woche"). Das Urteil dazu lag als zwei Konstanten in lib/zyklus.ts —
// CTL_RAMP_NACHHALTIG und CTL_RAMP_MAX — und wurde von keiner Zeile gelesen.
// Das Modell musste die Einordnung also selbst herleiten; genau die Sorte
// stiller Voraussetzung, an der dieses Projekt sich schon einmal verbrannt hat
// (Form -58, die Zahl stand im Kontext, die Folge blieb aus).
import { test } from "node:test";
import assert from "node:assert/strict";
import { CTL_RAMP_MAX, CTL_RAMP_NACHHALTIG, rampUrteil } from "../lib/zyklus.ts";

test("Ramp-Urteil", async (t) => {
  await t.test("im Normalfall schweigt es — und kostet damit nichts", () => {
    for (const r of [null, undefined, 0, 1.5, 3, CTL_RAMP_NACHHALTIG]) {
      assert.equal(rampUrteil(r), null, `bei ${r} darf nichts stehen`);
    }
  });

  await t.test("ein negativer Aufbau (Abbau) ist kein Warnfall", () => {
    assert.equal(rampUrteil(-3), null);
  });

  await t.test("zwischen den Schwellen: oberer Rand, aber machbar", () => {
    const t1 = rampUrteil(CTL_RAMP_NACHHALTIG + 0.1);
    assert.ok(t1 && /oberen Rand/.test(t1), t1 ?? "null");
    assert.ok(t1 && !/NICHT weiter steigern/.test(t1), "hier noch keine Stopp-Ansage");
    assert.ok(rampUrteil(CTL_RAMP_MAX), "genau auf der Obergrenze gilt noch der obere Rand");
  });

  await t.test("ueber der Obergrenze: klare Ansage samt Konsequenz", () => {
    const t2 = rampUrteil(CTL_RAMP_MAX + 0.1);
    assert.ok(t2 && /NICHT weiter steigern/.test(t2), t2 ?? "null");
    assert.ok(t2 && /Entlastungswoche/.test(t2), "die Konsequenz gehoert dazu, nicht nur die Warnung");
    assert.ok(t2 && /R-05/.test(t2), "die Regel-ID macht die Herkunft nachvollziehbar");
  });

  await t.test("die Schwellen stehen im Text, damit sie nachvollziehbar sind", () => {
    const t3 = rampUrteil(6);
    assert.ok(t3 && t3.includes(String(CTL_RAMP_NACHHALTIG)) && t3.includes(String(CTL_RAMP_MAX)));
  });

  await t.test("der Wert wird auf eine Nachkommastelle gerundet", () => {
    const t4 = rampUrteil(8.2666);
    assert.ok(t4 && t4.includes("8.3"), t4 ?? "null");
    assert.equal(t4?.includes("8.2666"), false, "keine Scheingenauigkeit");
  });

  await t.test("Unsinn ergibt null statt eines Satzes mit NaN", () => {
    for (const r of [NaN, Infinity, -Infinity]) {
      assert.equal(rampUrteil(r), null, String(r));
    }
  });

  await t.test("die Schwellen liegen in der richtigen Reihenfolge", () => {
    assert.ok(CTL_RAMP_NACHHALTIG < CTL_RAMP_MAX);
  });
});
