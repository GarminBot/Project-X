// Kein Aufruf ueber 100'000 Token Eingabe (R-137): lib/llm/eingabeGrenze.ts an allen Wegen zum Modell.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

process.env.DATABASE_URL ??= "postgres://localhost:1/keine";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "test";
process.env.LLM_BACKOFF_MS = "1";

const { begrenzeChat, begrenzeFrage, begrenzeStruktur, schaetzeTokens, EingabeZuGross, MARKE_AELTER, MARKE_ERGEBNIS, KUERZBARE_BLOECKE } = await import("../lib/llm/eingabeGrenze.ts");
const { STARTWERTE } = await import("../lib/startwerte.ts");
const { chatAufruf } = await import("../lib/llm/chatAufruf.ts");
const { frageModell } = await import("../lib/llm/aufruf.ts");
const { strukturierterAufruf } = await import("../lib/llm/strukturiert.ts");
const { route } = await import("../lib/modelRouting.ts");

const K = STARTWERTE.kosten;
const MODELL = route("chat", undefined, { fremdErlaubt: true }).model;
const WOCHENTAG = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const tag = (i) => {
  const d = new Date(Date.UTC(2026, 10, 30) - i * 86_400_000);
  return { iso: d.toISOString().slice(0, 10), name: WOCHENTAG[d.getUTCDay()] };
};
const tageszeilen = (n, laenge, folge = "") => Array.from({ length: n }, (_x, i) => `- ${tag(i).name} ${tag(i).iso}: ${"x".repeat(laenge)}${folge}`).join("\n");

/** Alles, was nie gekuerzt werden darf: Sicherheit, Vorgaben, Abmachungen und ein Block, den der Code nicht kennt. */
const GESCHUETZT = [
  "## Gedächtnis\n- Knie links seit dem Sommer empfindlich, keine Sprünge.",
  "## Anweisungen des Athleten\nDienstags nie vor 18 Uhr.",
  "## Krankheitszeichen (gerechnet)\nFieber gestern: heute kein Training.",
  "## Beschwerden\nKnie links, offen seit 3 Tagen: keine Laufeinheit.",
  "## Gate fuer die naechsten Einheiten (Abschnitt 15.1/15.3)\nHIT gesperrt.",
  "## Ueberlastung (gerechnet)\nREDUZIEREN.",
  "## Energieverfuegbarkeit (Screening, Abschnitt 6)\nVERDACHT.",
  "## Wochenskelett (fest vereinbart, gilt dauerhaft)\nMittwoch frei.",
  "## Wettkämpfe\n- 2027-04-11: Halbmarathon.",
  "## Ein Block von morgen\n- Mo 2026-01-05: diese Zeile bleibt, der Block ist nicht genannt.",
];
const kontext = (tage, laenge) =>
  [GESCHUETZT.slice(0, 2).join("\n\n"), `## Letzte Trainings\n${tageszeilen(tage, laenge)}`, `## Gesundheitsdaten\nACHTUNG vorne.\n${tageszeilen(tage, laenge, "\n  Phasen: Tief 80 Min")}\nErholung heute: 61/100`, GESCHUETZT.slice(2).join("\n\n")].join("\n\n");
const geschuetztDa = (text) => { for (const b of GESCHUETZT) assert.ok(text.includes(b), `fehlt nach dem Kuerzen: ${b.split("\n")[0]}`); };

const stumm = async (f) => {
  const zeilen = [];
  const alt = { warn: console.warn, error: console.error, log: console.log };
  for (const k of Object.keys(alt)) console[k] = (...x) => zeilen.push(x.join(" "));
  try { return { wert: await f(), zeilen }; } catch (fehler) { return { fehler, zeilen }; } finally { Object.assign(console, alt); }
};
const verlauf = (n, laenge) => Array.from({ length: n }, (_x, i) => ({ role: i % 2 ? "assistant" : "user", content: `Nachricht ${i} ${"y".repeat(laenge)}` }));
const chat = ({ tage = 5, laenge = 50, nachrichten = 0, nl = 100, danach = [], frage = "Was steht heute an?" } = {}) => ({
  model: MODELL,
  maxTokens: 1000,
  label: "chat",
  system: [{ type: "text", text: "Du bist der Coach. ## Grenzen\nKeine Diagnose." }],
  tools: [],
  messages: [
    { role: "user", content: `<athlete_context>\n${kontext(tage, laenge)}\n</athlete_context>` },
    { role: "assistant", content: "Verstanden." },
    ...verlauf(nachrichten, nl),
    { role: "user", content: frage },
    ...danach,
  ],
});

test("unter der Grenze kommt die Anfrage unveraendert zurueck", async () => {
  const a = chat();
  const { wert, zeilen } = await stumm(() => begrenzeChat(a, "chat"));
  assert.equal(wert, a);
  assert.equal(zeilen.length, 0);
});

test("Schaetzung: nie weniger Token, als an echten Anfragen gemessen wurden", () => {
  // Dieselben 195'934 Zeichen (Chat mit allen Werkzeugen), gezaehlt vom jeweiligen Anbieter am 20.12.2026.
  for (const [model, gezaehlt] of [["deepseek/deepseek-v4.1-flash-1017", 64_436], ["z-ai/glm-5.3-flash", 61_951], ["claude-sonnet-5", 102_581], ["anthropic/claude-haiku-5.5", 102_581]]) {
    const t = schaetzeTokens(195_934, model);
    assert.ok(t >= gezaehlt && t < gezaehlt * 1.2, `${model}: ${t} geschaetzt, ${gezaehlt} gezaehlt`);
  }
});

test("zuerst weicht der Verlauf, der Kontext bleibt ganz, die letzten Nachrichten auch", async () => {
  const a = chat({ nachrichten: 40, nl: 9_000 });
  const { wert } = await stumm(() => begrenzeChat(a, "chat"));
  assert.ok(wert.messages.length < a.messages.length);
  assert.deepEqual(wert.messages.slice(0, 2), a.messages.slice(0, 2));
  assert.deepEqual(wert.messages.slice(-K.verlaufMindestens - 1), a.messages.slice(-K.verlaufMindestens - 1));
  for (let i = 1; i < wert.messages.length; i++) assert.notEqual(wert.messages[i].role, wert.messages[i - 1].role, "die Rollen wechseln sich weiter ab");
  assert.ok(a.messages.length === 43, "das Original bleibt, wie es war");
});

test("die letzten sechs Nachrichten bleiben auch dann, wenn der Verlauf allein nicht reicht", async () => {
  // Der Kontext ist so gross, dass der ganze aeltere Verlauf weg muss und danach noch Tage weichen.
  const a = chat({ tage: 200, laenge: 900, nachrichten: 20, nl: 500 });
  const { wert } = await stumm(() => begrenzeChat(a, "chat"));
  assert.deepEqual(wert.messages.slice(-1 - K.verlaufMindestens), a.messages.slice(-1 - K.verlaufMindestens));
  assert.ok(wert.messages.length < a.messages.length, "vom aelteren Verlauf ist etwas gewichen");
});

test("ein Bild im Gespraech zaehlt mit: mit Bildern wird gekuerzt, ohne nicht", async () => {
  const bild = { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AAAA" } };
  const mit = (n) => chat({ nachrichten: 40, nl: 5_000, frage: [{ type: "text", text: "Was siehst du?" }, ...Array.from({ length: n }, () => bild)] });
  const ohne = mit(0);
  assert.equal((await stumm(() => begrenzeChat(ohne, "chat"))).wert, ohne);
  const { wert } = await stumm(() => begrenzeChat(mit(20), "chat"));
  assert.ok(wert.messages.length < ohne.messages.length, "20 Bilder fuehren ueber die Grenze");
  assert.equal(wert.messages.at(-1).content.length, 21, "die Bilder selbst bleiben");
});

test("dann weichen alte Tage: die neuesten bleiben, die geschuetzten Bloecke bleiben Wort fuer Wort", async () => {
  const a = chat({ tage: 400, laenge: 600 });
  const { wert, zeilen } = await stumm(() => begrenzeChat(a, "chat"));
  const text = wert.messages[0].content;
  geschuetztDa(text);
  assert.ok(text.includes("ACHTUNG vorne.") && text.includes("Erholung heute: 61/100"));
  for (let i = 0; i < K.tageMindestens; i++) assert.equal(text.split(`- ${tag(i).name} ${tag(i).iso}: x`).length, 3, `Tag ${i} fehlt`);
  assert.equal(text.split(`${tag(399).iso}: x`).length, 2, "der aelteste Trainingstag ist weg, bei den Gesundheitstagen musste nichts weichen");
  assert.ok(text.includes(MARKE_AELTER));
  assert.equal((text.match(/^- .. \d{4}-\d{2}-\d{2}: x+\n {2}Phasen/gm) ?? []).length, (text.match(/^ {2}Phasen/gm) ?? []).length, "keine Folgezeile ohne ihren Tag");
  assert.ok(zeilen.some((z) => /\[eingabe\] chat: geschaetzt \d+ Token, gekuerzt auf \d+/.test(z)));
  assert.ok(!zeilen.join("").includes("Knie"), "im Protokoll stehen keine Inhalte");
});

test("es weicht nur so viel wie noetig", async () => {
  const a = chat({ tage: 400, laenge: 330 });
  const { wert } = await stumm(() => begrenzeChat(a, "chat"));
  const t = schaetzeTokens(wert.messages.reduce((n, m) => n + m.content.length, 0), MODELL);
  assert.ok(t <= K.eingabeMax && t > K.eingabeMax * 0.97, `${t}`);
});

test("Werkzeug-Ergebnisse zuletzt, das aelteste zuerst, und jeder Aufruf behaelt sein Ergebnis", async () => {
  const danach = [1, 2].flatMap((i) => [
    { role: "assistant", content: [{ type: "tool_use", id: `t${i}`, name: "consult_framework", input: {} }] },
    { role: "user", content: [{ type: "tool_result", tool_use_id: `t${i}`, content: "z".repeat(150_000) }] },
  ]);
  const { wert } = await stumm(() => begrenzeChat(chat({ danach }), "chat"));
  const [, , , , r1, , r2] = [null, null, ...wert.messages];
  assert.ok(r1 && r2);
  const erg = wert.messages.filter((m) => Array.isArray(m.content) && m.content[0].type === "tool_result").map((m) => m.content[0]);
  assert.deepEqual(erg.map((e) => e.tool_use_id), ["t1", "t2"]);
  assert.ok(erg[0].content.endsWith(MARKE_ERGEBNIS));
  assert.equal(erg[1].content.length, 150_000, "das juengste Ergebnis bleibt, solange das aeltere reicht");
  geschuetztDa(wert.messages[0].content);
});

test("reicht das alles nicht, geht nichts hinaus", async () => {
  const { fehler, zeilen } = await stumm(() => begrenzeChat(chat({ frage: "a".repeat(400_000) }), "chat"));
  assert.ok(fehler instanceof EingabeZuGross);
  assert.ok(zeilen.some((z) => /nicht gesendet/.test(z)));
});

test("Plan: Tage und Nachschlage-Kapitel weichen, Regeln, Auftrag und geschuetzte Bloecke nicht", async () => {
  const { planSystemRahmen } = await import("../lib/phasePlan.ts");
  const rahmen = planSystemRahmen(null);
  const a = { label: "plan", model: MODELL, maxTokens: 10, system: [{ type: "text", text: rahmen }, { type: "text", text: "AUFTRAG" }], inhalt: [{ art: "text", text: `<athleten_kontext>\n${kontext(60, 200)}\n</athleten_kontext>` }], schema: { a: 1 } };
  const { wert, fehler } = await stumm(() => begrenzeStruktur(a));
  assert.equal(fehler, undefined);
  geschuetztDa(wert.inhalt[0].text);
  const neu = wert.system[0].text;
  assert.ok(neu.length < rahmen.length);
  assert.equal(neu.slice(neu.indexOf("</trainingswissenschaft>")), rahmen.slice(rahmen.indexOf("</trainingswissenschaft>")), "die Regelliste bleibt ganz");
  for (const k of ["## 0. Engine-Regeln-Register", "## 5. Adaptive Steuerung", "## 6. Ern", "## 11. Return", "## 12. Over"]) assert.ok(neu.includes(`\n${k}`), k);
  assert.equal(wert.system[1].text, "AUFTRAG");
});

test("Anhaenge zaehlen pauschal, ein zu langes Dokument geht nicht hinaus", async () => {
  const a = (inhalt) => ({ label: "pdf-auswertung", model: MODELL, system: "", inhalt });
  const bild = { art: "bild", mediaType: "image/png", base64: "A".repeat(3_000_000) };
  assert.equal((await stumm(() => begrenzeStruktur(a([bild])))).fehler, undefined);
  assert.ok((await stumm(() => begrenzeStruktur(a(Array(60).fill(bild))))).fehler instanceof EingabeZuGross);
  assert.equal((await stumm(() => begrenzeStruktur(a([{ art: "dokument", base64: "A" }])))).fehler, undefined);
  assert.ok((await stumm(() => begrenzeStruktur(a([{ art: "dokument", base64: "A", seiten: 200 }])))).fehler instanceof EingabeZuGross);
});

test("die drei Wege senden nie mehr als die Grenze", async () => {
  const echt = globalThis.fetch;
  const laengen = [];
  globalThis.fetch = async (_u, init) => {
    const b = JSON.parse(init.body);
    laengen.push(b.messages.reduce((n, m) => n + (typeof m.content === "string" ? m.content.length : JSON.stringify(m.content).length), 0));
    return new Response(JSON.stringify({ model: b.model, provider: "T", choices: [{ message: { role: "assistant", content: "ok" }, finish_reason: "stop" }], usage: {} }), { headers: { "content-type": "application/json" } });
  };
  try {
    const gross = kontext(500, 500);
    const { fehler } = await stumm(async () => {
      await chatAufruf(chat({ tage: 500, laenge: 500 }));
      await frageModell({ label: "x", model: MODELL, maxTokens: 10, system: "S", frage: gross });
      await strukturierterAufruf({ label: "x", model: MODELL, maxTokens: 10, system: "S", inhalt: [{ art: "text", text: gross }] });
      for (const f of [() => frageModell({ label: "x", model: MODELL, maxTokens: 10, system: "S", frage: "a".repeat(400_000) })]) await assert.rejects(f, { name: "EingabeZuGross" });
    });
    assert.equal(fehler, undefined);
    assert.equal(laengen.length, 3);
    for (const l of laengen) assert.ok(l > 200_000 && l <= K.eingabeMax * K.zeichenJeToken + 100, `${l}`);
  } finally {
    globalThis.fetch = echt;
  }
});

test("jeder Weg zum Modell traegt die Grenze, direkt nach der Notbremse", () => {
  for (const datei of readdirSync(new URL("../lib/llm/", import.meta.url))) {
    const q = readFileSync(new URL(`../lib/llm/${datei}`, import.meta.url), "utf8");
    if (!/await sperreBeiGesamtbudget\(/.test(q)) continue;
    assert.match(q, /await sperreBeiGesamtbudget\([^\n]*\);\r?\n[^\n]*\r?\n[^\n]*begrenze(?:Chat|Frage|Struktur)\(/, datei);
  }
});

test("kuerzbar ist nur, was benannt ist, und keiner der Bloecke traegt Sicherheit oder Vorgaben", () => {
  assert.deepEqual([...KUERZBARE_BLOECKE], ["Letzte Trainings", "Gesundheitsdaten"]);
  const coach = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  for (const b of KUERZBARE_BLOECKE) assert.ok(coach.includes(`\n## ${b}`), `${b} gibt es im Kontext nicht mehr`);
});

test("ausserhalb der Produktion steht im Protokoll, wer ueber seinem Token-Budget liegt", async () => {
  const { zeilen } = await stumm(() => begrenzeFrage({ label: "briefing", model: MODELL, system: "S", frage: "a".repeat(100_000) }));
  assert.ok(zeilen.some((z) => /\[eingabe\] briefing: geschaetzt \d+ Token, Budget 20000/.test(z)));
  assert.equal((await stumm(() => begrenzeFrage({ label: "meal", model: MODELL, system: "S", frage: "a".repeat(100_000) }))).zeilen.length, 0);
});
