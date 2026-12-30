// Eine Werkzeug-Eingabe, die eine Liste sein soll, aber keine ist.
//
// 30.10.2026, 20:10 UTC, Web-Chat (GLM-5.3 Flash, Nachricht mit Bild):
// "dispatchCoachTool: unerwarteter Fehler bei edit_planned_workouts …
// TypeError: s is not iterable". `input.operations ?? []` liess eine einzelne
// Operation als Objekt durch, und `for … of` warf. Dasselbe Muster stand im
// Essens-Werkzeug, und die Reichweiten-Pruefung der ungefragten Nachrichten
// liess eine solche Operation still fallen, statt sie zu pruefen.
import { test, after } from "node:test";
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
  throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
}

const { leereListe, listeAusEingabe, nurProbe } = await import("../lib/werkzeugListe.ts");
const { begrenzeProaktivePlanAenderung } = await import("../lib/massnahmeHorizont.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, plannedWorkouts } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const { executePlanEditTool } = await import("../lib/planEditTool.ts");
const { executeMealTool } = await import("../lib/mealTool.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = todayIsoZurich();
const MORGEN = shiftIsoDate(HEUTE, 1);
const UEBERMORGEN = shiftIsoDate(HEUTE, 2);

const konten = [];
after(async () => {
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

async function testkonto() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `werkzeugliste-${id}@test.invalid`, name: "Werkzeugliste-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
  return id;
}
const zeilen = (id, datum) =>
  db.select().from(plannedWorkouts).where(and(eq(plannedWorkouts.userId, id), eq(plannedWorkouts.date, datum)));

test("listeAusEingabe: eine Liste bleibt, ein Objekt wird eine Liste, der Rest faellt weg", () => {
  const op = { action: "set", date: MORGEN };
  assert.deepEqual(listeAusEingabe([op]), [op]);
  assert.deepEqual(listeAusEingabe(op), [op], "ein einzelnes Objekt (30.10.)");
  assert.deepEqual(listeAusEingabe(JSON.stringify([op])), [op], "eine Liste als JSON-Text");
  assert.deepEqual(listeAusEingabe(JSON.stringify(op)), [op], "ein Objekt als JSON-Text");
  assert.deepEqual(listeAusEingabe([op, null, "x", 3, [op]]), [op], "null, Text, Zahl und Unterlisten sind keine Operation");
  for (const leer of [undefined, null, 3, true, "verschieb den Lauf", ""]) {
    assert.deepEqual(listeAusEingabe(leer), [], JSON.stringify(leer));
  }
});

test("Eine leere Liste ist eine Frage, eine unlesbare nicht: nur die leere rechnet, ohne zu schreiben (29.12.2026)", () => {
  for (const leer of [[], "[]", " [ ] "]) assert.deepEqual([leereListe(leer), nurProbe({ operations: leer })], [true, true], JSON.stringify(leer));
  for (const nicht of [undefined, null, "", "verschieb den Lauf", ["x"], [{ action: "clear", date: MORGEN }], {}, 3]) assert.deepEqual([leereListe(nicht), nurProbe({ operations: nicht })], [false, false], JSON.stringify(nicht));
  assert.equal(nurProbe({ operations: [{ action: "clear", date: MORGEN }], nurPruefen: true }), true);
  assert.equal(nurProbe(null), false);
});

test("Plan-Werkzeug: eine einzelne Operation als Objekt wird ausgefuehrt, statt zu werfen", async () => {
  const id = await testkonto();
  const ergebnis = await executePlanEditTool(id, {
    operations: { action: "set", date: MORGEN, title: "Lockerer Lauf", detail: "40 Min locker", durationMin: 40, sessionTyp: "z1z2" },
  });
  assert.doesNotMatch(ergebnis, /Keine Operationen/, ergebnis);
  const z = await zeilen(id, MORGEN);
  assert.equal(z.length, 1, ergebnis);
  assert.equal(z[0].title, "Lockerer Lauf");
});

test("Plan-Werkzeug: eine Liste als JSON-Text wird ausgefuehrt", async () => {
  const id = await testkonto();
  const ergebnis = await executePlanEditTool(id, {
    operations: JSON.stringify([{ action: "set", date: UEBERMORGEN, title: "Kraft", detail: "45 Min Athletik", durationMin: 45, sessionTyp: "kraft" }]),
  });
  const z = await zeilen(id, UEBERMORGEN);
  assert.equal(z.length, 1, ergebnis);
  assert.equal(z[0].title, "Kraft");
});

test("Essens-Werkzeug: eine einzelne Operation als Objekt wird gelesen, statt zu werfen", async () => {
  const id = await testkonto();
  const ergebnis = await executeMealTool(id, { operations: { action: "delete" } });
  assert.match(ergebnis, /'delete' ohne id übersprungen/, ergebnis);
});

test("Reichweite der ungefragten Nachricht: eine einzelne Operation wird geprueft, nicht still verworfen", () => {
  const weit = shiftIsoDate(HEUTE, 14);
  const fern = begrenzeProaktivePlanAenderung({ operations: { action: "set", date: weit, title: "Lockerer Lauf statt Schwelle" } }, HEUTE);
  assert.equal(fern.input.operations.length, 0);
  assert.ok(fern.abgelehnt.some((s) => s.startsWith(`${weit}: NICHT geaendert`)), fern.abgelehnt.join(" | "));

  const nah = begrenzeProaktivePlanAenderung({ operations: { action: "set", date: MORGEN, title: "Lockerer Lauf", vereinbart: true } }, HEUTE);
  assert.equal(nah.input.operations.length, 1);
  // Ausdruecklich false statt weggelassen (11.11.2026): 'move' und 'clear' pinnen ohne Angabe,
  // weil dort sonst der Athlet die Aenderung gewollt hat — hier hat er nichts gesagt.
  assert.equal(nah.input.operations[0].vereinbart, false, "auch die einzelne Operation wird nie gepinnt");
});
