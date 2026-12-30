// "Diese Woche" heisst Montag bis Sonntag (Entscheid Fynn, 07.11.2026).
//
// Nach seinem Long Run am Sa 07.11. las Erich "+89 % Volumen gegenueber der
// Vorwoche", und auf seine Frage nannte der Coach "72 Laufkilometer diese
// Woche gegen 29 in der Vorwoche". Beides waren die letzten sieben Tage —
// mit dem Long Run vom So 01.11. Seit Montag waren es 53.5 km. Der
// Wochensprung selbst steht in tests/volumensprung.test.mjs; hier die
// uebrigen Stellen, die "diese Woche" sagten und sieben Tage meinten: die
// Wochensummen unter der Trainingsliste, die Fakten der Rueckmeldung nach
// dem Training und der Satz im Ueberlastungs-Block.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { wochenMontag } from "../lib/time.ts";

const { kalenderwochenSummenText } = await import("../lib/coach.ts");
const { entscheideNachTraining } = await import("../lib/engines/decision.ts");
const { urteileUeberlastung } = await import("../lib/overload.ts");

// Erichs Einheiten vom 05.10. bis 07.11.2026 (zusammengefuehrt, aus der Produktion).
const E = (date, type, durationMin, distanceKm) => ({ date, type, title: type, durationMin, distanceKm, avgHr: null });
const ERICH = [
  E("2026-10-06", "running", 54, 8.49), E("2026-10-06", "strength_training", 52, 0), E("2026-10-07", "running", 57, 7.43),
  E("2026-10-08", "running", 65, 10.88), E("2026-10-08", "strength_training", 29, 0), E("2026-10-09", "running", 94, 15.64),
  E("2026-10-10", "running", 116, 20.02),
  E("2026-10-13", "running", 48, 8.34), E("2026-10-13", "strength_training", 41, 0), E("2026-10-14", "running", 50, 8.28),
  E("2026-10-15", "running", 95, 17.17), E("2026-10-16", "cycling", 60, 22.97), E("2026-10-17", "running", 110, 18.45),
  E("2026-10-20", "running", 45, 8.01), E("2026-10-21", "running", 54, 9.44), E("2026-10-22", "running", 88, 15.01),
  E("2026-10-23", "indoor_cycling", 60, 0), E("2026-10-24", "running", 108, 18.71), E("2026-10-25", "running", 50, 4.45),
  E("2026-10-27", "running", 64, 11.95), E("2026-10-27", "strength_training", 32, 0), E("2026-10-28", "running", 76, 12.43),
  E("2026-10-30", "indoor_cycling", 60, 0), E("2026-11-01", "running", 105, 18.26), E("2026-11-01", "running", 1, 0.23),
  E("2026-11-03", "running", 63, 11.6), E("2026-11-03", "strength_training", 39, 0), E("2026-11-04", "running", 62, 10.33),
  E("2026-11-05", "running", 83, 14.09), E("2026-11-06", "Rad", 1, 0.12), E("2026-11-06", "cycling", 60, 0.12),
  E("2026-11-07", "running", 99, 17.49),
];

test("wochenMontag: Montag bleibt, Sonntag gehoert zur Woche davor, ueber Monats- und Jahresgrenzen", () => {
  assert.equal(wochenMontag("2026-11-02"), "2026-11-02", "Montag");
  assert.equal(wochenMontag("2026-11-07"), "2026-11-02", "Samstag");
  assert.equal(wochenMontag("2026-11-08"), "2026-11-02", "Sonntag");
  assert.equal(wochenMontag("2026-11-01"), "2026-10-26", "der Sonntag davor");
  assert.equal(wochenMontag("2027-01-01"), "2026-12-28", "Freitag nach Neujahr");
  assert.equal(wochenMontag("2026-03-29"), "2026-03-23", "Sonntag der Zeitumstellung");
});

test("Wochensummen im Kontext: Kalenderwochen mit Montag, die laufende sagt, dass sie laeuft", () => {
  const text = kalenderwochenSummenText(ERICH, "2026-11-07", 3);
  assert.equal(
    text,
    "diese Woche (Mo 02.11. bis heute, laeuft noch): 7× 407 Min (Laufen 4× 54 km, Rad 2× 61 Min, Athletik 1× 39 Min) | Vorwoche (ab Mo 26.10.): 6× 338 Min (Laufen 4× 43 km, Rad 1× 60 Min, Athletik 1× 32 Min) | Woche ab Mo 19.10.: 6× 405 Min (Laufen 5× 56 km, Rad 1× 60 Min)",
  );
  // Die alten Zahlen (letzte sieben Tage) kommen nicht mehr vor.
  assert.doesNotMatch(text, /72 km|29 km/);
  // Am Montag steht die neue Woche mit einer Einheit da, als laufende Woche.
  const mo = kalenderwochenSummenText([...ERICH, E("2026-11-09", "running", 40, 7)], "2026-11-09", 2);
  assert.match(mo, /^diese Woche \(Mo 09\.11\. bis heute, laeuft noch\): 1× 40 Min \(Laufen 1× 7\.0 km\) \| Vorwoche \(ab Mo 02\.11\.\): 7× 407 Min \(Laufen 4× 54 km, Rad 2× 61 Min, Athletik 1× 39 Min\)$/);
  // Eine Woche ohne Einheit faellt weg, wie bisher.
  assert.equal(kalenderwochenSummenText(ERICH, "2026-11-23", 2), "");
});

// Fynns Wochen vom 30.11. bis 20.12.2026 (zusammengefuehrt, aus der Produktion).
// Im Modellvergleich vom 20.12. nannten vier von zwoelf Modellen auf "analysier
// meine letzten 4 Wochen" 25 km pro Woche — den 180-Tage-Schnitt der
// Laufprognose. Die Wochensumme daneben ("5× 52 km") warf Lauf, Rad und
// Padel zusammen und hiess nicht "Laufen".
const FYNN = [
  E("2026-11-30", "running", 38, 7.18), E("2026-12-01", "running", 58, 10.87), E("2026-12-03", "running", 28, 5.31),
  E("2026-12-04", "virtual_ride", 45, 17.15), E("2026-12-05", "running", 62, 11.56), E("2026-12-06", "running", 77, 13.14),
  E("2026-12-06", "strength_training", 25, 0),
  E("2026-12-07", "running", 35, 6.81), E("2026-12-07", "paddelball", 94, 4.49), E("2026-12-08", "running", 64, 12.33),
  E("2026-12-10", "running", 80, 15.3), E("2026-12-11", "virtual_ride", 30, 13.53), E("2026-12-12", "running", 74, 9.91),
  E("2026-12-13", "running", 93, 16.48),
  E("2026-12-14", "running", 36, 6.89), E("2026-12-15", "running", 57, 11.21), E("2026-12-16", "virtual_ride", 45, 20.21),
  E("2026-12-17", "running", 40, 6.87), E("2026-12-19", "running", 40, 6.86),
];

test("Wochensummen: Kilometer je Sportart, Padel nicht in den Laufkilometern", () => {
  const text = kalenderwochenSummenText(FYNN, "2026-12-20", 3);
  assert.equal(
    text,
    "diese Woche (Mo 14.12. bis heute, laeuft noch): 5× 218 Min (Laufen 4× 32 km, Rad 1× 20 km) | " +
      "Vorwoche (ab Mo 07.12.): 7× 470 Min (Laufen 5× 61 km, Rad 1× 14 km, Sonstiges 1× 94 Min) | " +
      "Woche ab Mo 30.11.: 7× 333 Min (Laufen 5× 48 km, Rad 1× 17 km, Athletik 1× 25 Min)",
  );
  // Keine Summe ueber alle Sportarten mehr: die alte "79 km" der Vorwoche
  // enthielt Rad und Padel.
  assert.doesNotMatch(text, /79 km|52 km|65 km/);
});

test("Wochensummen: die eigene Sportart zuerst, Langlauf heisst Langlauf", async () => {
  const { disziplinReihenfolge, disziplinNamen } = await import("../lib/sportreihe.ts");
  const rad = kalenderwochenSummenText(FYNN, "2026-12-20", 1, disziplinReihenfolge("radsport"));
  assert.match(rad, /\(Rad 1× 20 km, Laufen 4× 32 km\)$/, rad);
  const ski = [E("2026-12-15", "cross_country_skiing", 90, 18.4), E("2026-12-16", "running", 40, 7.2)];
  const lang = kalenderwochenSummenText(ski, "2026-12-20", 1, disziplinReihenfolge("ski"), disziplinNamen("ski"));
  assert.match(lang, /\(Langlauf 1× 18 km, Laufen 1× 7\.2 km\)$/, lang);
});

test("Rueckmeldung nach dem Training: 'Diese Woche bisher' zaehlt ab Montag", () => {
  const state = {
    activities: ERICH,
    plan: [],
    load: null,
    acwr: null,
    healthDays: [],
    tsbSeries: [],
    overload: { level: "ok", action: null, signals: [], activeCount: 0, hasData: true, nfor: false },
  };
  const longRun = { title: "Long Run Z2", date: "2026-11-07", type: "running", distanceKm: 17.49, durationMin: 99, avgHr: 136, avgPaceMinPerKm: 5.66 };
  const d = entscheideNachTraining(state, longRun);
  const woche = d.fakten.find((f) => f.startsWith("Diese Woche bisher"));
  assert.ok(woche, d.fakten.join("\n"));
  // 7 Einheiten seit Mo 02.11. — nicht 9 mit dem Long Run vom So 01.11.
  // Je Sportart, nie eine Kilometersumme ueber alle (R-128, 23.12.2026).
  assert.equal(woche, "Diese Woche bisher (seit Mo 02.11.): 7 Einheiten, 6.8 Std (Laufen 4× 54 km, Rad 2× 61 Min, Athletik 1× 39 Min)");
});

test("Ueberlastungs-Block: ein echter Sprung kommt aus den Einheiten, mit seinen Wochen", () => {
  // Vier Wochen je 3 x 60 Minuten, dann in dieser Woche bis Mittwoch schon
  // 3 x 80: 240 gegen 180 sind +33 %. Prueft, dass urteileUeberlastung die
  // Wochenrechnung wirklich an detectOverload gibt — ohne sie bliebe das
  // Signal stumm.
  const woche = (montag) => [0, 2, 4].map((d) => {
    const t = new Date(Date.parse(`${montag}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
    return { date: t, type: "Lauf", title: "Lauf", durationMin: 60, avgHr: null, distanceKm: 10, rpe: null };
  });
  // Zwoelf Wochen mit Puls und Schwellenpuls: unter sechs Wochen Daten oder Fitness 25 ruht
  // das ganze Flag (seit 16.11.2026), und hier geht es um die Verdrahtung des Sprungs.
  const montage = Array.from({ length: 12 }, (_, i) => new Date(Date.parse("2026-10-26T00:00:00Z") - i * 7 * 86_400_000).toISOString().slice(0, 10)).reverse();
  const vorher = montage.flatMap(woche).map((a) => ({ ...a, avgHr: 165 }));
  const jetzt = ["2026-11-02", "2026-11-03", "2026-11-04"].map((date) => ({ date, type: "Lauf", title: "Lauf", durationMin: 80, avgHr: 165, distanceKm: 10, rpe: null }));
  const v = urteileUeberlastung({ activities: [...vorher, ...jetzt], healthDays: [], performanceSettings: { lthrRun: 170 }, today: "2026-11-04", sex: null, geplant: [] });
  const vol = v.signals.find((s) => s.key === "volume");
  assert.equal(vol.active, true, vol.detail);
  assert.match(vol.detail, /^Woche Mo 02\.11\. bis heute \+33 % gegen die ganze Vorwoche \(Mo 26\.10\.–So 01\.11\.\)/);
  assert.match(vol.detail, /die Woche läuft bis So 08\.11\.$/);
});

test("kein Aufrufer in lib/ gibt detectOverload nur die nackte Zahl", () => {
  // Die Zahl ohne ihre Wochen ist der Weg, auf dem der alte Satz ("+89 % vs
  // Vorwoche") zurueckkaeme. weeklyVolumeJumpPct bleibt fuer Tests.
  const wurzel = new URL("../lib/", import.meta.url);
  const treffer = [];
  const scan = (unterordner) => {
    for (const e of readdirSync(new URL(unterordner, wurzel), { withFileTypes: true })) {
      if (e.isDirectory()) {
        scan(`${unterordner}${e.name}/`);
        continue;
      }
      if (!e.name.endsWith(".ts") || `${unterordner}${e.name}` === "overload.ts") continue;
      if (/\bweeklyVolumeJumpPct\s*:/.test(readFileSync(new URL(`${unterordner}${e.name}`, wurzel), "utf8"))) {
        treffer.push(`lib/${unterordner}${e.name}`);
      }
    }
  };
  scan("");
  assert.deepEqual(treffer, []);
});

test("Ueberlastungs-Block: der Wochensprung nennt seine Wochen, Erich hat am Samstag keinen", () => {
  const v = urteileUeberlastung({
    activities: ERICH.map((a) => ({ ...a, rpe: null })),
    healthDays: [],
    performanceSettings: null,
    today: "2026-11-07",
    sex: null,
    geplant: [],
  });
  const vol = v.signals.find((s) => s.key === "volume");
  assert.equal(vol.active, false, vol.detail);
  // Die Vorwoche (gewichtet 314) war leichter als der Schnitt der vier Wochen
  // (386) — gegen sie allein waeren es +22 % und ein aktives Signal.
  // Der Ausschnitt reicht nur rund 40 Tage zurueck: das Flag ruht (unter sechs Wochen Daten,
  // seit 16.11.2026), und der Satz sagt es.
  assert.equal(
    vol.detail,
    "Woche Mo 02.11. bis heute -1 % gegen den Schnitt der 4 Wochen davor (Mo 05.10.–So 01.11.), weil er über der Vorwoche liegt" +
      " — in Trainingsminuten, Rad und Schwimmen schwächer gewichtet; die Woche läuft bis So 08.11." +
      " (zaehlt nicht: bei weniger als 6 Wochen Daten oder Fitness unter 25 gilt die Grenze des Wochenumfangs)",
  );
});
