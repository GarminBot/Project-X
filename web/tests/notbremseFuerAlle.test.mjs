// Die Notbremsen gelten fuer ALLE Konten, und die Gesamtgrenze ist ein
// harter Stopp — kein Drosseln (Entscheid des Betreibers, 07.09.2026:
// "ich brauche keine drosselung, einfach ein sicherheitsmechanismus, dass mein
// api key nicht ausgenutzt werden kann").
//
// Bis dahin nahm athlete_profiles.ohne_budgetlimit drei Konten von BEIDEN
// Notbremsen aus — die des Betreibers und seiner Familie, also genau die
// Konten, deren gestohlenes Cookie am teuersten waere. tests/ohneBudgetlimit
// hielt diese Befreiung fest; diese Datei haelt das Gegenteil fest.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

delete process.env.COACH_PROBEZEIT_AKTIV;

const {
  BUDGET_USD,
  NOTBREMSE_FAKTOR,
  NOTBREMSE_USD,
  GESAMT_BUDGET_USD,
  GESAMT_SPERRTEXT,
  NOTBREMSE_TEXT,
  GesamtbudgetErreicht,
  bewerte,
  darfChatten,
  darfProaktiv,
  gesamtbudgetUeberschritten,
  setzeGesamtkostenQuelle,
  sperreBeiGesamtbudget,
} = await import("../lib/budget.ts");
const { strukturierterAufruf } = await import("../lib/llm/strukturiert.ts");

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const ohneKommentare = (p) =>
  lies(p)
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");

test("Notbremse je Athlet: beim Zehnfachen des Budgets, fuer jedes Konto gleich", () => {
  assert.equal(NOTBREMSE_USD, BUDGET_USD * NOTBREMSE_FAKTOR);
  const knapp = bewerte({ monatUsd: NOTBREMSE_USD - 0.01, tagUsd: 1, chatHeute: 3 });
  const drauf = bewerte({ monatUsd: NOTBREMSE_USD, tagUsd: 1, chatHeute: 3 });
  assert.equal(knapp.erschoepft, false);
  assert.equal(drauf.erschoepft, true);
  assert.equal(drauf.monatUsd, NOTBREMSE_USD, "die Messung bleibt echt");
  assert.equal(drauf.anteil, NOTBREMSE_FAKTOR);
  // Es gibt keine Stufen davor — und keine Felder mehr, die welche tragen koennten.
  assert.deepEqual(Object.keys(drauf).sort(), ["anteil", "chatHeute", "erschoepft", "monatUsd", "tagUsd"]);
});

test("die Befreiung ist weg: budget.ts kennt ohne_budgetlimit nicht mehr, keine Drosselflags", () => {
  const b = ohneKommentare("../lib/budget.ts");
  for (const wort of ["ohneEinschraenkung", "istOhneLimit", "leseOhneBudgetlimit", "kurzfassen", "sonnetGesperrt", "tageslimitErreicht", "TAGES_LIMIT_NACHRICHTEN", "HAIKU_MAX_TOKENS_GEDROSSELT", "KURZFASSEN_SUFFIX"]) {
    assert.equal(b.includes(wort), false, `${wort} steht noch in lib/budget.ts`);
  }
  // Und leseBudget hat keinen Zweig mehr, der die Lage fuer ein Konto entschaerft.
  const fn = b.slice(b.indexOf("export async function leseBudget("), b.indexOf("\n}\n", b.indexOf("export async function leseBudget(")));
  assert.match(fn, /return bewerte\(await leseKostenlage\(userId\)\);/);
});

test("Gesamtgrenze: harter Stopp fuer Chat und proaktive Nachrichten — der Alarm bleibt", async (t) => {
  t.after(() => setzeGesamtkostenQuelle(null));
  const irgendwer = randomUUID();

  setzeGesamtkostenQuelle(async () => GESAMT_BUDGET_USD - 0.01);
  assert.equal(await gesamtbudgetUeberschritten(), false);
  assert.equal((await darfChatten(irgendwer)).erlaubt, true);

  setzeGesamtkostenQuelle(async () => GESAMT_BUDGET_USD);
  assert.equal(await gesamtbudgetUeberschritten(), true);
  const chat = await darfChatten(irgendwer);
  assert.equal(chat.erlaubt, false);
  assert.equal(chat.nachricht, GESAMT_SPERRTEXT);
  const briefing = await darfProaktiv(irgendwer, "briefing");
  assert.equal(briefing.erlaubt, false);
  assert.match(briefing.nachricht, /Gesamtbudget der Installation erreicht — briefing/);
  assert.equal((await darfProaktiv(irgendwer, "alert")).erlaubt, true, "eine Nachricht am Tag kann keine Kosten treiben, ihr Ausbleiben kann schaden");

  // Die Quelle liefert eine Zahl als Text (so kaeme sie aus SUM() ohne Cast) — muss trotzdem greifen.
  setzeGesamtkostenQuelle(async () => String(GESAMT_BUDGET_USD + 5));
  assert.equal(await gesamtbudgetUeberschritten(), true);

  // Datenbankproblem: im Zweifel NICHT sperren.
  setzeGesamtkostenQuelle(async () => {
    throw new Error("db weg");
  });
  assert.equal(await gesamtbudgetUeberschritten(), false);
});

test("die dritte Stufe sitzt im Transport: kein Modellaufruf ueber der Gesamtgrenze, auf keinem Weg", async (t) => {
  t.after(() => setzeGesamtkostenQuelle(null));
  setzeGesamtkostenQuelle(async () => GESAMT_BUDGET_USD * 2);

  await assert.rejects(() => sperreBeiGesamtbudget("meal"), GesamtbudgetErreicht);
  await sperreBeiGesamtbudget("alert"); // wirft nicht

  // Durch den echten strukturierten Transport, mit abgefangenem Netz: die
  // Sperre muss greifen, BEVOR irgendetwas nach aussen geht.
  const altFetch = globalThis.fetch;
  let netz = 0;
  globalThis.fetch = async () => {
    netz++;
    throw new Error("Netz darf hier nicht angefasst werden");
  };
  try {
    await assert.rejects(
      () =>
        strukturierterAufruf({
          label: "recherche",
          notwendig: false,
          model: "z-ai/glm-5.3-flash",
          maxTokens: 500,
          system: "test",
          inhalt: [{ art: "text", text: "hallo" }],
          schema: { type: "object", properties: { a: { type: "string" } }, required: ["a"], additionalProperties: false },
        }),
      GesamtbudgetErreicht,
    );
    assert.equal(netz, 0, "kein Request gebaut");
  } finally {
    globalThis.fetch = altFetch;
  }
});

test("Verdrahtung: alle drei Transporte pruefen die Gesamtgrenze direkt nach dem Call-Budget", () => {
  // Seit dem 15.09.2026 geht die userId mit: dieselbe Stelle prueft zusaetzlich
  // die Notbremse JE ATHLET (lib/budget.ts, NotbremseErreicht) — der Chat
  // war bis dahin der einzige Weg, auf dem sie griff.
  for (const [datei, argument] of [
    ["../lib/llm/aufruf.ts", "a.label, a.userId"],
    ["../lib/llm/chatAufruf.ts", "label, a.userId"],
    ["../lib/llm/strukturiert.ts", "a.label, a.userId"],
  ]) {
    const t = ohneKommentare(datei);
    const budget = t.indexOf("budgetPruefen(");
    const sperre = t.indexOf(`await sperreBeiGesamtbudget(${argument});`);
    assert.ok(budget >= 0, `${datei}: budgetPruefen fehlt`);
    assert.ok(sperre > budget && sperre - budget < 400, `${datei}: sperreBeiGesamtbudget steht nicht direkt nach budgetPruefen`);
    assert.match(t, /import \{ sperreBeiGesamtbudget \} from "\.\.\/budget";/);
  }
});

test("die Drosselung ist restlos raus: Modellwahl, Routing und beide Chat-Pfade", () => {
  assert.equal(/gedeckelt|istOhneLimit|NEUTRALE_BUDGETLAGE|gesamtbudgetUeberschritten/.test(ohneKommentare("../lib/llm/modellWahl.ts")), false, "modellWahl.ts drosselt noch");
  assert.equal(/sonnetGesperrt|kurzfassen|HAIKU_MAX_TOKENS_GEDROSSELT|\bkurz:/.test(ohneKommentare("../lib/modelRouting.ts")), false, "modelRouting.ts drosselt noch");
  assert.equal(/KURZFASSEN_SUFFIX|routing\.kurz/.test(ohneKommentare("../lib/chatbot.ts")), false);
  assert.equal(/KURZFASSEN_SUFFIX|routing\.kurz/.test(ohneKommentare("../app/api/coach/route.ts")), false);
  assert.match(NOTBREMSE_TEXT, /eine Nachricht pro Tag/);
});
