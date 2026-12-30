// Traegt der Puls ein Urteil (lib/pulsPruefung.ts, R-130)?
//
// Kennzahlen aus dem Puls (Oekonomie, Drift, «ueber dem Pulsdeckel») gibt es nur mit Brustgurt oder
// wenn die Runden der Einheit die Pruefung bestehen. Der Wert selbst bleibt ueberall stehen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Encoder, Profile } from "@garmin/fitsdk";

for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { pulsStand, pulsmessungZeile, ohnePulsRunden } = await import("../lib/pulsPruefung.ts");
const { berechneExecution, efReihe, efTrend, efVergleichsreihe, renderEfOhneTrend, autonomBefundNachEinheit } = await import("../lib/execution.ts");
const { massstab } = await import("../lib/massstab.ts");
const { massstabDerEinheit } = await import("../lib/auswertung.ts");
const { entdoppleReizZeilen } = await import("../lib/reiz.ts");
const { leseFit, teileDatei, werteAus } = await import("../lib/garminFit.ts");
const { executePerformanceTool, PERFORMANCE_TOOL } = await import("../lib/performanceTool.ts");
const { buildAthleteContext, zonenZeile } = await import("../lib/coach.ts");
const { limiterProfil } = await import("../lib/mxLimiter.ts");
const { zyklusLage } = await import("../lib/zyklus.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
const repo = await import("../lib/repo.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");

const HEUTE = todayIsoZurich();
const vor = (n) => shiftIsoDate(HEUTE, -n);
const GURT = ["Pulssensor"];

/** Zehn Kilometer zu sechs Minuten, Puls 140 bis 142, 168 Schritte: so sieht eine gute Messung aus. */
const runden = (aendern = {}) =>
  Array.from({ length: 10 }, (_, i) => ({ sekunden: 360, paceMinProKm: 6, puls: 140 + (i % 3), frequenz: 168, ...(aendern[i] ?? {}) }));
const lauf = (garminDetail, mehr = {}) => ({ date: HEUTE, type: "running", title: "Lockerer Lauf", durationMin: 60, distanceKm: 10, avgHr: 141, garminDetail, ...mehr });
/** Derselbe Lauf ueber 100 Minuten: eine Drift gibt es erst an langen lockeren Einheiten (tests/drift.test.mjs). */
const lang = (rs) => rs.map((r) => ({ ...r, sekunden: 600 }));
const LANG = { durationMin: 100, distanceKm: 16.7 };
const grund = (e, ps = null) => pulsStand(e, ps).grund;

// ── DIE PRUEFUNG ────────────────────────────────────────────────────────────

test("Mit Gurt gilt der Puls immer; sagt die Aufzeichnung selbst, dass keiner da war, hilft seine Angabe nicht", () => {
  const sprung = runden({ 4: { puls: 175 } });
  assert.match(grund(lauf({ runden: sprung })), /springt/);
  assert.equal(grund(lauf({ runden: sprung, sensoren: GURT })), null);
  assert.equal(grund(lauf({ sensoren: ["Laufsensor", ...GURT] })), null, "auch ohne eine einzige Runde");
  const sagtGurt = { pulsmessung: { lauf: { womit: "brustgurt" } } };
  assert.equal(grund(lauf({ runden: sprung }), sagtGurt), null, "die Aufzeichnung schweigt: seine Angabe zaehlt");
  assert.match(grund(lauf({ runden: sprung, sensoren: [] }), sagtGurt), /springt/, "heute war keiner verbunden");
  assert.match(grund(lauf({ runden: sprung, sensoren: ["Laufsensor"] }), sagtGurt), /springt/);
});

test("Seine Angabe gilt je Sportart und erst ab dem Tag, an dem er den Gurt hat", () => {
  const nurLauf = { pulsmessung: { lauf: { womit: "brustgurt" }, rad: { womit: "handgelenk" } } };
  assert.equal(grund(lauf(null), nurLauf), null);
  assert.ok(grund(lauf(null, { type: "cycling" }), nurLauf));
  assert.ok(grund(lauf(null, { type: "swimming" }), nurLauf), "fuer eine dritte Sportart nur, wenn nichts dagegen spricht");
  assert.equal(grund(lauf(null, { type: "swimming" }), { pulsmessung: { lauf: { womit: "brustgurt" } } }), null);
  const seit = { pulsmessung: { lauf: { womit: "brustgurt", seit: vor(10) } } };
  assert.deepEqual([grund(lauf(null, { date: vor(10) }), seit), grund(lauf(null, { date: vor(11) }), seit) == null], [null, false]);
});

test("Ob er einen Gurt traegt, ist nur dann eine offene Frage, wenn weder er noch die Aufzeichnung es sagt", () => {
  const offen = (e, ps = null) => pulsStand(e, ps).gurtUnbekannt;
  assert.equal(offen(lauf(null)), true);
  assert.equal(offen(lauf({ sensoren: [] })), false);
  assert.equal(offen(lauf(null), { pulsmessung: { lauf: { womit: "handgelenk" } } }), false);
  assert.equal(offen(lauf(null, { type: "cycling" }), { pulsmessung: { lauf: { womit: "handgelenk" } } }), true, "zum Rad hat er nichts gesagt");
});

test("Ohne Gurt: genug Runden, die den groessten Teil der Einheit abdecken", () => {
  assert.equal(grund(lauf({ runden: runden() })), null);
  const zuWenig = /zu wenige Runden/;
  assert.match(grund(lauf(null)), zuWenig);
  assert.match(grund(lauf({ runden: runden().slice(0, 3) }, { durationMin: 18 })), zuWenig, "drei Runden");
  assert.equal(grund(lauf({ runden: runden().slice(0, 4) }, { durationMin: 24 })), null, "vier genuegen");
  assert.match(grund(lauf({ runden: runden().slice(0, 7) })), zuWenig, "42 von 60 Minuten");
  assert.equal(grund(lauf({ runden: runden().slice(0, 8) })), null, "48 von 60 Minuten");
  assert.match(grund(lauf({ runden: runden().map((r) => ({ ...r, sekunden: 50 })) }, { durationMin: 8 })), zuWenig, "Runden unter einer Minute tragen nichts");
  assert.match(grund(lauf({ runden: runden().map((r) => ({ ...r, puls: null })) })), zuWenig, "Runden ohne Puls auch nicht");
});

test("Ein Sprung bei gleicher Leistung ist ein Messfehler, ein Sprung beim Schnellerwerden nicht", () => {
  assert.match(grund(lauf({ runden: runden({ 4: { puls: 160 } }) })), /zwischen zwei gleich schnellen Runden um 20 Schläge/);
  assert.equal(grund(lauf({ runden: runden({ 4: { puls: 159 } }) })), null, "19 Schläge");
  assert.equal(grund(lauf({ runden: runden({ 4: { puls: 172, paceMinProKm: 4.4 }, 5: { puls: 150, paceMinProKm: 5 } }) })), null, "schneller gelaufen");
  assert.equal(grund(lauf({ runden: runden({ 0: { puls: 110, sekunden: 290 } }) })), null, "beim Einlaufen steigt er ohnehin");
  assert.match(grund(lauf({ runden: runden({ 1: { puls: 110 } }) })), /springt/, "nach fuenf Minuten nicht mehr");
  // Watt kennen Steigung und Wind: gleiches Tempo am Berg ist nicht gleiche Leistung, und umgekehrt.
  const rad = (r4) => lauf({ runden: runden().map((r, i) => ({ sekunden: 360, puls: r.puls, paceMinProKm: 2, watt: 180, ...(i === 4 ? r4 : {}) })) }, { type: "cycling", distanceKm: 30 });
  assert.equal(grund(rad({ puls: 165, watt: 250 })), null);
  assert.match(grund(rad({ puls: 165, watt: 185, paceMinProKm: 4 })), /springt/);
});

test("Liegt der Puls auf der Schrittfrequenz, hat die Uhr wohl Schritte gezaehlt", () => {
  const schritte = /gleich hoch wie die Schrittfrequenz/;
  assert.match(grund(lauf({ runden: runden().map((r) => ({ ...r, puls: 166 })) }, { avgHr: 166 })), schritte);
  assert.match(grund(lauf({ runden: runden().map((r) => ({ ...r, puls: 166, frequenz: 84 })) }, { avgHr: 166 })), schritte, "pro Fuss gezaehlt");
  // Drei von zehn Runden sind Zufall, vier nicht mehr.
  const ab = (n) => lauf({ runden: runden().map((r, i) => (i < 10 - n ? { ...r, puls: 155 } : { ...r, puls: 165 })) }, { avgHr: 158 });
  assert.deepEqual([grund(ab(3)), schritte.test(grund(ab(4)) ?? "")], [null, true]);
  // Ohne Frequenz je Runde zaehlt der Schnitt, ganz ohne ist es erst ab 150 offen.
  const ohne = (puls, mehr = {}) => lauf({ runden: runden().map((r) => ({ ...r, puls, frequenz: null })), ...mehr }, { avgHr: puls });
  assert.match(grund(ohne(166, { trittfrequenz: 168 })), schritte);
  assert.equal(grund(ohne(155, { trittfrequenz: 168 })), null);
  assert.match(grund(ohne(150)), /ohne Schrittfrequenz bleibt offen/);
  assert.equal(grund(ohne(149)), null);
  assert.equal(grund({ ...ohne(166), type: "cycling" }), null, "auf dem Rad gibt es keine Schritte");
  const tritt = runden().map((r) => ({ ...r, puls: 150, frequenz: 75 }));
  assert.equal(grund(lauf({ runden: tritt }, { avgHr: 150, type: "cycling" })), null, "75 Umdrehungen bei Puls 150 sind nichts Besonderes");
});

// ── DIE KENNZAHLEN ──────────────────────────────────────────────────────────

const kennzahlen = (e, ps = null) => berechneExecution({ avgWatts: null, normalizedWatts: null, ...e }, ps);

test("Ungeprueft gibt es weder Effizienz noch Drift, mit dem Grund daneben", () => {
  const driftet = runden().map((r, i) => (i >= 5 ? { ...r, paceMinProKm: 6.6 } : r));
  const ohne = kennzahlen(lauf({ runden: lang(driftet).map((r) => ({ ...r, puls: 168 })) }, { ...LANG, avgHr: 168 }));
  assert.deepEqual([ohne.efficiencyFactor, ohne.decouplingPct, ohne.efBasis], [null, null, "tempo"]);
  assert.match(ohne.pulsZweifel.grund, /Schrittfrequenz/);
  assert.ok(!ohne.hinweise.some((h) => /Drift/.test(h)), ohne.hinweise.join(" | "));
  const mit = kennzahlen(lauf({ runden: lang(driftet), sensoren: GURT }, LANG));
  assert.ok(mit.efficiencyFactor > 0 && mit.decouplingPct > 5);
  assert.equal(mit.pulsZweifel, null);
  // Ganz ohne Puls ist nichts zu pruefen: dann fehlt er einfach.
  assert.equal(kennzahlen(lauf(null, { avgHr: null })).pulsZweifel, null);
});

test("Die Hinweise liest der Athlet: mit Umlauten und ohne Regelnummer", () => {
  const alle = [
    kennzahlen(lauf({ trittfrequenz: 158, trainingseffektAnaerob: 0.3 })),
    kennzahlen(lauf({ runden: lang(runden()).map((r, i) => (i >= 5 ? { ...r, paceMinProKm: 6.8 } : r)), sensoren: GURT }, LANG)),
    kennzahlen(lauf({ runden: lang(runden()), sensoren: GURT }, LANG)),
    kennzahlen(lauf({ runden: lang(runden()), sensoren: GURT }, { ...LANG, hoehenmeter: 600 })),
    kennzahlen(lauf(null, { type: "cycling", avgWatts: 180, normalizedWatts: 230, hoehenmeter: 500 }), { ftpWatts: 240 }),
    kennzahlen(lauf(null, { type: "cycling", avgWatts: 180, normalizedWatts: 212 }), { ftpWatts: 240 }),
  ].flatMap((k) => k.hinweise);
  assert.ok(alle.length >= 7, `zu wenige Hinweise ausgeloest: ${alle.join(" | ")}`);
  for (const h of alle) assert.doesNotMatch(h, /ueber|fuer|Haelfte|Gelaende|Ermuedung|Fluessigkeit|Intensitaet|Hoehen|Ausfuehrung|\b\d{1,2}\.\d{1,2}:|R-\d/, h);
});

const reihe = (n, mach) => Array.from({ length: n }, (_, i) => mach(i));

test("Der Trend rechnet nur mit gepruefter Messung und nur innerhalb einer echten Sportart", () => {
  // Acht gepruefte Laeufe, gleichbleibend. Dazu vier neue mit Schrittpuls: sie saehen aus wie ein Einbruch.
  const gut = reihe(8, (i) => lauf({ runden: runden() }, { date: vor(40 - i) }));
  const falsch = reihe(4, (i) => lauf({ runden: runden().map((r) => ({ ...r, puls: 168 })) }, { date: vor(10 - i), avgHr: 168 }));
  const alle = efReihe([...gut, ...falsch], null);
  assert.deepEqual([efTrend(alle, "run").richtung, efTrend(alle, "run").anzahl], ["stabil", 8]);
  const wieFrueher = [...gut, ...falsch].map((a) => ({ date: a.date, sport: "run", lockereEinheit: true, efBasis: "tempo", efficiencyFactor: a.distanceKm / a.durationMin / a.avgHr }));
  assert.equal(efTrend(wieFrueher, "run").richtung, "fallend", "die Testdaten muessen den Fehler zeigen");

  // Wandern, Padel und Motocross in einem Topf ergaben «Oekonomie −53 %». Langlauf ist eine echte Ausdauersportart.
  const topf = (type, title) => efReihe(reihe(8, (i) => lauf({ sensoren: GURT }, { date: vor(40 - i), type, title })), null);
  for (const [type, title] of [["hiking", "Wandern"], ["motocross_v2", "Training"], ["paddelball", "Padel"], ["other", "Aktivität"]]) {
    assert.ok(topf(type, title).every((e) => e.efficiencyFactor == null && e.ausgeschlossen === "sportart"), type);
    assert.equal(renderEfOhneTrend(null, topf(type, title)), "", `${type}: kein Satz ueber den Puls, wo es keinen Trend geben kann`);
  }
  assert.equal(efTrend(topf("cross_country_skiing", "Langlauf"))?.sport, "other");
});

test("Fehlt der Trend wegen des Pulses, steht der Grund da; nach dem Gurt fragt der Coach nur, wenn es offen ist", () => {
  const satz = (einheiten, ps = null) => {
    const r = efReihe(einheiten, ps);
    return renderEfOhneTrend(efTrend(r, "run"), r);
  };
  const ungeprueft = (detail = null) => reihe(8, (i) => lauf(detail, { date: vor(40 - i) }));
  const offen = satz(ungeprueft());
  assert.match(offen, /bei 8 von 8 lockeren Einheiten ist der Puls nicht geprueft/);
  assert.match(offen, /Rechne keinen eigenen Trend daraus und sprich es nur an, wenn er danach fragt/);
  assert.match(offen, /frag, ob er einen Brustgurt traegt.*pulsmessung/);
  const amHandgelenk = satz(ungeprueft(), { pulsmessung: { lauf: { womit: "handgelenk" } } });
  assert.match(amHandgelenk, /nicht geprueft/);
  assert.doesNotMatch(amHandgelenk, /frag, ob/, "das hat er schon gesagt");
  assert.doesNotMatch(satz(ungeprueft({ sensoren: [] })), /frag, ob/, "das sagt die Aufzeichnung");
  assert.equal(satz(ungeprueft().slice(0, 5)), "", "fuenf Einheiten ergaeben ohnehin keinen Trend");
  assert.equal(satz(ungeprueft(), { pulsmessung: { lauf: { womit: "brustgurt" } } }), "", "mit Gurt gibt es ihn");
});

test("Der Puls-Abgleich nach der Einheit vergleicht nur gepruefte Einheiten", () => {
  const bisher = reihe(8, (i) => lauf({ runden: runden() }, { date: vor(3 + 3 * i) }));
  const langsamer = (detail) => lauf(detail, { durationMin: 70 });
  assert.equal(autonomBefundNachEinheit({ einheit: langsamer({ sensoren: GURT }), bisher, settings: null })?.richtung, "puls-erhoeht");
  assert.equal(autonomBefundNachEinheit({ einheit: langsamer(null), bisher, settings: null }), null);
});

// ── DER PULSDECKEL ──────────────────────────────────────────────────────────

const PLAN = { title: "Lockerer Dauerlauf", sessionTyp: "z1z2", detail: "50 Min, Puls unter 135 bpm." };
const G = { durationMin: 50, distanceKm: 9, avgHr: 148, avgPaceMinPerKm: 5.55, hoehenmeter: 30 };
const ZWEIFEL = { pulsZweifel: "es gibt zu wenige Runden, um ihn zu prüfen" };

test("Ueber dem Pulsdeckel, aber ungeprueft: die Zahl steht da, ein Verstoss ist es nicht", () => {
  assert.match(massstab(PLAN, G).fakten.join(" "), /härter als vorgegeben/, "mit gepruefter Messung bleibt das Urteil");
  assert.equal(massstab(PLAN, G).keinTadel, null);
  const m = massstab(PLAN, G, ZWEIFEL);
  assert.match(m.fakten.join(" "), /Schnitt 148 bpm: darüber\. Der Puls dieser Einheit ist nicht geprüft: es gibt zu wenige Runden, um ihn zu prüfen\. Kein Urteil/);
  assert.doesNotMatch(m.fakten.join(" "), /härter/);
  assert.match(m.keinTadel, /nicht geprüft/);
  // Eingehalten und ruhiger bleiben, wie sie sind: daraus wird nie ein Tadel.
  assert.deepEqual(massstab(PLAN, { ...G, avgHr: 130 }, ZWEIFEL), massstab(PLAN, { ...G, avgHr: 130 }));
  // Fuehrt das Tempo, bleibt sein Urteil. Der Puls daneben ist dann auch kein Fehler im Plan.
  const tempo = { ...PLAN, detail: "50 Min bei 5:20-5:50/km, Puls unter 135 bpm." };
  assert.match(massstab(tempo, G).fakten.join(" "), /passten nicht zusammen/);
  assert.doesNotMatch(massstab(tempo, G, ZWEIFEL).fakten.join(" "), /passten nicht zusammen/);
  assert.match(massstab(tempo, G, ZWEIFEL).fakten.join(" "), /EINGEHALTEN/);
  assert.match(massstab(tempo, { ...G, avgPaceMinPerKm: 4.7 }, ZWEIFEL).fakten.join(" "), /härter als vorgegeben/);
});

test("Auch bei Intervallen nach Puls: ohne gepruefte Messung kein Urteil an den Runden", () => {
  const iv = { title: "Schwelle", sessionTyp: "schwelle", detail: "3x10 Min bei 160-168 bpm." };
  assert.match(massstab(iv, G).fakten.join(" "), /an den Runden der Belastung/);
  const m = massstab(iv, G, ZWEIFEL);
  assert.doesNotMatch(m.fakten.join(" "), /an den Runden der Belastung/);
  assert.match(m.keinTadel, /nicht geprüft/);
});

test("Vom Messwert bis zum Urteil: die Aufzeichnung der Einheit entscheidet", () => {
  const e = (garminDetail) => ({ ...lauf(garminDetail), id: "a", durationMin: 50, distanceKm: 9, avgHr: 148, avgPaceMinPerKm: 5.55 });
  const m = (detail) => massstabDerEinheit(e(detail), { ...PLAN, date: HEUTE, slot: "ganztags", durationMin: 50 }, { schwellen: null, einheiten: [], regeln: [] });
  assert.match(m(null).keinTadel, /nicht geprüft/);
  assert.equal(m({ sensoren: GURT }).keinTadel, null);
});

// ── WOHER ES KOMMT ──────────────────────────────────────────────────────────

test("Die Datei der Uhr sagt es selbst: Gurt, keiner, oder nichts dazu", async () => {
  const T0 = new Date("2026-12-20T07:00:00Z");
  const s = (i) => new Date(T0.getTime() + i * 1000);
  const lies = async (geraete) => {
    const enc = new Encoder();
    enc.onMesg(Profile.MesgNum.FILE_ID, { type: "activity", manufacturer: "garmin", product: 1, timeCreated: T0, serialNumber: 1 });
    geraete.forEach((g, i) => enc.onMesg(Profile.MesgNum.DEVICE_INFO, { timestamp: T0, deviceIndex: i, ...g }));
    for (let i = 0; i < 300; i++) enc.onMesg(Profile.MesgNum.RECORD, { timestamp: s(i), heartRate: 140, distance: i * 3 });
    enc.onMesg(Profile.MesgNum.SESSION, { timestamp: s(300), startTime: T0, messageIndex: 0, sport: "running", subSport: "generic", totalElapsedTime: 300, totalTimerTime: 300, totalDistance: 900 });
    const [teil] = teileDatei(await leseFit(enc.close()));
    return (await werteAus(teil.nachrichten, { type: "running", settings: null, startZeit: null })).detail.sensoren;
  };
  const uhr = { sourceType: "local", deviceType: 0 };
  assert.deepEqual(await lies([uhr, { sourceType: "antplus", deviceType: 120 }]), GURT);
  assert.deepEqual(await lies([uhr]), [], "eine leere Liste heisst: es war keiner verbunden");
  assert.equal(await lies([]), undefined, "ohne Geraeteliste sagt die Datei nichts dazu");
});

test("Zwei Aufzeichnungen derselben Einheit: der Sensor gehoert zu der, von der die Runden kommen", () => {
  const z = (mehr) => ({ date: HEUTE, type: "running", title: "Lauf", durationMin: 60, distanceKm: 10, avgHr: 141, avgPaceMinPerKm: 6, avgWatts: null, normalizedWatts: null, elevationGainM: null, trainingseffektAnaerob: null, paceZonen: null, pulsRunden: null, leistungsZonen: null, pulsZonen: null, runden: null, startedAt: "07:00", ...mehr });
  const uhr = z({ id: "u", source: "Garmin", runden: runden(), sensoren: [], trittfrequenz: 168 });
  const radcomputer = z({ id: "w", source: "Wahoo", sensoren: GURT, trittfrequenz: 90 });
  const [eine] = entdoppleReizZeilen([uhr, radcomputer], ["Wahoo", "Garmin"]);
  assert.deepEqual([eine.id, eine.sensoren, eine.trittfrequenz], ["w", [], 168]);
});

test("In den Browser gehen die kurzen Listen nicht mit, alles andere schon", () => {
  const a = { id: "x", garminDetail: { maxHr: 170, sensoren: GURT, pulsRunden: [[140, 360, 6, 168, null]] } };
  assert.deepEqual(ohnePulsRunden(a), { id: "x", garminDetail: { maxHr: 170, sensoren: GURT } });
  assert.equal(a.garminDetail.pulsRunden.length, 1, "das Original bleibt");
  assert.deepEqual(ohnePulsRunden({ id: "y", garminDetail: null }), { id: "y", garminDetail: null });
  const seite = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(seite, /<ActivitiesPanel\s+activities=\{activities\.map\(ohnePulsRunden\)\}/);
});

// ── MIT DER DATENBANK ───────────────────────────────────────────────────────

async function konto(profil = {}) {
  const [u] = await db.insert(users).values({ email: `r130-${randomUUID()}@example.invalid`, name: "R130" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, ...profil });
  return u.id;
}
const zeile = (userId, tage, garminDetail, mehr = {}) => {
  const e = lauf(garminDetail);
  return { userId, date: vor(tage), startedAt: `${vor(tage)} 07:00:00`, source: "Garmin", externalId: `p-${randomUUID()}`, type: e.type, title: e.title, distanceKm: 10, durationMin: 60, avgHr: 141, avgPaceMinPerKm: 6, elevationGainM: 20, garminDetail, ...mehr };
};
const kontextVon = async (id, profil = {}) =>
  buildAthleteContext({ profile: { ...(await repo.getAthleteProfile(id)), ...profil }, memory: [], activities: await repo.getActivities(id, 500), healthDays: [], zyklusTage: [], races: [], plan: [], compact: true, mahlzeitenFenster: [] });

test("Aeltere Einheiten kommen schlank aus der Datenbank und werden genau gleich beurteilt", async (t) => {
  const id = await konto();
  t.after(() => db.delete(users).where(eq(users.id, id)));
  const faelle = [
    [{ runden: runden() }],
    [{ runden: runden({ 4: { puls: 175 } }) }],
    [{ runden: runden().map((r) => ({ ...r, puls: 166 })) }, { avgHr: 166 }],
    [{ runden: runden().map((r) => ({ ...r, puls: 155, frequenz: undefined })) }, { avgHr: 155 }],
    [{ runden: runden({ 4: { puls: 175 } }), sensoren: GURT }],
    [{ runden: runden({ 4: { puls: 175 } }), sensoren: [] }],
    [{ maxHr: 170 }],
    [null],
  ];
  // Vorn und hinten dieselben Faelle, dazwischen so viele Einheiten, dass die hinteren schlank kommen.
  const fuellung = Array.from({ length: repo.DETAIL_ZEILEN }, (_, i) => zeile(id, 20 + i, null));
  await db.insert(activities).values([...faelle.map(([d, m], i) => zeile(id, 1 + i, d, m)), ...fuellung, ...faelle.map(([d, m], i) => zeile(id, 60 + i, d, m))]);
  const alle = await repo.getActivities(id, 500);
  const neu = alle.slice(0, faelle.length);
  const alt = alle.slice(-faelle.length);
  assert.ok(neu[0].garminDetail.runden && !neu[0].garminDetail.pulsRunden, "vorn mit ganzen Runden");
  assert.ok(alt[0].garminDetail.pulsRunden && !alt[0].garminDetail.runden, "hinten mit den kurzen Listen");
  const urteile = (l) => l.map((a) => pulsStand(a, null));
  assert.deepEqual(urteile(alt), urteile(neu));
  assert.equal(new Set(urteile(neu).map((u) => u.grund)).size, 5, "alle Antworten der Pruefung kommen vor");
  assert.equal(new Set(urteile(neu).map((u) => u.gurtUnbekannt)).size, 2);
});

test("Der Coach haelt fest, womit er misst — je Sportart, ohne die andere zu verlieren", async (t) => {
  const id = await konto({ performanceSettings: { lthrRun: 168 } });
  t.after(() => db.delete(users).where(eq(users.id, id)));
  const stand = async () => (await repo.getAthleteProfile(id)).performanceSettings;
  const antwort = await executePerformanceTool(id, { pulsmessung: { sport: "rad", womit: "handgelenk" }, reasoning: "sagt er" });
  assert.match(antwort, /Pulsmessung: misst den Puls auf dem Rad am Handgelenk/);
  await executePerformanceTool(id, { pulsmessung: { sport: "lauf", womit: "brustgurt", seit: "2026-12-24" }, reasoning: "neuer Gurt" });
  assert.deepEqual((await stand()).pulsmessung, { rad: { womit: "handgelenk" }, lauf: { womit: "brustgurt", seit: "2026-12-24" } });
  assert.equal((await stand()).lthrRun, 168);
  await executePerformanceTool(id, { pulsmessung: { sport: "beide", womit: "brustgurt" }, reasoning: "immer mit Gurt" });
  assert.deepEqual((await stand()).pulsmessung, { rad: { womit: "brustgurt" }, lauf: { womit: "brustgurt" } });
  for (const pulsmessung of [{ sport: "lauf", womit: "ohr" }, { sport: "schwimmen", womit: "handgelenk" }, {}]) {
    await executePerformanceTool(id, { pulsmessung, reasoning: "?" });
  }
  assert.deepEqual((await stand()).pulsmessung, { rad: { womit: "brustgurt" }, lauf: { womit: "brustgurt" } }, "Unbrauchbares aendert nichts");
  assert.match(await kontextVon(id), /misst den Puls beim Laufen mit Brustgurt, auf dem Rad mit Brustgurt/);
  assert.deepEqual(PERFORMANCE_TOOL.input_schema.properties.pulsmessung.required, ["sport", "womit"]);
  assert.equal(pulsmessungZeile(null), "");
});

test("Der Coach liest, dass der Puls der neuesten Einheit nichts traegt — und mit Gurt steht nichts davon da", async (t) => {
  const id = await konto();
  t.after(() => db.delete(users).where(eq(users.id, id)));
  await db.insert(activities).values(zeile(id, 1, { maxHr: 170 }));
  assert.match(await kontextVon(id), /Puls der neuesten Einheit nicht geprueft: es gibt zu wenige Runden, um ihn zu prüfen\..*nenn diesen Puls nicht zu hoch/);
  await db.update(activities).set({ garminDetail: { maxHr: 170, sensoren: GURT } }).where(eq(activities.userId, id));
  assert.doesNotMatch(await kontextVon(id), /nicht geprueft/);
  assert.equal(zonenZeile([], null).trim(), "", "ohne Einheit kein Satz");
});

test("Motocross-Profil: die Ausdauer kommt aus einer Sportart, nicht aus Laufen und Rad gemischt", async (t) => {
  const id = await konto({ sport: "mx" });
  t.after(() => db.delete(users).where(eq(users.id, id)));
  // Frueher Laeufe, seit drei Wochen nur noch Rad: gemischt saehe das aus wie dreimal so viel Ausdauer.
  await db.insert(activities).values([
    ...reihe(6, (i) => zeile(id, 60 - i, { sensoren: GURT })),
    ...reihe(5, (i) => zeile(id, 20 - i, { sensoren: GURT }, { type: "cycling", title: "Grundlage Rad", distanceKm: 30, avgPaceMinPerKm: 2 })),
  ]);
  const alle = await repo.getActivities(id, 500);
  const eine = efVergleichsreihe(efReihe(alle, null));
  assert.deepEqual([eine.length, new Set(eine.map((e) => e.sport)).size, eine[0].date], [6, 1, vor(60)]);
  // Das Profil steht nur in der Testwoche: der Beginn so gelegt, dass heute eine ist.
  const memberSince = reihe(120, (i) => new Date(`${vor(i)}T12:00:00Z`)).find((tag) => zyklusLage(tag, HEUTE, "amateur").testwoche);
  const cardio = /- Cardio: [^\n]*/.exec(await kontextVon(id, { memberSince }))?.[0];
  assert.match(cardio ?? "das Profil steht nicht im Kontext", /^- Cardio: 0 % /);
  const gemischt = [6, 6, 6, 6, 6, 6, 2, 2, 2, 2, 2].map((tempo) => 1 / tempo / 141);
  assert.ok(limiterProfil({ readiness: [], cardio: gemischt, kraft: [], mxMuskulatur: [], mxLeistung: [], mxKontrolle: [] }).saeulen.find((s) => s.id === "cardio").trendPct > 100, "die Testdaten muessen den Fehler zeigen");
});
