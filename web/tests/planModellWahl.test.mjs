// Die Plan-Wahl ist seit Phase 1 des GLM-Umbaus (27.08.2026) WIEDER eine
// Athletenwahl — dieser Test hielt vorher das Gegenteil fest.
//
// Geschichte, damit niemand sie rueckwaerts liest: am 18.08. wurde "plan"
// bewusst aus den waehlbaren Feldern genommen ("die Aufteilung rollend/
// vollstaendig haengt an der ARCHITEKTUR — Batch gibt es nur bei Anthropic").
// Das Argument traegt seit der GLM-Vorgabe nicht mehr: der Direktweg laeuft
// in Sekunden, und `batch` ergibt sich in route() aus dem GEWAEHLTEN Modell.
// Die Kopplung ist also im Code abgebildet statt durch das Fehlen des Feldes
// erzwungen. Was dieser Test weiterhin verhindert: eine Wahl, die wirkt, aber
// nirgends sichtbar ist oder beim Speichern lautlos verschwindet — der
// urspruengliche Produktionsfehler (Flash stand unsichtbar in der Spalte).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FELD_AUFGABEN, FELD_TEXTE, MODELL_FELDER } from "../lib/llm/modellWahl.ts";
import { route } from "../lib/modelRouting.ts";
import { GLM, PRO, SONNET } from "../lib/llm/modelle.ts";

process.env.ENABLE_OPENROUTER = "1";

const ohneKommentare = (p) =>
  readFileSync(new URL(p, import.meta.url), "utf8")
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("//") && !l.trimStart().startsWith("*"))
    .join("\n");

test("Plan-Modell ist wieder eine Athletenwahl — vollstaendig verdrahtet", async (t) => {
  await t.test("'plan' steht in ALLEN drei Feld-Listen", () => {
    assert.ok(MODELL_FELDER.includes("plan"), "MODELL_FELDER fuehrt plan nicht");
    assert.ok("plan" in FELD_AUFGABEN, "FELD_AUFGABEN fuehrt plan nicht");
    assert.ok("plan" in FELD_TEXTE, "FELD_TEXTE fuehrt plan nicht");
  });

  await t.test("die drei Listen sind untereinander vollstaendig", () => {
    for (const f of MODELL_FELDER) {
      assert.ok(f in FELD_AUFGABEN, `${f} fehlt in FELD_AUFGABEN`);
      assert.ok(f in FELD_TEXTE, `${f} fehlt in FELD_TEXTE`);
    }
    assert.equal(Object.keys(FELD_AUFGABEN).length, MODELL_FELDER.length);
    assert.equal(Object.keys(FELD_TEXTE).length, MODELL_FELDER.length);
  });

  await t.test("Vorgabe: GLM direkt, ohne Batch, mit effort medium", () => {
    const r = route("plan", undefined, { fremdErlaubt: true });
    assert.equal(r.model, GLM);
    assert.equal(r.batch, false, "ein fremdes Modell darf nie in den Batch-Pfad");
    assert.equal(r.reasoning, "medium", "der Plan faehrt medium, nicht den Grundgeruest-Default low");
  });

  await t.test("ohne fremdErlaubt bleibt alles beim Alten: Sonnet ueber Batch", () => {
    const r = route("plan", undefined, {});
    assert.equal(r.model, SONNET);
    assert.equal(r.batch, true);
    assert.equal(r.reasoning, undefined, "Anthropic steuert Denken ueber thinking, nicht reasoning");
  });

  await t.test("eine Anthropic-Wahl schaltet den Batch-Weg wieder ein", () => {
    const r = route("plan", undefined, { fremdErlaubt: true, wahl: { plan: SONNET }, wahlHerkunft: { plan: "user_override" } });
    assert.equal(r.model, SONNET);
    assert.equal(r.batch, true, "batch haengt am gewaehlten Modell");
    assert.equal(r.entscheidung.herkunft, "user_override");
  });

  await t.test("eine Pro-Wahl laeuft direkt, ohne Batch", () => {
    const r = route("plan", undefined, { fremdErlaubt: true, wahl: { plan: PRO } });
    assert.equal(r.model, PRO);
    assert.equal(r.batch, false);
  });

  await t.test("eine Haiku-Wahl geht ueber Batch — und der Request traegt Haikus Denk-Form", async () => {
    // Review-Befund: der Batch-Weg baute mit denken=true modellblind
    // `{type:"adaptive"}` — das lehnt Haiku 4.5 ab (braucht budget_tokens).
    // Jeder Batch-Request der Haiku-Wahl waere gescheitert.
    const HAIKU = "claude-haiku-4-5";
    const r = route("plan", undefined, { fremdErlaubt: true, wahl: { plan: HAIKU } });
    assert.equal(r.model, HAIKU);
    assert.equal(r.batch, true, "Haiku ist Anthropic — Batch-Weg");
    const { bauePlanRequest } = await import("../lib/phasePlan.ts");
    const haikuReq = bauePlanRequest("K", "2026-08-27", HAIKU, true);
    assert.deepEqual(haikuReq.thinking, { type: "enabled", budget_tokens: 4096 });
    const sonnetReq = bauePlanRequest("K", "2026-08-27", SONNET, true);
    assert.deepEqual(sonnetReq.thinking, { type: "adaptive" });
    const ohneDenken = bauePlanRequest("K", "2026-08-27", HAIKU, false);
    assert.deepEqual(ohneDenken.thinking, { type: "disabled" });
  });

  await t.test("der rollende Plantag folgt der Plan-Wahl (seit Phase 2)", () => {
    // Neuaufbau und rollender Tag sind dieselbe fachliche Entscheidung und
    // teilen sich das Feld — /admin-Anzeige (FELD_AUFGABEN) und Verhalten
    // (route) muessen dabei dasselbe sagen.
    assert.ok(FELD_AUFGABEN.plan.includes("plan-roll"), "plan-roll haengt nicht mehr am Feld");
    const ohne = route("plan-roll", undefined, { fremdErlaubt: true });
    assert.equal(ohne.model, GLM, "Vorgabe seit Phase 2: GLM");
    const mit = route("plan-roll", undefined, { fremdErlaubt: true, wahl: { plan: SONNET }, wahlHerkunft: { plan: "user_override" } });
    assert.equal(mit.model, SONNET, "die Plan-Wahl muss auch den rollenden Tag steuern");
    assert.equal(mit.batch, false, "der rollende Tag laeuft IMMER direkt — Batch gehoert nur dem Neuaufbau");
    assert.equal(mit.entscheidung.herkunft, "user_override");
    // Review-Befund Phase 2: denkenFuer() gab Sonnet hier {type:"adaptive"} —
    // adaptives Denken zaehlt gegen dieselben 8000 Tokens wie die JSON-Antwort
    // (Session 31/37), waehrend der plan-Zweig es fuer Sonnet bewusst
    // abschaltet. Beide Plan-Zweige muessen dieselbe Denk-Form fahren.
    assert.deepEqual(mit.thinking, { type: "disabled" }, "Sonnet darf am rollenden Tag nicht adaptiv denken");
    const mitHaiku = route("plan-roll", undefined, { fremdErlaubt: true, wahl: { plan: "claude-haiku-4-5" } });
    assert.equal(mitHaiku.thinking?.type, "enabled", "Haiku braucht seine budget_tokens-Form (pre-adaptiv)");
  });

  await t.test("die anderen Felder wirken unveraendert (Regression)", () => {
    const chat = route("chat", undefined, { wahl: { chat: "claude-sonnet-5" }, fremdErlaubt: false });
    assert.equal(chat.model, "claude-sonnet-5", "die Chat-Wahl wirkt nicht mehr");
    const bild = route("vision", undefined, { wahl: { bild: "claude-haiku-4-5" }, fremdErlaubt: false });
    assert.equal(bild.model, "claude-haiku-4-5", "die Bild-Wahl wirkt nicht mehr");
  });

  await t.test("Speichern schreibt planModel, Laden liest es — beide Richtungen", () => {
    // Der urspruengliche Produktionsfehler war eine halbe Verdrahtung:
    // gelesen, aber nie geschrieben und nie angezeigt. Beide Regexe halten
    // die VOLLE Verdrahtung fest.
    const code = ohneKommentare("../lib/llm/modellWahl.ts");
    assert.ok(/planModel:\s*wahl\.plan/.test(code), "speichereAthletenWahl schreibt planModel nicht");
    assert.ok(/plan:\s*row\.planModel/.test(code), "ladeAthletenWahl liest planModel nicht");
    const routing = ohneKommentare("../lib/modelRouting.ts");
    assert.ok(/wahl\?\.plan/.test(routing), "das Routing liest die Plan-Wahl nicht");
  });
});
