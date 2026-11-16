// Grundmodell nach Sportart (Fynns Delta vom 14.11.2026): Laufen, Triathlon, Langlauf, Rad und MTB
// planen kontinuierlich, ohne Blockwoche; Hyrox, MX, Fussball und Fitness behalten ihren Zyklus.
//
// Die Rechnung pruefen masters, deloadwoche, intensitaet, planPruefKontext, mehrsport und saison.
// Hier steht, was sonst niemand prueft: dass kein Text, den Modell oder Athlet lesen, die
// Blockwoche weiter verspricht, die es fuer diese Sportarten nicht mehr gibt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { grundmodell, mitAusdauerkern } from "../lib/grundmodell.ts";
import { LEVELS, getCocktail, mesocyclePhase } from "../lib/framework.ts";
import { schwellenFormatText } from "../lib/schwellenFormat.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const KONTINUIERLICH = ["laufsport", "triathlon", "ski", "radsport", "mtb"];
const EIGEN = ["hyrox", "mx", "fussball", "fitness"];

test("die Zuordnung: fuenf Sportarten mit Ausdauerkern, vier mit eigenem Zyklus", () => {
  for (const s of KONTINUIERLICH) {
    assert.equal(grundmodell(s), "kontinuierlich", s);
    assert.equal(mitAusdauerkern(s), true, s);
  }
  for (const s of [...EIGEN, null, undefined, "golf"]) {
    assert.equal(grundmodell(s), "eigen", String(s));
    assert.equal(mitAusdauerkern(s), false, String(s));
  }
});

test("die Phase im Rueckfall: 'Aufbau' statt 'HIT-Block' und 'LIT' — in jeder Rotationswoche", () => {
  for (const s of KONTINUIERLICH) {
    for (const w of [1, 2, 3, 4]) {
      const p = mesocyclePhase(w, "amateur", null, s);
      assert.match(p.label, /^Aufbau/, `${s} Woche ${w}`);
      assert.doesNotMatch(`${p.label} ${p.focus}`, /HIT-Block|1 HIT-\/Schwelleneinheit|Block/, `${s} Woche ${w}`);
    }
  }
  assert.equal(mesocyclePhase(1, "amateur", null, "hyrox").label, "HIT-Block");
  assert.equal(mesocyclePhase(1, "einsteiger", null, "laufsport").label, "Lineare Progression");
});

test("die Level-Beschreibung auf /profil verspricht kein 3:1-Blockmodell", () => {
  for (const l of LEVELS) assert.doesNotMatch(l.description, /Blockmodell|3:1/, l.id);
  assert.match(LEVELS.find((l) => l.id === "amateur").description, /jede Woche Qualitätsreize nach deinen Wochenstunden/);
});

test("die Cocktails der Sportarten mit Ausdauerkern nennen keine Blockwoche", () => {
  for (const s of KONTINUIERLICH) {
    for (const l of ["amateur", "elite"]) {
      const c = getCocktail(s, l);
      assert.doesNotMatch(`${c.lit} ${c.hit}`, /Blockwoche|in der Blockwoche|1× Schwelle|1 Schwelleneinheit/, `${s}/${l}`);
    }
  }
});

test("die Planungsregeln: Schluessel-Tag, Saisonphase und Masters passen zum neuen Modell", () => {
  const plan = lies("../lib/phasePlan.ts");
  assert.match(plan, /"schluessel" fuellst du mit einem Qualitaetsreiz der Woche \(Schwelle, VO2max oder Wettkampftempo; in einer Blockwoche HIT\)/);
  assert.doesNotMatch(plan, /je nach Zykluswoche mit HIT \(Blockwoche\) oder Schwelle \(LIT-Woche\)/);
  assert.match(plan, /der Wochenrhythmus der Sportart \(Umfang, Entlastung, Test; bei Hyrox, MX, Fussball und Fitness auch die Blockwoche\)/);
  // Die Masters-Regel der Planung sagt dasselbe wie die Masters-Zeile im Kontext (seit dem 11.11.2026
  // hoechstens 14 Tage zwischen zwei VO2max-Reizen). Bis zum 16.11. stand hier "alle 2-3 Wochen".
  assert.match(plan, /- MASTERS \(R-83, 1\.3\): [^\n]*mind\. alle 1-2 Wochen \(hoechstens 14 Tage Abstand\)/);
  assert.doesNotMatch(plan, /alle 2-3 Wochen ein echter VO2max-Reiz/);
  assert.match(lies("../lib/skeleton.ts"), /schluessel = ein Qualitaetsreiz der Woche \(Schwelle, VO2max oder Wettkampftempo; in einer Blockwoche HIT\)/);
});

test("die Format-Rotation rotiert von Woche zu Woche, nicht 'ueber die Bloecke'", () => {
  const text = schwellenFormatText({
    gilt: true,
    format: { name: "Langintervalle", struktur: "3 x 10 Min", band: "an der Schwelle", pause: "2 Min", zweck: "Test" },
    blockwoche: 1,
    naechstes: "Kurzintervalle",
  });
  assert.match(text, /rotiert bewusst von Woche zu Woche \(naechste Woche: Kurzintervalle\)/);
  assert.doesNotMatch(text, /Blockwoche|Bloecke/);
});

test("feste Texte an Athleten versprechen keine Blockwoche", () => {
  for (const datei of ["../lib/zustandstexte.ts", "../lib/fundament.ts"]) {
    const ohneKommentare = lies(datei)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split("\n")
      .filter((l) => !/^\s*(\/\/|\*)/.test(l))
      .join("\n");
    assert.doesNotMatch(ohneKommentare, /Blockwoche/, datei);
  }
});
