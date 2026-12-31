// VO2max fuer Laufen und Rad GETRENNT (17.10.2026), so wie sie angezeigt wird.
//
// Gemeldet: "bei Noe ist nur Laufen, obwohl er mehr Fahrrad faehrt". Die Rad-Zahl
// stand oft unter dem falschen Etikett oder gar nicht da. Welche Zahl aus einem Push
// wohin gehoert, prueft tests/garminPushDaten.test.mjs; hier steht:
//  1. beide Zellen auf /analytics, auch gerendert, und ihr Rang auf dem Dashboard;
//  2. der Hinweis, wenn Garmin die Rad-Zahl auch als Laufwert fuehrt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { randomUUID } from "node:crypto";

for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
}

// Alle Importe VOR dem ersten test() — sonst laufen reine Tests schon, waehrend
// ein Modul noch laedt, und ein spaeter registriertes after() feuert zu frueh.
const { garminVo2maxZellen, garminVo2maxRaenge, vo2maxLaufHinweis, renderGarminSnapshot } = await import("../lib/garminMetrics.ts");
const { waehleBelege } = await import("../lib/belegAuswahl.ts");
const { hauptSportBucket } = await import("../lib/sportreihe.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, garminMetrics, activities } = await import("../db/schema.ts");
const { getLatestGarminSnapshot, getLetzterLauf } = await import("../lib/repo.ts");
const { eq } = await import("drizzle-orm");

test("garminVo2maxZellen: beide, sobald eine da ist — die fehlende sagt warum", () => {
  assert.deepEqual(garminVo2maxZellen(null), []);
  assert.deepEqual(garminVo2maxZellen({ vo2maxRunning: null, vo2maxCycling: null }), []);
  const nurRad = garminVo2maxZellen({ vo2maxRunning: null, vo2maxCycling: 55.5 });
  assert.deepEqual(
    nurRad.map((z) => [z.label, z.wert]),
    [
      ["VO2max Laufen", null],
      ["VO2max Rad", 55.5],
    ],
  );
  assert.match(nurRad[0].leerGrund, /Läufe/);
  const nurLauf = garminVo2maxZellen({ vo2maxRunning: 52.9, vo2maxCycling: null });
  assert.deepEqual(nurLauf.map((z) => z.wert), [52.9, null]);
  assert.match(nurLauf[1].leerGrund, /Watt/);
});

test("GarminPanel (gerendert): beide Zellen, die leere mit Grund; ohne VO2max keine", () => {
  const web = fileURLToPath(new URL("..", import.meta.url));
  const html = JSON.parse(
    execFileSync(process.execPath, ["--import", "tsx", "tests/garminPanelRender.mjs"], { cwd: web, encoding: "utf8", maxBuffer: 20 * 1024 * 1024 }),
  );
  const text = (h) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const nurRad = text(html.nurRad);
  assert.match(nurRad, /VO2max Laufen — braucht Läufe draussen/);
  // Der Strich steht blass, die Zahl daneben nicht — sonst liest sich "—" wie ein Messwert.
  assert.match(html.nurRad, /font-bold text-faint">—</);
  assert.match(html.nurRad, /font-bold text-ink">55\.5</);
  assert.match(nurRad, /VO2max Rad 55\.5 ml\/kg\/min/);
  const nurLauf = text(html.nurLauf);
  assert.match(nurLauf, /VO2max Laufen 52\.9 ml\/kg\/min/);
  assert.match(nurLauf, /VO2max Rad — braucht Fahrten mit Watt/);
  const beide = text(html.beide);
  assert.match(beide, /VO2max Laufen 50\.6/);
  assert.match(beide, /VO2max Rad 47\.8/);
  assert.doesNotMatch(beide, /braucht/);
  assert.doesNotMatch(text(html.keine), /VO2max/);
  // Lauf gleich Rad: Garmins Zahl bleibt, darunter der Hinweis — und er bricht
  // um statt abgeschnitten zu werden.
  const gleich = text(html.gleich);
  assert.match(gleich, /VO2max Laufen 55\.4 ml\/kg\/min gleich wie Rad · letzter Lauf 23\.08\./);
  assert.match(gleich, /VO2max Rad 55\.4 ml\/kg\/min/);
  assert.match(html.gleich, /text-faint leading-snug">gleich wie Rad/);
  assert.doesNotMatch(beide, /gleich wie Rad/);
});

test("Dashboard-Rang: die vorhandene VO2max steht vorn, bei beiden die der Hauptsportart", () => {
  const ride = hauptSportBucket("radsport");
  const run = hauptSportBucket("laufsport");
  assert.equal(ride, "ride");
  assert.equal(run, "run");
  assert.deepEqual(garminVo2maxRaenge({ vo2maxRunning: null, vo2maxCycling: 55.5 }, run), { lauf: 10, rad: 7 }, "nur Rad: vorn, egal welche Hauptsportart");
  assert.deepEqual(garminVo2maxRaenge({ vo2maxRunning: 52.9, vo2maxCycling: null }, ride), { lauf: 7, rad: 10 }, "nur Lauf: vorn");
  assert.deepEqual(garminVo2maxRaenge({ vo2maxRunning: 50.6, vo2maxCycling: 47.8 }, ride), { lauf: 10, rad: 7 }, "beide, Rad-Athlet");
  assert.deepEqual(garminVo2maxRaenge({ vo2maxRunning: 50.6, vo2maxCycling: 47.8 }, run), { lauf: 7, rad: 10 }, "beide, Laeufer");
  assert.deepEqual(garminVo2maxRaenge({ vo2maxRunning: 50.6, vo2maxCycling: 47.8 }, undefined), { lauf: 7, rad: 10 }, "beide, ohne Ausdauer-Hauptsport");
  assert.deepEqual(garminVo2maxRaenge(null, ride), { lauf: 7, rad: 10 });
});

test("Dashboard-Auswahl: Noes einzige VO2max (Rad) bleibt bei neun Kandidaten in der Zeile", () => {
  // Die Zellen, die bei einem Garmin-Athleten mit HRV, Schritten und Stress
  // von heute immer Kandidat sind (app/page.tsx), mit ihren Raengen.
  const fest = [
    { label: "Ruhepuls", wert: "48", rang: 1 },
    { label: "HRV", wert: "71", rang: 2 },
    { label: "Schlaf", wert: "7.4", rang: 3 },
    { label: "Load Ratio", wert: "1.05", rang: 4 },
    { label: "Trainingsstatus", wert: "Formaufbau", rang: 5 },
    { label: "Woche", wert: "6:10", rang: 6 },
    { label: "Schritte heute", wert: "8400", rang: 8 },
    { label: "Stress", wert: "28", rang: 9 },
  ];
  const noe = { vo2maxRunning: null, vo2maxCycling: 55.5 };
  const rang = garminVo2maxRaenge(noe, hauptSportBucket("radsport"));
  const mit = (radRang) => waehleBelege([...fest, { label: "VO2max Rad", wert: "55.5", rang: radRang }]).map((z) => z.label);
  // Der Fall unterscheidet: mit dem alten festen Rang 10 fiel die Zelle weg.
  assert.ok(!mit(10).includes("VO2max Rad"), "Rang 10: gestrichen (der Fehler)");
  assert.ok(mit(rang.rad).includes("VO2max Rad"), "mit garminVo2maxRaenge: in der Zeile");
  assert.equal(mit(rang.rad).length, 8);
});

test("Dashboard nimmt den Rang aus garminVo2maxRaenge, an beiden Zellen", () => {
  const seite = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  // Seit 25.10.2026 aus der gemeinsamen Reihenfolge (lib/sportreihe.ts) —
  // dieselbe, nach der die Zellen auch links/rechts stehen.
  assert.match(seite, /const vo2Rang = garminVo2maxRaenge\(garmin, laufRadFolge\(reihenfolge\)\[0\]\);/);
  assert.match(seite, /return vo2Rang\.rad < vo2Rang\.lauf \? \[\.\.\.rad, \.\.\.lauf\] : \[\.\.\.lauf, \.\.\.rad\];/, "die Zellen stehen in der Folge ihres Rangs");
  assert.match(seite, /label: "VO2max Laufen",\s*rang: vo2Rang\.lauf,/);
  assert.match(seite, /label: "VO2max Rad",\s*rang: vo2Rang\.rad,/);
  // Kein zweiter Ort mit festem Rang daneben.
  assert.equal((seite.match(/label: "VO2max (Laufen|Rad)"/g) ?? []).length, 2);
});

test("vo2maxLaufHinweis: nur bei gleicher Zahl, mit dem Datum des letzten Laufs", () => {
  const gleich = { date: "2026-10-17", vo2maxRunning: 55.4, vo2maxCycling: 55.4 };
  assert.equal(vo2maxLaufHinweis({ ...gleich, letzterLauf: "2026-08-23" }), "gleich wie Rad · letzter Lauf 23.08.");
  assert.equal(vo2maxLaufHinweis({ ...gleich, letzterLauf: "2025-11-02" }), "gleich wie Rad · letzter Lauf 02.11.2025", "anderes Jahr: mit Jahr");
  assert.equal(vo2maxLaufHinweis({ ...gleich, letzterLauf: null }), "gleich wie Rad · kein Lauf aufgezeichnet");
  assert.equal(vo2maxLaufHinweis(gleich), "gleich wie Rad", "nicht ermittelt (alte Zeile): nur der erste Teil");
  // Verschieden oder eine fehlt: kein Hinweis — dann gibt es nichts zu erklaeren.
  assert.equal(vo2maxLaufHinweis({ ...gleich, vo2maxCycling: 49.6, letzterLauf: "2026-10-16" }), null);
  assert.equal(vo2maxLaufHinweis({ ...gleich, vo2maxCycling: null, letzterLauf: null }), null);
  assert.equal(vo2maxLaufHinweis({ ...gleich, vo2maxRunning: null, letzterLauf: null }), null);
  assert.equal(vo2maxLaufHinweis(null), null);
});

test("der Hinweis steht an der Lauf-Zelle und im Coach-Kontext", () => {
  const noe = { date: "2026-10-17", vo2maxRunning: 55.4, vo2maxCycling: 55.4, letzterLauf: "2026-08-23" };
  const [lauf, rad] = garminVo2maxZellen(noe);
  assert.equal(lauf.hinweis, "gleich wie Rad · letzter Lauf 23.08.");
  assert.equal(rad.hinweis, null);
  assert.ok(renderGarminSnapshot(noe).includes("VO2max Lauf 55.4 (gleich wie Rad · letzter Lauf 23.08.)"));
  assert.match(renderGarminSnapshot(noe), /VO2max Rad 55\.4(?! \()/);
  // Erich: verschiedene Zahlen, kein Zusatz im Kontext.
  assert.doesNotMatch(renderGarminSnapshot({ ...noe, vo2maxRunning: 50.9, vo2maxCycling: 49.6 }), /gleich wie Rad/);
});

test("Dashboard: die Lauf-Zelle traegt denselben Hinweis", () => {
  const seite = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  const i = seite.indexOf('label: "VO2max Laufen"');
  assert.ok(i > 0, "Lauf-Zelle nicht gefunden");
  const zelle = seite.slice(i, seite.indexOf("}", i));
  assert.ok(zelle.includes('notiz: zusatz("laut Garmin", vo2maxLaufHinweis(garmin),'), "die Lauf-Zelle nimmt den Hinweis nicht");
});

test("getLetzterLauf: der juengste Lauf, Rad und andere Sportarten zaehlen nicht", async () => {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `lauf-${id}@test.invalid`, name: "Lauf-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "radsport", level: "amateur" });
  try {
    assert.equal(await getLetzterLauf(id), null, "ohne Aktivitaeten: null");
    await db.insert(activities).values([
      { userId: id, date: "2026-10-16", title: "Ausfahrt", type: "cycling", source: "Garmin", durationMin: 90 },
      { userId: id, date: "2026-10-15", title: "Kraft", type: "strength_training", source: "Garmin", durationMin: 50 },
      // "trail" und "run" stehen in RUN_WORDS — das Rad-Wort gewinnt aber in
      // classifySport, darum zaehlt diese Fahrt NICHT als Lauf.
      { userId: id, date: "2026-10-14", title: "Trail-Bike", type: "mountain_biking_trail", source: "Garmin", durationMin: 80 },
      { userId: id, date: "2026-08-23", title: "Lauf", type: "running", source: "Garmin", durationMin: 40 },
      { userId: id, date: "2026-07-01", title: "Alter Lauf", type: "trail_running", source: "Garmin", durationMin: 60 },
    ]);
    assert.equal(await getLetzterLauf(id), "2026-08-23");
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});

test("der letzte Lauf kommt beim Lesen dazu: ein Schnappschuss aus Pushes kennt ihn nicht", async () => {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `lesen-${id}@test.invalid`, name: "Lese-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "radsport", level: "amateur" });
  const zeile = (date, payload) => db.insert(garminMetrics).values({ userId: id, date, payload });
  try {
    await zeile("2026-10-10", { date: "2026-10-10", vo2maxRunning: 55.5, vo2maxCycling: 55.5 });
    await zeile("2026-10-17", { date: "2026-10-17", vo2maxRunning: 55.5, vo2maxCycling: 55.5, letzterLauf: "2026-01-01" });
    const lies = async (sicht) => (await getLatestGarminSnapshot(id, sicht)).payload;
    assert.equal((await lies()).letzterLauf, null, "kein Lauf: ermittelt, nicht das alte Datum aus der Zeile");
    await db.insert(activities).values([
      { userId: id, date: "2026-08-23", title: "Lauf", type: "running", source: "Garmin", durationMin: 40 },
      { userId: id, date: "2026-10-12", title: "Lauf", type: "running", source: "Garmin", durationMin: 40 },
    ]);
    assert.equal(vo2maxLaufHinweis(await lies()), "gleich wie Rad · letzter Lauf 12.10.");
    // Wer nur bis zu einem Tag sieht, erfaehrt auch vom Lauf danach nichts.
    assert.equal((await lies({ bis: "2026-10-11" })).letzterLauf, "2026-08-23");
    // Verschiedene Zahlen: nichts zu erklaeren, also auch keine Abfrage.
    await zeile("2026-10-18", { date: "2026-10-18", vo2maxRunning: 50.9, vo2maxCycling: 49.6 });
    assert.equal("letzterLauf" in (await lies()), false);
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});
