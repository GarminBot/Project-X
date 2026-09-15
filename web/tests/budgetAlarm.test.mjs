// Der Betreiber erfaehrt von der Kostenlage, bevor der Coach fuer alle steht
// (15.09.2026). Bis dahin: 80 % nur als gelbe Farbe auf /admin, der Stopp als
// console.warn im Vercel-Log, die Notbremse je Athlet gar nicht.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BUDGET_WARNSCHWELLE, budgetAlarmStufe } from "../lib/budget.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("Stufe: null unter der Warnschwelle, warnung ab 80 %, stopp ab der Grenze", () => {
  assert.equal(BUDGET_WARNSCHWELLE, 0.8);
  assert.equal(budgetAlarmStufe(0), null);
  assert.equal(budgetAlarmStufe(0.79), null);
  assert.equal(budgetAlarmStufe(0.8), "warnung");
  assert.equal(budgetAlarmStufe(0.99), "warnung");
  assert.equal(budgetAlarmStufe(1), "stopp");
  assert.equal(budgetAlarmStufe(3.5), "stopp");
  assert.equal(budgetAlarmStufe(NaN), null, "eine kaputte Zahl darf keinen Alarm ausloesen");
  assert.equal(budgetAlarmStufe(-1), null);
});

test("der Waechter meldet alle drei Lagen — ueber sendeOpsAlarm, also hoechstens einmal am Tag je Art", () => {
  const src = lies("../app/api/cron/watchdog/route.ts");
  assert.match(src, /budgetAlarmStufe\(g\.anteil\)/, "der Waechter liest die Stufe aus lib/budget.ts");
  for (const art of ["budget-stopp", "budget-warnung", "notbremse-athlet"]) {
    assert.match(src, new RegExp(`sendeOpsAlarm\\(\\s*"${art}"`), `Alarm "${art}" fehlt`);
  }
  assert.match(src, /leseKontenUeberGrenze\(NOTBREMSE_USD\)/, "die Notbremse je Athlet wird gegen die echte Grenze geprueft");
  assert.match(src, /const kosten = await meldeKostenlage\(\);/, "die Kostenlage laeuft in jedem Waechter-Lauf");
  // Diagnose darf den Waechter nie mitreissen.
  assert.match(src, /console\.error\("meldeKostenlage fehlgeschlagen:"/);
});

test("die Kostenabfrage ist im Test-Hook ersetzt — sonst faellt jeder Import des Waechters um", async () => {
  const usage = await import("../lib/usage.ts");
  assert.equal(typeof usage.leseKontenUeberGrenze, "function");
  assert.deepEqual(await usage.leseKontenUeberGrenze(50), []);
});
