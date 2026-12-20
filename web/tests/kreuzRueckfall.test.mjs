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


const { GLM, FLASH, MINIMAX, MISTRAL_FLASH, PRO, SONNET, rueckfallModellFuer } = await import("../lib/llm/modelle.ts");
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
// Alle Importe stehen VOR dem ersten test()/after(). node:test startet die
// angemeldeten Tests schon, waehrend das Modul noch an einem spaeteren
// top-level await haengt. Stand dieser Import frueher weiter unten und dauerte
// er unter Last laenger als die Tests davor, lief `after` (echtes fetch zurueck)
// VOR den mitSparModell-Tests — die riefen dann das echte OpenRouter (401).
// Gemessen 09.12.2026: unter CPU-Last 3 von 5 Laeufen rot.
const { mitSparModell } = await import("../lib/coach.ts");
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
  // MiniMax (nur nach dem Training) faellt auf FLASH, wo die Nachricht bis zum 20.12.2026 lief — nicht auf GLM.
  assert.equal(rueckfallModellFuer(MINIMAX), FLASH);
  // Mistral (Dokumente lesen) faellt auf GLM: GLM liest die Seitenbilder auch, nur die Farben schlechter.
  assert.equal(rueckfallModellFuer(MISTRAL_FLASH), GLM);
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

// ── Runde 2 der Phase 4: die VIERTE Rueckfall-Kette (mitSparModell) ─────────
//
// Der Review-Befund: mitSparModell setzte an drei Aufrufstellen `stark:
// SONNET` fest — jeder Fehlschlag ODER unplausible Erstversuch landete damit
// automatisch und am Budget-Waechter vorbei bei Anthropic. Diese Faelle
// pruefen die Kette UEBER mitSparModell mit exakt der Verdrahtung, die die
// Aufrufer seit dem Fix benutzen (stark = rueckfallModellFuer(guenstig)).
// (mitSparModell ist oben importiert, vor dem ersten test().)

test("mitSparModell: unplausibles GLM-Ergebnis wiederholt mit FLASH — nie mit Anthropic", async () => {
  const r = await mitSparModell(
    { guenstig: GLM, stark: rueckfallModellFuer(GLM) ?? GLM },
    (model) =>
      strukturierterAufruf({
        label: "spar-test",
        model,
        maxTokens: 200,
        system: "x",
        schema: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"], additionalProperties: false },
        inhalt: [{ art: "text", text: "y" }],
      }),
    // Nur das FLASH-Ergebnis gilt als brauchbar — erzwingt den Zweitversuch.
    (ergebnis) => ergebnis.model === FLASH,
    "spar-test",
  );
  assert.equal(r.model, FLASH);
  assert.deepEqual(
    aufrufe.map((a) => a.model),
    [GLM, FLASH],
  );
  assert.ok(aufrufe.every((a) => !a.url.includes("anthropic")), "mitSparModell rief Anthropic");
});

test("mitSparModell: faellt GLM aus, kreuzt schon der Transport — stark wird gar nicht gebraucht", async () => {
  kaputt.add(GLM);
  const r = await mitSparModell(
    { guenstig: GLM, stark: rueckfallModellFuer(GLM) ?? GLM },
    (model) =>
      strukturierterAufruf({
        label: "spar-test2",
        model,
        maxTokens: 200,
        system: "x",
        inhalt: [{ art: "text", text: "y" }],
      }),
    () => true,
    "spar-test2",
  );
  assert.equal(r.model, FLASH);
  assert.deepEqual(
    aufrufe.map((a) => a.model),
    [GLM, FLASH],
  );
});

test("mitSparModell mit Anthropic-Routing (Not-Schalter): kollabiert zu EINEM Aufruf", async () => {
  // rueckfallModellFuer liefert fuer Anthropic null -> guenstig === stark.
  let n = 0;
  const r = await mitSparModell(
    { guenstig: SONNET, stark: rueckfallModellFuer(SONNET) ?? SONNET },
    async () => {
      n++;
      return { wert: 42 };
    },
    () => false, // selbst unplausibel darf KEINEN zweiten Aufruf ausloesen
    "spar-test3",
  );
  assert.equal(n, 1, "bei g === stark darf es nur einen Aufruf geben");
  assert.equal(r.wert, 42);
});

test("Verdrahtung: kein stark:SONNET mehr, Guards am gewaehlten Modell", () => {
  for (const datei of ["../lib/watchStepGen.ts", "../lib/nutritionStore.ts"]) {
    const s = readFileSync(new URL(datei, import.meta.url), "utf8");
    assert.equal(/stark: SONNET/.test(s), false, `${datei}: stark ist wieder hart SONNET`);
    assert.match(s, /stark: rueckfallModellFuer\(routing\.model\) \?\? routing\.model/, `${datei}: Gegenmodell-Verdrahtung fehlt`);
    assert.match(s, /schluesselVorhanden\(routing\.model\)/, `${datei}: Guard haengt nicht am gewaehlten Modell`);
    assert.equal(/process\.env\.ANTHROPIC_API_KEY/.test(s), false, `${datei}: pauschaler Key-Guard ist zurueck`);
  }
  // Dieselbe Klasse in den zwei proaktiven Pfaden (Naehrstoff, Post-Workout):
  // der pauschale Kopf-Guard haette sie still abgeschaltet, sobald der
  // Anthropic-Schluessel faellt — obwohl beide laengst auf GLM laufen.
  for (const datei of ["../lib/nutrition.ts", "../lib/sync.ts"]) {
    const s = readFileSync(new URL(datei, import.meta.url), "utf8");
    assert.equal(/if \(!process\.env\.ANTHROPIC_API_KEY\) return/.test(s), false, `${datei}: pauschaler Key-Guard ist zurueck`);
    assert.match(s, /schluesselVorhanden\(routing\.model\)/, `${datei}: kein modellbewusster Guard`);
  }
});

test("strukturiert bucht den ECHTEN Rueckfall-Grund (timeout vs. provider_fehler)", () => {
  // Review-Befund: der Kreuz-Gegenversuch buchte fest "provider_fehler" —
  // ein Fristablauf war in api_usage nicht mehr von einem 5xx unterscheidbar,
  // und genau an dieser Spalte haengt die Frist-Kalibrierung (Spec Punkt 5).
  const s = readFileSync(new URL("../lib/llm/strukturiert.ts", import.meta.url), "utf8");
  assert.match(s, /istZeitueberschreitung\(err\) \? "timeout" : "provider_fehler"/);
  assert.match(s, /a\.rueckfallGrund \?\? "provider_fehler"/);
  assert.match(s, /rueckfallVon: a\.rueckfallVon, rueckfallGrund: a\.rueckfallGrund/, "der Kreuz ist in der Turn-Spur unsichtbar");
});

test("Streaming-Neustart: Fragment wird gemeldet, bevor der naechste Versuch streamt", async () => {
  // Review-Befund: brach ein Stream nach den ersten Tokens ab, klebte der
  // Halbsatz vor der Vollantwort des naechsten Versuchs — und wurde so
  // persistiert. onNeustart meldet jeden neuen Versuch, wenn schon Text floss.
  // pull() statt start(): controller.error() VERWIRFT die Queue sofort —
  // in start() enqueued Fragmente kaemen also nie beim Reader an, und der
  // Test prueft dann gar nicht den Fall "Text floss, DANN brach es ab".
  const sseAntwort = (stuecke, { abbruch = false, fertig = false } = {}) => {
    const enc = new TextEncoder();
    let i = 0;
    return new Response(
      new ReadableStream({
        pull(c) {
          if (i < stuecke.length) {
            c.enqueue(enc.encode(`data: {"choices":[{"delta":{"content":"${stuecke[i]}"}}]}\n\n`));
            i++;
          } else if (abbruch) {
            c.error(new TypeError("fetch failed"));
          } else if (fertig) {
            c.enqueue(
              enc.encode(
                `data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":5,"completion_tokens":3},"model":"egal","provider":"TestProvider"}\n\n`,
              ),
            );
            c.enqueue(enc.encode("data: [DONE]\n\n"));
            c.close();
          } else c.close();
        },
      }),
      { status: 200, headers: { "content-type": "text/event-stream" } },
    );
  };

  let glmVersuche = 0;
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init?.body ?? "{}");
    aufrufe.push({ url: String(url), model: body.model });
    if (body.model === GLM) {
      glmVersuche++;
      // Beide GLM-Versuche (Erstversuch + mitWiederholung) brechen NACH den
      // ersten Tokens ab — "fetch failed" gilt als voruebergehend.
      return sseAntwort(["Hal", "lo-Fragment "], { abbruch: true });
    }
    return sseAntwort(["Volle ", "Antwort."], { fertig: true });
  };

  const ereignisse = [];
  const r = await chatAufruf({
    model: GLM,
    maxTokens: 200,
    system: "x",
    messages: [{ role: "user", content: "Hallo" }],
    onText: (t) => ereignisse.push(`text:${t}`),
    onNeustart: () => ereignisse.push("NEUSTART"),
  });
  assert.equal(r.model, FLASH);
  assert.equal(r.rueckfall, true);
  assert.equal(glmVersuche, 2, "mitWiederholung muss den transienten Fehler einmal wiederholen");
  // Zwei Neustarts: vor dem GLM-Zweitversuch und vor dem Kreuz auf Flash —
  // jeweils NACHDEM Text floss. Der Aufrufer kann sein Fragment verwerfen.
  assert.deepEqual(ereignisse, [
    "text:Hal",
    "text:lo-Fragment ",
    "NEUSTART",
    "text:Hal",
    "text:lo-Fragment ",
    "NEUSTART",
    "text:Volle ",
    "text:Antwort.",
  ]);
  const text = r.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  assert.equal(text, "Volle Antwort.", "die Antwort selbst darf kein Fragment tragen");
  // Bis zum 25.10.2026 verbuchte der gestreamte Weg den ERSTEN Anbieter der
  // Liste statt des echten — die Anbieterzahlen des Web-Chats in api_usage
  // waren damit eine Behauptung.
  assert.equal(r.provider, "TestProvider", "gestreamt wird der Anbieter aus der Antwort verbucht, nicht der erste der Liste");
});

test("die Aufrufer-Frist im Gegenversuch oeffnet die Sicherung NICHT (Runde 2)", async () => {
  // Review-Befund: der Gegenversuch prufte nur ZeitbudgetErschoepft, nicht
  // a.signal?.aborted — die ablaufende Plan-Frist haette meldeFehlschlag
  // gegen ein Modell gebucht, das nie ausgefallen ist, und drei solche
  // Ereignisse sperren es prozessweit fuer ALLE Pfade. Der bestehende
  // Regex-Guard konnte das nicht sehen (das Vorkommen im Primaerpfad reicht
  // ihm). Deshalb hier VERHALTEN: dreimal derselbe Ablauf, danach muss die
  // Sicherung des Gegenmodells zu bleiben.
  const { sicherungOffen } = await import("../lib/llm/rueckfall.ts");
  for (let i = 0; i < 3; i++) {
    const controller = new AbortController();
    globalThis.fetch = async (url, init) => {
      const body = JSON.parse(init?.body ?? "{}");
      aufrufe.push({ url: String(url), model: body.model });
      // Primaermodell: echter Anbieterfehler OHNE Fristbezug.
      if (body.model === GLM) return new Response('{"error":"kaputt"}', { status: 500 });
      // Gegenmodell haengt — und waehrenddessen laeuft die Aufrufer-Frist ab.
      controller.abort();
      return new Promise((_, reject) =>
        init?.signal?.aborted
          ? reject(new DOMException("The operation was aborted.", "AbortError"))
          : init?.signal?.addEventListener("abort", () => reject(new DOMException("The operation was aborted.", "AbortError"))),
      );
    };
    await assert.rejects(
      strukturierterAufruf({
        label: "frist-test",
        model: GLM,
        maxTokens: 200,
        system: "x",
        inhalt: [{ art: "text", text: "y" }],
        signal: controller.signal,
      }),
      /aborted/i,
    );
  }
  assert.equal(sicherungOffen(FLASH), false, "die eigene Frist hat die Sicherung des Gegenmodells geoeffnet");

  // GEGENPROBE: ohne Aufrufer-Signal ist ein echter Fehler des Gegenmodells
  // sehr wohl dessen Schuld — drei Durchlaeufe muessen die Sicherung oeffnen.
  _sicherungZuruecksetzen();
  for (let i = 0; i < 3; i++) {
    globalThis.fetch = async (url, init) => {
      const body = JSON.parse(init?.body ?? "{}");
      aufrufe.push({ url: String(url), model: body.model });
      return new Response('{"error":"kaputt"}', { status: 500 });
    };
    await assert.rejects(
      strukturierterAufruf({ label: "frist-test2", model: GLM, maxTokens: 200, system: "x", inhalt: [{ art: "text", text: "y" }] }),
    );
  }
  assert.equal(sicherungOffen(FLASH), true, "echte Gegenmodell-Fehler muessen weiterhin zaehlen");
});
