// Die Aufzeichnung einer Garmin-Uhr lesen (lib/garminFit.ts).
//
// Gebaut wird sie mit Garmins eigenem Encoder, gelesen mit Garmins Decoder:
// geprueft ist unsere Uebersetzung, nicht ein nachgebauter Parser.
import test from "node:test";
import assert from "node:assert/strict";
import { Encoder, Profile } from "@garmin/fitsdk";
import { istGarminDateiAdresse, ladeAufzeichnung, leseFit, teileDatei, verdichte, werteAus } from "../lib/garminFit.ts";
import { ordneZu } from "../lib/garminPush.ts";
import { baueLauf, baueTriathlon, T0 } from "./garminFitBau.mjs";

const lies = async (bytes) => leseFit(bytes);

test("ein Lauf: alles, was nur die Uhr weiss, kommt an", async () => {
  const m = await lies(baueLauf());
  const [teil] = teileDatei(m);
  assert.equal(teil.startMs, T0.getTime());
  const a = await werteAus(teil.nachrichten, { type: "running", settings: null, startZeit: "2026-12-20 08:00:00" });
  assert.equal(a.detail.quelle, undefined, "der Vermerk gehoert nur an fremde Quellen");
  assert.equal(a.detail.startZeit, "2026-12-20 08:00:00", "Ortszeit, wie der Coach sie liest");
  assert.equal(a.avgHr, 148);
  assert.equal(a.detail.maxHr, 171);
  assert.equal(a.detail.trainingseffektAerob, 3.2);
  assert.equal(a.detail.trainingseffektAnaerob, 1.1);
  assert.deepEqual(a.selbst, { rpe: 7, gefuehl: "stark" });
  assert.equal(a.detail.bodenkontaktMs, 245);
  assert.equal(a.detail.vertikaleBewegungCm, 8.6);
  assert.equal(a.detail.schrittlaengeM, 1.12);
  assert.deepEqual(a.detail.wetter, { tempC: 4, gefuehltC: 1, feuchte: 80, wind: "18 km/h W" });
  assert.equal(a.detail.runden.length, 2);
  assert.deepEqual(a.schwellen, { lthrLauf: 168, ftpRad: null }, "die Laufleistung ist keine Rad-FTP");
});

test("ein 30/15-Training mit drei Serien: alle 82 Runden bleiben, auch die der letzten Serie", async () => {
  const [teil] = teileDatei(await lies(baueLauf({ sek: 82 * 15, runden: 82 })));
  const a = await werteAus(teil.nachrichten, { type: "running", settings: null, startZeit: null });
  assert.equal(a.detail.runden.length, 82);
  assert.equal(a.detail.runden.reduce((s, r) => s + r.sekunden, 0), 82 * 15, "zusammen ist es die ganze Einheit");
});

test("Zonen: die der Uhr, solange der Athlet keine eigenen hat", async () => {
  const [teil] = teileDatei(await lies(baueLauf()));
  const uhr = await werteAus(teil.nachrichten, { type: "running", settings: null, startZeit: null });
  // Stelle 0 (unter Zone 1) faellt weg, was ueber der letzten Grenze liegt, zaehlt zur Zone 5.
  assert.deepEqual(
    uhr.detail.zonenMinuten.map((z) => [z.zone, z.minuten, z.von, z.bis]),
    [[2, 2, 114, 133], [3, 5, 133, 152], [4, 2, 152, 171], [5, 1, 171, undefined]],
  );
  const eigene = await werteAus(teil.nachrichten, { type: "running", settings: { lthrRun: 170 }, startZeit: null });
  assert.notDeepEqual(eigene.detail.zonenMinuten, uhr.detail.zonenMinuten);
  assert.equal(eigene.detail.zonenMinuten.length, 5);
});

test("die Strecke kommt aus den Koordinaten der Uhr", async () => {
  const [teil] = teileDatei(await lies(baueLauf()));
  const a = await werteAus(teil.nachrichten, { type: "running", settings: null, startZeit: null });
  assert.ok(a.route.punkte > 10);
  assert.ok(Math.abs(a.route.minLat - 47.37) < 0.01, `Breite war ${a.route.minLat}`);
  assert.ok(Math.abs(a.route.minLon - 8.54) < 0.01, `Laenge war ${a.route.minLon}`);
  const drinnen = await werteAus({ sessionMesgs: teil.nachrichten.sessionMesgs }, { type: "running", settings: null, startZeit: null });
  assert.equal(drinnen.route.polyline, "", "ohne Koordinaten der Vermerk 'geprueft, keine Spur'");
});

test("Kraft: echte Saetze mit Uebung, Wiederholungen und Gewicht, eine Pause ist kein Satz", async () => {
  const enc = new Encoder();
  enc.onMesg(Profile.MesgNum.FILE_ID, { type: "activity", manufacturer: "garmin", product: 1, timeCreated: T0, serialNumber: 1 });
  const satz = (i, felder) => enc.onMesg(Profile.MesgNum.SET, { timestamp: new Date(T0.getTime() + i * 60_000), startTime: new Date(T0.getTime() + i * 60_000), messageIndex: i, ...felder });
  satz(0, { setType: "active", duration: 40, repetitions: 8, weight: 60, category: ["benchPress"], categorySubtype: [1] });
  satz(1, { setType: "rest", duration: 90 });
  satz(2, { setType: "active", duration: 60, category: ["plank"], categorySubtype: [65535] });
  enc.onMesg(Profile.MesgNum.SESSION, { timestamp: T0, startTime: T0, sport: "training", subSport: "strengthTraining", totalElapsedTime: 300, totalTimerTime: 300, messageIndex: 0 });
  const [teil] = teileDatei(await lies(enc.close()));
  const a = await werteAus(teil.nachrichten, { type: "strength_training", settings: null, startZeit: null });
  assert.equal(a.detail.kraftSaetze.length, 2);
  assert.deepEqual(a.detail.kraftSaetze[0], { uebung: "barbell bench press", wiederholungen: 8, gewichtKg: 60, dauerSek: 40, pauseSek: 90 });
  assert.equal(a.detail.kraftSaetze[1].uebung, "plank");
  assert.equal(a.detail.kraftSaetze[1].dauerSek, 60);
});

test("Triathlon: jeder Teil findet seine Einheit, die Wechselzone keine", async () => {
  const teile = teileDatei(await lies(baueTriathlon()));
  assert.equal(teile.length, 5);
  const zeile = (externalId, type, startedAt) => ({ externalId, type, startedAt, title: "", garminDetail: null, garminDetailAt: null });
  // Ortszeit ist eine Stunde vor der Weltzeit der Datei.
  const ziele = [
    zeile("garmin-1", "open_water_swimming", "2026-12-20 08:00:00"),
    zeile("garmin-2", "road_biking", "2026-12-20 08:21:40"),
    zeile("garmin-3", "running", "2026-12-20 08:55:20"),
    // Ein Morgenlauf am selben Tag gehoert nicht dazu.
    zeile("garmin-9", "running", "2026-12-20 05:00:00"),
  ];
  const paare = ordneZu(ziele, teile);
  assert.deepEqual(paare.map((p) => p.ziel.externalId), ["garmin-1", "garmin-2", "garmin-3"]);
  const rad = await werteAus(paare[1].teil.nachrichten, { type: "road_biking", settings: null, startZeit: null });
  assert.equal(rad.avgHr, 150, "die Werte des Rad-Teils, nicht des Ganzen");
  assert.equal(rad.schwellen.ftpRad, 265);
  assert.equal(rad.schwellen.lthrLauf, null, "ein Schwellenpuls vom Rad ist keiner fuers Laufen");
});

test("der Verlauf bleibt klein: ueber einer Stunde wird zusammengefasst, die Strecke nicht verkuerzt", () => {
  const n = 9000;
  const v = verdichte({ schrittSek: 1, startAt: T0.toISOString(), reihen: { heartRate: new Array(n).fill(150), distance: new Array(n).fill(3) } });
  assert.equal(v.schrittSek, 3);
  assert.equal(v.reihen.heartRate.length, 3000);
  assert.equal(v.reihen.heartRate[10], 150);
  assert.equal(v.reihen.distance.reduce((a, b) => a + b, 0), n * 3);
});

test("geladen wird nur von Garmins API, ohne Weiterleitung", async (t) => {
  assert.equal(istGarminDateiAdresse("https://apis.garmin.com/wellness-api/rest/activityFile?id=1&token=x"), true);
  for (const boese of [
    "http://apis.garmin.com/a",
    "https://apis.garmin.com.example.org/a",
    "https://garmin.com/a",
    "https://apis.garmin.com:8443/a",
    "https://x@apis.garmin.com/a",
    "file:///etc/passwd",
    "kein url",
  ]) {
    assert.equal(istGarminDateiAdresse(boese), false, boese);
  }
  const echt = globalThis.fetch;
  t.after(() => (globalThis.fetch = echt));
  let init = null;
  globalThis.fetch = async (_url, i) => ((init = i), new Response("weg", { status: 410 }));
  await assert.rejects(() => ladeAufzeichnung("https://169.254.169.254/latest", "zugang"), /nicht auf Garmin/);
  assert.equal(init, null, "gar nicht erst angefragt");
  await assert.rejects(() => ladeAufzeichnung("https://apis.garmin.com/f", "zugang"), (e) => e.art === "weg");
  assert.equal(init.redirect, "error");
  assert.equal(init.headers.Authorization, "Bearer zugang", "das Token in der Adresse ersetzt das des Athleten nicht");
  // Stockt die Datei MITTEN im Inhalt, muss der Abruf enden: die Frist von
  // anbieterFetch gilt nur, bis die Antwort beginnt.
  const echteFrist = AbortSignal.timeout;
  t.after(() => (AbortSignal.timeout = echteFrist));
  AbortSignal.timeout = () => echteFrist.call(AbortSignal, 50);
  globalThis.fetch = async (_url, i) =>
    new Response(new ReadableStream({ start: (c) => i.signal.addEventListener("abort", () => c.error(i.signal.reason)) }), { status: 200 });
  await assert.rejects(() => ladeAufzeichnung("https://apis.garmin.com/f", "zugang"), (e) => e.name === "TimeoutError");
  AbortSignal.timeout = echteFrist;
  globalThis.fetch = async () => new Response("", { status: 429 });
  await assert.rejects(() => ladeAufzeichnung("https://apis.garmin.com/f", "zugang"), (e) => e.art === "pause");
  globalThis.fetch = async () => new Response("", { status: 502 });
  await assert.rejects(() => ladeAufzeichnung("https://apis.garmin.com/f", "zugang"), (e) => e.art === "fehler");
  // Eine Absage an UNSERE Anfrage: die Datei liegt noch da, und der Grund steht dabei.
  for (const status of [400, 401, 403]) {
    globalThis.fetch = async () => Response.json({ errorMessage: "so nicht" }, { status });
    await assert.rejects(() => ladeAufzeichnung("https://apis.garmin.com/f", "zugang"), (e) => e.art === "fehler" && e.message.includes(`${status}: so nicht`));
  }
});

test("keine FIT-Datei ist null, kein Absturz", async () => {
  assert.equal(await leseFit(new TextEncoder().encode("<gpx></gpx> das ist keine FIT-Datei")), null);
});
