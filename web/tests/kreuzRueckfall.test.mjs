// Phase 4 des GLM-Umbaus: der Rueckfall geht auf das OpenRouter-GEGENMODELL
// (GLM<->Flash), nie mehr automatisch auf Haiku/Anthropic.
//
// Funktional mit einem fetch-Mock statt nur per Quelltext-Regex: die Kette
// "Primaermodell scheitert -> Gegenmodell antwortet" laeuft hier durch den
// ECHTEN Code (mitWiederholung, Sicherung, Buchung), und der Mock protokolliert
// jede kontaktierte URL — der Beweis "kein automatischer Anthropic-Aufruf"
// ist damit eine Messung, kein Kommentar.
import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// Backoff klein, sonst wartet die Suite echte 600 ms pro Wiederholung.
process.env.LLM_BACKOFF_MS = "10";
process.env.OPENROUTER_API_KEY ??= "sk-or-test-nur-fuer-den-mock";


const { GLM, FLASH, PRO, SONNET, rueckfallModellFuer } = await import("../lib/llm/modelle.ts");
const { frageModell } = await import("../lib/llm/aufruf.ts");
const { chatAufruf } = await import("../lib/llm/chatAufruf.ts");
const { strukturierterAufruf } = await import("../lib/llm/strukturiert.ts");
const { _sicherungZuruecksetzen } = await import("../lib/llm/rueckfall.ts");

// ── fetch-Mock: OpenRouter antwortet, alles andere wird nur protokolliert ───
const echterFetch = globalThis.fetch;
let aufrufe = []; // { url, model }
let kaputt = new Set(); // Modelle, die 500 liefern
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (!u.includes("openrouter.ai")) {
    aufrufe.push({ url: u, model: null });
    return new Response("mock: fremder host", { status: 500 });
  }
  const body = JSON.parse(init?.body ?? "{}");
  aufrufe.push({ url: u, model: body.model });
  if (kaputt.has(body.model)) return new Response('{"error":"kaputt"}', { status: 500 });
  return new Response(
    JSON.stringify({
      model: body.model,
      provider: "TestProvider",
      choices: [{ message: { content: body.response_format ? '{"ok":true}' : `Antwort von ${body.model}` }, finish_reason: "stop" }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
};
after(() => {
  globalThis.fetch = echterFetch;
});
beforeEach(() => {
  aufrufe = [];
  kaputt = new Set();
  _sicherungZuruecksetzen();
});

// userId ist bei frageModell Pflicht (Kostenzuordnung) — hook.mjs stubbt
// lib/usage.ts aber fuer die ganze Suite, es entsteht also keine Zeile.
// Der Beweis, dass die Kostenzeile Modell UND fallback_from korrekt traegt,
// liegt im Live-E2E (scratchpad glmtest/e2e-phase4), der ohne den Stub laeuft.
const konto = async () => randomUUID();

test("rueckfallModellFuer: GLM<->Flash, alles andere OpenRouter -> GLM, Anthropic -> null", () => {
  assert.equal(rueckfallModellFuer(GLM), FLASH);
  assert.equal(rueckfallModellFuer(FLASH), GLM);
  assert.equal(rueckfallModellFuer(PRO), GLM);
  assert.equal(rueckfallModellFuer(SONNET), null, "Anthropic-Modelle sind der manuelle Not-Schalter, kein Kreuz-Ziel");
  assert.equal(rueckfallModellFuer("claude-haiku-4-5"), null);
});

test("frageModell: Flash faellt, GLM uebernimmt — und Anthropic wird nie kontaktiert", async () => {
  kaputt.add(FLASH);
  const r = await frageModell({
    userId: await konto(),
    label: "kreuz-test",
    model: FLASH,
    system: "x",
    frage: "y",
    maxTokens: 100,
  });
  assert.equal(r.model, GLM, "die Antwort muss vom Gegenmodell kommen");
  assert.equal(r.rueckfall, true);
  assert.match(r.text, /Antwort von z-ai/);
  // Flash 2x (mitWiederholung bei 500), dann GLM — und KEIN fremder Host.
  assert.deepEqual(
    aufrufe.map((a) => a.model),
    [FLASH, FLASH, GLM],
  );
  assert.ok(
    aufrufe.every((a) => !a.url.includes("anthropic")),
    "es gab einen automatischen Anthropic-Aufruf",
  );
});

test("frageModell: fallen BEIDE, gibt es einen ehrlichen Fehler — kein Anthropic", async () => {
  kaputt.add(FLASH).add(GLM);
  await assert.rejects(
    frageModell({ userId: await konto(), label: "kreuz-test2", model: FLASH, system: "x", frage: "y", maxTokens: 100 }),
    /OpenRouter 500/,
  );
  assert.ok(aufrufe.every((a) => !a.url.includes("anthropic")), "Anthropic wurde kontaktiert");
  assert.ok(aufrufe.every((a) => a.model === FLASH || a.model === GLM));
});

test("chatAufruf: Flash faellt, GLM uebernimmt — rueckfall sichtbar", async () => {
  kaputt.add(FLASH);
  const r = await chatAufruf({
    model: FLASH,
    maxTokens: 200,
    system: "x",
    messages: [{ role: "user", content: "Hallo" }],
  });
  assert.equal(r.model, GLM);
  assert.equal(r.rueckfall, true);
  assert.equal(r.rueckfallGrund, "provider_fehler");
  assert.deepEqual(
    aufrufe.map((a) => a.model),
    [FLASH, FLASH, GLM],
  );
});

test("chatAufruf MIT BILD: GLM faellt — KEIN Versuch auf Flash (kann keine Bilder), ehrlicher Fehler", async () => {
  kaputt.add(GLM);
  await assert.rejects(
    chatAufruf({
      model: GLM,
      maxTokens: 200,
      system: "x",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Was ist auf dem Bild?" },
            { type: "image", source: { type: "base64", media_type: "image/png", data: "aGFsbG8=" } },
          ],
        },
      ],
    }),
    (err) => err?.constructor?.name === "AnbieterNichtErreichbar",
  );
  // GLM wurde versucht (mit Wiederholung), Flash NIE — ein Foto an ein Modell
  // ohne Bildverstaendnis waere die erfundene Analyse.
  assert.ok(aufrufe.every((a) => a.model !== FLASH), "das Bild ging an Flash");
  assert.ok(aufrufe.every((a) => !a.url.includes("anthropic")));
});

test("strukturierterAufruf: GLM faellt, Flash uebernimmt das Schema", async () => {
  kaputt.add(GLM);
  const r = await strukturierterAufruf({
    label: "kreuz-schema",
    model: GLM,
    maxTokens: 200,
    system: "x",
    schema: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"], additionalProperties: false },
    inhalt: [{ art: "text", text: "y" }],
  });
  assert.equal(r.model, FLASH);
  assert.equal(JSON.parse(r.text).ok, true);
  // BEWUSST ohne Wiederholung auf dem Primaermodell: genau EIN GLM-Versuch.
  assert.deepEqual(
    aufrufe.map((a) => a.model),
    [GLM, FLASH],
  );
});

test("strukturierterAufruf MIT BILD: GLM faellt — kein Flash-Versuch, Fehler durchgereicht", async () => {
  kaputt.add(GLM);
  await assert.rejects(
    strukturierterAufruf({
      label: "kreuz-bild",
      model: GLM,
      maxTokens: 200,
      system: "x",
      inhalt: [
        { art: "bild", mediaType: "image/png", base64: "aGFsbG8=" },
        { art: "text", text: "y" },
      ],
    }),
    /OpenRouter 500/,
  );
  assert.ok(aufrufe.every((a) => a.model !== FLASH));
});

test("Quelltext-Guards: kein Haiku-Rueckfall mehr, Frist 120 s", () => {
  const aufruf = readFileSync(new URL("../lib/llm/aufruf.ts", import.meta.url), "utf8");
  assert.equal(/import \{ HAIKU \}/.test(aufruf), false, "aufruf.ts importiert wieder HAIKU");
  assert.equal(/rueckfall \? HAIKU/.test(aufruf), false, "der alte Haiku-Rueckfall ist zurueck");
  assert.match(aufruf, /OPENROUTER_FRIST_MS \|\| "120000"/, "die Frist muss 120 s sein (Betreiber-Entscheid Phase 4)");
  const chat = readFileSync(new URL("../lib/llm/chatAufruf.ts", import.meta.url), "utf8");
  assert.match(chat, /kreuzOderFehler/, "der Chat-Kreuz-Rueckfall fehlt");
  assert.match(chat, /mitBild && !kannBilder\(gegen\)/, "das Bild-Gate fehlt");
  const strukt = readFileSync(new URL("../lib/llm/strukturiert.ts", import.meta.url), "utf8");
  assert.match(strukt, /a\.signal\?\.aborted/, "die Plan-Frist muss den Gegenversuch unterbinden");
});
