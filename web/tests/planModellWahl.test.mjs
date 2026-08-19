// Die Plan-Wahl war eine Einstellung, die wirkte, nirgends sichtbar war und
// beim naechsten Speichern lautlos verschwand.
//
// lib/llm/modellWahl.ts hat "plan" bewusst aus den waehlbaren Feldern genommen,
// mit ausfuehrlicher Begruendung: die Aufteilung rollend/vollstaendig haengt an
// der ARCHITEKTUR (Batch gibt es nur bei Anthropic, Pro lohnt nur wegen des
// kleinen Outputs beim Rollen) — "eine Athletenwahl haette dort nichts zu
// entscheiden, sondern koennte sie nur kaputtmachen".
//
// Drei Stellen zogen nicht mit:
//   1. lib/modelRouting.ts LAS opts.wahl?.plan an beiden Plan-Pfaden weiter.
//   2. speichereAthletenWahl schrieb `planModel: wahl.plan ?? null` — also bei
//      JEDEM Speichern NULL, weil kein Aufrufer das Feld setzt. Der Kommentar
//      daneben versprach zugleich, den Wert als Spur zu behalten.
//   3. FELD_AUFGABEN und FELD_TEXTE fuehrten "plan" weiter als waehlbares Feld.
//
// In Produktion stand bei einem Konto tatsaechlich Flash in der Spalte: sein
// vollstaendiger 14-Tage-Neuaufbau lief auf dem schwaechsten Modell — und zwar
// genau in dem Fall, den der Kommentar als den einen benennt, wo Sonnet den
// Aufpreis wert ist ("ein schlechter 14-Tage-Plan kostet den Athleten zwei
// Wochen, eine schlechte Chat-Antwort eine Zeile").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FELD_AUFGABEN, FELD_TEXTE, MODELL_FELDER } from "../lib/llm/modellWahl.ts";
import { route } from "../lib/modelRouting.ts";

const ohneKommentare = (p) =>
  readFileSync(new URL(p, import.meta.url), "utf8")
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("//") && !l.trimStart().startsWith("*"))
    .join("\n");

test("Plan-Modell ist keine Athletenwahl", async (t) => {
  await t.test("'plan' steht in keiner der drei Feld-Listen", () => {
    assert.ok(!MODELL_FELDER.includes("plan"), "MODELL_FELDER fuehrt plan wieder");
    assert.ok(!("plan" in FELD_AUFGABEN), "FELD_AUFGABEN fuehrt plan wieder");
    assert.ok(!("plan" in FELD_TEXTE), "FELD_TEXTE fuehrt plan wieder");
  });

  await t.test("die drei Listen sind untereinander vollstaendig", () => {
    // Sonst faellt ein Feld aus der Oberflaeche oder aus der Aufgaben-Anzeige,
    // ohne dass es auffaellt.
    for (const f of MODELL_FELDER) {
      assert.ok(f in FELD_AUFGABEN, `${f} fehlt in FELD_AUFGABEN`);
      assert.ok(f in FELD_TEXTE, `${f} fehlt in FELD_TEXTE`);
    }
    assert.equal(Object.keys(FELD_AUFGABEN).length, MODELL_FELDER.length);
    assert.equal(Object.keys(FELD_TEXTE).length, MODELL_FELDER.length);
  });

  await t.test("route nimmt DREI Parameter — sonst landet die Wahl im Budget-Slot", () => {
    // Genau dieser Fehler steckte im ersten Entwurf dieses Tests: route(aufgabe,
    // budget, opts). Ein zweistelliger Aufruf legt die Wahl im Budget ab, das
    // Routing sieht sie nie — und der Test haette bestanden, ohne irgendetwas
    // zu pruefen.
    assert.equal(route.length >= 1, true);
    const mitWahl = route("chat", undefined, { wahl: { chat: "claude-sonnet-5" }, fremdErlaubt: false });
    assert.equal(mitWahl.model, "claude-sonnet-5", "die Wahl kommt nicht im dritten Parameter an");
  });

  await t.test("eine hinterlegte Plan-Wahl aendert das Routing NICHT mehr", () => {
    const wahl = { plan: "deepseek/deepseek-v4-flash-0731" };
    const ohne = route("plan", undefined, {});
    const mit = route("plan", undefined, { wahl, wahlHerkunft: { plan: "user_override" } });
    assert.equal(mit.model, ohne.model, "die Plan-Wahl wirkt weiterhin auf den Neuaufbau");
  });

  await t.test("dasselbe fuer den rollenden Plantag", () => {
    const wahl = { plan: "deepseek/deepseek-v4-flash-0731" };
    const ohne = route("plan-roll", undefined, {});
    const mit = route("plan-roll", undefined, { wahl, wahlHerkunft: { plan: "user_override" } });
    assert.equal(mit.model, ohne.model, "die Plan-Wahl wirkt weiterhin auf den rollenden Tag");
  });

  await t.test("die anderen Felder wirken unveraendert (Regression)", () => {
    // Der Fix darf nicht die ganze Athletenwahl abschalten.
    const chat = route("chat", undefined, { wahl: { chat: "claude-sonnet-5" }, fremdErlaubt: false });
    assert.equal(chat.model, "claude-sonnet-5", "die Chat-Wahl wirkt nicht mehr");
    // Haiku statt Sonnet: die Vorgabe fuer Bilder ist Sonnet, eine Wahl muss
    // also auf ein ANDERES bildfaehiges Modell zeigen, um sichtbar zu sein.
    const bild = route("vision", undefined, { wahl: { bild: "claude-haiku-4-5" }, fremdErlaubt: false });
    assert.equal(bild.model, "claude-haiku-4-5", "die Bild-Wahl wirkt nicht mehr");
  });

  await t.test("beim Speichern wird planModel nicht mehr ueberschrieben", () => {
    // Der gespeicherte Wert ist laut Kommentar eine Spur und soll ein
    // Speichern ueberleben. Vorher stand dort `planModel: wahl.plan ?? null`.
    const code = ohneKommentare("../lib/llm/modellWahl.ts");
    assert.ok(!/planModel:\s*wahl\.plan/.test(code), "planModel wird wieder aus wahl.plan geschrieben");
    assert.ok(!/planModel:/.test(code), "planModel steht wieder in einer Schreib-Menge");
  });

  await t.test("und nicht mehr gelesen", () => {
    const code = ohneKommentare("../lib/llm/modellWahl.ts");
    assert.ok(!/plan:\s*row\.planModel/.test(code), "planModel wird wieder in die Wahl gelesen");
    const routing = ohneKommentare("../lib/modelRouting.ts");
    assert.ok(!/wahl\?\.plan/.test(routing), "das Routing liest die Plan-Wahl wieder");
  });
});
