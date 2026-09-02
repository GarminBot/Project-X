/**
 * Eigene Zeitangaben: Regeln, Einzeltage, Ausnahmen — die Aufloesung auf einen
 * Kalendertag (lib/tagesbloecke.ts).
 *
 * Der Anlass (gemeldet, 02.09.2026): "ich arbeite heute bis 17:00 Uhr, und um
 * 18:30 Uhr habe ich einen Termin" soll auf der Tagesachse stehen und in die
 * Planung einfliessen — einmalig UND wiederkehrend ("jeden Werktag").
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  loeseTagesbloecke,
  loeseZeitraum,
  parseWochentage,
  istUhrzeit,
  normalisiereUhrzeit,
  renderTagesbloecke,
  wochentagIso,
  wochentageText,
} from "../lib/tagesbloecke.ts";

const zeile = (t = {}) => ({
  id: "z1",
  date: null,
  weekdays: null,
  regelId: null,
  entfaellt: false,
  startTime: "08:00",
  endTime: "17:00",
  allDay: false,
  title: "Arbeit",
  note: null,
  ...t,
});

// 2026-09-02 ist ein Mittwoch.
test("wochentagIso: Montag = 1, Sonntag = 7 (nicht 0)", () => {
  assert.equal(wochentagIso("2026-08-31"), 1); // Mo
  assert.equal(wochentagIso("2026-09-02"), 3); // Mi
  assert.equal(wochentagIso("2026-09-06"), 7); // So
});

test("parseWochentage versteht Kuerzel, Namen, Sammelbegriffe und Zahlen — und lehnt Unbekanntes ab", () => {
  assert.deepEqual(parseWochentage(["Mo", "Mi"]), [1, 3]);
  assert.deepEqual(parseWochentage(["montag", "Freitag."]), [1, 5]);
  assert.deepEqual(parseWochentage(["werktags"]), [1, 2, 3, 4, 5]);
  assert.deepEqual(parseWochentage(["wochenende"]), [6, 7]);
  assert.deepEqual(parseWochentage(["täglich"]), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(parseWochentage([3, 1, 3]), [1, 3]);
  assert.deepEqual(parseWochentage("Di, Do"), [2, 4]);
  assert.equal(parseWochentage(["Mo", "Blubb"]), null);
  assert.equal(parseWochentage([0]), null, "0 ist NICHT Sonntag — die JS-Zaehlung waere die Verwechslung");
  assert.equal(parseWochentage([]), null);
  assert.equal(parseWochentage(undefined), null);
});

test("istUhrzeit: HH:MM, 24:00 nur als Ende; normalisiert wird zweistellig", () => {
  assert.equal(istUhrzeit("17:00"), true);
  assert.equal(istUhrzeit("8:05"), true);
  assert.equal(istUhrzeit("24:00"), true);
  assert.equal(istUhrzeit("24:01"), false);
  assert.equal(istUhrzeit("17"), false);
  assert.equal(istUhrzeit("17.00"), false);
  assert.equal(istUhrzeit(""), false);
  assert.equal(normalisiereUhrzeit("8:5"), "08:05");
});

test("einmaliger Block gilt nur an seinem Tag", () => {
  const z = [zeile({ id: "e1", date: "2026-09-02", startTime: "18:30", endTime: "20:00", title: "Termin" })];
  assert.equal(loeseTagesbloecke(z, "2026-09-02").length, 1);
  assert.equal(loeseTagesbloecke(z, "2026-09-03").length, 0);
  const b = loeseTagesbloecke(z, "2026-09-02")[0];
  assert.equal(b.wiederkehrend, false);
  assert.equal(b.regelId, null);
  assert.equal(b.id, "e1");
});

test("Regel 'jeden Werktag' gilt Mo-Fr, nicht am Wochenende", () => {
  const z = [zeile({ id: "r1", weekdays: [1, 2, 3, 4, 5] })];
  assert.equal(loeseTagesbloecke(z, "2026-09-02").length, 1); // Mi
  assert.equal(loeseTagesbloecke(z, "2026-09-05").length, 0); // Sa
  assert.equal(loeseTagesbloecke(z, "2026-09-07").length, 1); // Mo
  const b = loeseTagesbloecke(z, "2026-09-02")[0];
  assert.equal(b.wiederkehrend, true);
  assert.equal(b.regelId, "r1");
  assert.equal(b.ausnahme, false);
});

test("Ausnahme 'entfaellt' nimmt die Regel an genau diesem Tag weg", () => {
  const z = [
    zeile({ id: "r1", weekdays: [1, 2, 3, 4, 5] }),
    zeile({ id: "a1", regelId: "r1", date: "2026-09-02", entfaellt: true }),
  ];
  assert.equal(loeseTagesbloecke(z, "2026-09-02").length, 0, "Mittwoch entfaellt");
  assert.equal(loeseTagesbloecke(z, "2026-09-03").length, 1, "Donnerstag gilt weiter");
});

test("Ausnahme mit anderen Zeiten ersetzt die Regel fuer diesen Tag und erbt den Titel", () => {
  const z = [
    zeile({ id: "r1", weekdays: [1, 2, 3, 4, 5] }),
    zeile({ id: "a1", regelId: "r1", date: "2026-09-02", startTime: "08:00", endTime: "15:00", title: "Arbeit" }),
  ];
  const b = loeseTagesbloecke(z, "2026-09-02")[0];
  assert.equal(b.endTime, "15:00");
  assert.equal(b.ausnahme, true);
  assert.equal(b.id, "a1", "die Ausnahme traegt den Block");
  assert.equal(b.regelId, "r1");
  // Der Folgetag bleibt bei der Regel.
  assert.equal(loeseTagesbloecke(z, "2026-09-03")[0].endTime, "17:00");
});

test("Ausnahmen werden nie als eigener Block gezaehlt", () => {
  const z = [
    zeile({ id: "r1", weekdays: [3] }),
    zeile({ id: "a1", regelId: "r1", date: "2026-09-02", startTime: "09:00", endTime: "12:00" }),
  ];
  // Eine Ausnahme UND die Regel am selben Tag: genau EIN Block.
  assert.equal(loeseTagesbloecke(z, "2026-09-02").length, 1);
});

test("ganztaegig: keine Uhrzeiten, steht vor den zeitlichen Bloecken", () => {
  const z = [
    zeile({ id: "t1", date: "2026-09-02", startTime: "18:30", endTime: "20:00", title: "Termin" }),
    zeile({ id: "g1", date: "2026-09-02", allDay: true, startTime: "09:00", endTime: "10:00", title: "Weg" }),
  ];
  const b = loeseTagesbloecke(z, "2026-09-02");
  assert.equal(b[0].title, "Weg");
  assert.equal(b[0].allDay, true);
  assert.equal(b[0].startTime, null, "allDay verwirft mitgegebene Uhrzeiten");
});

test("loeseZeitraum sortiert nach Tag und Startzeit", () => {
  const z = [
    zeile({ id: "r1", weekdays: [1, 2, 3, 4, 5] }),
    zeile({ id: "t1", date: "2026-09-02", startTime: "18:30", endTime: "20:00", title: "Termin" }),
    zeile({ id: "t2", date: "2026-09-03", startTime: "06:30", endTime: "07:00", title: "Frueh" }),
  ];
  const l = loeseZeitraum(z, "2026-09-02", "2026-09-03");
  assert.deepEqual(
    l.map((b) => `${b.datum} ${b.startTime} ${b.title}`),
    ["2026-09-02 08:00 Arbeit", "2026-09-02 18:30 Termin", "2026-09-03 06:30 Frueh", "2026-09-03 08:00 Arbeit"],
  );
});

test("loeseZeitraum deckelt bei 60 Tagen", () => {
  const z = [zeile({ id: "r1", weekdays: [1, 2, 3, 4, 5, 6, 7] })];
  assert.equal(loeseZeitraum(z, "2026-01-01", "2026-12-31").length, 60);
});

test("wochentageText benennt die gaengigen Muster", () => {
  assert.equal(wochentageText([1, 2, 3, 4, 5]), "jeden Werktag");
  assert.equal(wochentageText([6, 7]), "am Wochenende");
  assert.equal(wochentageText([1, 2, 3, 4, 5, 6, 7]), "täglich");
  assert.equal(wochentageText([3, 1]), "jeden Mo, Mi");
});

test("renderTagesbloecke: pro Tag eine Zeile, Regeln mit id, leer wenn nichts da", () => {
  const regeln = [zeile({ id: "r1", weekdays: [1, 2, 3, 4, 5] })];
  const bloecke = loeseZeitraum(
    [...regeln, zeile({ id: "t1", date: "2026-09-02", startTime: "18:30", endTime: "20:00", title: "Termin" })],
    "2026-09-02",
    "2026-09-03",
  );
  const text = renderTagesbloecke(bloecke, regeln, { heute: "2026-09-02", tage: 1 });
  assert.match(text, /^## Eigene Zeitangaben/);
  assert.match(text, /Mi 02\.09\.: 08:00-17:00 Arbeit \(Regel\), 18:30-20:00 Termin/);
  assert.match(text, /Do 03\.09\.: 08:00-17:00 Arbeit \(Regel\)/);
  assert.match(text, /Regeln: Arbeit jeden Werktag 08:00-17:00 \[id r1\]/);
  assert.equal(renderTagesbloecke([], [], { heute: "2026-09-02", tage: 1 }), "");
});

test("renderTagesbloecke zeigt nur das Fenster, aber alle Regeln", () => {
  const regeln = [zeile({ id: "r1", weekdays: [7] })]; // nur Sonntag
  const bloecke = loeseZeitraum(regeln, "2026-09-02", "2026-09-06");
  const text = renderTagesbloecke(bloecke, regeln, { heute: "2026-09-02", tage: 1 });
  assert.doesNotMatch(text, /So 06\.09\./, "ausserhalb des Fensters");
  assert.match(text, /Regeln: Arbeit jeden So/);
});
