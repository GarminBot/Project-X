// Die Kennzahlen-Reihen der Analyse-Seite lassen nie eine Zelle als Rest stehen.
//
// Am 17.09.2026 gemeldet und danach gemessen: auf JEDER Breite unter 1280 px
// stand mindestens eine Zelle allein in einer neuen Reihe — "Heute" als 2+1,
// "Ernaehrung" als 2+2+1, "Zeit in den Zonen" als 3+1. Ursache war
// `repeat(auto-fit, minmax(...))`: das rechnet die Spaltenzahl aus der Breite
// und weiss nichts von der Zellenzahl.
//
// Zwei Zusagen stehen hier:
//   1. Keine letzte Reihe mit genau EINER Zelle unter vollen Reihen.
//   2. Passt alles nebeneinander, bleibt es eine Reihe — die Aufteilung
//      verschenkt keinen Platz.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { spaltenOhneRest, spaltenAufteilung } from "../lib/belegAuswahl.ts";

/** Wie die Reihen tatsaechlich aussehen — inklusive der gespannten ersten Zelle. */
function reihen(n, { spalten, ersteBreit }) {
  const v = [];
  let rest = n;
  if (ersteBreit) {
    v.push(1); // die erste Zelle fuellt ihre Reihe allein aus
    rest -= 1;
  }
  while (rest > 0) {
    v.push(Math.min(spalten, rest));
    rest -= Math.min(spalten, rest);
  }
  return v;
}

test("KEIN REST: die letzte Reihe traegt nie eine Zelle unter vollen Reihen", () => {
  for (let n = 1; n <= 12; n++) {
    for (let max = 1; max <= 8; max++) {
      const a = spaltenAufteilung(n, max);
      const v = reihen(n, a);
      const letzte = v[v.length - 1];
      const vorherVoll = v.slice(0, -1).some((x) => x > 1);
      assert.ok(
        !(v.length > 1 && letzte === 1 && vorherVoll && !a.ersteBreit),
        `${n} Zellen auf max ${max}: ${v.join("+")} laesst eine Zelle als Rest`,
      );
      assert.ok(a.spalten >= 1 && a.spalten <= Math.max(1, Math.min(max, n)), `${n}/${max}: unmoegliche Spaltenzahl ${a.spalten}`);
    }
  }
});

test("die gemessenen Faelle der Analyse-Seite", () => {
  // "Heute", 3 Zellen: auf zwei Spalten war es 2+1. Jetzt fuellt die erste
  // Zelle ihre Reihe, danach ist die letzte voll.
  assert.deepEqual(spaltenAufteilung(3, 2), { spalten: 2, ersteBreit: true });
  assert.deepEqual(reihen(3, spaltenAufteilung(3, 2)), [1, 2]);

  // "Ernaehrung", 5 Zellen: war 2+2+1.
  assert.deepEqual(reihen(5, spaltenAufteilung(5, 2)), [1, 2, 2]);
  // Mit drei moeglichen Spalten geht es gleichmaessig auf — dann kein Spannen.
  assert.deepEqual(spaltenAufteilung(5, 3), { spalten: 3, ersteBreit: false });

  // "Zeit in den Zonen", 4 Zellen: war 3+1.
  assert.deepEqual(spaltenAufteilung(4, 3), { spalten: 2, ersteBreit: false });
  assert.deepEqual(reihen(4, spaltenAufteilung(4, 3)), [2, 2]);

  // Sechs Zellen auf fuenf moeglichen Spalten: war 5+1.
  assert.deepEqual(spaltenAufteilung(6, 5), { spalten: 4, ersteBreit: false });
});

test("passt alles nebeneinander, bleibt es EINE Reihe", () => {
  for (let n = 1; n <= 8; n++) {
    const a = spaltenAufteilung(n, n);
    assert.equal(a.spalten, n, `${n} Zellen bei ${n} moeglichen Spalten geben eine Reihe`);
    assert.equal(a.ersteBreit, false, `${n}: eine volle Reihe braucht kein Spannen`);
  }
});

test("bei nur einer moeglichen Spalte wird es eine Liste, kein Spannen", () => {
  // Eine Liste ist kein Rest: dort steht keine Zelle unter VOLLEN Reihen.
  assert.deepEqual(spaltenAufteilung(3, 1), { spalten: 1, ersteBreit: false });
  assert.deepEqual(spaltenAufteilung(5, 1), { spalten: 1, ersteBreit: false });
});

test("spaltenOhneRest bevorzugt die groesste gleichmaessige Aufteilung", () => {
  assert.equal(spaltenOhneRest(6, 6), 6);
  assert.equal(spaltenOhneRest(6, 5), 4); // 5+1 waere ein Rest, 4+2 nicht
  assert.equal(spaltenOhneRest(4, 3), 2); // 3+1 waere ein Rest
  assert.equal(spaltenOhneRest(5, 4), 3); // 4+1 waere ein Rest
  assert.equal(spaltenOhneRest(3, 2), 1); // 2+1 waere ein Rest — keine Aufteilung geht auf
  assert.equal(spaltenOhneRest(1, 6), 1);
});

test("Randfaelle werfen nicht", () => {
  for (const [n, max] of [[0, 3], [1, 1], [-2, 4], [3, 0]]) {
    const a = spaltenAufteilung(n, max);
    assert.ok(a.spalten >= 1, `${n}/${max}: mindestens eine Spalte`);
    assert.equal(typeof a.ersteBreit, "boolean");
  }
});

test("die Spaltenzahl kommt aus der Zellenzahl, nicht aus der Fensterbreite", () => {
  const quelle = fs.readFileSync(new URL("../components/analytics/klartext/Rahmen.tsx", import.meta.url), "utf8");
  const ohneKommentare = quelle.replace(/\{?\/\*[\s\S]*?\*\/\}?/g, "").replace(/^\s*\/\/.*$/gm, "");

  assert.ok(
    !ohneKommentare.includes("auto-fit"),
    "auto-fit war die Ursache: es kennt die Zellenzahl nicht und laesst deshalb Reste stehen",
  );
  assert.ok(
    ohneKommentare.includes("@container/kz"),
    "ohne Container messen die Stufen das Fenster — und dann trifft dieselbe Regel eine Drittel-Spalte und eine volle Breite",
  );
  assert.ok(
    /spaltenAufteilung\(n,\s*i \+ 1\)/.test(ohneKommentare),
    "je Stufe muss die Aufteilung aus der Zellenzahl gerechnet werden",
  );
  // Die Klassen muessen AUSGESCHRIEBEN dastehen: Tailwind scannt den
  // Quelltext, ein zusammengesetztes `${stufe}border-l` entstuende nie.
  for (const klasse of ["@[27rem]/kz:[grid-template-columns:var(--kz-3)]", "@[54rem]/kz:[--kzl:1px]"]) {
    assert.ok(ohneKommentare.includes(klasse), `Klasse fehlt oder ist zusammengesetzt: ${klasse}`);
  }
});

test("auch das dichte Garmin-Raster folgt der Regel", () => {
  const quelle = fs.readFileSync(new URL("../components/GarminPanel.tsx", import.meta.url), "utf8");
  const ohneKommentare = quelle.replace(/\{?\/\*[\s\S]*?\*\/\}?/g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.ok(ohneKommentare.includes("spaltenAufteilung"), "sonst bleibt dort eine Zelle als Rest stehen");
  assert.ok(
    !/grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6/.test(ohneKommentare),
    "das feste Raster kannte die Zellenzahl nicht",
  );
  // Die Obergrenzen bleiben dieselben — die Dichte soll sich nicht aendern.
  assert.ok(/GP_STUFEN = \[2, 3, 4, 6\]/.test(ohneKommentare), "die bisherigen Stufen bleiben die Obergrenze");
});
