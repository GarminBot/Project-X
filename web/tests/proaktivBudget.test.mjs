// Der proaktive Lauf kannte die Uhr seiner Invocation nicht.
//
// runDueProactiveWork oeffnete seine Spur OHNE budgetMs. fristMs gibt dann die
// rohe Basisfrist zurueck, statt gegen das zu rechnen, was von der Invocation
// noch uebrig ist.
//
// Der schlimmste Fall war der Plan-Batch-Rueckfall, und er ist als ERSTER
// Schritt jedes proaktiven Laufs erreichbar: holePlanBatchErgebnis rief
// regeneratePlanFromFullContext INLINE auf, ohne budgetEndetUm — dort faellt
// lib/phasePlan.ts auf die feste PLAN_CALL_DEADLINE_MS von 38 Sekunden zurueck.
// Das lief mitten im activity-check-Schleifenkoerper, nach einem Sync von 17-24
// Sekunden. Zusammen mehr, als die Invocation noch hatte: harter
// Vercel-Abbruch, und der umgeht jedes catch und finally.
//
// Besonders teuer, weil holePlanBatch den Zustand VOR dem Rueckfall freigibt:
// danach war beides weg — das bezahlte Batch-Ergebnis und der bezahlte
// Direktaufruf, ohne recordRegenerationOutcome und ohne Logzeile.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { starteZeitbudget } from "../lib/cronBudget.ts";

const ohne = (p) =>
  readFileSync(new URL(p, import.meta.url), "utf8")
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("//") && !l.trimStart().startsWith("*"))
    .join("\n");

test("Zeitbudget kennt sein Ende", async (t) => {
  await t.test("endetUm rechnet gegen das HARTE Limit, nicht gegen das gekuerzte", () => {
    // Sonst waere die Frist eines Modellaufrufs an der Sicherheitsreserve
    // ausgerichtet statt an dem, was Vercel wirklich zulaesst.
    const vorher = Date.now();
    const b = starteZeitbudget(50_000, 25_000, 60_000);
    const ende = b.endetUm();
    assert.ok(ende - vorher >= 59_000 && ende - vorher <= 61_000, `endetUm liegt bei +${ende - vorher} ms`);
  });

  await t.test("ohne hartes Limit gilt das Gesamtbudget", () => {
    const vorher = Date.now();
    const b = starteZeitbudget(45_000, 20_000);
    const ende = b.endetUm();
    assert.ok(ende - vorher >= 44_000 && ende - vorher <= 46_000, `endetUm liegt bei +${ende - vorher} ms`);
  });

  await t.test("es wandert nicht mit — es ist ein fester Zeitpunkt", async () => {
    const b = starteZeitbudget(50_000, 25_000, 60_000);
    const a = b.endetUm();
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(b.endetUm(), a, "endetUm verschiebt sich mit der Zeit");
  });
});

test("das Budget wird durchgereicht", async (t) => {
  await t.test("runDueProactiveWork nimmt es entgegen und setzt budgetMs", () => {
    const code = ohne("../lib/proactive.ts");
    assert.ok(
      /runDueProactiveWork\(userId: string, budgetEndetUm\?: number\)/.test(code),
      "der Parameter fehlt — dann rechnet fristMs weiter ohne die Uhr der Invocation",
    );
    assert.ok(/budgetMs: budgetEndetUm - Date\.now\(\)/.test(code), "budgetMs wird nicht in die Spur gesetzt");
  });

  await t.test("die beiden direkt aufrufenden Cron-Routen geben es mit", () => {
    for (const r of ["morning-briefing", "nutrition-check"]) {
      const code = ohne(`../app/api/cron/${r}/route.ts`);
      assert.ok(
        /runDueProactiveWork\([^)]*budget\.endetUm\(\)\)/.test(code),
        `${r} ruft weiterhin ohne Zeitbudget auf`,
      );
    }
  });

  await t.test("activity-check reicht es ueber athletenTick durch — beide Glieder", () => {
    // Die Route ruft runDueProactiveWork seit dem Fan-out nicht mehr selbst:
    // der Schleifenkoerper liegt in lib/athletenTick.ts, damit Verteiler und
    // Arbeiter garantiert dasselbe tun. Die Kette muss trotzdem geschlossen
    // sein, sonst nimmt ein Modellaufruf seine volle Basisfrist, obwohl kaum
    // noch Zeit ist — und Vercel schneidet ihn hart ab.
    const route = ohne("../app/api/cron/activity-check/route.ts");
    assert.ok(
      /athletenTick\(userId, budget\.endetUm\(\)/.test(route),
      "activity-check gibt das Zeitbudget nicht an athletenTick weiter",
    );
    const tick = ohne("../lib/athletenTick.ts");
    assert.ok(
      /runDueProactiveWork\(userId, budgetEndetUm\)/.test(tick),
      "athletenTick gibt das Zeitbudget nicht an runDueProactiveWork weiter",
    );
  });

  await t.test("und die Arbeiter-Route hat ihre EIGENE Uhr", () => {
    // Sie laeuft in einer eigenen Invocation — die Uhr des Verteilers waere
    // dort falsch, sie zaehlt fremde Zeit mit.
    const code = ohne("../app/api/internal/athlete-tick/route.ts");
    assert.ok(
      /athletenTick\(body\.userId, startedAt \+ maxDuration \* 1000/.test(code),
      "der Arbeiter rechnet nicht mit seiner eigenen Invocation",
    );
  });

  await t.test("die interne Route ebenfalls", () => {
    const code = ohne("../app/api/internal/proactive/route.ts");
    assert.ok(
      /runDueProactiveWork\(body\.userId, startedAt \+ maxDuration \* 1000\)/.test(code),
      "die interne Route ruft ohne Zeitbudget auf",
    );
  });
});

test("der Batch-Rueckfall rechnet nicht mehr inline", async (t) => {
  const plan = ohne("../lib/plan.ts");

  await t.test("holePlanBatchErgebnis stoesst an, statt selbst zu rechnen", () => {
    const ab = plan.indexOf("export async function holePlanBatchErgebnis");
    const abschnitt = plan.slice(ab, ab + 2500);
    assert.ok(ab >= 0, "holePlanBatchErgebnis nicht gefunden");
    assert.ok(
      /deferPlanRegeneration\(userId, "Batch-Rueckfall", true, true\)/.test(abschnitt),
      "der Rueckfall wird nicht in eine eigene Invocation ausgelagert",
    );
    assert.ok(
      !/await regeneratePlanFromFullContext\(userId, "Batch-Rueckfall"/.test(abschnitt),
      "der Rueckfall rechnet wieder inline — das ist der harte Abbruch",
    );
  });

  await t.test("direktErzwingen geht bis zur Route durch", () => {
    // Ohne das legte die ausgelagerte Rechnung wieder einen Batch an, und der
    // Rueckfall liefe im Kreis: Batch, zu langsam, Batch, ...
    assert.ok(/direktErzwingen\?: boolean/.test(plan), "dispatchInternal kennt das Feld nicht");
    // Seit dem 30.11.2026 schickt deferPlanRegeneration den zusammengefassten Anstoss (lib/planAnstoss.ts):
    // direktErzwingen kommt aus ihm, zusammen mit dem Zeitpunkt fuer den Nachlauf.
    assert.ok(/dispatchInternal\(userId, \{[\s\S]{0,120}direktErzwingen: anstoss\.direktErzwingen,[\s\S]{0,120}\}\)/.test(plan), "es wird nicht mitgesendet");
    const route = ohne("../app/api/internal/plan-regenerate/route.ts");
    assert.ok(/direktErzwingen\?: boolean/.test(route), "die Route liest das Feld nicht");
    assert.ok(/body\.direktErzwingen \?\? false/.test(route), "die Route reicht es nicht weiter");
  });

  await t.test("der Athlet sieht 'laeuft' statt eines Fehlers", () => {
    // Die Rechnung laeuft ja — nur eben anderswo. Ein Fehler waere hier falsch.
    const ab = plan.indexOf("export async function holePlanBatchErgebnis");
    const abschnitt = plan.slice(ab, ab + 2500);
    const i = abschnitt.indexOf('deferPlanRegeneration(userId, "Batch-Rueckfall"');
    const j = abschnitt.indexOf('return { status: "laeuft" }', i);
    assert.ok(i >= 0 && j > i && j - i < 200, "nach dem Anstoss wird nicht 'laeuft' gemeldet");
  });
});
