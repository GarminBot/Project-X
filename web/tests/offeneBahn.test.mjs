// "offen=4" sagt nicht, WARUM — und der Grund lag vor und wurde weggeworfen.
//
// Der Verteiler unterscheidet drei Ausgaenge. Beim dritten ("angestossen,
// keine Antwort") stand `offen++; return null;` — die Begruendung aus
// ruftArbeiter fiel ersatzlos weg.
//
// Das trennt zwei Lagen, die sonst identisch aussehen:
//   - EIN Athlet war langsam (Frist abgelaufen) → harmlos
//   - der TRANSPORT funktioniert nicht (falsche APP_URL, Route nicht deployt)
//     → kein einziger Athlet wird bearbeitet, und zwar bei jedem Tick weiter
//
// Im zweiten Fall sind alle Bahnen offen, `errors` ist leer, und in der
// Alarmnachricht stand "Erste Meldung: (keine)". Genau das Muster dieses
// Tages: die Diagnose existiert und misst das Falsche.
//
// lib/appUrl.ts faellt ohne gesetzte Umgebungsvariable auf localhost zurueck —
// und genau diese Variable hat das Projekt schon einmal vergessen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ROUTE = readFileSync(new URL("../app/api/cron/activity-check/route.ts", import.meta.url), "utf8");
const HEARTBEAT = readFileSync(new URL("../lib/heartbeat.ts", import.meta.url), "utf8");

test("der Grund einer unbeantworteten Bahn wird behalten", async (t) => {
  await t.test("er wird gesammelt, nicht verworfen", () => {
    assert.match(ROUTE, /offeneGruende\.push\(`\$\{userId\}: keine Antwort \(\$\{ausgang\.grund\}\)`\)/);
  });

  await t.test("in einer EIGENEN Liste, nicht in errors", () => {
    // Ein offener Athlet ist kein Fehlschlag: er darf weder `ok` kippen noch
    // den Fehlerzaehler hochtreiben, sonst alarmiert ein langsamer Athlet.
    const i = ROUTE.indexOf("offen++;");
    const teil = ROUTE.slice(i, i + 200);
    assert.equal(/errors\.push/.test(teil), false, "ein offener Athlet erzeugt eine Fehlerzeile");
  });

  await t.test("die Alarmnachricht bekommt ihn trotzdem", () => {
    // Der Alarm feuert nur bei erfolgreich === 0 — genau dann ist der Grund
    // die einzige brauchbare Information.
    assert.match(ROUTE, /meldeLaufLage\("activity-check", checked, erfolgreich, \[\.\.\.errors, \.\.\.offeneGruende\]\)/);
  });

  await t.test("und die Antwort auch", () => {
    assert.match(ROUTE, /^\s*offeneGruende,$/m);
  });
});

test("/admin zeigt den Grund, ohne dass jemand auf einen Alarm wartet", async (t) => {
  await t.test("die Puls-Zeile kann einen Klartext-Hinweis tragen", () => {
    assert.match(HEARTBEAT, /hinweis\?: string;/);
    assert.match(HEARTBEAT, /zahlen\.hinweis \? `— \$\{zahlen\.hinweis\.slice\(0, 160\)\}` : null/);
  });

  await t.test("gesetzt genau dann, wenn die Zahlen allein nutzlos sind", () => {
    // offen > 0 UND erfolgreich === 0 — bei einem einzelnen langsamen Athleten
    // unter acht waere der Hinweis nur Rauschen.
    assert.match(ROUTE, /offen > 0 && erfolgreich === 0\s*\?\s*offeneGruende\[0\]/);
  });

  await t.test("und Vercels eigener Cron sagt, dass er es ist", () => {
    // Er re-exportiert denselben Handler und schreibt damit in DIESELBE Zeile,
    // laeuft aber bewusst sequenziell. Ohne den Hinweis saehe man "bahnen=1"
    // und hielte den Fan-out fuer abgeschaltet.
    assert.match(ROUTE, /Vercel-Cron \(sequenziell\), nicht der 10-Minuten-Takt/);
  });
});

test("die Fehlerspur zeigt ueberall die Ursache, nicht das SQL", async (t) => {
  // Dieselbe Luecke hat einen Kalender zwoelf Tage lang unsichtbar
  // ausfallen lassen. Sie bestand an sechs weiteren Stellen.
  const sync = readFileSync(new URL("../lib/sync.ts", import.meta.url), "utf8");
  const actions = readFileSync(new URL("../lib/actions.ts", import.meta.url), "utf8");

  await t.test("in allen Spur-Schreibern von lib/sync.ts", () => {
    // Polar (Trainings, Gesundheit, Gewicht) und Suunto (Trainings, Schlaf).
    // Alle fuenf schreiben in eine Spur, die auf 200 Zeichen gekuerzt wird.
    assert.equal(
      /const text = err instanceof Error \? err\.message : String\(err\);/.test(sync),
      false,
      "in lib/sync.ts schreibt noch eine Stelle die rohe Meldung",
    );
    assert.ok((sync.match(/fehlerText\(err\)/g) ?? []).length >= 6);
  });

  await t.test("und am manuellen Knopf, wo ein Mensch davorsteht", () => {
    assert.match(actions, /syncError = fehlerText\(err\) \|\| "Sync fehlgeschlagen\."/);
  });
});

test("der erledigte Fan-out-Auftrag steht nicht mehr als offen im Code", async (t) => {
  const budget = readFileSync(new URL("../lib/cronBudget.ts", import.meta.url), "utf8");

  await t.test("die alte Handlungsanweisung ist als erledigt markiert", () => {
    // lib/fanout.ts zitiert diesen Absatz als Auftrag. Wer die Datei in einem
    // Monat liest, baut ihn sonst ein zweites Mal.
    assert.match(budget, /BEIDE FOLGERUNGEN VON DAMALS SIND INZWISCHEN ERLEDIGT/);
    assert.equal(
      /Der richtige Hebel bei mehr Konten ist deshalb nicht die Reserve, sondern\s*\n\s*\/\/ erst Beobachtbarkeit und dann ggf\. Fan-out/.test(budget),
      false,
      "der Absatz steht noch als offene Handlungsanweisung da",
    );
  });

  await t.test("die Rechnung darueber bleibt aber stehen", () => {
    // Sie ist die Begruendung dafuer, warum die Reserve NICHT gedeckelt wird.
    assert.match(budget, /passen 4 von 4 Athleten nur bis D <= ~13 s/);
  });
});
