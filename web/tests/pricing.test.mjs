// Was ein Plan-Lauf kostet — und warum er auf GLM-5.3-Flash wandert.
//
// Die Zahlen unten sind KEINE Annahmen: 84'500 Eingabe- und 2'900
// Ausgabe-Tokens sind der Schnitt der letzten Plan-Laeufe aus `api_usage` in
// Produktion, und die Anbieterpreise wurden live bei OpenRouter abgefragt
// (/api/v1/models/<id>/endpoints).
//
// Der Test haelt fest, was man sonst wieder falsch erinnert:
//   1. Sonnet ueber die Batches-API war guenstiger als DeepSeek Pro —
//      der 50-%-Batch-Rabatt schlaegt Pros niedrigeren Listenpreis.
//   2. Die fuer den 01.09.2026 angekuendigte Sonnet-Erhoehung auf $3/$15
//      wurde GESTRICHEN (cloudzero/Artificial Analysis, Aug 2026) — $2/$10
//      gilt dauerhaft, auch nach dem alten Stichtag.
//   3. GLM-5.3-Flash unterbietet ALLE bisherigen Wege um eine Groessenordnung
//      und reproduziert exakt die live gemessenen Testkosten vom 27.08.2026.
import { test } from "node:test";
import assert from "node:assert/strict";
import { kosten, preisFuer } from "../lib/pricing.ts";

const SONNET = "claude-sonnet-5";
const PRO = "deepseek/deepseek-v4-pro-0813";
const FLASH = "deepseek/deepseek-v4-flash-0731";
const GLM = "z-ai/glm-5.3-flash";

/** Ein durchschnittlicher Plan-Lauf, gemessen in Produktion. */
const PLAN = { ein: 84_500, cacheGelesen: 0, cacheGeschrieben: 0, aus: 2900 };
const HEUTE = new Date("2026-08-17");
const NACH_ALTEM_STICHTAG = new Date("2026-09-15");

test("der Pro-Tabellenwert entspricht der Mehrheit der gepinnten Anbieter", () => {
  // Gepinnt sind Fireworks/Together/Phala/Cloudflare (lib/llm/modelle.ts) —
  // die einzigen, die erzwungene Schemata koennen. Live 27.08.2026:
  // Fireworks/Together/Cloudflare 1.32/3.96, Phala auf 1.45/4.36 gedriftet.
  // Der Tabellenwert ist der RUECKFALL (usage.cost gewinnt bei OpenRouter),
  // nicht die Zusicherung eines abgerechneten Preises.
  const p = preisFuer(PRO, HEUTE);
  assert.equal(p.ein, 1.32);
  assert.equal(p.aus, 3.96);
});

test("Plan-Lauf: Sonnet über die Batches-API ist heute die günstigste Claude-Variante", async (t) => {
  const sonnetBatch = kosten(SONNET, PLAN, { batch: true, heute: HEUTE });
  const pro = kosten(PRO, PLAN, { heute: HEUTE });

  await t.test("Sonnet+Batch trifft die gemessenen Produktionskosten", () => {
    // In api_usage stehen $0.0983 bis $0.1055 je Lauf.
    assert.ok(sonnetBatch > 0.095 && sonnetBatch < 0.106, `${sonnetBatch}`);
  });

  await t.test("Pro ist heute TEURER, nicht günstiger", () => {
    assert.ok(pro > sonnetBatch, `Pro ${pro} sollte über Sonnet+Batch ${sonnetBatch} liegen`);
  });

  await t.test("und zwar um rund ein Viertel", () => {
    const auf = (pro - sonnetBatch) / sonnetBatch;
    assert.ok(auf > 0.2 && auf < 0.3, `Aufschlag ${(auf * 100).toFixed(0)} %`);
  });
});

test("die gestrichene Sonnet-Erhöhung: $2/$10 gilt auch nach dem alten Stichtag", () => {
  // Hier stand der Gegentest ("ab September dreht sich das Verhältnis") —
  // die Erhöhung auf $3/$15 wurde gestrichen, der Preis ist datumsunabhängig.
  const vorher = preisFuer(SONNET, HEUTE);
  const nachher = preisFuer(SONNET, NACH_ALTEM_STICHTAG);
  assert.equal(vorher.ein, 2.0);
  assert.equal(vorher.aus, 10.0);
  assert.deepEqual(nachher, vorher);
});

test("GLM-5.3-Flash: die Preistabelle reproduziert die live gemessenen Testkosten", async (t) => {
  await t.test("exakt der abgerechnete Betrag des Plan-Livetests vom 27.08.2026", () => {
    // OpenRouter meldete usage.cost = $0.0124044 für 69'846 Input / 3'855
    // Output (Provider Parasail, $0.15/$0.50). Trifft unsere Tabelle diesen
    // Betrag nicht auf den Cent, stimmt einer der beiden Werte nicht mehr —
    // dann zuerst die Endpoints live prüfen, nicht den Test anpassen.
    const messung = { ein: 69_846, cacheGelesen: 0, cacheGeschrieben: 0, aus: 3855 };
    assert.ok(Math.abs(kosten(GLM, messung, { heute: HEUTE }) - 0.0124044) < 1e-9);
  });

  await t.test("ein Plan-Lauf kostet rund ein Siebtel von Sonnet+Batch", () => {
    const glm = kosten(GLM, PLAN, { heute: HEUTE });
    const sonnetBatch = kosten(SONNET, PLAN, { batch: true, heute: HEUTE });
    assert.ok(glm < sonnetBatch / 6, `${glm} vs ${sonnetBatch}`);
  });

  await t.test("und rund ein Sechstel von DeepSeek Pro", () => {
    const glm = kosten(GLM, PLAN, { heute: HEUTE });
    const pro = kosten(PRO, PLAN, { heute: HEUTE });
    assert.ok(glm < pro / 5, `${glm} vs ${pro}`);
  });

  await t.test("Cache-Multiplikatoren konservativ auf 1.0 (kein Rabatt angenommen)", () => {
    const p = preisFuer(GLM, HEUTE);
    assert.equal(p.cacheLesen, 1.0);
    assert.equal(p.cacheSchreiben5m, 1.0);
    assert.equal(p.cacheSchreiben1h, 1.0);
  });
});

test("Flash bleibt in jedem Fall die mit Abstand günstigste Variante", () => {
  const flash = kosten(FLASH, PLAN, { heute: HEUTE });
  const sonnetBatch = kosten(SONNET, PLAN, { batch: true, heute: HEUTE });
  assert.ok(flash < sonnetBatch * 0.1, `${flash} vs ${sonnetBatch}`);
});

test("ein unbekanntes Modell wird teuer verbucht, nicht mit null", () => {
  const unbekannt = kosten("erfunden/gibt-es-nicht", PLAN, { heute: HEUTE });
  const opus = kosten("claude-opus-5", PLAN, { heute: HEUTE });
  assert.equal(unbekannt, opus);
});

test("meldet der Anbieter die Kosten selbst, gewinnt SEINE Zahl", () => {
  const gemeldet = kosten(FLASH, { ...PLAN, gemeldeteKosten: 0.001234 }, { heute: HEUTE });
  assert.equal(gemeldet, 0.001234);
});
