// Die Werkzeugliste darf in keinem statischen Importkreis liegen.
//
// ── DER BEFUND (24.09.2026) ────────────────────────────────────────────────
// lib/coachTools.ts baut ALLE_WERKZEUGE beim Laden des Moduls: es liest
// SETTINGS_TOOL, RACE_TOOL, PLAN_TOOL … sofort. Fuehrt von einem dieser
// Werkzeuge ein statischer Import zurueck zu coachTools, entscheidet die
// Ladereihenfolge: wird das Werkzeug zuerst geladen, laeuft coachTools, bevor
// das Werkzeug fertig ist — "Cannot access 'SETTINGS_TOOL' before
// initialization".
//
// Die Streckensuche (AUFTRAG-STRECKE-UND-HOEHENMETER.md, Phase 2) hat genau so
// einen Kreis geschlossen: raceTool und calendar/sync → streckenSucheAblauf →
// athletenMeldung → telegram → chatbot → coachTools. Sieben Werkzeuge lagen
// danach im Kreis. Aufgefallen ist es nur, weil zwei Tests (coachStil*)
// settingsTool als erstes laden — tsc, Lint und die Tests der Streckensuche
// selbst waren gruen. Jede Route, die ein Werkzeug vor coachTools laedt,
// waere genauso gefallen.
//
// ── WAS GEPRUEFT WIRD ─────────────────────────────────────────────────────
// Der Graph der LAUFZEIT-Importe, gelesen mit dem TypeScript-Parser. Nicht
// mit: `import type`, `export type … from` und `await import()` — ein
// dynamischer Import laeuft erst im Ablauf, wenn alle Module fertig geladen
// sind. `import { type X } from …` zaehlt dagegen MIT: Node (strip-types)
// behaelt diesen Import und laedt das Modul, gemessen am 24.09.2026.
//
// Scheitert der Test, nennt er den Pfad. Den Kreis bricht man an der Kante,
// die am wenigsten traegt — meist mit einem await import() an der Stelle,
// die das Modul erst im Ablauf braucht (so in streckenSucheAblauf.ts,
// quellenAusfall.ts, uhr/pushAufgegeben.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";
import ts from "typescript";

const WURZEL = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const datei = (p) => normalize(join(WURZEL, p));
const COACH_TOOLS = datei("lib/coachTools.ts");

function aufloesen(von, spez) {
  let basis;
  if (spez.startsWith("@/")) basis = join(WURZEL, spez.slice(2));
  else if (spez.startsWith(".")) basis = join(dirname(von), spez);
  else return null; // ein Paket — liegt ausserhalb unseres Graphen
  for (const endung of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    const p = basis + endung;
    if (existsSync(p) && statSync(p).isFile()) return normalize(p);
  }
  return null;
}

/** Die Modul-Angaben der Laufzeit-Importe eines Quelltexts (unaufgeloest). */
function laufzeitSpezifizierer(text, name = "x.ts") {
  const quelle = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, false, name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const raus = [];
  for (const s of quelle.statements) {
    if (ts.isImportDeclaration(s)) {
      if (s.importClause?.isTypeOnly) continue;
      raus.push(s.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(s) && s.moduleSpecifier) {
      if (s.isTypeOnly) continue;
      raus.push(s.moduleSpecifier.text);
    }
  }
  return raus;
}

const merker = new Map();
function laufzeitImporte(pfad) {
  if (!merker.has(pfad)) {
    const spez = laufzeitSpezifizierer(readFileSync(pfad, "utf8"), pfad);
    merker.set(pfad, spez.map((s) => aufloesen(pfad, s)).filter(Boolean));
  }
  return merker.get(pfad);
}

/** Kuerzester Pfad von `start` zu `ziel` ueber Laufzeit-Importe, oder null. */
function pfad(start, ziel) {
  const vorgaenger = new Map([[start, null]]);
  const schlange = [start];
  while (schlange.length > 0) {
    const d = schlange.shift();
    for (const n of laufzeitImporte(d)) {
      if (n === ziel) {
        const weg = [ziel];
        for (let x = d; x; x = vorgaenger.get(x)) weg.push(x);
        return weg.reverse().map((p) => relative(WURZEL, p).replaceAll("\\", "/"));
      }
      if (!vorgaenger.has(n)) {
        vorgaenger.set(n, d);
        schlange.push(n);
      }
    }
  }
  return null;
}

test("der Parser trennt Laufzeit- von Typ-Importen so, wie Node es tut", () => {
  const spez = laufzeitSpezifizierer(`
    import type { A } from "./nurTyp";
    import { type B } from "./inlineTyp";
    import { c } from "./wert";
    import "./seiteneffekt";
    import {
      d,
      e,
    } from "./mehrzeilig";
    export type { F } from "./exportTyp";
    export { g } from "./reexport";
    export * from "./alles";
    async function spaeter() { return await import("./dynamisch"); }
  `);
  assert.deepEqual(spez, ["./inlineTyp", "./wert", "./seiteneffekt", "./mehrzeilig", "./reexport", "./alles"]);
});

test("die Suche findet einen Kreis, wenn es einen gibt", () => {
  // Kontrolle, damit der eigentliche Test nicht hohl gruen bleibt: telegram
  // haengt ueber chatbot an coachTools — das ist gewollt (der Bot braucht
  // die Werkzeuge) und muss hier gefunden werden.
  const weg = pfad(datei("lib/telegram.ts"), COACH_TOOLS);
  assert.ok(weg, "ein bekannter Pfad wurde nicht gefunden — dann beweist der Test unten nichts");
  assert.ok(weg.includes("lib/chatbot.ts"), weg?.join(" → "));
});

test("kein Modul, das coachTools laedt, fuehrt statisch zu coachTools zurueck", () => {
  const importe = laufzeitImporte(COACH_TOOLS);
  // Ohne diese Zeilen koennte ein stiller Parserfehler (keine Importe
  // gefunden) den Test gruen machen.
  for (const w of ["lib/settingsTool.ts", "lib/raceTool.ts", "lib/planTool.ts", "lib/calendarTool.ts"]) {
    assert.ok(importe.includes(datei(w)), `${w} fehlt unter den Importen von coachTools`);
  }
  const kreise = importe.map((m) => pfad(m, COACH_TOOLS)).filter(Boolean);
  assert.deepEqual(
    kreise.map((k) => k.join(" → ")),
    [],
    "coachTools liest jedes Werkzeug beim Laden — ein Kreis macht die Ladereihenfolge zum Fehler",
  );
});
