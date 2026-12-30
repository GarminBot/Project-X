// Die EINE Werkzeug-Runde fuer proaktive Nachrichten (lib/proaktivRunde.ts).
//
// Was diese Tests festhalten: (1) ohne Werkzeug-Aufruf bleibt es bei EINEM
// Modellaufruf (die Runde darf einen Hintergrund-Job nie grundlos verteuern);
// (2) ein tool_use wird ausgefuehrt und der Abschluss-Aufruf traegt tools +
// tool_choice "none" — der Session-38-Befund: ein Verlauf mit
// tool_use/tool_result-Bloecken OHNE tools-Feld ist bei Anthropic ein 400er,
// und genau so stand es vorher im Abschluss-Aufruf von lib/sync.ts;
// (3) leere Text-Bloecke werden gefiltert, bevor die Antwort als Input
// zurueckgeht (die 400er-Klasse aus Session 7); (4) tools: [] heisst
// "ausdruecklich ohne Werkzeuge" und schickt das Feld gar nicht mit
// (Wiederholungsversuch nach Abschneiden — sonst wuerde ein schedule_message
// doppelt eingeplant).
import { test } from "node:test";
import assert from "node:assert/strict";
import { proaktiveWerkzeugRunde, PROAKTIV_WERKZEUGE } from "../lib/proaktivRunde.ts";
import { todayIsoZurich } from "../lib/time.ts";

const antwort = (content, stop = "end_turn") => ({
  content,
  stop_reason: stop,
  usage: { input_tokens: 100, output_tokens: 50 },
  model: "test-modell",
});

function fakes() {
  const aufrufe = [];
  const dispatched = [];
  return {
    aufrufe,
    dispatched,
    dispatch: async (userId, t) => {
      dispatched.push({ userId, name: t.name, input: t.input });
      return `Ergebnis fuer ${t.name}`;
    },
  };
}

test("ohne tool_use: genau EIN Aufruf, Text kommt durch, Werkzeuge gehen mit", async () => {
  const f = fakes();
  const r = await proaktiveWerkzeugRunde({
    userId: "u1",
    label: "test",
    model: "m",
    maxTokens: 1000,
    system: "sys",
    messages: [{ role: "user", content: "hallo" }],
    aufruf: async (a) => {
      f.aufrufe.push(a);
      return antwort([{ type: "text", text: "Guten Morgen!" }]);
    },
    dispatch: f.dispatch,
  });
  assert.equal(f.aufrufe.length, 1);
  assert.deepEqual(f.aufrufe[0].tools, PROAKTIV_WERKZEUGE);
  assert.equal(r.text, "Guten Morgen!");
  assert.equal(r.stopReason, "end_turn");
  assert.deepEqual(r.benutzteWerkzeuge, []);
  assert.equal(r.aufrufe.length, 1);
  assert.equal(f.dispatched.length, 0);
});

test("mit tool_use: dispatcht, Abschluss traegt tools + tool_choice none + Closing-Note", async () => {
  const f = fakes();
  const operation = { action: "clear", date: todayIsoZurich(), vereinbart: false };
  const r = await proaktiveWerkzeugRunde({
    userId: "u1",
    label: "test",
    model: "m",
    maxTokens: 1000,
    system: "sys",
    messages: [{ role: "user", content: "hallo" }],
    aufruf: async (a) => {
      f.aufrufe.push(a);
      if (f.aufrufe.length === 1) {
        return antwort([
          { type: "text", text: "   " }, // leerer Block — muss beim Echo rausfliegen
          { type: "tool_use", id: "t1", name: "edit_planned_workouts", input: { operations: [operation] } },
        ]);
      }
      return antwort([{ type: "text", text: "Plan angepasst, Ruhetag morgen." }]);
    },
    dispatch: f.dispatch,
  });

  assert.equal(f.aufrufe.length, 2);
  assert.equal(f.dispatched.length, 1);
  assert.deepEqual(f.dispatched[0], { userId: "u1", name: "edit_planned_workouts", input: { operations: [operation] } });

  const zweiter = f.aufrufe[1];
  // Session-38-Regel: tools MUESSEN mit, tool_choice none verhindert eine
  // zweite Werkzeug-Runde.
  assert.deepEqual(zweiter.tools, PROAKTIV_WERKZEUGE);
  assert.deepEqual(zweiter.toolChoice, { type: "none" });
  // Der Verlauf des zweiten Aufrufs: assistant-Echo OHNE leeren Text-Block,
  // dann die tool_results, mit angehaengter Closing-Note.
  const echo = zweiter.messages.find((m) => m.role === "assistant");
  assert.ok(echo && Array.isArray(echo.content));
  assert.ok(!echo.content.some((b) => b.type === "text" && b.text.trim() === ""), "leerer Text-Block ging als Input zurueck");
  const letzte = zweiter.messages[zweiter.messages.length - 1];
  assert.equal(letzte.role, "user");
  const inhalt = JSON.stringify(letzte.content);
  assert.ok(inhalt.includes("tool_result") && inhalt.includes("Ergebnis fuer edit_planned_workouts"));

  assert.equal(r.text, "Plan angepasst, Ruhetag morgen.");
  assert.deepEqual(r.benutzteWerkzeuge, ["edit_planned_workouts"]);
  assert.equal(r.aufrufe.length, 2);
});

test("eine leere Liste fragt nur nach dem Stand der Wochen: der Aufruf gilt nicht als Planaenderung", async () => {
  const f = fakes();
  const r = await proaktiveWerkzeugRunde({
    userId: "u1",
    label: "test",
    model: "m",
    maxTokens: 1000,
    system: "sys",
    messages: [{ role: "user", content: "hallo" }],
    aufruf: async (a) => {
      f.aufrufe.push(a);
      return f.aufrufe.length === 1 ? antwort([{ type: "tool_use", id: "t1", name: "edit_planned_workouts", input: { operations: [] } }]) : antwort([{ type: "text", text: "Diese Woche passt so." }]);
    },
    dispatch: f.dispatch,
  });
  assert.deepEqual(f.dispatched[0].input, { operations: [], nurPruefen: true });
  assert.deepEqual(r.benutzteWerkzeuge, ["get_plan_probe"]);
});

test("tools: [] schickt gar kein tools-Feld (Wiederholung ohne Doppel-Aktion)", async () => {
  const f = fakes();
  await proaktiveWerkzeugRunde({
    userId: "u1",
    label: "test",
    model: "m",
    maxTokens: 1000,
    system: "sys",
    messages: [{ role: "user", content: "hallo" }],
    tools: [],
    aufruf: async (a) => {
      f.aufrufe.push(a);
      return antwort([{ type: "text", text: "ok" }]);
    },
    dispatch: f.dispatch,
  });
  assert.equal(f.aufrufe.length, 1);
  assert.ok(!("tools" in f.aufrufe[0]), "tools-Feld wurde trotz leerer Liste mitgeschickt");
});

test("stop_reason des LETZTEN Aufrufs kommt durch (Abschneide-Behandlung des Aufrufers)", async () => {
  const f = fakes();
  const r = await proaktiveWerkzeugRunde({
    userId: "u1",
    label: "test",
    model: "m",
    maxTokens: 1000,
    system: "sys",
    messages: [{ role: "user", content: "hallo" }],
    aufruf: async (a) => {
      f.aufrufe.push(a);
      if (f.aufrufe.length === 1) return antwort([{ type: "tool_use", id: "t1", name: "schedule_message", input: {} }]);
      return antwort([{ type: "text", text: "Halber Sat" }], "max_tokens");
    },
    dispatch: f.dispatch,
  });
  assert.equal(r.stopReason, "max_tokens");
  assert.deepEqual(r.benutzteWerkzeuge, ["schedule_message"]);
});
