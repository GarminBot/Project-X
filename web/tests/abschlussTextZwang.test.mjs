// Der Abschluss-Aufruf verlangt mit tool_choice "none" eine Textantwort —
// DeepSeek V4.1 Flash lieferte dort trotzdem einen Werkzeug-Aufruf und keinen
// Text (Vercel-Logs: Alain 26.10.2026 13:55 UTC, Oswald 29.10. 18:32 UTC,
// beide Male "stop=tool_use" im Abschluss). Der Athlet las "Da ist bei mir
// gerade etwas schiefgelaufen", obwohl die Werkzeuge gelaufen waren.
//
// Geprueft wird durch den ECHTEN chatAufruf mit einem fetch-Mock, der den
// Fehler des Anbieters nachstellt: im ersten Abschluss-Anlauf ein
// Werkzeug-Aufruf trotz "none".
import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";

process.env.LLM_BACKOFF_MS = "10";
process.env.OPENROUTER_API_KEY ??= "sk-or-test-nur-fuer-den-mock";

const { FLASH } = await import("../lib/llm/modelle.ts");
const { chatAufruf, verlaufOhneWerkzeuge } = await import("../lib/llm/chatAufruf.ts");
const { _sicherungZuruecksetzen } = await import("../lib/llm/rueckfall.ts");

// ── fetch-Mock ───────────────────────────────────────────────────────────────
// `werkzeugTrotzNone`: der Anbieter antwortet auf eine Anfrage MIT tools mit
// einem Werkzeug-Aufruf, auch wenn tool_choice "none" dabeisteht — genau der
// Fehler aus den Logs. Ohne tools antwortet er mit Text.
const echterFetch = globalThis.fetch;
let anfragen = [];
let werkzeugTrotzNone = true;
/** Derselbe Fehler als Text: statt eines Aufrufs kommt dieser Text, solange Werkzeuge mitgehen. */
let alsText = null;
/** Wie oft der Anlauf OHNE Werkzeuge noch mitten im Strom abbricht. */
let abbrueche = 0;

const sse = (stuecke) =>
  new Response(stuecke.map((s) => `data: ${JSON.stringify(s)}\n\n`).join("") + "data: [DONE]\n\n", {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });

globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init?.body ?? "{}");
  anfragen.push(body);
  const mitWerkzeug = Array.isArray(body.tools) && body.tools.length > 0 && werkzeugTrotzNone;
  if (body.stream && !mitWerkzeug && abbrueche > 0) {
    abbrueche--;
    let n = 0;
    const stueck = new TextEncoder().encode(`data: ${JSON.stringify({ provider: "Fireworks", choices: [{ delta: { content: "Erledigt: Dien" } }] })}

`);
    return new Response(
      new ReadableStream({
        pull(c) {
          if (n++ === 0) c.enqueue(stueck);
          else c.error(new Error("terminated"));
        },
      }),
      { status: 200, headers: { "content-type": "text/event-stream" } },
    );
  }
  if (mitWerkzeug && alsText) {
    return body.stream
      ? sse([
          { provider: "Fireworks", choices: [{ delta: { content: alsText.slice(0, 12) } }] },
          { provider: "Fireworks", choices: [{ delta: { content: alsText.slice(12) }, finish_reason: "stop" }], usage: { prompt_tokens: 50, completion_tokens: 8 } },
        ])
      : new Response(
          JSON.stringify({ model: body.model, provider: "Fireworks", choices: [{ message: { content: alsText }, finish_reason: "stop" }], usage: { prompt_tokens: 50, completion_tokens: 8 } }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
  }
  if (body.stream) {
    return mitWerkzeug
      ? sse([
          { provider: "Fireworks", choices: [{ delta: { tool_calls: [{ index: 0, id: "t9", function: { name: "edit_planned_workouts", arguments: "{}" } }] } }] },
          { provider: "Fireworks", choices: [{ delta: {}, finish_reason: "tool_calls" }], usage: { prompt_tokens: 50, completion_tokens: 8 } },
        ])
      : sse([
          { provider: "Fireworks", choices: [{ delta: { content: "Erledigt: Dienstag " } }] },
          { provider: "Fireworks", choices: [{ delta: { content: "ist jetzt ein Ruhetag." }, finish_reason: "stop" }], usage: { prompt_tokens: 40, completion_tokens: 9 } },
        ]);
  }
  const message = mitWerkzeug
    ? { content: null, tool_calls: [{ id: "t9", type: "function", function: { name: "edit_planned_workouts", arguments: "{}" } }] }
    : { content: "Erledigt: Dienstag ist jetzt ein Ruhetag." };
  return new Response(
    JSON.stringify({
      model: body.model,
      provider: "Fireworks",
      choices: [{ message, finish_reason: mitWerkzeug ? "tool_calls" : "stop" }],
      usage: { prompt_tokens: 50, completion_tokens: 8 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
};
after(() => {
  globalThis.fetch = echterFetch;
});
beforeEach(() => {
  anfragen = [];
  werkzeugTrotzNone = true;
  alsText = null;
  abbrueche = 0;
  _sicherungZuruecksetzen();
});

const WERKZEUG = { name: "edit_planned_workouts", description: "Plan aendern", input_schema: { type: "object", properties: {} } };

// Der Verlauf eines Abschlusses: Athlet fragt, Coach ruft ein Werkzeug, das
// Ergebnis steht da, dahinter die Bitte um die Antwort (withClosingRequest).
const VERLAUF = [
  { role: "user", content: "Mach den Dienstag bitte zum Ruhetag." },
  { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "edit_planned_workouts", input: { datum: "2026-11-03" } }] },
  {
    role: "user",
    content: [
      { type: "tool_result", tool_use_id: "t1", content: "Di 03.11.: Ruhetag eingetragen (vorher Lauf 50 Min)." },
      { type: "text", text: "Schreib jetzt die Antwort an den Athleten." },
    ],
  },
];

const abschluss = (extra = {}) =>
  chatAufruf({
    model: FLASH,
    label: "chat",
    maxTokens: 1000,
    system: "Du bist der Coach.",
    tools: [WERKZEUG],
    toolChoice: { type: "none" },
    messages: VERLAUF,
    ...extra,
  });

test("Abschluss: Werkzeug-Aufruf trotz tool_choice none -> zweiter Anlauf ohne Werkzeuge, der Text kommt an", async () => {
  const r = await abschluss();
  assert.equal(anfragen.length, 2, "genau ein zweiter Anlauf");
  assert.equal(anfragen[0].tool_choice, "none");
  assert.ok(Array.isArray(anfragen[0].tools), "der erste Anlauf traegt die Werkzeuge (Cache)");
  assert.equal(anfragen[1].tools, undefined, "der zweite Anlauf hat KEINE Werkzeug-Definition");
  assert.equal(anfragen[1].tool_choice, undefined);
  assert.ok(
    anfragen[1].messages.every((m) => m.role !== "tool" && !m.tool_calls),
    "im zweiten Anlauf stehen weder tool_calls noch tool-Nachrichten",
  );
  const alles = JSON.stringify(anfragen[1].messages);
  assert.match(alles, /Ergebnis von edit_planned_workouts/, "das Ergebnis geht als Text mit");
  assert.match(alles, /Ruhetag eingetragen/);
  assert.match(alles, /Schreib jetzt die Antwort/, "die Bitte um die Antwort bleibt");
  const text = r.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  assert.match(text, /Ruhetag/);
  assert.ok(!r.content.some((b) => b.type === "tool_use"), "kein Werkzeug-Aufruf mehr in der Antwort");
});

test("Abschluss gestreamt (Web-Chat): der Text des zweiten Anlaufs fliesst ueber onText", async () => {
  let gestreamt = "";
  const r = await abschluss({ onText: (s) => (gestreamt += s) });
  assert.equal(anfragen.length, 2);
  assert.equal(anfragen[1].stream, true, "der zweite Anlauf streamt wie der erste");
  assert.equal(anfragen[1].tools, undefined);
  assert.equal(gestreamt, "Erledigt: Dienstag ist jetzt ein Ruhetag.");
  assert.match(r.content.find((b) => b.type === "text")?.text ?? "", /Ruhetag/);
});

// 29.12.2026, Gespraechsprobe: nach drei Runden Durchrechnen schrieb das Modell den vierten Aufruf als Text hin.
// Fuer die Pruefung war das eine Antwort, und der Athlet sollte seine Nachricht noch einmal schicken.
const AUFRUF_ALS_TEXT = '<DSML calls>\n<DSML invoke name="edit_planned_workouts">\n<DSML parameter name="operations" string="false">[,, ]</DSML parameter>\n</DSML invoke>\n</DSML calls>';

test("Abschluss: der Aufruf steht als Text da -> derselbe zweite Anlauf, auch wenn ein Satz daneben steht", async () => {
  for (const t of [AUFRUF_ALS_TEXT, `Ich rechne dir die Woche noch einmal durch, damit die Minuten am Freitag und am Samstag stimmen.\n${AUFRUF_ALS_TEXT}`, 'edit_planned_workouts({"operations": []})']) {
    anfragen = [];
    alsText = t;
    const r = await abschluss();
    assert.equal(anfragen.length, 2, t);
    assert.equal(anfragen[1].tools, undefined, t);
    assert.equal(r.content.filter((b) => b.type === "text").map((b) => b.text).join(""), "Erledigt: Dienstag ist jetzt ein Ruhetag.", t);
  }
  // Eine ganze Antwort mit angeklebtem Rest ist eine Antwort (01.09.2026), und in der Werkzeug-Runde fasst die Schleife selbst nach.
  for (const [t, extra] of [["Der Dienstag ist jetzt ein Ruhetag, und der lange Lauf am Sonntag bleibt, wie er ist. Passt das so für dich?</arg_value></tool_call>", {}], [AUFRUF_ALS_TEXT, { toolChoice: undefined }]]) {
    anfragen = [];
    alsText = t;
    await abschluss(extra);
    assert.equal(anfragen.length, 1, t);
  }
});

test("Abschluss gestreamt: der hingeschriebene Aufruf wird verworfen, stehen bleibt nur die Antwort", async () => {
  alsText = AUFRUF_ALS_TEXT;
  let gestreamt = "";
  let neustarts = 0;
  await abschluss({
    onText: (t) => (gestreamt += t),
    onNeustart: () => {
      neustarts++;
      gestreamt = "";
    },
  });
  assert.deepEqual([anfragen.length, neustarts], [2, 1]);
  assert.equal(gestreamt, "Erledigt: Dienstag ist jetzt ein Ruhetag.");
});

test("Werkzeug-Runde (ohne tool_choice none): ein Aufruf ohne Text bleibt, wie er ist", async () => {
  const r = await abschluss({ toolChoice: undefined });
  assert.equal(anfragen.length, 1, "in der Werkzeug-Runde ist ein Aufruf ohne Text der Normalfall");
  assert.ok(r.content.some((b) => b.type === "tool_use"));
});

test("Abschluss mit Text: kein zweiter Anlauf", async () => {
  werkzeugTrotzNone = false;
  const r = await abschluss();
  assert.equal(anfragen.length, 1);
  assert.match(r.content.find((b) => b.type === "text")?.text ?? "", /Ruhetag/);
});

test("verlaufOhneWerkzeuge: Aufrufe und Ergebnisse werden Text mit Werkzeugnamen, Bilder bleiben", () => {
  const bild = { type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } };
  const raus = verlaufOhneWerkzeuge([
    { role: "user", content: [bild, { type: "text", text: "Was ist das?" }] },
    {
      role: "assistant",
      content: [
        { type: "text", text: "  " },
        { type: "tool_use", id: "a", name: "log_meal", input: {} },
        { type: "tool_use", id: "b", name: "manage_memory", input: {} },
      ],
    },
    {
      role: "user",
      content: [
        { type: "tool_result", tool_use_id: "b", content: [{ type: "text", text: "gemerkt" }] },
        { type: "tool_result", tool_use_id: "a", content: "Mahlzeit gespeichert" },
      ],
    },
  ]);
  assert.deepEqual(raus[0].content[0], bild);
  assert.deepEqual(
    raus[1].content.map((b) => b.text),
    ["(Werkzeug log_meal ausgefuehrt.)", "(Werkzeug manage_memory ausgefuehrt.)"],
    "leerer Text faellt weg, jeder Aufruf wird ein Satz",
  );
  // Die Zuordnung laeuft ueber die id, nicht ueber die Reihenfolge.
  assert.deepEqual(
    raus[2].content.map((b) => b.text),
    ["Ergebnis von manage_memory:\ngemerkt", "Ergebnis von log_meal:\nMahlzeit gespeichert"],
  );
  assert.ok(raus.every((m) => (Array.isArray(m.content) ? m.content : []).every((b) => b.type === "text" || b.type === "image")));
});

test("bricht der zweite Anlauf mitten im Strom ab, steht danach nur die volle Antwort da (Pruefung 30.10.)", async () => {
  abbrueche = 1;
  let gestreamt = "";
  let neustarts = 0;
  const r = await abschluss({
    onText: (t) => (gestreamt += t),
    onNeustart: () => {
      neustarts++;
      gestreamt = "";
    },
  });
  assert.equal(anfragen.length, 3, "mit Werkzeugen, ohne (abgebrochen), ohne (wiederholt)");
  assert.equal(neustarts, 1, "der Halbsatz muss verworfen werden");
  assert.equal(gestreamt, "Erledigt: Dienstag ist jetzt ein Ruhetag.");
  assert.match(r.content.find((b) => b.type === "text")?.text ?? "", /^Erledigt: Dienstag ist jetzt ein Ruhetag.$/);
});
