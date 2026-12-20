// Die OpenRouter-Optionen standen zweimal fast wortgleich da.
//
// aufruf.ts (Text rein / Text raus) und strukturiert.ts (Schema-Antworten)
// bauten je ihren eigenen Anfrage-Rumpf. Beide tragen Optionen, deren Fehlen
// NICHT auffaellt — es gibt keinen Fehler, nur ein anderes Ergebnis:
//
//   reasoning        fehlt → das Modell denkt und verbraucht bei knappem
//                    max_tokens die ganze Ausgabe dafuer (gemessen 2 von 4
//                    Laeufen: finish_reason "length", null Zeichen Text)
//   usage            fehlt → usage.cost bleibt leer, /admin und der
//                    Budget-Waechter rechnen mit einer Schaetzung
//   data_collection  fehlt → der Athletenkontext darf zum Training verwendet
//                    werden
//   strict           fehlt → das Schema ist ein Vorschlag, kein Zwang
//
// Genau diese Sorte Doppelung hat hier schon zu Drift gefuehrt (zwei
// Antwort-Schemata, die sich in `required` unterschieden). Der Test haelt
// fest, dass der erzeugte Rumpf sich durch die Zusammenlegung NICHT geaendert
// hat — die erwarteten Werte unten sind aus den beiden alten Kopien
// abgeschrieben.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { openrouterGrundgeruest } = await import("../lib/llm/openrouterBody.ts");

test("die sicherheitskritischen Optionen sind gesetzt", async (t) => {
  const b = openrouterGrundgeruest("deepseek/deepseek-v4-flash-0731");

  await t.test("Denken aus", () => {
    assert.deepEqual(b.reasoning, { enabled: false });
  });

  await t.test("abgerechnete Kosten mitliefern", () => {
    assert.deepEqual(b.usage, { include: true });
  });

  await t.test("keine Verwendung zum Training", () => {
    assert.equal(b.provider.data_collection, "deny");
  });

  await t.test("nur die geprueften Anbieter, aber mit Rueckfall unter ihnen", () => {
    assert.ok(Array.isArray(b.provider.only) && b.provider.only.length > 0);
    assert.equal(b.provider.allow_fallbacks, true);
  });

  await t.test("ohne Schema kein response_format", () => {
    // Ein leeres response_format waere kein Fehler, aber ein unnoetiges Feld
    // — und bei manchen Anbietern ein 400.
    assert.equal("response_format" in b, false);
  });
});

test("mit Schema wird es erzwungen, nicht vorgeschlagen", async (t) => {
  const schema = { type: "object", properties: { a: { type: "integer" } }, required: ["a"], additionalProperties: false };
  const b = openrouterGrundgeruest("deepseek/deepseek-v4-flash-0731", { schema });

  await t.test("strict: true", () => {
    assert.equal(b.response_format.json_schema.strict, true);
  });

  await t.test("das Schema geht unveraendert mit", () => {
    assert.equal(b.response_format.json_schema.schema, schema);
  });

  await t.test("Vorgabename 'antwort', ueberschreibbar", () => {
    assert.equal(b.response_format.json_schema.name, "antwort");
    const mitName = openrouterGrundgeruest("deepseek/deepseek-v4-flash-0731", { schema, schemaName: "plan" });
    assert.equal(mitName.response_format.json_schema.name, "plan");
  });
});

test("GLM-5.3-Flash: Reasoning ist Pflicht und wird nie abgeschaltet", async (t) => {
  // Live gemessen am 27.08.2026: `reasoning: {enabled: false}` beantwortet
  // GLM mit 400 "Reasoning is mandatory for this endpoint and cannot be
  // disabled". Die Abschalt-Zeile, die fuer DeepSeek die wichtigste ist,
  // waere hier also ein Totalausfall JEDES Aufrufs.
  const GLM = "z-ai/glm-5.3-flash";

  await t.test("Vorgabe: effort low, kein enabled:false", () => {
    const b = openrouterGrundgeruest(GLM);
    assert.deepEqual(b.reasoning, { effort: "low" });
  });

  await t.test("der Aufrufer kann den Effort anheben (Plan: medium)", () => {
    const b = openrouterGrundgeruest(GLM, { reasoningEffort: "medium" });
    assert.deepEqual(b.reasoning, { effort: "medium" });
  });

  await t.test("alle uebrigen Optionen bleiben identisch zu den anderen Modellen", () => {
    const b = openrouterGrundgeruest(GLM);
    assert.deepEqual(b.usage, { include: true });
    assert.equal(b.provider.data_collection, "deny");
    assert.equal(b.provider.allow_fallbacks, true);
    // Seit dem 25.10.2026 ohne DeepInfra und Cloudflare (gemessen doppelt so
    // langsam wie die uebrigen, Begruendung in lib/llm/modelle.ts).
    assert.deepEqual(b.provider.only, ["modal", "parasail", "together"]);
  });

  await t.test("bei DeepSeek ist reasoningEffort wirkungslos — Denken bleibt aus", () => {
    // Ein versehentlich durchgereichter Effort darf das Abschalt-Verhalten
    // der DeepSeek-Modelle nicht kippen (deren Fehlerklasse: Denk-Tokens
    // fressen bei knappem max_tokens die ganze Ausgabe).
    const b = openrouterGrundgeruest("deepseek/deepseek-v4-flash-0731", { reasoningEffort: "high" });
    assert.deepEqual(b.reasoning, { enabled: false });
  });
});

test("beide Aufrufer nutzen dasselbe Grundgeruest", async (t) => {
  const aufruf = readFileSync(new URL("../lib/llm/aufruf.ts", import.meta.url), "utf8");
  const struk = readFileSync(new URL("../lib/llm/strukturiert.ts", import.meta.url), "utf8");

  await t.test("keine eigene Kopie mehr", () => {
    for (const [name, s] of [["aufruf.ts", aufruf], ["strukturiert.ts", struk]]) {
      assert.match(s, /openrouterGrundgeruest\(a\.model/, `${name} ruft es nicht`);
      assert.equal(/data_collection: "deny"/.test(s), false, `${name} hat noch eine eigene provider-Kopie`);
      assert.equal(/reasoning: \{ enabled: false \}/.test(s), false, `${name} setzt reasoning noch selbst`);
    }
  });

  await t.test("was sich unterscheiden DARF, bleibt beim Aufrufer", () => {
    // max_tokens (Streaming-abhaengig) und messages sind je Weg verschieden —
    // sie gehoeren bewusst nicht ins Grundgeruest.
    assert.match(aufruf, /max_tokens: maxTokensFuer\(a\.model, a\.maxTokens, \{ streaming: false \}\)/);
    assert.match(struk, /max_tokens: maxTokensFuer\(a\.model, a\.maxTokens, \{ streaming: Boolean\(a\.stream\) \}\)/);
    assert.match(struk, /stream_options: \{ include_usage: true \}/);
  });
});

test("der erzeugte Rumpf ist derselbe wie vor der Zusammenlegung", async (t) => {
  // Die Erwartung ist aus den beiden alten Kopien abgeschrieben. Weicht das
  // Grundgeruest davon ab, hat die Zusammenlegung das Verhalten veraendert —
  // und genau das darf sie nicht.
  const model = "deepseek/deepseek-v4-flash-0731";
  const { anbieterListeFuer } = await import("../lib/llm/modelle.ts");

  const alt = {
    provider: { only: anbieterListeFuer(model), allow_fallbacks: true, data_collection: "deny" },
    reasoning: { enabled: false },
    usage: { include: true },
  };

  await t.test("ohne Schema", () => {
    assert.deepEqual(openrouterGrundgeruest(model), alt);
  });

  await t.test("mit Schema", () => {
    const schema = { type: "object" };
    assert.deepEqual(openrouterGrundgeruest(model, { schema }), {
      ...alt,
      response_format: { type: "json_schema", json_schema: { name: "antwort", strict: true, schema } },
    });
  });
});

// ── Feste Reihenfolge fuer V4.1 Flash (25.10.2026) ─────────────────────────
//
// Betreiber-Entscheid: Chat und Proaktives ueber Fireworks, Together als
// Ausweich. `only` allein liesse OpenRouter nach Preis verteilen; erst
// `order` macht Fireworks zum ersten Anbieter. Alle anderen Modelle bleiben
// bei der Preis-Verteilung (Begruendung am Feld `reihenfolge` in modelle.ts).
test("V4.1 Flash: Fireworks zuerst, Together als Ausweich — die anderen Modelle verteilt OpenRouter weiter", async (t) => {
  const { FLASH, GLM } = await import("../lib/llm/modelle.ts");
  const { anbieterBlock } = await import("../lib/llm/openrouterBody.ts");

  await t.test("V4.1 Flash geht als Reihenfolge hinaus", () => {
    assert.deepEqual(anbieterBlock(FLASH), {
      only: ["fireworks", "together"],
      order: ["fireworks", "together"],
      allow_fallbacks: true,
      data_collection: "deny",
    });
  });

  await t.test("beim Pinning (Zyklusdaten) bleibt genau Fireworks, ohne Ausweichen", () => {
    assert.deepEqual(anbieterBlock(FLASH, true), { only: ["fireworks"], allow_fallbacks: false, data_collection: "deny" });
  });

  await t.test("GLM: ohne DeepInfra und Cloudflare, und ohne feste Reihenfolge", () => {
    const b = anbieterBlock(GLM);
    assert.deepEqual(b.only, ["modal", "parasail", "together"]);
    assert.equal("order" in b, false);
  });

  await t.test("auch der Schema-Weg traegt die Reihenfolge — er baut den Block nicht selbst", () => {
    assert.deepEqual(openrouterGrundgeruest(FLASH, { schema: { type: "object" } }).provider.order, ["fireworks", "together"]);
  });
});

// ── denkenAn (20.12.2026, Planung auf 1214) ───────────────────────────────
// Das Routing sagte "high", hinaus ging `enabled: false`: 1214 plante ohne
// Denken. Das Feld schaltet das Denken bei abschaltbaren Modellen ein — und
// NUR das Feld: ein blosses reasoningEffort bleibt dort wie bisher wirkungslos.
test("denkenAn: Denken auch bei abschaltbarem Reasoning, sonst unveraendert aus", async (t) => {
  const PLAN_1214 = "deepseek/deepseek-v4.1-flash-1214";
  await t.test("mit denkenAn geht die Stufe hinaus", () => {
    assert.deepEqual(openrouterGrundgeruest(PLAN_1214, { reasoningEffort: "high", denkenAn: true }).reasoning, { effort: "high" });
  });
  await t.test("ohne denkenAn bleibt es aus — auch mit reasoningEffort", () => {
    assert.deepEqual(openrouterGrundgeruest(PLAN_1214, { reasoningEffort: "high" }).reasoning, { enabled: false });
    assert.deepEqual(openrouterGrundgeruest("deepseek/deepseek-v4.1-flash-1017", { reasoningEffort: "high" }).reasoning, { enabled: false });
  });
  await t.test("die Planung setzt es, strukturierterAufruf reicht es durch", () => {
    const phase = readFileSync(new URL("../lib/phasePlan.ts", import.meta.url), "utf8");
    assert.match(phase, /\{ reasoningEffort, denkenAn: true \}/);
    const struk = readFileSync(new URL("../lib/llm/strukturiert.ts", import.meta.url), "utf8");
    assert.match(struk, /denkenAn: a\.denkenAn/);
  });
});
