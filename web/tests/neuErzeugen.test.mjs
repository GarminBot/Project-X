// Ein verdorbener Coach-Text wird neu erzeugt statt verschickt (R-154, 23.12.2026)
// — ueber die echten Wege: Messenger-Chat (askCoach) und die ungefragten Nachrichten
// (proaktiveWerkzeugRunde), mit einem Ersatz fuer das Modell. Die Regeln selbst:
// ausgabeFilter.test.mjs. Dazu: was gespeichert wird, ist bereinigt.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import assert from "node:assert/strict";

process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-neuerzeugen";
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
const { activities, athleteProfiles, coachMessages, rateLimits, users } = await import("../db/schema.ts");
const { and, asc, eq, inArray } = await import("drizzle-orm");
const { askCoach } = await import("../lib/chatbot.ts");
const { addCoachMessage, getCoachTurn, markActivityCoached } = await import("../lib/repo.ts");
const { proaktiveWerkzeugRunde } = await import("../lib/proaktivRunde.ts");

const echtesFetch = globalThis.fetch;
let antworten = [];
let anfragen = [];
globalThis.fetch = async (url, init) => {
  if (!String(url).includes("openrouter.ai")) throw new Error(`Netz ist in diesem Test gesperrt: ${url}`);
  const body = JSON.parse(init?.body ?? "{}");
  anfragen.push(body);
  const content = antworten.length > 1 ? antworten.shift() : antworten[0];
  return new Response(
    JSON.stringify({ model: body.model, provider: "TestProvider", choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 20 } }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  await db.delete(rateLimits).where(inArray(rateLimits.schluessel, konten));
  await db.delete(users).where(inArray(users.id, konten));
});

async function athlet() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `neu-${id}@test.invalid`, name: "Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: "Europe/Zurich" });
  return id;
}
const gespeichert = async (uid) =>
  (await db.select({ c: coachMessages.content }).from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "assistant"))).orderBy(asc(coachMessages.createdAt))).map((z) => z.c);

async function frage(text, ...modell) {
  const uid = await athlet();
  antworten = modell;
  anfragen = [];
  const reply = await askCoach(uid, text);
  return { uid, reply, verlauf: await gespeichert(uid), spur: await getCoachTurn(uid) };
}

test("Chat: fremde Schriftzeichen → das Modell schreibt neu, der Athlet sieht nur die zweite Fassung", async () => {
  const gut = "Deine Erholung läuft gut, morgen 45 Minuten locker.";
  const r = await frage("Wie geht es meiner Erholung gerade?", "Deine 恢复 läuft gut.", gut);
  assert.equal(anfragen.length, 2);
  assert.equal(r.reply, gut);
  assert.deepEqual(r.verlauf, [gut]);
  assert.equal(r.spur.nachfassGrund, "ausgabe-fremde-schrift");
  assert.match(JSON.stringify(anfragen[1].messages), /Zeichen aus einer fremden Schrift/);
});

test("Chat: bleibt es verdorben, geht der lesbare Rest hinaus, nie die Zeichen", async () => {
  const r = await frage("Wie geht es meiner Erholung gerade?", "Deine Erholung (恢复) läuft gut, morgen locker.");
  assert.equal(anfragen.length, 2, "genau einmal nachfassen");
  assert.equal(r.reply, "Deine Erholung läuft gut, morgen locker.");
  assert.deepEqual(r.verlauf, [r.reply]);
});

test("Chat, R-140: mehrere Fragen auf einmal werden eine, und eine allein kostet keinen zweiten Aufruf", async () => {
  const eine = "Wie stark ist der Schmerz beim Laufen, von 0 bis 10?";
  const r = await frage("Mein Knie zwickt seit gestern", `${eine} Und ist Gehen im Alltag schmerzfrei?`, eine);
  assert.equal(r.reply, eine);
  assert.deepEqual(r.verlauf, [eine]);
  assert.equal(r.spur.nachfassGrund, "fragen");
  assert.match(JSON.stringify(anfragen[1].messages), /genau EINER davon/);
  await frage("Mein Knie zwickt seit gestern", eine);
  assert.equal(anfragen.length, 1);
});

test("Chat: ein hingeschriebener Werkzeug-Aufruf erreicht den Athleten nie", async () => {
  const r = await frage("Wie wird das Wetter in Bern?", 'get_weather({"ort": "Bern"})');
  assert.ok(!/get_weather|\{/.test(r.reply), r.reply);
  assert.match(r.reply, /schick sie mir bitte nochmal/);
  assert.equal(r.spur.nachfassGrund, "ausgabe-werkzeug-aufruf");
});

test("Chat: eine normale Antwort kostet genau einen Aufruf, ein Name aus dem Code auch", async () => {
  for (const [roh, sauber] of [
    ["Morgen 45 Minuten locker.", "Morgen 45 Minuten locker."],
    ["Morgen locker, durationMin: 45.", "Morgen locker, Dauer: 45 Min."],
  ]) {
    const r = await frage("Was steht morgen an?", roh);
    assert.equal(anfragen.length, 1, roh);
    assert.deepEqual(r.verlauf, [sauber]);
  }
});

// ── Ungefragte Nachrichten ──────────────────────────────────────────────────

const text = (t) => ({ content: [{ type: "text", text: t }], stop_reason: "end_turn", usage: {}, model: "m" });
async function runde(folge, mehr = {}) {
  const rufe = [];
  const r = await proaktiveWerkzeugRunde({
    userId: "u1",
    label: "test",
    model: "m",
    maxTokens: 1000,
    system: "sys",
    messages: [{ role: "user", content: "Schreib den Morgengruss." }],
    aufruf: async (a) => {
      rufe.push(a);
      const x = folge[Math.min(rufe.length, folge.length) - 1];
      if (x instanceof Error) throw x;
      return x;
    },
    dispatch: async () => "erledigt",
    ...mehr,
  });
  return { r, rufe };
}

test("ungefragt: verdorben wird einmal neu erzeugt, ohne Werkzeuge und ohne den Entwurf im Verlauf", async () => {
  const { r, rufe } = await runde([text("Guten Morgen! 今天 locker."), text("Guten Morgen! Heute locker.")]);
  assert.equal(r.text, "Guten Morgen! Heute locker.");
  assert.equal(r.aufrufe.length, 2, "der zweite Aufruf muss abgerechnet werden");
  assert.deepEqual(rufe[1].toolChoice, { type: "none" });
  const verlauf = JSON.stringify(rufe[1].messages);
  assert.match(verlauf, /Schreib den Morgengruss/);
  assert.doesNotMatch(verlauf, /今天 locker/);
  assert.ok(rufe[1].messages.every((m) => m.role === "user"));
});

test("ungefragt: fragt auch die zweite Fassung nach zwei Dingen, bleibt eine Frage stehen", async () => {
  const { r, rufe } = await runde([text("Sauber. Wie hart war es von 1 bis 10, und hat die Wade gezwickt?"), text("Sauber gelaufen. Wie hart war es, 1 bis 10? Hat die Wade gezwickt?")]);
  assert.equal(rufe.length, 2, "genau ein zweiter Versuch");
  assert.match(JSON.stringify(rufe[1].messages), /genau EINER Frage/);
  assert.equal(r.text, "Sauber gelaufen. Hat die Wade gezwickt?");
});

test("ungefragt: scheitert der zweite Versuch, gilt der lesbare Rest der ersten Fassung", async () => {
  const { r } = await runde([text("Guten Morgen! Heute locker (今天)."), new Error("Zeitbudget")]);
  assert.equal(r.text, "Guten Morgen! Heute locker.");
});

test("ungefragt: nach einem Werkzeug bleibt dessen Ergebnis im Verlauf des zweiten Versuchs", async () => {
  const { r, rufe } = await runde([
    { content: [{ type: "tool_use", id: "t1", name: "schedule_message", input: { text: "x" } }], stop_reason: "tool_use", usage: {}, model: "m" },
    text('{"name": "schedule_message"}'),
    text("Ich melde mich heute Abend."),
  ]);
  assert.equal(r.text, "Ich melde mich heute Abend.");
  assert.equal(rufe.length, 3);
  assert.match(JSON.stringify(rufe[2].messages), /tool_result/);
});

test("ungefragt: eine saubere Nachricht kostet keinen zweiten Aufruf", async () => {
  const { rufe } = await runde([text("Guten Morgen! Heute 45 Minuten locker.")]);
  assert.equal(rufe.length, 1);
});

// Eine Behauptung ueber den Athleten, die nicht stimmt (R-146, R-153): derselbe eine zweite Versuch.
const zaehltVier = async (t) => (/zwölf/.test(t) ? [{ art: "serie", satz: "Nach zwölf Tagen ohne Ruhetag ist frei.", hinweis: "Gezaehlt sind es vier.", ersatz: "Vier Trainingstage in Folge." }] : null);

test("ungefragt: eine falsche Zählung wird einmal neu geschrieben, mit der gezählten Zahl im Auftrag", async () => {
  const { r, rufe } = await runde([text("Guten Morgen! Nach zwölf Tagen ohne Ruhetag ist frei."), text("Guten Morgen! Heute ist frei.")], { aussagen: zaehltVier });
  assert.equal(r.text, "Guten Morgen! Heute ist frei.");
  assert.equal(r.aufrufe.length, 2);
  assert.match(JSON.stringify(rufe[1].messages), /Gezaehlt sind es vier/);
  assert.deepEqual(rufe[1].toolChoice, { type: "none" });
});

test("ungefragt: bleibt sie auch im zweiten Versuch oder scheitert er, fällt nur dieser Satz weg", async () => {
  const falsch = text("Guten Morgen! Nach zwölf Tagen ohne Ruhetag ist frei. Iss normal.");
  for (const zweite of [falsch, new Error("Zeitbudget")]) {
    const { r, rufe } = await runde([falsch, zweite], { aussagen: zaehltVier });
    assert.equal(r.text, "Guten Morgen! Iss normal.");
    assert.equal(rufe.length, 2, "kein dritter Aufruf");
  }
});

// ── Was gespeichert wird ────────────────────────────────────────────────────

test("gespeichert wird bereinigt, die Nachricht des Athleten bleibt Wort fuer Wort", async () => {
  const uid = await athlet();
  const marker = "[[rpe: 3f2504e0-4f89-11d3-9a0c-0305e82c3301]]";
  await addCoachMessage(uid, "assistant", `Deine avg_hr lag bei 144. Das Werkzeug hat es bestätigt.\n\n${marker}`);
  await addCoachMessage(uid, "user", "Was heisst avg_hr, und wo liegt das Werkzeug?");
  assert.deepEqual(await gespeichert(uid), [`Dein Ø-Puls lag bei 144. Das ist bestätigt.\n\n${marker}`]);
  const [frageZeile] = await db.select({ c: coachMessages.content }).from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "user")));
  assert.equal(frageZeile.c, "Was heisst avg_hr, und wo liegt das Werkzeug?");

  const [a] = await db
    .insert(activities)
    .values({ userId: uid, source: "Garmin", type: "running", title: "Lauf", date: "2026-12-20", durationMin: 45, externalId: `n-${randomUUID()}` })
    .returning({ id: activities.id });
  await markActivityCoached(a.id, "Sauber, durationMin: 45.");
  const [zeile] = await db.select({ n: activities.coachNote }).from(activities).where(eq(activities.id, a.id));
  assert.equal(zeile.n, "Sauber, Dauer: 45 Min.");
});
