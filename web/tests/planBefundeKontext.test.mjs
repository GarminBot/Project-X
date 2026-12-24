// Die Pruefschicht fand den gemeldeten Kernfehler — und legte ihn jemandem
// vor, der ihn nicht beheben kann.
//
// `pruefePlan` (lib/planSanity.ts) haelt den erzeugten Plan gegen die reale
// Trainingshistorie. Aufgerufen wurde es an genau zwei Stellen: auf /plan und
// in der rollenden Tagesplanung. Der Athletenkontext enthielt davon NICHTS —
// der Coach sah nur die Mehrsport-Befunde, obwohl er die Werkzeuge hat:
// edit_planned_workouts fuer den Plan, update_performance_settings fuer die
// Schwellen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { planBefundeFluechtig } from "../lib/coach.ts";
import { pruefePlan } from "../lib/planSanity.ts";
import { berechneTrainingsRealitaet } from "../lib/trainingsRealitaet.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

/**
 * Alle Daten RELATIV zu heute, nicht fest im Kalender.
 *
 * Die Trainingsrealitaet rechnet ueber ein Fenster von REALITAET_TAGE (56)
 * rueckwaerts ab heute. Mit festen Julidaten fielen die Einheiten eine nach der
 * anderen aus diesem Fenster, das reale Wochenvolumen sank, und ab dem
 * 19.09.2026 meldete ein Plan, der zur Fixture passt, ploetzlich "58 % mehr als
 * real" — der Test war ab da dauerhaft rot, ohne dass sich eine Zeile Code
 * geaendert haette. Relativ gerechnet kann er nicht ablaufen.
 */
const tagVor = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
/** Der Plantag: morgen, also sicher im Planungsfenster und nie in der Fixture. */
const PLANTAG = tagVor(-1);

/** 20 lockere Laeufe zu 5:36/km ueber die letzten 20 Tage — die "Realitaet" des Athleten. */
const EINHEITEN = Array.from({ length: 20 }, (_, i) => ({
  date: tagVor(i + 1),
  type: "Lauf",
  durationMin: 60,
  distanceKm: 10.7,
  avgHr: 130,
  avgPaceMinPerKm: 5.6,
}));
const SCHWELLEN = { lthrRun: 170 };
const PROFIL = { level: "amateur", weeklyGoalHours: 8, memberSince: new Date("2026-05-01") };

const planTag = (date, o) => ({
  date,
  day: "Mo",
  title: "Einheit",
  detail: "",
  durationMin: 60,
  sessionTyp: "z1z2",
  watchSport: "running",
  ...o,
});

test("ein Befund erreicht den Coach", async (t) => {
  const text = planBefundeFluechtig(
    [
      planTag(PLANTAG, {
        title: "Lockerer Dauerlauf",
        detail: "60 Min gleichmässig locker bei 4:20-4:30 min/km.",
      }),
    ],
    EINHEITEN,
    SCHWELLEN,
    PROFIL,
  );

  await t.test("mit der Zahl aus seiner Realitaet", () => {
    assert.match(text, /Auffälligkeiten im aktuellen Plan/);
    assert.match(text, /5:36/);
  });

  await t.test("und mit dem Hinweis, woher sie kommt", () => {
    // Ohne das koennte der Coach sie fuer eine Modell-Schaetzung halten und
    // entsprechend gering gewichten.
    assert.match(text, /tatsächlichen Einheiten/);
    assert.match(text, /nicht vom Modell geschätzt/);
  });

  await t.test("aber ausdruecklich als Hinweis, nicht als Urteil", () => {
    // Eine bewusste Steigerung, ein Wiedereinstieg oder eine Absprache sehen
    // von aussen genauso aus.
    assert.match(text, /Hinweise, keine Urteile/);
    assert.match(text, /frag nach, bevor du deswegen etwas änderst/);
  });
});

test("ohne Befund steht dort gar nichts", async (t) => {
  await t.test("ein passender Plan", () => {
    const text = planBefundeFluechtig(
      [planTag(PLANTAG, { detail: "60 Min gleichmässig locker bei 5:30-5:45 min/km." })],
      EINHEITEN,
      SCHWELLEN,
      PROFIL,
    );
    assert.equal(text, "");
  });

  await t.test("ein leerer Plan", () => {
    assert.equal(planBefundeFluechtig([], EINHEITEN, SCHWELLEN, PROFIL), "");
  });

  await t.test("ein Athlet ohne Trainingshistorie", () => {
    const text = planBefundeFluechtig(
      [planTag(PLANTAG, { detail: "60 Min locker bei 4:20 min/km." })],
      [],
      SCHWELLEN,
      PROFIL,
    );
    assert.equal(text, "", "ohne Vergleichsgrundlage gibt es nichts zu melden");
  });
});

test("drei Arten gehen bewusst NICHT mit", async (t) => {
  await t.test("der Wochenumfang: eine zweite Zahl gegen einen anderen Schnitt als das Edit-Werkzeug", () => {
    // 24.12.2026: im selben Gespraech stand «real trainierst du 72 Min pro Woche» und, nach einer
    // Aenderung, «real sind es um 160». Beides war gerechnet, einmal ueber 56 Tage, einmal ueber die
    // Wochen mit Aufzeichnung.
    const volleWoche = [planTag(PLANTAG, { detail: "300 Min gleichmässig locker bei 5:30-5:45 min/km.", durationMin: 900 })];
    assert.equal(pruefePlan(volleWoche, berechneTrainingsRealitaet(EINHEITEN, SCHWELLEN, tagVor(0))).filter((b) => b.art === "volumen").length, 1, "die Woche ist wirklich zu voll");
    assert.doesNotMatch(planBefundeFluechtig(volleWoche, EINHEITEN, SCHWELLEN, PROFIL), /Min\/Woche|real trainierst du/);
  });


  await t.test("Tonalitaet ist Meta-Kritik an der eigenen Formulierung", () => {
    // Sie gehoert in die Plan-Erstellung, nicht ins Gespraech — und sie kann
    // hier ohnehin nicht feuern, weil keine Vorwoche uebergeben wird.
    assert.match(lies("../lib/coach.ts"), /b\.art !== "tonalitaet" && b\.art !== "kontinuitaet"/);
  });

  await t.test("Kontinuitaet braeuchte eine zweite Abfrage pro Chat-Nachricht", () => {
    const s = lies("../lib/coach.ts");
    const i = s.indexOf("function planBefundeFluechtig");
    const block = s.slice(i, i + 2600);
    assert.doesNotMatch(block, /vorwoche:/, "keine Vorwoche — sonst eine Abfrage bei JEDER Nachricht");
  });
});

test("die Befunde stehen hinter der Cache-Grenze", async (t) => {
  const s = lies("../lib/coach.ts");

  // Absichtlich auf die ZUSAGE geprueft, nicht auf die exakte Zeile: der
  // fluechtige Teil ist gewachsen (09.09. kam heuteUndMorgenGeplant dazu), und
  // ein Waechter, der an einer Formatierung haengt, faellt bei jeder harmlosen
  // Ergaenzung um — oder schlimmer, jemand lockert ihn dabei.
  const ZUWEISUNG = /params\.fluechtigOut\.text\s*=[\s\S]{0,200}?planBefundeFluechtig\(/;

  await t.test("angehaengt an den fluechtigen Teil, nicht an den gecachten Text", () => {
    // Sie haengen an der Trainingsrealitaet und aendern sich mit jeder
    // synchronisierten Einheit — im gecachten Praefix waeren sie ein stiller
    // Cache-Killer, wie es die Uhrzeit und die Garmin-Tageszaehler waren.
    assert.match(s, ZUWEISUNG);
  });

  await t.test("und nur dann, wenn der Aufrufer einen fluechtigen Teil hat", () => {
    const i = s.search(ZUWEISUNG);
    assert.ok(i > 0, "Zuweisung nicht gefunden");
    assert.match(s.slice(Math.max(0, i - 120), i), /if \(ohneJetzt && params\.fluechtigOut\)/);
  });

  await t.test("und die Befunde stehen NICHT im gecachten Text", () => {
    // Die Gegenrichtung: ein zweiter Aufruf im Template waere genau der
    // Cache-Killer, den die Zuweisung oben verhindern soll.
    assert.equal(s.split("planBefundeFluechtig(").length - 1, 2, "genau Definition und die eine Zuweisung");
  });
});

test("eine kaputte Rechnung legt das Gespraech nicht lahm", () => {
  // Ein Befund ist ein Zusatz, kein Kontext-Kern.
  const text = planBefundeFluechtig(
    [planTag(PLANTAG, { detail: "60 Min locker bei 4:20 min/km." })],
    // durationMin fehlt -> berechneTrainingsRealitaet filtert alles weg
    [{ date: "kaputt", type: null, durationMin: NaN, distanceKm: NaN, avgHr: null, avgPaceMinPerKm: null }],
    SCHWELLEN,
    PROFIL,
  );
  assert.equal(typeof text, "string");
});
