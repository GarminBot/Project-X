// Die Rückfall-Kette: wann wiederholt, wann gewechselt, wann gar nicht mehr
// versucht wird.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  istVoruebergehend,
  istZeitueberschreitung,
  mitWiederholung,
  sicherungOffen,
  meldeFehlschlag,
  meldeErfolg,
  _sicherungZuruecksetzen,
  BACKOFF_MS,
} from "../lib/llm/rueckfall.ts";

test("nur was von selbst heilt, ist einen zweiten Versuch wert", async (t) => {
  const faelle = [
    ["OpenRouter 429: rate-limited upstream", true],
    ["OpenRouter 503: service unavailable", true],
    ["OpenRouter 500", true],
    ["TypeError: fetch failed", true],
    ["OpenRouter 401: invalid key", false],
    ["OpenRouter 403: forbidden", false],
    ["OpenRouter 400: bad request", false],
    ["OpenRouter 404: no allowed providers", false],
  ];
  for (const [txt, erwartet] of faelle) {
    await t.test(`${erwartet ? "wiederholen" : "NICHT wiederholen"}: ${txt}`, () => {
      assert.equal(istVoruebergehend(`Error: ${txt}`), erwartet);
    });
  }
});

test("eine Frist wird als solche erkannt", () => {
  assert.ok(istZeitueberschreitung("Error: Request was aborted."));
  assert.ok(istZeitueberschreitung("Error: The operation timed out"));
  assert.ok(!istZeitueberschreitung("Error: OpenRouter 429: rate-limited"));
});

test("genau EIN Wiederholungsversuch, nicht zwei", async (t) => {
  await t.test("zwei Versuche bei einem vorübergehenden Fehler", async () => {
    let n = 0;
    const t0 = Date.now();
    await assert.rejects(() =>
      mitWiederholung(
        async () => {
          n++;
          throw new Error("OpenRouter 429: x");
        },
        { label: "t", model: "m" },
      ),
    );
    assert.equal(n, 2);
    assert.ok(Date.now() - t0 >= BACKOFF_MS, "es wurde nicht gewartet");
  });

  await t.test("nur EIN Versuch bei einem Fehler, der nicht heilt", async () => {
    let n = 0;
    await assert.rejects(() =>
      mitWiederholung(
        async () => {
          n++;
          throw new Error("OpenRouter 401: x");
        },
        { label: "t", model: "m" },
      ),
    );
    assert.equal(n, 1);
  });

  await t.test("der zweite Versuch liefert das Ergebnis", async () => {
    let n = 0;
    const r = await mitWiederholung(
      async () => {
        n++;
        if (n === 1) throw new Error("OpenRouter 429: x");
        return "gut";
      },
      { label: "t", model: "m" },
    );
    assert.equal(r, "gut");
    assert.equal(n, 2);
  });
});

test("die Sicherung greift erst nach mehreren Fehlschlägen in Folge", async (t) => {
  _sicherungZuruecksetzen();

  await t.test("anfangs ist sie zu", () => assert.equal(sicherungOffen("m"), false));

  await t.test("ein oder zwei Fehlschläge reichen nicht", () => {
    meldeFehlschlag("m");
    assert.equal(sicherungOffen("m"), false);
    meldeFehlschlag("m");
    assert.equal(sicherungOffen("m"), false);
  });

  await t.test("der dritte öffnet sie", () => {
    meldeFehlschlag("m");
    assert.equal(sicherungOffen("m"), true);
  });

  await t.test("ein anderes Modell bleibt unberührt", () => assert.equal(sicherungOffen("anderes"), false));

  await t.test("ein Erfolg schliesst sie sofort", () => {
    meldeErfolg("m");
    assert.equal(sicherungOffen("m"), false);
  });
});
