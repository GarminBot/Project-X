// Das Wetter einer Einheit in echten °C (lib/wetterPlausibel.ts).
//
// DER ANLASS (23.12.2026): Garmins alter Weg liefert immer Fahrenheit, umgerechnet
// wurde bis dahin nur ueber 40. In der Datenbank standen fuer Dezember 26 bis 39
// «°C» bei −3 bis +4 °C. Neue Zeilen sind richtig und tragen eine Marke; die alten
// werden beim Lesen gedeutet. Gefaehrlich sind beide Richtungen: eine alte Zeile
// stehen lassen — und einen richtigen Wert umrechnen.
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

import { werteAus } from "../lib/garminFit.ts";
import {
  istDrinnen,
  letzteTemperatur,
  temperaturDerEinheit,
  uebernommenesWetter,
  wetterDerEinheit,
} from "../lib/wetterPlausibel.ts";
import { leseWetter, renderEinheitUrteil } from "../lib/garminActivityDetail.ts";
import { berechneExecution } from "../lib/execution.ts";
import { bedingungFuerSession } from "../lib/hydration.ts";

/** Eine Zeile des alten Wegs: Garmins eigene Startzeit im Detail, keine Marke. */
const alt = (date, tempC, mehr = {}) => ({
  date,
  type: "running",
  title: "Lauf",
  garminDetail: { startZeit: `${date}T08:28:54.0`, wetter: { tempC, ...mehr } },
});
/** Dieselbe Zeile vom offiziellen Weg: unsere Ortszeit mit Leerschlag. */
const offiziell = (date, tempC) => ({
  date,
  type: "running",
  title: "Lauf",
  garminDetail: { startZeit: `${date} 08:28:54`, wetter: { tempC } },
});

// ── Schreiben ───────────────────────────────────────────────────────────────

test("der alte Weg speichert °C mit Marke, egal wie klein der Rohwert ist", () => {
  const w = leseWetter({ temp: 33, apparentTemp: 26, relativeHumidity: 88, windSpeed: 5, windDirectionCompassPoint: "W" });
  assert.equal(w.tempC, 1);
  assert.equal(w.gefuehltC, -3);
  assert.equal(w.feuchte, 88);
  assert.equal(w.einheit, "C");
  assert.equal(leseWetter({ temp: 86 }).tempC, 30, "ein Sommertag wie bisher");
  assert.equal(leseWetter({ relativeHumidity: 50 }).einheit, undefined, "ohne Temperatur keine Marke");
});

test("was der alte Weg neu schreibt, liest sich unveraendert — auch 28 °C im Dezember", () => {
  // Trainingslager im Sueden: 82 °F. Ohne die Marke saehe die Zeile aus wie eine alte.
  const zeile = { date: "2026-12-28", type: "running", title: "Lauf", garminDetail: { startZeit: "2026-12-28T09:00:00.0", wetter: leseWetter({ temp: 82 }) } };
  assert.equal(temperaturDerEinheit(zeile), 28);
  assert.deepEqual(wetterDerEinheit(zeile), { tempC: 28 }, "die Marke ist Buchhaltung und geht nicht nach aussen");
});

// ── Alte Zeilen ─────────────────────────────────────────────────────────────

test("eine alte Winterzeile wird umgerechnet", () => {
  for (const [wert, c] of [[26, -3], [30, -1], [33, 1], [39, 4]]) {
    assert.equal(temperaturDerEinheit(alt("2026-12-05", wert)), c, `${wert} im Dezember`);
  }
  assert.equal(temperaturDerEinheit(alt("2026-11-28", 35)), 2);
  // Unter 5 kann kein umgerechneter Wert liegen: 41 °F waren schon 5 °C.
  assert.equal(temperaturDerEinheit(alt("2026-12-05", 4)), -16);
});

test("eine alte Sommerzeile war schon umgerechnet und bleibt", () => {
  for (const t of [9, 16, 24, 31]) assert.equal(temperaturDerEinheit(alt("2026-09-10", t)), t);
  assert.equal(temperaturDerEinheit(alt("2026-08-02", 34)), 34);
  assert.equal(temperaturDerEinheit(alt("2026-12-05", 8)), 8, "ein milder Dezembertag");
});

test("eine alte Winterzeile, die °C oder °F sein kann, bekommt keinen Wert", () => {
  // 14 im Dezember: ein sehr milder Tag oder −10 °C (14 °F).
  for (const [tag, wert] of [["2026-12-05", 12], ["2026-12-05", 14], ["2026-01-10", 16], ["2026-02-10", 18]]) {
    assert.equal(temperaturDerEinheit(alt(tag, wert)), null, `${wert} am ${tag}`);
  }
  assert.equal(temperaturDerEinheit(alt("2026-12-05", 11)), 11, "darunter ist der milde Tag viel wahrscheinlicher");
  assert.equal(temperaturDerEinheit(alt("2026-11-10", 14)), 14, "im November kein Zweifel");
  assert.equal(temperaturDerEinheit(offiziell("2027-01-05", 14)), 14, "der offizielle Weg gilt");
});

test("die zwei Zeilen vom 19.09.: 45 sind 7 °C", () => {
  assert.equal(temperaturDerEinheit(alt("2026-09-19", 45)), 7);
});

test("gefuehlt wird fuer sich gedeutet: 42 °F war umgerechnet, 36 °F nicht", () => {
  assert.deepEqual(wetterDerEinheit(alt("2026-12-05", 6, { gefuehltC: 36 })), { tempC: 6, gefuehltC: 2 });
});

test("passt keine Lesart, gibt es keinen Wert — Wind und Feuchte bleiben", () => {
  assert.equal(temperaturDerEinheit(alt("2026-07-10", -5)), null, "−5 °F waeren −21 °C im Juli");
  assert.deepEqual(wetterDerEinheit(alt("2026-07-10", -5, { wind: "9 km/h W", feuchte: 40 })), { wind: "9 km/h W", feuchte: 40 });
});

test("ist die Herkunft nicht zu erkennen, wird nur aussortiert, nie umgerechnet", () => {
  const zeile = (date, tempC) => ({ date, garminDetail: { wetter: { tempC } } });
  assert.equal(temperaturDerEinheit(zeile("2026-12-05", 33)), null);
  assert.equal(temperaturDerEinheit(zeile("2026-08-17", 26)), 26);
});

test("der offizielle Weg liefert °C und wird nie angefasst", () => {
  for (const t of [-8, 3, 28, 39]) assert.equal(temperaturDerEinheit(offiziell("2027-01-05", t)), t);
  for (const t of [-8, 3, 12]) assert.equal(temperaturDerEinheit(offiziell("2026-12-22", t)), t);
});

test("altes Wetter neben einer offiziellen Startzeit: kein Wert, und beim Schreiben bereinigt", () => {
  // Die offizielle Datei kam nachtraeglich, trug kein Wetter und liess das alte stehen.
  assert.equal(temperaturDerEinheit(offiziell("2026-12-05", 33)), null);
  // Seither wird es uebernommen, solange die alte Startzeit noch danebensteht.
  const uebernommen = uebernommenesWetter(alt("2026-12-05", 33, { feuchte: 80 }));
  assert.deepEqual(uebernommen, { tempC: 1, feuchte: 80, einheit: "C" });
  const zeile = { date: "2026-12-05", garminDetail: { startZeit: "2026-12-05 08:28:54", wetter: uebernommen } };
  assert.equal(temperaturDerEinheit(zeile), 1);
  assert.equal(uebernommenesWetter({ date: "2026-12-05", garminDetail: { startZeit: "x" } }), undefined);
});

// ── Unter Dach ──────────────────────────────────────────────────────────────

test("unter Dach gibt es kein Wetter", () => {
  for (const [type, title] of [["indoor_cycling", "Rad"], ["virtual_ride", "Zwift - Watopia"], ["treadmill_running", "Lauf"], ["Rad", "Rolle 60 Min"], ["Rad", "Rollentraining 60 Min"], ["Rad", "Rollenfahrt"], ["Rad", "Lockere Rolleneinheit"], ["Rad", "Rolleinheit"], ["Lauf", "Hallentraining"]]) {
    assert.equal(istDrinnen(type, title), true, `${type} / ${title}`);
    assert.equal(wetterDerEinheit({ ...offiziell("2026-12-22", 3), type, title }), null);
  }
  for (const [type, title] of [["triathlon", "Challenge Davos"], ["Ski", "Rollerski Intervalle"], ["cycling", "Kontrollfahrt"], [null, null]]) {
    assert.equal(istDrinnen(type, title), false, `${type} / ${title} ist draussen`);
  }
});

// ── Die Leser ───────────────────────────────────────────────────────────────

test("letzte Temperatur: die juengste draussen, hoechstens zwei Wochen alt", () => {
  const heute = "2026-12-23";
  assert.equal(letzteTemperatur([alt("2026-08-10", 31)], heute), null, "die Hitze vom August gilt nicht mehr");
  assert.equal(letzteTemperatur([alt("2026-12-08", 33)], heute), null, "15 Tage sind zu lang");
  assert.equal(letzteTemperatur([alt("2026-12-09", 33)], heute), 1, "14 Tage gehen noch");
  const drinnen = { ...offiziell("2026-12-22", 19), type: "indoor_cycling" };
  // Reihenfolge der Liste egal, die Einheit unter Dach zaehlt nicht mit.
  assert.equal(letzteTemperatur([alt("2026-12-15", 30), drinnen, offiziell("2026-12-20", 5)], heute), 5);
  assert.equal(letzteTemperatur([], heute), null);
});

const runden = [5, 5, 5.6, 5.8].map((paceMinProKm) => ({ paceMinProKm, puls: 150, sekunden: 1200 }));
const mitDrift = (wetter, startZeit) =>
  berechneExecution(
    // Eine lange lockere Einheit: kuerzer gibt es keine Drift (tests/drift.test.mjs).
    { type: "running", title: "Longrun locker", durationMin: 95, distanceKm: 18, avgHr: 150, avgWatts: null, normalizedWatts: null, garminDetail: { runden, wetter, startZeit, sensoren: ["Pulssensor"] } },
    null,
  ).hinweise.join(" ");

test("die Drift bekommt keine Winterhitze als Ursache — echte Hitze schon", () => {
  const winter = mitDrift({ tempC: 33 }, "2026-12-05T08:28:54.0");
  assert.match(winter, /Aerobe Drift/);
  assert.doesNotMatch(winter, /33 Grad|wahrscheinlichste Ursache/);
  assert.match(mitDrift({ tempC: 29 }, "2026-07-05T08:28:54.0"), /bei 29 Grad die wahrscheinlichste Ursache/);
});

test("das Urteil der Uhr nennt die echte Temperatur, unter Dach keine", () => {
  const detail = { maxHr: 170, startZeit: "2026-12-05T08:28:54.0", wetter: { tempC: 30 } };
  assert.match(renderEinheitUrteil(detail), /-1°C/);
  assert.doesNotMatch(renderEinheitUrteil(detail), /30°C/);
  assert.doesNotMatch(renderEinheitUrteil(detail, { type: "indoor_cycling" }), /°C/);
});

test("die Trinkmenge rechnet mit der umgerechneten Temperatur, ohne Abruf", async (t) => {
  const echt = globalThis.fetch;
  t.after(() => { globalThis.fetch = echt; });
  globalThis.fetch = async () => { throw new Error("haette nicht abrufen duerfen"); };
  const b = await bedingungFuerSession({ detail: alt("2026-12-05", 33).garminDetail, datum: "2026-12-05", city: "Zuerich" });
  assert.deepEqual(b, { tempC: 1, feuchtePct: null, quelle: "session", indoor: false });
});

// ── Nur der Wetterdienst, nie der Sensor (R-153, 23.12.2026) ────────────────
//
// Der Sensor der Uhr misst Handgelenk, Jackenaermel und Sonne: im Winter 25 °C.
// Garmins Wetter-Endpunkt und die Wettermeldung in der FIT-Datei kommen von einem
// Wetterdienst. Etwas anderes liest heute niemand; das soll so bleiben.

test("die Temperatur des Sensors wird nie zum Wetter der Einheit", async () => {
  const start = new Date("2026-12-05T07:28:54Z");
  const werte = (mehr) =>
    werteAus(
      {
        sessionMesgs: [{ startTime: start, sport: "running", totalTimerTime: 1800, avgTemperature: 27, maxTemperature: 31 }],
        recordMesgs: Array.from({ length: 30 }, (_, i) => ({ timestamp: new Date(start.getTime() + i * 60_000), heartRate: 140, temperature: 28 })),
        ...mehr,
      },
      { type: "running", settings: null, startZeit: null },
    );
  const nurSensor = await werte({});
  assert.equal(nurSensor.detail?.wetter, undefined);
  assert.doesNotMatch(JSON.stringify(nurSensor), /"temperature"|:(27|28|31)[,}]/);
  // Gegenrichtung: die Wettermeldung daneben kommt an, und zwar mit ihrem Wert.
  const mitMeldung = await werte({ weatherConditionsMesgs: [{ weatherReport: "current", temperature: 2 }] });
  assert.equal(mitMeldung.detail?.wetter?.tempC, 2);
});

test("kein Code liest ein Temperaturfeld des Sensors", () => {
  const SENSOR = /average_temp|(?:average|avg|min|max)Temperature|directAirTemperature/;
  const quellen = readdirSync(new URL("../lib", import.meta.url), { recursive: true }).filter((d) => /\.tsx?$/.test(d));
  assert.ok(quellen.length > 200, "die Quellen wurden nicht gefunden");
  const treffer = quellen.filter((d) => SENSOR.test(readFileSync(new URL(`../lib/${d.replaceAll("\\", "/")}`, import.meta.url), "utf8")));
  assert.deepEqual(treffer, []);
});
