// Waechter fuer die zwei Zusagen, die am 19.09.2026 beide nicht gehalten haben.
//
// Sie pruefen ZUSAGEN, nicht Formulierungen: nicht "steht das Wort X im
// Quelltext", sondern "wird die Pruefung wirklich als Haken benutzt" und
// "kommt die userId wirklich beim Aufruf an". Ein Waechter, der eine
// Formulierung festnagelt, bleibt gruen, sobald jemand sie umbenennt — und
// genau davon hat dieses Projekt schon zu viele gesehen.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
/** Kommentare raus — sonst erfuellt ein Kommentar, der die alte Zeile zitiert, den Waechter. */
const ohneKommentare = (s) =>
  s
    .split("\n")
    .filter((z) => !z.trim().startsWith("//") && !z.trim().startsWith("*") && !z.trim().startsWith("/*"))
    .join("\n");

const watchStepGen = ohneKommentare(lies("../lib/watchStepGen.ts"));
const struktur = ohneKommentare(lies("../lib/uhr/struktur.ts"));
const garminWorkouts = ohneKommentare(lies("../lib/garminWorkouts.ts"));
const plan = ohneKommentare(lies("../lib/plan.ts"));

// ── ZUSAGE 1: die Struktur-Treue ist ein HAKEN, kein Kommentar ──────────────
//
// mitSparModell laeuft das guenstige Modell und prueft das Ergebnis; faellt
// die Pruefung durch, laeuft das starke. Steht pruefeStrukturTreue NICHT in
// diesem Praedikat, merkt niemand, wenn die Struktur fehlt — genau der Zustand
// vor dem 19.09.

test("die Struktur-Treue haengt im Pruef-Praedikat von mitSparModell", () => {
  // Das Praedikat ist das zweite Argument nach dem Modell-Callback.
  const stelle = watchStepGen.indexOf("istBrauchbareSchritte(r.steps)");
  assert.ok(stelle >= 0, "das Form-Praedikat muss weiterhin da sein");
  const zeile = watchStepGen.slice(stelle, watchStepGen.indexOf("\n", stelle));
  assert.match(
    zeile,
    /pruefeStrukturTreue\(params\.detail, r\.steps\)\.treu/,
    "die Treue-Pruefung muss im SELBEN Praedikat stehen, sonst laeuft sie nie",
  );
});

test("ensureWatchPlan prueft auch eine bereits GESPEICHERTE Struktur", () => {
  // Die 45 Strukturen, die vor der Pruefung entstanden sind, liegen weiter in
  // der Datenbank. Wuerde nur die frisch erzeugte geprueft, bliebe die
  // gemeldete vom 19.09. fuer immer stumm.
  //
  // Geprueft wird die ZUSAGE, nicht der Variablenname: irgendwo zwischen dem
  // Funktionskopf und der Erzeugung muss die Treue mit row.detail geprueft
  // werden. Eine frueher hier stehende Regex nagelte "row.watchPlan.steps"
  // fest und fiel um, als die Variable "gespeichert" hiess — obwohl die
  // Zusage unveraendert galt.
  const fn = watchStepGen.slice(watchStepGen.indexOf("export async function ensureWatchPlan"));
  const vorErzeugung = fn.slice(0, fn.indexOf("generateWatchSteps("));
  assert.match(
    vorErzeugung,
    /pruefeStrukturTreue\(\s*row\.detail\s*,/,
    "der Zweig fuer die gespeicherte Struktur muss selbst pruefen",
  );
});

// ── ZUSAGE 2: der Aufruf ist sichtbar ───────────────────────────────────────
//
// api_usage.user_id ist NOT NULL. Fehlt die userId, wirft der Insert, und
// protokolliereNutzung faengt ihn im catch ab: der Aufruf kostet Geld und
// steht nirgends. So war es bis zum 19.09. fuer JEDEN Uhr-Schritt-Aufruf —
// null Zeilen mit dem Label "uhr-schritte" in der gesamten Historie.

test("generateWatchSteps gibt die userId an den Modellaufruf weiter", () => {
  const fn = watchStepGen.slice(
    watchStepGen.indexOf("async function generateWatchStepsMitModell"),
    watchStepGen.indexOf("export async function ensureWatchPlan"),
  );
  assert.match(fn, /label: "uhr-schritte"/, "das Label muss bleiben, daran haengt die Auswertung");
  assert.match(fn, /userId: params\.userId/, "ohne diese Zeile wirft der Insert und der Aufruf ist unsichtbar");
});

test("die Modellwahl laeuft ueber den Athleten, nicht global", () => {
  assert.match(
    watchStepGen,
    /routeFuerAthlet\(params\.userId,/,
    "mit undefined greift weder die Modellwahl des Athleten noch sein Budget",
  );
});

test("beide Aufrufer reichen die userId an ensureWatchPlan durch", () => {
  // Das DRITTE Argument ist die userId — was danach folgt (Optionen), ist dem
  // Waechter egal. Die frueher hier stehende Regex verlangte die schliessende
  // Klammer direkt nach userId und fiel um, sobald ein Options-Objekt dazukam.
  for (const [was, quelle] of [
    ["Bulk-Push", garminWorkouts],
    ["Einzel-Weg ueber lib/uhr/struktur.ts", struktur],
  ]) {
    const aufrufe = [...quelle.matchAll(/ensureWatchPlan\(([^)]*)\)/g)].map((m) => m[1]);
    assert.ok(aufrufe.length > 0, `${was}: kein Aufruf von ensureWatchPlan gefunden`);
    for (const args of aufrufe) {
      const teile = args.split(",").map((s) => s.trim());
      assert.equal(teile[2], "userId", `${was}: die userId muss das dritte Argument sein (war: ${args})`);
    }
  }
});

// ── ZUSAGE 3: der Athlet sieht es ───────────────────────────────────────────

test("die Plan-Aufloesung rechnet den Hinweis fuer jede Zeile", () => {
  assert.match(
    plan,
    // Seit dem 21.09.2026 mit der Sportart als drittem Argument: daran haengt
    // die Kraft-Pruefung (Uebungsnamen, gefaltete Saetze).
    /uhrStrukturHinweis: strukturHinweisOderNull\(w\.detail, w\.watchPlan\?\.steps, w\.watchPlan\?\.sport\)/,
    "zur Lesezeit in ladePlanSicht — die EINE Aufloesung, nicht bei jedem Aufrufer einzeln",
  );
});

test("ein unvollstaendiger Push meldet den Verlust, statt ihn zu verschweigen", () => {
  const fn = garminWorkouts.slice(garminWorkouts.indexOf("export async function pushWorkoutToWatch"));
  assert.match(
    fn.slice(0, 3000),
    /strukturHinweis[\s\S]{0,300}art: "struktur"/,
    "der Hinweis muss als Verlust mitgehen — der Kanal, den /plan und das Coach-Werkzeug bereits lesen",
  );
});

// ── Die Regel steht auch im Prompt ──────────────────────────────────────────

test("die Prompt-Regel nennt die Falle, an der das Modell gescheitert ist", () => {
  const regeln = lies("../lib/watchStepGen.ts");
  assert.match(regeln, /darin/, '"darin 6 Antritte" war der gemeldete Fall');
  assert.match(regeln, /Wiederholungszahl aus dem Text MUSS/, "die Forderung muss unmissverstaendlich sein");
});

// ── ZUSAGEN 4 und 5 (21.09.2026): Kraft-Pruefung und Zielwert-Bereinigung ──
//
// Dieselbe Klasse wie oben: eine Pruefung, die nicht im Praedikat haengt,
// laeuft nie; eine Bereinigung, die nur EIN Rueckgabeweg nimmt, laesst die
// gespeicherten Strukturen (dort lagen alle 21 unplausiblen Ziele) stehen.

test("Kraft-Pruefung und Zielwert-Plausibilitaet haengen im SELBEN Praedikat wie die Treue", () => {
  const stelle = watchStepGen.indexOf("istBrauchbareSchritte(r.steps)");
  const zeile = watchStepGen.slice(stelle, watchStepGen.indexOf("\n", stelle));
  assert.match(zeile, /pruefeKraftStruktur\(params\.sport, r\.steps\)\.ok/, "Uebungsnamen und Saetze muessen das starke Modell ausloesen koennen");
  assert.match(zeile, /zielePlausibel\(params\.sport, r\.steps, params\.schwellen\)/, "Zonennummern statt bpm muessen das starke Modell ausloesen koennen");
});

test("ensureWatchPlan bereinigt die Ziele auf JEDEM Rueckgabeweg — gespeichert wie erzeugt", () => {
  const fn = watchStepGen.slice(watchStepGen.indexOf("export async function ensureWatchPlan"));
  // Seit R-79 (24.09.2026) geht der Plan zuerst durch ohnePaceBergauf, die
  // Bereinigung bekommt dessen Ergebnis — auf demselben einen Weg.
  assert.match(fn, /const berg = ohnePaceBergauf\(plan, row\.title\);/, "R-79 muss auf jedem Rueckgabeweg greifen");
  assert.match(fn, /bereinigeZiele\(berg\.plan, opts\?\.schwellen\)/, "die Bereinigung muss in ensureWatchPlan liegen");
  // Kein Rueckgabeweg mit einem rohen Plan: jedes `ok: true` laeuft ueber
  // die Hilfsfunktion, die bereinigt.
  const rohe = fn.match(/return \{\s*ok: true,\s*watchPlan: (?!b\.plan)/g) ?? [];
  assert.equal(rohe.length, 0, `ein Rueckgabeweg umgeht die Bereinigung: ${rohe.join(" | ")}`);
});

test("beide Aufrufer geben ensureWatchPlan die Schwellen als Zahlen mit", () => {
  // Ohne sie gelten nur die absoluten Grenzen — und "Puls 80-90" (46-51 % LTHR)
  // waere als Laufziel durchgegangen.
  assert.match(struktur, /ensureWatchPlan\(row, lage\.text, userId, \{[^}]*schwellen: lage\.schwellen/, "lib/uhr/struktur.ts (Einzel-Push, .fit, Fern-Ziele)");
  assert.match(garminWorkouts, /ensureWatchPlan\(w, thresholds, userId, \{[^}]*schwellen: lage\.schwellen/, "lib/garminWorkouts.ts (Bulk-Push)");
});

test("das Push-Werkzeug bietet dem Modell den slot an — sonst ist die zweite Einheit eines Doppeltags unerreichbar", () => {
  const werkzeug = ohneKommentare(lies("../lib/watchPushTool.ts"));
  const schema = werkzeug.slice(werkzeug.indexOf("input_schema"), werkzeug.indexOf("required: [\"action\"]"));
  assert.match(schema, /slot: \{[^}]*enum: \["am", "pm"\]/, "der Handler liest slot; das Schema muss es unter additionalProperties:false auch anbieten");
});

// ── ZUSAGEN 6 und 7 (23.09.2026): Kraft nach Garmins Art, einmaliger Neubau ──

test("der Kraft-Katalog haengt im Push: Anreicherung im Payload-Bau, Rueckfall ohne Katalog bei einer Ablehnung", () => {
  const bau = garminWorkouts.slice(garminWorkouts.indexOf("export async function buildCreateWorkoutInput"), garminWorkouts.indexOf("function istAblehnung"));
  assert.match(bau, /bereichereKraftPayload\(roh, plan\)/, "ohne die Anreicherung steht auf der Uhr wieder 'Interval 2:00'");
  const push = garminWorkouts.slice(garminWorkouts.indexOf("async function pushWorkoutOhneSperre"));
  assert.match(push.slice(0, 5000), /\{ katalog: false \}/, "der zweite Versuch ohne Katalog muss im Push-Pfad liegen");
  assert.match(push.slice(0, 5000), /kraft && istAblehnung\(err\)/, "und nur bei Kraft und nur bei einer Ablehnung greifen");
});

test("der Bulk-Push baut eine Struktur mit Befund EINMAL neu, ensureWatchPlan merkt sich den Versuch", () => {
  const bulk = garminWorkouts.slice(garminWorkouts.indexOf("export async function pushEligibleWorkoutsToWatch"));
  assert.match(bulk, /ensureWatchPlan\(w, thresholds, userId, \{[^}]*neuBeiUnvollstaendig: "einmal"/, "ohne 'einmal' pusht der Bulk die zehnmal-Interval-Struktur unveraendert");
  const fn = watchStepGen.slice(watchStepGen.indexOf("export async function ensureWatchPlan"));
  assert.match(fn, /neuBeiUnvollstaendig === "einmal" && !gespeichert\.nachgebaut/, "der eine Versuch haengt am Feld nachgebaut");
  assert.match(fn, /nachgebaut: new Date\(\)/, "nach dem Neubau muss das Feld gesetzt werden, sonst baut jeder Lauf erneut");
});
