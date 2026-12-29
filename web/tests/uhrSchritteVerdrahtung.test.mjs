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

// Seit dem 07.11.2026 laeuft die Erzeugung ueber mitNachbesserung (bis zu drei
// Entwuerfe, jeder kennt die Befunde des vorigen), und JEDER Entwurf geht durch
// bewerteEntwurf. Die Zusage ist dieselbe wie vorher beim Praedikat von
// mitSparModell: was dort nicht geprueft wird, loest nie einen neuen Versuch aus.
const bewertung = watchStepGen.slice(
  watchStepGen.indexOf("export function bewerteEntwurf"),
  watchStepGen.indexOf("function istBrauchbareSchritte"),
);

test("die Struktur-Treue haengt in der Bewertung jedes Entwurfs", () => {
  assert.ok(bewertung.length > 0, "bewerteEntwurf muss es geben");
  assert.match(bewertung, /istBrauchbareSchritte\(steps\)/, "das Form-Praedikat muss weiterhin da sein");
  assert.match(
    bewertung,
    /pruefeStrukturTreue\(params\.detail, n\.steps\)/,
    "die Treue-Pruefung muss in derselben Bewertung stehen, sonst laeuft sie nie",
  );
  assert.match(
    bewertung,
    /strukturBefunde\(n, \{ detail: params\.detail, durationMin: params\.durationMin/,
    "die Pruefung der GANZEN Einheit (Dauer, Aufwaermen, Rahmen) gehoert dazu",
  );
  // Und die Bewertung ist wirklich der Haken der Erzeugung, nicht nur eine
  // Funktion daneben.
  const ab = watchStepGen.indexOf("export async function generateWatchSteps");
  const gen = watchStepGen.slice(ab, watchStepGen.indexOf("\n}\n", ab));
  assert.match(gen, /const vomModell = await mitNachbesserung\(/, "die Erzeugung muss ueber mitNachbesserung laufen");
  assert.match(gen, /const bewerte = \(steps: WatchStep\[\]\): EntwurfBewertung =>[\s\S]{0,300}: bewerteEntwurf\(params, steps\);/, "mitNachbesserung muss bewerteEntwurf bekommen");
  // Seit dem 29.12.2026 (R-135): widersprechen sich Text und geplante Dauer, liest das Modell als Zweites.
  assert.match(gen, /return entscheide\(textTreu, vomModell, \(steps\) => bewerteEntwurf\(params, steps\)\);\s*$/, "was gilt, entscheidet dieselbe Bewertung");
});

test("ensureWatchPlan prueft auch eine bereits GESPEICHERTE Struktur", () => {
  // Die 45 Strukturen, die vor der Pruefung entstanden sind, liegen weiter in
  // der Datenbank. Wuerde nur die frisch erzeugte geprueft, bliebe die
  // gemeldete vom 19.09. fuer immer stumm — und die 16 falschen vom 07.11.
  // ebenso.
  //
  // Geprueft wird die ZUSAGE, nicht der Variablenname: zwischen dem
  // Funktionskopf und der Erzeugung muss die gespeicherte Struktur auf Fehler
  // der ganzen Einheit UND ueber uhrHinweis (Treue, Kraft) geprueft werden.
  const fn = watchStepGen.slice(watchStepGen.indexOf("export async function ensureWatchPlan"));
  const erzeugung = fn.indexOf("(opts?.erzeugen ?? generateWatchSteps)(");
  assert.ok(erzeugung > 0, "die Erzeugung muss ueber generateWatchSteps laufen (Tests duerfen sie ersetzen)");
  const vorErzeugung = fn.slice(0, erzeugung);
  assert.match(vorErzeugung, /fehlerVon\(gespeichert\)/, "der Zweig fuer die gespeicherte Struktur muss auf Fehler pruefen");
  assert.match(vorErzeugung, /hinweisVon\(gespeichert\)/, "und den Hinweis (Treue, Kraft) rechnen");
  assert.match(vorErzeugung, /uhrHinweis\(\{ detail: row\.detail, durationMin: row\.durationMin/, "der Hinweis kommt aus uhrHinweis mit dem Plantext");
  assert.match(vorErzeugung, /strukturBefunde\(normalisiereSchritte\(plan\), \{ detail: row\.detail, durationMin: row\.durationMin/, "die Fehler aus strukturBefunde");
});

// ── ZUSAGE 1b (07.11.2026): die geplante Dauer kommt beim Modell an ─────────
//
// Bis zum 07.11. sah das Modell nur Titel und Text. Wo der Text keine
// Gesamtdauer nannte, riet es (Noe: 60 statt 80 Min), und die Pruefung der
// ganzen Einheit braucht die Zahl ebenso. Jeder Weg zur Uhr muss sie
// mitgeben — die Planzeile hat sie (planned_workouts.duration_min).

test("die geplante Dauer und die Befunde des vorigen Entwurfs stehen im Prompt", () => {
  const fn = watchStepGen.slice(
    watchStepGen.indexOf("async function generateWatchStepsMitModell"),
    watchStepGen.indexOf("export async function ensureWatchPlan"),
  );
  assert.match(fn, /Geplante Gesamtdauer: \$\{params\.durationMin\} Min/);
  assert.match(fn, /params\.korrektur\.map\(\(k\) => `- \$\{k\}`\)/, "die Befunde muessen als Liste ins Prompt");
});

test("jeder Weg zur Uhr gibt die geplante Dauer mit", () => {
  for (const [was, datei, muster] of [
    ["Einzel-Push auf /plan", "../lib/actions.ts", /pushWorkoutToWatch\(user\.sub, \{[^}]*durationMin: workout\.durationMin/],
    ["Coach-Werkzeug", "../lib/watchPushTool.ts", /pushWorkoutToWatch\(userId, \{[^}]*durationMin: workout\.durationMin/],
    ["Fern-Ziele (Intervals.icu, Wahoo, COROS)", "../lib/uhr/zieleLauf.ts", /const alsPushZeile = [\s\S]{0,400}durationMin: r\.durationMin/],
    ["ensureWatchPlan an die Erzeugung", "../lib/watchStepGen.ts", /\(opts\?\.erzeugen \?\? generateWatchSteps\)\(\{[^}]*durationMin: row\.durationMin,[^}]*bisMs: opts\?\.bisMs/],
  ]) {
    assert.match(ohneKommentare(lies(datei)), muster, was);
  }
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
    // Seit dem 21.09.2026 mit der Sportart (Kraft-Pruefung), seit dem
    // 07.11.2026 ueber uhrHinweis mit der geplanten Dauer: dieselbe Pruefung
    // der ganzen Einheit wie vor dem Push, plus der Hinweis auf den Ersatz.
    /uhrStrukturHinweis: uhrHinweis\(\{ detail: w\.detail, durationMin: w\.durationMin, watchPlan: w\.watchPlan \}\)/,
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

test("Kraft-Pruefung und Zielwert-Plausibilitaet haengen in DERSELBEN Bewertung wie die Treue", () => {
  assert.match(bewertung, /pruefeKraftStruktur\(params\.sport, n\.steps\)/, "Uebungsnamen und Saetze muessen das starke Modell ausloesen koennen");
  assert.match(bewertung, /zielePlausibel\(params\.sport, n\.steps, params\.schwellen\)/, "Zonennummern statt bpm muessen das starke Modell ausloesen koennen");
});

test("ensureWatchPlan bereinigt die Ziele auf JEDEM Rueckgabeweg — gespeichert wie erzeugt", () => {
  // Seit dem 29.12.2026 steht die Bereinigung in wieAufDerUhr: der Vergleich mit dem Text (neuerAblauf) braucht sie auch.
  const ab = watchStepGen.indexOf("export function wieAufDerUhr");
  const fn = watchStepGen.slice(ab, watchStepGen.indexOf("\n}\n", ab));
  const ensure = watchStepGen.slice(watchStepGen.indexOf("export async function ensureWatchPlan"));
  // Seit R-79 (24.09.2026) geht der Plan zuerst durch ohnePaceBergauf, die
  // Bereinigung bekommt dessen Ergebnis — auf demselben einen Weg. Seit dem
  // 07.11.2026 vorher durch die Normalisierung, und die Bereinigung kennt
  // den Plantext (Kadenz als Ziel).
  assert.match(fn, /const norm = normalisiereSchritte\(plan\);/, "die Normalisierung muss auf jedem Rueckgabeweg greifen");
  assert.match(fn, /const berg = ohnePaceBergauf\(norm, row\.title\);/, "R-79 muss auf jedem Rueckgabeweg greifen");
  // Seit dem 16.11.2026 dazwischen: ein Leistungstest ohne Zielwert (lib/uhr/testZiel.ts).
  // Seit dem 24.12.2026 (R-149) dazwischen: hat er EINE Groesse festgelegt, fallen die anderen Ziele weg.
  // Hat er nichts festgelegt, gilt die Kennzeichnung im Text («zur Kontrolle»), im Hauptteil.
  assert.match(fn, /const nurEine =\s*\(opts\?\.fuehrt\s*\? schritteOhneZiele\(berg\.plan, fremdeGroessen\(opts\.fuehrt\)\)/, "die eine festgelegte Groesse muss auf jedem Rueckgabeweg greifen");
  assert.match(fn, /\? schritteOhneZiele\(berg\.plan, fremdeGroessen\(lautText\), true\)\s*: null\) \?\? berg\.plan;/, "die Kennzeichnung im Text muss auf jedem Rueckgabeweg greifen");
  assert.match(fn, /const test = uhrTestOhneZiel\(nurEine, row\.title\);/, "der Test ohne Zielwert muss auf jedem Rueckgabeweg greifen");
  assert.match(fn, /bereinigeZiele\(test\.plan, opts\?\.schwellen, \{ kadenzText: row\.detail \}\)/, "die Bereinigung muss auf dem einen Weg liegen");
  // Seit R-150 zuletzt: keine Kadenz in den Schritten, die der Text nicht nennt.
  assert.match(fn, /return \{ plan: nenntKadenz\(row\.detail\) \? b\.plan : schritteOhneKadenz\(b\.plan\),/, "die Kadenz-Bereinigung muss auf jedem Rueckgabeweg greifen");
  // Kein Rueckgabeweg mit einem rohen Plan: jedes `ok: true` laeuft ueber
  // die Hilfsfunktion, die bereinigt.
  assert.match(ensure, /const fertig = [\s\S]{0,200}const \{ plan: bereinigt, verluste \} = wieAufDerUhr\(plan, row, opts\);/, "die Hilfsfunktion muss bereinigen");
  const rohe = ensure.match(/return \{\s*ok: true(?: as const)?,\s*watchPlan: (?!bereinigt\b)/g) ?? [];
  assert.equal((ensure.match(/watchPlan: bereinigt\b/g) ?? []).length, 1, "genau ein Rueckgabeweg traegt den bereinigten Plan");
  assert.equal(rohe.length, 0, `ein Rueckgabeweg umgeht die Bereinigung: ${rohe.join(" | ")}`);
});

test("beide Aufrufer geben ensureWatchPlan die Schwellen als Zahlen mit", () => {
  // Ohne sie gelten nur die absoluten Grenzen — und "Puls 80-90" (46-51 % LTHR)
  // waere als Laufziel durchgegangen.
  assert.match(struktur, /ensureWatchPlan\(row, vorgabe\.text, userId, \{[^}]*schwellen: lage\.schwellen/, "lib/uhr/struktur.ts (Einzel-Push, .fit, Fern-Ziele)");
  assert.match(garminWorkouts, /ensureWatchPlan\(w, vorgabe\.text, userId, \{[^}]*schwellen: lage\.schwellen/, "lib/garminWorkouts.ts (Bulk-Push)");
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
  assert.match(bulk, /ensureWatchPlan\(w, vorgabe\.text, userId, \{[^}]*neuBeiUnvollstaendig: "einmal"/, "ohne 'einmal' pusht der Bulk die zehnmal-Interval-Struktur unveraendert");
  const fn = watchStepGen.slice(watchStepGen.indexOf("export async function ensureWatchPlan"));
  assert.match(fn, /neuBeiUnvollstaendig === "einmal" && !gespeichert\.nachgebaut/, "der eine Versuch haengt am Feld nachgebaut");
  assert.match(fn, /const nachgebaut = gespeichert \? new Date\(\)/, "nach dem Neubau muss das Feld gesetzt werden, sonst baut jeder Lauf erneut");
  assert.match(fn, /\.\.\.\(nachgebaut \? \{ nachgebaut \} : \{\}\)/, "und die neue Struktur muss es tragen");
});
