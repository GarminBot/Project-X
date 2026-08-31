// Phase 1 des Recherche-Auftrags: der Coach darf mitdenken, muss aber
// kenntlich machen, WIE sicher eine Aussage ist.
//
// Warum das einen Waechter braucht: die Regel wirkt ausschliesslich ueber
// Prompt-Text. Faellt sie bei einer kuenftigen Kuerzung weg, bricht nichts —
// der Coach wird nur wieder zu dem Vorleser, der die Aenderung ausgeloest hat,
// und das faellt erst Wochen spaeter im Gespraech auf. Genau die Fehlerklasse,
// gegen die dieses Projekt sonst Guard-Tests schreibt.
//
// Der wertvollste Teil steht unten unter VERWEIS: der Abschnitt "## Woher
// deine Aussagen kommen" schickt das Modell woertlich zu einem anderen
// Abschnitt weiter. Wird der umbenannt, zeigt der Verweis ins Leere, und der
// Prompt behauptet dann eine Regel, die er nirgends erklaert. Ein toter
// Verweis im Prompt ist von aussen unsichtbar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { coachSystemPrompt } from "../lib/coach.ts";

const VERWEIS_ZIEL = "## Was du weisst, und wie sicher";

test("die drei Wissensstufen stehen im Prompt", () => {
  for (const stufe of ["GERECHNET", "BELEGT", "EINSCHAETZUNG"]) {
    assert.ok(
      coachSystemPrompt.includes(stufe),
      `Stufe ${stufe} fehlt — ohne sie kann der Coach nicht kennzeichnen, wie sicher eine Aussage ist.`,
    );
  }
});

test("VERWEIS: der Abschnitt, auf den verwiesen wird, existiert auch", () => {
  const verweist = coachSystemPrompt.includes(`gilt der Abschnitt "${VERWEIS_ZIEL}"`);
  assert.ok(verweist, "Der Verweis aus '## Woher deine Aussagen kommen' fehlt.");
  assert.ok(
    coachSystemPrompt.includes(`\n${VERWEIS_ZIEL}\n`),
    `Der Prompt verweist auf "${VERWEIS_ZIEL}", aber diesen Abschnitt gibt es nicht (umbenannt?).`,
  );
});

test("REGRESSION: fuer DATEN gilt weiterhin nur der Kontext", () => {
  // Die Anti-Halluzinations-Regel aus Session 3. Phase 1 lockert sie
  // ausdruecklich NUR fuer Wissen — erfundene Trainings, Messwerte oder
  // Beschwerden bleiben verboten.
  assert.match(
    coachSystemPrompt,
    /DATEN[\s\S]{0,200}nur aus dem Athletenkontext/,
    "Die Daten-Regel wurde entschaerft — Wissen darf gelockert werden, Daten nie.",
  );
  assert.ok(coachSystemPrompt.includes("Erfinde nichts"));
});

test("die obere Stufe gewinnt, und das gerechnete Urteil bleibt verbindlich", () => {
  // E4 aus dem Auftrag: eine Einschaetzung darf ein gerechnetes Urteil nie
  // ueberstimmen. Sonst waere Phase 1 der Rueckweg in das Verhalten, das
  // Session 23 abgestellt hat (TSB -58 im Kontext, Longrun trotzdem empfohlen).
  assert.ok(coachSystemPrompt.includes("Bei Widerspruch gewinnt die obere Stufe"));
  assert.ok(coachSystemPrompt.includes("handeln tust du nach dem Urteil"));
});

test("Warum-Antworten: Kette statt Regelnummer", () => {
  assert.ok(
    coachSystemPrompt.includes("## Warum, nicht nur was"),
    "Der Abschnitt zur Erklaerbarkeit fehlt.",
  );
  assert.ok(
    coachSystemPrompt.includes('"Regel R-14 greift" ist keine'),
    "Das Gegenbeispiel fehlt — ohne es bleibt 'erklaeren' zu abstrakt.",
  );
});

test("die neuen Abschnitte halten die ASCII-Konvention des Prompts", () => {
  // Der ganze Prompt ist in Umschreibung geschrieben ("Ueberlastung" statt
  // "Überlastung"). Einzige Ausnahme ist das eine "ß" in der Regel
  // 'Schweizer Rechtschreibung heisst NUR: "ss" statt "ß"' — dort muss es
  // stehen, sonst ergibt die Regel keinen Sinn.
  const ab = coachSystemPrompt.indexOf(VERWEIS_ZIEL);
  const bis = coachSystemPrompt.indexOf("## Ergaenzungsnahrung");
  assert.ok(ab > 0 && bis > ab, "Die neuen Abschnitte stehen nicht mehr an der erwarteten Stelle.");
  const neu = coachSystemPrompt.slice(ab, bis);
  const umlaute = neu.match(/[äöüÄÖÜß]/g) || [];
  assert.deepEqual(umlaute, [], `Umlaute in den neuen Prompt-Zeilen: ${umlaute.join(" ")}`);
});
