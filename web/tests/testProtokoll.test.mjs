// Framework 3.2: der Athlet meldet die ROHZAHL, jemand muss den Faktor anwenden.
//
// "Alternative: reiner 20-min-Test (gesamte Dauer gewertet), dann Korrekturfaktor
// ~98 % der Durchschnittswerte ansetzen, da All-out-20min sonst leicht zu hoch
// ausfaellt." — "Falls stattdessen ein 20-min-Test gefahren wird: 95 % der
// Durchschnittsleistung als FTP ansetzen (etablierter Korrekturfaktor), nicht
// den Rohwert."
//
// Bis hierher wandte den Faktor NIEMAND an, weder Code noch Prompt. "260 Watt im
// 20-Minuten-Test" wurde als FTP 260 gespeichert statt 247. Die
// Plausibilitaetsgrenze kann das prinzipiell nicht auffangen: beide Werte liegen
// mitten im erlaubten Band 40-700.
//
// Der Fehler ist nicht kosmetisch — die Schwelle bestimmt jede Zone, jedes
// Wattziel auf der Uhr und die hrTSS-Rechnung der Trainingslast.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { schwelleAusTest, TEST_PROTOKOLLE, schwelleIstPlausibel } from "../lib/thresholds.ts";

test("die Korrekturfaktoren stimmen mit dem Dokument ueberein", async (t) => {
  await t.test("Rad, 20-min-Test: 95 %", () => {
    assert.equal(TEST_PROTOKOLLE["20min_rad"].faktor, 0.95);
    assert.equal(schwelleAusTest("ftpWatts", 260, "20min_rad").wert, 247);
  });

  await t.test("Lauf, 20-min-Test: Tempo durch 0.95, Puls 98 % (Fynns Korrektur vom 22.12.2026)", () => {
    // Bis dahin galt 98 % auch auf das Tempo — die Schwelle war rund 8 bis 10 s/km zu schnell.
    assert.equal(TEST_PROTOKOLLE["20min_lauf"].faktor, 0.95);
    assert.equal(TEST_PROTOKOLLE["20min_lauf"].faktorPuls, 0.98);
    assert.equal(schwelleAusTest("lthrRun", 172, "20min_lauf").wert, 169);
    assert.equal(schwelleAusTest("thresholdPaceMinPerKm", 5, "20min_lauf").wert, 5.26);
    // Kontrolle nach Daniels: 5-km-Tempo plus 15 bis 19 s/km (hier 4:00 → 4:13, bei 5:00 → 5:16).
    const sek = (schwelleAusTest("thresholdPaceMinPerKm", 5, "20min_lauf").wert - 5) * 60;
    assert.ok(sek >= 15 && sek <= 19, `${sek} s/km`);
  });

  await t.test("30-min-Test mit Auswertung der letzten 20 Minuten: KEIN Faktor", () => {
    // Das Protokoll schliesst die nicht eingeschwungene Anfangsphase schon
    // selbst aus — ein zweiter Abschlag waere doppelt.
    assert.equal(schwelleAusTest("thresholdPaceMinPerKm", 4.2, "30min_lauf_letzte20").wert, 4.2);
  });

  await t.test("Rampentest und Laktattest: KEIN Faktor", () => {
    assert.equal(schwelleAusTest("ftpWatts", 260, "rampentest").wert, 260);
    assert.equal(schwelleAusTest("ftpWatts", 260, "laktat_stufentest").wert, 260);
  });

  await t.test("ohne Protokollangabe wird NICHT geraten", () => {
    // Lieber der Rohwert als ein erfundener Faktor. Die Werkzeug-Beschreibung
    // fordert das Modell auf, in dem Fall nachzufragen.
    assert.equal(schwelleAusTest("ftpWatts", 260, undefined).wert, 260);
    assert.equal(schwelleAusTest("ftpWatts", 260, "unbekannt").wert, 260);
  });
});

test("Pace ist ein Kehrwert — 95 % heisst LANGSAMER", async (t) => {
  await t.test("die Zahl wird groesser, nicht kleiner", () => {
    // Wer hier multipliziert statt zu dividieren, macht den Athleten schneller,
    // statt die Schaetzung zu korrigieren — und das Zielband der Einheit
    // waere dauerhaft zu scharf.
    const k = schwelleAusTest("thresholdPaceMinPerKm", 4.2, "20min_lauf");
    assert.ok(k.wert > 4.2, `Pace wurde schneller statt langsamer: ${k.wert}`);
    assert.equal(k.wert, 4.42);
  });

  await t.test("bei Watt umgekehrt", () => {
    assert.ok(schwelleAusTest("ftpWatts", 260, "20min_rad").wert < 260);
  });
});

test("gerundet wird passend zur Groesse", async (t) => {
  await t.test("Watt und Puls auf ganze Zahlen", () => {
    // 246.99 W waere Scheingenauigkeit.
    assert.equal(schwelleAusTest("ftpWatts", 261, "20min_rad").wert, 248);
    assert.ok(Number.isInteger(schwelleAusTest("lthrRide", 171, "20min_rad").wert));
  });

  await t.test("Pace auf zwei Nachkommastellen", () => {
    const w = schwelleAusTest("thresholdPaceMinPerKm", 4.37, "20min_lauf").wert;
    assert.equal(w, Number(w.toFixed(2)));
  });
});

test("der umgerechnete Wert wird geprueft, nicht der rohe", () => {
  // Die Reihenfolge zaehlt: geprueft gehoert der Wert, der tatsaechlich
  // gespeichert wird. Ein Rohwert knapp unter der Obergrenze koennte nach der
  // Umrechnung hineinrutschen — und umgekehrt.
  const s = readFileSync(new URL("../lib/performanceTool.ts", import.meta.url), "utf8");
  const i = s.indexOf("const setzeZahl =");
  assert.ok(i > 0, "setzeZahl ist weg");
  const block = s.slice(i, s.indexOf("};", i));
  const umrechnung = block.indexOf("schwelleAusTest(");
  const pruefung = block.indexOf("schwelleIstPlausibel(");
  assert.ok(umrechnung > 0 && pruefung > umrechnung, "geprueft wird vor der Umrechnung");
  assert.match(block, /schwelleIstPlausibel\(feld,\s*k\.wert\)/, "geprueft wird nicht der umgerechnete Wert");
});

test("der Rechenweg geht an den Coach zurueck", () => {
  // Eine STILLE Korrektur waere schlimmer als gar keine: der Athlet meldet 260
  // und sieht 247, ohne zu wissen warum.
  const s = readFileSync(new URL("../lib/performanceTool.ts", import.meta.url), "utf8");
  assert.match(s, /umgerechnet\[feld\] = /, "der Rechenweg wird nicht gesammelt");
  assert.match(s, /Umgerechnet nach Testprotokoll/, "der Rechenweg wird nicht zurueckgemeldet");
});

test("das Formular loescht nicht mehr, was es nicht kennt", () => {
  // performance_settings traegt mehr als die Formularfelder: `__garmin` merkt
  // sich, welche Schwellen von Garmin uebernommen wurden. Daran haengt, ob ein
  // Wert beim naechsten Snapshot aktualisiert werden darf. Ein vollstaendiges
  // Ersetzen liess ihn bei JEDEM Speichern verschwinden — danach galt jeder
  // Wert als manuell gepflegt und fror ein.
  //
  // Seit dem 17.10.2026 steht das in lib/schwellenFormular.ts, und der
  // bisherige Stand kommt unter der Sperre (tests/schwellenSchreibwege.test.mjs
  // erzwingt den Fall gegen die Datenbank).
  const a = readFileSync(new URL("../lib/actions.ts", import.meta.url), "utf8");
  assert.ok(a.includes("export async function savePerformanceSettingsAction"), "die Action ist weg");
  const s = readFileSync(new URL("../lib/schwellenFormular.ts", import.meta.url), "utf8");
  const i = s.indexOf("export async function speichereSchwellenFormular");
  assert.ok(i > 0, "die Formular-Logik ist weg");
  const block = s.slice(i, s.indexOf("\n}", i));
  assert.match(block, /\.\.\.bisher/, "das Formular ersetzt das Objekt wieder vollstaendig");
  assert.match(block, /aendereLeistungsschwellen\(userId, \(alt\) => \{\s*const bisher = alt \?\? \{\};/, "der bisherige Stand wird nicht unter der Sperre geladen");
});

test("die Plausibilitaetsgrenze konnte den Fehler nie fangen", () => {
  // Das ist der Grund, warum es Code braucht und keine Pruefung reicht: roh und
  // umgerechnet liegen BEIDE im erlaubten Band.
  assert.ok(schwelleIstPlausibel("ftpWatts", 260));
  assert.ok(schwelleIstPlausibel("ftpWatts", 247));
});
