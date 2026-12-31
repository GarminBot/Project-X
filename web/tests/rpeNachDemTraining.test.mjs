// Die Skala 1–10 nach dem Training (Etappe 2 des Telegram-Menues, 25.09.2026).
//
// Gemessen vorher: in 30 Tagen fragte der Coach 22 Mal nach dem Empfinden,
// und nur 46 von 282 Einheiten hatten danach eines. Jetzt steht unter der
// Rueckmeldung eine Skala — Knoepfe in Telegram, dieselbe Skala im Web-Chat —,
// und ein Tipp schreibt die Zahl direkt an DIESE Einheit.
//
// Geprueft: die Rueckmeldung ueber den echten Ablauf (lib/sync.ts, Modell und
// Telegram abgefangen), die getippte Zahl nach einer Skala, die
// Zusammenfuehrung doppelter Einheiten und der Stand im Web-Chat.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:skala";
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities, coachMessages, connections } = await import("../db/schema.ts");
const { and, eq } = await import("drizzle-orm");
const { schnellAntwort } = await import("../lib/engines/quickReply.ts");
const { mergeDuplicateActivities } = await import("../lib/analyticsShaping.ts");
const { getRpeStand } = await import("../lib/repo.ts");
const { sendPostWorkoutFeedback } = await import("../lib/sync.ts");
const { currentTimeIn } = await import("../lib/time.ts");

// ── Netz: das Modell antwortet mit einem festen Text, Telegram nimmt alles an ──

// Ohne Esstipp: nach 8 km locker heisst es "Essen/Trinken jetzt: weglassen",
// und seit dem 01.11.2026 streicht der Code einen solchen Satz trotzdem
// (lib/essensvorschlag.ts, ohneEssen) — hier geht es um die Skala.
const MODELL_TEXT = "Starker Lauf, 8 km locker und sauber im Puls. Morgen ist locker, das passt zum Plan. Wie hat es sich angefühlt?";
const echtesFetch = globalThis.fetch;
let telegram = [];
let modellAufrufe = 0;
/** Was das Modell sagt, und was es zuletzt bekam. */
let modellText = MODELL_TEXT;
let anfragen = [];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    modellAufrufe++;
    const body = JSON.parse(init?.body ?? "{}");
    anfragen.push(init?.body ?? "");
    return json({
      model: body.model,
      provider: "TestProvider",
      choices: [{ message: { content: modellText }, finish_reason: "stop" }],
      usage: { prompt_tokens: 100, completion_tokens: 50 },
    });
  }
  if (u.startsWith("https://api.telegram.org/")) {
    telegram.push({ methode: u.split("/").pop(), rumpf: init?.body && typeof init.body === "string" ? JSON.parse(init.body) : {} });
    return json({ ok: true, result: { message_id: 1 } });
  }
  // Wetter und alles Uebrige: nicht erreichbar — der Ablauf muss das aushalten.
  return json({ error: "im Test gesperrt" }, 503);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

/** Eine Zeitzone, in der es gerade Tag ist — die Rueckmeldung ruht von 22 bis 6 Uhr. */
function zoneAmTag() {
  const kandidaten = ["Europe/Zurich", "America/New_York", "America/Los_Angeles", "Pacific/Honolulu", "Asia/Tokyo", "Asia/Kolkata", "Australia/Sydney", "Asia/Dubai"];
  const z = kandidaten.find((k) => {
    const h = currentTimeIn(k).hour;
    return h >= 8 && h <= 20;
  });
  if (!z) throw new Error("keine Zeitzone mit Tag gefunden");
  return z;
}

async function athletMitTelegram(chatId, profil = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `skala-${id}@test.invalid`, name: "Skala" });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    timezone: zoneAmTag(),
    ...profil,
  });
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(chatId) });
  return id;
}
async function einheit(userId, teil = {}) {
  const [a] = await db
    .insert(activities)
    .values({
      userId,
      source: "Garmin",
      externalId: `skala-${randomUUID()}`,
      type: "Lauf",
      title: "Lockerer Lauf",
      date: new Date().toISOString().slice(0, 10),
      distanceKm: 8,
      durationMin: 45,
      avgHr: 142,
      // Mit Aufzeichnung: ohne sie wartet die Rueckmeldung (wartetAufAufzeichnung, lib/sync.ts).
      garminDetailAt: new Date(),
      ...teil,
    })
    .returning({ id: activities.id });
  return a.id;
}

// ── Die Rueckmeldung nach dem Training ─────────────────────────────────────

test("ohne Empfinden: die Rueckmeldung bekommt die Skala — im Chat, als Knoepfe in Telegram, nicht in der Notiz", async () => {
  telegram = [];
  modellAufrufe = 0;
  const uid = await athletMitTelegram(990201);
  const aid = await einheit(uid);
  await sendPostWorkoutFeedback(uid);
  assert.equal(modellAufrufe >= 1, true, "die Rueckmeldung kommt vom Modell");

  const chat = await db.select().from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "assistant")));
  assert.equal(chat.length, 1);
  assert.ok(chat[0].content.startsWith(MODELL_TEXT), chat[0].content);
  assert.ok(chat[0].content.includes(`[[rpe: ${aid}]]`), "die Skala haengt am Chat");

  const [a] = await db.select({ note: activities.coachNote }).from(activities).where(eq(activities.id, aid));
  assert.equal(a.note, MODELL_TEXT, "die Notiz im Aktivitaets-Popup bleibt ohne Marker");

  const gesendet = telegram.filter((x) => x.methode === "sendMessage");
  assert.equal(gesendet.length, 1);
  assert.doesNotMatch(gesendet[0].rumpf.text, /\[\[/);
  assert.match(gesendet[0].rumpf.text, /1 = sehr locker · 10 = am Limit$/);
  const knoepfe = gesendet[0].rumpf.reply_markup.inline_keyboard.flat();
  assert.deepEqual(knoepfe.map((k) => k.callback_data), Array.from({ length: 10 }, (_, i) => `r:${aid}:${i + 1}`));
});

test("mit Empfinden (z.B. von der Uhr): keine Skala, der Coach fragt ja auch nicht", async () => {
  telegram = [];
  const uid = await athletMitTelegram(990202);
  await einheit(uid, { rpe: 6 });
  await sendPostWorkoutFeedback(uid);
  const chat = await db.select().from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "assistant")));
  assert.equal(chat.length, 1);
  assert.doesNotMatch(chat[0].content, /\[\[rpe/);
  const gesendet = telegram.filter((x) => x.methode === "sendMessage");
  assert.equal(gesendet.length, 1);
  assert.equal(gesendet[0].rumpf.reply_markup, undefined);
});

// ── Eine Nachricht, eine Frage (R-140) ─────────────────────────────────────

const wade = { id: "wade", art: "schmerz", ort: "linke Wade", sportarten: ["lauf"], stufe: "beobachten", seit: new Date().toISOString().slice(0, 10), verlauf: [] };
const coachNachrichten = async (uid) =>
  (await db.select().from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "assistant"))).orderBy(coachMessages.createdAt)).map((m) => m.content);

test("offene Beschwerde: die Nachricht fragt nur nach ihr, die Skala kommt als eigene Nachricht", async () => {
  telegram = [];
  anfragen = [];
  modellText = "Starker Lauf, 8 km locker und sauber im Puls. Hast du dabei von der Wade etwas gemerkt?";
  try {
    const uid = await athletMitTelegram(990205, { beschwerden: [wade] });
    const aid = await einheit(uid);
    await sendPostWorkoutFeedback(uid);

    // Der Code hat die Frage gewaehlt, das Modell stellt sie nur.
    assert.equal(anfragen.length, 1, "eine Frage: keine zweite Fassung");
    assert.match(anfragen[0], /genau EINE Frage, und zwar nach der offenen Beschwerde \(«linke Wade»\)/);
    assert.doesNotMatch(anfragen[0], /wie es sich angefühlt hat\. Sie ist erwünscht/);

    const chat = await coachNachrichten(uid);
    assert.equal(chat.length, 2);
    assert.ok(chat[0].startsWith(modellText), chat[0]);
    assert.doesNotMatch(chat[0], /\[\[rpe/, "unter der Frage zur Wade steht keine Skala");
    assert.equal(chat[1], `Und wie anstrengend war die Einheit insgesamt?\n\n[[rpe: ${aid}]]`);

    const gesendet = telegram.filter((x) => x.methode === "sendMessage");
    assert.equal(gesendet.length, 2);
    assert.equal(gesendet[0].rumpf.reply_markup, undefined);
    assert.equal(gesendet[1].rumpf.text, "Und wie anstrengend war die Einheit insgesamt?\n\n1 = sehr locker · 10 = am Limit");
    assert.equal(gesendet[1].rumpf.reply_markup.inline_keyboard.flat().length, 10);
  } finally {
    modellText = MODELL_TEXT;
  }
});

test("F-05: das Modell fragt nach zwei Dingen zugleich — einmal neu, und bleibt es dabei, steht nur eine Frage da", async () => {
  telegram = [];
  anfragen = [];
  modellText = "Sauber gelaufen. Wie hart war es von 1 bis 10, und hat die Wade gezwickt?";
  try {
    const uid = await athletMitTelegram(990206, { beschwerden: [wade] });
    await einheit(uid);
    await sendPostWorkoutFeedback(uid);
    assert.equal(anfragen.length, 2, "genau eine zweite Fassung");
    assert.match(anfragen[1], /mit genau EINER Frage, ganz am Schluss: der nach der Beschwerde/);
    const chat = await coachNachrichten(uid);
    assert.equal(chat.length, 2);
    assert.ok(chat[0].startsWith("Sauber gelaufen. Hat die Wade gezwickt?"), chat[0]);
  } finally {
    modellText = MODELL_TEXT;
  }
});

// ── Die getippte Zahl nach einer Skala ─────────────────────────────────────

const HEUTE = new Date().toISOString().slice(0, 10);
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

test("eine getippte Zahl gilt der Einheit, nach der die Skala fragt — nicht der ersten ohne Wert", () => {
  const zustand = {
    activities: [
      { id: A, date: HEUTE, title: "Radfahrt", rpe: null },
      { id: B, date: HEUTE, title: "Longrun", rpe: null },
    ],
  };
  const frage = `Wie hat es sich angefühlt?\n\n[[rpe: ${B}]]`;
  const r = schnellAntwort("7", zustand, frage);
  assert.equal(r?.rpe?.activityId, B);
  assert.equal(r.text, "Notiert: 7/10 für Longrun — fordernd. Fliesst ab jetzt in deine Belastungsrechnung ein.");
  // Hat die Einheit schon einen Wert (per Knopf), korrigiert die Zahl ihn.
  const korrigiert = schnellAntwort("5", { activities: [{ id: B, date: HEUTE, title: "Longrun", rpe: 8 }] }, frage);
  assert.equal(korrigiert?.rpe?.activityId, B);
  // Ohne Skala wie bisher: die erste Einheit der letzten zwei Tage ohne Wert.
  assert.equal(schnellAntwort("7", zustand, "Wie hat es sich angefühlt? Antworte mit 1 bis 10.")?.rpe?.activityId, A);
  // Und ein „gut" auf die Skala ist eine Antwort fuer den Coach, keine Quittung.
  assert.equal(schnellAntwort("gut", zustand, frage), null);
});

// ── Doppelte Einheiten ─────────────────────────────────────────────────────

test("das Empfinden gilt der realen Einheit: es kommt aus der Kopie, die nicht fuehrt", () => {
  const basis = { date: HEUTE, title: "Lauf", type: "Lauf", distanceKm: 8, durationMin: 45, avgHr: 140, avgPaceMinPerKm: 5.6 };
  const [zusammen] = mergeDuplicateActivities(
    [
      { ...basis, id: "g", source: "Garmin", rpe: null, feeling: null },
      { ...basis, id: "s", source: "Strava", rpe: 7, feeling: "schwer" },
    ],
    ["Garmin", "Strava"],
  );
  assert.equal(zusammen.id, "g", "Garmin fuehrt");
  assert.equal(zusammen.rpe, 7);
  assert.equal(zusammen.feeling, "schwer");
  const [eigenes] = mergeDuplicateActivities(
    [
      { ...basis, id: "g", source: "Garmin", rpe: 4, feeling: null },
      { ...basis, id: "s", source: "Strava", rpe: 7, feeling: null },
    ],
    ["Garmin", "Strava"],
  );
  assert.equal(eigenes.rpe, 4, "hat die fuehrende Kopie einen Wert, bleibt er");
});

// ── Der Stand im Web-Chat ──────────────────────────────────────────────────

test("getRpeStand: nur eigene Einheiten — eine fremde fehlt, und ihre Skala faellt weg", async () => {
  const ich = await athletMitTelegram(990203);
  const andere = await athletMitTelegram(990204);
  const meine = await einheit(ich, { rpe: 5, title: "Meiner" });
  const offen = await einheit(ich, { title: "Offen" });
  const fremde = await einheit(andere, { rpe: 9 });
  const stand = await getRpeStand(ich, [meine, offen, fremde]);
  assert.deepEqual(stand, { [meine]: { rpe: 5, titel: "Meiner" }, [offen]: { rpe: null, titel: "Offen" } });
  assert.deepEqual(await getRpeStand(ich, []), {});
});
