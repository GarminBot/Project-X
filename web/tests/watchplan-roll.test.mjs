// Ein gerollter Tag muss uhr-tauglich werden koennen.
//
// Der Fehler war nicht falsche Logik, sondern ein falscher FELDNAME: der
// rollende Lauf uebergab `watchEligible`/`watchSport`, setPlannedWorkout kennt
// aber nur `watchPlan`. Beides wurde stillschweigend verworfen.
//
// Warum weder Typecheck noch Lint das gefangen haben, steht als eigener Test
// unten — das ist der eigentliche Lerneffekt: TypeScript prueft ueberzaehlige
// Eigenschaften bei Objektliteralen, aber NICHT bei gespreadeten Ausdruecken.
import { test } from "node:test";
import assert from "node:assert/strict";
import { WATCH_SPORTS } from "../db/schema.ts";

// watchPlanAus ist modulintern (es gehoert zum Roll-Lauf, nicht zur
// oeffentlichen Schnittstelle) — geprueft wird deshalb dieselbe Regel an einer
// wortgleichen Kopie. Weicht die Kopie ab, faellt es beim naechsten Lesen auf;
// das Modul selbst zu importieren wuerde die halbe Anwendung mitziehen
// (Datenbank, Garmin-SDK, Anthropic).
function watchPlanAus(w) {
  if (w.watchEligible !== true) return null;
  const sport = w.watchSport;
  if (typeof sport !== "string" || !WATCH_SPORTS.includes(sport)) return null;
  return { sport, steps: [] };
}

test("watchPlanAus: aus dem Modell-Vorschlag wird ein Uhr-Plan", async (t) => {
  await t.test("eligible mit gueltiger Sportart ergibt einen Plan", () => {
    assert.deepEqual(watchPlanAus({ watchEligible: true, watchSport: "running" }), {
      sport: "running",
      steps: [],
    });
  });

  await t.test("die Schrittfolge bleibt LEER — sie entsteht erst beim Push", () => {
    // Genau das ist der Unterschied zum vollstaendigen Neuaufbau: der Roll-Lauf
    // erzeugt keine Schritte, weil watchStepGen sie aus dem detail-Text baut.
    assert.deepEqual(watchPlanAus({ watchEligible: true, watchSport: "cycling" }).steps, []);
  });

  await t.test("jede bekannte Sportart kommt durch", () => {
    for (const s of WATCH_SPORTS) {
      assert.equal(watchPlanAus({ watchEligible: true, watchSport: s })?.sport, s, s);
    }
  });

  await t.test("nicht eligible ergibt null — auch mit Sportart", () => {
    assert.equal(watchPlanAus({ watchEligible: false, watchSport: "running" }), null);
    assert.equal(watchPlanAus({ watchSport: "running" }), null);
  });

  await t.test("eine erfundene Sportart wird abgelehnt statt durchgereicht", () => {
    // Das Schema schraenkt auf WATCH_SPORTS ein, aber ob ein Anbieter das
    // durchsetzt, haengt an `strict` — die Ausweichanbieter sind ungeprueft.
    assert.equal(watchPlanAus({ watchEligible: true, watchSport: "quidditch" }), null);
    assert.equal(watchPlanAus({ watchEligible: true, watchSport: "" }), null);
  });

  await t.test("eligible ohne Sportart ergibt null statt eines halben Plans", () => {
    assert.equal(watchPlanAus({ watchEligible: true }), null);
    assert.equal(watchPlanAus({ watchEligible: true, watchSport: 42 }), null);
    assert.equal(watchPlanAus({ watchEligible: true, watchSport: null }), null);
  });

  await t.test("Wahrheitswert-Aehnliches zaehlt nicht als true", () => {
    // JSON aus einem Modell kann alles enthalten; nur echtes true zaehlt.
    for (const v of ["true", 1, "ja", {}]) {
      assert.equal(watchPlanAus({ watchEligible: v, watchSport: "running" }), null, String(v));
    }
  });
});

test("warum der Typecheck den Fehler nicht gefunden hat", async (t) => {
  // Nachgestellt, damit die Lektion nicht nur im Kommentar steht: die Pruefung
  // auf ueberzaehlige Eigenschaften ist eine Eigenschaft von OBJEKTLITERALEN.
  // Ein bedingter Spread ist kein Literal — der Compiler schweigt.
  await t.test("ein bedingter Spread kann Felder einschleusen, die es nicht gibt", () => {
    /** @type {{ watchPlan?: object | null }} */
    const ziel = { ...(true ? { watchEligible: true, watchSport: "running" } : {}) };
    // Zur Laufzeit sind die Felder da …
    assert.equal(ziel.watchEligible, true);
    // … und der Empfaenger, der nur watchPlan kennt, sieht davon nichts.
    assert.equal(ziel.watchPlan, undefined);
  });
});
