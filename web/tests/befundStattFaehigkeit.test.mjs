// "Ich habe schlicht kein Werkzeug" — dreimal hintereinander, und es stimmte nicht.
//
// Am 26.08.2026 fragte ein Athlet dreimal nach den Strava-Segmenten seines
// Laufs. Der Lauf WAR geprueft, der Befund war nur leer; der Coach behauptete
// trotzdem dreimal, ihm fehle das Werkzeug, und berief sich dabei auf seine
// eigenen frueheren Antworten.
//
// Die Segmente gibt es seit dem 23.12.2026 nicht mehr (lib/stravaGrenze.ts),
// die Datei hiess bis dahin segmentBefund.test.mjs. Die zwei Regeln daraus
// gelten fuer jede Quelle: ein leerer Befund ist keine fehlende Faehigkeit,
// und eine eigene Fehlauskunft ist kein Beleg.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("das Modell darf sich nicht auf die eigene Fehlauskunft berufen", () => {
  const s = lies("../lib/coach.ts");
  assert.match(s, /EIGENEN FRUEHEREN ANTWORTEN SIND KEIN BELEG/, "die Anker-Regel fehlt");
  assert.match(s, /massgeblich ist der Katalog/, "der Katalog wird nicht als massgeblich benannt");
  // Und der Unterschied, um den es eigentlich geht.
  assert.match(s, /"das kann ich nicht" sind zwei verschiedene Dinge/, "die Unterscheidung Befund/Faehigkeit fehlt");
});
