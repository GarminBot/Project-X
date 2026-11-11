// entdoppelt (lib/plan.ts): je Tag und Tagesabschnitt eine Zeile — aber zwei
// VERSCHIEDENE Einheiten unter demselben Abschnitt sind ein Paar.
//
// Anlass (Audit der Planerstellung 10.11.2026, S-1): GLM setzt slot oft pauschal auf
// "am". Kamen "Lauf (am)" und "Kraft (am)", fiel die Kraft still weg — nur ein
// console.warn wusste davon. Der Nachtlauf machte aus denselben zwei Zeilen ein Paar.
import { test } from "node:test";
import assert from "node:assert/strict";

const { entdoppelt } = await import("../lib/plan.ts");
const z = (date, title, slot) => ({ date, title, detail: "", slot });

test("zwei verschiedene Einheiten unter demselben Tagesabschnitt werden ein Paar: die erste morgens, die zweite abends", () => {
  const still = console.warn;
  console.warn = () => {};
  try {
    const paar = entdoppelt([z("2026-11-17", "Lockerer Lauf", "am"), z("2026-11-17", "Kraft", "am"), z("2026-11-18", "Schwelle", null)]);
    assert.deepEqual(paar.map((w) => [w.date, w.title, w.slot]), [
      ["2026-11-17", "Lockerer Lauf", "am"],
      ["2026-11-17", "Kraft", "pm"],
      ["2026-11-18", "Schwelle", null],
    ]);
    // Auch ohne slot (beide "ganztags"): das Modell hat einen Doppeltag gemeint.
    const ohne = entdoppelt([z("2026-11-17", "Lockerer Lauf", null), z("2026-11-17", "Kraft", undefined)]);
    assert.deepEqual(ohne.map((w) => w.slot), ["am", "pm"]);
  } finally {
    console.warn = still;
  }
});

test("was wirklich doppelt ist, faellt weiter weg: derselbe Titel zweimal, eine dritte Zeile neben zweien", () => {
  const still = console.warn;
  console.warn = () => {};
  try {
    assert.equal(entdoppelt([z("2026-11-17", "Kraft", "am"), z("2026-11-17", " kraft ", "am")]).length, 1, "derselbe Titel ist ein Doppel");
    const drei = entdoppelt([z("2026-11-17", "Lauf", "am"), z("2026-11-17", "Kraft", "pm"), z("2026-11-17", "Rad", "pm")]);
    assert.deepEqual(drei.map((w) => w.title), ["Lauf", "Kraft"], "ein Tag hat eine Einheit oder ein Paar, nie drei");
    // Ein sauberes Paar und einzelne Tage bleiben, wie sie sind (dieselben Objekte).
    const sauber = [z("2026-11-17", "Lauf", "am"), z("2026-11-17", "Kraft", "pm"), z("2026-11-18", "Ruhetag", null)];
    assert.deepEqual(entdoppelt(sauber), sauber);
  } finally {
    console.warn = still;
  }
});

test("die Eingabe bleibt unveraendert", () => {
  const still = console.warn;
  console.warn = () => {};
  try {
    const ein = [z("2026-11-17", "Lauf", "am"), z("2026-11-17", "Kraft", "am")];
    entdoppelt(ein);
    assert.deepEqual(ein.map((w) => w.slot), ["am", "am"]);
  } finally {
    console.warn = still;
  }
});

test("kein Paar mit einem Ruhetag und keines, wo ein Doppeltag ausgeschlossen ist — dort gewinnt wie frueher die erste Zeile", () => {
  const still = console.warn;
  console.warn = () => {};
  try {
    // "Ruhetag" neben einer Einheit ist ein Widerspruch des Modells. Als Paar bliebe "morgens Ruhetag,
    // abends Matchli" stehen: die Normalisierung raeumt einen Ruhetag nur weg, wenn ALLE Zeilen Ruhe sind.
    const ruhe = entdoppelt([{ ...z("2026-11-17", "Ruhetag", null), sessionTyp: "ruhe" }, { ...z("2026-11-17", "Matchli", null), sessionTyp: "fix" }]);
    assert.deepEqual(ruhe.map((w) => [w.title, w.slot]), [["Ruhetag", null]]);
    const ohneTyp = entdoppelt([z("2026-11-17", "Lockerer Lauf", "am"), z("2026-11-17", "Ruhetag", "am")]);
    assert.deepEqual(ohneTyp.map((w) => w.title), ["Lockerer Lauf"]);

    // "Hoechstens eine Einheit" am Dienstag, oder ein Einsteiger: aus dem Entdoppeln darf kein Verstoss entstehen.
    const verboten = entdoppelt([z("2026-11-17", "Lauf", "am"), z("2026-11-17", "Kraft", "am"), z("2026-11-18", "Lauf", "am"), z("2026-11-18", "Kraft", "am")], (date) => date !== "2026-11-17");
    assert.deepEqual(verboten.map((w) => [w.date, w.title, w.slot]), [
      ["2026-11-17", "Lauf", "am"],
      ["2026-11-18", "Lauf", "am"],
      ["2026-11-18", "Kraft", "pm"],
    ]);
  } finally {
    console.warn = still;
  }
});

test("verdrahtet: beide Aufrufer geben die Paar-Regel aus Skelett und Level mit", async () => {
  const { readFileSync } = await import("node:fs");
  const s = readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8");
  assert.match(s, /level !== "einsteiger" && !hatAusschluss\(skelett, weekdayShortZurich\(date\), "doppel"\)/);
  assert.equal((s.match(/entdoppelt\([^;]*?paarErlaubtAm\(/g) ?? []).length, 2, "Zaehlung des Vorschlags und Schreiben");
});
