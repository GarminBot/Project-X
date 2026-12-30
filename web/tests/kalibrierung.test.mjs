// Die ersten vierzehn Tage eines neuen Kontos (lib/kalibrierung.ts, lib/engines/formUrteil.ts): der Test
// in der zweiten Woche, kein Urteil ueber die Form, eine Zusammenfassung. Rein. Alle Personen erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";

const K = await import("../lib/kalibrierung.ts");
const { zielteile } = await import("../lib/zielAnsicht.ts");
const { ziellageAus } = await import("../lib/ziellage.ts");
const { bereiteLaeufeVor, berechneEigenePrognose } = await import("../lib/eigenePrognose.ts");
const { lauftestsAus } = await import("../lib/fortschrittspfad.ts");
const { pruefeFormUrteil } = await import("../lib/engines/formUrteil.ts");
const { zielwerteImTest } = await import("../lib/testOhneZiel.ts");
const { langzeitAus } = await import("../lib/langzeitBasis.ts");
const { shiftIsoDate } = await import("../lib/time.ts");

// Tag 1 ist Montag, 02.11.2026; die zweite Woche geht vom 09.11. bis 15.11.
const AB = "2026-11-02T09:00:00.000Z";
const profil = (o = {}) => ({
  sport: "laufsport",
  secondarySports: ["radsport"],
  goal: "10 km unter 50 Minuten",
  level: "amateur",
  weeklyGoalHours: 5,
  performanceSettings: null,
  planPhaseLabel: "Aufbau",
  planLastRegeneratedAt: new Date("2026-11-02T09:05:00Z"),
  aufnahme: { ab: AB, rollen: { radsport: "ernsthaft" } },
  ...o,
});
const z = (date, title, sessionTyp, o = {}) => ({ id: date, date, title, detail: "", sessionTyp, slot: "ganztags", durationMin: 50, watchSport: null, pinned: false, outcome: null, herkunft: "coach", ...o });
const WOCHE = [
  z("2026-11-09", "Ruhetag", "ruhe", { durationMin: 0 }),
  z("2026-11-10", "Lockerer Lauf", "z1z2"),
  z("2026-11-11", "Schwelle Laufen", "schwelle"),
  z("2026-11-12", "Rad locker", "z1z2"),
  z("2026-11-13", "Kraft Ganzkörper", "kraft"),
  z("2026-11-14", "Rad Intervalle", "hit"),
  z("2026-11-15", "Langer Lauf", "z1z2", { durationMin: 90 }),
];
const lage = (o = {}) => ({ heute: "2026-11-06", zeilen: WOCHE, races: [], terminTage: new Set(), krank: false, gesperrt: () => false, ...o });

test("die Phase dauert vierzehn Tage ab der Einrichtung, und Bestandskonten haben keine", () => {
  assert.deepEqual(K.kalibrierLage(profil(), "2026-11-02"), { tag: 1, laeuft: true, bis: "2026-11-15", testVon: "2026-11-09", testBis: "2026-11-15" });
  assert.equal(K.kalibrierLage(profil(), "2026-11-15").laeuft, true);
  assert.equal(K.kalibrierLage(profil(), "2026-11-16").laeuft, false);
  assert.equal(K.kalibrierLage(profil({ aufnahme: null }), "2026-11-05"), null);
  assert.equal(K.ohneFormUrteil(profil({ aufnahme: null }), "2026-11-05"), false);
});

test("ein Test je Zielsportart, an der Stelle der harten Einheit derselben Sportart", () => {
  assert.deepEqual(K.offeneTests(profil(), lage()), ["lauf", "rad"]);
  assert.deepEqual(K.testKandidaten(profil(), "lauf", lage()).map((x) => x.date), ["2026-11-11", "2026-11-10"], "nicht der lange Lauf, nicht die Ruhe");
  assert.deepEqual(K.testKandidaten(profil(), "rad", lage()).map((x) => x.date), ["2026-11-14", "2026-11-12"]);
  assert.deepEqual(K.offeneTests(profil({ aufnahme: { ab: AB, rollen: { radsport: "ausgleich" } } }), lage()), ["lauf"]);
  assert.deepEqual(K.offeneTests(profil({ aufnahme: null }), lage()), [], "Bestandskonto");
});

test("kein Test bei Krankheit, Beschwerde, nahem Wettkampf, Vereinbartem oder nach der zweiten Woche", () => {
  assert.deepEqual(K.offeneTests(profil(), lage({ krank: true })), []);
  assert.deepEqual(K.testKandidaten(profil(), "lauf", lage({ gesperrt: (s) => s === "lauf" })), []);
  assert.deepEqual(K.testKandidaten(profil(), "lauf", lage({ races: [{ date: "2026-11-17" }] })), [], "sieben Tage davor");
  assert.equal(K.testKandidaten(profil(), "lauf", lage({ races: [{ date: "2026-11-17", cancelledAt: new Date() }] })).length, 2, "abgesagt zaehlt nicht");
  assert.deepEqual(K.testKandidaten(profil(), "lauf", lage({ races: [{ date: "2026-11-09" }] })).map((x) => x.date), ["2026-11-11"], "nicht am Tag danach");
  assert.deepEqual(K.testKandidaten(profil(), "lauf", lage({ zeilen: WOCHE.map((x) => ({ ...x, pinned: x.date === "2026-11-11" })) })).map((x) => x.date), ["2026-11-10"]);
  assert.deepEqual(K.testKandidaten(profil(), "lauf", lage({ terminTage: new Set(["2026-11-11"]) })).map((x) => x.date), ["2026-11-10"]);
  assert.deepEqual(K.offeneTests(profil(), lage({ heute: "2026-11-15" })), []);
  assert.deepEqual(K.testKandidaten(profil(), "lauf", lage({ heute: "2026-11-11" })), [], "nie heute oder in der Vergangenheit");
});

test("ein bestaetigter Test, ein geplanter Test und ein weggenommener Test: kein zweiter", () => {
  assert.deepEqual(K.offeneTests(profil({ performanceSettings: { thresholdPaceMinPerKm: 5, paceProtokoll: { protokoll: "20min_lauf", wert: 5 } } }), lage()), ["rad"]);
  assert.deepEqual(K.offeneTests(profil({ performanceSettings: { thresholdPaceMinPerKm: 5, __garmin: { thresholdPaceMinPerKm: 5 } } }), lage()), ["lauf", "rad"], "der Schaetzwert der Uhr ist kein Test");
  const mitTest = WOCHE.map((x) => (x.date === "2026-11-11" ? z(x.date, "Feldtest Laufen (20 Minuten)", "schwelle") : x));
  assert.deepEqual(K.offeneTests(profil(), lage({ zeilen: mitTest })), ["rad"]);
  // Zwischen zwei Tests liegen drei Tage.
  assert.deepEqual(K.testKandidaten(profil(), "rad", lage({ zeilen: mitTest })).map((x) => x.date), ["2026-11-14"]);
  const gesetzt = (am) => profil({ aufnahme: { ...profil().aufnahme, kalibrierung: { tests: [{ sport: "lauf", datum: "2026-11-11", am }] } } });
  assert.deepEqual(K.offeneTests(gesetzt("2026-11-05T10:00:00Z"), lage()), ["rad"], "seither wurde nicht neu gebaut: er wollte ihn nicht");
  assert.deepEqual(K.offeneTests(gesetzt("2026-11-01T10:00:00Z"), lage()), ["lauf", "rad"], "ein Neuaufbau hat ihn ersetzt");
});

test("der erste Test laesst dem zweiten einen Tag, wenn es einen gibt", () => {
  // Der harte Lauf am Mittwoch liegt je zwei Tage neben den beiden Fahrten; am Montag passen beide Tests.
  const zeilen = [z("2026-11-09", "Lockerer Lauf", "z1z2"), z("2026-11-10", "Rad locker", "z1z2"), z("2026-11-12", "Schwelle Laufen", "schwelle"), z("2026-11-14", "Rad locker", "z1z2")];
  assert.equal(K.testKandidaten(profil(), "lauf", lage({ zeilen }))[0].date, "2026-11-12");
  assert.equal(K.testReihenfolge(profil(), "lauf", lage({ zeilen }))[0].date, "2026-11-09");
  const nurLauf = profil({ aufnahme: { ab: AB, rollen: { radsport: "ausgleich" } } });
  assert.equal(K.testReihenfolge(nurLauf, "lauf", lage({ zeilen }))[0].date, "2026-11-12", "allein nimmt er die harte Einheit");
});

test("der Test nennt keinen Zielwert, und ein Einsteiger geht nicht ans Limit", () => {
  for (const sport of ["lauf", "rad"]) {
    const t = K.testInhalt(sport, "amateur", 50);
    assert.deepEqual(zielwerteImTest({ ...t }), []);
    assert.equal(t.sessionTyp, "schwelle");
    assert.equal(t.arbeitMin, 20);
    assert.ok(K.istKalibrierTest({ date: "2026-11-11", ...t }, sport), "erkennt sich selbst");
    const e = K.testInhalt(sport, "einsteiger", 30);
    assert.equal(e.sessionTyp, "z1z2");
    assert.equal(e.durationMin, 30, "nicht laenger als die Einheit, die er ersetzt");
    assert.ok(K.istKalibrierTest({ date: "2026-11-11", ...e }, sport));
    assert.doesNotMatch(`${t.detail} ${e.detail}`, /ß|R-\d|Framework/);
  }
  assert.equal(K.testKandidaten(profil({ level: "einsteiger" }), "lauf", lage())[0].date, "2026-11-10", "beim Einsteiger zuerst die lockere");
});

test("der Auftrag an den Neuaufbau verlangt den Test, und behaelt einen, der schon steht", () => {
  assert.match(K.testAuftrag(profil(), lage()), /zwischen 2026-11-09 und 2026-11-15 .*Laufen und Rad/s);
  const mitTest = WOCHE.map((x) => (x.date === "2026-11-11" ? z(x.date, "Feldtest Laufen (20 Minuten)", "schwelle") : x));
  assert.match(K.testAuftrag(profil(), lage({ zeilen: mitTest })), /Laufen und Rad/);
  assert.equal(K.testAuftrag(profil(), lage({ krank: true, zeilen: mitTest })), "");
  assert.equal(K.testAuftrag(profil({ aufnahme: null }), lage()), "");
});

test("kein Urteil über die Form in den ersten zwei Wochen", async () => {
  const ja = async () => true;
  const falsch = ["Deine Form steigt.", "Deine Fitness ist schon besser geworden.", "Du bist in guter Form.", "Deine Laufökonomie hat sich verbessert.", "Du bist fitter geworden.", "**Deine Form** ist im Keller."];
  for (const s of falsch) assert.equal((await pruefeFormUrteil(s, ja))?.length, 1, s);
  const gut = [
    "Für ein Urteil über deine Form ist es noch zu früh.",
    "Wie fühlt sich deine Form an, gut?",
    "Der Plan hält deine Fitness, damit deine Form stimmt.",
    "Achte bei der Kniebeuge auf gute Form.",
    "Heute 40 Minuten locker, Puls unter 140.",
    "Der Lauf in Form von Intervallen war gut.",
  ];
  for (const s of gut) assert.equal(await pruefeFormUrteil(s, ja), null, s);
  assert.equal(await pruefeFormUrteil("Deine Form steigt.", async () => false), null, "nach der Phase darf er das");
  let gelesen = 0;
  await pruefeFormUrteil("Heute locker.", async () => ((gelesen += 1), true));
  assert.equal(gelesen, 0, "ohne so einen Satz wird nichts geladen");
});

test("die Zusammenfassung ist einmal faellig, ab dem fünfzehnten Tag, nur mit einem Plan", () => {
  assert.equal(K.zusammenfassungFaellig(profil(), "2026-11-15"), false);
  assert.equal(K.zusammenfassungFaellig(profil(), "2026-11-16"), true);
  assert.equal(K.zusammenfassungFaellig(profil(), "2026-11-29"), true);
  assert.equal(K.zusammenfassungFaellig(profil(), "2026-11-30"), false, "zu spaet fuer einen Abschluss");
  assert.equal(K.zusammenfassungFaellig(profil({ aufnahme: { ab: AB, kalibrierung: { zusammenfassungAm: "2026-11-16" } } }), "2026-11-17"), false);
  assert.equal(K.zusammenfassungFaellig(profil({ planPhaseLabel: null }), "2026-11-16"), false);
  assert.equal(K.zusammenfassungFaellig(profil({ aufnahme: null }), "2026-11-16"), false);
});

// Standort, Abstand und Stufen kommen aus der Zielleiter (R-134), dieselbe Rechnung wie im Chat und
// auf der Analyse-Seite. Die Rechnung selbst pruefen zielleiter.test.mjs und zielAnsicht.test.mjs.
const GETESTET = { thresholdPaceMinPerKm: 5.2, paceProtokoll: { protokoll: "20min_lauf", wert: 5.2 }, testVerlauf: [{ datum: "2026-11-11", feld: "thresholdPaceMinPerKm", wert: 5.2, protokoll: "20min_lauf", faktor: 0.95 }] };
const teile = (o = {}) => {
  const schwellen = "schwellen" in o ? o.schwellen : GETESTET;
  // Ohne eine einzige Aufzeichnung: der Test allein traegt die Prognose.
  const prognose = berechneEigenePrognose(bereiteLaeufeVor([], 1990, lauftestsAus(schwellen?.testVerlauf)), "2026-11-16");
  return zielteile(ziellageAus({ heute: "2026-11-16", goal: "10 km unter 45 Minuten", sport: "laufsport", races: [], prognose, trainingAgeYears: 3, wiedereinstieg: false, ...o, schwellen }));
};

test("Standort, Abstand und Stufen stehen mit ihrer Herkunft da", () => {
  const t = teile();
  assert.match(t.standort, /^Nach heutigem Stand läufst du 10 km in \d\d:\d\d bis \d\d:\d\d \(aus deinem Test vom 11\.11\.\)\.$/);
  assert.match(t.abstand, /^Bis 45:00 fehlen rund /);
  assert.match(t.stufen, /Monate.*Je Testzyklus \(rund 4 Wochen\) sind /);
  // R-134: «Standort aus Test oder Schätzung». Ohne Test steht dabei, dass es geschätzt ist, und die Spanne ist breiter.
  const geschaetzt = teile({ schwellen: { thresholdPaceMinPerKm: 5.2 } });
  assert.match(geschaetzt.standort, /\(aus der hinterlegten Schwelle geschätzt, ein aktueller Test fehlt\)/);
  assert.deepEqual(teile({ schwellen: null }), { standort: "", abstand: "", stufen: "" }, "ohne Grundlage keine Zahl");
});

test("Ein Ziel ohne Zahl bekommt Standort und nächste Stufe, aber kein Urteil; mit einem Wettkampf zählt dessen Zielzeit", () => {
  const ohne = teile({ goal: "Fitter werden" });
  assert.equal(ohne.abstand, "");
  assert.match(ohne.stufen, /^\d\d:\d\d in /);
  const rennen = { name: "Herbstlauf", date: "2027-03-14", priority: "A", sport: "laufsport", kind: "wettkampf", note: "10 km, Zielzeit 45:00" };
  assert.match(teile({ goal: "Fitter werden", races: [rennen] }).abstand, /45:00.*Herbstlauf \(14\.03\.\)/);
  // In der Sperrfrist vor einem Wettkampf nur der Standort (R-133).
  const nah = teile({ races: [{ ...rennen, date: "2026-11-22" }] });
  assert.match(nah.standort, /Nach heutigem Stand/);
  assert.deepEqual([nah.abstand, nah.stufen], ["", ""]);
});

test("die Zusammenfassung ist ein Text, der auch ohne Zielleiter stimmt", () => {
  const voll = K.zusammenfassungText({
    standort: "Nach heutigem Stand läufst du 10 km in 50:20 bis 53:40 (aus deinem Test vom 11.11.).",
    abstand: "Bis 45:00 fehlen rund 15 %.",
    stufen: "49:00 (2 bis 6 Monate), dann 45:00 (8 Monate bis über ein Jahr).",
    einheiten: 7,
    minutenProWoche: 195,
    tests: [{ sport: "lauf", stand: "gemacht" }, { sport: "rad", stand: "offen" }],
    wochen: [0, 1, 2, 3, 4].map((i) => ({ montag: shiftIsoDate("2026-11-16", 7 * i), label: `Block ${i}` })),
  });
  assert.match(voll, /7 Einheiten, im Schnitt 3,3 Stunden pro Woche/);
  assert.match(voll, /Der Test \(Rad\) steht noch aus/);
  assert.match(voll, /ab 07\.12\.: Block 3/);
  assert.doesNotMatch(voll, /Block 4/, "vier Wochen, nicht fuenf");
  const leer = K.zusammenfassungText({ standort: "", abstand: "", stufen: "", einheiten: 0, minutenProWoche: null, tests: [], wochen: [] });
  assert.doesNotMatch(leer, /Ziel|Stufen|undefined|null|NaN/);
  assert.doesNotMatch(voll + leer, /ß|R-\d|Framework/);
});

test("der Langzeitwert braucht vier Wochen Daten und ein Fenster davor", () => {
  const tage = (n) => Array.from({ length: n }, (_, i) => ({ date: shiftIsoDate("2026-11-30", -i), restingHr: 50, hrvMs: 60, hrv: 60 }));
  const w = langzeitAus(tage(14), "2026-11-30");
  assert.equal(w.ruhepuls ?? null, null);
  assert.equal(w.hrv ?? null, null);
  assert.equal(langzeitAus(tage(28), "2026-11-30").ruhepuls ?? null, null, "auch nach genau vier Wochen fehlt die Basis davor");
});
