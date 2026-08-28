// Quellen-agnostische Geraete-Werte (lib/geraeteWerte.ts) — die EINE
// Aufloesung fuer Schritte und VO2max ueber alle Verbraucher (Coach-Jetzt-
// Block, Dashboard, /analytics, Ernaehrungsbedarf).
//
// Der Kern, den diese Tests festhalten: ein Garmin-Schnappschuss gewinnt nur,
// wenn er von HEUTE ist; sonst zaehlt die neueste health_metrics-Zeile mit
// Wert — und die Quelle steht immer dabei, damit ein Apple-Wert nie wie ein
// Garmin-Wert aussieht.
import { test } from "node:test";
import assert from "node:assert/strict";
import { schritteHeute, vo2maxAusMetrics } from "../lib/geraeteWerte.ts";

const zeile = (date, source, steps = null, vo2max = null, herkunft = undefined) => ({
  date,
  source,
  steps,
  vo2max,
  herkunft,
});

test("Garmin-Schnappschuss von HEUTE gewinnt", () => {
  const s = schritteHeute({ date: "2026-08-28", steps: 8200 }, "2026-08-28", [
    zeile("2026-08-28", "Apple Health", 5000),
  ]);
  assert.deepEqual(s, { wert: 8200, quelle: "Garmin" });
});

test("ein gestriger Schnappschuss zaehlt nicht — dann die Metrics-Zeile von heute", () => {
  const s = schritteHeute({ date: "2026-08-27", steps: 8200 }, "2026-08-28", [
    zeile("2026-08-28", "Apple Health", 9843),
  ]);
  assert.deepEqual(s, { wert: 9843, quelle: "Apple Health" });
});

test("nur eine GESTRIGE Metrics-Zeile: keine Schritte — ein alter Zaehler wuerde heute etwas behaupten", () => {
  const s = schritteHeute(null, "2026-08-28", [zeile("2026-08-27", "Apple Health", 9843)]);
  assert.equal(s, null);
});

test("die Herkunft aus dem Merge gewinnt gegen die Leitzeilen-Quelle", () => {
  // Nach fuehreGesundheitsTageZusammen kann die Zeile als "Garmin" beschriftet
  // sein, waehrend das Schritte-FELD von Apple stammt.
  const s = schritteHeute(null, "2026-08-28", [
    zeile("2026-08-28", "Garmin", 9843, null, { steps: { quelle: "Apple Health" } }),
  ]);
  assert.deepEqual(s, { wert: 9843, quelle: "Apple Health" });
});

test("vo2maxAusMetrics: die neueste Zeile mit Wert, mit Datum und Quelle", () => {
  const v = vo2maxAusMetrics([
    zeile("2026-08-28", "Apple Health", null, null),
    zeile("2026-08-26", "Apple Health", null, 44.3),
    zeile("2026-08-20", "Apple Health", null, 43.1),
  ]);
  assert.deepEqual(v, { wert: 44.3, quelle: "Apple Health", datum: "2026-08-26" });
});

test("ohne Werte: null statt einer erfundenen Karte", () => {
  assert.equal(vo2maxAusMetrics([zeile("2026-08-28", "Garmin")]), null);
  assert.equal(vo2maxAusMetrics(null), null);
  assert.equal(schritteHeute(null, "2026-08-28", []), null);
});
