// Ein Chat-Zug je Athlet zur selben Zeit (lib/chatZug.ts).
//
// Der Anlass: zwei Nachrichten kurz hintereinander bekamen zwei gleichzeitige
// Antworten, die sich nicht kannten (Erich 19.09.: sieben Screenshots, drei
// verschiedene Schwellenpaces; Robin: Mahlzeiten doppelt gespeichert).
//
// Erster Teil: die Sperre selbst gegen die lokale Datenbank. Zweiter Teil:
// der echte Messenger-Weg (askCoach) mit abgefangenem Modell — der zweite
// Modellaufruf muss die Antwort auf die erste Nachricht im Verlauf sehen.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-chatzug";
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
const { users, athleteProfiles, rateLimits } = await import("../db/schema.ts");
const { and, eq, inArray } = await import("drizzle-orm");
const { mitChatZug } = await import("../lib/chatZug.ts");
const { askCoach } = await import("../lib/chatbot.ts");

const warte = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Modell abfangen: jede Antwort braucht 400 ms, der Inhalt haengt an der Frage ──
const echtesFetch = globalThis.fetch;
let modellAnfragen = [];
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (!u.includes("openrouter.ai")) throw new Error(`Netz ist in diesem Test gesperrt: ${u}`);
  const body = JSON.parse(init?.body ?? "{}");
  modellAnfragen.push(body);
  const letzte = [...body.messages].reverse().find((m) => m.role === "user");
  const text = typeof letzte?.content === "string" ? letzte.content : JSON.stringify(letzte?.content ?? "");
  await warte(400);
  const antwort = text.includes("Velo") ? "ANTWORT-VELO: Morgen 60 Minuten locker." : "ANTWORT-LAUF: Heute 40 Minuten locker.";
  return new Response(
    JSON.stringify({
      model: body.model,
      provider: "TestProvider",
      choices: [{ message: { role: "assistant", content: antwort }, finish_reason: "stop" }],
      usage: { prompt_tokens: 100, completion_tokens: 20 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  if (konten.length > 0) {
    await db.delete(rateLimits).where(inArray(rateLimits.schluessel, konten));
    await db.delete(users).where(inArray(users.id, konten));
  }
});

async function athlet() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `chatzug-${id}@test.invalid`, name: "Erich" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: "Europe/Zurich" });
  return id;
}

/** Haelt gerade ein Zug die Sperre dieses Kontos? (Direkt in der Tabelle.) */
async function chatZugLaeuft(uid) {
  const zeilen = await db.select().from(rateLimits).where(and(eq(rateLimits.bucket, "chat-zug"), eq(rateLimits.schluessel, uid)));
  return zeilen.some((z) => z.gesperrtBis > new Date());
}

/** Ein Zug, der seine Laufzeit notiert. */
const zugMitZeit = (log, name, ms = 250) => async () => {
  const start = Date.now();
  await warte(ms);
  log.push({ name, start, ende: Date.now() });
  return name;
};
const ueberlappen = (a, b) => a.start < b.ende && b.start < a.ende;

// ── Die Sperre selbst ────────────────────────────────────────────────────────

test("zwei Zuege DESSELBEN Kontos laufen nacheinander", async () => {
  const uid = randomUUID();
  konten.push(uid);
  const log = [];
  await Promise.all([
    mitChatZug(uid, zugMitZeit(log, "a"), { pauseMs: 30 }),
    mitChatZug(uid, zugMitZeit(log, "b"), { pauseMs: 30 }),
  ]);
  assert.equal(log.length, 2);
  assert.ok(!ueberlappen(log[0], log[1]), `die Zuege ueberlappen: ${JSON.stringify(log)}`);
  assert.equal(await chatZugLaeuft(uid), false, "danach ist die Sperre frei");
});

test("zwei Konten blockieren sich nicht", async () => {
  const [u1, u2] = [randomUUID(), randomUUID()];
  konten.push(u1, u2);
  const log = [];
  await Promise.all([mitChatZug(u1, zugMitZeit(log, "a"), { pauseMs: 30 }), mitChatZug(u2, zugMitZeit(log, "b"), { pauseMs: 30 })]);
  assert.ok(ueberlappen(log[0], log[1]), "verschiedene Athleten laufen gleichzeitig");
});

test("eine verwaiste Sperre (abgelaufen) wird sofort uebernommen", async () => {
  const uid = randomUUID();
  konten.push(uid);
  await db.insert(rateLimits).values({ bucket: "chat-zug", schluessel: uid, treffer: 7, gesperrtBis: new Date(Date.now() - 60_000) });
  const t0 = Date.now();
  await mitChatZug(uid, async () => "ok", { pauseMs: 30, maxWartenMs: 5_000 });
  assert.ok(Date.now() - t0 < 1_000, "kein Warten auf eine abgelaufene Sperre");
});

test("eine fremde laufende Sperre: nach der Hoechstwartezeit laeuft der Zug trotzdem, die fremde bleibt stehen", async () => {
  const uid = randomUUID();
  konten.push(uid);
  await db.insert(rateLimits).values({ bucket: "chat-zug", schluessel: uid, treffer: 123, gesperrtBis: new Date(Date.now() + 600_000) });
  const t0 = Date.now();
  const r = await mitChatZug(uid, async () => "lief", { pauseMs: 30, maxWartenMs: 300 });
  assert.equal(r, "lief", "die Nachricht darf nie liegen bleiben");
  assert.ok(Date.now() - t0 >= 300, "es wurde gewartet");
  const [fremd] = await db.select().from(rateLimits).where(and(eq(rateLimits.bucket, "chat-zug"), eq(rateLimits.schluessel, uid)));
  assert.equal(fremd?.treffer, 123, "die fremde Sperre wurde nicht geloescht");
});

test("waehrend des Zugs ist die Sperre belegt, danach frei — auch wenn der Zug wirft", async () => {
  const uid = randomUUID();
  konten.push(uid);
  let waehrend = null;
  await assert.rejects(
    mitChatZug(uid, async () => {
      waehrend = await chatZugLaeuft(uid);
      throw new Error("Zug gescheitert");
    }),
    /Zug gescheitert/,
  );
  assert.equal(waehrend, true);
  assert.equal(await chatZugLaeuft(uid), false);
});

test("der Reihe nach: wer zuerst ankommt, ist zuerst dran — auch wenn ein Spaeterer oefter nachfragt", async () => {
  // Ohne Warteschlange gewinnt, wer zufaellig zuerst nachfragt: hier c, das
  // alle 10 ms fragt, vor b, das nur alle 200 ms fragt (Pruefung vom 30.10.:
  // Teil 2 einer zerlegten Nachricht vor Teil 1).
  const uid = randomUUID();
  konten.push(uid);
  const log = [];
  const a = mitChatZug(uid, zugMitZeit(log, "a", 300), { pauseMs: 20 });
  await warte(60);
  const b = mitChatZug(uid, zugMitZeit(log, "b", 50), { pauseMs: 200 });
  await warte(60);
  const c = mitChatZug(uid, zugMitZeit(log, "c", 50), { pauseMs: 10 });
  await Promise.all([a, b, c]);
  assert.deepEqual([...log].sort((x, y) => x.start - y.start).map((x) => x.name), ["a", "b", "c"]);
  const reste = await db.select().from(rateLimits).where(eq(rateLimits.bucket, "chat-zug-wartet"));
  assert.equal(reste.filter((r) => r.schluessel.startsWith(uid)).length, 0, "die Warteschlange ist danach leer");
});

// ── Der echte Messenger-Weg ──────────────────────────────────────────────────

test("askCoach: zwei Nachrichten gleichzeitig — die zweite Antwort kennt die erste", async () => {
  const uid = await athlet();
  modellAnfragen = [];
  const [a, b] = await Promise.all([
    askCoach(uid, "Wie lange soll ich heute laufen gehen?"),
    askCoach(uid, "Und was mache ich morgen auf dem Velo?"),
  ]);
  assert.match(a, /ANTWORT-LAUF/);
  assert.match(b, /ANTWORT-VELO/);
  assert.equal(modellAnfragen.length, 2, "je Nachricht genau ein Modellaufruf");
  // Wer zuerst drankam, ist offen — der ZWEITE Aufruf muss die erste Antwort sehen.
  const zweiter = JSON.stringify(modellAnfragen[1].messages);
  const ersteAntwort = JSON.stringify(modellAnfragen[0].messages).includes("Velo") ? "ANTWORT-VELO" : "ANTWORT-LAUF";
  assert.ok(zweiter.includes(ersteAntwort), "der zweite Zug lief, bevor die erste Antwort gespeichert war");
});
