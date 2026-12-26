// S-29 (R-137): «Vielnutzer erreicht 80 % des Monatsbudgets → Chat wechselt auf das Ausweichmodell;
// Plan und Sicherheitsfunktionen unveraendert.» (Fynn, 22.12.2026)
//
// AUSGELIEFERT IST DER WECHSEL AUSGESCHALTET: Fynn will jeden Modellwechsel samt Kosten zuerst sehen
// (26.12.2026). Zwei Tests pruefen diesen Stand. Die uebrigen schalten ihn ein, damit er am Tag der
// Freigabe stimmt.
//
// Zwei Ebenen: das Routing als reine Funktion, und die echten Wege (Web-Chat und Messenger) mit einem
// Konto, dessen Kosten in api_usage stehen. Das Modell ist abgefangen; gelesen wird, welches Modell
// die Anfrage traegt.
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.APP_URL = "https://sniixx.com";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-kosten";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "attrappe";
delete process.env.COACH_CHAT_MODEL;
delete process.env.COACH_PROBEZEIT_AKTIV;

const { db } = await import("../db/index.ts");
const { apiUsage, athleteProfiles, users } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { route, ALLE_TASK_TYPEN } = await import("../lib/modelRouting.ts");
const { BUDGET_USD, bewerte } = await import("../lib/budget.ts");
const { CHAT_AUSWEICH, FLASH, GLM, HAIKU, PRO, istBekannt, kannBilder, modell } = await import("../lib/llm/modelle.ts");
const { STARTWERTE } = await import("../lib/startwerte.ts");
const { askCoach } = await import("../lib/chatbot.ts");
const { POST } = await import("../app/api/coach/route.ts");
// Der Testlader ersetzt lib/usage.ts; hier zaehlt die echte Abfrage auf api_usage.
const { leseKostenlage } = await import("../lib/usage.ts?echt");
globalThis.__kostenlage = leseKostenlage;

const lage = (anteil) => bewerte({ monatUsd: BUDGET_USD * anteil, tagUsd: 0.1, chatHeute: 3 });
const chat = (anteil, opts = {}) => route("chat", anteil == null ? undefined : lage(anteil), { fremdErlaubt: true, ...opts });

const AUSGELIEFERT = STARTWERTE.kosten.ausweichAn;
STARTWERTE.kosten.ausweichAn = true;
/** Einmal mit dem Schalter, wie er ausgeliefert wird: aus. */
const ausgeschaltet = async (fn) => {
  STARTWERTE.kosten.ausweichAn = false;
  try {
    await fn();
  } finally {
    STARTWERTE.kosten.ausweichAn = true;
  }
};

// ── Der Stand, der live geht ──────────────────────────────────────────────

test("ohne Fynns Ja wechselt kein Modell: der Schalter ist aus, und das Budget aendert am Chat nichts", async () => {
  assert.equal(AUSGELIEFERT, false, "erst Modell und Kosten zeigen, dann Fynns Ja (REGELN.md, «Modellwechsel nur mit Fynns Ja»)");
  await ausgeschaltet(() => {
    const normal = chat(0.1);
    assert.equal(normal.model, FLASH);
    for (const anteil of [0.79, 0.8, 1, 3]) assert.deepEqual(chat(anteil), normal, `${anteil}`);
  });
});

// ── Das Routing ───────────────────────────────────────────────────────────

test("S-29: bei 79 % das bisherige Modell, ab 80 % das Ausweichmodell", () => {
  assert.equal(STARTWERTE.kosten.ausweichAb, 0.8);
  assert.equal(chat(null).model, FLASH);
  assert.equal(chat(0.79).model, FLASH);
  assert.equal(chat(0.79).entscheidung.herkunft, "code_default");
  for (const anteil of [0.8, 0.95, 1, 3]) {
    const r = chat(anteil);
    assert.equal(r.model, CHAT_AUSWEICH, `${anteil}`);
    assert.equal(r.entscheidung.modelKey, CHAT_AUSWEICH);
    assert.equal(r.entscheidung.herkunft, "budget", "auf /admin steht, warum");
  }
  assert.notEqual(CHAT_AUSWEICH, FLASH);
});

test("S-29: jede andere Aufgabe laeuft bei 79 %, 80 % und 300 % genau gleich", () => {
  for (const typ of ALLE_TASK_TYPEN.filter((t) => t !== "chat")) {
    const vorher = route(typ, lage(0.79), { fremdErlaubt: true });
    for (const anteil of [0.8, 1, 3]) assert.deepEqual(route(typ, lage(anteil), { fremdErlaubt: true }), vorher, `${typ} bei ${anteil}`);
    assert.deepEqual(route(typ, undefined, { fremdErlaubt: true }), vorher, `${typ} ohne Lage`);
  }
});

test("S-29: ein Bild geht bei jedem Budgetstand an ein Modell mit Bildverstaendnis", () => {
  for (const anteil of [0.79, 0.8, 3]) {
    const r = route("vision", lage(anteil), { fremdErlaubt: true, wahl: { bild: CHAT_AUSWEICH, chat: FLASH }, wahlHerkunft: { bild: "user_override", chat: "user_override" } });
    assert.equal(kannBilder(r.model), true, `${anteil}: ${r.model}`);
    assert.equal(r.model, GLM);
  }
});

test("nur das Modell wechselt: gleicher Kontext, gleiches Denken, keine kuerzere Antwort", () => {
  const a = chat(0.79);
  const b = chat(0.8);
  assert.equal(b.kontextVoll, a.kontextVoll);
  assert.equal(b.reasoning, a.reasoning);
  assert.equal(b.batch, a.batch);
  assert.deepEqual(b.thinking, a.thinking);
  assert.ok(b.maxTokens >= a.maxTokens, "die Obergrenze der Antwort sinkt nie");
});

test("das Ausweichmodell steht im Register, kann Werkzeuge und laeuft nur ueber genannte Anbieter", () => {
  assert.equal(istBekannt(CHAT_AUSWEICH), true);
  const m = modell(CHAT_AUSWEICH);
  assert.equal(m.werkzeuge, true);
  assert.equal(m.anbieter, "openrouter");
  assert.ok(m.maxOutput >= STARTWERTE.kosten.ausweichMaxTokens);
  const erklaerung = readFileSync(new URL("../content/datenschutz.md", import.meta.url), "utf8").toLowerCase();
  for (const a of m.anbieterListe) assert.ok(erklaerung.includes(a.split("/")[0]), `${a} fehlt in der Datenschutzerklaerung`);
});

test("wessen Wahl gilt: die bewusste Kontowahl bleibt, die Vorgabe und die globale Wahl wechseln", () => {
  const wahl = (chatModell, herkunft) => ({ wahl: { chat: chatModell }, wahlHerkunft: { chat: herkunft } });
  const bei = (m, h) => chat(0.9, wahl(m, h));
  assert.equal(bei(PRO, "user_override").model, PRO, "ein anderes Modell fuer dieses Konto ist ein Entscheid von Fynn");
  assert.equal(bei(PRO, "user_override").entscheidung.herkunft, "user_override");
  assert.equal(bei(FLASH, "user_override").model, CHAT_AUSWEICH, "die Vorgabe als Kontowahl sagt nichts anderes als die Vorgabe");
  assert.equal(bei(FLASH, "global_default").model, CHAT_AUSWEICH);
  assert.equal(bei(PRO, "global_default").model, CHAT_AUSWEICH, "die globale Wahl gilt fuer alle, die Budgetregel auch");
  assert.equal(bei(HAIKU, "global_default").model, HAIKU, "Not-Schalter auf Anthropic: automatisch wechselt nichts weg davon");
  assert.equal(bei(CHAT_AUSWEICH, "user_override").entscheidung.herkunft, "user_override");
});

test("Notausgang COACH_CHAT_MODEL und ausgeschaltetes OpenRouter schlagen die Budgetregel", () => {
  process.env.COACH_CHAT_MODEL = GLM;
  try {
    assert.equal(chat(0.9).model, GLM);
  } finally {
    delete process.env.COACH_CHAT_MODEL;
  }
  process.env.ENABLE_OPENROUTER = "0";
  try {
    assert.equal(chat(0.9).model, HAIKU);
  } finally {
    process.env.ENABLE_OPENROUTER = "1";
  }
  assert.equal(route("chat", lage(0.9)).model, HAIKU, "wer kein fremdes Modell ausfuehren kann, bekommt keines");
});

// ── Die echten Wege ───────────────────────────────────────────────────────

const echtesFetch = globalThis.fetch;
let anfragen = [];
/** Je Aufruf der naechste Schritt, der letzte bleibt: ein Text oder ein Werkzeugaufruf. */
let schritte = ["Alles klar."];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  if (!String(url).includes("openrouter.ai")) return json({ error: "im Test gesperrt" }, 503);
  const body = JSON.parse(init?.body ?? "{}");
  anfragen.push(body);
  const s = schritte.length > 1 ? schritte.shift() : schritte[0];
  const usage = { prompt_tokens: 10, completion_tokens: 20 };
  if (typeof s !== "string") {
    const message = { role: "assistant", content: "", tool_calls: [{ id: randomUUID(), type: "function", function: { name: s.name, arguments: JSON.stringify(s.input) } }] };
    return json({ model: body.model, provider: "TestProvider", choices: [{ message, finish_reason: "tool_calls" }], usage });
  }
  if (body.stream) {
    const teile = [{ model: body.model, provider: "TestProvider", choices: [{ delta: { role: "assistant", content: s } }] }, { model: body.model, choices: [{ delta: {}, finish_reason: "stop" }], usage }];
    return new Response(teile.map((o) => `data: ${JSON.stringify(o)}\n\n`).join("") + "data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } });
  }
  return json({ model: body.model, provider: "TestProvider", choices: [{ message: { role: "assistant", content: s }, finish_reason: "stop" }], usage });
};
const konten = [];
beforeEach(() => {
  anfragen = [];
  schritte = ["Alles klar."];
});
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

/** Ein Konto, das in diesem Monat schon diesen Anteil seines Budgets gebraucht hat. */
async function konto(anteil) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `kosten-${id}@test.invalid`, name: "Lea Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: "Europe/Zurich", morningBriefingEnabled: false, lastBackgroundCheckAt: new Date() });
  await db.insert(apiUsage).values({ userId: id, model: FLASH, label: "chat", inputTokens: 1000, outputTokens: 10, costUsd: BUDGET_USD * anteil });
  return id;
}
const webChat = async (id, content) => {
  globalThis.__angemeldet = { sub: id, email: `kosten-${id}@test.invalid` };
  return (await POST(new Request("https://sniixx.com/api/coach", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content }] }) }))).text();
};

for (const [weg, frag] of [["Web-Chat", webChat], ["Messenger", (id, text) => askCoach(id, text)]]) {
  test(`S-29 am echten Weg (${weg}): 79 % bleibt, 80 % wechselt, die Antwort nennt davon nichts`, async () => {
    const unter = await konto(0.79);
    const a = await frag(unter, "Wie sieht meine Woche aus?");
    assert.ok(anfragen.length > 0);
    assert.deepEqual([...new Set(anfragen.map((x) => x.model))], [FLASH]);
    const vorher = anfragen[0];

    anfragen = [];
    const drueber = await konto(0.8);
    const b = await frag(drueber, "Wie sieht meine Woche aus?");
    assert.deepEqual([...new Set(anfragen.map((x) => x.model))], [CHAT_AUSWEICH]);
    assert.equal(b, a, "kein Hinweis auf den Wechsel");
    assert.equal(anfragen[0].reasoning?.effort, "high");
    assert.deepEqual(anfragen[0].tools, vorher.tools, "dieselben Werkzeuge");
    assert.equal(anfragen[0].messages[0].content, vorher.messages[0].content, "derselbe System-Prompt");
  });

  test(`ausgeschaltet bleibt am echten Weg (${weg}) auch ueber 80 % das bisherige Modell`, async () => {
    const id = await konto(0.95);
    await ausgeschaltet(() => frag(id, "Wie sieht meine Woche aus?"));
    assert.ok(anfragen.length > 0);
    assert.deepEqual([...new Set(anfragen.map((x) => x.model))], [FLASH]);
  });
}

test("S-29: eine Antwort wechselt nicht in der Mitte, auch wenn sie ueber die Schwelle fuehrt", async () => {
  const id = await konto(0.7999);
  schritte = [{ name: "manage_memory", input: { action: "list" } }, "Alles klar."];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const antwort = await original(url, init);
    // Nach der ersten Runde liegt das Konto ueber 80 %.
    if (anfragen.length === 1) await db.insert(apiUsage).values({ userId: id, model: FLASH, label: "chat", inputTokens: 1, outputTokens: 1, costUsd: 0.5 });
    return antwort;
  };
  try {
    await askCoach(id, "Was weisst du ueber mich?");
  } finally {
    globalThis.fetch = original;
  }
  assert.ok(anfragen.length >= 2);
  assert.deepEqual([...new Set(anfragen.map((x) => x.model))], [FLASH]);
  anfragen = [];
  await askCoach(id, "Und sonst?");
  assert.equal(anfragen[0].model, CHAT_AUSWEICH, "die naechste Nachricht schon");
});

test("der Geburtstagsgruss ist kein Gespraech und wechselt nicht", () => {
  const quelle = readFileSync(new URL("../lib/geburtstagsgruss.ts", import.meta.url), "utf8");
  assert.match(quelle, /routeFuerAthlet\(userId, "chat", undefined, \{ fremdErlaubt: true \}\)/);
});
