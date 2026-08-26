// Ein Speichern auf /admin fror ALLE Schwellen ein.
//
// Das Formular fuellt jedes Feld mit dem aktuellen Wert vor. Ein Speichern
// schickte also immer alle 29 Schluessel zurueck, und speichereEngineSettings
// legte das Ergebnis unveraendert ab. Ab diesem Moment war jede Code-Vorgabe
// von der gespeicherten Zeile ueberstimmt — dauerhaft, und ohne dass es
// irgendwo aufgefallen waere.
//
// IN PRODUKTION IST GENAU DAS PASSIERT. Die Zeile vom 08.08. trug 27
// Schluessel; vier davon wichen von den heutigen Code-Werten ab:
//
//   memoryBudgetZeichen  600 statt 2000
//   memoryBasisAnzahl      6 statt 10
//   memoryMaxZeichen     200 statt 400
//   werkzeugeNachladen     1 statt 0  (Einstellung inzwischen entfernt)
//
// Die ersten drei sind das Gedaechtnis-Budget des Coachs — jemand hat es im
// Code spaeter angehoben, und es wirkte nie. (Praktisch gedaempft dadurch,
// dass ein guenstiges Modell ueber kontextVollFuer ohnehin das ganze
// Gedaechtnis bekommt; auf Sonnet, das die Bildanalyse fahren muss, wirkt es.)
//
// Schlimmer war der Knopf "Alles zurueck auf die Vorgaben aus dem Code": er
// schrieb STANDARD_ENGINE_SETTINGS in die Zeile und erzeugte damit genau den
// Zustand, den er beseitigen sollte.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("Einstellungen frieren die Code-Vorgaben nicht mehr ein", async (t) => {
  await t.test("gespeichert wird nur, was von der Vorgabe abweicht", () => {
    const s = lies("../lib/engines/settings.ts");
    const i = s.indexOf("export async function speichereEngineSettings");
    assert.ok(i > 0, "speichereEngineSettings ist weg");
    const block = s.slice(i, s.indexOf("\n}", i));
    assert.ok(
      /=== \(STANDARD_ENGINE_SETTINGS as Record<string, number>\)\[key\]\) continue;/.test(block),
      "der Vergleich gegen die Code-Vorgabe fehlt — die Zeile friert wieder alles ein",
    );
    assert.ok(
      !/const neu: EngineSettings = \{ \.\.\.aktuell, \.\.\.patch \};/.test(block),
      "der alte Rundum-Merge ist zurueck",
    );
  });

  await t.test("Zuruecksetzen leert die Zeile, statt die Vorgaben hineinzuschreiben", () => {
    const a = lies("../lib/adminActions.ts");
    const i = a.indexOf("export async function resetEngineSettingsAction");
    assert.ok(i > 0, "resetEngineSettingsAction ist weg");
    const block = a.slice(i, a.indexOf("\n}", i));
    assert.ok(/leereEngineSettings\(/.test(block), "das Zuruecksetzen leert die Zeile nicht");
    assert.ok(
      !/speichereEngineSettings\(STANDARD_ENGINE_SETTINGS/.test(block),
      "der Knopf schreibt wieder alle Vorgaben in die Zeile",
    );

    const s = lies("../lib/engines/settings.ts");
    const j = s.indexOf("export async function leereEngineSettings");
    assert.ok(j > 0, "leereEngineSettings fehlt");
    const lb = s.slice(j, s.indexOf("\n}", j));
    assert.ok(/settings: \{\}/.test(lb), "geleert wird nicht wirklich auf {}");
  });

  await t.test("die Aufloesung fuellt weiterhin mit den Vorgaben auf (Regression)", () => {
    // Der halbe Bestand steht danach nicht mehr in der Zeile — die Engines
    // duerfen davon nichts merken.
    const s = lies("../lib/engines/settings.ts");
    const i = s.indexOf("export async function ladeEngineSettings");
    const block = s.slice(i, s.indexOf("\n}", i));
    assert.ok(/\{ \.\.\.STANDARD_ENGINE_SETTINGS \}/.test(block), "die Vorgaben werden nicht mehr aufgefuellt");
  });

  await t.test("jede Schwelle hat einen Text und eine Grenze", () => {
    // Sonst rendert das Feld ohne Beschriftung, oder saveEngineSettingsAction
    // greift auf GRENZEN[key] ins Leere und laesst jeden Wert durch.
    const s = lies("../lib/engines/settings.ts");
    const std = /export const STANDARD_ENGINE_SETTINGS[^=]*=\s*\{([\s\S]*?)\n\};/.exec(s)[1];
    const keys = [...std.matchAll(/^\s*([a-zA-Z]+):/gm)].map((m) => m[1]);
    assert.ok(keys.length > 20, `nur ${keys.length} Schwellen gefunden — der Ausdruck greift nicht mehr`);

    const texte = /export const EINSTELLUNGS_TEXTE[^=]*=\s*\{([\s\S]*?)\n\};/.exec(s)[1];
    const grenzen = /export const GRENZEN[^=]*=\s*\{([\s\S]*?)\n\};/.exec(s)[1];

    for (const k of keys) {
      assert.ok(new RegExp(`^\\s*${k}:`, "m").test(texte), `${k} hat keinen Text`);
      assert.ok(new RegExp(`^\\s*${k}:`, "m").test(grenzen), `${k} hat keine Plausibilitaetsgrenze`);
    }
  });
});

test("kontextVollFuer sagt, was es wirklich prueft", async (t) => {
  await t.test("der Kommentar behauptet kein Kontextfenster mehr", () => {
    // Geprueft wird maxOutput. Ein Feld fuer das Fenster gibt es in der
    // Tabelle nicht — der alte Kommentar las sich, als gaebe es eins.
    const s = lies("../lib/llm/modelle.ts");
    const i = s.indexOf("export function kontextVollFuer");
    const block = s.slice(i, s.indexOf("\n}", i));
    assert.ok(/AUSGABEGRENZE, NICHT DAS KONTEXTFENSTER/.test(block), "die Klarstellung fehlt");
    assert.ok(/m\.maxOutput >= 32_000/.test(block), "die Bedingung selbst ist weg");
  });

  await t.test("die Tabelle hat weiterhin kein Fenster-Feld — sonst gehoert es benutzt", () => {
    const s = lies("../lib/llm/modelle.ts");
    const typ = s.slice(s.indexOf("export type Modell = {"), s.indexOf("\n};", s.indexOf("export type Modell = {")));
    assert.ok(
      !/kontextFenster/.test(typ),
      "die Tabelle fuehrt jetzt ein Kontextfenster — dann soll kontextVollFuer es auch pruefen",
    );
  });
});

test("die gespeicherte Zeile wird beim LESEN geprueft", async (t) => {
  // Vorher galt jeder endliche Zahlenwert aus der Datenbank ungeprueft. Die
  // Plausibilitaetsgrenzen lagen in lib/adminActions.ts und griffen damit nur
  // im Formularpfad — ein Wert, der auf anderem Weg in die Zeile kam, schaltete
  // seinen Alarm still ab.
  const s = lies("../lib/engines/settings.ts");
  const block = s.slice(s.indexOf("export async function ladeEngineSettings"));
  const rumpf = block.slice(0, block.indexOf("\n}"));

  await t.test("ein Wert ausserhalb seiner Grenze wird verworfen", () => {
    assert.ok(/GRENZEN\[key as keyof EngineSettings\]/.test(rumpf), "die Grenze wird beim Lesen nicht geprueft");
    assert.ok(/value < min \|\| value > max/.test(rumpf), "der Bereichsvergleich fehlt");
    assert.ok(/console\.warn/.test(rumpf), "ein verworfener Wert verschwindet lautlos");
  });

  await t.test("ein abgeschaffter Schluessel wird ignoriert", () => {
    // Sonst ueberlebt er jede Aenderung: gelesen, aufgefuellt, beim naechsten
    // Speichern zurueckgeschrieben.
    assert.ok(/!\(key in STANDARD_ENGINE_SETTINGS\)/.test(rumpf), "unbekannte Schluessel werden weiterhin uebernommen");
  });

  await t.test("die Grenzen stehen dort, wo gelesen wird", () => {
    assert.ok(/export const GRENZEN/.test(s), "GRENZEN ist nicht in settings.ts");
    const a = lies("../lib/adminActions.ts");
    assert.ok(!/^const GRENZEN/m.test(a), "in adminActions.ts steht wieder eine eigene Kopie");
    assert.ok(/GRENZEN,/.test(a) || /GRENZEN\b/.test(a), "adminActions.ts benutzt die Grenzen nicht mehr");
  });
});
