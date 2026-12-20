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
import { GLM, PLAN_1214, PRO, SONNET } from "../lib/llm/modelle.ts";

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

  // Seit dem 20.12.2026 1214 statt GLM (Betreiber-Entscheid nach echten
  // Neuaufbauten, blind 6.75 gegen 5.75), Denken high, Grenze 100'000.
  await t.test("Vorgabe: 1214 direkt, ohne Batch, mit effort high und 100'000 Tokens", () => {
    const r = route("plan", undefined, { fremdErlaubt: true });
    assert.equal(r.model, PLAN_1214);
    assert.equal(r.batch, false, "ein fremdes Modell darf nie in den Batch-Pfad");
    assert.equal(r.reasoning, "high", "gemessen und bewertet ist nur high");
    assert.equal(r.maxTokens, 100_000, "mit 16'000 wurden 3 von 4 Plaenen abgeschnitten");
  });

  await t.test("faellt 1214 aus, plant GLM", async () => {
    const { rueckfallModellFuer } = await import("../lib/llm/modelle.ts");
    assert.equal(rueckfallModellFuer(PLAN_1214), GLM);
  });

  await t.test("das geroutete maxTokens kommt beim Planaufruf an", () => {
    // Bis zum 20.12.2026 nahm der Aufruf immer den Deckel aus bauePlanRequest
    // (16'000) — das Routing-Feld kam nie an.
    const phase = ohneKommentare("../lib/phasePlan.ts");
    assert.match(phase, /maxTokens: Math\.max\(req\.max_tokens, maxTokens \?\? 0\)/);
    const plan = ohneKommentare("../lib/plan.ts");
    const aufrufe = plan.match(/generatePlanFromKnowledge\([\s\S]*?\);/g) ?? [];
    assert.equal(aufrufe.length, 2, "Erst- und Zweitversuch");
    for (const a of aufrufe) assert.match(a, /planRouting\.maxTokens/, a.slice(0, 120));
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
    const FENSTER = { von: "2026-08-27", genauBis: "2026-08-30", bis: "2026-09-06" };
    const haikuReq = bauePlanRequest("K", FENSTER, HAIKU, true);
    assert.deepEqual(haikuReq.thinking, { type: "enabled", budget_tokens: 4096 });
    const sonnetReq = bauePlanRequest("K", FENSTER, SONNET, true);
    assert.deepEqual(sonnetReq.thinking, { type: "adaptive" });
    const ohneDenken = bauePlanRequest("K", FENSTER, HAIKU, false);
    assert.deepEqual(ohneDenken.thinking, { type: "disabled" });
  });

  await t.test("das Feld steuert nur noch den Neuaufbau — den rollenden Tag gibt es nicht mehr", () => {
    // Bis zum 12.11.2026 teilten sich Neuaufbau und rollender Tag ("plan-roll")
    // das Feld. Seither ist auch die Wochenplanung ein Neuaufbau (lib/planFenster.ts):
    // eine Aufgabe, ein Feld, und /admin zeigt nichts, was nicht mehr laeuft.
    assert.deepEqual(FELD_AUFGABEN.plan, ["plan"]);
    const mit = route("plan", undefined, { fremdErlaubt: true, wahl: { plan: SONNET }, wahlHerkunft: { plan: "user_override" } });
    assert.equal(mit.model, SONNET, "die Plan-Wahl steuert die Wochenplanung");
    assert.equal(mit.entscheidung.herkunft, "user_override");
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
