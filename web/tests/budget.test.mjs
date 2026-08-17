// Request-Kontext und Call-Budget: welche Aufrufe gehören zu welcher Nachricht,
// und was passiert, wenn eine Nachricht zu viele auslöst.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mitSpur,
  aktuelleSpur,
  budgetPruefen,
  spurLoggen,
  spurAbschluss,
  spurPraefix,
  CALL_BUDGET,
  BudgetUeberschritten,
} from "../lib/llm/kontext.ts";

test("eine Kennung pro Nachricht, und sie reicht bis nach unten", async (t) => {
  await t.test("zwei Nachrichten bekommen verschiedene Kennungen", async () => {
    const ids = [];
    await mitSpur({ quelle: "web" }, async () => ids.push(aktuelleSpur().id));
    await mitSpur({ quelle: "web" }, async () => ids.push(aktuelleSpur().id));
    assert.notEqual(ids[0], ids[1]);
    assert.equal(ids[0].length, 8);
  });

  await t.test("auch mehrere Ebenen tiefer gilt dieselbe Kennung", async () => {
    await mitSpur({ quelle: "messenger", userId: "u1" }, async () => {
      const oben = aktuelleSpur().id;
      await (async () => {
        await (async () => assert.equal(aktuelleSpur().id, oben))();
      })();
    });
  });
});

test("Call-Budget: zwei pro eingehender Nachricht", async (t) => {
  await mitSpur({ quelle: "web" }, async () => {
    assert.equal(aktuelleSpur().budget, CALL_BUDGET);

    await t.test("die ersten beiden laufen", () => {
      assert.equal(budgetPruefen("chat", true), true);
      assert.equal(budgetPruefen("chat", true), true);
    });

    await t.test("der dritte NOTWENDIGE läuft trotzdem — der Athlet geht nie leer aus", () => {
      assert.equal(budgetPruefen("chat", true), true);
      assert.equal(aktuelleSpur().ueberzogen, 1);
    });

    await t.test("ein NEBENAUFRUF wird abgebrochen und verbraucht nichts", () => {
      const vorher = aktuelleSpur().verbraucht;
      assert.equal(budgetPruefen("pdf-auswertung", false), false);
      assert.equal(aktuelleSpur().verbraucht, vorher);
    });
  });
});

test("ein Hintergrund-Lauf erbt das Budget der Nachricht NICHT", async () => {
  await mitSpur({ quelle: "web" }, async () => {
    budgetPruefen("chat", true);
    budgetPruefen("chat", true);
    const aussen = aktuelleSpur();

    await mitSpur({ quelle: "hintergrund", userId: "u1" }, async () => {
      assert.notEqual(aktuelleSpur().id, aussen.id);
      assert.ok(aktuelleSpur().budget > CALL_BUDGET);
      assert.equal(budgetPruefen("morgengruss", true), true);
      assert.equal(aktuelleSpur().verbraucht, 1);
    });

    assert.equal(aussen.verbraucht, 2, "der äussere Zähler wurde verändert");
  });
});

test("ausserhalb eines Kontexts wird nicht gegängelt (Skripte, Tests)", () => {
  assert.equal(budgetPruefen("x", true), true);
  assert.match(spurPraefix(), /ohne-spur/);
});

test("in der Entwicklung fliegt eine Ausnahme statt einer Warnung", async () => {
  const alt = process.env.NODE_ENV;
  process.env.NODE_ENV = "development";
  try {
    await mitSpur({ quelle: "web" }, async () => {
      budgetPruefen("chat", true);
      budgetPruefen("chat", true);
      assert.throws(() => budgetPruefen("chat", true), BudgetUeberschritten);
    });
  } finally {
    if (alt === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = alt;
  }
});

test("die Logzeile trägt Metadaten — und KEINE Nachrichteninhalte", async () => {
  const zeilen = [];
  const echt = console.log;
  console.log = (...a) => zeilen.push(a.join(" "));
  try {
    await mitSpur({ quelle: "messenger", userId: "u1" }, async () => {
      budgetPruefen("chat", true);
      spurLoggen({ label: "chat", model: "deepseek/x", provider: "openrouter", dauerMs: 1401, stopReason: "end_turn", input: 3560, output: 220 });
      spurAbschluss();
    });
  } finally {
    console.log = echt;
  }
  const z = zeilen.join("\n");
  assert.match(z, /\[llm \w{8}\/messenger #1\] label=chat model=deepseek\/x provider=openrouter dauer=1401ms/);
  assert.match(z, /fertig: 1 Aufruf\(e\), Budget 2/);
  assert.doesNotMatch(z, /Nachricht|content|text=/);
});
