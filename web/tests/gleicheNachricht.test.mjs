// Dieselbe Nachricht zweimal: kein zweiter Zug (lib/gleicheNachricht.ts).
//
// Der Anlass: am 05.11.2026 kam im Web-Chat dreimal derselbe Text, die zweite Nachricht,
// waehrend der erste Zug noch lief. Zwei Zuege bauten den Plan gleichzeitig um, und der
// Athlet las vier Antworten mit drei verschiedenen Plaenen fuer denselben Mittwoch.
//
// Erster Teil: die Regel ohne Datenbank. Zweiter Teil: die Zeile in rate_limits gegen die
// lokale Datenbank. Dritter Teil: der echte Messenger-Weg (askCoach) mit abgefangenem Modell.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-gleich";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
delete process.env.OPENROUTER_PROVIDER;
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, coachMessages } = await import("../db/schema.ts");
const { eq, sql } = await import("drizzle-orm");
const G = await import("../lib/gleicheNachricht.ts");
const { athletenFehlertext, AnbieterNichtErreichbar } = await import("../lib/llm/rueckfall.ts");
const { askCoach } = await import("../lib/chatbot.ts");

const warte = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Modell abfangen: jede Antwort braucht 600 ms; "FEHLER" im Text heisst 500 ──
const echtesFetch = globalThis.fetch;
let modellAnfragen = 0;
let modellScheitert = false;
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (!u.includes("openrouter.ai")) throw new Error(`Netz ist in diesem Test gesperrt: ${u}`);
  modellAnfragen++;
  const body = JSON.parse(init?.body ?? "{}");
  await warte(600);
  if (modellScheitert) return new Response(JSON.stringify({ error: { message: "kaputt" } }), { status: 500, headers: { "content-type": "application/json" } });
  return new Response(
    JSON.stringify({
      model: body.model,
      provider: "TestProvider",
      choices: [{ message: { role: "assistant", content: `ANTWORT ${modellAnfragen}: Heute 40 Minuten locker.` }, finish_reason: "stop" }],
      usage: { prompt_tokens: 100, completion_tokens: 20 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) {
    await db.execute(sql`delete from rate_limits where bucket = 'gleiche-nachricht' and schluessel like ${`${id}:%`}`);
    await db.delete(users).where(eq(users.id, id));
  }
});

async function konto() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `gleich-${id}@test.invalid`, name: "Ian Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  return id;
}

const TEXT = "ich will heute einen longrun machen und das nächste nächste woche mittwoch nochmals";

// ── Die Regel ohne Datenbank ─────────────────────────────────────────────────

test("nur Texte ab GLEICH_MIN_ZEICHEN ohne Anhang zaehlen — kurze sind Antworten auf eine neue Frage", () => {
  assert.equal(G.zaehltAlsGleich(TEXT, false), true);
  assert.equal(G.zaehltAlsGleich(TEXT, true), false, "Fotos kommen oft mit demselben Text");
  for (const kurz of ["Gerne", "Passt so", "Training war oke, rpe 4/10", "ja"]) assert.equal(G.zaehltAlsGleich(kurz, false), false, kurz);
  assert.equal(G.zaehltAlsGleich(`   ${"x".repeat(G.GLEICH_MIN_ZEICHEN)}   `, false), true);
  assert.equal(G.zaehltAlsGleich("x".repeat(G.GLEICH_MIN_ZEICHEN - 1), false), false);
});

test("eine Antwort, die den Athleten bittet, es nochmal zu schicken, ist keine Antwort", () => {
  assert.equal(G.istFehlerAntwort(athletenFehlertext(new AnbieterNichtErreichbar("m", "timeout"))), true);
  assert.equal(G.istFehlerAntwort(athletenFehlertext(new AnbieterNichtErreichbar("m", "nicht-erreichbar"))), true);
  assert.equal(G.istFehlerAntwort(athletenFehlertext(new Error("x"))), true);
  assert.equal(G.istFehlerAntwort(""), true);
  assert.equal(G.istFehlerAntwort("Teilantwort …\n\n" + athletenFehlertext(new Error("x"))), true, "auch nach einem Teil der Antwort");
  assert.equal(G.istFehlerAntwort("Heute 40 Minuten locker, am Mittwoch 65 Minuten."), false);
  // Die Ersatztexte am Ende beider Chat-Wege tragen denselben Satz.
  for (const datei of ["../lib/chatbot.ts", "../app/api/coach/route.ts"]) {
    const quelle = readFileSync(new URL(datei, import.meta.url), "utf8");
    const ersatz = [...quelle.matchAll(/"(Da ist bei mir gerade etwas schiefgelaufen[^"]*)"/g)].map((m) => m[1]);
    assert.ok(ersatz.length > 0, `${datei}: Ersatztext nicht gefunden`);
    for (const e of ersatz) assert.equal(G.istFehlerAntwort(e), true, e);
  }
});

test("beide Chat-Wege fragen vor dem Zug, und eine leere Antwort geht nicht an Telegram", () => {
  const chatbot = readFileSync(new URL("../lib/chatbot.ts", import.meta.url), "utf8");
  const ask = chatbot.slice(chatbot.indexOf("export async function askCoach"), chatbot.indexOf("async function beantworteNachricht"));
  assert.ok(ask.indexOf("meldeAn(") > 0 && ask.indexOf("meldeAn(") < ask.indexOf("mitChatZug("), "vor der Warteschlange, sonst wartet die zweite auf die erste");
  assert.match(ask, /meldeErgebnis\(marke, antwort\)/);
  const route = readFileSync(new URL("../app/api/coach/route.ts", import.meta.url), "utf8");
  assert.match(route, /meldeAnUndWarte\(user\.sub, lastUserMessage\.content\)/);
  assert.ok(route.indexOf("gleich.strom = true") < route.indexOf("return new Response(readable"), "der Strom meldet seinen Ausgang selbst");
  assert.equal((route.match(/meldeErgebnis\(gleich\.marke/g) ?? []).length, 4, "Ende des Stroms, Fehler im Strom, Ende ohne Strom, Ausnahme");
  const telegram = readFileSync(new URL("../lib/telegram.ts", import.meta.url), "utf8");
  const senden = telegram.slice(telegram.indexOf("export async function sendMessage"));
  assert.ok(senden.indexOf("if (!rohtext.trim()) return;") > 0 && senden.indexOf("if (!rohtext.trim()) return;") < senden.indexOf("telegramFassung("));
});

// ── Die Zeile in rate_limits ─────────────────────────────────────────────────

test("die erste Nachricht laeuft, dieselbe danach laeuft schon; beantwortet kommt die gespeicherte Antwort", async () => {
  const id = await konto();
  const erst = await G.meldeAn(id, TEXT);
  assert.equal(erst?.art, "laeuft-jetzt");
  assert.equal((await G.meldeAn(id, TEXT))?.art, "laeuft-schon");
  assert.equal((await G.meldeAn(id, `  ${TEXT}  `))?.art, "laeuft-schon", "Leerzeichen am Rand aendern nichts");
  assert.equal((await G.meldeAn(id, `${TEXT}!`))?.art, "laeuft-jetzt", "ein anderer Text ist eine andere Nachricht");
  const fremd = await konto();
  assert.equal((await G.meldeAn(fremd, TEXT))?.art, "laeuft-jetzt", "ein anderes Konto ist ein anderer Athlet");

  // Der erste Zug speichert Frage und Antwort und meldet sich fertig.
  await db.insert(coachMessages).values({ userId: id, role: "user", content: TEXT });
  await warte(5);
  await db.insert(coachMessages).values({ userId: id, role: "assistant", content: "Longrun heute, Mittwoch 65 Minuten locker." });
  await G.meldeErgebnis(erst.marke, "Longrun heute, Mittwoch 65 Minuten locker.");
  const dann = await G.meldeAn(id, TEXT);
  assert.equal(dann?.art, "beantwortet");
  assert.equal(dann.antwort, "Longrun heute, Mittwoch 65 Minuten locker.");
});

test("gescheitert, tot oder ohne gespeicherte Antwort: dieselbe Nachricht laeuft normal", async () => {
  const id = await konto();
  // Gescheitert: Fehlertext oder keine Antwort.
  const a = await G.meldeAn(id, TEXT);
  await G.meldeErgebnis(a.marke, athletenFehlertext(new AnbieterNichtErreichbar("m", "timeout")));
  const b = await G.meldeAn(id, TEXT);
  assert.equal(b?.art, "laeuft-jetzt", "nach einem Fehlertext laeuft die Wiederholung");
  assert.notEqual(b.marke.seit, a.marke.seit, "die Zeile gehoert jetzt dem neuen Zug");
  // Ein Ergebnis des alten Zugs trifft die neue Zeile nicht, weder als Antwort noch als Fehler.
  await G.meldeErgebnis(a.marke, "zu spaet");
  assert.equal((await G.meldeAn(id, TEXT))?.art, "laeuft-schon");
  await G.meldeErgebnis(a.marke, null);
  assert.equal((await G.meldeAn(id, TEXT))?.art, "laeuft-schon", "ein spaeter Fehler gibt die Zeile des neuen Zugs nicht frei");

  // Tot: laeuft laenger als LAEUFT_HOECHSTENS_S.
  await db.execute(sql`update rate_limits set fenster_start = fenster_start - make_interval(secs => ${G.LAEUFT_HOECHSTENS_S + 5}) where bucket = 'gleiche-nachricht' and schluessel like ${`${id}:%`}`);
  assert.equal((await G.meldeAn(id, TEXT))?.art, "laeuft-jetzt", "ein abgebrochener Zug haelt die Nachricht nicht fest");

  // Beantwortet, aber nichts im Verlauf (eine Absage, die nicht gespeichert wird).
  const c = await G.meldeAn(id, `${TEXT} und am Freitag Kraft`);
  await G.meldeErgebnis(c.marke, "Die Nachricht ist zu lang.");
  assert.equal((await G.meldeAn(id, `${TEXT} und am Freitag Kraft`))?.art, "laeuft-jetzt");

  // Fenster vorbei.
  await db.execute(sql`update rate_limits set gesperrt_bis = now() - interval '1 second' where bucket = 'gleiche-nachricht' and schluessel like ${`${id}:%`}`);
  assert.equal((await G.meldeAn(id, TEXT))?.art, "laeuft-jetzt", `nach ${G.GLEICH_FENSTER_MIN} Minuten ist es eine neue Nachricht`);
});

test("gescheitert mit einer Absage im Verlauf (Web-Chat): dieselbe Nachricht laeuft normal, die Absage kommt nicht als Antwort", async () => {
  // Der Web-Chat speichert eine Absage (Probezeit, Budget) als Coach-Nachricht und endet ohne
  // Strom; die Anfrage gilt dann als gescheitert. Die Absage ist kein Fehlertext — sie darf
  // trotzdem nicht als «die Antwort» zurueckkommen, die Wiederholung fragt die Sperre neu.
  const id = await konto();
  const a = await G.meldeAn(id, TEXT);
  await db.insert(coachMessages).values({ userId: id, role: "user", content: TEXT });
  await warte(5);
  await db.insert(coachMessages).values({ userId: id, role: "assistant", content: "Deine Probezeit ist abgelaufen. Weiter geht es mit einem Abo unter /abo." });
  await G.meldeErgebnis(a.marke, null);
  assert.equal((await G.meldeAn(id, TEXT))?.art, "laeuft-jetzt");
});

test("kommt waehrend des Zugs eine andere Coach-Nachricht dazwischen (Morgengruss), ist die Antwort die des Zugs", async () => {
  const id = await konto();
  const erst = await G.meldeAn(id, TEXT);
  await db.insert(coachMessages).values({ userId: id, role: "user", content: TEXT });
  await warte(5);
  await db.insert(coachMessages).values({ userId: id, role: "assistant", content: "Guten Morgen! Heute steht ein lockerer Lauf an." });
  await warte(5);
  await db.insert(coachMessages).values({ userId: id, role: "assistant", content: "DIE ANTWORT DES ZUGS" });
  await G.meldeErgebnis(erst.marke, "DIE ANTWORT DES ZUGS");
  const lage = await G.meldeAn(id, TEXT);
  assert.equal(lage?.art, "beantwortet");
  assert.equal(lage.antwort, "DIE ANTWORT DES ZUGS");
});

test("die Antwort des ersten Zugs ist die erste Coach-Nachricht nach SEINER Frage, nicht eine aeltere", async () => {
  const id = await konto();
  // Dieselbe Frage von gestern mit ihrer Antwort: zaehlt nicht.
  await db.insert(coachMessages).values({ userId: id, role: "user", content: TEXT, createdAt: new Date(Date.now() - 86_400_000) });
  await db.insert(coachMessages).values({ userId: id, role: "assistant", content: "ALT", createdAt: new Date(Date.now() - 86_399_000) });
  const erst = await G.meldeAn(id, TEXT);
  await G.meldeErgebnis(erst.marke, "NEU");
  assert.equal((await G.meldeAn(id, TEXT))?.art, "laeuft-jetzt", "ohne neue Frage im Verlauf keine Antwort von gestern");
});

test("der Web-Chat wartet auf den ersten Zug und zeigt dessen Antwort", async () => {
  const id = await konto();
  const erst = await G.meldeAn(id, TEXT);
  const wartend = G.meldeAnUndWarte(id, TEXT, { maxMs: 5_000, pauseMs: 50 });
  await warte(200);
  await db.insert(coachMessages).values({ userId: id, role: "user", content: TEXT });
  await warte(5);
  await db.insert(coachMessages).values({ userId: id, role: "assistant", content: "ANTWORT DES ERSTEN" });
  await G.meldeErgebnis(erst.marke, "ANTWORT DES ERSTEN");
  const lage = await wartend;
  assert.equal(lage?.art, "beantwortet");
  assert.equal(lage.antwort, "ANTWORT DES ERSTEN");
  // Laeuft der erste zu lange, laeuft dieser trotzdem (lieber doppelt als keine Antwort).
  const id2 = await konto();
  await G.meldeAn(id2, TEXT);
  assert.equal(await G.meldeAnUndWarte(id2, TEXT, { maxMs: 150, pauseMs: 50 }), null);
});

// ── Der echte Messenger-Weg ───────────────────────────────────────────────────

test("Messenger: zweimal dasselbe gleichzeitig — ein Zug, eine Antwort; danach dieselbe Antwort ohne Modell", async () => {
  const id = await konto();
  modellAnfragen = 0;
  modellScheitert = false;
  const [eins, zwei] = await Promise.all([askCoach(id, TEXT), (async () => (await warte(100), askCoach(id, TEXT)))()]);
  assert.match(eins, /ANTWORT 1/);
  assert.equal(zwei, "", "der zweite tut nichts, die Antwort des ersten kommt in denselben Chat");
  assert.equal(modellAnfragen, 1);
  const vorher = (await db.select().from(coachMessages).where(eq(coachMessages.userId, id))).length;
  assert.equal(vorher, 2, "eine Frage, eine Antwort");

  const drei = await askCoach(id, TEXT);
  assert.equal(drei, eins, "dieselbe Antwort nochmals");
  assert.equal(modellAnfragen, 1, "ohne Modell");
  assert.equal((await db.select().from(coachMessages).where(eq(coachMessages.userId, id))).length, vorher, "und ohne neue Zeilen im Verlauf");
});

test("Messenger: nach einem gescheiterten Zug laeuft dieselbe Nachricht normal", async () => {
  const id = await konto();
  modellAnfragen = 0;
  modellScheitert = true;
  const eins = await askCoach(id, TEXT);
  assert.equal(G.istFehlerAntwort(eins), true, eins);
  modellScheitert = false;
  const vorZwei = modellAnfragen;
  const zwei = await askCoach(id, TEXT);
  assert.match(zwei, /ANTWORT/);
  assert.ok(modellAnfragen > vorZwei, "das Modell wurde wieder gefragt");
});
