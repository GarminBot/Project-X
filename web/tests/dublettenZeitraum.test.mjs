// Derselbe Zeitraum ist dieselbe Einheit.
//
// Dauer und Distanz sind Indizien, der Zeitraum ist ein Beweis: niemand
// trainiert zweimal gleichzeitig. Die Erkennung kannte bis zum 14.11.2026 nur
// die Indizien — und die fehlen genau dann, wenn zwei Geraete dieselbe Einheit
// verschieden messen (die Uhr die ganze Stunde ohne Weg, das Indoor-Rad seine
// kuerzere Klasse mit Kilometern, Strava von der stehenden Aufzeichnung nur die
// Bewegungszeit). Es standen drei Einheiten da, die Tageslast zaehlte alle
// drei, und der Athlet bekam drei Rueckmeldungen.
//
// Die Zahlen unten sind erfunden; das Muster ist das gemeldete.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// lib/plan.ts und lib/sync.ts laden die Datenbank beim Import. Nur gegen die lokale.
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
assert.match(process.env.DATABASE_URL ?? "", /localhost|127\.0\.0\.1/, "nur gegen die lokale Datenbank");

const {
  groupLikelyDuplicateActivities,
  mergeDuplicateActivities,
  ueberlappungsAnteil,
  ordneEinheit,
  wegFehlt,
  UEBERLAPPUNG_ANTEIL,
  KURZAUFZEICHNUNG_MIN,
} = await import("../lib/analyticsShaping.ts");
const { activityLoad } = await import("../lib/trainingLoad.ts");
const { entdoppleReizZeilen } = await import("../lib/reiz.ts");
const { comparePlanToActual } = await import("../lib/plan.ts");
const { mergeGroupForCoaching } = await import("../lib/sync.ts");

const TAG = "2026-10-06";
const zeile = (id, source, type, start, durationMin, distanceKm = 0, extra = {}) => ({
  id,
  date: TAG,
  title: id,
  type,
  distanceKm,
  durationMin,
  avgHr: null,
  avgPaceMinPerKm: null,
  source,
  startedAt: start,
  ...extra,
});

// Die Stunde auf dem Indoor-Rad: die Uhr laeuft 50 Minuten mit Puls und ohne
// Weg, das Rad meldet seine 40-Minuten-Klasse mit Kilometern, und Strava macht
// aus der stehenden Uhr-Aufzeichnung eine Minute.
const uhr = () => zeile("uhr", "Garmin", "cycling", `${TAG} 18:10:00`, 50, 0.05, { avgHr: 121 });
const uhrStrava = () => zeile("uhr-strava", "Strava", "Rad", `${TAG}T18:10:00Z`, 1, 0.05, { avgHr: 117 });
const radStrava = () => zeile("rad-strava", "Strava", "Rad", `${TAG}T18:19:30Z`, 40, 17.4);

const permutationen = (xs) => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => permutationen([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));

test("Drei Zeilen aus zwei Quellen ueber denselben Zeitraum sind EINE Einheit — in jeder Reihenfolge", () => {
  const reihen = permutationen([uhr(), uhrStrava(), radStrava()]);
  assert.equal(reihen.length, 6);
  for (const reihe of reihen) {
    const gruppen = groupLikelyDuplicateActivities(reihe);
    assert.equal(gruppen.length, 1, `Reihenfolge ${reihe.map((z) => z.id).join(", ")}: ${gruppen.length} Einheiten`);
    assert.deepEqual(gruppen[0].activities.map((a) => a.id).sort(), ["rad-strava", "uhr", "uhr-strava"]);
  }
});

test("Die Probe dazu: der Stummel und die Klasse teilen keinen Zeitraum — erst die Uhr verbindet sie", () => {
  // Deshalb reicht ein einzelner Durchgang nicht: beginnt die Gruppe mit dem
  // Stummel, ist die Klasse schon uebersprungen, wenn die Uhr dazukommt.
  assert.equal(ueberlappungsAnteil(uhrStrava(), radStrava()), 0);
  assert.equal(groupLikelyDuplicateActivities([uhrStrava(), radStrava()]).length, 2, "ohne die Uhr sind es zwei Zeilen ohne Beleg");
  assert.equal(ueberlappungsAnteil(uhr(), uhrStrava()), 1);
  assert.equal(ueberlappungsAnteil(uhr(), radStrava()), 1);
});

test("Gemessen wird an der KUERZEREN Aufzeichnung — an der laengeren fiele der Stummel durch", () => {
  const a = uhr();
  const b = uhrStrava();
  const anteil = ueberlappungsAnteil(a, b);
  assert.equal(anteil, 1);
  // Die falsche Fassung daneben: derselbe Schnitt, geteilt durch die laengere.
  const gemeinsamSek = b.durationMin * 60;
  const anDerLaengeren = gemeinsamSek / (a.durationMin * 60);
  assert.ok(anDerLaengeren < UEBERLAPPUNG_ANTEIL, `an der laengeren gemessen waeren es ${anDerLaengeren}`);
});

test("Die Grenze: die Haelfte reicht, knapp darunter nicht", () => {
  // 30 Minuten, davon 15 bzw. 14 im Zeitraum der anderen.
  const lang = zeile("lang", "Garmin", "cycling", `${TAG} 08:00:00`, 60);
  const haelfte = zeile("h", "Strava", "Rad", `${TAG}T08:45:00Z`, 30);
  const knapp = zeile("k", "Strava", "Rad", `${TAG}T08:46:00Z`, 30);
  assert.equal(ueberlappungsAnteil(lang, haelfte), 0.5);
  assert.ok(ueberlappungsAnteil(lang, knapp) < 0.5);
  assert.equal(groupLikelyDuplicateActivities([lang, haelfte]).length, 1);
  assert.equal(groupLikelyDuplicateActivities([lang, knapp]).length, 2);
});

test("Dieselbe Quelle, Start zehn Minuten auseinander, derselbe Zeitraum: eine Einheit", () => {
  // Ohne die Uhr als Bruecke: zwei Geraete laden beide zu Strava hoch. Die
  // Schranke "eine Zeile je Quelle" gilt fuer die Indizien, nicht fuer den Zeitraum.
  const gruppen = groupLikelyDuplicateActivities([
    zeile("a", "Strava", "Rad", `${TAG}T18:10:00Z`, 50, 0.05),
    zeile("b", "Strava", "Rad", `${TAG}T18:20:00Z`, 40, 17.4),
  ]);
  assert.equal(gruppen.length, 1);
});

test("Zwei Einheiten hintereinander mit einem kurzen Schnitt bleiben zwei", () => {
  const gruppen = groupLikelyDuplicateActivities([
    zeile("erst", "Garmin", "cycling", `${TAG} 08:00:00`, 60, 28),
    zeile("dann", "Garmin", "cycling", `${TAG} 08:55:00`, 30, 12),
  ]);
  assert.equal(gruppen.length, 2);
});

test("Verschiedene Sportarten zur selben Zeit sind nie dieselbe Einheit", () => {
  const gruppen = groupLikelyDuplicateActivities([
    zeile("lauf", "Garmin", "running", `${TAG} 07:00:00`, 45, 8),
    zeile("rad", "Strava", "Rad", `${TAG}T07:00:00Z`, 45, 20),
  ]);
  assert.equal(gruppen.length, 2);
});

test("Ohne Startzeit sagt der Zeitraum nichts — es bleibt bei Dauer und Distanz", () => {
  assert.equal(ueberlappungsAnteil(zeile("a", "Manuell", "Rad", null, 50), uhr()), null);
  // Von Hand erfasst, gleiche Dauer: die bisherige Regel fuehrt sie zusammen.
  assert.equal(groupLikelyDuplicateActivities([zeile("hand", "Manuell", "Rad", null, 50), uhr()]).length, 1);
  // Von Hand erfasst, deutlich andere Dauer: zwei, wie bisher.
  assert.equal(groupLikelyDuplicateActivities([zeile("hand", "Manuell", "Rad", null, 20), uhr()]).length, 2);
});

test("Die zusammengefuehrte Einheit: Dauer und Puls von der Uhr, der Weg vom Rad, einmal gezaehlt", () => {
  const reihenfolge = ["Garmin", "Strava"];
  const einheiten = mergeDuplicateActivities([uhrStrava(), radStrava(), uhr()], reihenfolge);
  assert.equal(einheiten.length, 1);
  const e = einheiten[0];
  assert.equal(e.source, "Garmin", "es fuehrt die Quelle, die der Athlet vorn hat");
  assert.equal(e.durationMin, 50);
  assert.equal(e.avgHr, 121);
  assert.equal(e.distanceKm, 17.4, "die Meter GPS-Drift der Uhr weichen den Kilometern des Rads");

  // Die Tageslast: eine Einheit statt dreier.
  const settings = { lthrRide: 155 };
  const last = (zs) => zs.reduce((s, z) => s + activityLoad({ date: z.date, type: z.type, durationMin: z.durationMin, avgHr: z.avgHr, rpe: null, title: z.title }, settings), 0);
  const einzeln = last([uhr(), uhrStrava(), radStrava()]);
  const zusammen = last(einheiten);
  assert.ok(zusammen < einzeln * 0.75, `zusammen ${zusammen.toFixed(1)}, einzeln ${einzeln.toFixed(1)}`);
  assert.equal(Math.round(zusammen), Math.round(last([uhr()])));
});

test("Ein Stummel fuehrt nie: ohne die Uhr bestimmt die Klasse die Dauer, der Puls kommt vom Stummel", () => {
  // Strava vorn — und beide Zeilen sind von Strava. Der Stummel kaeme zuerst.
  const einheiten = mergeDuplicateActivities(
    [zeile("uhr-strava", "Strava", "Rad", `${TAG}T18:19:00Z`, 1, 0.05, { avgHr: 117 }), zeile("rad-strava", "Strava", "Rad", `${TAG}T18:19:30Z`, 40, 17.4)],
    ["Strava", "Garmin"],
  );
  assert.equal(einheiten.length, 1);
  assert.equal(einheiten[0].durationMin, 40);
  assert.equal(einheiten[0].distanceKm, 17.4);
  assert.equal(einheiten[0].avgHr, 117);
});

test("ordneEinheit: Quelle des Athleten zuerst, Stummel zuletzt, bei derselben Quelle die laengere", () => {
  const order = ["Manuell", "Garmin", "Strava"];
  const s = (id, source, durationMin) => ({ id, source, durationMin });
  assert.deepEqual(ordneEinheit([s("strava", "Strava", 40), s("garmin", "Garmin", 50)], order).map((z) => z.id), ["garmin", "strava"]);
  // Der Stummel der vorderen Quelle weicht der vollen Aufzeichnung der hinteren.
  assert.deepEqual(ordneEinheit([s("garmin-stummel", "Garmin", 2), s("strava", "Strava", 58)], order).map((z) => z.id), ["strava", "garmin-stummel"]);
  // Nur Stummel: dann fuehrt wieder die Quelle.
  assert.deepEqual(ordneEinheit([s("strava", "Strava", 2), s("garmin", "Garmin", 1)], order).map((z) => z.id), ["garmin", "strava"]);
  // Dieselbe Quelle: die laengere.
  assert.deepEqual(ordneEinheit([s("kurz", "Garmin", 40), s("lang", "Garmin", 75)], order).map((z) => z.id), ["lang", "kurz"]);
  // Dieselbe Quelle, und ein Geraet lief weiter: es fuehrt die Zeile nahe an der mittleren Dauer, nicht der Ausreisser.
  assert.deepEqual(
    ordneEinheit([s("lief-weiter", "Garmin", 370), s("garmin", "Garmin", 212), s("strava-a", "Strava", 204), s("strava-b", "Strava", 208), s("strava-c", "Strava", 248)], order).map((z) => z.id),
    ["garmin", "lief-weiter", "strava-b", "strava-a", "strava-c"],
  );
  // Die falsche Fassung daneben ("die laengere fuehrt") haette den Ausreisser genommen.
  assert.ok(370 > 212);
  // Genau an der Grenze ist es keine Kurzaufzeichnung mehr.
  assert.deepEqual(ordneEinheit([s("grenze", "Garmin", KURZAUFZEICHNUNG_MIN), s("strava", "Strava", 58)], order).map((z) => z.id), ["grenze", "strava"]);
});

test("wegFehlt: nur die Drift einer stehenden Aufzeichnung weicht, eine echte kurze Strecke bleibt", () => {
  assert.equal(wegFehlt(0.05, 17.4), true);
  assert.equal(wegFehlt(0, 17.4), true);
  assert.equal(wegFehlt(0.05, 0.3), false, "die andere Zeile hat selbst kaum einen Weg");
  assert.equal(wegFehlt(1.2, 17.4), false, "1.2 km sind gemessen, nicht gedriftet");
  // In der Zusammenfuehrung: ein kurzer echter Lauf behaelt seine Distanz.
  const e = mergeDuplicateActivities(
    [zeile("g", "Garmin", "running", `${TAG} 07:00:00`, 10, 1.2), zeile("s", "Strava", "Lauf", `${TAG}T07:00:00Z`, 10, 1.6)],
    ["Garmin", "Strava"],
  );
  assert.equal(e.length, 1);
  assert.equal(e[0].distanceKm, 1.2);
});

test("Die Rueckmeldung nach dem Training liest dieselbe Fuehrung wie die App", () => {
  const reihenfolge = ["Garmin", "Strava"];
  const zeilen = [uhrStrava(), radStrava(), uhr()];
  const app = mergeDuplicateActivities(zeilen, reihenfolge)[0];
  const coach = mergeGroupForCoaching(zeilen, reihenfolge);
  for (const feld of ["source", "durationMin", "avgHr", "distanceKm"]) {
    assert.equal(coach[feld], app[feld], `${feld}: Coach ${coach[feld]}, App ${app[feld]}`);
  }
  // Von Hand erfasst und vom Geraet gemessen: beide nennen die gemessene Dauer.
  const hand = zeile("hand", "Manuell", "Rad", null, 45);
  const geraet = zeile("geraet", "Garmin", "cycling", `${TAG} 18:10:00`, 48, 0, { avgHr: 121 });
  assert.equal(groupLikelyDuplicateActivities([hand, geraet]).length, 1);
  const appHand = mergeDuplicateActivities([hand, geraet], reihenfolge)[0];
  const coachHand = mergeGroupForCoaching([hand, geraet], reihenfolge);
  assert.equal(appHand.source, "Manuell");
  assert.equal(appHand.durationMin, 48);
  assert.equal(coachHand.durationMin, 48, "vorher nannte die Rueckmeldung die geschaetzten 45 Minuten");
});

test("Die Reiz-Bilanz zaehlt die Einheit einmal und nimmt die Dauer nicht vom Stummel", () => {
  const leer = { avgWatts: null, normalizedWatts: null, elevationGainM: null, trainingseffektAnaerob: null, paceZonen: null, pulsRunden: null, leistungsZonen: null, pulsZonen: null, runden: null };
  const z = (id, source, start, durationMin, distanceKm, avgHr = null) => ({ id, date: TAG, type: source === "Garmin" ? "cycling" : "Rad", title: id, durationMin, distanceKm, avgHr, avgPaceMinPerKm: null, source, startedAt: start, ...leer });
  const zeilen = [z("stummel", "Strava", `${TAG}T18:19:00Z`, 1, 0.05, 117), z("klasse", "Strava", `${TAG}T18:19:30Z`, 40, 17.4)];
  const eine = entdoppleReizZeilen(zeilen, ["Strava", "Garmin"]);
  assert.equal(eine.length, 1);
  assert.equal(eine[0].durationMin, 40);
  assert.equal(eine[0].avgHr, 117);
});

test("Eine Kurzaufzeichnung erfuellt keine geplante Einheit", () => {
  const geplant = [{ date: TAG, day: "Di", title: "Kurzintervalle auf dem Rad", sessionTyp: "hit" }];
  const stummel = { date: TAG, title: "Kurzintervalle auf dem Rad", distanceKm: 0, durationMin: 2, startZeit: `${TAG} 19:02:00`, type: "indoor_cycling" };
  const echt = { date: TAG, title: "Indoor-Radfahren", distanceKm: 0, durationMin: 56, startZeit: `${TAG} 19:05:00`, type: "indoor_cycling" };

  const nurStummel = comparePlanToActual(geplant, [stummel]);
  assert.equal(nurStummel[0].outcome, "ausgefallen", "zwei Minuten sind nicht die Einheit");
  assert.equal(nurStummel[0].actual, null);

  const beide = comparePlanToActual(geplant, [stummel, echt]);
  assert.equal(beide[0].outcome, "gemacht");
  assert.match(beide[0].actual, /Indoor-Radfahren, 56 Min/);
  assert.doesNotMatch(beide[0].actual, /2 Min/, "der Stummel steht nicht als Teil der Einheit da");

  // Genau an der Grenze zaehlt sie.
  const grenze = comparePlanToActual(geplant, [{ ...stummel, durationMin: KURZAUFZEICHNUNG_MIN }]);
  assert.equal(grenze[0].outcome, "gemacht");

  // Ein Ruhetag mit einem Stummel bleibt ein Ruhetag.
  const ruhe = comparePlanToActual([{ date: TAG, day: "Di", title: "Ruhetag", sessionTyp: "ruhe" }], [stummel]);
  assert.equal(ruhe[0].outcome, "ruhetag");
});
