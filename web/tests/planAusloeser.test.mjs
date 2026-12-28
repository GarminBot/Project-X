// Warum neu geplant wurde, in einem Satz (lib/planAusloeser.ts): kam eine feste Regel dazu, gegen die der
// alte Plan verstoesst, nennt die Nachricht sie. Am 28.12.2026 stand bei jemandem, der gerade kein Rad hatte,
// nur «etwa Ziel, Wochenstunden oder Trainingsphase». Beispiele erfunden, ohne Datenbank.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { GRUNDLAGE_GEAENDERT, grundMitRegel, mitAusloeser, neuaufbauVorgang } = await import("../lib/planAusloeser.ts");
const { planRefreshNeed } = await import("../lib/plan.ts");
const { planMeldungText } = await import("../lib/planMeldung.ts");

const HEUTE = "2027-02-02"; // Dienstag
const zeile = (date, title, sessionTyp, extra = {}) => ({ id: `${date}-${title}`, date, title, detail: "", sessionTyp, durationMin: 45, slot: "ganztags", outcome: null, ...extra });
const RAD = zeile("2027-02-04", "Rad: Schwellenintervalle", "schwelle");
const LAUF = zeile("2027-02-05", "Lockerer Lauf", "z1z2");
const KEIN_RAD = { id: "fenster-rad-bis-2027-02-07", art: "fenster", einheit: "rad", wann: [], ort: "in Portugal", ab: "2027-02-01", bis: "2027-02-07", am: "2027-02-01" };
const GEPLANT = new Date("2027-01-31T17:00:00Z"); // Sonntagabend
const grund = (o = {}, g = GRUNDLAGE_GEAENDERT) => grundMitRegel(g, { regeln: [KEIN_RAD], plan: [RAD, LAUF], geplantAm: GEPLANT, heute: HEUTE, ...o });

test("eine neue Regel, gegen die der alte Plan verstoesst, steht als Grund in der Nachricht", async () => {
  const profil = {
    coachIntroCompleted: true, planLastRegeneratedAt: GEPLANT, planLastAttemptAt: GEPLANT,
    trainingSkeleton: { festeRegeln: [KEIN_RAD] }, settingsChangedAt: new Date("2027-02-01T12:00:00Z"),
  };
  const need = planRefreshNeed(profil, "2027-02-14", HEUTE);
  assert.deepEqual([need.needed, need.athlet], [true, GRUNDLAGE_GEAENDERT]);
  const satz = grund({}, need.athlet);
  assert.equal(satz, "Neu gilt diese feste Regel: Keine Radfahrt (in Portugal, ab 2027-02-01 bis 2027-02-07). Darum habe ich neu geplant.");

  // Bis in die Nachricht: dort stehen die Tage kurz.
  const v = await mitAusloeser(satz, async () => neuaufbauVorgang("Planpflege", true));
  assert.deepEqual([v.grund, v.melden], [satz, true]);
  const neu = { ...RAD, id: "neu", title: "Lockerer Lauf mit Steigerungen", sessionTyp: "z1z2", durationMin: 40 };
  const text = planMeldungText([{ id: "1", grund: v.grund, art: "ersetzt", datum: RAD.date, slot: "ganztags", vorher: RAD, nachher: neu }], [neu, LAUF], HEUTE);
  assert.match(text, /^\*\*Dein Plan hat sich geändert\.\*\* Neu gilt diese feste Regel: Keine Radfahrt \(in Portugal, ab 01\.02\. bis 07\.02\.\)\. Darum habe ich neu geplant\.\n\n- Do 04\.02\.: «Lockerer Lauf mit Steigerungen» \(40 Min\) statt «Rad: Schwellenintervalle» \(45 Min\)\n/);
  assert.doesNotMatch(text, /\d{4}-\d{2}|Wochenstunden/);
});

test("ohne Verstoss im alten Plan, oder mit einer aelteren Regel, bleibt es beim allgemeinen Satz", () => {
  assert.equal(grund({ plan: [LAUF] }), GRUNDLAGE_GEAENDERT, "kein Rad im Plan: es war etwas anderes");
  assert.equal(grund({ plan: [zeile("2027-02-09", "Rad locker", "z1z2")] }), GRUNDLAGE_GEAENDERT, "nach der Reise");
  assert.equal(grund({ plan: [{ ...RAD, date: "2027-02-01" }] }), GRUNDLAGE_GEAENDERT, "vergangen");
  assert.equal(grund({ plan: [{ ...RAD, pinned: true }] }), GRUNDLAGE_GEAENDERT, "ein vereinbarter Tag bleibt auch mit der Regel stehen");
  assert.equal(grund({ regeln: [{ ...KEIN_RAD, am: "2027-01-30" }] }), GRUNDLAGE_GEAENDERT, "stand schon vor der letzten Planung da");
  assert.equal(grund({ regeln: [{ ...KEIN_RAD, am: undefined }] }), GRUNDLAGE_GEAENDERT, "ohne Datum weiss es niemand");
  assert.equal(grund({ regeln: [{ ...KEIN_RAD, ausgesetzt: "2027-02-02" }] }), GRUNDLAGE_GEAENDERT, "ausgesetzt");
  for (const leer of [null, undefined, []]) assert.equal(grund({ regeln: leer }), GRUNDLAGE_GEAENDERT);
});

test("am Tag der letzten Planung gesagt zaehlt als neu, und ohne fruehere Planung jede", () => {
  assert.match(grund({ regeln: [{ ...KEIN_RAD, am: "2027-01-31" }] }), /^Neu gilt diese feste Regel: Keine Radfahrt/);
  assert.match(grund({ geplantAm: null, regeln: [{ ...KEIN_RAD, am: "2027-01-10" }] }), /^Neu gilt diese feste Regel: Keine Radfahrt/);
});

test("jeder andere Anlass behaelt seinen Satz", () => {
  assert.equal(grund({}, "Deine Pause ist vorbei, darum habe ich neu geplant."), "Deine Pause ist vorbei, darum habe ich neu geplant.");
  assert.equal(grundMitRegel(undefined, { regeln: [KEIN_RAD], plan: [RAD], geplantAm: GEPLANT, heute: HEUTE }), undefined);
});

test("bei mehreren neuen Regeln steht eine als Beispiel da, und nie ein abgeschnittener Satz", () => {
  const ohne = { id: "ohne-hochsprung", art: "ohne", begriffe: ["schwellenintervalle"], am: "2027-02-01" };
  assert.equal(grund({ regeln: [KEIN_RAD, ohne] }), "Neu gelten feste Regeln, etwa: Keine Radfahrt (in Portugal, ab 2027-02-01 bis 2027-02-07). Darum habe ich neu geplant.");
  // Zwei Einheiten gegen dieselbe Regel sind eine Regel.
  assert.match(grund({ plan: [RAD, { ...RAD, id: "x", date: "2027-02-06" }] }), /^Neu gilt diese feste Regel:/);
  const lang = { ...ohne, begriffe: ["schwellenintervalle", ...Array.from({ length: 7 }, (_, i) => `${"wort".repeat(10)}${i}`)] };
  assert.equal(grund({ regeln: [lang] }), GRUNDLAGE_GEAENDERT);
});

test("der Planlauf gibt den Satz mit der Regel weiter", () => {
  const route = readFileSync(new URL("../app/api/cron/plan-review/route.ts", import.meta.url), "utf8");
  assert.match(route, /const grund = grundMitRegel\(need\.athlet, \{\s*regeln: planProfil\.trainingSkeleton\?\.festeRegeln,\s*plan: sicht\.plan,\s*geplantAm: planProfil\.planLastRegeneratedAt,\s*heute,\s*\}\);\s*const result = await mitAusloeser\(grund,/);
});
