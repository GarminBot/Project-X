// Die Morgennachricht darf das Gate nicht selbst rechnen.
//
// In lib/briefing.ts stand eine ZWEITE Gate-Berechnung fuer die heutige
// Einheit — mit zwei hart gesetzten Eingaben:
//
//   returnToTraining: false      // Abschnitt 11 (Wiedereinstieg)
//   phase: "aufbau"              // 7.2 (Taper)
//
// Beides leitet lib/coach.ts fuer denselben Athleten ab. In der
// Morgennachricht waren Wiedereinstieg und Taper-Steuerung damit per
// Konstruktion tot: ein Athlet in der Wettkampfwoche bekam morgens die
// Aufbau-Regel, ein Athlet nach vier Wochen Pause die Regel fuer einen
// Durchtrainierten.
//
// Repariert durch WEGLASSEN: der korrekt parametrierte Block
// "## Gate fuer die naechsten Einheiten" steht ohnehin unbedingt im
// <athlete_context> DERSELBEN Anfrage und deckt den heutigen Tag mit ab.
// Dieser Test haelt fest, dass keine dritte Rechenstelle zurueckkommt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const briefing = readFileSync(new URL("../lib/briefing.ts", import.meta.url), "utf8");
/** Nur der Code — sonst schlagen die Muster auf dem Kommentar an, der die Reparatur erklaert. */
const briefingCode = briefing
  .split("\n")
  .filter((l) => !l.trimStart().startsWith("//"))
  .join("\n");
const coach = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");

test("Briefing-Gate", async (t) => {
  await t.test("lib/briefing.ts ruft das Gate nicht mehr selbst auf", () => {
    for (const name of ["gateFuerEinheit", "gateText", "tsbTrend"]) {
      assert.ok(!briefingCode.includes(`${name}(`), `${name}( steht wieder in briefing.ts`);
    }
  });

  await t.test("und setzt damit auch keine Gate-Eingabe mehr hart", () => {
    assert.ok(!/returnToTraining:\s*false/.test(briefingCode), "returnToTraining ist wieder hart gesetzt");
    assert.ok(!/phase:\s*"aufbau"/.test(briefingCode), 'phase: "aufbau" ist wieder hart gesetzt');
  });

  await t.test("der Prompt verweist auf den Gate-Block im Kontext", () => {
    // Sonst zeigt die Anweisung auf eine Zeile, die es nicht mehr gibt.
    assert.ok(briefing.includes("Gate fuer die naechsten Einheiten"), "Prompt nennt den Kontext-Block nicht");
    assert.ok(!briefing.includes('"Empfehlung fuer heute"'), "Prompt verweist noch auf die entfernte Zeile");
  });

  await t.test("lib/coach.ts leitet beide Eingaben weiterhin ab, statt sie zu setzen", () => {
    const block = coach.slice(coach.indexOf("const gateTage"), coach.indexOf("const gateUebersicht"));
    assert.ok(block.length > 100, "gateTage-Block nicht gefunden");
    assert.ok(/returnToTraining,/.test(block), "coach.ts setzt returnToTraining nicht mehr aus der Ableitung");
    assert.ok(/phase:\s*zyklusphase/.test(block), "coach.ts setzt phase nicht mehr aus der Ableitung");
  });

  await t.test("der Kontext-Block steht unbedingt und deckt heute ab", () => {
    // Die ganze Reparatur haengt daran. Waere er hinter compact/tiefe
    // versteckt oder begaenne er erst morgen, waere das Weglassen ein Verlust.
    assert.ok(coach.includes("${gateUebersicht}"), "gateUebersicht wird nicht mehr gerendert");
    const zeile = coach.split("\n").find((l) => l.includes("${gateUebersicht}"));
    assert.ok(!/\?|&&/.test(zeile), `gateUebersicht steht bedingt: ${zeile}`);
    const block = coach.slice(coach.indexOf("const gateTage"), coach.indexOf("const gateUebersicht"));
    assert.ok(block.includes("d.date >= today"), "gateTage filtert heute weg");
  });
});
