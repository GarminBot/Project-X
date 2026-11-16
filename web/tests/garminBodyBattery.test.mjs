// Garmins Body Battery als Tageswert (lib/garminBodyBattery.ts).
//
// Anlass (16.11.2026): bei keinem Garmin-Tag stand je eine Body Battery in der
// Datenbank (0 von 787 seit Juli). Der Sync las das Datum aus `calendarDate`, Garmin
// liefert es in diesem Bericht als `date`. Die Rohantworten unten stammen aus den
// Fehlermeldungen der Produktion (Vercel, "Body-Battery lieferte keine verwertbaren
// Punkte"), die Zeitstempel und Werte unveraendert.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { bodyBatteryTageswerte, bodyBatteryBerichtTage } = await import("../lib/garminBodyBattery.ts");

const TAG = (date, werte, mehr = {}) => ({
  startTimestampGMT: `${date}T00:00:00.0`,
  endTimestampGMT: `${date}T23:59:59.0`,
  bodyBatteryValuesArray: werte,
  date,
  charged: 81,
  drained: 57,
  startTimestampLocal: `${date}T00:00:00.0`,
  endTimestampLocal: `${date}T23:59:59.0`,
  bodyBatteryValueDescriptorDTOList: [
    { bodyBatteryValueDescriptorIndex: 0, bodyBatteryValueDescriptorKey: "timestamp" },
    { bodyBatteryValueDescriptorIndex: 1, bodyBatteryValueDescriptorKey: "bodyBatteryLevel" },
  ],
  ...mehr,
});

test("Garmins Bericht mit `date` statt `calendarDate`: je Tag der Hoechstwert, so voll ist die Batterie nach der Nacht", () => {
  const antwort = [
    TAG("2026-11-09", [
      [1794178800000, 5],
      [1794204180000, 72],
      [1794207600000, 67],
      [1794236220000, 28],
      [1794236400000, 28],
      [1794257100000, 15],
    ]),
    TAG("2026-11-10", [
      [1794265200000, 15],
      [1794290000000, 88],
      [1794300000000, 61],
    ]),
  ];
  const w = bodyBatteryTageswerte(antwort);
  assert.deepEqual([...w.entries()], [
    ["2026-11-09", 72],
    ["2026-11-10", 88],
  ]);
});

test("ein Tag ohne Messwert fehlt, statt eine Null zu bekommen; unlesbares faellt weg", () => {
  const ohne = TAG("2026-11-09", [
    [1794182400001, null],
    [1794182400002, null],
  ]);
  assert.equal(bodyBatteryTageswerte([ohne]).size, 0, "Uhr ohne Body Battery: kein Wert, auch keine 0");
  // Das ist kein Formatfehler: der Bericht hat ein Datum, nur keinen Messwert.
  assert.deepEqual(bodyBatteryBerichtTage([ohne]), { berichte: 1, mitDatum: 1 });
  assert.deepEqual(bodyBatteryBerichtTage([{ bodyBatteryValuesArray: [[1, 50]] }]), { berichte: 1, mitDatum: 0 }, "ohne Datum: Format unbekannt");
  assert.equal(bodyBatteryTageswerte(null).size, 0);
  assert.equal(bodyBatteryTageswerte("Fehler").size, 0);
  assert.equal(bodyBatteryTageswerte([{ bodyBatteryValuesArray: [[1, 50]] }]).size, 0, "ohne Datum kein Tag");
  assert.equal(bodyBatteryTageswerte([TAG("2026-11-09", [[1, 140], [2, -3], [3, "70"]])]).size, 0, "nur 0 bis 100 als Zahl");
  // Ein einzelnes Objekt statt einer Liste (ein Tag) und die aeltere Form mit calendarDate.
  assert.deepEqual([...bodyBatteryTageswerte({ calendarDate: "2026-11-11", bodyBatteryValuesArray: [[1, 40], [2, 55]] }).entries()], [["2026-11-11", 55]]);
  // Fehlt `date`, zaehlt der Beginn in Ortszeit.
  const nurOrtszeit = { ...TAG("2026-11-12", [[1, 63]]), date: undefined };
  assert.deepEqual([...bodyBatteryTageswerte([nurOrtszeit]).entries()], [["2026-11-12", 63]]);
});

test("verdrahtet: der Sync nimmt die Tageswerte, das Live-Werkzeug findet den Tag auch ueber `date`", () => {
  const sync = readFileSync(new URL("../lib/garminConnect.ts", import.meta.url), "utf8");
  assert.match(sync, /const tageswerte = bodyBatteryTageswerte\(bodyBattery\);/);
  assert.match(sync, /for \(const \[date, wert\] of tageswerte\) entry\(date\)\.bodyBattery = wert;/, "die Tageswerte landen im Tag");
  assert.doesNotMatch(sync, /const date = toIsoDate\(point\.calendarDate\);/, "die alte Lesart kannte nur calendarDate");
  const live = readFileSync(new URL("../lib/liveGarminTool.ts", import.meta.url), "utf8");
  assert.match(live, /\(p\.calendarDate \?\? \(p as \{ date\?: unknown \}\)\.date\) === dateIso/);
  // Der Hoechstwert ist der Stand nach der Nacht — so heisst er fuer das Modell, sonst
  // nennt der Coach am Abend 72, waehrend die Uhr 30 zeigt.
  const coach = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  assert.match(coach, /feld\("Body Battery nach der Nacht", h\.bodyBattery, "bodyBattery"\)/);
  const nachTraining = readFileSync(new URL("../lib/sync.ts", import.meta.url), "utf8");
  assert.match(nachTraining, /Body Battery nach der Nacht \$\{dayHealth\.bodyBattery/);
});
