// Die Nacht als vierte Zeitart auf der Tagesachse (lib/tagesachse.ts):
// Ende und Dauer kommen durch, die Stille beginnt danach, und die
// Zusammenfassung nennt sie — ohne Nachtende gibt es keinen Block.
import test from "node:test";
import assert from "node:assert/strict";
import { baueAchse } from "../lib/tagesachse.ts";

const leer = { aktivitaeten: [], geplant: [], termine: [] };

test("Nacht im Fenster: Ende und Dauer stehen an der Achse, die Zusammenfassung nennt sie", () => {
  const a = baueAchse({ ...leer, jetzt: 11.5, nachtBisStd: 9.12, nachtDauerStd: 7.9 });
  assert.equal(a.von, 6);
  assert.equal(a.nachtBis, 9.12);
  assert.equal(a.nachtDauerStd, 7.9);
  assert.match(a.zusammenfassung, /Nacht bis 09:07 \(7 Std 54 Min\)/);
  // Die Stille beginnt NACH der Nacht, nicht um 06:00.
  assert.equal(a.stille.length, 1);
  assert.equal(a.stille[0].von, 9.12);
});

test("ohne Nachtende gibt es weder Block noch Dauer, auch wenn eine Schlafdauer bekannt ist", () => {
  const a = baueAchse({ ...leer, jetzt: 11.5, nachtBisStd: null, nachtDauerStd: 7.9 });
  assert.equal(a.nachtBis, null);
  assert.equal(a.nachtDauerStd, null);
  assert.doesNotMatch(a.zusammenfassung, /Nacht/);
});

test("ein fruehes Nachtende weitet das Fenster: die Achse beginnt um 05:00 und die Nacht endet darin", () => {
  const a = baueAchse({ ...leer, jetzt: 11.5, nachtBisStd: 5.5, nachtDauerStd: 7 });
  assert.equal(a.von, 5);
  assert.equal(a.nachtBis, 5.5);
  assert.equal(a.nachtDauerStd, 7);
});

test("eine unplausible Dauer (0, negativ, NaN) faellt weg, das Nachtende bleibt", () => {
  for (const d of [0, -1, Number.NaN]) {
    const a = baueAchse({ ...leer, jetzt: 11.5, nachtBisStd: 8, nachtDauerStd: d });
    assert.equal(a.nachtBis, 8);
    assert.equal(a.nachtDauerStd, null);
    assert.match(a.zusammenfassung, /Nacht bis 08:00[,.]/);
  }
});

test("Stille: ein unscharfer Block macht den Zeitraum nicht ruhig", () => {
  // Der Fall aus der Sichtpruefung: ein geplanter Longrun ohne Uhrzeit
  // (nur "vormittags"). Vorher stand "7 Std ruhig" quer darueber — der
  // Vormittag ist aber verplant, nur die Stunde steht nicht fest.
  const a = baueAchse({
    jetzt: 16.5,
    aktivitaeten: [],
    geplant: [{ title: "Longrun", slot: "am", durationMin: 78, id: "p1", zeilen: [] }],
    termine: [],
    nachtBisStd: 7,
  });
  const block = a.bloecke.find((b) => b.titel === "Longrun");
  assert.ok(block, "der Block ist da");
  assert.equal(block.unscharf, true, "ohne Startzeit bleibt er unscharf");
  const ueberlappt = a.stille.filter((s) => s.von < block.bis && s.bis > block.von);
  assert.deepEqual(ueberlappt, [], "keine Stille ueber dem geplanten Vormittag");
});

test("Doppeltag ohne Uhrzeit: die Bloecke liegen nebeneinander, nicht uebereinander", () => {
  // Zwei Einheiten ohne gesetzten Tagesabschnitt wurden beide mittig gesetzt —
  // die obere verdeckte die untere vollstaendig.
  const a = baueAchse({
    jetzt: 20,
    aktivitaeten: [],
    geplant: [
      { title: "Radtour mit Papa", slot: "ganztags", durationMin: 75, id: "p1", zeilen: [] },
      { title: "Longrun locker", slot: "ganztags", durationMin: 90, id: "p2", zeilen: [] },
    ],
    termine: [],
  });
  const [x, y] = a.bloecke.filter((b) => b.art === "geplant").sort((p, q) => p.von - q.von);
  assert.ok(x && y, "beide Bloecke sind da");
  assert.ok(x.bis <= y.von + 0.01, `keine Ueberlappung: ${x.titel} bis ${x.bis}, ${y.titel} ab ${y.von}`);

  // Eine einzelne Einheit bleibt mittig — Regression.
  //
  // `jetzt` liegt bewusst VOR der Abschnittsmitte: seit dem 20.09.2026 rueckt
  // ein noch offener Block nach vorn, wenn er sonst in der Vergangenheit laege
  // (tests/tagesachseOffen.test.mjs). Hier soll aber genau das andere geprueft
  // werden — dass die Doppeltag-Verteilung den Einzelfall nicht anfasst.
  const b = baueAchse({
    jetzt: 7,
    aktivitaeten: [],
    geplant: [{ title: "Longrun", slot: "am", durationMin: 60, id: "p1", zeilen: [] }],
    termine: [],
  });
  const nur = b.bloecke.find((x) => x.art === "geplant");
  assert.equal(nur.von, 8.5, "9 Uhr Mitte minus eine halbe Stunde");
});
