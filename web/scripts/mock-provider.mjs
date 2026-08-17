// Attrappe fuer BEIDE Anbieter — fuer den Nachweis aus Phase 6.
//
// Spricht Anthropics /v1/messages UND OpenRouters /chat/completions, damit die
// Nachweis-Laeufe durch den ECHTEN Produktionscode gehen, ohne einen einzigen
// echten Aufruf zu bezahlen und ohne von der Verfuegbarkeit eines fremden
// Dienstes abzuhaengen.
//
// Umgelenkt wird ueber ANTHROPIC_BASE_URL (kann das SDK von Haus aus) und
// OPENROUTER_BASE_URL (siehe lib/llm/aufruf.ts).
//
// Jeder Aufruf wird protokolliert und ist ueber /_aufrufe abrufbar — so laesst
// sich zaehlen, wieviele Modell-Aufrufe EINE eingehende Nachricht ausgeloest
// hat, statt es aus Logs zu erschliessen.
//
// Ueber /_skript laesst sich das naechste Verhalten vorgeben (z.B. "500", oder
// "werkzeug"), damit sich Szenario 5 und 6 gezielt herbeifuehren lassen.

import { createServer } from "node:http";

const PORT = Number(process.env.MOCK_PORT || 4010);

/** Alles, was hereinkam — die Grundlage der Nachweis-Tabelle. */
const aufrufe = [];
/** Vorgaben fuer die naechsten Antworten, der Reihe nach abgearbeitet. */
let skript = [];

const json = (res, code, body) => {
  const t = JSON.stringify(body);
  res.writeHead(code, { "content-type": "application/json", "content-length": Buffer.byteLength(t) });
  res.end(t);
};

function leseKoerper(req) {
  return new Promise((auf) => {
    let roh = "";
    req.on("data", (c) => (roh += c));
    req.on("end", () => {
      try {
        auf(JSON.parse(roh || "{}"));
      } catch {
        auf({});
      }
    });
  });
}

/** Anthropics Antwortform. */
const anthropicAntwort = (body, vorgabe) => {
  const werkzeug = vorgabe === "werkzeug" && (body.tools ?? []).length > 0;
  return {
    id: "msg_mock",
    type: "message",
    role: "assistant",
    model: body.model,
    content: werkzeug
      ? [{ type: "tool_use", id: "toolu_mock", name: body.tools[0].name, input: {} }]
      : [{ type: "text", text: "Antwort der Attrappe." }],
    stop_reason: werkzeug ? "tool_use" : "end_turn",
    usage: { input_tokens: 1200, output_tokens: 80, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
  };
};

/** OpenAIs Antwortform (OpenRouter). */
const openaiAntwort = (body, vorgabe) => {
  const werkzeug = vorgabe === "werkzeug" && (body.tools ?? []).length > 0;
  return {
    id: "cmpl_mock",
    model: body.model,
    provider: "MockInfra",
    choices: [
      {
        index: 0,
        finish_reason: werkzeug ? "tool_calls" : "stop",
        message: werkzeug
          ? { role: "assistant", content: "", tool_calls: [{ id: "call_mock", type: "function", function: { name: body.tools[0].function.name, arguments: "{}" } }] }
          : { role: "assistant", content: "Antwort der Attrappe." },
      },
    ],
    usage: { prompt_tokens: 1200, completion_tokens: 80, cost: 0 },
  };
};

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  // ── Steuerung ────────────────────────────────────────────────────────────
  if (url.pathname === "/_aufrufe") return json(res, 200, aufrufe);
  if (url.pathname === "/_leeren") {
    aufrufe.length = 0;
    skript = [];
    return json(res, 200, { ok: true });
  }
  if (url.pathname === "/_skript") {
    skript = (await leseKoerper(req)).schritte ?? [];
    return json(res, 200, { ok: true, schritte: skript.length });
  }

  // ── Anbieter ─────────────────────────────────────────────────────────────
  const body = await leseKoerper(req);
  const batch = url.pathname.includes("/batches");
  const anbieter = url.pathname.includes("/messages") ? "anthropic" : "openrouter";
  // Bei einem Batch steckt das Modell eine Ebene tiefer.
  const modell = batch ? body.requests?.[0]?.params?.model : body.model;
  const vorgabe = skript.shift() ?? "ok";
  aufrufe.push({
    anbieter,
    model: modell,
    batch,
    werkzeuge: (body.tools ?? []).length,
    stream: Boolean(body.stream),
    vorgabe,
    at: Date.now(),
  });

  if (vorgabe === "500") return json(res, 500, { error: { message: "Attrappe: Anbieter-Fehler", code: 500 } });
  if (vorgabe === "429") return json(res, 429, { error: { message: "Attrappe: rate-limited", code: 429 } });

  // Batch anlegen: der Aufrufer merkt sich nur die Kennung und fragt spaeter
  // nach. Fuer den Nachweis reicht das Anlegen — es ist der Aufruf, der zaehlt.
  if (batch) return json(res, 200, { id: "batch_mock", type: "message_batch", processing_status: "in_progress" });

  if (anbieter === "anthropic") {
    // Das SDK ruft mit stream:true — dann muss auch SSE zurueckkommen.
    if (body.stream) {
      const m = anthropicAntwort(body, vorgabe);
      res.writeHead(200, { "content-type": "text/event-stream" });
      const e = (typ, d) => res.write(`event: ${typ}\ndata: ${JSON.stringify(d)}\n\n`);
      e("message_start", { type: "message_start", message: { ...m, content: [], usage: m.usage } });
      m.content.forEach((b, i) => {
        e("content_block_start", { type: "content_block_start", index: i, content_block: b.type === "text" ? { type: "text", text: "" } : b });
        if (b.type === "text") e("content_block_delta", { type: "content_block_delta", index: i, delta: { type: "text_delta", text: b.text } });
        e("content_block_stop", { type: "content_block_stop", index: i });
      });
      e("message_delta", { type: "message_delta", delta: { stop_reason: m.stop_reason }, usage: { output_tokens: m.usage.output_tokens } });
      e("message_stop", { type: "message_stop" });
      return res.end();
    }
    return json(res, 200, anthropicAntwort(body, vorgabe));
  }

  if (body.stream) {
    const a = openaiAntwort(body, vorgabe);
    res.writeHead(200, { "content-type": "text/event-stream" });
    const w = a.choices[0];
    const d = (delta, finish) =>
      res.write(`data: ${JSON.stringify({ id: a.id, model: a.model, provider: a.provider, choices: [{ index: 0, delta, finish_reason: finish ?? null }] })}\n\n`);
    if (w.message.tool_calls) {
      d({ tool_calls: w.message.tool_calls.map((t, i) => ({ index: i, id: t.id, type: "function", function: t.function })) });
    } else {
      d({ content: w.message.content });
    }
    d({}, w.finish_reason);
    res.write(`data: ${JSON.stringify({ usage: a.usage })}\n\n`);
    res.write("data: [DONE]\n\n");
    return res.end();
  }
  return json(res, 200, openaiAntwort(body, vorgabe));
}).listen(PORT, () => console.log(`Attrappe laeuft auf http://localhost:${PORT}`));
