// Leistungsschwellen: was kein Schwellenwert sein kann, darf weder gespeichert
// noch angezeigt werden.
//
// Anlass: in Produktion standen bei zwei von vier Konten 50.01 bzw. 49.59
// min/km als Laufschwelle — 1.2 km/h. Der Wert ging in jeden Coach-Prompt, in
// den Uhr-Prompt und in die Zonen. Von vier Schreibwegen prueften nur zwei.
//
// Die WICHTIGSTEN Faelle in dieser Datei sind die Regressionen: echte Werte
// echter Athleten muessen durchkommen. Eine zu enge Grenze waere schlimmer als
// der Fehler, den sie verhindern soll.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SCHWELLEN_GRENZEN, schwelleIstPlausibel, sichtbareSchwellen } from "../lib/thresholds.ts";

const paceIstPlausibel = (pace) => schwelleIstPlausibel("thresholdPaceMinPerKm", pace);

test("echte Werte kommen durch (Regression)", async (t) => {
  await t.test("die zwei gesunden Produktionskonten", () => {
    assert.ok(paceIstPlausibel(4.18), "4:11 min/km");
    assert.ok(paceIstPlausibel(4.68), "4:41 min/km");
  });

  await t.test("die Bandbreite echter Athleten, vom Elite- bis zum Freizeitlaeufer", () => {
    for (const p of [2.6, 3.0, 3.5, 4.0, 5.0, 6.0, 7.5, 9.0, 11.0]) {
      assert.ok(paceIstPlausibel(p), `${p} min/km muss durchkommen`);
    }
  });

  await t.test("Puls und Watt in realistischer Spannweite", () => {
    for (const bpm of [120, 145, 165, 178, 195, 205]) {
      assert.ok(schwelleIstPlausibel("lthrRun", bpm), `${bpm} bpm`);
      assert.ok(schwelleIstPlausibel("lthrRide", bpm), `${bpm} bpm`);
    }
    for (const w of [90, 150, 220, 300, 420, 500]) {
      assert.ok(schwelleIstPlausibel("ftpWatts", w), `${w} W`);
      assert.ok(schwelleIstPlausibel("strydCpWatts", w), `${w} W`);
    }
  });

  await t.test("ein Profil ohne unsinnige Werte wird UNVERAENDERT zurueckgegeben", () => {
    const s = { ftpWatts: 229, lthrRun: 178, thresholdPaceMinPerKm: 4.18, preferPowerTargets: true };
    // Absichtlich Identitaet, nicht deepEqual: kein unnoetiges Kopieren.
    assert.equal(sichtbareSchwellen(s), s);
  });
});

test("Unsinn wird abgefangen", async (t) => {
  await t.test("genau die zwei Werte aus Produktion", () => {
    assert.equal(paceIstPlausibel(50.01), false);
    assert.equal(paceIstPlausibel(49.59), false);
  });

  await t.test("der klassische Tippfehler: 50 statt 5.0", () => {
    assert.ok(paceIstPlausibel(5.0));
    assert.equal(paceIstPlausibel(50), false);
  });

  await t.test("Puls und Watt ausserhalb des Moeglichen", () => {
    assert.equal(schwelleIstPlausibel("lthrRun", 45), false);
    assert.equal(schwelleIstPlausibel("lthrRun", 400), false);
    assert.equal(schwelleIstPlausibel("ftpWatts", 5), false);
    assert.equal(schwelleIstPlausibel("ftpWatts", 2500), false);
  });

  await t.test("NaN, Infinity, null, undefined zaehlen nie als plausibel", () => {
    for (const v of [NaN, Infinity, -Infinity, null, undefined]) {
      assert.equal(schwelleIstPlausibel("thresholdPaceMinPerKm", v), false, String(v));
    }
  });

  await t.test("die Grenzen selbst sind eingeschlossen", () => {
    assert.deepEqual([2.49, 2.5, 12, 12.01].map(paceIstPlausibel), [false, true, true, false]);
    for (const [feld, [min, max]] of Object.entries(SCHWELLEN_GRENZEN)) {
      assert.ok(schwelleIstPlausibel(feld, min), `${feld} untere Grenze`);
      assert.ok(schwelleIstPlausibel(feld, max), `${feld} obere Grenze`);
    }
  });
});

test("sichtbareSchwellen entfernt NUR den kaputten Wert", async (t) => {
  await t.test("der Produktionsfall: Pace weg, alles andere bleibt", () => {
    const s = { ftpWatts: 229, lthrRun: 192, thresholdPaceMinPerKm: 50.01, preferPowerTargets: true };
    const r = sichtbareSchwellen(s);
    assert.equal(r.thresholdPaceMinPerKm, undefined, "der unsinnige Wert ist weg");
    assert.equal(r.ftpWatts, 229);
    assert.equal(r.lthrRun, 192);
    assert.equal(r.preferPowerTargets, true, "Nicht-Zahlen bleiben unangetastet");
  });

  await t.test("die Eingabe wird NICHT veraendert — sonst waere es eine stille Loeschung", () => {
    // Genau der Grund, warum nicht in getAthleteProfile gefiltert wird:
    // lib/garminMetrics.ts liest das Profil und schreibt es zurueck.
    const s = { thresholdPaceMinPerKm: 50.01, ftpWatts: 229 };
    sichtbareSchwellen(s);
    assert.equal(s.thresholdPaceMinPerKm, 50.01, "das Original behaelt seinen Wert");
  });

  await t.test("eigene Zonen und die Garmin-Herkunft ueberleben", () => {
    const s = {
      thresholdPaceMinPerKm: 50.01,
      customZones: { run: { z2Max: 155 } },
      __garmin: { ftpWatts: 229 },
    };
    const r = sichtbareSchwellen(s);
    assert.deepEqual(r.customZones, { run: { z2Max: 155 } });
    assert.deepEqual(r.__garmin, { ftpWatts: 229 });
  });

  await t.test("null und undefined ergeben null", () => {
    assert.equal(sichtbareSchwellen(null), null);
    assert.equal(sichtbareSchwellen(undefined), null);
  });

  await t.test("ein leeres Profil bleibt leer statt zu werfen", () => {
    assert.deepEqual(sichtbareSchwellen({}), {});
  });
});
