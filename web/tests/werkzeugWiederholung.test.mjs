// Eine Zeitueberschreitung durfte die Werkzeuge nicht mehr still abschalten.
//
// ── DER VORFALL ────────────────────────────────────────────────────────────
// Am 26.08.2026 fragte der Athlet ueber Telegram: "Siehst du jetzt die strava
// segmente von heute?" Der Coach antwortete woertlich:
//
//   "Nein ... Ich habe schlicht kein Werkzeug, um in deine Strava-Segmente zu
//    schauen; das bleibt deine App."
//
// get_strava_segment war zu diesem Zeitpunkt seit einer Stunde deployt. Der
// Zug-Log zeigte: rounds 1, calls 2, tools [], error "Runde 1: deepseek ...
// hat innerhalb der Frist nicht geantwortet."
//
// Die Kette: Runde 1 MIT Werkzeugen riss die 60-Sekunden-Frist -> der
// Rueckfall lief mit tool_choice "none" -> das Modell konnte nichts aufrufen
// und schloss daraus, es HABE kein Werkzeug. Beides war falsch behandelt:
// der Abbruch (ein Transportfehler) beendete die Werkzeug-Nutzung fuer den
// ganzen Zug, und das Modell bekam keinen Hinweis, warum.
//
// Dieser Test haelt beide Korrekturen fest, in BEIDEN Zwillingen
// (lib/chatbot.ts fuer Messenger, app/api/coach/route.ts fuer Web) — die
// laufen seit jeher auseinander, wenn man sie nicht zusammen prueft.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const ZWILLINGE = [
  ["Messenger", lies("../lib/chatbot.ts")],
  ["Web", lies("../app/api/coach/route.ts")],
];

test("ein Frist-Abbruch wiederholt EINMAL mit Werkzeugen", async (t) => {
  for (const [name, s] of ZWILLINGE) {
    await t.test(name, () => {
      assert.match(s, /werkzeugWiederholt/, "kein Wiederholungs-Merker");
      assert.match(s, /istZeitueberschreitung\(toolErr\)/, "der Abbruch wird nicht als solcher erkannt");

      // Nur EINMAL: ohne die Bedingung wuerde ein dauerhaft haengender
      // Anbieter die Runden verbrauchen, bis das Zeitbudget reisst.
      assert.match(s, /!werkzeugWiederholt/, "die Wiederholung ist nicht auf einmal begrenzt");
      assert.match(s, /werkzeugWiederholt = true/, "der Merker wird nie gesetzt");

      // NICHT bei erschoepftem Zeitbudget: dort ist die Zeit der Invocation
      // alle, ein weiterer Versuch koennte gar nicht mehr starten.
      assert.match(s, /name === "ZeitbudgetErschoepft"/, "ZeitbudgetErschoepft wird nicht ausgenommen");

      // Und die Wiederholung muss eine ZUSAETZLICHE Runde bekommen, sonst
      // verbraucht sie eine, die fuer echte Werkzeug-Aufrufe gedacht war.
      const zweig = s.slice(s.indexOf("fristGerissen"), s.indexOf("fristGerissen") + 700);
      assert.match(zweig, /extraRunden \+= 1/, "die Wiederholung bekommt keine eigene Runde");
      assert.match(zweig, /continue;/, "es wird nicht wiederholt, sondern abgebrochen");
    });
  }
});

test("die Wiederholung ist im Zug-Log sichtbar", async (t) => {
  for (const [name, s] of ZWILLINGE) {
    await t.test(name, () => {
      // Ohne das waere von aussen nicht unterscheidbar, ob der Anbieter
      // gelegentlich haengt oder dauerhaft — genau die Frage, an der die
      // naechste Entscheidung ueber Frist und Modell haengt.
      assert.match(s, /turnLog\.werkzeugWiederholung = true/, `${name}: die Wiederholung wird nicht protokolliert`);
    });
  }
  const schema = lies("../db/schema.ts");
  assert.match(schema, /werkzeugWiederholung\?: boolean/, "das Feld fehlt im CoachTurnLog-Typ");
});

test("der werkzeuglose Rueckfall sagt dem Modell, WARUM", async (t) => {
  const coach = lies("../lib/coach.ts");

  await t.test("der Hinweis existiert und verbietet die falsche Aussage", () => {
    assert.match(coach, /export const WERKZEUG_AUSFALL_HINWEIS/, "der Hinweis fehlt");
    const i = coach.indexOf("export const WERKZEUG_AUSFALL_HINWEIS");
    const text = coach.slice(i, i + 900);
    // Das ist der Kern: "existiert nicht" gegen "gerade nicht erreichbar".
    assert.match(text, /EXISTIEREN/, "der Hinweis sagt nicht, dass die Werkzeuge existieren");
    assert.match(text, /NIE, du haettest kein Werkzeug/, "die falsche Aussage wird nicht ausdruecklich verboten");
  });

  for (const [name, s] of ZWILLINGE) {
    await t.test(`${name}: der Hinweis geht auch wirklich mit`, () => {
      assert.match(s, /WERKZEUG_AUSFALL_HINWEIS/, "der Hinweis wird nicht verwendet");
      // NACH den gecachten Bloecken angehaengt — sonst waere der Prefix ein
      // anderer und der gemeinsame Cache-Kopf jedes Mal entwertet.
      assert.match(
        s,
        /\.\.\.(systemBlocks|coachSystemBlocks\(systemSuffix\)),\s*\{ type: "text" as const, text: WERKZEUG_AUSFALL_HINWEIS \}/,
        "der Hinweis steht nicht hinter den gecachten Bloecken",
      );
    });
  }
});

test("der Rueckfall schaltet Werkzeuge ab, entfernt sie aber nicht", async (t) => {
  // Regression: `tools` wegzulassen gilt als geaenderte Werkzeug-Definition
  // und verwirft Werkzeug-, System- UND Nachrichten-Cache. tool_choice "none"
  // erreicht denselben Zweck und entwertet nur den Nachrichten-Cache.
  for (const [name, s] of ZWILLINGE) {
    await t.test(name, () => {
      const i = s.indexOf('toolChoice: { type: "none" as const }');
      assert.ok(i > 0, "kein tool_choice none im Rueckfall");
      const block = s.slice(Math.max(0, i - 400), i);
      // Der Aufruf traegt seit dem 28.08. ein Argument (die verbundenen Apps,
      // siehe lib/coachTools.ts) — geprueft wird deshalb, DASS tools mitgeht,
      // nicht mit welchem Wortlaut.
      assert.match(block, /tools: coachTools\(/, "die Werkzeuge werden weggelassen statt abgeschaltet");
    });
  }
});

test("die Fristen passen zueinander", () => {
  const a = lies("../lib/llm/aufruf.ts");
  const or = Number(/OPENROUTER_FRIST_MS = Number\(process\.env\.OPENROUTER_FRIST_MS \|\| "(\d+)"\)/.exec(a)?.[1]);
  const budget = Number(/MESSENGER_BUDGET_MS = ([\d_]+)/.exec(lies("../lib/llm/kontext.ts"))?.[1].replace(/_/g, ""));
  assert.ok(or > 0 && budget > 0, "eine der Konstanten ist nicht mehr lesbar");

  // Zwei Versuche MIT Werkzeugen plus der werkzeuglose Rueckfall muessen in
  // das Zeitbudget der Invocation passen — sonst ist die Wiederholung eine
  // Zusage, die im schlechtesten Fall nicht eingeloest wird.
  assert.ok(
    or * 2 < budget,
    `zwei Versuche a ${or} ms passen nicht in das Budget von ${budget} ms`,
  );
});
