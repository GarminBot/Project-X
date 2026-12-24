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
import { uhrwerteListe } from "../lib/uhrwerte.ts";

const { bodyBatteryTageswerte, bodyBatteryBerichtTage, MORGEN_BIS_STUNDE } = await import("../lib/garminBodyBattery.ts");

// Ein Tagesbericht in Garmins Form; der Tag beginnt um Mitternacht Ortszeit (Zuerich im
// November: eine Stunde vor GMT).
const ZUERICH = 60 * 60 * 1000;
const beginnGmt = (date) => new Date(Date.parse(`${date}T00:00:00Z`) - ZUERICH);
const um = (date, stunde, minute = 0) => beginnGmt(date).getTime() + (stunde * 60 + minute) * 60 * 1000;
const TAG = (date, werte, mehr = {}) => ({
  startTimestampGMT: beginnGmt(date).toISOString().slice(0, 19) + ".0",
  endTimestampGMT: new Date(beginnGmt(date).getTime() + 86_400_000).toISOString().slice(0, 19) + ".0",
  bodyBatteryValuesArray: werte,
  date,
  charged: 81,
  drained: 57,
  startTimestampLocal: `${date}T00:00:00.0`,
  // Wie in der Produktion: der Tag endet um die naechste Mitternacht Ortszeit.
  endTimestampLocal: `${new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)}T00:00:00.0`,
  bodyBatteryValueDescriptorDTOList: [
    { bodyBatteryValueDescriptorIndex: 0, bodyBatteryValueDescriptorKey: "timestamp" },
    { bodyBatteryValueDescriptorIndex: 1, bodyBatteryValueDescriptorKey: "bodyBatteryLevel" },
  ],
  ...mehr,
});

test("Garmins Bericht mit `date` statt `calendarDate`: je Tag der Hoechstwert des Morgens", () => {
  // Wie in der Produktion (Konto 485e337f, 09.11.): 5 um Mitternacht, 72 um 07:03, dann
  // Abfall bis 15 am Abend. Die Zeitstempel sind die echten.
  const neunter = TAG("2026-11-09", [
    [1794178800000, 5],
    [1794204180000, 72],
    [1794207600000, 67],
    [1794236220000, 28],
    [1794236400000, 28],
    [1794257100000, 15],
  ]);
  assert.equal(neunter.startTimestampGMT, "2026-11-08T23:00:00.0", "dieselbe Form wie in der Produktion");
  const zehnter = TAG("2026-11-10", [
    [1794265200000, 15],
    [1794290000000, 88],
    [1794300000000, 61],
  ]);
  const w = bodyBatteryTageswerte([neunter, zehnter]);
  assert.deepEqual([...w.entries()], [
    ["2026-11-09", 72],
    ["2026-11-10", 88],
  ]);
});

test("nicht der Abend und kein Nickerchen: nach einer schlechten Nacht bleibt der Morgenwert", () => {
  // Pruefer 16.11.2026: 34 beim Aufwachen, Nickerchen auf 60, um 20:30 ins Bett, um 23:55 schon 48.
  const tag = TAG("2026-11-11", [
    [um("2026-11-11", 0, 0), 22],
    [um("2026-11-11", 7, 0), 34],
    [um("2026-11-11", 9, 30), 31],
    [um("2026-11-11", 14, 0), 60],
    [um("2026-11-11", 20, 30), 15],
    [um("2026-11-11", 23, 55), 48],
  ]);
  assert.deepEqual([...bodyBatteryTageswerte([tag]).entries()], [["2026-11-11", 34]]);
  assert.equal(MORGEN_BIS_STUNDE, 12);
  // Nur Werte am Nachmittag (Uhr erst mittags angezogen): kein Wert, auch nicht der vom Abend.
  const nachmittag = TAG("2026-11-12", [
    [um("2026-11-12", 13, 0), 55],
    [um("2026-11-12", 23, 0), 40],
  ]);
  assert.equal(bodyBatteryTageswerte([nachmittag]).size, 0);
  // Fehlt die Zeitangabe des Berichts, zaehlt der ganze Tag (Versatz unbekannt).
  const ohneZeit = { date: "2026-11-13", bodyBatteryValuesArray: [[1, 40], [2, 55]] };
  assert.deepEqual([...bodyBatteryTageswerte(ohneZeit).entries()], [["2026-11-13", 55]]);
});

test("an den Tagen der Zeitumstellung liegt die 12-Uhr-Grenze richtig", () => {
  // Pruefer 16.11.2026: der Versatz vom Tagesbeginn verschob die Grenze um eine Stunde.
  const bericht = (date, startGmt, endGmt, naechster, werte) => ({
    startTimestampGMT: startGmt,
    endTimestampGMT: endGmt,
    startTimestampLocal: `${date}T00:00:00.0`,
    endTimestampLocal: `${naechster}T00:00:00.0`,
    date,
    bodyBatteryValuesArray: werte,
  });
  // Sommerzeit ab So 28.03.2027: 34 um 07:00 MESZ, Nickerchen auf 47 um 12:50 MESZ.
  const fruehling = bericht("2027-03-28", "2027-03-27T23:00:00.0", "2027-03-28T22:00:00.0", "2027-03-29", [
    [Date.parse("2027-03-28T05:00:00Z"), 34],
    [Date.parse("2027-03-28T10:50:00Z"), 47],
  ]);
  assert.deepEqual([...bodyBatteryTageswerte([fruehling]).entries()], [["2027-03-28", 34]]);
  // Winterzeit ab So 25.10.2026: ausgeschlafen bis 11:30 MEZ mit 70, um 10:59 MEZ 64.
  const herbst = bericht("2026-10-25", "2026-10-24T22:00:00.0", "2026-10-25T23:00:00.0", "2026-10-26", [
    [Date.parse("2026-10-25T09:59:00Z"), 64],
    [Date.parse("2026-10-25T10:30:00Z"), 70],
  ]);
  assert.deepEqual([...bodyBatteryTageswerte([herbst]).entries()], [["2026-10-25", 70]]);
});

test("ein Tag ohne Messwert fehlt, statt eine Null zu bekommen; unlesbares faellt weg", () => {
  const ohne = TAG("2026-11-09", [
    [1794182400001, null],
    [1794182400002, null],
  ]);
  assert.equal(bodyBatteryTageswerte([ohne]).size, 0, "Uhr ohne Body Battery: kein Wert, auch keine 0");
  assert.equal(bodyBatteryTageswerte(null).size, 0);
  assert.equal(bodyBatteryTageswerte("Fehler").size, 0);
  assert.equal(bodyBatteryTageswerte([{ bodyBatteryValuesArray: [[1, 50]] }]).size, 0, "ohne Datum kein Tag");
  assert.equal(bodyBatteryTageswerte([TAG("2026-11-09", [[um("2026-11-09", 7), 140], [um("2026-11-09", 8), -3], [um("2026-11-09", 9), "70"]])]).size, 0, "nur 0 bis 100 als Zahl");
  // Ein einzelnes Objekt statt einer Liste (ein Tag) und die aeltere Form mit calendarDate.
  assert.deepEqual([...bodyBatteryTageswerte({ calendarDate: "2026-11-11", bodyBatteryValuesArray: [[1, 40], [2, 55]] }).entries()], [["2026-11-11", 55]]);
  // Fehlt `date`, zaehlt der Beginn in Ortszeit.
  const nurOrtszeit = { ...TAG("2026-11-12", [[um("2026-11-12", 7), 63]]), date: undefined };
  assert.deepEqual([...bodyBatteryTageswerte([nurOrtszeit]).entries()], [["2026-11-12", 63]]);
});

test("ein unbekanntes Format faellt auf, eine Uhr ohne Body Battery nicht", () => {
  const nurNull = TAG("2026-11-09", [[1794182400001, null]]);
  assert.deepEqual(bodyBatteryBerichtTage([nurNull]), { berichte: 1, mitDatum: 1, mitReihe: 1, ungueltig: 0 }, "kein Fehler: Uhr ohne Body Battery");
  // Pruefer 16.11.2026: ein umbenannter Schluessel sah aus wie eine Uhr ohne Body Battery.
  const umbenannt = { ...TAG("2026-11-09", undefined), bodyBatteryValuesArray: undefined, bodyBatteryValues: [[1794204180000, 72]] };
  assert.deepEqual(bodyBatteryBerichtTage([umbenannt]), { berichte: 1, mitDatum: 1, mitReihe: 0, ungueltig: 0 });
  // Werte als Text oder Objekt.
  const alsText = TAG("2026-11-09", [[1794204180000, "72"], [1794207600000, { level: 67 }]]);
  assert.equal(bodyBatteryBerichtTage([alsText]).ungueltig, 2);
  assert.deepEqual(bodyBatteryBerichtTage([{ bodyBatteryValuesArray: [[1, 50]] }]), { berichte: 1, mitDatum: 0, mitReihe: 1, ungueltig: 0 }, "ohne Datum: Format unbekannt");
});

test("verdrahtet: der Sync nimmt die Tageswerte, das Live-Werkzeug findet den Tag auch ueber `date`", () => {
  const sync = readFileSync(new URL("../lib/garminConnect.ts", import.meta.url), "utf8");
  assert.match(sync, /const tageswerte = bodyBatteryTageswerte\(bodyBattery\);/);
  assert.match(sync, /for \(const \[date, wert\] of tageswerte\) entry\(date\)\.bodyBattery = wert;/, "die Tageswerte landen im Tag");
  assert.match(
    sync,
    /tageswerte\.size === 0 && bericht\.berichte > 0 && \(bericht\.mitDatum === 0 \|\| bericht\.mitReihe === 0 \|\| bericht\.ungueltig > 0\)/,
    "ein unbekanntes Format kommt ins Fehlerprotokoll",
  );
  assert.doesNotMatch(sync, /const date = toIsoDate\(point\.calendarDate\);/, "die alte Lesart kannte nur calendarDate");
  const live = readFileSync(new URL("../lib/liveGarminTool.ts", import.meta.url), "utf8");
  assert.match(live, /\(p\.calendarDate \?\? \(p as \{ date\?: unknown \}\)\.date\) === dateIso/);
  // Der Hoechstwert des Morgens ist der Stand nach der Nacht — so heisst er fuer das Modell,
  // sonst nennt der Coach am Abend 72, waehrend die Uhr 30 zeigt. Seit R-142 (24.12.2026) steht er nur
  // noch im Block auf seine Frage, weder im Kontext noch in der Nachricht nach dem Training.
  assert.deepEqual(uhrwerteListe(null, [{ date: "2026-12-24", source: "Garmin", bodyBattery: 72 }], "2026-12-24"), ["Körper-Akku nach der Nacht 72/100"]);
  for (const datei of ["../lib/coach.ts", "../lib/sync.ts"]) assert.doesNotMatch(readFileSync(new URL(datei, import.meta.url), "utf8"), /Body Battery nach der Nacht/, datei);
});
