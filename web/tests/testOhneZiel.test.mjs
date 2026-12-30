// Ein Leistungstest hat keine Zielvorgabe (lib/testOhneZiel.ts).
//
// Ein Feldtest mit Zieltempo ist eine Schwelleneinheit: das Ergebnis kann die Vorgabe
// nicht deutlich ueberschreiten. Werte fuer Einlaufen, Einrollen und Steigerungen
// bleiben, Werte fuer den Testteil und der Bezug auf den letzten Wert fallen weg.
//
// Die Texte sind den Testzeilen der Produktion nachgebildet, ohne Namen.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  OHNE_ZIEL_SATZ,
  TEST_AUFTRAG,
  istLeistungstest,
  istNebenteilName,
  istStufentest,
  testOhneZielwert,
  testProtokoll,
  zielwerteImTest,
} from "../lib/testOhneZiel.ts";

test("Was ein Leistungstest ist — und was ihn nur nennt", () => {
  for (const t of ["20-Minuten-Feldtest Lauf", "30-Minuten-Schwellentest", "Rampentest — FTP-Test", "VDOT-Feldtest (Lauf)", "Feldtest Strecke A — 20-Min-Zeitfahren", "Leistungstest: Ausdauer-Referenz", "Testtag: Ausdauer-Referenz", "CSS-Test", "Laktat-Stufentest"]) {
    assert.equal(istLeistungstest({ title: t }), true, t);
  }
  for (const t of [
    "Langer lockerer Lauf + Gel-Test",
    "Kraft-Retest (Pflichttermin)",
    "Motocross Fahrwerkstest (Tag 2)",
    "Grundlauf Z2 (länger) — Tag zwischen Feldtest-Nachwirkung und Wochenende",
    "Lockere Grundlage (Vorbereitung Feldtest)",
    "Stretching nach dem Test",
    "Schwellenlauf",
  ]) {
    assert.equal(istLeistungstest({ title: t }), false, t);
  }
  assert.equal(istLeistungstest({ title: "Feldtest", sessionTyp: "ruhe" }), false);
});

test("Die Ersatzzeilen der Beschwerden-Sperre sind kein Test — das Netz laesst sie, wie sie sind", () => {
  for (const t of [
    "Locker statt «Feldtest 20 Min»",
    "Locker aufs Rad statt Feldtest 20 Min",
    "Locker aufs Rad statt «Rampentest — FTP-Test»",
    "Ersatz ohne Rampentest",
    "Pause — Feldtest",
    "Pause — «Feldtest 20 Min»",
    "Locker statt „Testlauf“",
    "Locker statt «20-Min-Feldtest»",
    "Locker statt «Schwellenlauf mit anschliessendem Feldtest»",
    "Lockerer Lauf statt «20-Min-Feldtest»",
    "Ruhiger Lauf anstelle des Feldtest-Blocks",
    // Das Testwort weiter hinten: nur der Titelanfang sagt, dass es ein Ersatz ist.
    "Locker aufs Rad statt Lauf und Feldtest — Wade",
    "Ersatz ohne Lauf und Feldtest — Wade",
  ]) {
    assert.equal(istLeistungstest({ title: t }), false, t);
  }
  // Nachgestellt: so haette das Netz den lockeren Ersatz in ein Testprotokoll zurueckgeschrieben.
  const ersatz = { title: "Locker aufs Rad statt «Feldtest 20 Min»", detail: "45 Min locker radeln, Puls unter 140 bpm.", watchSport: "cycling" };
  assert.deepEqual(zielwerteImTest(ersatz), []);
  assert.equal(testOhneZielwert(ersatz), null);
  // Ein Test, der eine andere Einheit ersetzt, bleibt ein Test.
  for (const t of ["Feldtest statt Intervalle", "Rampentest statt Feldtest", "Feldtest ohne Uhr"]) {
    assert.equal(istLeistungstest({ title: t }), true, t);
  }
});

test("Zielwerte fuer den Testteil — Werte fuers Einlaufen und Unterschiede nicht", () => {
  const z = (title, detail) => zielwerteImTest({ title, detail });
  assert.deepEqual(z("Feldtest", "20 Min nach Gefühl an der Schwelle, Zielbereich 4:30–4:35/km."), ["Zielbereich 4:30–4:35/km"]);
  assert.deepEqual(z("Feldtest Rad", "20 Min bei 95 % FTP halten."), ["20 Min bei 95 % FTP halten"]);
  assert.deepEqual(z("CSS-Test", "2x400 m Zeitfahren, Ziel 1:45/100 m."), ["Ziel 1:45/100 m"]);
  // Der Bezug auf den letzten Wert ist ein Anker.
  assert.deepEqual(
    z("Rampentest — FTP-Test", "Ergebnis wird als neue FTP gesetzt — wir prüfen, ob du über die 223 W aus dem Feldtest vom 15.10. hinaus bist. Die Uhr zeigt aktuell 219 W."),
    ["ob du über die 223 W aus dem Feldtest vom 15.10. hinaus bist", "Die Uhr zeigt aktuell 219 W"],
  );
  // Der Bezug auf den letzten Wert, auch ohne Zahl.
  assert.deepEqual(z("Feldtest", "Zieh gleichmässig durch, orientier dich an deinem sauberen Wert vom 21.10."), ["orientier dich an deinem sauberen Wert vom 21.10"]);
  assert.deepEqual(z("Rampentest", "Wir schauen, ob du über deine alte FTP kommst."), ["ob du über deine alte FTP kommst"]);
  // Steht der Wert nur in der Klammer, ist nur die Klammer der Zielwert.
  assert.deepEqual(
    z("20-Minuten-Feldtest Lauf", "Tempo und Watt danach melden — die Zonen werden daraus neu gesetzt (letzte Basis: 4:16/km bzw. 416 W vom 21.10.)."),
    ["letzte Basis: 4:16/km bzw. 416 W vom 21.10"],
  );
  // Werte in der Klammer hinter dem Einlaufen gehoeren zum Einlaufen.
  assert.deepEqual(z("VDOT-Feldtest (Lauf)", "10 Min locker einlaufen (~6:35/km, Puls bis 130 bpm), dann 20 Min zügig."), []);
  assert.deepEqual(z("Feldtest", "So schnell wie beim letzten Test, dann steigern."), ["So schnell wie beim letzten Test"]);
  assert.deepEqual(z("Feldtest", "Orientier dich an deinem Gefühl, nicht an der Uhr."), []);
  // Protokoll mit Werten, Unterschiede, Rueckmeldung nach dem Test: kein Zielwert.
  assert.deepEqual(z("Rampentest (FTP-Test, morgens)", "10 Min Z1 einrollen @ 120-135 W, dann 3-4x 20 Sek Antritte @ 200-230 W, 5 Min locker @ 115-125 W, dann die Rampe bis zum Abbruch. Nach dem Test 5 Min ausfahren @ 110-120 W."), []);
  assert.deepEqual(z("Rampentest", "Morgens fahren: vor 10 Uhr läuft bei dir dieselbe Leistung mit 8–12 bpm tieferer HF. Bei Innentemperaturen über 24 Grad 5-10 bpm mehr toleriert."), []);
  assert.deepEqual(z("20-Minuten-Feldtest Lauf", "15 Min locker einlaufen + 3x20 s Steigerungen, dann 20 Min Zeitfahren alles was geht. Danach Pace und Watt melden."), []);
  // Rampen- und Stufentest: Startwert und Stufen sind das Protokoll — ein Zielwert nur mit Ziel- oder Bezugswort.
  assert.deepEqual(z("Rampentest", "Start bei 100 W, jede Minute +20 W bis zum Abbruch."), []);
  assert.deepEqual(z("Laktat-Stufentest", "Stufe 1 bei 150 W, je Stufe +30 W, 4 Min pro Stufe."), []);
  assert.deepEqual(z("Rampentest", "Bis zum Abbruch, Ziel: über 250 W."), ["Ziel: über 250 W"]);
  assert.deepEqual(z("Rampentest", "Garmin zeigt aktuell 219 W."), ["Garmin zeigt aktuell 219 W"]);
  // Im Feldtest ist derselbe Startwert eine Vorgabe.
  assert.deepEqual(z("Feldtest", "Start bei 4:30/km, dann steigern bis zum Ende."), ["Start bei 4:30/km"]);
  // Ein Unterschied im Feldtest (nicht im Rampentest, wo ohnehin nur ein Zielwort zaehlt).
  assert.deepEqual(z("Feldtest", "Vor 10 Uhr läuft bei dir dasselbe Tempo mit 8–12 bpm tieferer HF."), []);
  // Das Einlaufen in einer Klammer hinter dem Testteil gehoert zum Einlaufen.
  assert.deepEqual(z("Feldtest", "Dann 20 Min Testblock (nach 15 Min Einlaufen bei 130 bpm)."), []);
  // Keine Testzeile: nichts zu pruefen.
  assert.deepEqual(z("Schwellenlauf", "3x10 Min bei 4:10/km"), []);
});

test("Das Netz streicht nur die Saetze mit Zielwert — Strecke, Tageszeit und Protokoll bleiben", () => {
  const rampe = {
    title: "Rampentest — FTP-Test",
    watchSport: "cycling",
    detail:
      "Testwoche: der Test ersetzt deine Schlüssel-Einheit. 10–15 Min einrollen mit 3–4× 20–30 s Steigerungen, dann Rampentest bis zum Abbruch (Stufenformat, auf der Rolle). " +
      "Ergebnis wird als neue FTP gesetzt — wir prüfen, ob du über die 223 W aus dem Feldtest vom 15.10. hinaus bist. Die Uhr zeigt aktuell 219 W.",
  };
  const neu = testOhneZielwert(rampe);
  assert.ok(neu);
  assert.match(neu, /^Testwoche: der Test ersetzt deine Schlüssel-Einheit\. 10–15 Min einrollen mit 3–4× 20–30 s Steigerungen, dann Rampentest bis zum Abbruch \(Stufenformat, auf der Rolle\)\./);
  assert.doesNotMatch(neu, /223 W|219 W|hinaus|15\.10\./, "der ganze Satz faellt weg, auch nach dem Datum");
  assert.ok(neu.endsWith(OHNE_ZIEL_SATZ));
  assert.deepEqual(zielwerteImTest({ ...rampe, detail: neu }), [], "danach ist der Test sauber");

  // Nur der Satzteil mit dem Anker faellt, samt seiner verkuerzten Fortsetzung; Strecke und Protokoll bleiben.
  const lauf = {
    title: "Feldtest Strecke A — 20-Min-Zeitfahren",
    watchSport: "running",
    arbeitMin: 20,
    detail:
      "Test statt der regulären Einheit, Wochenumfang bleibt. Mittags bei Licht auf der Strecke A und zurück (deine Baseline-Strecke, durchgehend flach): " +
      "10 Min einlaufen, 3–4 kurze Steigerungen, dann 20 Min im Testblock — zieh gleichmässig durch, orientier dich an deinem sauberen Wert vom 21.10. (4:30/km bei 159–160 bpm), nicht an einem schnellen Start. 10 Min auslaufen.",
  };
  const ohne = testOhneZielwert(lauf);
  assert.equal(
    ohne,
    "Test statt der regulären Einheit, Wochenumfang bleibt. Mittags bei Licht auf der Strecke A und zurück (deine Baseline-Strecke, durchgehend flach): " +
      "10 Min einlaufen, 3–4 kurze Steigerungen, dann 20 Min im Testblock — zieh gleichmässig durch. 10 Min auslaufen. " +
      OHNE_ZIEL_SATZ,
  );
  assert.deepEqual(zielwerteImTest({ ...lauf, detail: ohne }), []);
  assert.equal(testOhneZielwert({ ...lauf, detail: ohne }), null, "ein zweiter Durchgang aendert nichts");

  // Der Kurzsatz vor dem gestrichenen "ob …" faellt mit, die Fortsetzung nach dem Strichpunkt bleibt.
  assert.equal(
    testOhneZielwert({
      title: "Rampentest — FTP-Test",
      watchSport: "cycling",
      detail: "10 Min einrollen, dann Rampentest bis zum Abbruch. Ergebnis wird als neue FTP gesetzt — wir prüfen, ob du über die 223 W hinaus bist; die Uhr zeigt aktuell 219 W, der Test liefert die sauberere Zahl.",
    }),
    "10 Min einrollen, dann Rampentest bis zum Abbruch. Ergebnis wird als neue FTP gesetzt — der Test liefert die sauberere Zahl. " + OHNE_ZIEL_SATZ,
  );
  // Der Wert nur in der Klammer: die Klammer faellt, der Satz bleibt.
  assert.equal(
    testOhneZielwert({ title: "20-Minuten-Feldtest Lauf", watchSport: "running", detail: "20 Min Zeitfahren alles was geht. Tempo und Watt danach melden — die Zonen werden daraus neu gesetzt (letzte Basis: 4:16/km bzw. 416 W vom 21.10.)." }),
    "20 Min Zeitfahren alles was geht. Tempo und Watt danach melden — die Zonen werden daraus neu gesetzt. " + OHNE_ZIEL_SATZ,
  );

  // Ein Satz ohne Streichung bleibt Zeichen fuer Zeichen, auch mit Strichpunkt und Zeilenumbruch.
  assert.equal(
    testOhneZielwert({ title: "VDOT-Feldtest (Lauf)", watchSport: "running", detail: "Nachgeholt vom 26.10.; nur bei ruhiger Wade.\nStruktur: 10 Min einlaufen → 20 Min zügig → 5 Min auslaufen.\nNotieren — daraus entsteht deine neue Schwellenpace statt der geschätzten 5:01/km." }),
    "Nachgeholt vom 26.10.; nur bei ruhiger Wade.\nStruktur: 10 Min einlaufen → 20 Min zügig → 5 Min auslaufen.\nNotieren. " + OHNE_ZIEL_SATZ,
  );
  // Auch Leerraum vor einem Komma bleibt, wo nichts gestrichen wird.
  assert.equal(
    testOhneZielwert({ title: "Feldtest", watchSport: "running", detail: "Mittags auf der Bahn , ganz flach. 15 Min einlaufen, dann 20 Min Testblock, Ziel 4:30/km." }),
    "Mittags auf der Bahn , ganz flach. 15 Min einlaufen, dann 20 Min Testblock. " + OHNE_ZIEL_SATZ,
  );
  // Faellt der Testteil selbst, kommt fuer Laufen das Protokoll aus dem Modul, und die Reste des alten Protokolls gehen.
  const ohneTestteil = testOhneZielwert({ title: "Feldtest", watchSport: "running", detail: "Mittags auf der Bahn. 15 Min einlaufen, dann 20 Min bei 4:30/km, 10 Min auslaufen." });
  assert.equal(ohneTestteil, `Mittags auf der Bahn. ${testProtokoll({ title: "Feldtest", watchSport: "running" })} ${OHNE_ZIEL_SATZ}`);

  // Ohne Zielwert: nichts zu tun. Ohne eindeutige Disziplin und ohne Protokoll: nichts aendern.
  assert.equal(testOhneZielwert({ title: "20-Minuten-Feldtest Lauf", detail: "20 Min Zeitfahren alles was geht." }), null);
  assert.equal(testOhneZielwert({ title: "CSS-Test", detail: "Nach dem Einschwimmen 2x400 m, Ziel 1:45/100 m." }), null, "Schwimmen kennt das Modul nicht");
});

test("Das Protokoll ohne Zielwert, und der Auftrag an die Planung", () => {
  assert.match(testProtokoll({ title: "Feldtest", watchSport: "running", arbeitMin: 30 }), /30 Minuten Testblock \(gewertet werden die letzten 20 Minuten\)/);
  assert.match(testProtokoll({ title: "Rampentest", watchSport: "cycling" }), /jede Minute etwas mehr Leistung/);
  assert.equal(testProtokoll({ title: "CSS-Test", watchSport: "swimming" }), null);
  for (const text of [OHNE_ZIEL_SATZ, testProtokoll({ title: "Feldtest", watchSport: "running" }), testProtokoll({ title: "Rampentest", watchSport: "cycling" })]) {
    assert.doesNotMatch(text, /R-\d|\b(?:fuer|ueber|gleichmaessig|durchhaeltst|naechst\w*|zurueck)\b|\d+\s*(?:W|bpm)\b|\d:\d\d/i, "Worte des Athleten, Umlaute, kein Zielwert");
  }
  assert.match(OHNE_ZIEL_SATZ, /gleichmässig durchhältst/);
  assert.match(TEST_AUFTRAG, /KEINEN Zielwert/);
  assert.match(TEST_AUFTRAG, /Plausibilitaets-Pruefung/);
});

// ── Pruefer vom 16.11.2026 ───────────────────────────────────────────────────

test("Die zwoelf Testtitel der Produktion bleiben Tests — die drei Rampentests sind Stufentests", () => {
  const titel = [
    "20-Min-Feldtest — Ankereinheit",
    "30-Min-Feldtest — Ankereinheit",
    "Feldtest 20 Min All-Out (Ankereinheit)",
    "VDOT-Feldtest (Lauf)",
    "Rampentest (FTP-Test, morgens)",
    "Rampentest (FTP-Test, morgens) — nachgeholt",
    "Leistungstest: Ausdauer-Referenz",
    "Leistungstest Grenchen (6-Min-Lauf + 6-Min-Plank)",
    "Testtag: Ausdauer-Referenz + Kraft-Erhalt (Vorschau)",
    "20-Minuten-Feldtest Lauf (Ankereinheit)",
    "Feldtest Stetten–Mellingen — 20-Min-Zeitfahren",
    "Rampentest — FTP-Test",
  ];
  for (const t of titel) assert.equal(istLeistungstest({ title: t }), true, t);
  assert.deepEqual(titel.filter((t) => istStufentest(t)), ["Rampentest (FTP-Test, morgens)", "Rampentest (FTP-Test, morgens) — nachgeholt", "Rampentest — FTP-Test"]);
});

test("Ein bestimmter Test bleibt einer — ein allgemeines Testwort in einem Training nicht", () => {
  for (const t of ["FTP-Retest", "FTP-Retest auf dem neuen Rad", "VDOT-Feldtest in Wettkampfschuhen", "LTHR-Test (Laktatschwelle bestimmen)", "20-Min-Zeitfahren (FTP)", "Feldtest 2x8 Min"]) {
    assert.equal(istLeistungstest({ title: t }), true, t);
  }
  for (const t of ["Testlauf im Renntempo", "Testfahrt neues Zeitfahrrad", "Zeitfahren 2x20 Min", "Test-Wettkampf 5 km", "Kadenz-Test", "Zeitfahren-Simulation", "Testlauf neue Schuhe", "Kraft-Retest (Pflichttermin)"]) {
    assert.equal(istLeistungstest({ title: t }), false, t);
  }
  // So schrieb das Netz eine Materialfahrt zum FTP-Testprotokoll um.
  assert.equal(testOhneZielwert({ title: "Testfahrt neues Zeitfahrrad", detail: "20 Min einrollen, dann 2x10 Min in Aero-Position bei 220-240 W, locker ausrollen.", watchSport: "cycling" }), null);
});

test("Ob ein Test ein Stufentest ist, sagt sein Testwort, nicht ein Wort irgendwo im Titel", () => {
  assert.equal(istStufentest("30-Min-Feldtest Laktatschwelle"), false);
  assert.equal(istStufentest("20-Min-Feldtest (statt Rampentest)"), false);
  assert.equal(istStufentest("Laktat-Stufentest"), true);
  assert.equal(istStufentest("Ramp-Test auf der Rolle"), true);
  // Damit faellt der Puls-Anker im Feldtest, den das Wort «Laktatschwelle» vorher schuetzte.
  assert.deepEqual(zielwerteImTest({ title: "30-Min-Feldtest Laktatschwelle", detail: "10 Min einlaufen, dann 30 Min bei 168-175 bpm, 10 Min auslaufen." }), ["dann 30 Min bei 168-175 bpm"]);
});

test("Ein Schrittname ist ein Teil drumherum nur nach seinem ersten Satzteil", () => {
  for (const n of ["Einlaufen locker", "Steigerung", "Locker auslaufen", "Pause", "Antritte 6x10 s"]) assert.equal(istNebenteilName(n), true, n);
  for (const n of [
    "Testblock 20 Min, nicht zu locker starten",
    "20 Min gleichmässig, nicht zu locker starten",
    "20 Min konstant, danach locker auslaufen",
    "20 Min Zeitfahren ohne Pause",
    "Hauptteil: 20 Min maximal, Erholung danach 10 Min",
    "20 Min all out, gegen Ende steigern",
    "",
    "2x10 Min",
  ]) {
    assert.equal(istNebenteilName(n), false, n);
  }
});
