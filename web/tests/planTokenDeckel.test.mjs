// Das Denken frass das ganze Token-Budget — sechs Tage lang, unerkannt.
//
// `denken` kam am 22.08. dazu (nur im Batch, weil es dort keine Frist gibt).
// Am 23.08. begannen die Fehlschlaege. An der Abrechnungstabelle abzulesen:
//
//   18.08. 06:31  out=2941   0.117 USD   ok
//   18.08. 08:01  out=4026   0.123 USD   ok
//   ...
//   23.08. 07:40  out=16000  0.187 USD   "Es konnte kein Trainingsplan erstellt werden."
//   23.08. 16:20  out=16000  0.187 USD   dasselbe
//   24.08. 15:40  out=16000  0.187 USD   dasselbe
//
// out=16000 ist auf den Token genau der Deckel aus bauePlanRequest. Adaptives
// Denken mit der Vorgabe "high" verbrauchte ihn vollstaendig, das Modell kam
// nie zum Text-Block, `raw` blieb leer — deshalb meldete die Auswertung auch
// keinen Parse-Fehler, sondern das generische "kein Trainingsplan". Von aussen
// sah es aus wie ein inhaltliches Problem des Modells.
//
// Folge fuer den Athleten: sein Plan stammte vom 18.08., und jeder taegliche
// Versuch kostete 0.187 USD fuer nichts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bauePlanRequest } from "../lib/phasePlan.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
// Seit dem 12.11.2026 bekommt die Planung ihr Fenster (lib/planFenster.ts) statt eines Startdatums.
const FENSTER = { von: "2026-08-24", genauBis: "2026-08-30", bis: "2026-09-06" };

test("mit Denken gibt es mehr Platz, ohne Denken bleibt es beim alten Wert", async (t) => {
  const mit = bauePlanRequest("Kontext", FENSTER, "claude-sonnet-5", true);
  const ohne = bauePlanRequest("Kontext", FENSTER, "claude-sonnet-5", false);

  await t.test("Denken an: 32000", () => {
    assert.equal(mit.max_tokens, 32000);
    assert.deepEqual(mit.thinking, { type: "adaptive" });
  });

  await t.test("Denken aus: unveraendert 16000", () => {
    // Der Direktweg laeuft gegen die 38-Sekunden-Frist — dort ist die Zeit die
    // bindende Grenze, nicht der Deckel.
    assert.equal(ohne.max_tokens, 16000);
    assert.deepEqual(ohne.thinking, { type: "disabled" });
  });

  await t.test("und der Deckel bleibt unter dem, was das Modell zulaesst", () => {
    // lib/llm/modelle.ts fuehrt fuer Sonnet 5 maxOutput: 64000.
    assert.ok(mit.max_tokens <= 32000, "haelt beim halben Modell-Limit");
  });

  await t.test("die Vorgabe ist weiterhin: kein Denken", () => {
    // bauePlanRequest wird an mehreren Stellen gerufen; wer den Parameter
    // nicht setzt, soll den billigen, schnellen Weg bekommen.
    const standard = bauePlanRequest("Kontext", FENSTER);
    assert.equal(standard.max_tokens, 16000);
    assert.deepEqual(standard.thinking, { type: "disabled" });
  });
});

test("ein abgeschnittener Batch sagt jetzt, dass er abgeschnitten wurde", async (t) => {
  // werteAus ist nicht exportiert — geprueft wird ueber die Zeichenkette im
  // Quelltext UND die Bedingung, unter der sie entsteht.
  const s = lies("../lib/planBatch.ts");

  await t.test("stop_reason max_tokens wird ueberhaupt behandelt", () => {
    // Vorher stand dort nur eine Pruefung auf "refusal".
    const i = s.indexOf("function werteAus");
    assert.ok(i > 0);
    assert.match(s.slice(i, i + 1800), /msg\.stop_reason === "max_tokens"/);
  });

  await t.test("und die beiden Faelle werden unterschieden", () => {
    // Mit Text-Block: das JSON ist unvollstaendig. Ohne: das Denken hat alles
    // aufgebraucht. Das ist der Unterschied zwischen "der Plan war zu lang"
    // und "das Modell kam nicht zum Schreiben" — zwei verschiedene Ursachen.
    assert.match(s, /der Plan war unvollständig/);
    assert.match(s, /bevor der Plan geschrieben war/);
  });

  await t.test("die Meldung nennt die tatsaechliche Token-Zahl im Log", () => {
    assert.match(s, /out=\$\{msg\.usage\?\.output_tokens\}/);
  });

  await t.test("die Pruefung steht VOR dem JSON-Zweig", () => {
    // Sonst liefe der leere Text weiter in "kein Trainingsplan erstellt" —
    // genau die generische Meldung, die die Ursache sechs Tage verdeckt hat.
    const i = s.indexOf('msg.stop_reason === "max_tokens"');
    const j = s.indexOf("Es konnte kein Trainingsplan erstellt werden", i);
    assert.ok(i > 0 && j > i, "die Abschneide-Pruefung kommt zu spaet");
  });
});
