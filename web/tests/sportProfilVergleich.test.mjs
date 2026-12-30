// Die neun Sportarten verhalten sich mit dem Sportprofil genau wie davor.
//
// tests/fixtures/sportVerhalten.json hat der Code vom 26.12.2026 geschrieben, bevor die Module aus
// lib/sportProfil.ts lasen (siehe tests/sportVerhaltenAufnahme.mjs). Rot heisst: eine Zahl oder ein
// Satz einer Sportart hat sich geaendert. War es gewollt, neu aufnehmen und im Commit sagen, was.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DATEI, NEUN, aufnahme } from "./sportVerhaltenAufnahme.mjs";

const vorher = JSON.parse(readFileSync(DATEI, "utf8"));
const jetzt = aufnahme();

for (const sport of NEUN) {
  test(`${sport}: gleiches Verhalten wie vor dem Sportprofil`, () => {
    for (const [feld, wert] of Object.entries(vorher.je[sport])) assert.deepEqual(jetzt.je[sport][feld], wert, `${sport}: ${feld}`);
    assert.deepEqual(Object.keys(jetzt.je[sport]), Object.keys(vorher.je[sport]));
  });
}

test("was fuer alle Sportarten zusammen gilt, ist ebenfalls gleich", () => {
  const a = { ...vorher, je: null };
  const b = { ...jetzt, je: null };
  for (const [feld, wert] of Object.entries(a)) assert.deepEqual(b[feld], wert, feld);
  assert.deepEqual(Object.keys(b), Object.keys(a));
});

test("die Aufnahme unterscheidet die Sportarten ueberhaupt", () => {
  const ohneNamen = NEUN.map((s) => JSON.stringify(vorher.je[s]));
  assert.equal(new Set(ohneNamen).size, NEUN.length);
});
