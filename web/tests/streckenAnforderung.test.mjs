// Phase 3 aus AUFTRAG-STRECKE-UND-HOEHENMETER.md: was das Rennen verlangt,
// gegen das, was trainiert wird. Geprueft wird:
//   1. Steilheit je Klasse aus dem VOLLEN Raster, nicht aus der Anzeigekurve
//   2. Groesster Anstieg und groesste Abfahrt am Stueck (Delle vs. Unterbruch,
//      flache Anlaeufe zaehlen nicht zur Laenge)
//   3. Die reine Anforderung: Fenster, Rennwahl, Quellen, Text
//   4. Der Ist-Stand: Abstieg nur wo gemessen, laengste Einheit
//   5. Der Block im Kontext: ab 16 Wochen vor A/B, nicht davor, nicht fuer C,
//      nicht fuer Fussball — und Doppeleinheiten zaehlen einmal
//   6. Die Neuplanung: nur im Fenster, nur bei neuer Strecke oder neuen Zahlen
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const gpx = await import("../lib/gpx.ts");
const a = await import("../lib/streckenAnforderung.ts");
const { hoehenmeterLage } = await import("../lib/hoehenmeter.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { beschreibeKontext } = await import("../lib/kontextBausteine.ts");
const { planeNachStreckeNeu, sucheUndSpeichere, eckdatenGeaendert } = await import("../lib/streckenSucheAblauf.ts");
const { executeRaceTool } = await import("../lib/raceTool.ts");
const { verarbeiteGpxAnhang } = await import("../lib/gpxAnhang.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");

const HEUTE = todayIsoZurich();
const inTagen = (n) => shiftIsoDate(HEUTE, n);
const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const nahe = (ist, soll, tol, was) => assert.ok(Math.abs(ist - soll) <= tol, `${was}: ${ist} statt ${soll} ± ${tol}`);

// ── Werkzeuge ───────────────────────────────────────────────────────────────

/** Punkte alle 10 m nach Norden; Abschnitte als [km, Steigung in %]. */
function punkte(abschnitte, start = 500) {
  const dLat = 10 / 111_195;
  const liste = [{ lat: 46, lon: 8, ele: start }];
  let ele = start;
  for (const [km, prozent] of abschnitte) {
    for (let s = 0; s < Math.round(km * 100); s++) {
      ele += prozent / 10;
      liste.push({ lat: 46 + liste.length * dLat, lon: 8, ele });
    }
  }
  return liste;
}
const profil = (abschnitte) => gpx.baueStreckenprofil(punkte(abschnitte), { dateiname: "test.gpx", quelle: "trkpt" });
const alsGpx = (abschnitte) =>
  `<?xml version="1.0"?><gpx version="1.1"><trk><trkseg>${punkte(abschnitte)
    .map((p) => `<trkpt lat="${p.lat.toFixed(7)}" lon="${p.lon}"><ele>${p.ele.toFixed(1)}</ele></trkpt>`)
    .join("")}</trkseg></trk></gpx>`;

// 1 km flach, 2 km mit 6 %, 1 km mit 15 %, 0.5 km mit 25 %, 1 km flach,
// 1.5 km mit -12 %, 1 km flach: 395 Hm hinauf, 180 hinab.
const BERG = [
  [1, 0],
  [2, 6],
  [1, 15],
  [0.5, 25],
  [1, 0],
  [1.5, -12],
  [1, 0],
];

async function konto(sport = "laufsport") {
  const [u] = await db.insert(users).values({ email: `anf-${randomUUID()}@example.invalid`, name: "Anforderung" }).returning({ id: users.id });
  // Eingerichtet: sonst ueberspringt die Neuplanung das Konto (Kennenlernen).
  await db.insert(athleteProfiles).values({ userId: u.id, sport, level: "amateur", coachIntroCompleted: true });
  return u.id;
}
const weg = (uid) => db.delete(users).where(eq(users.id, uid));

// ── 1. Steilheit ────────────────────────────────────────────────────────────

test("Steilheit: Kilometer je Klasse, bergauf und bergab, beim Profilbau gezaehlt", () => {
  const p = profil(BERG);
  // Die 200-m-Steigung verwischt jeden Uebergang um ±100 m — daher die Toleranz.
  nahe(p.steilheit.auf.laufbar, 2.0, 0.25, "laufbar bergauf (3–10 %)");
  nahe(p.steilheit.auf.steil, 1.0, 0.25, "steil bergauf (10–20 %)");
  nahe(p.steilheit.auf.sehrSteil, 0.45, 0.2, "sehr steil bergauf (ab 20 %)");
  nahe(p.steilheit.ab.steil, 1.4, 0.25, "steil bergab");
  assert.equal(p.steilheit.ab.sehrSteil, 0, "bergab war nie steiler als 12 %");
  // Flaches zaehlt nirgends mit.
  const summe = Object.values(p.steilheit.auf).concat(Object.values(p.steilheit.ab)).reduce((s, x) => s + x, 0);
  assert.ok(summe < 6, `${summe} km steigend oder fallend — 3 km sind flach`);
});

test("Steilheit aus dem vollen Raster: ein 400-m-Stich zaehlt, den die Anzeigekurve nicht mehr zeigt", () => {
  // 100 km flach, in der Mitte 400 m mit 25 % hinauf und wieder hinunter.
  const p = profil([
    [50, 0],
    [0.4, 25],
    [0.4, -25],
    [49.2, 0],
  ]);
  assert.ok(p.steilheit.auf.sehrSteil >= 0.2, `sehr steil bergauf: ${p.steilheit.auf.sehrSteil} km`);
  assert.ok(p.steilheit.ab.sehrSteil >= 0.2, `sehr steil bergab: ${p.steilheit.ab.sehrSteil} km`);
  // Die Kurve hat rund 200 Punkte, hier einen alle 525 m: zwischen zwei
  // Nachbarn wird es nie 20 % steil. Daraus gezaehlt, waere der Stich weg.
  const steilsteKurve = Math.max(
    ...p.kurve.slice(1).map((q, i) => Math.abs(q.ele - p.kurve[i].ele) / ((q.km - p.kurve[i].km) * 1000)),
  );
  assert.ok(steilsteKurve * 100 < gpx.SEHR_STEIL_AB_PROZENT, `die Kurve zeigt ${Math.round(steilsteKurve * 100)} %`);
});

// ── 2. Am Stueck ────────────────────────────────────────────────────────────

test("Am Stueck: der Anstieg zaehlt ab der ersten steigenden Zelle — flache Anlaeufe verlaengern ihn nicht", () => {
  const p = profil(BERG);
  nahe(p.groessterAnstieg.hm, 395, 3, "Hoehe netto");
  // Von Wendepunkt zu Wendepunkt waeren es 5.5 km (der flache Kilometer davor
  // und der danach), die Steigung entsprechend 7 % statt 11 %.
  nahe(p.groessterAnstieg.laengeM, 3575, 150, "Laenge");
  nahe(p.groessterAnstieg.steigungProzent, 11.1, 0.7, "Ø Steigung");
  nahe(p.groessteAbfahrt.hm, 180, 3, "Abfahrt netto");
  nahe(p.groessteAbfahrt.laengeM, 1600, 150, "Abfahrt Laenge");
});

test("Am Stueck: eine Delle unter 30 m teilt den Anstieg nicht, eine groessere schon", () => {
  const kette = (teile) => {
    const ele = [0];
    for (const [n, d] of teile) for (let i = 0; i < n; i++) ele.push(ele.at(-1) + d);
    return ele;
  };
  const steigung = (ele) => ele.map((_, k) => (ele[Math.min(k + 1, ele.length - 1)] - ele[Math.max(k - 1, 0)]) / 50);
  // 150 m hinauf, 20 m hinunter, 170 m hinauf: EIN Anstieg von 300 m.
  const delle = kette([
    [30, 5],
    [4, -5],
    [34, 5],
  ]);
  const mitDelle = gpx.amStueck(delle, steigung(delle), 25, gpx.AM_STUECK_UNTERBRUCH_M);
  assert.equal(mitDelle.anstieg.hm, 300);
  assert.equal(mitDelle.abfahrt, null, "20 m zurueck sind keine Abfahrt");
  // 50 m hinunter: zwei Anstiege, 150 und 170 m, dazwischen eine Abfahrt.
  const senke = kette([
    [30, 5],
    [10, -5],
    [34, 5],
  ]);
  const mitSenke = gpx.amStueck(senke, steigung(senke), 25, gpx.AM_STUECK_UNTERBRUCH_M);
  assert.equal(mitSenke.anstieg.hm, 170);
  assert.equal(mitSenke.abfahrt.hm, 50);
  // Flach: nichts.
  assert.deepEqual(gpx.amStueck([500, 502, 499, 501], [0, 0, 0, 0], 25, 30), { anstieg: null, abfahrt: null });
});

// ── 3. Die Anforderung ──────────────────────────────────────────────────────

const rennen = (x = {}) => ({
  id: "r",
  name: "Bergtrail",
  date: inTagen(30),
  priority: "A",
  kind: "wettkampf",
  sport: "laufsport",
  course: null,
  eckdaten: { distanzKm: 23, hmAuf: 1200, hmAb: 1200, herkunft: "veranstalter" },
  ...x,
});

test("Fenster: A und B, Strecken-Sportart, Wettkampf, von heute bis 16 Wochen", () => {
  const drin = (x, profilSport = "laufsport") => a.imAnforderungsfenster(rennen(x), HEUTE, profilSport);
  assert.equal(drin({}), true);
  assert.equal(drin({ priority: "B" }), true);
  assert.equal(drin({ priority: "C" }), false, "C nie");
  assert.equal(drin({ sport: "fussball" }), false, "Fussball hat keine Strecke");
  assert.equal(drin({ kind: "trainingslager" }), false);
  assert.equal(drin({ date: inTagen(112) }), true, "genau 16 Wochen");
  assert.equal(drin({ date: inTagen(113) }), false, "einen Tag davor noch nicht");
  assert.equal(drin({ date: inTagen(0) }), true);
  assert.equal(drin({ date: inTagen(-1) }), false);
  assert.equal(drin({ cancelledAt: new Date() }), false);
  assert.equal(drin({ sport: null }, "fussball"), false, "ohne eigene Sportart die des Athleten");
  assert.equal(drin({ sport: null }, "laufsport"), true);
});

test("Rennwahl: das naechste im Fenster, das Streckendaten hat", () => {
  const ohne = rennen({ id: "ohne", date: inTagen(10), eckdaten: { suche: { am: "x", ergebnis: "nichts", hinweis: null } } });
  const mit = rennen({ id: "mit", date: inTagen(40) });
  const spaeter = rennen({ id: "spaeter", date: inTagen(80) });
  assert.equal(a.anforderungsRennen([spaeter, ohne, mit], HEUTE, "laufsport").id, "mit");
  assert.equal(a.anforderungsRennen([ohne], HEUTE, "laufsport"), null, "nur ein Suchvermerk ist keine Strecke");
  assert.equal(a.anforderungsRennen([rennen({ date: inTagen(120) })], HEUTE, "laufsport"), null);
});

test("Anforderung: offizielle Zahlen vor der Datei, Hoehenmeter pro km aus EINER Quelle", () => {
  const kurs = profil(BERG);
  const nurEck = a.streckenAnforderung(rennen(), HEUTE, "laufsport");
  assert.equal(nurEck.hmProKm, 52);
  assert.equal(nurEck.steilheit, null);
  const beides = a.streckenAnforderung(rennen({ course: kurs }), HEUTE, "laufsport");
  assert.equal(beides.hmProKm, 52, "die offiziellen, nicht die der Datei (die zaehlt kleine Wellen nicht)");
  assert.ok(beides.steilheit && beides.groessterAnstieg);
  const nurDatei = a.streckenAnforderung(rennen({ course: kurs, eckdaten: null }), HEUTE, "laufsport");
  assert.equal(nurDatei.hmProKm, Math.round(kurs.hmAuf / 8));
  assert.deepEqual(nurDatei.hoechsterPunkt, { m: kurs.hoeheMaxM, quelle: "datei" });
  const mitGipfel = a.streckenAnforderung(rennen({ course: kurs, eckdaten: { distanzKm: 8, hoechsterPunktM: 1234 } }), HEUTE, "laufsport");
  assert.deepEqual(mitGipfel.hoechsterPunkt, { m: 1234, quelle: "offiziell" });
  // Offizielle Distanz ohne Hoehe: nicht mit den Hoehenmetern der Datei mischen.
  const gemischt = a.streckenAnforderung(rennen({ course: kurs, eckdaten: { distanzKm: 9 } }), HEUTE, "laufsport");
  assert.equal(gemischt.hmProKm, Math.round(kurs.hmAuf / 8), "Datei durch Datei, nicht Datei durch Veranstalter");
  // Eine Datei von vor Phase 3: ohne die neuen Felder.
  const alt = { ...kurs };
  delete alt.steilheit;
  delete alt.groessterAnstieg;
  delete alt.groessteAbfahrt;
  const mitAlter = a.streckenAnforderung(rennen({ course: alt, eckdaten: null }), HEUTE, "laufsport");
  assert.equal(mitAlter.alteDatei, true);
  assert.match(a.renderStreckenanforderung(mitAlter, []), /neu hochladen ergänzt sie/);
});

test("Text: Anforderung und Ist-Stand, nur Zahlen", () => {
  const anf = a.streckenAnforderung(rennen({ course: profil(BERG) }), HEUTE, "laufsport");
  const lagen = [
    {
      bereich: "fuss",
      schnitt4: 300,
      schnitt8: 250,
      groesste: { hm: 900, date: inTagen(-5), title: "Uetliberg" },
      einheiten: 20,
      ohneWert: 2,
      abSchnitt4: 280,
      abSchnitt8: 240,
      mitAbstieg: 12,
      laengste: { dauerMin: 135, date: inTagen(-9), title: "Langer Lauf" },
    },
  ];
  const text = a.renderStreckenanforderung(anf, lagen);
  assert.match(text, /^## Streckenanforderung Bergtrail \(in 4 Wochen, \d{4}-\d{2}-\d{2}\)\n/);
  assert.match(text, /Strecke laut Veranstalter 23 km, \+1200\/-1200 Hm; Datei 8\.0 km, \+\d+\/-\d+ Hm\. 52 Hm pro km/);
  assert.match(text, /Grösster Anstieg am Stück: 3\.\d km, \+39\d Hm \(Ø 1\d(\.\d)? %\); grösste Abfahrt am Stück: 1\.\d km, -18\d Hm/);
  assert.match(text, /Steilheit bergauf: 2\.\d km laufbar \(3–10 %\), 1\.\d km steil \(10–20 %\), 0\.\d km sehr steil \(ab 20 %\); bergab: /);
  assert.match(
    text,
    /Trainiert zu Fuss \(8 Wochen, 20 Einheiten\): Ø 300 Hm\/Woche \(4 Wochen\); Ø 250 \(8 Wochen\); Abstieg Ø 280\/240 \(gemessen bei 12 von 20 Einheiten\); grösste Einheit 900 Hm \([^)]*Uetliberg\); längste 2:15 h/,
  );
  assert.match(text, /Bei 2 von 20 Einheiten fehlt der Anstieg/);
  assert.match(text, /im Training nicht messbar/);
  // Ein Radrennen vergleicht mit dem Rad — ohne Rad-Einheiten ehrlich leer.
  const rad = a.renderStreckenanforderung(a.streckenAnforderung(rennen({ sport: "radsport" }), HEUTE, "laufsport"), lagen);
  assert.match(rad, /Trainiert auf dem Rad: in den letzten 8 Wochen keine Einheit mit Höhenmetern\./);
  assert.doesNotMatch(rad, /Trainiert zu Fuss/);
  assert.match(rad, /Ohne Streckendatei: Steilheit und Anstiege am Stück sind unbekannt\./);
});

// ── 4. Der Ist-Stand ────────────────────────────────────────────────────────

test("Ist-Stand: Abstieg nur aus Einheiten, die ihn messen; die laengste Einheit nach Dauer", () => {
  const e = (x) => ({ title: "Lauf", type: "trail_running", durationMin: 60, ...x });
  const lagen = hoehenmeterLage(
    [
      e({ date: inTagen(-2), elevationGainM: 800, elevationLossM: 790, durationMin: 140, title: "Rigi" }),
      e({ date: inTagen(-10), elevationGainM: 400, garminDetail: { hoehenmeterAb: 380 } }),
      e({ date: inTagen(-20), elevationGainM: 300 }),
      e({ date: inTagen(-40), elevationGainM: 500, elevationLossM: 500 }),
      e({ date: inTagen(-70), type: "Kraft" }),
    ],
    HEUTE,
  );
  const fuss = lagen.find((l) => l.bereich === "fuss");
  assert.equal(fuss.mitAbstieg, 3, "die Strava-Einheit traegt keinen Abstieg");
  assert.equal(fuss.abSchnitt4, Math.round((790 + 380) / 4));
  assert.equal(fuss.abSchnitt8, Math.round((790 + 380 + 500) / 8));
  assert.deepEqual(fuss.laengste, { dauerMin: 140, date: inTagen(-2), title: "Rigi" });
  // Phase 1 unveraendert:
  assert.equal(fuss.schnitt4, Math.round((800 + 400 + 300) / 4));
});

// ── 5. Im Kontext ───────────────────────────────────────────────────────────

async function kontextFuer(uid, races) {
  const profile = await repo.getAthleteProfile(uid);
  return buildAthleteContext({
    profile,
    memory: [],
    activities: await repo.getActivities(uid, 500),
    healthDays: [],
    zyklusTage: [],
    races,
    plan: [],
    compact: true,
    mahlzeitenFenster: [],
  });
}

test("Kontext: der Block ab 16 Wochen vor A/B — und die Doppeleinheit zaehlt einmal", async (t) => {
  const uid = await konto();
  t.after(() => weg(uid));
  const lauf = (externalId, source, date, type, extra = {}) => ({
    externalId,
    date,
    title: `Trail ${externalId}`,
    type,
    distanceKm: 14,
    durationMin: 95,
    avgHr: 150,
    avgPaceMinPerKm: 6.8,
    source,
    ...extra,
  });
  await repo.upsertActivities(uid, [
    // Dieselbe Einheit zweimal: Garmin zeichnet auf, Strava bekommt sie weitergereicht.
    lauf("g-1", "Garmin", inTagen(-3), "trail_running", { elevationGainM: 805, elevationLossM: 790 }),
    lauf("s-1", "Strava", inTagen(-3), "Lauf", { elevationGainM: 812 }),
    lauf("s-2", "Strava", inTagen(-20), "Lauf", { elevationGainM: 400 }),
    lauf("s-3", "Strava", inTagen(-60), "Lauf", { elevationGainM: 100 }),
  ]);

  const text = await kontextFuer(uid, [rennen({ id: undefined })]);
  assert.match(text, /## Streckenanforderung Bergtrail \(in 4 Wochen/);
  // Zusammengefuehrt: 805 + 400 in 4 Wochen. Roh waeren es 805 + 812 + 400.
  assert.match(text, /Trainiert zu Fuss \(8 Wochen, 2 Einheiten\): Ø 301 Hm\/Woche \(4 Wochen\)/);
  assert.match(text, /Abstieg Ø 198\/99 \(gemessen bei 1 von 2 Einheiten\)/);
  assert.ok(
    beschreibeKontext(text).abschnitte.some((x) => x.name.startsWith("Streckenanforderung Bergtrail")),
    "coach_last_turn.kontext zeigt den Block",
  );

  await t.test("mehr als 16 Wochen vorher: kein Block", async () => {
    assert.doesNotMatch(await kontextFuer(uid, [rennen({ id: undefined, date: inTagen(113) })]), /## Streckenanforderung/);
  });
  await t.test("C-Rennen: kein Block", async () => {
    assert.doesNotMatch(await kontextFuer(uid, [rennen({ id: undefined, priority: "C" })]), /## Streckenanforderung/);
  });
  await t.test("Fussball: kein Block", async () => {
    assert.doesNotMatch(await kontextFuer(uid, [rennen({ id: undefined, sport: "fussball" })]), /## Streckenanforderung/);
  });
  await t.test("ohne Streckendaten: kein Block — ueber eine unbekannte Strecke gibt es nichts zu vergleichen", async () => {
    assert.doesNotMatch(await kontextFuer(uid, [rennen({ id: undefined, eckdaten: null })]), /## Streckenanforderung/);
  });
});

// ── 6. Die Neuplanung ───────────────────────────────────────────────────────

test("eckdatenGeaendert: nur die Zahlen zaehlen", () => {
  const alt = { distanzKm: 23, hmAuf: 1200, suche: { am: "a", ergebnis: "nur_eckdaten", hinweis: null }, stand: "a", url: "x" };
  assert.equal(eckdatenGeaendert(alt, { ...alt, suche: { am: "b", ergebnis: "nur_eckdaten", hinweis: "neu" }, stand: "b", url: "y" }), false);
  assert.equal(eckdatenGeaendert(alt, { ...alt, hmAuf: 1250 }), true);
  assert.equal(eckdatenGeaendert(null, { suche: alt.suche }), false, "nur ein Suchvermerk ist keine neue Zahl");
  assert.equal(eckdatenGeaendert(null, { distanzKm: 23 }), true);
});

test("Neuplanung: nur fuer Rennen im Fenster", async (t) => {
  const uid = await konto();
  t.after(() => weg(uid));
  const aufrufe = [];
  const anstoss = (u, g) => {
    aufrufe.push([u, g]);
  };
  const neu = (x) => repo.addRace(uid, { name: "Lauf", date: inTagen(30), priority: "A", sport: "laufsport", kind: "wettkampf", ...x });
  const nah = await neu({ name: "Nah" });
  assert.equal(await planeNachStreckeNeu(uid, nah, { anstoss }), true);
  assert.deepEqual(aufrufe, [[uid, "Streckenprofil hinterlegt"]]);
  for (const id of [await neu({ name: "Fern", date: inTagen(140) }), await neu({ name: "Klein", priority: "C" }), await neu({ name: "Match", sport: "fussball" })]) {
    assert.equal(await planeNachStreckeNeu(uid, id, { anstoss }), false);
  }
  assert.equal(await planeNachStreckeNeu(uid, randomUUID(), { anstoss }), false);
  assert.equal(aufrufe.length, 1, "nur das nahe A-Rennen");
});

test("Neuplanung aus der Streckensuche: bei neuer Datei und neuen Zahlen — nicht beim zweiten Lauf mit denselben", async (t) => {
  const uid = await konto();
  t.after(() => weg(uid));
  const aufrufe = [];
  const anstoss = (_u, g) => {
    aufrufe.push(g);
  };
  const start = "https://bergtrail.test/strecke";
  const datei = "https://bergtrail.test/files/Bergtrail_2026.gpx";
  const netz = (mitDatei) => async (url) => {
    const u = url.toString();
    if (u === start) {
      const link = mitDatei ? `<a href="${datei}">GPX</a>` : "";
      return { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, daten: Buffer.from(`<html><body><p>8 km, 395 Hm</p>${link}</body></html>`) };
    }
    if (mitDatei && u === datei) return { status: 200, headers: { "content-type": "application/octet-stream" }, daten: Buffer.from(alsGpx(BERG)) };
    return { status: 404, headers: {}, daten: Buffer.from("") };
  };
  const findeSeite = async () => ({ url: start, fundadressen: [{ url: start, titel: "Bergtrail" }], grund: "", fehler: false });
  const lies = async () => ({ seite: 1, distanzKm: 8, hmAuf: 395, hmAb: null, hoechsterPunktM: null, datei: null });

  const nurZahlen = await repo.addRace(uid, { name: "Bergtrail Zahlen", date: inTagen(30), priority: "A", sport: "laufsport", kind: "wettkampf" });
  const r1 = await sucheUndSpeichere(uid, nurZahlen, {}, { anfrage: netz(false), findeSeite, lies, anstoss });
  assert.equal(r1.ergebnis, "nur_eckdaten");
  assert.deepEqual(aufrufe, ["Eckdaten der Strecke hinterlegt"]);
  assert.match(r1.text, /richte ich im Hintergrund darauf aus/);
  // Auf Zuruf nochmal, dieselben Zahlen: kein zweiter Neuaufbau.
  const r2 = await sucheUndSpeichere(uid, nurZahlen, { zuruf: true }, { anfrage: netz(false), findeSeite, lies, anstoss });
  assert.equal(r2.ergebnis, "nur_eckdaten");
  assert.equal(aufrufe.length, 1, "dieselben Zahlen kosten keinen Neuaufbau");

  const mitDatei = await repo.addRace(uid, { name: "Bergtrail Datei", date: inTagen(30), priority: "A", sport: "laufsport", kind: "wettkampf" });
  const r3 = await sucheUndSpeichere(uid, mitDatei, {}, { anfrage: netz(true), findeSeite, lies, anstoss });
  assert.equal(r3.ergebnis, "gespeichert", r3.text);
  assert.equal(aufrufe.at(-1), "Streckenprofil hinterlegt");
});

test("Neuplanung aus dem Chat: manage_races mit Eckdaten plant im Fenster neu, dieselben Zahlen nicht", async (t) => {
  const uid = await konto();
  t.after(() => weg(uid));
  const id = await repo.addRace(uid, { name: "Aqueduto", date: inTagen(17), priority: "B", sport: "laufsport", kind: "wettkampf" });
  const eck = { distanzKm: 13, hmAuf: 550, hmAb: 550 };
  const erst = await executeRaceTool(uid, { action: "update", id, eckdaten: eck });
  assert.match(erst, /Der Plan wird im Hintergrund darauf ausgerichtet/);
  const nochmal = await executeRaceTool(uid, { action: "update", id, eckdaten: eck });
  assert.doesNotMatch(nochmal, /ausgerichtet/, "dieselben Zahlen: kein Neuaufbau");
  const c = await repo.addRace(uid, { name: "Dorflauf", date: inTagen(17), priority: "C", sport: "laufsport", kind: "wettkampf" });
  assert.doesNotMatch(await executeRaceTool(uid, { action: "update", id: c, eckdaten: eck }), /ausgerichtet/, "C-Rennen nicht");
});

test("Neuplanung aus Telegram: eine GPX-Datei fuer ein Rennen im Fenster", async (t) => {
  const uid = await konto();
  t.after(() => weg(uid));
  await repo.addRace(uid, { name: "Bergtrail", date: inTagen(30), priority: "A", sport: "laufsport", kind: "wettkampf" });
  const e = await verarbeiteGpxAnhang(uid, "bergtrail.gpx", alsGpx(BERG), "");
  assert.equal(e.ok, true, e.text);
  assert.match(e.text, /richte ich im Hintergrund darauf aus/);

  const fern = await konto();
  t.after(() => weg(fern));
  await repo.addRace(fern, { name: "Herbstlauf", date: inTagen(200), priority: "A", sport: "laufsport", kind: "wettkampf" });
  const f = await verarbeiteGpxAnhang(fern, "herbst.gpx", alsGpx(BERG), "");
  assert.equal(f.ok, true, f.text);
  assert.doesNotMatch(f.text, /richte ich/, "ausserhalb der 16 Wochen kein Neuaufbau");
});

test("Verdrahtung: der Upload auf /plan stoesst nach dem Speichern an", () => {
  const s = lies("../lib/actions.ts");
  const block = s.slice(s.indexOf("export async function uploadRaceCourseAction"), s.indexOf("export async function deleteRaceCourseAction"));
  const speichern = block.indexOf("await setRaceCourse(user.sub, raceId, profil)");
  const anstoss = block.indexOf("await planeNachStreckeNeu(user.sub, raceId)");
  assert.ok(speichern > 0 && anstoss > speichern, "planeNachStreckeNeu fehlt oder steht vor dem Speichern");
});
