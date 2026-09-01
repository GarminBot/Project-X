// Der Coach soll Tatsachen HOLEN statt sie zu schaetzen.
//
// ── DER VORFALL, DER DAS AUSGELOEST HAT ────────────────────────────────────
// Am 01.09.2026 um 13:13 fragte ein Athlet: "Ich bin gerade in zug, wie ist
// das wetter? Die temperatur?" Zwei Minuten spaeter antwortete der Coach:
//
//   "Fuer Zug habe ich keinen eigenen Messwert - mein Wetter haengt an deinem
//    Wohnort Kuenten. [...] Da Zug nur ~15 km entfernt liegt, duerfte es dort
//    praktisch identisch sein: 23-25 Grad, sonnig, trocken."
//
// Er hat nicht recherchiert, sondern extrapoliert - und dabei eine konkrete
// Zahl erfunden, die klang wie eine Auskunft. Die Online-Recherche lief zu
// dem Zeitpunkt bereits seit einem Tag und haette den sache-Pfad genommen;
// der Recherche-Cache in Produktion zeigt fuer den ganzen Zeitraum GENAU EINEN
// Eintrag, und das war eine Wissensfrage.
//
// ── WARUM DER PROMPT SCHULD WAR, NICHT DAS MODELL ──────────────────────────
// Der Absatz "NACHSCHLAGEN STATT SCHAETZEN" nennt als Anlass eine
// "Einschaetzung" oder die "Studienlage". Eine schlichte Sachfrage ist beides
// nicht - sie fiel durch das Raster. Dasselbe gilt fuer Startgeld, Termine,
// Hoehenlagen: alles, was ein Coach wissen sollte und was keine
// Fachaussage ist.
//
// ── DER WERTVOLLSTE TEIL STEHT UNTEN ───────────────────────────────────────
// "jeder im Prompt genannte Werkzeugname existiert auch": der Prompt schickt
// das Modell an mehreren Stellen woertlich zu einem Werkzeug. Wird eines
// umbenannt, verweist der Prompt ins Leere - und das ist von aussen
// unsichtbar, weil nichts bricht: der Coach folgt dann einfach der Anweisung
// nicht. Dieselbe Fehlerklasse wie der tote Abschnittsverweis, den
// tests/wissensstufen.test.mjs abfaengt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { coachSystemPrompt } from "../lib/coach.ts";
import { coachTools } from "../lib/coachTools.ts";
import { FRAMEWORK_TOOL } from "../lib/frameworkTool.ts";
import { WEATHER_TOOL } from "../lib/weatherTool.ts";

test("die Sachfragen-Regel steht im Prompt", () => {
  assert.ok(
    coachSystemPrompt.includes("SACHFRAGEN"),
    "Ohne diese Regel faellt eine Tatsachenfrage wieder durch das Raster und wird geschaetzt.",
  );
});

test("sie schliesst das Schaetzen ausdruecklich aus", () => {
  // "hol es" allein reicht nicht - der Coach hatte im Vorfall ja etwas
  // geliefert, nur eben erfunden. Das Verbot muss danebenstehen.
  assert.match(coachSystemPrompt, /SCHAETZEN IST HIER KEINE OPTION/);
});

test("sie nennt beide Wege in der richtigen Reihenfolge: erst Werkzeug, dann Recherche", () => {
  const ab = coachSystemPrompt.indexOf("SACHFRAGEN");
  const regel = coachSystemPrompt.slice(ab, ab + 1200);
  const werkzeug = regel.indexOf(WEATHER_TOOL.name);
  const recherche = regel.indexOf(FRAMEWORK_TOOL.name);
  assert.ok(werkzeug > 0, `${WEATHER_TOOL.name} wird nicht genannt`);
  assert.ok(recherche > 0, `${FRAMEWORK_TOOL.name} wird nicht genannt`);
  assert.ok(
    werkzeug < recherche,
    "Die Reihenfolge ist der Punkt: fuer Wetter ist die Websuche die falsche Methode " +
      "(sie lieferte im Test eine vier Monate alte Vorhersage), ein Werkzeug liefert Messdaten.",
  );
});

test("der Vorfall steht als Begruendung dabei", () => {
  // Die Regeln dieses Projekts tragen ihren Anlass. Ohne ihn wird beim
  // naechsten Kuerzen nicht erkennbar, was der Satz verhindert.
  assert.match(coachSystemPrompt, /Zug/);
  assert.match(coachSystemPrompt, /erfunden/);
});

test("GUARD: jeder im Prompt genannte Werkzeugname existiert auch", () => {
  const echte = new Set(coachTools().map((t) => t.name));
  const genannt = new Set(
    coachSystemPrompt.match(/\b(?:get|log|manage|update|edit|push|schedule|consult)_[a-z_]+\b/g) || [],
  );
  assert.ok(genannt.size >= 10, `Nur ${genannt.size} Werkzeugnamen gefunden — greift die Suche noch?`);
  const tot = [...genannt].filter((n) => !echte.has(n));
  assert.deepEqual(
    tot,
    [],
    `Der Prompt schickt das Modell zu Werkzeugen, die es nicht gibt: ${tot.join(", ")}. ` +
      "Nichts bricht dabei — der Coach folgt der Anweisung dann einfach nicht.",
  );
});

test("die Werkzeug-Beschreibung beschreibt den sache-Pfad NICHT mehr abschliessend", () => {
  // Vorher stand dort "Sachfragen (Ausruestung, Veranstaltungen, Vereine,
  // Hersteller)" — eine Klammerliste liest sich wie eine Aufzaehlung aller
  // erlaubten Faelle, und Wetter, Orte und Preise standen nicht darin.
  const d = FRAMEWORK_TOOL.description;
  assert.match(d, /NICHT abschliessend/);
  assert.match(d, /statt zu schaetzen/);
});

test("REGRESSION: die Wissens-Regel darueber bleibt unangetastet", () => {
  // Die Sachfragen-Regel ist eine ERGAENZUNG. Faellt der Absatz zur
  // Studienlage dabei weg, waere die urspruengliche Aufgabe kaputt.
  assert.match(coachSystemPrompt, /NACHSCHLAGEN STATT SCHAETZEN/);
  assert.match(coachSystemPrompt, /Studienlage/);
  const nachschlagen = coachSystemPrompt.indexOf("NACHSCHLAGEN STATT SCHAETZEN");
  const sachfragen = coachSystemPrompt.indexOf("SACHFRAGEN");
  assert.ok(nachschlagen < sachfragen, "Die Sachfragen-Regel verweist auf 'den Absatz darueber' — sie muss danach stehen.");
});
