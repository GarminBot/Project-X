// Guard: der Katalog im System-Prompt und die tatsaechlich mitgeschickten
// Werkzeuge duerfen nicht auseinanderlaufen — und es duerfen nie wieder
// welche zurueckgehalten werden.
//
// ── WOFUER DIESER TEST DA IST ──────────────────────────────────────────────
// Am 26.08.2026 fragte der Athlet nach seinen Strava-Segmenten. Der Coach
// konnte nicht antworten, obwohl get_strava_segment seit Wochen existierte:
// coachTools() filterte im Normalfall (`werkzeugeNachladen = 0`) genau die
// Live-Werkzeuge heraus. Ein Werkzeug, das der Coach nicht sieht, ist fuer den
// Athleten dasselbe wie eines, das es nicht gibt — und von aussen ist der
// Unterschied nicht erkennbar. Genau deshalb faellt es erst nach Wochen auf.
//
// Der Test prueft beide Richtungen: kein Werkzeug ohne Katalogeintrag (der
// Coach wuesste nicht, wann er es nimmt), und kein Katalogeintrag ohne
// Werkzeug (der Prompt verspricht etwas, das es nicht gibt).

import assert from "node:assert/strict";
import test from "node:test";
import { coachTools, COACH_TOOLS } from "../lib/coachTools.ts";
import { WERKZEUG_KATALOG, werkzeugKatalogText } from "../lib/werkzeugKatalog.ts";
import { coachSystemBlocks } from "../lib/coach.ts";

test("coachTools schickt ALLE Werkzeuge mit — ohne Zurueckhaltung", () => {
  const werkzeuge = coachTools();
  assert.equal(
    werkzeuge.length,
    COACH_TOOLS.length,
    "coachTools() muss dieselbe Menge liefern wie COACH_TOOLS — kein Filter, keine Auswahl",
  );

  // defer_loading haelt ein Werkzeug aus dem Prompt-Prefix zurueck; es ist
  // dann nur ueber eine Regex-Suche erreichbar, die das Modell selbst
  // ausloesen muss. Bei einem Fremdmodell (OpenRouter) gibt es diese Suche
  // gar nicht, dort waere das Werkzeug dauerhaft tot.
  const zurueckgehalten = werkzeuge.filter(
    (t) => t.defer_loading === true,
  );
  assert.deepEqual(
    zurueckgehalten.map((t) => t.name),
    [],
    "kein Werkzeug darf defer_loading tragen",
  );

  // Das Suchwerkzeug selbst hat ohne defer_loading keinen Zweck und kostet
  // nur Platz.
  const suche = werkzeuge.filter((t) =>
    String(t.type ?? "").startsWith("tool_search"),
  );
  assert.deepEqual(suche, [], "ohne Nachladen gehoert kein Suchwerkzeug in die Liste");
});

test("jedes Werkzeug hat einen Katalogeintrag und umgekehrt", () => {
  const imAufruf = new Set(coachTools().map((t) => t.name).filter(Boolean));
  const imKatalog = new Set(WERKZEUG_KATALOG.map((e) => e.name));

  const ohneEintrag = [...imAufruf].filter((n) => !imKatalog.has(n)).sort();
  assert.deepEqual(
    ohneEintrag,
    [],
    `Werkzeug(e) ohne Katalogeintrag: ${ohneEintrag.join(", ")} — der Coach weiss dann nicht, wann er sie nimmt. Eintrag in lib/werkzeugKatalog.ts ergaenzen.`,
  );

  const ohneWerkzeug = [...imKatalog].filter((n) => !imAufruf.has(n)).sort();
  assert.deepEqual(
    ohneWerkzeug,
    [],
    `Katalogeintrag ohne Werkzeug: ${ohneWerkzeug.join(", ")} — der Prompt verspricht etwas, das nicht mitgeschickt wird.`,
  );
});

test("der Katalog nennt jedes Werkzeug mit Zweck und Anlass", () => {
  for (const e of WERKZEUG_KATALOG) {
    assert.ok(e.wofuer.trim().length > 20, `${e.name}: "wofuer" ist zu duenn`);
    assert.ok(e.wann.trim().length > 15, `${e.name}: "wann" ist zu duenn`);
    assert.ok(e.gruppe, `${e.name}: keine Gruppe`);
  }
  // Keine doppelten Namen — sonst steht dasselbe Werkzeug zweimal im Prompt.
  const namen = WERKZEUG_KATALOG.map((e) => e.name);
  assert.equal(new Set(namen).size, namen.length, "doppelter Name im Katalog");
});

test("die Beschreibung kommt vom Werkzeug, nicht doppelt aus dem Katalog", () => {
  // Seit dem 26.08. rendert der Katalog `wofuer` NICHT mehr: es sagte
  // fast wortgleich dasselbe wie die description des Werkzeugs, und die
  // geht ohnehin mit (gemessen 2'524 gegen 3'494 Tokens). Damit das Modell
  // trotzdem immer erfaehrt, WAS ein Werkzeug tut, muss jede description
  // da sein — sonst faellt mit wofuer die letzte Beschreibung weg.
  const ohne = coachTools()
    .filter((t) => !t.description || t.description.trim().length < 20)
    .map((t) => t.name);
  assert.deepEqual(ohne, [], `Werkzeug(e) ohne brauchbare description: ${ohne.join(", ")}`);

  const text = werkzeugKatalogText();
  // Und der Katalog darf die Dopplung nicht wieder einfuehren.
  assert.ok(!text.includes("Wofuer:"), "wofuer wird wieder gerendert — das ist die Dopplung, die entfernt wurde");

  // Was er stattdessen tragen MUSS: den Anlass und die Fallstricke.
  const mitAchtung = WERKZEUG_KATALOG.filter((e) => e.achtung);
  assert.ok(mitAchtung.length > 10, "kaum noch Fallstricke im Katalog");
  for (const e of mitAchtung) {
    assert.ok(text.includes(e.achtung), `Achtung fehlt im gerenderten Katalog: ${e.name}`);
  }
  for (const e of WERKZEUG_KATALOG) {
    assert.ok(text.includes(e.wann), `der Anlass fehlt im gerenderten Katalog: ${e.name}`);
  }
});
test("der gerenderte Text nennt jedes Werkzeug und sagt, dass alle geladen sind", () => {
  const text = werkzeugKatalogText();
  for (const e of WERKZEUG_KATALOG) {
    assert.ok(text.includes(`**${e.name}**`), `${e.name} fehlt im gerenderten Katalog`);
  }
  // Der Satz, der die Fehlannahme "ich muss erst suchen" ausschliesst.
  assert.match(text, /bei JEDER Nachricht zur Verfuegung/);
  assert.match(text, /^## Deine Werkzeuge/m);
});

test("der Katalog steht im System-Prompt, nicht nur in seiner Datei", () => {
  // Ohne das waere der Katalog totes Kapital: die Werkzeug-Definitionen
  // allein sind eine Referenz, keine Anleitung.
  const system = coachSystemBlocks().map((b) => b.text).join("\n");
  assert.ok(system.includes("## Deine Werkzeuge"), "Katalog fehlt im System-Prompt");
  // Der ausloesende Fall war get_strava_segment; seit dem 23.12.2026 gibt es keine Strava-Abrufe
  // mehr (lib/stravaGrenze.ts), die Zusage gilt fuer jedes Live-Werkzeug.
  assert.ok(system.includes("get_whoop_recovery"), "ein Live-Werkzeug fehlt im Prompt");
  assert.ok(!system.includes("get_strava_"), "der Prompt verspricht einen Strava-Abruf");
});
