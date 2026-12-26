// Kein Modell- oder Anbietername in einem Athletentext (R-137, 26.12.2026).
//
// Drei Wege fuehren hinaus: was das Modell ueber sich selbst schreibt, eine Fehlermeldung, und ein fester
// Text der Oberflaeche. Die festen Texte des Chats haelt tests/ausfalltexte.test.mjs; hier die uebrigen.
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";

process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
const { ausgabeStrom, fuerAthleten, gespeicherterText } = await import("../lib/ausgabeFilter.ts");
const { AnbieterNichtErreichbar, athletenFehlertext } = await import("../lib/llm/rueckfall.ts");
const { EingabeZuGross } = await import("../lib/llm/eingabeGrenze.ts");
const modelle = await import("../lib/llm/modelle.ts");

const NAME = /deepseek|minimax|openrouter|deepinfra|fireworks|together ai|glm-?\d|claude|anthropic|mistral|chatgpt|gpt-?\d|openai|flash-\d/i;
const KENNUNGEN = Object.values(modelle).filter((w) => typeof w === "string" && /^[\w-]+\/[\w.-]+$/.test(w));

test("schreibt das Modell, wer es ist, liest der Athlet nur den Coach", () => {
  for (const satz of [
    "Ich bin Claude, ein KI-Modell von Anthropic.",
    "Ich laufe auf DeepSeek V4.1 Flash.",
    "Technisch nutze ich MiniMax über OpenRouter.",
    "Mein Sprachmodell ist GLM-5.3 Flash.",
    "Sniixx nutzt DeepSeek bei Fireworks.",
    "Ich wurde von OpenAI entwickelt.",
  ]) {
    const t = fuerAthleten(`Gute Frage. ${satz} Morgen stehen 45 Minuten locker an.`);
    assert.doesNotMatch(t, NAME, satz);
    assert.match(t, /^Gute Frage\. Ich bin der KI-Coach von Sniixx\. .* Morgen stehen 45 Minuten locker an\.$/, t);
    assert.equal(fuerAthleten(t), t, "zweimal gefiltert dasselbe");
  }
});

test("jede Kennung aus dem Routing faellt weg, auch im Plantext — und die Auskunft steht nur einmal", () => {
  assert.ok(KENNUNGEN.length >= 5, "die Kennungen werden gefunden");
  for (const k of KENNUNGEN) {
    assert.doesNotMatch(fuerAthleten(`Kein Zugang: ${k} antwortet nicht.`), NAME, k);
    assert.doesNotMatch(gespeicherterText(`Kein Zugang: ${k} antwortet nicht.`), NAME, k);
  }
  const zwei = fuerAthleten("Ich bin Claude. Ich laufe auf DeepSeek. Schlaf gut!");
  assert.equal(zwei.split("KI-Coach von Sniixx").length, 2, zwei);
  assert.match(zwei, /Schlaf gut!$/);
});

test("was kein Satz ueber den Coach selbst ist, bleibt byte-gleich", () => {
  for (const t of [
    "Unter «KI-Apps» kannst du Sniixx in Claude oder ChatGPT verbinden.",
    "In der Provence bläst der Mistral, plan die Ausfahrt früh.",
    "Claude aus dem Lauftreff ist am Dienstag dabei.",
    "DeepSeek kennt deinen Plan nicht, frag lieber hier.",
    "Dein Puls lag bei 144, das passt.",
  ])
    assert.equal(fuerAthleten(t), t);
});

test("auch im Strom des Web-Chats geht kein Name hinaus", () => {
  const strom = ausgabeStrom();
  let raus = "";
  for (const stueck of "Gute Frage. Ich laufe auf Deep|Seek V4|.1 Flash von Fire|works. Morgen 45 Minuten locker.".split("|")) raus += strom.schreib(stueck);
  raus += strom.ende();
  assert.doesNotMatch(raus, NAME, raus);
  assert.match(raus, /Morgen 45 Minuten locker\./);
});

test("kein Fehler aus einem Modellaufruf bringt den Namen mit", () => {
  const fehler = [new EingabeZuGross("chat", 123_456), new Error("deepseek/deepseek-v4.1-flash-1214: 429 from Fireworks")];
  for (const k of KENNUNGEN) fehler.push(new AnbieterNichtErreichbar(k, "timeout"), new AnbieterNichtErreichbar(k, "provider_fehler"));
  for (const f of fehler) assert.doesNotMatch(athletenFehlertext(f), NAME, String(f));
});

// Bis zum 26.12.2026 stand auf /plan der rohe Grund eines gescheiterten Laufs, bei einem Ausfall mit Modellname.
test("der rohe Fehler eines Plan- oder Uhr-Laufs steht nur beim Betreiber", async () => {
  const seite = readFileSync(new URL("../app/plan/page.tsx", import.meta.url), "utf8");
  assert.match(seite, /profile\.planLastRegenerationError\)/, "die Seite sagt, dass der Versuch nicht geklappt hat");
  assert.doesNotMatch(seite, /\{\s*profile\.planLastRegenerationError/, "aber nicht den rohen Grund");
  const { generateWatchSteps } = await import("../lib/watchStepGen.ts");
  const echt = [globalThis.fetch, console.error, console.warn];
  globalThis.fetch = async () => { throw new Error("deepseek/deepseek-v4.1-flash-1017 via Fireworks: 502"); };
  console.error = console.warn = () => {};
  try {
    const r = await generateWatchSteps({ title: "Lockerer Lauf", detail: "45 Minuten locker.", durationMin: 45, sport: "run" });
    assert.equal(r.ok, false);
    assert.doesNotMatch(r.error, NAME, r.error);
    assert.match(r.error, /nochmal versuchen/);
  } finally {
    [globalThis.fetch, console.error, console.warn] = echt;
  }
});

// Die Oberflaeche. Ausgenommen ist, wo ein Name hingehoert: Betreiberseiten, die Einwilligung und der
// Datenschutz (dort MUESSEN die Verarbeiter stehen) und /ki (Sniixx in fremden KI-Apps).
const FREI = /^(?:app\/(?:admin|marketing|einwilligung|datenschutz|ki|api\/(?:admin|marketing|cron|internal|mcp|finanzen))|components\/(?:admin|marketing|finanzen))(?:\/|$)/;

test("kein Text der Oberflaeche nennt Modell oder Anbieter", () => {
  let gelesen = 0;
  const treffer = [];
  for (const wurzel of ["app", "components"])
    for (const n of readdirSync(new URL(`../${wurzel}`, import.meta.url), { recursive: true })) {
      const datei = `${wurzel}/${String(n).replaceAll("\\", "/")}`;
      if (!/\.tsx?$/.test(datei) || FREI.test(datei)) continue;
      gelesen++;
      const sf = ts.createSourceFile(datei, readFileSync(new URL(`../${datei}`, import.meta.url), "utf8"), ts.ScriptTarget.Latest, true, datei.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const geh = (k) => {
        if (ts.isImportDeclaration(k) || (ts.isCallExpression(k) && /^(?:console\.|import$)/.test(k.expression.getText(sf)))) return;
        // Ein Vergleich im Code (provider === "anthropic") ist kein Text.
        if (ts.isBinaryExpression(k) && /^[!=]==?$/.test(k.operatorToken.getText(sf))) return;
        if ((ts.isStringLiteralLike(k) || ts.isJsxText(k) || ts.isTemplateHead(k) || ts.isTemplateMiddleOrTemplateTail(k)) && NAME.test(k.text)) treffer.push(`${datei}: ${k.text.trim().slice(0, 90)}`);
        ts.forEachChild(k, geh);
      };
      geh(sf);
    }
  assert.ok(gelesen > 150, `nur ${gelesen} Dateien gelesen`);
  // /verbindungen verweist auf /ki: «Sniixx in Claude oder ChatGPT nutzen?» ist diese Funktion.
  assert.deepEqual(treffer.filter((t) => !/in Claude oder ChatGPT/.test(t)), []);
});
