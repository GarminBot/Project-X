// Die Erklaerungstexte hinter dem "i" muessen zur Rechnung passen.
//
// Was ein Test dazu leisten kann: (1) jede genannte Quelle existiert, und die
// genannte Funktion steht in dieser Datei — wird die Funktion umbenannt oder
// geloescht, faellt der Text auf, statt weiter eine Rechnung zu beschreiben,
// die es nicht mehr gibt; (2) die Zahlen im Text kommen aus denselben
// Konstanten wie die Rechnung, wo das Modul sie exportiert; (3) kein Text
// ist leer, jeder nennt ein Zeitfenster oder eine Eingangsgroesse.
//
// Was er NICHT leisten kann: pruefen, ob ein Satz die Formel richtig
// wiedergibt. Dafuer steht bei jedem Text die Quelle, und wer die Formel
// aendert, aendert den Text (Kommentar in lib/erklaerungen.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { ERKLAERUNG } from "../lib/erklaerungen.ts";
import { AUFBAU_PCT, PAUSE_TAGE, TREND_TAGE, VERLUST_PCT } from "../lib/trainingsstatus.ts";

const alle = Object.entries(ERKLAERUNG).map(([name, fn]) => {
  // Jede Funktion nimmt hoechstens ein Parameterobjekt; die Werte sind fuer
  // den Test beliebig, es geht um Struktur und Quellen.
  const p = { signale: 3, schwellen: { lthrRun: 160, lthrRide: 153 }, ohneHrv: false, sport: "Rad", lthr: 153, eigene: false, tage: 5, einsteiger: false, mx: false, ohne: ["piste", "golf"] };
  return [name, fn(p)];
});

test("Erklaerungstexte", async (t) => {
  await t.test("jeder Text hat Titel, Text und eine nachpruefbare Quelle", () => {
    assert.ok(alle.length >= 25, `nur ${alle.length} Erklaerungen`);
    for (const [name, e] of alle) {
      assert.ok(e.titel && e.text.length > 80, `${name}: Text zu kurz`);
      assert.ok(e.quelle, `${name}: keine Quelle`);
      // "a/b.ts · fn1, fn2, c/d.ts · fn3": ein Token mit ".ts" beginnt eine
      // neue Datei, alles andere sind Funktionen der zuletzt genannten. Jede
      // Datei muss existieren, jede Funktion in ihrer Datei vorkommen.
      const eintraege = [];
      for (const token of e.quelle.split(", ")) {
        if (/\.tsx?(\s|$)/.test(token)) {
          const [datei, fn] = token.split(" · ");
          eintraege.push({ datei, fns: fn ? [fn.trim()] : [] });
        } else {
          assert.ok(eintraege.length, `${name}: Funktion ohne Datei: ${token}`);
          eintraege[eintraege.length - 1].fns.push(token.trim());
        }
      }
      for (const { datei, fns } of eintraege) {
        const pfad = new URL(`../${datei}`, import.meta.url);
        assert.ok(existsSync(pfad), `${name}: Quelle ${datei} gibt es nicht`);
        const src = readFileSync(pfad, "utf8");
        for (const fn of fns) assert.ok(src.includes(fn), `${name}: "${fn}" steht nicht (mehr) in ${datei}`);
      }
    }
  });

  await t.test("die Zahlen im Trainingsstatus-Text sind die Konstanten der Rechnung", () => {
    const e = ERKLAERUNG.trainingsstatus();
    for (const z of [TREND_TAGE, PAUSE_TAGE, AUFBAU_PCT, VERLUST_PCT]) assert.ok(e.text.includes(String(z)), `Konstante ${z} fehlt im Text`);
  });

  await t.test("die Tageslast-Erklaerung nennt die tatsaechlichen Schwellen und den Rueckfall", () => {
    const mit = ERKLAERUNG.loadRatio({ schwellen: { lthrRun: 160, lthrRide: 153 } }).text;
    assert.match(mit, /Laufen 160 bpm, Rad 153 bpm/);
    assert.match(mit, /Watt fliessen nie ein/);
    const ohne = ERKLAERUNG.loadRatio({ schwellen: null }).text;
    assert.match(ohne, /70 % Intensität/);
    const nurLauf = ERKLAERUNG.fitness({ schwellen: { lthrRun: 160 } }).text;
    assert.match(nurLauf, /Rad nimmt den Laufwert/);
  });

  await t.test("die Norm-Erklaerung unterscheidet den Zweig ohne HRV", () => {
    assert.match(ERKLAERUNG.normAbweichung({ ohneHrv: true }).text, /keine HRV/);
    assert.match(ERKLAERUNG.normAbweichung({ ohneHrv: false }).text, /HRV-Abweichung/);
  });

  await t.test("Taper-Fenster im Saison-Text folgt dem Level", () => {
    assert.match(ERKLAERUNG.saisonPhase({ einsteiger: true }).text, /Taper 7 Tage/);
    assert.match(ERKLAERUNG.saisonPhase({ einsteiger: false }).text, /Taper 14 Tage/);
    assert.match(ERKLAERUNG.aufbauWochen({ einsteiger: false, mx: true }).text, /MX-Sharpening/);
  });
});
