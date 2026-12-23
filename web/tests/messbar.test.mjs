// Vorgaben nur in einer Groesse, die der Athlet sieht (lib/messbar.ts, R-125, 23.12.2026).
//
// Abnahme S-16: das Geraet drinnen zeigt weniger — Versatz fuer dieses Geraet, die FTP bleibt.
// Abnahme S-17: kein Leistungsmesser — nie Watt, auch wenn eine FTP eingetragen ist.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
}

const m = await import("../lib/messbar.ts");
const { zielbaenderAus, zielbaenderBlock, zielwertAuftrag, zielwertBefunde } = await import("../lib/zielBaender.ts");
const { berechneTrainingsRealitaet, renderTrainingsRealitaet } = await import("../lib/trainingsRealitaet.ts");
const { executePerformanceTool } = await import("../lib/performanceTool.ts");
const { schwellenLage } = await import("../lib/uhr/struktur.ts");
const { getAthleteProfile } = await import("../lib/repo.ts");
const { mergeDuplicateActivities } = await import("../lib/analyticsShaping.ts");
const { shiftIsoDate, zurichDayKey } = await import("../lib/time.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");

const HEUTE = "2026-12-23";
const fahrt = (tage, mehr = {}) => ({ date: shiftIsoDate(HEUTE, -tage), type: "cycling", durationMin: 60, distanceKm: 25, avgHr: 135, avgPaceMinPerKm: null, avgWatts: null, deviceWatts: null, ...mehr });
const fahrten = (n, mehr) => Array.from({ length: n }, (_, i) => fahrt(i * 3 + 1, mehr));

test("S-17: mehrere Fahrten ohne eine einzige gemessene Leistung heisst kein Leistungsmesser", () => {
  assert.equal(m.messLage({ ftpWatts: 200 }, fahrten(5), HEUTE).radWatt, false);
  assert.equal(m.messLage({ ftpWatts: 200 }, fahrten(5, { avgWatts: 150, deviceWatts: false }), HEUTE).radWatt, false, "von Strava geschaetzt ist nicht gemessen");
  assert.equal(m.messLage({ ftpWatts: 200 }, fahrten(4), HEUTE).radWatt, null, "zu wenig Fahrten: unbekannt");
  assert.equal(m.messLage({ ftpWatts: 200 }, [], HEUTE).radWatt, null);
  assert.equal(m.messLage({}, [...fahrten(5), fahrt(20, { avgWatts: 180, deviceWatts: true })], HEUTE).radWatt, true, "eine Messung genuegt");
  assert.equal(m.messLage({}, [...fahrten(5), fahrt(20, { avgWatts: 180, deviceWatts: null })], HEUTE).radWatt, null, "eine Leistung ohne Herkunft zaehlt weder noch");
  assert.equal(m.messLage({}, fahrten(6).map((f) => ({ ...f, date: "2026-08-01" })), HEUTE).radWatt, null, "aelter als das Fenster zaehlt nicht");
});

test("die Uhr fuehrt, der Leistungsmesser steht in der Zweitquelle: die Fahrt hat gemessene Watt", () => {
  const paar = (i, uhr, rad) => {
    const basis = { ...fahrt(i * 3 + 1), title: "Ausfahrt" };
    return [
      { ...basis, id: `u${i}`, source: "Garmin", ...uhr },
      { ...basis, id: `r${i}`, source: "Wahoo", ...rad },
    ];
  };
  const gemessen = { avgWatts: 182, normalizedWatts: 195, maxWatts: 410, deviceWatts: true };
  const geschaetzt = { avgWatts: 140, normalizedWatts: null, maxWatts: null, deviceWatts: false };
  const leer = { avgWatts: null, normalizedWatts: null, maxWatts: null, deviceWatts: null };
  const fuenf = (uhr, rad) => mergeDuplicateActivities([0, 1, 2, 3, 4].flatMap((i) => paar(i, uhr, rad)));
  const watt = ({ avgWatts, normalizedWatts, maxWatts, deviceWatts }) => ({ avgWatts, normalizedWatts, maxWatts, deviceWatts });

  for (const [uhr, rad, soll, radWatt] of [
    [leer, gemessen, gemessen, true],
    [geschaetzt, gemessen, gemessen, true],
    [gemessen, geschaetzt, gemessen, true],
    [geschaetzt, leer, geschaetzt, false],
    [leer, geschaetzt, geschaetzt, false],
  ]) {
    const zusammen = fuenf(uhr, rad);
    assert.equal(zusammen.length, 5, "Vorbedingung: je Paar eine Einheit");
    assert.equal(zusammen[0].source, "Garmin", "Vorbedingung: die Uhr fuehrt");
    assert.deepEqual(watt(zusammen[0]), soll, "die Leistung kommt als Ganzes von einer Quelle");
    assert.equal(m.messLage({ ftpWatts: 250 }, zusammen, HEUTE).radWatt, radWatt);
  }
});

test("Rolle in jeder Schreibweise ist drinnen, Rollerski nicht", () => {
  const geraete = [{ name: "KICKR", sport: "rad", ort: "drinnen", versatzProzent: -8 }];
  for (const t of ["Rolle 45 Min", "Rollentraining 60 Min", "Rollenfahrt locker", "Rolleneinheit"]) assert.equal(m.geraetImText(t, "rad", geraete)?.name, "KICKR", t);
  for (const t of ["Rollerski", "Kontrollfahrt", "Ausfahrt"]) assert.equal(m.geraetImText(t, "rad", geraete), null, t);
});

test("seine eigene Angabe geht den Aufzeichnungen vor", () => {
  const ohne = [{ sport: "rad", misst: ["puls_brustgurt"], seit: HEUTE }];
  assert.equal(m.messLage({ geraete: ohne }, fahrten(3, { avgWatts: 180, deviceWatts: true }), HEUTE).radWatt, false);
  assert.equal(m.messLage({ geraete: [{ sport: "rad", misst: ["watt"], seit: HEUTE }] }, fahrten(6), HEUTE).radWatt, true);
  // Nur die Rolle zuhause bekannt: das sagt nichts ueber das Rad draussen.
  assert.equal(m.messLage({ geraete: [{ sport: "rad", ort: "drinnen", misst: ["puls_handgelenk"], seit: HEUTE }] }, [], HEUTE).radWatt, null);
});

test("Laufen: ohne Strecke in den Aufzeichnungen kein Tempo", () => {
  const lauf = (d, km) => ({ date: shiftIsoDate(HEUTE, -d), type: "running", distanceKm: km });
  assert.equal(m.messLage({}, [1, 2, 3, 4, 5].map((d) => lauf(d, 0)), HEUTE).laufTempo, false);
  assert.equal(m.messLage({}, [lauf(1, 8)], HEUTE).laufTempo, true);
});

test("Validator 24: jede Wattzahl ist ein Befund, Puls und Anstrengung nicht", () => {
  const s = { ftpWatts: 200 };
  const b = zielbaenderAus(s, m.ohneZielwerte(s, m.messLage(s, fahrten(6), HEUTE)));
  assert.equal(b.rad, null);
  const z = (detail, sessionTyp = "z1z2") => ({ date: "2026-12-24", title: "Grundlage Rad", detail, sessionTyp, watchSport: "cycling" });
  const opts = { ab: HEUTE, hauptFamilie: "rad" };
  assert.equal(zielwertBefunde([z("90 Min bei 120-150 W")], b, opts).length, 1);
  assert.equal(zielwertBefunde([z("90 Min bei 65 % FTP")], b, opts).length, 1);
  assert.equal(zielwertBefunde([z("90 Min, Puls 125-135, Trittfrequenz 90")], b, opts).length, 0);
  assert.match(zielbaenderBlock(b), /Rad: KEINE Watt.*kein Leistungsmesser/);
  assert.match(zielwertAuftrag(b), /KEINE Watt/);
  const befund = zielwertBefunde([z("90 Min bei 120-150 W")], b, opts)[0];
  assert.doesNotMatch(befund.athletenText, /R-\d|FTP|Validator/);
});

test("Trainingsrealitaet: eine FTP allein belegt keinen Leistungsmesser mehr", () => {
  const r = berechneTrainingsRealitaet(fahrten(6), { ftpWatts: 200 }, HEUTE);
  assert.equal(r.hardware.radPowermeter, false);
  assert.match(renderTrainingsRealitaet(r), /KEIN Radleistungsmesser/);
  assert.equal(berechneTrainingsRealitaet(fahrten(2), { ftpWatts: 200 }, HEUTE).hardware.radPowermeter, true, "unbekannt: es bleibt bei der FTP");
});

test("S-16: Versatz je Geraet — eigene Baender, die FTP bleibt", () => {
  const s = { ftpWatts: 250, geraete: [{ sport: "rad", name: "Rolle", ort: "drinnen", versatzProzent: -8, seit: HEUTE }] };
  assert.equal(m.schwelleAmGeraet(250, s.geraete[0]), 230);
  const b = zielbaenderAus(s);
  assert.equal(b.rad.ftp, 250);
  assert.equal(b.radGeraete[0].baender.ftp, 230);
  assert.match(zielbaenderBlock(b), /Rolle \(drinnen\).*8 % weniger.*230 W.*Seine FTP bleibt 250 W/s);
  const z = (title, detail) => ({ date: "2026-12-24", title, detail, sessionTyp: "schwelle", watchSport: "cycling" });
  const opts = { ab: HEUTE, hauptFamilie: "rad" };
  // Die Mitte des Schwellenbands am Rad und auf der Rolle — jede passt nur zu ihrem Geraet.
  const mitte = (r) => Math.round((r.baender.schwelle.von + r.baender.schwelle.bis) / 2);
  const oben = b.rad.baender.schwelle.bis;
  assert.equal(zielwertBefunde([z("Schwelle", `3x10 Min bei ${mitte(b.rad)} W`)], b, opts).length, 0);
  assert.equal(zielwertBefunde([z("Schwelle auf der Rolle", `3x10 Min bei ${mitte(b.radGeraete[0].baender)} W`)], b, opts).length, 0);
  assert.equal(zielwertBefunde([z("Schwelle auf der Rolle", `3x10 Min bei ${oben} W`)], b, opts).length, 1, "auf der Rolle ist das zu viel");
  assert.equal(m.geraetImText("Kontrolle der Trittfrequenz", "rad", s.geraete), null, "«Kontrolle» ist keine Rolle");
});

test("dasselbe Geraet wird ersetzt, ein anderes kommt dazu", () => {
  const a = m.mitGeraet([], { sport: "rad", name: "Rolle", ort: "drinnen", misst: ["watt"], seit: "2026-12-01" });
  const b = m.mitGeraet(a, { sport: "rad", name: "rolle", versatzProzent: -5, seit: HEUTE });
  assert.equal(b.length, 1);
  assert.deepEqual([b[0].misst, b[0].versatzProzent, b[0].ort], [["watt"], -5, "drinnen"], "was er frueher sagte, bleibt");
  assert.equal(m.mitGeraet(b, { sport: "rad", name: "Rennrad", ort: "draussen", misst: ["watt"], seit: HEUTE }).length, 2);
});

test("Werkzeug: «die Rolle zeigt weniger» setzt den Versatz und nie die FTP; die Uhr bekommt keine Watt ohne Leistungsmesser", async () => {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `messbar-${id}@test.invalid`, name: "Messbar" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "radsport", level: "amateur", performanceSettings: { ftpWatts: 250, lthrRide: 165 } });
  const stand = async () => (await getAthleteProfile(id)).performanceSettings;
  try {
    const antwort = await executePerformanceTool(id, { ftpWatts: 240, geraet: { sport: "rad", name: "Rolle", ort: "drinnen", versatzProzent: -8 }, reasoning: "Rolle zeigt 20 W weniger" });
    assert.match(antwort, /Gerät: Rolle \(drinnen\): zeigt 8 % weniger/);
    assert.match(antwort, /der Versatz des Geraets aendert die FTP des Athleten nicht/);
    let s = await stand();
    assert.equal(s.ftpWatts, 250);
    assert.equal(s.geraete[0].versatzProzent, -8);
    assert.match(await executePerformanceTool(id, { geraet: { sport: "rad", versatzProzent: -60 }, reasoning: "x" }), /^Nichts geaendert\..*kein Versatz/);

    assert.match((await schwellenLage(id)).text, /FTP Rad: 250 W/, "ohne Fahrten bleibt es bei der FTP");
    const heute = zurichDayKey(new Date());
    await db.insert(activities).values(Array.from({ length: 6 }, (_, i) => ({ userId: id, date: shiftIsoDate(heute, -i * 3 - 1), title: "Ausfahrt", type: "cycling", source: "Garmin", durationMin: 60, distanceKm: 25 })));
    const lage = await schwellenLage(id);
    assert.doesNotMatch(lage.text, /FTP/);
    assert.match(lage.text, /LTHR Rad: 165/, "der Puls bleibt als Vorgabe");
    s = await stand();
    assert.equal(s.ftpWatts, 250, "gespeichert bleibt die FTP");
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});
