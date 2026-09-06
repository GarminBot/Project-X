/**
 * publicAppUrl() muss IMMER eine gueltige absolute Adresse liefern.
 *
 * Warum das eine eigene Pruefung wert ist: seit `metadataBase` im
 * Wurzel-Layout an dieser Funktion haengt, wird ihr Ergebnis BEIM BAUEN
 * durch `new URL()` geschickt, und zwar fuer jede Seite. Wirft das, baut die
 * Anwendung nicht mehr — aus einer fehlenden Vorschaukarte wird ein toter
 * Deploy. Ein APP_URL ohne Schema ("sniixx.com") ist genau der Tippfehler,
 * den niemand als Tippfehler sieht.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { publicAppUrl } from "../lib/appUrl.ts";

/** Setzt die drei Variablen fuer einen Lauf und raeumt danach auf. */
function mit(werte, fn) {
  const namen = ["APP_URL", "VERCEL_PROJECT_PRODUCTION_URL", "VERCEL_URL"];
  const vorher = Object.fromEntries(namen.map((n) => [n, process.env[n]]));
  try {
    for (const n of namen) delete process.env[n];
    for (const [k, v] of Object.entries(werte)) process.env[k] = v;
    return fn();
  } finally {
    for (const n of namen) {
      if (vorher[n] === undefined) delete process.env[n];
      else process.env[n] = vorher[n];
    }
  }
}

test("das Ergebnis laesst sich immer als Adresse lesen", () => {
  const faelle = [
    {},
    { APP_URL: "https://sniixx.com" },
    { APP_URL: "sniixx.com" },
    { APP_URL: "sniixx.com/" },
    { APP_URL: "  https://sniixx.com///  " },
    { APP_URL: "http://localhost:3000" },
    { APP_URL: "   " },
    { APP_URL: "::: kein Wert :::" },
    { APP_URL: "https://" },
    { VERCEL_URL: "vorschau-abc.vercel.app" },
    { VERCEL_PROJECT_PRODUCTION_URL: "sniixx.com" },
    { APP_URL: "kaputt ", VERCEL_URL: "vorschau-abc.vercel.app" },
  ];
  for (const f of faelle) {
    const wert = mit(f, publicAppUrl);
    assert.doesNotThrow(() => new URL(wert), `wirft fuer ${JSON.stringify(f)}: ${wert}`);
    assert.doesNotMatch(wert, /\/$/, `endet auf Schraegstrich fuer ${JSON.stringify(f)}: ${wert}`);
  }
});

test("gut gesetzte Werte kommen unveraendert zurueck (Regression)", () => {
  assert.equal(mit({ APP_URL: "https://sniixx.com" }, publicAppUrl), "https://sniixx.com");
  assert.equal(mit({ APP_URL: "https://sniixx.com/" }, publicAppUrl), "https://sniixx.com");
  assert.equal(mit({ APP_URL: "http://localhost:3000" }, publicAppUrl), "http://localhost:3000");
});

test("fehlendes Schema wird ergaenzt statt zu scheitern", () => {
  assert.equal(mit({ APP_URL: "sniixx.com" }, publicAppUrl), "https://sniixx.com");
  assert.equal(mit({ VERCEL_URL: "vorschau-abc.vercel.app" }, publicAppUrl), "https://vorschau-abc.vercel.app");
});

test("eine unbrauchbare Angabe faellt auf den naechsten Rueckfall zurueck", () => {
  // Nicht auf localhost: die Vercel-Variable steht noch dahinter.
  assert.equal(mit({ APP_URL: "::: kaputt :::", VERCEL_URL: "vorschau.vercel.app" }, publicAppUrl), "https://vorschau.vercel.app");
  assert.equal(mit({ APP_URL: "https://" }, publicAppUrl), "http://localhost:3000");
  assert.equal(mit({}, publicAppUrl), "http://localhost:3000");
});

test("die Produktionsadresse gewinnt gegen die Vorschauadresse", () => {
  assert.equal(
    mit({ VERCEL_PROJECT_PRODUCTION_URL: "sniixx.com", VERCEL_URL: "vorschau.vercel.app" }, publicAppUrl),
    "https://sniixx.com",
  );
});
