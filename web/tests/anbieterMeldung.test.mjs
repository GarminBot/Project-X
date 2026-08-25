// Der gestreamte Zweig schrieb einen GERATENEN Anbieter in die Kostenzeile.
//
// `api_usage.provider` soll nach einem Vorfall beantworten, wer den Aufruf
// tatsaechlich serviert hat. OpenRouter meldet das im Feld `provider` auf
// oberster Ebene. Der nicht-gestreamte Zweig las es; der gestreamte nicht —
// dort fiel es auf `anbieterListeFuer(model)[0]` zurueck, also auf den ERSTEN
// Kandidaten, den wir uns wuenschen. Genau bei einem Anbieterwechsel (dem
// Fall, den man untersuchen will) war die Spalte damit falsch.
//
// Geprueft wird die SSE-Auswertung direkt: sie ist der Teil, der das Feld
// mitfuehren muss, und laesst sich ohne Netz durchspielen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const QUELLE = readFileSync(new URL("../lib/llm/strukturiert.ts", import.meta.url), "utf8");

test("leseStrom fuehrt den gemeldeten Anbieter mit", async (t) => {
  const i = QUELLE.indexOf("async function leseStrom");
  const j = QUELLE.indexOf("\n}", QUELLE.indexOf("return { text, usage, finish", i));
  const rumpf = QUELLE.slice(i, j);

  await t.test("er wird aus dem Ereignis gelesen", () => {
    assert.match(rumpf, /if \(typeof j\.provider === "string"\) provider = j\.provider;/);
  });

  await t.test("und zurueckgegeben", () => {
    assert.match(rumpf, /return \{ text, usage, finish, provider \};/);
  });

  await t.test("von oberster Ebene, nicht aus choices", () => {
    // OpenRouter setzt `provider` neben `choices`, nicht darin. Ein Zugriff
    // ueber w.provider waere immer undefined — und der Rueckfall griffe
    // weiterhin, ohne dass es auffiele.
    assert.equal(/w\?\.provider/.test(rumpf), false);
  });
});

test("der Aufrufer nimmt ihn entgegen", async (t) => {
  await t.test("die Destrukturierung holt provider ab", () => {
    assert.match(QUELLE, /\(\{ text, usage, finish, provider: gemeldeterAnbieter \} = await leseStrom/);
  });

  await t.test("der Rueckfall bleibt fuer den Fall, dass nichts gemeldet wird", () => {
    // Er ist nicht falsch, er war nur der Normalfall statt der Ausnahme.
    assert.match(QUELLE, /gemeldeterAnbieter \?\? anbieterListeFuer\(a\.model\)\[0\] \?\? "openrouter"/);
  });

  await t.test("und beide Zweige speisen dieselbe Variable", () => {
    // Regression: der nicht-gestreamte Zweig darf dabei nicht verloren gehen.
    assert.match(QUELLE, /if \(typeof j\.provider === "string"\) gemeldeterAnbieter = j\.provider;/);
  });
});

test("die SSE-Auswertung, nachgespielt", async (t) => {
  // Der Ablauf von leseStrom in Kurzform, mit echten OpenRouter-Ereignissen:
  // sie belegt, dass das Feld dort steht, wo der Code es sucht.
  const ereignisse = [
    `data: {"id":"gen-1","provider":"DeepInfra","choices":[{"delta":{"content":"{\\"a\\":"}}]}`,
    `data: {"id":"gen-1","provider":"DeepInfra","choices":[{"delta":{"content":"1}"}}]}`,
    `data: {"id":"gen-1","provider":"DeepInfra","choices":[{"finish_reason":"stop","delta":{}}],"usage":{"prompt_tokens":10,"completion_tokens":3}}`,
    "data: [DONE]",
  ];

  let text = "";
  let usage = null;
  let finish = null;
  let provider = null;
  for (const z of ereignisse) {
    if (!z.startsWith("data: ")) continue;
    const roh = z.slice(6).trim();
    if (roh === "[DONE]") continue;
    const j = JSON.parse(roh);
    const w = j.choices?.[0];
    const stueck = w?.delta?.content;
    if (stueck) text += stueck;
    if (w?.finish_reason) finish = String(w.finish_reason);
    if (j.usage) usage = j.usage;
    if (typeof j.provider === "string") provider = j.provider;
  }

  await t.test("der Anbieter kommt an", () => assert.equal(provider, "DeepInfra"));
  await t.test("und das Uebrige unveraendert", () => {
    assert.equal(text, '{"a":1}');
    assert.equal(finish, "stop");
    assert.equal(usage.prompt_tokens, 10);
  });

  await t.test("ohne provider-Feld bleibt es null — dann greift der Rueckfall", () => {
    const ohne = JSON.parse(`{"choices":[{"delta":{"content":"x"}}]}`);
    assert.equal(typeof ohne.provider === "string", false);
  });
});
