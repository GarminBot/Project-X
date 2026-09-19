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
    /uhrStrukturHinweis: strukturHinweisOderNull\(w\.detail, w\.watchPlan\?\.steps\)/,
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
