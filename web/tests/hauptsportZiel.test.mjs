// Ziel und Rennkalender in der Hauptsportart ohne Ausdauerkern (lib/hauptsportZiel.ts, Fynns Delta
// vom 14.11.2026): ein MX-Konto hatte als einziges Ziel einen FTP-Wert, ohne Rennserie.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hauptsportZielBlock, hauptsportZielLage } from "../lib/hauptsportZiel.ts";
import { coachSystemPrompt } from "../lib/coach.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const HEUTE = "2026-11-23";
const lage = (o) => hauptsportZielLage({ heute: HEUTE, races: [], ...o });

test("Nur MX, Fussball und Hyrox", () => {
  for (const s of ["laufsport", "radsport", "triathlon", "fitness", "ski", null]) assert.equal(lage({ sport: s, goal: "" }), null, String(s));
});

test("Ein Ziel nur im Support zaehlt nicht; eines in der Hauptsportart schon", () => {
  assert.equal(lage({ sport: "mx", goal: "FTP auf 280 W steigern" }).zielInHauptsport, false);
  assert.equal(lage({ sport: "mx", goal: "Top 10 in der Schweizer Meisterschaft" }).zielInHauptsport, true);
  assert.equal(lage({ sport: "mx", goal: "Schnellere Rundenzeiten im zweiten Moto" }).zielInHauptsport, true);
  assert.equal(lage({ sport: "fussball", goal: "Fitter für die Rückrunde, Stammplatz" }).zielInHauptsport, true);
  assert.equal(lage({ sport: "fussball", goal: "10 km unter 45 Min" }).zielInHauptsport, false);
  assert.equal(lage({ sport: "hyrox", goal: "Hyrox unter 1:20" }).zielInHauptsport, true);
  assert.equal(lage({ sport: "hyrox", goal: "" }).zielInHauptsport, false);
});

test("Der Rennkalender gilt nur bei MX: ein kommendes MX-Rennen oder eine Rennserie", () => {
  assert.equal(lage({ sport: "mx", goal: "x" }).kalender, false);
  assert.equal(lage({ sport: "mx", goal: "x", races: [{ date: "2026-12-05", kind: "wettkampf", sport: "mx" }] }).kalender, true);
  assert.equal(lage({ sport: "mx", goal: "x", races: [{ date: "2026-11-01", kind: "wettkampf", sport: "mx" }] }).kalender, false, "vergangen");
  assert.equal(lage({ sport: "mx", goal: "x", races: [{ date: "2026-12-05", kind: "wettkampf", sport: "laufsport" }] }).kalender, false, "ein Laufwettkampf ist kein MX-Rennen");
  assert.equal(lage({ sport: "mx", goal: "x", races: [{ date: "2026-12-05", kind: "pflichttermin", sport: "mx" }] }).kalender, false, "ein Pflichttermin ist kein Rennen");
  assert.equal(lage({ sport: "mx", goal: "x", serien: [{ bis: "2027-09-01" }] }).kalender, true);
  assert.equal(lage({ sport: "fussball", goal: "x" }).kalender, null);
});

test("Der Block: nur, wenn etwas fehlt — mit der Kennzahl der Sportart", () => {
  const b = hauptsportZielBlock(lage({ sport: "mx", goal: "FTP auf 280 W steigern" }));
  assert.match(b, /^## Ziel in der Hauptsportart\nSein Ziel nennt Motocross nicht\./);
  assert.match(b, /eine Rundenzeit auf seiner Strecke/);
  assert.match(b, /Ein Ziel auf dem Rad oder beim Laufen darf bleiben, aber nie als einziges\./);
  assert.match(b, /Frag nach seiner Rennserie und seinem wichtigsten Rennen \(A-Rennen\), bevor du Phasen ableitest/);
  assert.match(b, /Frag einmal, nicht in jeder Antwort\.$/);
  assert.equal(hauptsportZielBlock(lage({ sport: "mx", goal: "Top 10 Meisterschaft", serien: [{ bis: "2027-09-01" }] })), "");
  assert.match(hauptsportZielBlock(lage({ sport: "fussball", goal: "" })), /wiederholte Sprintzeit/);
  assert.equal(hauptsportZielBlock(null), "");
});

test("Verdrahtung: voller Kontext, mit den Rennserien; die Kennzahl-Regel im System-Prompt", () => {
  const coach = lies("../lib/coach.ts");
  assert.match(coach, /if \(compact\) return "";\n\s*const block = hauptsportZielBlock\(hauptsportZielLage\(\{ sport: profile\.sport, goal: profile\.goal, heute: today, races, serien: params\.rennserien \}\)\);/);
  assert.match(coachSystemPrompt, /KENNZAHLEN EINER EINHEIT \(Ø-Puls, Belastung, Dauer, Distanz, Tempo\) nennst du genau so, wie sie im Kontext stehen: es sind dieselben Werte, die er in der App sieht\./);
  assert.match(coachSystemPrompt, /Einen Teilwert \(etwa den Puls ohne das Einlaufen, aus den Runden\) nennst du nur als solchen/);
});
