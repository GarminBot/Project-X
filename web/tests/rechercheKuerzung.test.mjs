// Punkt 6 der Datenmodell-Session (07.09.2026): eine an der Ausgabegrenze
// abgeschnittene Rechercheantwort war ein Totalausfall.
//
// Bei GLM zaehlt das Denken gegen max_tokens. Reichte die Luft nicht, endete
// das JSON mitten im Satz, JSON.parse warf, frag() gab null zurueck — und der
// Coach las "Die Websuche ist fehlgeschlagen", obwohl Suche und Modell
// funktioniert hatten. Jetzt: GENAU EIN zweiter Versuch mit mehr Luft und der
// Bitte um Kuerze. Hier haengt: dass er kommt, wann er kommt, wann er NICHT
// kommt (Budget, Transport, bewusst leere Antwort), und dass es nie ein
// dritter wird.
import { test } from "node:test";
import assert from "node:assert/strict";
import { frag } from "../lib/recherche.ts";
import { BudgetUeberschritten } from "../lib/llm/kontext.ts";

const WAHL = { model: "z-ai/glm-5.3-flash", grund: "test", thinking: undefined };
const USAGE = { input_tokens: 10, output_tokens: 5 };
const VOLLTEXT = "Der Zürich Marathon 2027 findet am 18. April statt.";
const VOLL = JSON.stringify({ antwort: VOLLTEXT, benutzt: [], belastbarkeit: "mittel", hinweis: null });
const ABGESCHNITTEN = '{"antwort":"Der Zürich Marathon 2027 fin';

/** Attrappe fuer strukturierterAufruf: zeichnet jeden Aufruf auf, antwortet der Reihe nach. */
function attrappe(antworten) {
  const aufrufe = [];
  const fn = async (p) => {
    aufrufe.push(p);
    const n = antworten[Math.min(aufrufe.length - 1, antworten.length - 1)];
    if (n instanceof Error) throw n;
    return { text: n.text, stopReason: n.stopReason === undefined ? "end_turn" : n.stopReason, usage: USAGE, model: p.model, dauerMs: 1 };
  };
  return { fn, aufrufe };
}

const anfrage = (fn) => ({ frage: "Wann ist der Zürich Marathon 2027?", suchbegriff: "zurich marathon 2027", aufruf: fn });

test("abgeschnittenes JSON: ein zweiter, kuerzerer Versuch — und die Antwort kommt an", async () => {
  const { fn, aufrufe } = attrappe([{ text: ABGESCHNITTEN, stopReason: "max_tokens" }, { text: VOLL }]);
  const r = await frag(anfrage(fn), WAHL, "SYSTEM", "Frage: …", {});
  assert.equal(r?.antwort, VOLLTEXT);
  assert.equal(aufrufe.length, 2, "genau zwei Aufrufe");
  assert.equal(aufrufe[0].maxTokens, 1500);
  assert.ok(aufrufe[1].maxTokens > aufrufe[0].maxTokens, "der zweite Versuch bekommt mehr Luft");
  assert.ok(aufrufe[1].system.startsWith("SYSTEM"), "die Anweisung bleibt, sie wird ergaenzt");
  assert.match(aufrufe[1].system, /KNAPP/, "und bittet um Kuerze");
  assert.equal(aufrufe[0].system, "SYSTEM", "der erste Versuch traegt die Bitte NICHT");
  for (const a of aufrufe) {
    assert.equal(a.label, "recherche");
    assert.equal(a.notwendig, false, "beide sind Nebenaufrufe");
    assert.equal(a.model, WAHL.model);
  }
  assert.deepEqual(aufrufe[1].webSuche, aufrufe[0].webSuche, "die Websuche-Einstellung wandert unveraendert mit");
  assert.deepEqual(aufrufe[0].webSuche, { treffer: 4, nurFachdomains: undefined });
});

test("vollstaendige Antwort: genau ein Aufruf", async () => {
  const { fn, aufrufe } = attrappe([{ text: VOLL }]);
  const r = await frag(anfrage(fn), WAHL, "SYSTEM", "Frage: …");
  assert.equal(r?.antwort, VOLLTEXT);
  assert.equal(aufrufe.length, 1);
  assert.equal("webSuche" in aufrufe[0], false, "ohne Websuche-Option kein webSuche-Feld");
});

test("unlesbares JSON zaehlt als abgeschnitten, auch wenn der Anbieter keinen Grund meldet", async () => {
  const { fn, aufrufe } = attrappe([{ text: ABGESCHNITTEN, stopReason: null }, { text: VOLL }]);
  const r = await frag(anfrage(fn), WAHL, "SYSTEM", "Frage: …");
  assert.equal(r?.antwort, VOLLTEXT);
  assert.equal(aufrufe.length, 2);
});

test("lesbares, aber leeres JSON an der Grenze: das Denken hat alles gefressen — zweiter Versuch", async () => {
  const { fn, aufrufe } = attrappe([{ text: "{}", stopReason: "max_tokens" }, { text: VOLL }]);
  const r = await frag(anfrage(fn), WAHL, "SYSTEM", "Frage: …");
  assert.equal(r?.antwort, VOLLTEXT);
  assert.equal(aufrufe.length, 2);
});

test("leeres JSON OHNE Grenze ist eine bewusst leere Antwort: null, kein zweiter Versuch", async () => {
  const { fn, aufrufe } = attrappe([{ text: '{"antwort":"","belastbarkeit":"niedrig","hinweis":null}', stopReason: "end_turn" }]);
  assert.equal(await frag(anfrage(fn), WAHL, "SYSTEM", "Frage: …"), null);
  assert.equal(aufrufe.length, 1);
});

test("zweimal abgeschnitten: null — und nie ein dritter Versuch", async () => {
  const { fn, aufrufe } = attrappe([{ text: ABGESCHNITTEN, stopReason: "max_tokens" }]);
  assert.equal(await frag(anfrage(fn), WAHL, "SYSTEM", "Frage: …"), null);
  assert.equal(aufrufe.length, 2, "genau zwei, kein dritter");
});

test("Budget erschoepft: null, kein zweiter Versuch — der liefe in denselben Fehler", async () => {
  const { fn, aufrufe } = attrappe([new BudgetUeberschritten("recherche", 2, 2)]);
  assert.equal(await frag(anfrage(fn), WAHL, "SYSTEM", "Frage: …"), null);
  assert.equal(aufrufe.length, 1);
});

test("Transportfehler: null, kein zweiter Versuch", async () => {
  const { fn, aufrufe } = attrappe([new Error("fetch failed")]);
  assert.equal(await frag(anfrage(fn), WAHL, "SYSTEM", "Frage: …"), null);
  assert.equal(aufrufe.length, 1);
});

test("Fachdomain-Filter bleibt auf dem zweiten Versuch erhalten", async () => {
  const { fn, aufrufe } = attrappe([{ text: ABGESCHNITTEN, stopReason: "max_tokens" }, { text: VOLL }]);
  await frag(anfrage(fn), WAHL, "SYSTEM", "Frage: …", { nurFachdomains: true });
  assert.equal(aufrufe.length, 2);
  assert.deepEqual(aufrufe[1].webSuche, { treffer: 4, nurFachdomains: true });
});

test("die Wiederholung meldet sich im Log, statt still zu passieren", async () => {
  const gesehen = [];
  const alt = console.warn;
  console.warn = (...a) => gesehen.push(a.join(" "));
  try {
    const { fn } = attrappe([{ text: ABGESCHNITTEN, stopReason: "max_tokens" }, { text: VOLL }]);
    await frag(anfrage(fn), WAHL, "SYSTEM", "Frage: …");
  } finally {
    console.warn = alt;
  }
  assert.equal(gesehen.length, 1);
  assert.match(gesehen[0], /abgeschnitten/);
  assert.match(gesehen[0], /3000/);
});
