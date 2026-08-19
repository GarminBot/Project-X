// Stravas Auslastungsangabe.
//
// Der Kern ist Einwand 3 aus der Gegenpruefung: `x-ratelimit-*` und
// `x-readratelimit-*` sind ZWEI UNABHAENGIGE Zaehler mit je eigenem Limit. Ein
// Verhaeltnis ist nur INNERHALB eines Zaehlers definiert — sie zu mischen
// ergibt Werte ueber 100 %, obwohl kein einziger Zaehler nahe an seinem Limit
// ist. Genau dieser Fehler steht unten als eigener Test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { limitAus } from "../lib/strava.ts";

const antwort = (headers) => new Response("[]", { status: 200, headers });

test("limitAus", async (t) => {
  await t.test("nimmt den am staerksten ausgelasteten Zaehler", () => {
    const s = limitAus(
      antwort({
        "x-ratelimit-limit": "200,2000",
        "x-ratelimit-usage": "20,400", //  10 % /  20 %
        "x-readratelimit-limit": "100,1000",
        "x-readratelimit-usage": "50,900", //  50 % /  90 %  <- der hier
      }),
    );
    assert.equal(s.zaehler, "lesen/tag");
    assert.equal(s.quote, 0.9);
    assert.equal(s.usage, 900);
    assert.equal(s.limit, 1000);
  });

  await t.test("mischt die beiden Zaehler NICHT", () => {
    // Der widerlegte Rechenweg max(usage)/min(limit) haette hier 150/100 =
    // 150 % ergeben, obwohl der hoechste echte Stand 80 % ist.
    const s = limitAus(
      antwort({
        "x-ratelimit-limit": "200,2000",
        "x-ratelimit-usage": "150,300", // 75 %, 15 %
        "x-readratelimit-limit": "100,1000",
        "x-readratelimit-usage": "80,100", // 80 %, 10 %
      }),
    );
    assert.ok(s.quote <= 1, `Quote darf nicht ueber 100 % gehen (war ${s.quote})`);
    assert.equal(s.zaehler, "lesen/15min");
    assert.equal(s.quote, 0.8);
  });

  await t.test("kommt mit nur EINEM vorhandenen Zaehler aus", () => {
    const s = limitAus(antwort({ "x-ratelimit-limit": "100,1000", "x-ratelimit-usage": "42,120" }));
    assert.equal(s.zaehler, "gesamt/15min");
    assert.equal(s.quote, 0.42);
  });

  await t.test("ohne Header gibt es kein Urteil statt eines geratenen", () => {
    assert.equal(limitAus(antwort({})), null);
  });

  await t.test("unbrauchbare Header werden verworfen, nicht interpretiert", () => {
    for (const h of [
      { "x-ratelimit-limit": "kaputt", "x-ratelimit-usage": "1,2" },
      { "x-ratelimit-limit": "100", "x-ratelimit-usage": "1,2" }, // nur ein Wert
      { "x-ratelimit-limit": "0,0", "x-ratelimit-usage": "1,2" }, // Division durch 0
    ]) {
      assert.equal(limitAus(antwort(h)), null, JSON.stringify(h));
    }
  });

  await t.test("ein leeres Kontingent ergibt 0, nicht null", () => {
    // Unterschied zwischen "gemessen: nichts verbraucht" und "nicht messbar".
    const s = limitAus(antwort({ "x-ratelimit-limit": "100,1000", "x-ratelimit-usage": "0,0" }));
    assert.equal(s.quote, 0);
  });
});
