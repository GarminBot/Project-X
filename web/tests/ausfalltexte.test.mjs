// Was der Athlet liest, wenn etwas ausfaellt, nennt kein «Modell» (R-141, 23.12.2026).
//
// Er schreibt mit seinem Coach. «Ich komme im Moment nicht an mein Modell ran» und
// «Kein Zugang zum Modell deepseek/…» erklaeren ihm nichts. Die Technik steht im Log.
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";

process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
const { AnbieterNichtErreichbar, athletenFehlertext } = await import("../lib/llm/rueckfall.ts");
const { istFehlerAntwort } = await import("../lib/gleicheNachricht.ts");
const { verarbeiteGesundheit } = await import("../lib/einrichtenGesundheit.ts");

const TECHNIK = /modell|deepseek|openrouter|minimax|mistral|anthropic|token|api\b|\b[45]\d\d\b/i;

const FEHLER = [
  new AnbieterNichtErreichbar("deepseek/deepseek-v4.1-flash", "timeout"),
  new AnbieterNichtErreichbar("deepseek/deepseek-v4.1-flash", "provider_fehler"),
  new Error('401 {"type":"error","message":"invalid api key"}'),
  "irgendwas",
];

test("der Fehlertext im Chat nennt weder Modell noch Statuscode", () => {
  for (const f of FEHLER) {
    const t = athletenFehlertext(f);
    assert.doesNotMatch(t, TECHNIK, t);
    assert.match(t, /nochmal/, "er sagt, was der Athlet tun kann");
  }
});

test("jeder dieser Texte gilt als gescheiterte Antwort — auch der alte, der noch gespeichert ist", () => {
  // Sonst bekaeme, wer seine Frage wie gebeten nochmal schickt, den Fehlertext nochmal.
  for (const f of FEHLER) assert.equal(istFehlerAntwort(athletenFehlertext(f)), true, athletenFehlertext(f));
  assert.equal(istFehlerAntwort("Ich komme im Moment nicht an mein Modell ran. Versuch es in ein paar Minuten nochmal."), true);
  assert.equal(istFehlerAntwort("Morgen 45 Minuten locker."), false);
});

test("Einrichtung: scheitert das Aufteilen, steht keine rohe Meldung unter dem Feld", async () => {
  const r = await verarbeiteGesundheit("Knie links zwickt bergab.", {
    speichere: async () => "id-1",
    loesche: async () => {},
    zerlege: async () => {
      throw new Error("deepseek/deepseek-v4.1-flash ist gerade nicht erreichbar.");
    },
  });
  assert.equal(r.eintraege[0].text, "Knie links zwickt bergab.", "der Text bleibt");
  assert.doesNotMatch(r.hinweis, TECHNIK, r.hinweis);
  assert.match(r.hinweis, /bleibt so gespeichert/);
});

// ── Die Dateien, deren feste Texte beim Athleten landen ─────────────────────
//
// Ausgenommen ist, was an console.* geht. Reine Verwaltungstexte (Cron-Gruende,
// /admin, Alarm an den Betreiber) stehen in anderen Dateien und duerfen das Modell nennen.
const DATEIEN = [
  "lib/llm/rueckfall.ts",
  "lib/engines/quickReply.ts",
  "lib/telegram.ts",
  "lib/whatsapp.ts",
  "lib/trainingHistory.ts",
  "lib/essplanErstellen.ts",
  "lib/einrichtenGesundheit.ts",
  "lib/streckenSuche.ts",
  "lib/streckenSucheAblauf.ts",
  "lib/recherche.ts",
  "lib/meal.ts",
  "lib/chatbot.ts",
  "app/api/coach/route.ts",
  "app/api/meal/route.ts",
];

function texte(datei, quelle) {
  const sf = ts.createSourceFile(datei, quelle, ts.ScriptTarget.Latest, true);
  const raus = [];
  const geh = (n) => {
    if (ts.isCallExpression(n) && /^console\./.test(n.expression.getText(sf))) return;
    if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n)) raus.push(n.text);
    // Ein eingesetzter Modellname waere dasselbe wie das Wort (`… (${routing.model}).`).
    if (ts.isTemplateSpan(n) && /\bmodel\b/.test(n.expression.getText(sf)) && datei !== "lib/llm/rueckfall.ts") raus.push(`Modell: ${n.expression.getText(sf)}`);
    ts.forEachChild(n, geh);
  };
  geh(sf);
  return raus.filter((t) => /(?<![a-zäöü])Modell/.test(t));
}

test("kein fester Text dieser Dateien nennt das Modell", () => {
  for (const d of DATEIEN) assert.deepEqual(texte(d, readFileSync(new URL(`../${d}`, import.meta.url), "utf8")), [], d);
});

test("der Waechter sieht einen Verstoss und laesst das Log in Ruhe", () => {
  const vorher = 'const a = "Kein Zugang zum Modell."; const b = `Kein Zugang (${routing.model}).`; console.error(`Modell ${routing.model} fehlt`);';
  assert.equal(texte("x.ts", vorher).length, 2);
});

test("die Mahlzeit-Route gibt nie die rohe Fehlermeldung zurueck", () => {
  const q = readFileSync(new URL("../app/api/meal/route.ts", import.meta.url), "utf8");
  assert.doesNotMatch(q, /error:[^\n]*\.message/);
});
