// Der Guard gegen Direktaufrufe — und die Gegenprobe, dass er auch anschlägt.
//
// Ein Waechter, der nie ausloest, ist von einem kaputten Waechter nicht zu
// unterscheiden. Deshalb prueft dieser Test beides: dass der Code sauber ist,
// UND dass ein eingeschmuggelter Direktaufruf wirklich durchfaellt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const WURZEL = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const GUARD = resolve(WURZEL, "scripts/guard-llm.mjs");

const laufen = () => {
  try {
    return { code: 0, ausgabe: execFileSync(process.execPath, [GUARD], { cwd: WURZEL, encoding: "utf8" }) };
  } catch (e) {
    return { code: e.status ?? 1, ausgabe: `${e.stdout ?? ""}${e.stderr ?? ""}` };
  }
};

test("der Code umgeht die Provider-Schicht nirgends", () => {
  const r = laufen();
  assert.equal(r.code, 0, r.ausgabe);
  assert.match(r.ausgabe, /ein einziger Weg nach draussen/);
});

test("ein eingeschmuggelter SDK-Client faellt durch", () => {
  const datei = resolve(WURZEL, "lib/nutrition.ts");
  const original = readFileSync(datei, "utf8");
  try {
    writeFileSync(datei, `import Anthropic from "@anthropic-ai/sdk";\n${original}`, "utf8");
    const r = laufen();
    assert.equal(r.code, 1, "der Guard hat den Direktaufruf durchgelassen");
    assert.match(r.ausgabe, /SDK-Client ausserhalb der Provider-Schicht/);
  } finally {
    writeFileSync(datei, original, "utf8");
  }
});

test("eine hartkodierte Modell-ID faellt durch", () => {
  const datei = resolve(WURZEL, "lib/schmuggel.ts");
  try {
    writeFileSync(datei, 'export const M = "claude-sonnet-5";\n', "utf8");
    const r = laufen();
    assert.equal(r.code, 1, "der Guard hat die hartkodierte ID durchgelassen");
    assert.match(r.ausgabe, /Hartkodierte Modell-ID/);
  } finally {
    unlinkSync(datei);
  }
});

test("nach dem Aufraeumen ist der Guard wieder gruen", () => {
  assert.equal(laufen().code, 0);
});
