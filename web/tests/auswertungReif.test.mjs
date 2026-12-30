// Wann eine Einheit ausgewertet wird und zu welcher Planeinheit sie gehoert
// (R-132, 23.12.2026) — die beiden reinen Module lib/auswertungReif.ts und
// lib/doppeltagZuordnung.ts. Der Ablauf mit Datenbank: auswertungReifAblauf.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";

import { anbieterDerQuelle, auswertungReif, EINHEITEN_ANBIETER, erwarteteAnbieter } from "../lib/auswertungReif.ts";
import { ordneTagZu, zuordnungsFakt } from "../lib/doppeltagZuordnung.ts";
import { STARTWERTE } from "../lib/startwerte.ts";
import { SOURCE_BY_PROVIDER } from "../lib/verbindungTrennen.ts";

const { ruheMin, hoechstensMin } = STARTWERTE.auswertung;

// ── WELCHE QUELLE WIRD ERWARTET? ────────────────────────────────────────────

const einheiten = (n, quellen, mehr = {}) => Array.from({ length: n }, () => ({ familie: "lauf", drinnen: false, quellen, ...mehr }));
const erwartet = (verbunden, verlauf, mehr = {}) => erwarteteAnbieter({ verbunden, familie: "lauf", drinnen: false, verlauf, ...mehr }).sort();

test("erwartet wird, wer solche Einheiten bisher geliefert hat", () => {
  assert.deepEqual(erwartet(["garmin", "polar"], einheiten(6, ["Garmin", "Polar"])), ["garmin", "polar"]);
  assert.deepEqual(erwartet(["apple_health", "google_health"], einheiten(3, ["Apple Health", "Google Health"])), ["apple_health", "google_health"]);
});

test("eine Quelle, die nie Einheiten liefert, wird nie erwartet", () => {
  assert.deepEqual(erwartet(["garmin", "whoop"], einheiten(8, ["Garmin"])), ["garmin"]);
  // Einmal in acht ist keine Gewohnheit.
  assert.deepEqual(erwartet(["garmin", "whoop"], [...einheiten(1, ["Garmin", "Whoop"]), ...einheiten(7, ["Garmin"])]), ["garmin"]);
});

test("auf Strava wartet niemand: der Coach sieht dessen Einheiten nicht", () => {
  assert.ok(!EINHEITEN_ANBIETER.includes("strava"));
});

test("eine getrennte Quelle wird nicht erwartet, auch wenn sie frueher lieferte", () => {
  assert.deepEqual(erwartet(["garmin"], einheiten(6, ["Garmin", "Polar"])), ["garmin"]);
});

test("ohne Verlauf wird nichts erwartet — auch nicht aus von Hand Eingetragenem", () => {
  assert.deepEqual(erwartet(["garmin", "polar"], []), []);
  assert.deepEqual(erwartet(["garmin", "polar"], einheiten(1, ["Garmin", "Polar"])), []);
  assert.deepEqual(erwartet(["garmin", "polar"], einheiten(5, ["Manuell"])), []);
});

test("die Rolle erwartet Zwift, die Ausfahrt nicht", () => {
  const verlauf = [
    ...einheiten(5, ["Garmin", "Zwift"], { familie: "rad", drinnen: true }),
    ...einheiten(3, ["Garmin", "Polar"], { familie: "rad" }),
  ];
  const verbunden = ["garmin", "polar", "zwift"];
  assert.deepEqual(erwartet(verbunden, verlauf, { familie: "rad", drinnen: true }), ["garmin", "zwift"]);
  assert.deepEqual(erwartet(verbunden, verlauf, { familie: "rad" }), ["garmin", "polar"]);
  // Zum ersten Mal Schwimmen: alle Einheiten zaehlen, die Indoor-Plattform nicht.
  assert.deepEqual(erwartet(verbunden, verlauf, { familie: "schwimmen" }), ["garmin"]);
});

test("Quellenname und Anbieter treffen sich", () => {
  assert.equal(anbieterDerQuelle("Apple Health"), "apple_health");
  assert.equal(anbieterDerQuelle("MyWhoosh"), "mywhoosh");
  // Jede Quelle, unter der ein Sync schreibt (lib/verbindungTrennen.ts), nicht nur die beiden oben.
  for (const [anbieter, quelle] of Object.entries(SOURCE_BY_PROVIDER)) assert.equal(anbieterDerQuelle(quelle), anbieter);
});

// ── REIF ODER NICHT ─────────────────────────────────────────────────────────

const JETZT = new Date("2026-12-23T18:00:00Z");
const vor = (min) => new Date(JETZT.getTime() - min * 60_000);
const reif = (gruppe, mehr = {}) =>
  auswertungReif({ gruppe, erwartet: ["garmin", "polar"], datum: "2026-12-23", fensterTage: 2, jetzt: JETZT, ...mehr });

test("alle da: sofort, ohne eine Minute Verzoegerung", () => {
  const r = reif([{ quelle: "Garmin", eingetroffen: vor(1) }, { quelle: "Polar", eingetroffen: vor(0) }]);
  assert.deepEqual(r, { reif: true, grund: "vollstaendig", fehlt: [] });
  assert.equal(reif([{ quelle: "Garmin", eingetroffen: vor(0) }], { erwartet: ["garmin"] }).reif, true, "nur eine Quelle");
  assert.equal(reif([{ quelle: "Garmin", eingetroffen: vor(0) }], { erwartet: [] }).reif, true, "keine Erwartung");
});

test("eine fehlt: warten, bis es ruhig ist", () => {
  const frisch = reif([{ quelle: "Garmin", eingetroffen: vor(ruheMin - 1) }]);
  assert.deepEqual(frisch, { reif: false, grund: "wartet", fehlt: ["polar"] });
  assert.equal(reif([{ quelle: "Garmin", eingetroffen: vor(ruheMin) }]).grund, "ruhe");
});

test("jedes neue Stueck beginnt die Ruhe von vorn — aber hoechstens bis zur Obergrenze", () => {
  // Die Aufzeichnung zur Garmin-Einheit kam eben erst.
  assert.equal(reif([{ quelle: "Garmin", eingetroffen: vor(20), ergaenzt: vor(3) }]).reif, false);
  assert.equal(reif([{ quelle: "Garmin", eingetroffen: vor(20), ergaenzt: vor(ruheMin) }]).grund, "ruhe");
  assert.equal(reif([{ quelle: "Garmin", eingetroffen: vor(hoechstensMin), ergaenzt: vor(1) }]).grund, "hoechstens");
});

test("am Rand des Rueckblicks wird nicht mehr gewartet", () => {
  // Der Rueckblick rechnet in UTC-Tagen: um Mitternacht waere die Einheit vom 21. weg.
  const gruppe = (jetzt) => [{ quelle: "Garmin", eingetroffen: new Date(jetzt.getTime() - 60_000) }];
  const spaet = new Date("2026-12-23T23:30:00Z");
  const frueh = new Date("2026-12-23T12:00:00Z");
  assert.equal(reif(gruppe(spaet), { datum: "2026-12-21", jetzt: spaet }).grund, "fenster");
  assert.equal(reif(gruppe(frueh), { datum: "2026-12-21", jetzt: frueh }).reif, false);
  assert.equal(reif(gruppe(spaet), { datum: "2026-12-23", jetzt: spaet }).reif, false, "die von heute hat Zeit");
});

// ── WELCHE PLANEINHEIT WAR DAS? ─────────────────────────────────────────────

const HIT = { title: "Schwelle 4x8 Min", sessionTyp: "schwelle", watchSport: "running", slot: "am", startTime: null };
const LOCKER = { title: "Lockerer Lauf 40 Min", sessionTyp: "z1z2", watchSport: "running", slot: "pm", startTime: null };
const KRAFT = { title: "Kraft Beine", sessionTyp: "kraft", watchSport: "strength", slot: "pm", startTime: null };
const auf = (id, type, uhr, mehr = {}) => ({ id, type, title: "Training", distanceKm: 8, durationMin: 45, startedAt: uhr ? `2026-12-23 ${uhr}:00` : null, ...mehr });
const titel = (m) => Object.fromEntries([...m].map(([id, p]) => [id, p.title]));

test("Doppeltag: der Abendlauf ist die Abendeinheit, nicht die erste des Tages", () => {
  assert.deepEqual(titel(ordneTagZu([HIT, LOCKER], [auf("a", "running", "18:10")])), { a: LOCKER.title });
  assert.deepEqual(titel(ordneTagZu([HIT, LOCKER], [auf("a", "running", "07:05")])), { a: HIT.title });
  assert.deepEqual(titel(ordneTagZu([HIT, LOCKER], [auf("b", "running", "18:10"), auf("a", "running", "07:05")])), { a: HIT.title, b: LOCKER.title });
});

test("die Sportart geht vor der Tageszeit", () => {
  // Kraft war fuer abends geplant und kam am Morgen, der Lauf umgekehrt.
  const m = ordneTagZu([HIT, KRAFT], [auf("k", "strength_training", "07:00", { distanceKm: 0 }), auf("l", "running", "18:00")]);
  assert.deepEqual(titel(m), { k: KRAFT.title, l: HIT.title });
});

test("eine andere Sportart passt nie, auch wenn sonst nichts da ist", () => {
  assert.equal(ordneTagZu([KRAFT], [auf("r", "cycling", "18:00", { title: "Ausfahrt" })]).size, 0);
  // Stravas Sammeltyp «Kraft» mit Kilometern: der Titel entscheidet.
  assert.deepEqual(titel(ordneTagZu([LOCKER], [auf("s", "Kraft", "18:00", { title: "Abendlauf" })])), { s: LOCKER.title });
});

test("gerudert am Lauftag: die Rueckmeldung beurteilt das Rudern, nie die Schwelle", () => {
  const RUDERN = { title: "Rudern locker", sessionTyp: "z1z2", watchSport: "other", slot: "ganztags", startTime: null };
  const rudern = auf("r", "indoor_rowing", "07:05", { title: "Rudern Ergometer", distanceKm: 6 });
  assert.equal(ordneTagZu([HIT], [rudern]).size, 0);
  assert.deepEqual(titel(ordneTagZu([HIT, RUDERN], [rudern])), { r: RUDERN.title });
});

test("eine Planeinheit wird nicht zweimal vergeben", () => {
  const m = ordneTagZu([LOCKER], [auf("a", "running", "07:00"), auf("b", "running", "18:00")]);
  assert.deepEqual(titel(m), { b: LOCKER.title });
});

test("die Startzeit im Plan zaehlt genauer als der Tagesabschnitt, und der ganze Tag wird zusammen verteilt", () => {
  const acht = { ...LOCKER, title: "Lauf um acht", slot: "am", startTime: "08:00" };
  const zehn = { ...LOCKER, title: "Lauf um zehn", slot: "am", startTime: "10:00" };
  // Der Lauf von 9:30 liegt naeher an zehn; dann bliebe dem spaeten aber nur acht.
  assert.deepEqual(titel(ordneTagZu([acht, zehn], [auf("x", "running", "09:30"), auf("y", "running", "11:00")])), { x: acht.title, y: zehn.title });
});

test("ohne Startzeit entscheidet die Dauer, dann die Reihenfolge", () => {
  const kurz = { ...LOCKER, title: "Kurz", slot: "ganztags", durationMin: 30 };
  const lang = { ...LOCKER, title: "Lang", slot: "ganztags", durationMin: 90 };
  assert.deepEqual(titel(ordneTagZu([kurz, lang], [auf("a", "running", null, { durationMin: 88 })])), { a: "Lang" });
  assert.deepEqual(titel(ordneTagZu([HIT, LOCKER], [auf("a", "running", null)])), { a: HIT.title });
});

test("Ruhetag und abgesagte Einheit: der Ruhetag nie, die abgesagte nur als letzte", () => {
  assert.equal(ordneTagZu([{ title: "Ruhetag", sessionTyp: "ruhe", startTime: null }], [auf("a", "running", "07:00")]).size, 0);
  const abgesagt = { ...HIT, outcome: "ausgefallen" };
  assert.deepEqual(titel(ordneTagZu([abgesagt, LOCKER], [auf("a", "running", "07:00")])), { a: LOCKER.title });
  assert.deepEqual(titel(ordneTagZu([abgesagt], [auf("a", "running", "07:00")])), { a: HIT.title });
});

test("der Satz fuer das Modell: nur am Doppeltag, mit dem, was noch offen ist", () => {
  const plan = [HIT, LOCKER];
  const m = ordneTagZu(plan, [auf("a", "running", "07:05")]);
  assert.equal(
    zuordnungsFakt(plan, m, "a"),
    "Von den geplanten Einheiten dieses Tages ist das hier «Schwelle 4x8 Min» (morgens). Vergleiche nur mit dieser. Noch ohne Aufzeichnung: «Lockerer Lauf 40 Min» (abends).",
  );
  assert.match(zuordnungsFakt(plan, m, "fremd"), /^Zu dieser Aufzeichnung passt keine/);
  assert.doesNotMatch(zuordnungsFakt([HIT, { ...LOCKER, outcome: "ausgefallen" }], m, "a"), /Noch ohne/, "abgesagt ist nicht offen");
  assert.equal(zuordnungsFakt([HIT], m, "a"), null, "eine Einheit braucht keinen Satz");
});
