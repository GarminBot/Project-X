// Was der Coach im Gespraech ueber Ziel und Schwaeche braucht, muss im Chat ankommen (26.12.2026).
//
// Den Chat baut `compact: true`. Bis zum 26.12.2026 standen Fortschrittspfad, Limiter-Gespraech und
// Rad-Bestwerte hinter «if (compact) return ""»: gebaut, getestet, und im Chat nie zu sehen, weil jeder
// Test nur den Baustein pruefte oder den Quelltext las. Darum wird hier der echte Kontext gebaut.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAthleteContext } from "../lib/coach.ts";
import { FOKUS_PRAEFIX } from "../lib/limiter.ts";
import { shiftIsoDate, todayIsoZurich } from "../lib/time.ts";
import { laeufe, prognose } from "./zielHilfe.mjs";

const HEUTE = todayIsoZurich();
const vor = (n) => shiftIsoDate(HEUTE, -n);
const TEST = { datum: vor(3), feld: "thresholdPaceMinPerKm", wert: 4.21, protokoll: "20min_lauf", faktor: 0.95 };
const EIGENE = {
  lage: prognose({
    heute: HEUTE,
    laeufe: laeufe().map((l, i) => ({ ...l, date: vor(1 + 3 * i) })),
    tests: [{ datum: TEST.datum, label: "20-Minuten-Test", km: 5, sek: 1200, schwellePace: 4.21, gelaufen: true }],
  }),
  vorVierWochen: null,
};
const kontext = (o = {}, profil = {}) =>
  buildAthleteContext({
    profile: {
      userId: "t", name: "Testathlet", sport: "laufsport", level: "amateur", city: null, goal: "10 km unter 35 Minuten", weeklyGoalHours: 5,
      secondarySports: ["radsport"], constraints: null, preferences: null, coachIntroCompleted: true, memberSince: new Date("2026-01-01"),
      trainingAgeYears: 3, methodologyPreference: null, timezone: "Europe/Zurich", coachStyle: "partner", replyLength: "mittel", trainingApproach: "balanced",
      performanceSettings: { thresholdPaceMinPerKm: 4.21, testVerlauf: [TEST] },
      ...profil,
    },
    memory: [], activities: [], healthDays: [], races: [], plan: [],
    eigenePrognose: EIGENE,
    vo2maxVerlauf: [{ date: vor(5), lauf: 52, rad: null }],
    radBestwerte: { p5: { watt: 301, datum: vor(20) }, p20: { watt: 262, datum: vor(12) }, p60: null, fahrten: 4 },
    compact: true,
    ...o,
  });

test("Zielleiter, Limiter-Gespraech und Rad-Bestwerte stehen im Chat-Kontext", () => {
  assert.ok(EIGENE.lage.ok, "der Fall braucht eine Prognose");
  const chat = kontext();
  assert.match(chat, /## Zielleiter/);
  assert.match(chat, /10 km/);
  assert.match(chat, /## Limiter-Gespräch \(nach dem Test vom /);
  assert.match(chat, /## Rad-Bestwerte\n.*5 Min 301 W .*20 Min 262 W /);
  // Steht der Fokus fest, kommt er statt des Gespraechs.
  const fest = kontext({ memory: [{ id: "m1", source: "coach", content: `${FOKUS_PRAEFIX} Schwelle, weil sie weit unter der VO2max liegt`, createdAt: new Date(`${HEUTE}T08:00:00Z`) }] });
  assert.match(fest, /Fokus dieses Blocks \(vereinbart am /);
  assert.doesNotMatch(fest, /## Limiter-Gespräch/);
});

test("Die Renneinteilung steht im Chat-Kontext, sobald der Wettkampf in den naechsten 14 Tagen liegt", () => {
  const rennen = (tage) => [{ id: "r1", name: "Dorflauf Musterwil", date: shiftIsoDate(HEUTE, tage), priority: "A", sport: "laufsport", kind: "wettkampf", note: "7.5 km, Ziel 4:00/km (rund 30:00)" }];
  assert.match(kontext({ races: rennen(9) }), /## Renneinteilung/);
  assert.match(kontext({ races: rennen(9) }), /Dorflauf Musterwil/);
  assert.doesNotMatch(kontext({ races: rennen(40) }), /## Renneinteilung/);
});

test("Ist das Rennen von heute gelaufen, stehen Zeit und Abstand da und keine Einteilung mehr", () => {
  const race = { id: "r1", name: "Dorflauf Musterwil", date: HEUTE, priority: "A", sport: "laufsport", kind: "wettkampf", note: "7.5 km, Ziel 4:00/km (rund 30:00)", wettkampfDaten: { renntag: { startzeit: "11:20", gesetztAm: HEUTE } } };
  const lauf = (date) => ({ id: "a1", title: "Laufen", type: "running", date, distanceKm: 7.6, durationMin: 31, avgPaceMinPerKm: 4.05, avgHr: 172, source: "Garmin", startedAt: `${date} 11:20:00`, garminDetail: { gesamtSek: 1853 } });
  const davor = kontext({ races: [race] });
  assert.match(davor, /## Renneinteilung/);
  assert.match(davor, /Noch 0 Tage bis zum Start/);
  assert.match(davor, /Renntag \(manage_races, action renntag\): Start 11:20/);

  const danach = kontext({ races: [race], activities: [lauf(HEUTE)] });
  assert.match(danach, /Schon vorbei .*\n- .*Dorflauf Musterwil \[id r1\]\. Zeit laut Uhr: 30:53\. Ziel: 30:00\. Das sind 53 Sekunden über dem Ziel\.\nEs zählt die offizielle Zeit\. Nennt er sie, trag sie in derselben Antwort mit manage_races ein, ohne nachzufragen/);
  assert.match(danach, /Dorflauf Musterwil \(heute, Prio A\) ist vorbei/);
  assert.doesNotMatch(danach, /## Renneinteilung|Noch 0 Tage|Renntag \(manage_races/);
  assert.match(danach, /Keine kuenftigen Wettkaempfe hinterlegt/);

  // Nennt er die offizielle Zeit, gilt sie, und niemand soll nochmals danach fragen.
  const offiziell = kontext({ races: [{ ...race, wettkampfDaten: { resultat: { gesamtSek: 1847, segmente: [], erfasstAm: HEUTE } } }], activities: [lauf(HEUTE)] });
  assert.match(offiziell, /Offizielle Zeit: 30:47\. Ziel: 30:00\. Das sind 47 Sekunden über dem Ziel\./);
  assert.doesNotMatch(offiziell, /Zeit laut Uhr|Nennt er sie, trag sie|## Renn-Diagnostik/);

  // Vier Wochen lang, dann nur noch mit offizieller Zeit. In der Planung steht der Kalender wie bisher.
  const vom = (tage, daten) => kontext({ races: [{ ...race, date: vor(tage), wettkampfDaten: daten }], activities: [lauf(vor(tage))] });
  assert.match(vom(20), /Zeit laut Uhr: 30:53/);
  assert.doesNotMatch(vom(40), /Schon vorbei/);
  assert.match(vom(40, { resultat: { gesamtSek: 1847, segmente: [], erfasstAm: HEUTE } }), /Offizielle Zeit: 30:47/);
  const planung = kontext({ compact: false, races: [race], activities: [lauf(HEUTE)] });
  assert.doesNotMatch(planung, /Schon vorbei|ist vorbei/);
  assert.match(planung, /Noch 0 Tage bis zum Start/);
});

test("Gibt es im Laufen keine Tempovorgabe, steht auch kein Wettkampftempo in der Planung", () => {
  const plan = (schwellen, profil = {}) => kontext({ compact: false }, { performanceSettings: schwellen, ...profil });
  const s = { thresholdPaceMinPerKm: 4.21, testVerlauf: [TEST] };
  assert.match(plan(s), /Wettkampftempo 10 km: .*\d:\d\d\/km/);
  assert.match(plan(s), /Geprueft und vorhanden: Getestete Zonen/);
  // Er sieht kein Tempo, oder das Konto ist neu und die Schwelle nur getippt.
  for (const text of [plan({ ...s, geraete: [{ sport: "lauf", misst: ["puls_handgelenk"] }] }), plan({ thresholdPaceMinPerKm: 4.21 }, { aufnahme: { ab: new Date().toISOString() } })]) {
    assert.match(text, /Laufen: KEINE Pace/);
    assert.match(text, /Geprueft und vorhanden: Schwellenwerte \(keine Zahl als Vorgabe, siehe «## Zielbänder»\)/);
    assert.match(text, /## Zielleiter/);
    assert.doesNotMatch(text, /Wettkampftempo 10 km/);
  }
});

test("Eine Schwelle, aus der keine Vorgabe entstehen darf, traegt den Vermerk schon beim Wert", () => {
  // Probe vom 26.12.2026: der Coach las «Schwellenpace 5:12/km» und nannte sie einem neuen Athleten als Tempo.
  const neu = { aufnahme: { ab: new Date().toISOString() } };
  for (const compact of [true, false]) {
    const getippt = kontext({ compact }, { performanceSettings: { thresholdPaceMinPerKm: 4.21, ftpWatts: 230 }, ...neu });
    assert.match(getippt, /Schwellenpace 4:13\/km \(nicht als Vorgabe: siehe "## Zielbänder"\)/);
    assert.match(getippt, /FTP Rad 230W \(nicht als Vorgabe: siehe "## Zielbänder"\)/);
    assert.match(getippt, /## Zielbänder\n.*KEINE/);
    assert.doesNotMatch(kontext({ compact }), /nicht als Vorgabe/, "getestet: der Wert steht wie bisher");
  }
});

test("Fehlt die Schwelle, fordert der Kontext nicht dazu auf, eine aus einem Lauf zu rechnen", () => {
  for (const compact of [true, false]) assert.match(kontext({ compact }, { performanceSettings: null }), /## Leistungsschwellen\nKeine gesetzt\. Rechne keine aus einer Einheit aus: eine Schwelle kommt aus einem Test oder von ihm\./);
});

test("Neben dem Gewicht steht, wohin es soll, im Chat und in der Planung", () => {
  const tage = [{ date: HEUTE, weightKg: 71.3 }];
  for (const compact of [true, false]) {
    const text = kontext({ healthDays: tage, compact }, { goal: "10 km unter 35 Minuten, 5 kg zunehmen" });
    assert.match(text, /Gewicht 71\.3 kg.*; er will zunehmen/, `compact: ${compact}`);
    assert.doesNotMatch(kontext({ healthDays: tage, compact }), /; er will /, "ohne Ziel zum Gewicht keine Richtung");
  }
});

test("Ohne geladene Prognose kein Block: die Mahlzeit und der Gesundheitsalarm rechnen nichts am Ziel", () => {
  const ohne = kontext({ eigenePrognose: null });
  assert.doesNotMatch(ohne, /## Zielleiter|## Renneinteilung/);
});
