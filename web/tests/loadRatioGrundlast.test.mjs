// Die Load Ratio bei tiefer Grundlast (lib/injuryKriterien.ts acwrTragfaehigAus).
//
// Ein hoher Quotient aus zwei kleinen Zahlen ist ein Rechenartefakt: mit weniger als
// sechs Wochen Daten oder einer Fitness unter 25 ist die Load Ratio kein Kriterium
// des Injury-Risk-Flags, keine Massnahme und kein Grund fuer eine Entlastung. Es
// gelten die Rampe des Wochenumfangs und die Mehrsignal-Logik.
//
// Alle Daten erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { ACWR_MIN_CTL, ACWR_MIN_TAGE, acwrTragfaehigAus, injuryKriterien } from "../lib/injuryKriterien.ts";
import { computeInjuryRisk } from "../lib/trainingLoad.ts";

const { detectOverload } = await import("../lib/overload.ts");

const HEUTE = "2026-10-31";
const tage = (n, last = 50) => new Map(Array.from({ length: n }, (_, i) => [new Date(Date.parse(`${HEUTE}T00:00:00Z`) - i * 86_400_000).toISOString().slice(0, 10), last]));

test("Traegt: sechs Wochen Daten und eine Fitness ab 25", () => {
  assert.equal(ACWR_MIN_CTL, 25);
  assert.equal(ACWR_MIN_TAGE, 42);
  assert.equal(acwrTragfaehigAus(tage(60), 40, HEUTE), true);
  assert.equal(acwrTragfaehigAus(tage(60), 24.9, HEUTE), false, "Fitness unter 25");
  assert.equal(acwrTragfaehigAus(tage(30), 40, HEUTE), false, "weniger als sechs Wochen Daten");
  assert.equal(acwrTragfaehigAus(tage(43), 40, HEUTE), true, "genau sechs Wochen zurueck");
  assert.equal(acwrTragfaehigAus(new Map(), 40, HEUTE), false, "keine Daten");
  assert.equal(acwrTragfaehigAus(tage(60), null, HEUTE), false, "ohne Fitness");
  // Tage nach `bis` und Tage ohne Last zaehlen nicht als Beginn der Daten.
  const spaeter = new Map([["2026-12-01", 80], ["2026-08-01", 0], ...tage(20)]);
  assert.equal(acwrTragfaehigAus(spaeter, 40, HEUTE), false);
});

test("Das Kriterium: eine hohe Load Ratio zaehlt nur, wenn sie traegt", () => {
  const basis = { acwr: 2.0, tsbSeries: [], wochenSprungPct: null };
  assert.equal(injuryKriterien(basis).acwrHigh, true, "ohne Angabe wie bisher");
  assert.equal(injuryKriterien({ ...basis, acwrTragfaehig: true }).acwrHigh, true);
  assert.equal(injuryKriterien({ ...basis, acwrTragfaehig: false }).acwrHigh, false);
  // Mit dem Volumensprung zusammen waeren es sonst zwei Kriterien — das Flag.
  assert.equal(injuryKriterien({ ...basis, wochenSprungPct: 30 }).anzahl, 2);
  // Traegt die Load Ratio nicht, ruht das GANZE Flag (Trainingsgrundlagen, Load Ratio bei tiefer Grundlast): auch Volumensprung und fallende
  // Form zaehlen nicht. Bis zum 16.11.2026 blieb der Volumensprung ein Kriterium, und mit der
  // fallenden Form stand bei Fitness 14 trotzdem "reduzieren" (Pruefer-Befund).
  const faellt = [-5, -7, -9, -11, -14, -17, -20];
  const ruht = injuryKriterien({ ...basis, wochenSprungPct: 30, tsbSeries: faellt, acwrTragfaehig: false });
  assert.deepEqual(ruht, { volumeJump: false, tsbLongNegative: false, acwrHigh: false, anzahl: 0, ruht: true });
  assert.equal(injuryKriterien({ ...basis, wochenSprungPct: 30, tsbSeries: faellt, acwrTragfaehig: true }).anzahl, 3);
});

test("detectOverload: das Signal bleibt sichtbar, ist aber nicht aktiv, und sagt warum", () => {
  const urteil = (acwrTragfaehig) => detectOverload({ days: [], acwr: 1.9, tsbSeries: [], weeklyVolumeJumpPct: 25, acwrTragfaehig });
  const ohne = urteil(false);
  const signal = ohne.signals.find((s) => s.key === "acwr");
  assert.equal(signal.active, false);
  assert.match(signal.detail, /ACWR 1\.9 \(nicht aussagekraeftig: weniger als 6 Wochen Daten oder Fitness unter 25 — kein Grund fuer eine Entlastung\)/);
  const mit = urteil(true);
  assert.equal(mit.signals.find((s) => s.key === "acwr").active, true);
  // Mit Volumensprung und tragender Load Ratio steht das Flag, ohne sie nicht.
  assert.notEqual(JSON.stringify(mit.signals.map((s) => s.active)), JSON.stringify(ohne.signals.map((s) => s.active)));
});

test("Der Score auf /analytics: die Load Ratio zaehlt nur, wenn sie traegt", () => {
  assert.ok(computeInjuryRisk(2.0, 0).score > 0);
  assert.equal(computeInjuryRisk(2.0, 0, false).score, 0);
  assert.deepEqual(computeInjuryRisk(2.0, 0, false).drivers, []);
  // Die Rampe zaehlt weiter.
  assert.ok(computeInjuryRisk(2.0, 12, false).score > 0);
});

test("Verdrahtet: jeder Aufrufer im Betrieb gibt mit, ob die Load Ratio traegt", () => {
  const W = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  const dateien = [];
  const sammle = (dir) => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) {
        if (n === "node_modules" || n === ".next") continue;
        sammle(p);
      } else if (/\.tsx?$/.test(n)) dateien.push(p);
    }
  };
  for (const d of ["lib", "app", "components"]) sammle(join(W, d));
  let aufrufe = 0;
  for (const p of dateien) {
    const text = readFileSync(p, "utf8");
    for (const m of text.matchAll(/detectOverload\(\{([\s\S]*?)\n\s*\}\);?/g)) {
      if (p.endsWith("overload.ts") && m.index === text.indexOf("export function detectOverload")) continue;
      aufrufe++;
      assert.match(m[1], /acwrTragfaehig/, `${p}: detectOverload ohne acwrTragfaehig`);
    }
    for (const m of text.matchAll(/computeInjuryRisk\(([^)]*)\)/g)) {
      if (/export function computeInjuryRisk/.test(text.slice(Math.max(0, m.index - 20), m.index + 20))) continue;
      assert.equal(m[1].split(",").length, 3, `${p}: computeInjuryRisk ohne die dritte Angabe`);
    }
    for (const m of text.matchAll(/injuryKriterien\(\{([\s\S]*?)\}\)/g)) {
      if (p.endsWith("injuryKriterien.ts")) continue;
      assert.match(m[1], /acwrTragfaehig/, `${p}: injuryKriterien ohne acwrTragfaehig`);
    }
  }
  // Seit R-128 gibt es EIN Urteil: Kontext, Hintergrundlauf, Dashboard und Rueckrechnung rufen
  // urteilAm (lib/overload.ts), niemand rechnet daneben selbst (tests/rf01Rueckblick.test.mjs).
  assert.ok(aufrufe >= 1, `das eine Urteil (${aufrufe})`);
  // Dashboard-Kachel, Morgengruss, Rueckmeldung nach dem Training und Zweitmeinung sagen dasselbe
  // wie Chat und /analytics (Pruefer-Befund 16.11.2026).
  const lies = (rel) => readFileSync(join(W, rel), "utf8");
  assert.ok(lies("app/page.tsx").includes("acwrTragfaehigAus(dailyLoadByDate, fitnessHeute, todayIso)"));
  assert.ok(lies("lib/engines/state.ts").includes("acwrTragfaehig: acwrOk,"));
  for (const datei of ["lib/briefing.ts", "lib/engines/decision.ts", "lib/zweitmeinung.ts"]) {
    assert.match(lies(datei), /acwrTragfaehig === false \? ` \(\$\{ACWR_NICHT_TRAGFAEHIG\}\)`/, datei);
  }
});
