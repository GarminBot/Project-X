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
const { testLage, zyklusLage } = await import("../lib/zyklus.ts");
const { shiftIsoDate } = await import("../lib/time.ts");
const { buildFrameworkContext } = await import("../lib/framework.ts");
const { testSperreDerHauptsportart, testSperreAmTag, wendeMeldungAn } = await import("../lib/beschwerden.ts");

const melde = (liste, e, heute) => {
  const r = wendeMeldungAn(liste, e, heute, new Date(`${heute}T08:00:00Z`), () => 0.5);
  assert.equal(r.ok, true, r.ok ? "" : r.grund);
  return r.liste;
};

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

test("faellt die Sperre mitten in der Testwoche weg, wird am Tag danach angekuendigt", () => {
  // Pruefer 16.11.2026: sonst ging die Ankuendigung fuer die ganze Woche verloren.
  assert.equal(testHeuteAnkuendigen({ faellig: true }, { faellig: true }, false, true), true);
  assert.equal(testHeuteAnkuendigen({ faellig: true }, { faellig: true }, false, false), false);
  assert.equal(testHeuteAnkuendigen({ faellig: true }, { faellig: true }, true, true), false, "noch gesperrt");
});

test("nur eine Sperre des Tests der Hauptsportart zaehlt", () => {
  // Pruefer 16.11.2026: eine Schulter beim Schwimmen nahm einem Laeufer die Ankuendigung.
  const H = "2026-11-16";
  assert.equal(testSperreDerHauptsportart(null, H, "laufsport"), null);
  const schulter = melde(null, { action: "report", ort: "rechte Schulter", sportarten: ["schwimmen"], schmerzBelastung: 5 }, H);
  assert.equal(testSperreDerHauptsportart(schulter, H, "laufsport"), null, "die Schulter beim Schwimmen sperrt den Lauftest nicht");
  assert.equal(testSperreDerHauptsportart(schulter, H, "radsport"), null, "auch nicht den Radtest");
  // Pause fuers Laufen mit schmerzendem Gehen: Lauftest gesperrt, und als harte Einheit auch der Radtest.
  const wade = melde(null, { action: "report", ort: "linke Wade", sportarten: ["lauf"], alltagSchmerzfrei: false }, H);
  assert.match(testSperreDerHauptsportart(wade, H, "laufsport"), /linke Wade/);
  assert.match(testSperreDerHauptsportart(wade, H, "radsport"), /schmerzt noch das Gehen/);
  // Pause fuers Laufen, das Gehen schmerzt nicht mehr: der Radtest ist frei, der Lauftest nicht.
  const geht = melde(wade, { action: "update", alltagSchmerzfrei: true }, H);
  assert.equal(testSperreDerHauptsportart(geht, H, "radsport"), null);
  assert.match(testSperreDerHauptsportart(geht, H, "laufsport"), /Laufen pausiert wegen «linke Wade»/);
  // Ohne eindeutige Hauptsportart sperrt nur, was jede Sportart trifft.
  assert.equal(testSperreDerHauptsportart(geht, H, "triathlon"), null);
  const warn = melde(null, { action: "report", art: "warnzeichen", ort: "Brustschmerz" }, H);
  assert.match(testSperreDerHauptsportart(warn, H, "triathlon"), /Brustschmerz/);
  // Nach dem Abschluss: ein Test erst eine Woche spaeter.
  const p = melde(null, { action: "report", ort: "rechtes Knie", sportarten: ["lauf"], alltagSchmerzfrei: false, seit: "2026-11-01" }, "2026-11-01");
  const l = melde(p, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, "2026-11-03");
  const zu = melde(l, { action: "close" }, "2026-11-10");
  // Seit dem 23.12.2026 (lib/beschwerdeRueckkehr.ts) kommt nach einer Laufpause zuerst der
  // Wiederaufbau; die Woche bis zum Test zaehlt ab seinem Ende, nicht mehr ab dem Abschluss.
  assert.match(testSperreDerHauptsportart(zu, "2026-11-17", "laufsport"), /bis 30\.11\. im Wiederaufbau/);
  assert.match(testSperreDerHauptsportart(zu, "2026-12-07", "laufsport"), /erst ab 08\.12\./);
  assert.equal(testSperreDerHauptsportart(zu, "2026-12-08", "laufsport"), null);
});

test("gestern gesperrt liest den Stand von gestern: geschlossenes Warnzeichen, wieder schmerzfreies Gehen", () => {
  // Pruefer 16.11.2026: mit der heutigen Liste und dem Datum von gestern sah die
  // Wiederankuendigung nur den Ablauf von testAb.
  const MI = "2026-11-18";
  const DI = "2026-11-17";
  // Warnzeichen seit Sa, am Mi mit Grund geschlossen: Di gesperrt, Mi frei.
  const w = melde(null, { action: "report", art: "warnzeichen", ort: "Schwindel" }, "2026-11-14");
  const wZu = melde(w, { action: "close", grund: "Hausarzt hat es am Dienstag abgeklärt, alles in Ordnung" }, MI);
  assert.equal(testSperreDerHauptsportart(wZu, MI, "laufsport"), null);
  assert.match(testSperreAmTag(wZu, DI, "laufsport") ?? "", /Schwindel/, "am Dienstag war der Test gesperrt");
  assert.equal(testHeuteAnkuendigen({ faellig: true }, { faellig: true }, false, testSperreAmTag(wZu, DI, "laufsport") != null), true);
  // Radsportler, Wade, Laufen pausiert, Gehen schmerzt; am Mi Gehen schmerzfrei.
  const wade = melde(null, { action: "report", ort: "linke Wade", sportarten: ["lauf"], alltagSchmerzfrei: false }, "2026-11-14");
  const geht = melde(wade, { action: "update", alltagSchmerzfrei: true }, MI);
  assert.equal(testSperreDerHauptsportart(geht, MI, "radsport"), null);
  assert.match(testSperreAmTag(geht, DI, "radsport") ?? "", /schmerzt noch das Gehen/);
  // Was erst heute gemeldet wird, gab es gestern nicht.
  const neu = melde(null, { action: "report", ort: "rechtes Knie", sportarten: ["lauf"], alltagSchmerzfrei: false }, MI);
  assert.equal(testSperreAmTag(neu, DI, "laufsport"), null);
  assert.ok(testSperreDerHauptsportart(neu, MI, "laufsport"));
});

test("der Framework-Block verlangt keinen Pflicht-Test, solange eine Beschwerde ihn sperrt", () => {
  // Pruefer 16.11.2026: «TEST FAELLIG … PFLICHT» stand die ganze Testwoche neben «PAUSE für Laufen».
  const seit = new Date("2026-06-01T00:00:00Z");
  const tag = Array.from({ length: 70 }, (_, i) => shiftIsoDate("2026-09-01", i)).find((t) => testLage("amateur", seit, t).faellig);
  const makro = { zyklus: zyklusLage(seit, tag, "amateur"), lager: null, test: testLage("amateur", seit, tag) };
  const ohne = buildFrameworkContext("laufsport", "amateur", null, [], tag, makro);
  assert.match(ohne, /TEST FAELLIG/);
  const mit = buildFrameworkContext("laufsport", "amateur", null, [], tag, makro, null, null, null, "Laufen pausiert wegen «linke Wade»");
  assert.doesNotMatch(mit, /TEST FAELLIG|PFLICHT/);
  assert.match(mit, /Der faellige Test wird AUSGESETZT: Laufen pausiert wegen «linke Wade»\./);
});

test("verdrahtet: der Kontext rechnet gestern und die Sperre der Hauptsportart mit", () => {
  const coach = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  assert.match(coach, /const testGestern = testLage\(testTakt\.level, profile\.memberSince, gestern,/);
  assert.match(coach, /const testGesperrt = testSperreDerHauptsportart\(profile\.beschwerden, today, profile\.sport\) != null;/);
  assert.match(coach, /const testGesperrtGestern = testSperreAmTag\(profile\.beschwerden, gestern, profile\.sport\) != null;/);
  assert.match(coach, /testFaellig: !serieAktiv && testHeuteAnkuendigen\(test, testGestern, testGesperrt, testGesperrtGestern\)/);
  // Der Framework-Block bekommt dieselbe Sperre direkt nach dem Masters-Rahmen (danach nur noch
  // der VO2max-Erhalt fuer alle, seit dem 16.11.2026).
  assert.match(coach, /mastersBlock,\s*\/\/[^\n]*\n\s*testSperreDerHauptsportart\(profile\.beschwerden, today, profile\.sport\),\s*vo2maxAllgemein,\s*\)\}/);
});
