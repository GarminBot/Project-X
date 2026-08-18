// Die Regel, die entscheidet, ob ein Athlet den vollen Kontext bekommt.
//
// Sie haengt am PREIS und ist damit selbstpflegend — genau deshalb braucht sie
// eine Pruefung: wer ein Modell in lib/pricing.ts eintraegt, entscheidet ohne
// es zu merken auch ueber dessen Kontexttiefe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { kontextVollFuer, VOLLER_KONTEXT_MAX_PREIS } from "../lib/llm/modelle.ts";
import { PREISE, preisFuer } from "../lib/pricing.ts";

test("DeepSeek Flash bekommt den vollen Kontext", () => {
  assert.equal(kontextVollFuer("deepseek/deepseek-v4-flash-0731"), true);
});

test("Haiku und Sonnet bekommen die knappe Fassung", () => {
  assert.equal(kontextVollFuer("claude-haiku-4-5"), false);
  assert.equal(kontextVollFuer("claude-sonnet-5"), false);
});

test("DeepSeek Pro ist teuer genug fuer die knappe Fassung", () => {
  // 1.32 $/Mio. — die Korrektur vom 17.08. wirkt hier mit.
  assert.equal(kontextVollFuer("deepseek/deepseek-v4-pro-0813"), false);
});

test("unbekanntes Modell bekommt die knappe Fassung", () => {
  assert.equal(kontextVollFuer("gibt-es-nicht"), false);
  assert.equal(kontextVollFuer(""), false);
});

test("die Schwelle liegt zwischen Flash und Haiku, mit Abstand nach beiden Seiten", () => {
  const flash = preisFuer("deepseek/deepseek-v4-flash-0731").ein;
  const haiku = preisFuer("claude-haiku-4-5").ein;
  assert.ok(flash < VOLLER_KONTEXT_MAX_PREIS, `Flash ${flash} muss unter ${VOLLER_KONTEXT_MAX_PREIS} liegen`);
  assert.ok(haiku > VOLLER_KONTEXT_MAX_PREIS, `Haiku ${haiku} muss ueber ${VOLLER_KONTEXT_MAX_PREIS} liegen`);
  // Kein Modell darf genau auf der Schwelle liegen: dort waere die Zuordnung
  // eine Rundungsfrage statt einer Entscheidung.
  for (const id of Object.keys(PREISE)) {
    assert.notEqual(preisFuer(id).ein, VOLLER_KONTEXT_MAX_PREIS, `${id} liegt genau auf der Schwelle`);
  }
});

test("jedes Modell in der Preistabelle bekommt eine eindeutige Antwort", () => {
  for (const id of Object.keys(PREISE)) {
    assert.equal(typeof kontextVollFuer(id), "boolean", id);
  }
});
