// Die Ankuendigung der Testwoche (lib/zustandstexte.ts testHeuteAnkuendigen).
//
// Anlass (Analyse aller Chats, 15.11.2026): "Deine aktuellen Zonen basieren auf deinem
// letzten Test – Zeit für einen neuen Test" stand die ganze Testwoche im Block "Heute
// zu kommunizieren". Der Coach nannte den Feldtest deshalb in fast jeder Nachricht —
// einem Athleten mit einer Wadenverletzung jeden Morgen, obwohl er nicht laufen durfte.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { testHeuteAnkuendigen } = await import("../lib/zustandstexte.ts");
const { testLage } = await import("../lib/zyklus.ts");
const { shiftIsoDate } = await import("../lib/time.ts");

test("die Testwoche wird genau an ihrem ersten Tag angekuendigt", () => {
  const seit = new Date("2026-06-01T00:00:00Z"); // ein Montag
  const tage = Array.from({ length: 70 }, (_, i) => shiftIsoDate("2026-09-01", i));
  const angekuendigt = tage.filter((t) => testHeuteAnkuendigen(testLage("amateur", seit, t), testLage("amateur", seit, shiftIsoDate(t, -1)), false));
  const faellig = tage.filter((t) => testLage("amateur", seit, t).faellig);
  assert.ok(faellig.length >= 7, "in zehn Wochen liegt mindestens eine Testwoche");
  // Je Testwoche genau ein Tag, und zwar der erste.
  for (const t of angekuendigt) {
    assert.equal(testLage("amateur", seit, t).faellig, true);
    assert.equal(testLage("amateur", seit, shiftIsoDate(t, -1)).faellig, false, `${t} ist nicht der erste Tag`);
  }
  assert.equal(angekuendigt.length, faellig.filter((t) => !testLage("amateur", seit, shiftIsoDate(t, -1)).faellig).length);
  assert.ok(angekuendigt.length < faellig.length, "nicht mehr an jedem Tag der Testwoche");
});

test("eine gemeldete Beschwerde unterdrueckt die Ankuendigung", () => {
  assert.equal(testHeuteAnkuendigen({ faellig: true }, { faellig: false }, true), false);
  assert.equal(testHeuteAnkuendigen({ faellig: true }, { faellig: false }, false), true);
  assert.equal(testHeuteAnkuendigen({ faellig: true }, { faellig: true }, false), false, "der zweite Tag der Testwoche");
});

test("verdrahtet: der Kontext rechnet gestern und die Sperre mit", () => {
  const coach = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  assert.match(coach, /const testGestern = testLage\(testTakt\.level, profile\.memberSince, gestern,/);
  assert.match(coach, /const testGesperrt = !sperreAus\(normalisiereBeschwerden\(profile\.beschwerden\), today\)\.leer;/);
  assert.match(coach, /testFaellig: !serieAktiv && testHeuteAnkuendigen\(test, testGestern, testGesperrt\)/);
});
