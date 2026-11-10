// R-82 — Arm-Pump-Praevention (Abschnitt 16.4.10): lib/armPump.ts, der
// Kraft-Satz fuer MX, Muster A und das Limiter-Profil, Check 12 in
// lib/planSanity.ts und die Verdrahtung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { frameworkSection } from "../lib/frameworkDoc.ts";
import { pruefePlan } from "../lib/planSanity.ts";
import { KRAFT_SOLL, ausnahme, wochen } from "./wochenHelfer.mjs";
import { kraftSatz } from "../lib/kraftphase.ts";
import { erkenneMuster } from "../lib/mxMessung.ts";
import { limiterProfil } from "../lib/mxLimiter.ts";
import {
  ARM_PUMP_BAUSTEINE,
  ARM_PUMP_SATZ,
  armPumpBlock,
  gripDecayTrend,
  istArmPumpBaustein,
} from "../lib/armPump.ts";

const strich = (s) => s.replace(/[–—]/g, "-").replace(/×/g, "x").replace(/\s+/g, "");

test("die vier Bausteine tragen die Dosierung aus 16.4.10", () => {
  const doc = strich(frameworkSection(16)?.inhalt ?? "");
  const abschnitt = doc.slice(doc.indexOf("###16.4.10"), doc.indexOf("###16.5"));
  assert.ok(abschnitt.length > 500, "16.4.10 nicht gefunden — sonst prueft der Rest nichts");
  assert.equal(ARM_PUMP_BAUSTEINE.length, 4);
  for (const b of ARM_PUMP_BAUSTEINE) {
    assert.ok(abschnitt.includes(strich(b.dosierung).replace("Saetze", "Sätze")), `${b.name}: Dosierung "${b.dosierung}" fehlt in 16.4.10`);
  }
  for (const wort of ["Farmers Hold", "Dead Hang", "Reverse Curls", "Gripper", "Face Pulls", "Y-T-W"]) {
    assert.ok(ARM_PUMP_BAUSTEINE.some((b) => b.uebungen.includes(wort)), `${wort} fehlt im Code`);
    assert.ok(abschnitt.includes(strich(wort)), `${wort} fehlt in 16.4.10`);
  }
});

// ── Wirkungspruefung ───────────────────────────────────────────────────────

const m = (date, decayPct) => ({ date, decayPct });

test("Grip-Decay-Trend: vier Wochen gegen die vier davor, mindestens zwei Messungen je Fenster", () => {
  const heute = "2030-03-01";
  const sinkt = gripDecayTrend([m("2030-01-10", 22), m("2030-01-20", 20), m("2030-02-10", 15), m("2030-02-25", 13)], heute);
  assert.deepEqual([sinkt.vorher, sinkt.jetzt, sinkt.sinkt], [21, 14, true]);
  assert.match(sinkt.text, /er sinkt, das Protokoll weiterfuehren/);
  const nicht = gripDecayTrend([m("2030-01-10", 15), m("2030-01-20", 14), m("2030-02-10", 16), m("2030-02-25", 15)], heute);
  assert.equal(nicht.sinkt, false);
  assert.match(nicht.text, /er sinkt NICHT\. Das Protokoll anpassen statt stur fortsetzen/);
  assert.match(nicht.text, /ob die Motos vergleichbar waren/);
  // Zu wenig Messungen: keine Aussage statt einer erfundenen.
  assert.equal(gripDecayTrend([m("2030-01-10", 22), m("2030-02-10", 15), m("2030-02-25", 13)], heute), null);
  assert.equal(gripDecayTrend([], heute), null);
  // Aelter als acht Wochen zaehlt nicht.
  assert.equal(gripDecayTrend([m("2029-12-01", 30), m("2029-12-02", 30), m("2030-02-10", 15), m("2030-02-25", 13)], heute), null);
});

test("der Planungsblock nennt alle vier Bausteine und die Wirkung", () => {
  const ohne = armPumpBlock(null);
  assert.match(ohne, /^## Arm-Pump-Protokoll \(R-82, 16\.4\.10\)/);
  for (const b of ARM_PUMP_BAUSTEINE) assert.ok(ohne.includes(`- ${b.name}: `), `${b.name} fehlt`);
  assert.match(ohne, /ersetzt keine Moto/);
  assert.match(ohne, /noch keine Griffkraft-Messungen/);
  const mit = armPumpBlock(gripDecayTrend([m("2030-01-10", 15), m("2030-01-20", 14), m("2030-02-10", 16), m("2030-02-25", 15)], "2030-03-01"));
  assert.match(mit, /Wirkung: Griffkraftverlust .* er sinkt NICHT/);
});

test("Erkennung des Bausteins im Plantext", () => {
  for (const ja of ["Farmers Hold 3x40 s", "Dead Hang 2x max", "Face Pulls 3x12", "Griffkraft-Ausdauer mit Gripper", "Y-T-W am Band", "Arm-Pump-Block 12 Min", "Unterarm exzentrisch"]) {
    assert.equal(istArmPumpBaustein(ja), true, ja);
  }
  for (const nein of ["Kniebeuge 3x5, Kreuzheben 3x5", "Nordic Hamstring Curls 3x6", "Rumpf und Hueftstabilitaet"]) {
    assert.equal(istArmPumpBaustein(nein), false, nein);
  }
});

// ── Kraft-Satz, Muster A, Limiter ──────────────────────────────────────────

const LAGE = { phase: "maximalkraft", parameter: "2x/Woche 3-6 Wdh.", grund: "Aufbau" };

test("der Kraft-Satz fuehrt das Protokoll fuer MX — und nur fuer MX", () => {
  assert.ok(kraftSatz({ sport: "mx", level: "amateur", lage: LAGE, maximalkraftSlot: false, alter: 30 }).includes(ARM_PUMP_SATZ));
  assert.ok(!kraftSatz({ sport: "laufsport", level: "amateur", lage: LAGE, maximalkraftSlot: true, alter: 30 }).includes("Arm-Pump"));
  assert.match(ARM_PUMP_SATZ, /Keine generischen Off-Bike-Neuro-Tools/);
});

test("Muster A und die schwache MX-Muskulatur nennen das Protokoll als die lokale Haltearbeit", () => {
  const a = erkenneMuster({ lapDecayPct: 8, gripDecayPct: 20, pulsDriftBpm: 2 });
  assert.equal(a.muster, "lokal");
  assert.match(a.text, /MX10 plus lokale Haltearbeit \(Arm-Pump-Protokoll im Kraft-Slot, R-82\)/);
  const profil = limiterProfil({
    readiness: [7, 7, 7, 7, 7],
    cardio: [1, 1, 1, 1, 1],
    kraft: [2, 2, 2, 2, 2],
    mxMuskulatur: [95, 90, 85, 80, 70],
    mxLeistung: [3, 3, 3, 3, 3],
    mxKontrolle: [2, 2, 2, 2, 2],
  });
  assert.equal(profil.schwaechste?.id, "mx-muskulatur", "die Testreihe muss die Muskulatur zur schwaechsten machen");
  assert.match(profil.text, /Arm-Pump-Protokoll 2x\/Woche/);
});

// ── Check 12 ───────────────────────────────────────────────────────────────

const OHNE_HISTORIE = {
  tage: 0,
  einheiten: 0,
  minutenProWoche: 0,
  laengsteEinheitMin: 0,
  gruppen: [],
  hardware: { radPowermeter: false, laufLeistung: false },
};
const kraft = (date, detail) => ({ date, title: "Kraft", detail, durationMin: 45, sessionTyp: "kraft" });
const moto = (date) => ({ date, title: "MX Training", detail: "4 Motos a 20 Min", durationMin: 120, sessionTyp: "hit" });
const locker = (date) => ({ date, title: "Rad locker", detail: "60 Min Z2", durationMin: 60, sessionTyp: "z1z2" });
const woche = (k1, k2) => [
  moto("2030-01-07"),
  kraft("2030-01-08", k1),
  locker("2030-01-09"),
  moto("2030-01-10"),
  kraft("2030-01-11", k2),
  moto("2030-01-12"),
  { date: "2030-01-13", title: "Ruhetag", detail: "", durationMin: 0, sessionTyp: "ruhe" },
];
const befunde = (plan, ctx) => pruefePlan(plan, OHNE_HISTORIE, ctx).filter((b) => /R-82/.test(b.text));
const MIT = "Kniebeuge 3x5; Arm-Pump-Block: Farmers Hold, Reverse Curls, Gripper, Face Pulls";
const OHNE = "Kniebeuge 3x5, Nordic Hamstring 3x6, Rumpf";

test("Check 12: zwei Krafteinheiten, das Protokoll gehoert in beide", () => {
  const keins = befunde(woche(OHNE, OHNE), { sport: "mx" });
  assert.equal(keins.length, 1);
  assert.equal(keins[0].stufe, "hinweis");
  assert.match(keins[0].text, /keine Krafteinheit traegt den Arm-Pump-Baustein/);
  const eins = befunde(woche(MIT, OHNE), { sport: "mx" });
  assert.equal(eins.length, 1);
  assert.match(eins[0].text, /nur 1 von 2/);
  assert.deepEqual(befunde(woche(MIT, MIT), { sport: "mx" }), []);
});

test("Check 12: eine einzige Krafteinheit mit dem Baustein reicht, andere Sportarten nie", () => {
  const plan = woche(MIT, OHNE).map((t) => (t.date === "2030-01-11" ? locker(t.date) : t));
  assert.deepEqual(befunde(plan, { sport: "mx" }), [], "der Baustein steckt im Kraft-Slot — ohne zweite Krafteinheit kein Befund");
  assert.deepEqual(befunde(woche(OHNE, OHNE), { sport: "laufsport" }), []);
  // Eine Woche, in der Kraft nicht verlangt wird (Krankheit, vereinbarte Pause), traegt den Baustein nicht
  // — die Ausnahme kommt aus der Struktur (lib/planPruefKontext.ts), nicht aus dem Wortlaut eines Labels.
  assert.deepEqual(
    befunde(woche(OHNE, OHNE), { sport: "mx", wochen: wochen({ kraft: KRAFT_SOLL, ausnahmen: [ausnahme("krank", "Krankheitszeichen")] }) }),
    [],
  );
});

// ── Verdrahtung ────────────────────────────────────────────────────────────

test("Verdrahtung: Planungsblock und Wirkung im MX-Kontext, Planer-Regel", () => {
  const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const coach = lies("../lib/coach.ts");
  assert.match(coach, /armPumpBlock\(trend\)/, "der Planungsblock fehlt im Kontext");
  assert.match(coach, /gripDecayTrend\(/, "die Wirkungspruefung wird nicht gerechnet");
  assert.match(lies("../lib/phasePlan.ts"), /- ARM-PUMP \(R-82, 16\.4\.10\): /, "Planer-Regel fehlt");
});
