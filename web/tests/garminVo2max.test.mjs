// VO2max fuer Laufen und Rad GETRENNT (17.10.2026).
//
// Gemeldet: "bei Noe ist nur Laufen, obwohl er mehr Fahrrad faehrt". Befund in
// Produktion (nur lesend, garmin_metrics): die Rad-VO2max stand nur an Tagen
// mit einer Fahrt-Messung da (sie kam nur ueber maxmet), an allen anderen nur
// "VO2max Laufen".
//
// Code-Ursache: lib/garminMetrics.ts las die VO2max aus dem Trainingsstatus mit
// einer Suche ueber die GANZE Antwort, die den ersten Treffer nimmt. Garmin
// legt Laufen (mostRecentVO2Max.generic) und Rad (mostRecentVO2Max.cycling)
// nebeneinander ab: die Rad-Zahl dort wurde nie gelesen, und bei leerer
// generic waere sie als Laufwert gelandet.
//
// KORREKTUR NACH DEM DEPLOY (17.10.2026, 12:40 UTC): dass Lauf und Rad bei Noe
// gleich sind (55.4/55.4), kommt von Garmin selbst — die getrennte Lesung
// lieferte auch im Lauf-Teil 55.4. Die Tests unten halten die Lesung je Teil
// fest, nicht die Behauptung, Garmin liefere fuer Nicht-Laeufer kein generic.
//
// Was hier festgehalten wird:
//  1. die Lesung je Sportart (vo2maxAusTrainingsstatus) — mit der ALTEN Suche
//     daneben gerechnet, damit belegt ist, dass die Faelle den Fehler
//     ueberhaupt unterscheiden (hohle-waechter);
//  2. der ganze Schnappschuss (fetchGarminSnapshot) bis in den Coach-Kontext;
//  3. die Anzeige: beide Zellen auf /analytics, auch gerendert;
//  4. das Live-Werkzeug nennt die Rad-VO2max aus Garmins Profil.
//
// Die Antwortform ist aus dem Katalog (lib/garminCatalog.ts,
// "mostRecentVO2Max.generic.fitnessAge") und den Produktionswerten
// nachgebaut, keine aufgezeichnete Antwort.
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
const { vo2maxAusTrainingsstatus, garminVo2maxZellen, garminVo2maxRaenge, vo2maxLaufHinweis, fetchGarminSnapshot, renderGarminSnapshot, syncGarminSnapshot } =
  await import("../lib/garminMetrics.ts");
const { executeLiveGarminTool } = await import("../lib/liveGarminTool.ts");
const { waehleBelege } = await import("../lib/belegAuswahl.ts");
const { hauptSportBucket } = await import("../lib/sportreihe.ts");
const { todayIsoIn, zeitzoneOderZurich } = await import("../lib/time.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, garminMetrics, activities } = await import("../db/schema.ts");
const { getLatestGarminSnapshot, getLetzterLauf } = await import("../lib/repo.ts");
const { eq, and } = await import("drizzle-orm");

const HEUTE = "2026-10-17";

/** Garmins Trainingsstatus fuer einen Athleten, der nur Rad faehrt (Noe). */
function statusNurRad() {
  return {
    userId: 4711,
    mostRecentVO2Max: {
      userId: 4711,
      generic: null,
      cycling: { calendarDate: "2026-10-13", vo2MaxPreciseValue: 55.5, vo2MaxValue: 56.0, fitnessAge: null, fitnessAgeDescription: null, maxMetCategory: 0 },
      heatAltitudeAcclimation: null,
    },
    mostRecentTrainingStatus: {
      latestTrainingStatusData: {
        3412: { calendarDate: HEUTE, trainingStatus: 7, trainingStatusKey: "PRODUCTIVE", trainingStatusFeedbackPhrase: "PRODUCTIVE_1", acuteTrainingLoadDTO: { dailyTrainingLoadAcute: 612 } },
      },
    },
  };
}

/** Lauf UND Rad belegt — und cycling steht absichtlich VOR generic. */
function statusBeide() {
  return {
    userId: 4712,
    mostRecentVO2Max: {
      userId: 4712,
      cycling: { calendarDate: "2026-10-11", vo2MaxPreciseValue: 47.8, vo2MaxValue: 48.0 },
      generic: { calendarDate: "2026-10-14", vo2MaxPreciseValue: 50.6, vo2MaxValue: 51.0, fitnessAge: 44 },
    },
  };
}

/**
 * Die ALTE Lesung, nachgebaut: Tiefensuche ueber die ganze Antwort, erster
 * Treffer gewinnt (wie findeZahl). Nur dafuer da, zu belegen, dass die
 * Testfaelle den Fehler unterscheiden — siehe den ersten Test.
 */
function alteSuche(quelle, tiefe = 5) {
  if (!quelle || typeof quelle !== "object" || Array.isArray(quelle) || tiefe < 0) return null;
  for (const k of ["vo2MaxPreciseValue", "vo2MaxValue"]) if (typeof quelle[k] === "number") return quelle[k];
  for (const v of Object.values(quelle)) {
    const t = alteSuche(v, tiefe - 1);
    if (t != null) return t;
  }
  return null;
}

test("Rad-Athlet ohne Lauf-VO2max: die Rad-Zahl steht beim Rad, nicht beim Laufen", () => {
  // Der Fall unterscheidet den Fehler: die alte Suche gab hier 55.5 als LAUFwert.
  assert.equal(alteSuche(statusNurRad()), 55.5);
  assert.deepEqual(vo2maxAusTrainingsstatus(statusNurRad()), { lauf: null, rad: 55.5 });
});

test("Lauf und Rad belegt: jede Zahl unter ihrem Etikett, egal in welcher Reihenfolge Garmin sie schickt", () => {
  // cycling steht vorn — die alte Suche haette auch hier die Rad-Zahl genommen.
  assert.equal(alteSuche(statusBeide()), 47.8);
  assert.deepEqual(vo2maxAusTrainingsstatus(statusBeide()), { lauf: 50.6, rad: 47.8 });
});

test("nur Lauf belegt: kein Rad-Wert erfunden", () => {
  const s = { mostRecentVO2Max: { generic: { vo2MaxPreciseValue: 52.9 }, cycling: null } };
  assert.deepEqual(vo2maxAusTrainingsstatus(s), { lauf: 52.9, rad: null });
});

test("nur direkt in generic/cycling — ein Wert in einem Unterobjekt zaehlt nicht", () => {
  const s = { mostRecentVO2Max: { generic: { irgendwas: { vo2MaxPreciseValue: 40.1 } }, cycling: { vo2MaxPreciseValue: 55.5 } } };
  assert.deepEqual(vo2maxAusTrainingsstatus(s), { lauf: null, rad: 55.5 });
});

test("die genaue Zahl vor der gerundeten", () => {
  const s = { mostRecentVO2Max: { generic: { vo2MaxValue: 53, vo2MaxPreciseValue: 52.7 }, cycling: { vo2MaxValue: 51 } } };
  assert.deepEqual(vo2maxAusTrainingsstatus(s), { lauf: 52.7, rad: 51 });
});

test("ohne mostRecentVO2Max kein Wert — auch wenn tiefer in der Antwort eine VO2max steht", () => {
  const s = { mostRecentTrainingStatus: { latestTrainingStatusData: { 1: { vo2MaxPreciseValue: 49.9 } } } };
  assert.equal(alteSuche(s), 49.9, "die alte Suche haette sie genommen");
  assert.deepEqual(vo2maxAusTrainingsstatus(s), { lauf: null, rad: null });
  for (const unbrauchbar of [null, undefined, [], "x", 5, { mostRecentVO2Max: [] }, { mostRecentVO2Max: "x" }]) {
    assert.deepEqual(vo2maxAusTrainingsstatus(unbrauchbar), { lauf: null, rad: null }, JSON.stringify(unbrauchbar));
  }
});

/** Garmin-Attrappe: Antworten je Pfad, alles andere null (wie "nichts fuer diesen Tag"). */
function garmin(antworten) {
  const rufe = [];
  globalThis.__garminRohAny = async (_u, pfad) => {
    rufe.push(pfad);
    for (const [muster, antwort] of Object.entries(antworten)) if (pfad.includes(muster)) return antwort;
    return null;
  };
  return rufe;
}

test("ganzer Schnappschuss: Noes Antwort ergibt VO2max Rad, keine Lauf-VO2max — auch im Coach-Kontext", async () => {
  try {
    const rufe = garmin({ socialProfile: { displayName: "noe" }, "trainingstatus/aggregated": statusNurRad(), "maxmet/daily": [] });
    const snap = await fetchGarminSnapshot("00000000-0000-4000-8000-0000000000aa", HEUTE);
    assert.ok(rufe.some((p) => p.includes("trainingstatus/aggregated")), "der Trainingsstatus wurde abgefragt");
    assert.equal(snap.vo2maxRunning, null);
    assert.equal(snap.vo2maxCycling, 55.5, "ohne Rad-Messung am Tag kam die Rad-VO2max vorher NIE an");
    const kontext = renderGarminSnapshot(snap);
    assert.match(kontext, /VO2max Rad 55\.5/);
    assert.doesNotMatch(kontext, /VO2max Lauf/);
  } finally {
    delete globalThis.__garminRohAny;
  }
});

test("ganzer Schnappschuss: fehlt der Block im Trainingsstatus, fuellt der maxmet-Endpunkt beide", async () => {
  try {
    garmin({
      socialProfile: { displayName: "fynn" },
      // Trainingsstatus ohne VO2max-Block, aber mit einer verirrten Zahl tiefer drin.
      "trainingstatus/aggregated": { mostRecentTrainingStatus: { latestTrainingStatusData: { 1: { vo2MaxPreciseValue: 49.9, trainingStatusKey: "MAINTAINING" } } } },
      "maxmet/daily": [{ userId: 1, generic: { calendarDate: HEUTE, vo2MaxPreciseValue: 52.2 }, cycling: { calendarDate: HEUTE, vo2MaxPreciseValue: 50.9 } }],
    });
    const snap = await fetchGarminSnapshot("00000000-0000-4000-8000-0000000000ab", HEUTE);
    assert.equal(snap.vo2maxRunning, 52.2, "aus maxmet, nicht die verirrte 49.9");
    assert.equal(snap.vo2maxCycling, 50.9);
  } finally {
    delete globalThis.__garminRohAny;
  }
});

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

test("Live-Werkzeug: Garmins Profil nennt auch die Rad-VO2max", async () => {
  globalThis.__garminSitzung = async () => ({ sdk: {} });
  globalThis.__garminRoh = async (_u, pfad) =>
    pfad.includes("userprofile/settings") ? { userData: { vo2MaxRunning: null, vo2MaxCycling: 55, lactateThresholdHeartRate: 170 } } : null;
  try {
    const nurRad = await executeLiveGarminTool("00000000-0000-4000-8000-0000000000ac", { category: "profile_settings" });
    assert.match(nurRad, /VO2max Rad 55/);
    assert.doesNotMatch(nurRad, /VO2max Lauf/);
    globalThis.__garminRoh = async () => ({ userData: { vo2MaxRunning: 51, vo2MaxCycling: 48 } });
    const beide = await executeLiveGarminTool("00000000-0000-4000-8000-0000000000ac", { category: "profile_settings" });
    assert.match(beide, /VO2max Lauf 51.*VO2max Rad 48/);
    assert.doesNotMatch(beide, /gleich wie Rad/);
    // Garmin fuehrt die Lauf-Zahl mit der Rad-Zahl: derselbe Hinweis wie im
    // Kontext (dieses Konto hat keine Aktivitaeten, also "kein Lauf").
    globalThis.__garminRoh = async () => ({ userData: { vo2MaxRunning: 55, vo2MaxCycling: 55 } });
    const gleich = await executeLiveGarminTool("00000000-0000-4000-8000-0000000000ac", { category: "profile_settings" });
    assert.ok(gleich.includes("VO2max Lauf 55 (gleich wie Rad · kein Lauf aufgezeichnet)"), gleich);
  } finally {
    delete globalThis.__garminSitzung;
    delete globalThis.__garminRoh;
  }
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

test("Deploy-Tag: eine Stand-4-Zeile vom selben Tag setzt die Rad-Zahl NICHT wieder als Laufwert ein", async () => {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `vo2-${id}@test.invalid`, name: "VO2-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "radsport", level: "amateur" });
  const heute = todayIsoIn(zeitzoneOderZurich(null));
  const vorZweiStunden = new Date(Date.now() - 2 * 3600 * 1000);
  const altZeile = async (payload) => {
    await db.delete(garminMetrics).where(eq(garminMetrics.userId, id));
    await db.insert(garminMetrics).values({ userId: id, date: heute, payload, fetchedAt: vorZweiStunden });
  };
  const gespeichert = async () => (await db.select({ p: garminMetrics.payload }).from(garminMetrics).where(and(eq(garminMetrics.userId, id), eq(garminMetrics.date, heute))))[0]?.p;
  try {
    garmin({ socialProfile: { displayName: "noe" }, "trainingstatus/aggregated": statusNurRad(), "maxmet/daily": [] });

    // 1) Die Zeile von heute frueh, geschrieben vom ALTEN Code (Stand 4): die
    //    Rad-Zahl steht als Laufwert drin.
    await altZeile({ version: 4, date: heute, vo2maxRunning: 55.5, vo2maxCycling: null, readinessScore: 61, erfolgreich: ["Trainingsstatus"], fehlgeschlagen: [], leer: [] });
    const neu = await syncGarminSnapshot(id);
    assert.equal(neu?.vo2maxRunning, null, "nicht aus der Stand-4-Zeile verschmolzen");
    assert.equal(neu?.vo2maxCycling, 55.5);
    assert.equal((await gespeichert())?.vo2maxRunning, null, "auch in der Datenbank");

    // 2) Gegenstueck: eine Zeile im AKTUELLEN Stand wird weiter verschmolzen —
    //    sonst haette Schritt 1 nur bewiesen, dass gar nichts verschmilzt.
    const aktuell = (await gespeichert())?.version;
    assert.ok(typeof aktuell === "number" && aktuell > 4, `Stand hochgezaehlt (${aktuell})`);
    await altZeile({ version: aktuell, date: heute, vo2maxRunning: null, vo2maxCycling: 55.5, readinessScore: 61, erfolgreich: ["Trainingsstatus"], fehlgeschlagen: [], leer: [] });
    const weiter = await syncGarminSnapshot(id);
    assert.equal(weiter?.readinessScore, 61, "derselbe Stand: der Morgenwert bleibt");
  } finally {
    delete globalThis.__garminRohAny;
    await db.delete(users).where(eq(users.id, id));
  }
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
  const noe = { date: "2026-10-17", vo2maxRunning: 55.4, vo2maxCycling: 55.4, letzterLauf: "2026-08-23", erfolgreich: [], fehlgeschlagen: [], leer: [] };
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

test("Sync schreibt den letzten Lauf in den Schnappschuss — und der Hinweis kommt an", async () => {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `sync-${id}@test.invalid`, name: "Sync-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "radsport", level: "amateur" });
  await db.insert(activities).values({ userId: id, date: "2026-08-23", title: "Lauf", type: "running", source: "Garmin", durationMin: 40 });
  const gleich = statusNurRad();
  gleich.mostRecentVO2Max.generic = { calendarDate: "2026-10-13", vo2MaxPreciseValue: 55.5 };
  try {
    garmin({ socialProfile: { displayName: "noe" }, "trainingstatus/aggregated": gleich, "maxmet/daily": [] });
    const snap = await syncGarminSnapshot(id);
    assert.equal(snap?.letzterLauf, "2026-08-23");
    assert.equal(snap?.vo2maxRunning, 55.5);
    assert.equal(snap?.vo2maxCycling, 55.5);
    assert.ok(renderGarminSnapshot(snap).includes("VO2max Lauf 55.5 (gleich wie Rad · letzter Lauf 23.08.)"));

    // Derselbe Tag, der einzige Lauf ist weg (z.B. Strava getrennt): ein
    // ermitteltes "kein Lauf" gilt — verschmelze darf das Morgendatum nicht
    // wieder aufsetzen.
    await db.delete(activities).where(eq(activities.userId, id));
    await db.update(garminMetrics).set({ fetchedAt: new Date(Date.now() - 2 * 3600 * 1000) }).where(eq(garminMetrics.userId, id));
    const spaeter = await syncGarminSnapshot(id);
    assert.equal(spaeter?.letzterLauf, null, "nicht das alte 2026-08-23 aus der Morgenzeile");
    assert.ok(renderGarminSnapshot(spaeter).includes("(gleich wie Rad · kein Lauf aufgezeichnet)"));
  } finally {
    delete globalThis.__garminRohAny;
    await db.delete(users).where(eq(users.id, id));
  }
});

test("Garmin-Abgleich und Werkzeug in derselben Antwort: der Wert des Coachs bleibt (Sperre statt alter Kopie)", async () => {
  const { executePerformanceTool } = await import("../lib/performanceTool.ts");
  const id = randomUUID();
  await db.insert(users).values({ id, email: `abgleich-${id}@test.invalid`, name: "Abgleich-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "radsport", level: "amateur", performanceSettings: { ftpWatts: 240, __garmin: { ftpWatts: 240 } } });
  try {
    // Die Reihenfolge wird ERZWUNGEN, nicht dem Zufall ueberlassen: der Sync
    // hat das Profil schon gelesen, waehrend Garmin noch antwortet, schreibt
    // der Coach — genau das Fenster, in dem die alte Kopie den Wert verlor.
    let werkzeug = null;
    globalThis.__garminRohAny = async (_u, pfad) => {
      if (pfad.includes("socialProfile")) return { displayName: "abgleich" };
      if (pfad.includes("latestFunctionalThresholdPower")) {
        werkzeug = await executePerformanceTool(id, { ftpWatts: 260, lthrRide: 165, testProtokoll: "20min_rad", reasoning: "Rad-Test 260" });
        return { functionalThresholdPower: 245 };
      }
      return null;
    };
    await syncGarminSnapshot(id);
    assert.match(werkzeug ?? "", /FTP → 247W/, "das Werkzeug lief mitten im Abgleich");
    const s = (await db.select({ s: athleteProfiles.performanceSettings }).from(athleteProfiles).where(eq(athleteProfiles.userId, id)))[0]?.s;
    assert.equal(s?.ftpWatts, 247, "Garmins 245 ueberschreibt den Wert des Coachs nicht");
    // 165 × 0.95 (20-min-Test Rad gilt fuer den Puls genauso) = 157.
    assert.equal(s?.lthrRide, 157, "und der Schwellenpuls aus demselben Aufruf ist nicht weg");
    assert.equal(s?.__garmin?.ftpWatts, 245, "Garmins Wert ist vermerkt, damit der naechste Vergleich nicht blind ist");
  } finally {
    delete globalThis.__garminRohAny;
    await db.delete(users).where(eq(users.id, id));
  }
});
