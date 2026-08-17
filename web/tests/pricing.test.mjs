// Was ein Plan-Lauf kostet — und warum er auf Sonnet bleibt.
//
// Die Zahlen unten sind KEINE Annahmen: 84'500 Eingabe- und 2'900
// Ausgabe-Tokens sind der Schnitt der letzten Plan-Laeufe aus `api_usage` in
// Produktion, und die Anbieterpreise wurden live bei OpenRouter abgefragt
// (/api/v1/models/<id>/endpoints).
//
// Der Test haelt zwei Dinge fest, die man sonst wieder falsch erinnert:
//   1. Sonnet ueber die Batches-API ist HEUTE guenstiger als DeepSeek Pro —
//      der 50-%-Batch-Rabatt schlaegt Pros niedrigeren Listenpreis.
//   2. Ab dem 01.09.2026 (Ende des Sonnet-Einfuehrungspreises) dreht sich das.
import { test } from "node:test";
import assert from "node:assert/strict";
import { kosten, preisFuer } from "../lib/pricing.ts";

const SONNET = "claude-sonnet-5";
const PRO = "deepseek/deepseek-v4-pro-0813";
const FLASH = "deepseek/deepseek-v4-flash-0731";

/** Ein durchschnittlicher Plan-Lauf, gemessen in Produktion. */
const PLAN = { ein: 84_500, cacheGelesen: 0, cacheGeschrieben: 0, aus: 2900 };
const HEUTE = new Date("2026-08-17");
const NACH_EINFUEHRUNG = new Date("2026-09-15");

test("der Pro-Preis ist der, den wir tatsächlich zahlen", () => {
  // Gepinnt sind Fireworks/Together/Phala/Cloudflare (lib/llm/modelle.ts) —
  // die einzigen, die erzwungene Schemata koennen. Alle vier: 1.32/3.96.
  // DeepSeeks eigener Endpunkt waere mit 0.66/1.98 guenstiger, kann aber keine
  // Schemata und faellt deshalb raus.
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

test("nach dem Ende des Einführungspreises dreht sich das Verhältnis", () => {
  const sonnetBatch = kosten(SONNET, PLAN, { batch: true, heute: NACH_EINFUEHRUNG });
  const pro = kosten(PRO, PLAN, { heute: NACH_EINFUEHRUNG });
  assert.ok(pro < sonnetBatch, `ab September sollte Pro günstiger sein: ${pro} vs ${sonnetBatch}`);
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
