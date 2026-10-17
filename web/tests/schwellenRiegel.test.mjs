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
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, memoryEntries } = await import("../db/schema.ts");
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
    assert.deepEqual(await gedaechtnis(id), ["Anpassung der Leistungsschwellen: Feldtest 20 Min, 234 W Durchschnitt. (nicht übernommen: strydCpWatts)"]);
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
