// Der Guard gegen Direktaufrufe — und die Gegenprobe, dass er auch anschlägt.
//
// Ein Waechter, der nie ausloest, ist von einem kaputten Waechter nicht zu
// unterscheiden. Deshalb prueft dieser Test beides: dass der Code sauber ist,
// UND dass ein eingeschmuggelter Direktaufruf wirklich durchfaellt.
//
// DER SCHMUGGEL LAEUFT IN EINEM WEGWERF-VERZEICHNIS, NICHT IM PROJEKT.
//
// Vorher schrieb der SDK-Test seinen Import in lib/nutrition.ts und stellte sie
// danach wieder her, und der ID-Test legte lib/schmuggel.ts an. Node laeuft
// Testdateien PARALLEL, und in genau diesem Fenster scannt
// tests/lastAnlauf.test.mjs dasselbe Verzeichnis: es listet die Dateien, liest
// sie dann einzeln — und griff dabei ins Leere, sobald der Guard-Test seine
// Datei zwischen listen und lesen wieder loeschte.
//
// Ergebnis war eine Suite, die zufaellig rot wurde, mal hier, mal dort, je nach
// Reihenfolge der Worker. Eine Suite, der man nicht glaubt, ist so wertlos wie
// gar keine — und genau darauf stuetzt sich jede Verifikation in diesem
// Projekt. Der Guard liest seine Wurzel aus process.cwd() (scripts/guard-llm.mjs
// Zeile 32) und scannt sie rekursiv; ein Verzeichnis mit einer einzigen Datei
// genuegt ihm also vollstaendig.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve, join } from "node:path";
import { tmpdir } from "node:os";

const WURZEL = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const GUARD = resolve(WURZEL, "scripts/guard-llm.mjs");

const laufen = (cwd = WURZEL) => {
  try {
    return { code: 0, ausgabe: execFileSync(process.execPath, [GUARD], { cwd, encoding: "utf8" }) };
  } catch (e) {
    return { code: e.status ?? 1, ausgabe: `${e.stdout ?? ""}${e.stderr ?? ""}` };
  }
};

/** Wegwerf-Wurzel mit genau einer Datei unter lib/ — die Regeln pruefen den relativen Pfad. */
function imWegwerfBaum(inhalt, pruefen) {
  const wurzel = mkdtempSync(join(tmpdir(), "guard-"));
  try {
    mkdirSync(join(wurzel, "lib"));
    writeFileSync(join(wurzel, "lib", "schmuggel.ts"), inhalt, "utf8");
    pruefen(laufen(wurzel));
  } finally {
    rmSync(wurzel, { recursive: true, force: true });
  }
}

test("der Code umgeht die Provider-Schicht nirgends", () => {
  const r = laufen();
  assert.equal(r.code, 0, r.ausgabe);
  assert.match(r.ausgabe, /ein einziger Weg nach draussen/);
});

test("ein eingeschmuggelter SDK-Client faellt durch", () => {
  imWegwerfBaum('import Anthropic from "@anthropic-ai/sdk";\nexport const x = Anthropic;\n', (r) => {
    assert.equal(r.code, 1, "der Guard hat den Direktaufruf durchgelassen");
    assert.match(r.ausgabe, /SDK-Client ausserhalb der Provider-Schicht/);
  });
});

test("eine hartkodierte Modell-ID faellt durch", () => {
  imWegwerfBaum('export const M = "claude-sonnet-5";\n', (r) => {
    assert.equal(r.code, 1, "der Guard hat die hartkodierte ID durchgelassen");
    assert.match(r.ausgabe, /Hartkodierte Modell-ID/);
  });
});

test("eine importierte Anthropic-Konstante faellt durch — auch mehrzeilig und ueber Umwege", () => {
  // Runde-3-Befund: die Regel band an den Importpfad llm/modelle und liess
  // sich ueber einen Re-Export umgehen (der tote in modelRouting.ts ist
  // entfernt); und die zeilenweise Pruefung haette einen MEHRZEILIGEN Import
  // nie gesehen. Ohne diese Gegenproben waere ausserdem nie belegt, dass die
  // Regel ueberhaupt ausloest.
  imWegwerfBaum('import { SONNET } from "./llm/modelle";\nexport const stark = SONNET;\n', (r) => {
    assert.equal(r.code, 1, "der Guard hat den einzeiligen Import durchgelassen");
    assert.match(r.ausgabe, /Importierte Anthropic-Modellkonstante/);
  });
  imWegwerfBaum('import {\n  SONNET,\n} from "./llm/modelle";\nexport const stark = SONNET;\n', (r) => {
    assert.equal(r.code, 1, "der Guard hat den MEHRZEILIGEN Import durchgelassen");
    assert.match(r.ausgabe, /Importierte Anthropic-Modellkonstante/);
  });
  imWegwerfBaum('import { HAIKU } from "./irgendein/reexport";\nexport const stark = HAIKU;\n', (r) => {
    assert.equal(r.code, 1, "der Guard hat den Re-Export-Umweg durchgelassen");
    assert.match(r.ausgabe, /Importierte Anthropic-Modellkonstante/);
  });
});

test("JEDE registrierte Modell-ID faellt als Schmuggelware durch", async () => {
  // Das Guard-Muster ist eine Positivliste bekannter Praefixe — und die
  // veraltet still: als GLM (z-ai/...) in die Registry kam, kannte der Guard
  // die Familie nicht, und die neue ID haette ausserhalb von lib/llm/
  // unbemerkt hartkodiert werden koennen (Review-Befund 27.08.2026). Diese
  // Schleife haelt das Muster gegen die Registry selbst: ein kuenftiges
  // Modell einer unbekannten Familie bricht hier, nicht erst in Produktion.
  const { MODELLE } = await import("../lib/llm/modelle.ts");
  for (const { id } of MODELLE) {
    imWegwerfBaum(`export const M = "${id}";\n`, (r) => {
      assert.equal(r.code, 1, `der Guard laesst die registrierte ID "${id}" durch — Muster in scripts/guard-llm.mjs ergaenzen`);
      assert.match(r.ausgabe, /Hartkodierte Modell-ID/);
    });
  }
});

test("das Projektverzeichnis bleibt dabei unberuehrt", () => {
  // Frueher hiess dieser Test "nach dem Aufraeumen ist der Guard wieder gruen"
  // und war noetig, weil der Schmuggel echte Dateien anfasste. Er bleibt als
  // Nachweis, dass genau das nicht mehr passiert.
  assert.equal(laufen().code, 0);
});
