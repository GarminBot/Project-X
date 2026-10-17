// Ein Rad-Test landet nie im Lauf-Feld (17.10.2026).
//
// Der Vorfall (15.10.2026, Produktion): ein Athlet, der praktisch nie laeuft,
// meldete nach einem 20-Minuten-RAD-Test 223 W. Das Modell rief
// update_performance_settings mit `strydCpWatts: 223` und
// `testProtokoll: "20min_rad"` — die Rad-Umrechnung griff, und 212 W standen
// als Lauf-Critical-Power da (Feld "Stryd CP · Laufen" auf /analytics). Danach
// galt er als Laeufer mit Laufleistungsmesser. Dazu stand im Gedaechtnis
// "Anpassung der Leistungsschwellen: … 223 roh → 212", auch fuer Aufrufe,
// die nichts gespeichert hatten.
//
// Was hier festgehalten wird:
//  1. die Regel (protokollWiderspruch, lib/thresholds.ts) fuer jede
//     Kombination aus Protokoll und Feld;
//  2. das ganze Werkzeug gegen die lokale Datenbank: was gespeichert wird, was
//     der Coach zurueckbekommt, was im Gedaechtnis landet.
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

// Alle Importe VOR dem ersten test().
const { protokollWiderspruch, FELD_SPORT, TEST_PROTOKOLLE, SCHWELLEN_GRENZEN } = await import("../lib/thresholds.ts");
const { executePerformanceTool, PERFORMANCE_TOOL } = await import("../lib/performanceTool.ts");
const { aendereLeistungsschwellen } = await import("../lib/repo.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, memoryEntries, activities } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");

test("jedes Schwellenfeld hat eine Sportart, jedes Protokoll eine Angabe", () => {
  assert.deepEqual(Object.keys(FELD_SPORT).sort(), Object.keys(SCHWELLEN_GRENZEN).sort(), "ein neues Feld braucht eine Sportart");
  for (const [name, p] of Object.entries(TEST_PROTOKOLLE)) {
    assert.ok(p.sport === null || p.sport === "rad" || p.sport === "lauf", `${name}: sport fehlt oder unbekannt`);
  }
  // Das Werkzeug bietet genau die Protokolle an, die die Regel kennt.
  assert.deepEqual([...PERFORMANCE_TOOL.input_schema.properties.testProtokoll.enum].sort(), Object.keys(TEST_PROTOKOLLE).sort());
});

test("protokollWiderspruch: der Vorfall und jede andere Kombination", () => {
  // Der Vorfall.
  const vorfall = protokollWiderspruch("strydCpWatts", "20min_rad");
  assert.ok(vorfall, "Rad-Test im Lauf-Feld muss widersprechen");
  assert.match(vorfall, /ftpWatts/, "der Satz nennt das richtige Feld");

  const rad = ["ftpWatts", "lthrRide"];
  const lauf = ["strydCpWatts", "lthrRun", "thresholdPaceMinPerKm"];
  for (const feld of rad) {
    assert.equal(protokollWiderspruch(feld, "20min_rad"), null, `${feld} + 20min_rad passt`);
    assert.ok(protokollWiderspruch(feld, "20min_lauf"), `${feld} + 20min_lauf widerspricht`);
    assert.ok(protokollWiderspruch(feld, "30min_lauf_letzte20"), `${feld} + 30min_lauf_letzte20 widerspricht`);
  }
  for (const feld of lauf) {
    assert.ok(protokollWiderspruch(feld, "20min_rad"), `${feld} + 20min_rad widerspricht`);
    assert.equal(protokollWiderspruch(feld, "20min_lauf"), null, `${feld} + 20min_lauf passt`);
    assert.equal(protokollWiderspruch(feld, "30min_lauf_letzte20"), null, `${feld} + 30min_lauf_letzte20 passt`);
  }
  // Rampe, Laktattest, keine Angabe: offen — die gibt es auf Rad und Laufband.
  for (const feld of [...rad, ...lauf]) {
    for (const p of ["rampentest", "laktat_stufentest", "unbekannt", undefined]) {
      assert.equal(protokollWiderspruch(feld, p), null, `${feld} + ${p} bleibt offen`);
    }
  }
});

async function konto(settings) {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `riegel-${id}@test.invalid`, name: "Riegel-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "radsport", level: "amateur", performanceSettings: settings });
  return id;
}
const stand = async (id) => (await db.select({ s: athleteProfiles.performanceSettings }).from(athleteProfiles).where(eq(athleteProfiles.userId, id)))[0]?.s;
const gedaechtnis = async (id) => (await db.select({ c: memoryEntries.content }).from(memoryEntries).where(eq(memoryEntries.userId, id))).map((r) => r.c);
const weg = (id) => db.delete(users).where(eq(users.id, id));

test("Werkzeug: der Vorfall wird abgelehnt — nichts gespeichert, nichts ins Gedaechtnis, der Coach erfaehrt warum", async () => {
  const id = await konto({ ftpWatts: 219, lthrRide: 163 });
  try {
    const antwort = await executePerformanceTool(id, {
      strydCpWatts: 223,
      testProtokoll: "20min_rad",
      reasoning: "Feldtest 20 Min am 15.10.2026 (Indoor): Rohwert 223 W.",
    });
    assert.match(antwort, /^Nichts geaendert\./);
    assert.match(antwort, /Testprotokoll und Feld nicht zusammenpassen/);
    assert.match(antwort, /strydCpWatts/);
    assert.match(antwort, /ftpWatts/, "der Coach erfaehrt, wohin ein Rad-Test gehoert");
    const s = await stand(id);
    assert.equal(s?.strydCpWatts, undefined, "kein Stryd CP gespeichert");
    assert.equal(s?.ftpWatts, 219, "die FTP bleibt unberuehrt");
    assert.deepEqual(await gedaechtnis(id), [], "ein abgelehnter Aufruf hinterlaesst keinen Eintrag");
  } finally {
    await weg(id);
  }
});

test("Werkzeug: derselbe Test im richtigen Feld wird umgerechnet und gespeichert", async () => {
  const id = await konto({ ftpWatts: 219 });
  try {
    const antwort = await executePerformanceTool(id, { ftpWatts: 223, testProtokoll: "20min_rad", reasoning: "Feldtest 20 Min Rad, Rohwert 223 W." });
    assert.match(antwort, /FTP → 212W/);
    assert.doesNotMatch(antwort, /NICHT uebernommen/);
    assert.equal((await stand(id))?.ftpWatts, 212);
    assert.deepEqual(await gedaechtnis(id), ["Anpassung der Leistungsschwellen: Feldtest 20 Min Rad, Rohwert 223 W."]);
  } finally {
    await weg(id);
  }
});

test("Werkzeug: gemischter Aufruf — das passende Feld gilt, das andere nicht, und das Gedaechtnis sagt es", async () => {
  const id = await konto({ ftpWatts: 219 });
  try {
    const antwort = await executePerformanceTool(id, {
      ftpWatts: 234,
      strydCpWatts: 223,
      testProtokoll: "20min_rad",
      reasoning: "Feldtest 20 Min, 234 W Durchschnitt.",
    });
    assert.match(antwort, /^Leistungsschwellen aktualisiert: FTP → 222W/);
    assert.match(antwort, /NICHT uebernommen, weil Testprotokoll und Feld nicht zusammenpassen/);
    const s = await stand(id);
    assert.equal(s?.ftpWatts, 222);
    assert.equal(s?.strydCpWatts, undefined);
    assert.deepEqual(await gedaechtnis(id), ["Anpassung der Leistungsschwellen (nicht übernommen: strydCpWatts): Feldtest 20 Min, 234 W Durchschnitt."]);
  } finally {
    await weg(id);
  }
});

test("Werkzeug: ein echter Lauftest fuer die Laufleistung geht durch (Gegenstueck)", async () => {
  const id = await konto({});
  try {
    const antwort = await executePerformanceTool(id, { strydCpWatts: 300, testProtokoll: "20min_lauf", reasoning: "Stryd 20-min-Test, 300 W." });
    assert.match(antwort, /Stryd CP → 294W/);
    assert.equal((await stand(id))?.strydCpWatts, 294);
  } finally {
    await weg(id);
  }
});

test("Werkzeug: Lauf-Protokoll fuer die Rad-FTP und Rad-Protokoll fuer die Schwellenpace werden abgelehnt", async () => {
  const id = await konto({ ftpWatts: 219 });
  try {
    const a = await executePerformanceTool(id, { ftpWatts: 250, testProtokoll: "20min_lauf", reasoning: "x" });
    assert.match(a, /Nichts geaendert\..*ftpWatts ist ein Radwert/);
    const b = await executePerformanceTool(id, { thresholdPaceMinPerKm: "4:30", testProtokoll: "20min_rad", reasoning: "y" });
    assert.match(b, /Nichts geaendert\..*thresholdPaceMinPerKm ist ein Laufwert/);
    const s = await stand(id);
    assert.equal(s?.ftpWatts, 219);
    assert.equal(s?.thresholdPaceMinPerKm, undefined);
    assert.deepEqual(await gedaechtnis(id), []);
  } finally {
    await weg(id);
  }
});

test("Werkzeug: ein unplausibler Wert hinterlaesst ebenfalls keinen Gedaechtnis-Eintrag", async () => {
  const id = await konto({ ftpWatts: 219 });
  try {
    const antwort = await executePerformanceTool(id, { ftpWatts: 2600, reasoning: "Tippfehler" });
    assert.match(antwort, /ausserhalb des physiologisch Moeglichen/);
    assert.deepEqual(await gedaechtnis(id), []);
    assert.equal((await stand(id))?.ftpWatts, 219);
  } finally {
    await weg(id);
  }
});

test("die Beschreibung im Werkzeug sagt es auch dem Modell", () => {
  const d = PERFORMANCE_TOOL.input_schema.properties.strydCpWatts.description;
  assert.match(d, /NUR LAUFEN/);
  assert.match(d, /ftpWatts/);
});

test("Werkzeug: Stryd-CP per Rampentest oder ohne Protokoll — beim Radfahrer abgelehnt, beim Laeufer und mit Stryd-Daten erlaubt", async () => {
  const rad = await konto({ ftpWatts: 219 });
  const laeufer = randomUUID();
  await db.insert(users).values({ id: laeufer, email: `riegel-${laeufer}@test.invalid`, name: "Riegel-Laeufer" });
  await db.insert(athleteProfiles).values({ userId: laeufer, sport: "laufsport", level: "amateur", performanceSettings: {} });
  const radMitStryd = await konto({});
  await db.insert(activities).values({ userId: radMitStryd, date: "2026-10-01", title: "Lauf mit Stryd", type: "running", source: "Garmin", durationMin: 45, avgWatts: 280 });
  try {
    // Der Vorfall in seiner zweiten Form: Zwift-Rampe, falsches Feld.
    const a = await executePerformanceTool(rad, { strydCpWatts: 250, testProtokoll: "rampentest", reasoning: "Rampentest 250 W" });
    assert.match(a, /Nichts geaendert\..*strydCpWatts — kein Laufleistungsmesser belegt/);
    // Der Grund ist der fehlende Beleg, nicht das Protokoll — und das Modell
    // soll es nicht mit einem erfundenen Lauf-Protokoll erneut versuchen.
    assert.doesNotMatch(a, /Testprotokoll und Feld nicht zusammenpassen/);
    assert.match(a, /NICHT mit einem anderen Protokoll erneut/);
    assert.match(a, /\/analytics/);
    const b = await executePerformanceTool(rad, { strydCpWatts: 250, reasoning: "Stryd 250" });
    assert.match(b, /Nichts geaendert\..*strydCpWatts — kein Laufleistungsmesser belegt/);
    assert.equal((await stand(rad))?.strydCpWatts, undefined);
    assert.deepEqual(await gedaechtnis(rad), []);

    const c = await executePerformanceTool(laeufer, { strydCpWatts: 300, testProtokoll: "rampentest", reasoning: "Stryd-Rampe" });
    assert.match(c, /Stryd CP → 300W/, "Laeufer laut Profil: erlaubt");
    const d = await executePerformanceTool(radMitStryd, { strydCpWatts: 290, reasoning: "Stryd sagt 290" });
    assert.match(d, /Stryd CP → 290W/, "ein Lauf mit Watt ist aufgezeichnet: erlaubt");
  } finally {
    await weg(rad);
    await weg(laeufer);
    await weg(radMitStryd);
  }
});

test("Werkzeug: zwei Aufrufe in derselben Antwort (parallel) — beide Werte bleiben", async () => {
  const id = await konto({ ftpWatts: 219, lthrRide: 163 });
  try {
    // So ruft der Coach einen Rad- UND einen Lauftest seit dem Riegel auf:
    // zwei Werkzeugaufrufe, die die Chat-Schleife mit Promise.all ausfuehrt.
    const [a, b] = await Promise.all([
      executePerformanceTool(id, { ftpWatts: 250, testProtokoll: "20min_rad", reasoning: "Rad-Test 250" }),
      executePerformanceTool(id, { thresholdPaceMinPerKm: "4:20", testProtokoll: "20min_lauf", reasoning: "Lauf-Test 4:20" }),
    ]);
    assert.match(a, /FTP → 238W/);
    assert.match(b, /Schwellenpace/);
    const s = await stand(id);
    assert.equal(s?.ftpWatts, 238, "der Rad-Test ist nicht vom Lauf-Test ueberschrieben");
    assert.ok(typeof s?.thresholdPaceMinPerKm === "number", "der Lauf-Test ist nicht vom Rad-Test ueberschrieben");
    assert.equal(s?.lthrRide, 163, "Unbeteiligtes bleibt");
  } finally {
    await weg(id);
  }
});

test("aendereLeistungsschwellen: zwei gleichzeitige Aenderungen sehen einander (Zeilensperre)", async () => {
  const id = await konto({ ftpWatts: 200 });
  try {
    await Promise.all([
      aendereLeistungsschwellen(id, (alt) => ({ ...alt, lthrRun: 170 })),
      aendereLeistungsschwellen(id, (alt) => ({ ...alt, lthrRide: 160 })),
      aendereLeistungsschwellen(id, (alt) => ({ ...alt, strydCpWatts: 280 })),
    ]);
    const s = await stand(id);
    assert.deepEqual([s?.ftpWatts, s?.lthrRun, s?.lthrRide, s?.strydCpWatts], [200, 170, 160, 280]);
    assert.equal(await aendereLeistungsschwellen(randomUUID(), (alt) => ({ ...alt })), null, "ohne Profil: null");
  } finally {
    await weg(id);
  }
});

test("Werkzeug: auch ein unplausibler Wert steht im Vermerk, und der Vermerk steht vorn", async () => {
  const id = await konto({ ftpWatts: 219 });
  try {
    const lang = "x".repeat(800);
    await executePerformanceTool(id, { ftpWatts: 234, lthrRide: 500, testProtokoll: "20min_rad", reasoning: lang });
    const [eintrag] = await gedaechtnis(id);
    assert.ok(eintrag.startsWith("Anpassung der Leistungsschwellen (nicht übernommen: lthrRide): "), eintrag.slice(0, 80));
    assert.equal((await stand(id))?.ftpWatts, 222);
  } finally {
    await weg(id);
  }
});

test("der Gedaechtnis-Eintrag kommt erst nach dem Speichern", () => {
  const s = readFileSync(new URL("../lib/performanceTool.ts", import.meta.url), "utf8");
  const speichern = s.indexOf("await aendereLeistungsschwellen(");
  const eintrag = s.indexOf("await addMemoryEntry(");
  assert.ok(speichern > 0 && eintrag > 0, "Anker fehlen");
  assert.ok(eintrag > speichern, "der Eintrag steht wieder vor dem Speichern");
  assert.equal(s.split("addMemoryEntry(").length - 1, 1, "genau ein Gedaechtnis-Eintrag im Werkzeug");
});
