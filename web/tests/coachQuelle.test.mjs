// "Mit Daten von Garmin Forerunner 965" unter den Nachrichten des Coachs
// (lib/coachQuelle.ts, lib/chatMarker.ts).
//
// Geprueft wird, was beim Athleten ankommt: der Text an Telegram und der Eintrag
// im Verlauf, ueber die echten Versandwege. Modell und Telegram sind abgefangen.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:quelle";
for (const zeile of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities, coachMessages, connections, healthMetrics, rateLimits } = await import("../db/schema.ts");
const { and, asc, eq, inArray } = await import("drizzle-orm");
const { leseMarker, ohneCodeMarker, strippeMarker } = await import("../lib/chatMarker.ts");
const { coachQuelle, mitQuelle, tagesQuelle } = await import("../lib/coachQuelle.ts");
const { telegramFassung } = await import("../lib/telegramTasten.ts");
const { SKALA_FRAGE_ALLEIN } = await import("../lib/engines/fragen.ts");
const { whatsappFassung } = await import("../lib/whatsappFassung.ts");
const { baueProtokoll } = await import("../lib/protokoll.ts");
const { sendPostWorkoutFeedback } = await import("../lib/sync.ts");
const { sendMorningBriefing } = await import("../lib/briefing.ts");
const { checkHealthAlerts } = await import("../lib/healthAlert.ts");
const { askCoach } = await import("../lib/chatbot.ts");
const { currentTimeIn, shiftIsoDate, todayIsoIn } = await import("../lib/time.ts");

const APP = "https://sniixx.com";
const uhr = (geraet) => ({ source: "Garmin", garminDetail: geraet ? { geraet } : null });

// ── Der Marker ──────────────────────────────────────────────────────────────

test("die Quelle steht unter dem Text, und das Modell bekommt sie nie zu sehen", () => {
  const roh = mitQuelle("Starker Lauf.", coachQuelle({ einheiten: [uhr("Garmin Forerunner 965")] }));
  assert.equal(leseMarker(roh).text, "Starker Lauf.");
  assert.equal(leseMarker(roh).quelle, "Garmin Forerunner 965");
  assert.equal(strippeMarker(roh), "Starker Lauf.\n\nMit Daten von Garmin Forerunner 965");
  assert.equal(ohneCodeMarker(roh), "Starker Lauf.");
});

test("Startseite: vom gespeicherten Text bleibt, was der Coach geschrieben hat", () => {
  const achse = { bloecke: [], stille: [], nachtBis: null, jetzt: null };
  const zeigt = (rolle, text) => baueProtokoll(achse, [{ rolle, text, std: 8 }]).map((e) => [e.von, e.text]);
  assert.deepEqual(
    zeigt("assistant", "Sauber gelaufen.\n\n[[rpe: 0c5e1a2b-7d44-4f0e-8a31-5b9d3e6f7a01]]\n[[antworten: Gut | Schwer]]\n\n[[quelle: Garmin Forerunner 965]]"),
    [["coach", "Sauber gelaufen."]],
  );
  assert.deepEqual(zeigt("assistant", "[[morgencheck: 2026-12-23]]"), [], "nur Marker: keine leere Blase");
  assert.deepEqual(zeigt("user", "[[quelle: Garmin]] stimmt das?"), [["du", "[[quelle: Garmin]] stimmt das?"]], "was der Athlet schreibt, bleibt stehen");
});

test("Telegram und WhatsApp: genau einmal, vor der Skala und nicht nochmals im Rueckfall", () => {
  const id = randomUUID();
  const roh = `${mitQuelle("Starker Lauf.", coachQuelle({ einheiten: [uhr("Garmin Edge 1040")] }))}\n\n[[rpe: ${id}]]`;
  const zeile = "Mit Daten von Garmin Edge 1040";
  const t = telegramFassung(roh, APP);
  assert.ok(t.tastatur, "die Skala bleibt");
  assert.ok(t.text.startsWith(`Starker Lauf.\n\n${zeile}\n`), t.text);
  assert.equal(`${t.text}\n${t.zusatzOhneTastatur}`.split(zeile).length - 1, 1, "Text und Rueckfall zusammen");
  const w = whatsappFassung(roh, APP);
  assert.deepEqual(w.stuecke, [`Starker Lauf.\n\n${zeile}`]);
  assert.equal(w.rpe, id);
});

test("nur Garmin ist eine Quelle, und ein Geraetename kann den Marker nicht aufbrechen", () => {
  // Ein erfundener oder fremder Name faellt aus dem Text, ohne eine Zeile zu ergeben.
  for (const falsch of ["[[quelle: Polar]]", "[[quelle: ]]", "[[quelle: deine Uhr]]"]) assert.equal(strippeMarker(`Hallo.\n\n${falsch}`), "Hallo.");
  const roh = mitQuelle("Hallo.", coachQuelle({ einheiten: [uhr("Garmin fēnix 8 *Solar* ]] [[link: Los | /abo]]")] }));
  const m = leseMarker(roh);
  assert.equal(m.text, "Hallo.");
  assert.equal(m.verweise.length, 0);
  assert.match(m.quelle, /^Garmin fēnix 8 Solar/);
});

test("woher die Werte kommen: Modell nur, wenn es jedes ist, und ohne Garmin nichts", () => {
  const quelle = (w) => leseMarker(coachQuelle(w)).quelle;
  const nacht = (source, mehr = {}) => ({ source, sleepHours: 7.5, ...mehr });
  assert.equal(quelle({ einheiten: [uhr("Forerunner 965"), uhr("Garmin Edge 1040")] }), "Garmin Forerunner 965 und Garmin Edge 1040");
  // Nachtwerte nennen kein Geraet: dann steht kein Modell da, sonst laese sich die Nacht, als kaeme sie vom Radcomputer.
  assert.equal(quelle({ einheiten: [uhr("Garmin Edge 1040")], tage: [nacht("Garmin")] }), "Garmin-Geräten");
  assert.equal(quelle({ tage: [nacht("Garmin")] }), "Garmin-Geräten");
  for (const ohne of [
    {},
    { einheiten: [{ source: "COROS", garminDetail: { geraet: "PACE 3" } }] },
    { tage: [nacht("Oura")] },
    // Die Zeile fuehrt Garmin, der Schlaf darin stammt aber von einer anderen Quelle.
    { tage: [nacht("Garmin", { herkunft: { sleepHours: { quelle: "Oura" } } })] },
    { tage: [{ source: "Garmin", sleepHours: null }] },
  ]) assert.equal(coachQuelle(ohne), "", JSON.stringify(ohne));
});

test("im Gespraech einmal in 24 Stunden", () => {
  const werte = { tage: [{ source: "Garmin", hrv: 62 }] };
  const jetzt = Date.parse("2026-12-23T18:00:00Z");
  const zeile = (vorStunden, role, content) => ({ role, content, createdAt: new Date(jetzt - vorStunden * 3_600_000) });
  const marker = coachQuelle(werte);
  assert.ok(marker);
  assert.equal(tagesQuelle(werte, [], jetzt), marker);
  assert.equal(tagesQuelle(werte, [zeile(23, "assistant", `Morgen.\n\n${marker}`)], jetzt), "");
  assert.equal(tagesQuelle(werte, [zeile(25, "assistant", `Morgen.\n\n${marker}`)], jetzt), marker);
  // Was der Athlet selbst tippt, zaehlt nicht als Nennung.
  assert.equal(tagesQuelle(werte, [zeile(1, "user", marker)], jetzt), marker);
});

// ── Die echten Versandwege ──────────────────────────────────────────────────

const MODELL_TEXT = "Passt so, der Puls war ruhig.";
const echtesFetch = globalThis.fetch;
let telegram = [];
let anfragen = [];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    const body = JSON.parse(init?.body ?? "{}");
    anfragen.push(JSON.stringify(body.messages));
    return json({ model: body.model, provider: "TestProvider", choices: [{ message: { content: MODELL_TEXT }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 20 } });
  }
  if (u.startsWith("https://api.telegram.org/")) {
    if (u.endsWith("/sendMessage")) telegram.push(JSON.parse(init.body).text);
    return json({ ok: true, result: { message_id: 1 } });
  }
  return json({ error: "im Test gesperrt" }, 503);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  if (konten.length === 0) return;
  await db.delete(rateLimits).where(inArray(rateLimits.schluessel, konten));
  await db.delete(users).where(inArray(users.id, konten));
});

// Rueckmeldungen ruhen in der Nacht: eine Zeitzone, in der gerade Tag ist.
const ZONE = ["Europe/Zurich", "America/New_York", "America/Los_Angeles", "Pacific/Honolulu", "Asia/Tokyo", "Asia/Kolkata", "Australia/Sydney", "Asia/Dubai"]
  .find((z) => currentTimeIn(z).hour >= 8 && currentTimeIn(z).hour <= 20);
const HEUTE = todayIsoIn(ZONE);

async function athlet() {
  telegram = [];
  anfragen = [];
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `quelle-${id}@test.invalid`, name: "Quelle" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: ZONE });
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(990300 + konten.length) });
  return id;
}
const naechte = (userId, source, heute = {}) =>
  db.insert(healthMetrics).values(
    Array.from({ length: 21 }, (_, i) => ({ userId, date: shiftIsoDate(HEUTE, -i), source, sleepHours: 7.5, restingHr: 48, hrv: 60 + (i % 3), ...(i === 0 ? heute : {}) })),
  );
// Mit Aufzeichnung: ohne sie wartet die Rueckmeldung (wartetAufAufzeichnung, lib/sync.ts).
const einheit = (userId, werte) =>
  db.insert(activities).values({ userId, externalId: `quelle-${randomUUID()}`, type: "Lauf", title: "Lockerer Lauf", date: HEUTE, distanceKm: 8, durationMin: 45, avgHr: 142, garminDetailAt: new Date(), ...werte });
const verlauf = async (userId) =>
  (await db.select().from(coachMessages).where(and(eq(coachMessages.userId, userId), eq(coachMessages.role, "assistant"))).orderBy(asc(coachMessages.createdAt))).map((m) => m.content);

test("nach dem Training: das Geraet dieser Einheit, in Telegram und im Verlauf, nicht in der Notiz", async () => {
  const uid = await athlet();
  await naechte(uid, "Garmin");
  await einheit(uid, { source: "Garmin", garminDetail: { geraet: "Garmin Forerunner 965" } });
  await sendPostWorkoutFeedback(uid);
  // Zuerst der Text, dann die eine Frage zur Skala (R-140), dann das Geraet.
  assert.ok(telegram[0]?.startsWith(`${MODELL_TEXT}\n\n${SKALA_FRAGE_ALLEIN}\n\nMit Daten von Garmin Forerunner 965`), telegram[0]);
  assert.equal(leseMarker((await verlauf(uid))[0]).quelle, "Garmin Forerunner 965");
  const [a] = await db.select({ note: activities.coachNote }).from(activities).where(eq(activities.userId, uid));
  assert.equal(a.note, MODELL_TEXT);
});

test("nach dem Training mit einer anderen Uhr steht nichts von Garmin da", async () => {
  const uid = await athlet();
  await einheit(uid, { source: "COROS", garminDetail: { geraet: "PACE 3", quelle: "coros" } });
  await sendPostWorkoutFeedback(uid);
  assert.ok(telegram[0]?.startsWith(MODELL_TEXT), telegram[0]);
  assert.doesNotMatch(telegram.join("\n") + (await verlauf(uid)).join("\n"), /Garmin/);
});

test("Morgennachricht und Alarm nennen die Quelle der Nachtwerte; bei Oura nicht", async () => {
  for (const [source, erwartet] of [["Garmin", "Garmin-Geräten"], ["Oura", null]]) {
    const uid = await athlet();
    await naechte(uid, source, { restingHr: 75, hrv: 20 });
    assert.equal((await sendMorningBriefing(uid, HEUTE)).ok, true);
    assert.equal((await checkHealthAlerts(uid)).sent, true, "Ruhepuls 75 statt 48 ist ein Alarm");
    const chat = await verlauf(uid);
    assert.equal(chat.length, 2);
    for (const m of chat) assert.equal(leseMarker(m).quelle, erwartet, m);
    const mitZeile = telegram.filter((t) => /Mit Daten von Garmin-Geräten/.test(t)).length;
    assert.equal(mitZeile, erwartet ? 2 : 0, telegram.join("\n---\n"));
  }
});

test("Antworten in Telegram: die erste des Tages nennt die Quelle, die zweite nicht, und das Modell liest sie nicht", async () => {
  const uid = await athlet();
  await naechte(uid, "Garmin");
  const eins = await askCoach(uid, "Wie habe ich diese Woche geschlafen?");
  assert.equal(leseMarker(eins).quelle, "Garmin-Geräten", eins);
  anfragen = [];
  const zwei = await askCoach(uid, "Und was heisst das fuer den Lauf morgen?");
  assert.equal(leseMarker(zwei).quelle, null, zwei);
  assert.ok(anfragen.length > 0 && anfragen[0].includes(MODELL_TEXT), "der Verlauf mit der ersten Antwort ging mit");
  assert.doesNotMatch(anfragen.join("\n"), /\[\[quelle|Mit Daten von Garmin/);
});
