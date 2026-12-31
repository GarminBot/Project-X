// Ein Coach in allen Nachrichten (R-141, R-151, Auftrag «Gespraech und Glaubwuerdigkeit», 24.12.2026).
//
// Die Regeln selbst stehen in tests/frageTor, tests/besprochen, tests/hinweise und tests/ton. Hier laeuft jeder
// Schreiber ueber seinen echten Weg gegen die lokale Datenbank, mit abgefangenem Modell und Telegram:
// Morgengruss, Nachricht nach dem Training, Gesundheits-Alarm, geplante Nachricht, Naehrstoff-Hinweis,
// Krankheitsfrage und Chat.
//
//   F-07  «Uhr nachts nicht getragen» -> kein Schreiber nennt an diesem Tag Werte der Nacht
//   F-08  Thema vor zwei Stunden im Chat geklaert -> die automatische Nachfrage dazu entfaellt
//   F-22  Zustandsfrage zwei Tage unbeantwortet -> ruht bis zum naechsten Ausloeser
//   R-151 derselbe Hinweis hoechstens einmal pro Woche, die Lastpruefung nur zu einer Aenderung
//   R-152 kein Satz, der ihm misstraut
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.APP_URL = "https://sniixx.com";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-gespraech";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:gespraech";

const { db } = await import("../db/index.ts");
const { activities, athleteProfiles, coachMessages, connections, healthMetrics, meals, plannedWorkouts, scheduledMessages, users } = await import("../db/schema.ts");
const { and, asc, eq } = await import("drizzle-orm");
const { runDueProactiveWork, darfAlarmRaus } = await import("../lib/proactive.ts");
const { sendPostWorkoutFeedback } = await import("../lib/sync.ts");
const { checkHealthAlerts } = await import("../lib/healthAlert.ts");
const { checkNutritionSufficiency } = await import("../lib/nutrition.ts");
const { pflegeKrankheitsFrage } = await import("../lib/krankheitsFrage.ts");
const { askCoach } = await import("../lib/chatbot.ts");
const { durchsFrageTor, durchsHinweisTor, ladeFrageStand } = await import("../lib/gespraechsStand.ts");
const { ladeCoachAbsaetze } = await import("../lib/repo.ts");
const { HINWEIS_WOERTER } = await import("../lib/engines/hinweise.ts");
const { proaktiveWerkzeugRunde } = await import("../lib/proaktivRunde.ts");
const { executeHealthLogTool } = await import("../lib/healthLogTool.ts");
const { FLASH } = await import("../lib/llm/modelle.ts");
const { merkeNachtMeldung } = await import("../lib/nachtMeldung.ts");
const { shiftIsoDate, todayIsoIn, todayIsoZurich, todayRangeZurich } = await import("../lib/time.ts");

// ── Netz: das Modell sagt, was der Test vorgibt, Telegram nimmt alles an ────

const echtesFetch = globalThis.fetch;
const telegram = [];
let anfragen = [];
/** Je Aufruf der naechste Text, der letzte bleibt. */
let modell = ["Alles klar."];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    const body = JSON.parse(init?.body ?? "{}");
    anfragen.push(JSON.stringify(body));
    const content = modell.length > 1 ? modell.shift() : modell[0];
    return json({ model: body.model, provider: "TestProvider", choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 20 } });
  }
  if (u.startsWith("https://api.telegram.org/")) {
    const methode = u.split("/").pop();
    if (methode === "sendMessage") telegram.push(JSON.parse(init?.body ?? "{}").text ?? "");
    return json({ ok: true, result: methode === "sendMessage" ? { message_id: 1 } : true });
  }
  return json({ error: "im Test gesperrt" }, 503);
};
beforeEach(() => {
  telegram.length = 0;
  anfragen = [];
  modell = ["Alles klar."];
});

const konten = [];
const CHAT_BASIS = 7_000_000_000 + Math.floor(Math.random() * 900_000_000);
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

/** Eine Zone, in der es JETZT `stunde`:xx Uhr ist (Etc/GMT-N heisst UTC+N). */
/**
 * Eine Zone, in der es jetzt ungefaehr so spaet ist, mit demselben Datum wie in Zuerich: der Stand des
 * Athleten rechnet mit dem Zuercher Tag (loadAthleteState). Bis zum 24.12.2026 war hier zwischen 20 und
 * 24 Uhr schon morgen, und zwei Tests waren nur abends rot.
 */
function zoneUm(stunde) {
  const utc = new Date().getUTCHours();
  const abstand = (v) => Math.abs((((utc + v) % 24) + 24) % 24 - stunde);
  const zone = (v) => (v === 0 ? "Etc/GMT" : `Etc/GMT${v > 0 ? "-" : "+"}${Math.abs(v)}`);
  const versaetze = Array.from({ length: 27 }, (_, i) => i - 12).filter((v) => todayIsoIn(zone(v)) === todayIsoZurich());
  return zone(versaetze.sort((a, b) => abstand(a) - abstand(b))[0]);
}
const vorMin = (min) => new Date(Date.now() - min * 60_000);
/** Vor 90 Minuten, aber nie gestern: kurz nach Mitternacht waere sonst «heute» noch nichts gegessen. */
const heuteGegessen = () => new Date(Math.max(+vorMin(90), +todayRangeZurich().start));
const WADE = { id: "wade", art: "schmerz", ort: "linke Wade", sportarten: ["lauf"], stufe: "beobachten", seit: todayIsoIn("Etc/GMT"), verlauf: [] };

async function konto({ stunde = 14, profil = {} } = {}) {
  const id = randomUUID();
  konten.push(id);
  const zone = zoneUm(stunde);
  await db.insert(users).values({ id, email: `gespraech-${id}@test.invalid`, name: "Lea Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: zone, morningBriefingEnabled: false, lastBackgroundCheckAt: new Date(), ...profil });
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(CHAT_BASIS + konten.length) });
  return { id, zone, heute: todayIsoIn(zone) };
}
/** Der Verlauf, aelteste zuerst: [Minuten zurueck, "er" oder "du", Text]. */
const schrieb = (userId, ...zeilen) =>
  db.insert(coachMessages).values(zeilen.map(([min, wer, content]) => ({ userId, role: wer === "er" ? "user" : "assistant", content, createdAt: vorMin(min) })));
// Mit Aufzeichnung: ohne sie wartet die Rueckmeldung (wartetAufAufzeichnung, lib/sync.ts).
async function lauf(userId, date, teil = {}) {
  const [a] = await db
    .insert(activities)
    .values({ userId, source: "Garmin", externalId: `g-${randomUUID()}`, type: "Lauf", title: "Lockerer Lauf", date, distanceKm: 8, durationMin: 45, avgHr: 142, garminDetailAt: new Date(), ...teil })
    .returning({ id: activities.id });
  return a.id;
}
const gesagt = async (userId) =>
  (await db.select({ c: coachMessages.content }).from(coachMessages).where(and(eq(coachMessages.userId, userId), eq(coachMessages.role, "assistant"))).orderBy(asc(coachMessages.createdAt))).map((m) => m.c);
/** Zwanzig ruhige Naechte und die von heute: 7.6 h, Ruhepuls 49, HRV 68. */
async function naechte(userId, heute, letzte = {}) {
  const basis = { userId, source: "Garmin", restingHrMethod: "device", sleepStatus: "enhanced_confirmed_final" };
  await db.insert(healthMetrics).values([
    ...Array.from({ length: 20 }, (_, i) => ({ ...basis, date: shiftIsoDate(heute, -(i + 1)), sleepHours: 8, sleepEndAt: vorMin((i + 1) * 1440 + 120), restingHr: 48, hrv: 70 })),
    { ...basis, date: heute, sleepHours: 7.6, sleepEndAt: vorMin(120), restingHr: 49, hrv: 68, ...letzte },
  ]);
}

// ── Laden ──────────────────────────────────────────────────────────────────

test("geladen wird schlank: seine Worte ganz, vom Coach nur die Absaetze mit einer Frage", async () => {
  const { id, heute } = await konto({ profil: { beschwerden: [WADE], sourcePriority: null } });
  await schrieb(id, [60 * 24 * 40, "du", "Zu alt?"], [300, "du", "Stark gelaufen.\n\nWie geht es der Wade?\n\nMorgen ist Ruhetag."], [290, "er", "Alles gut\nund danke"], [280, "du", "Schön."]);
  const garmin = await lauf(id, heute, { startedAt: `${heute}T07:00:00` });
  const kopie = await lauf(id, heute, { source: "Wahoo", startedAt: `${heute}T07:01:00`, distanceKm: 8.02 });
  await lauf(id, heute, { source: "Strava", type: "Kraft", title: "Kraft", startedAt: `${heute}T10:00:00` });
  const s = await ladeFrageStand(id);
  assert.deepEqual(s.zeilen.map((z) => [z.role, z.content]), [["assistant", "Wie geht es der Wade?"], ["user", "Alles gut\nund danke"], ["assistant", ""]]);
  assert.equal(s.einheiten.length, 1, "zwei Aufzeichnungen desselben Laufs sind einer, Strava liest der Coach nicht");
  assert.equal(s.gleiche.get(kopie), s.einheiten[0].id);
  assert.equal(s.gleiche.get(garmin), s.einheiten[0].id);
  assert.deepEqual(s.beschwerden.map((b) => b.ort), ["linke Wade"]);
});

test("das Tor kostet nie die Nachricht", async () => {
  const { id } = await konto();
  await schrieb(id, [120, "du", "Wie geht es der Wade?"]);
  assert.equal((await durchsFrageTor(id, "Stark gelaufen, dein Puls blieb bis zum Schluss ruhig. Was macht die Wade?")).text, "Stark gelaufen, dein Puls blieb bis zum Schluss ruhig.");
  // Keine gueltige Kennung: das Laden scheitert, der Text bleibt.
  assert.deepEqual(await durchsFrageTor("keine-kennung", "Was macht die Wade?"), { text: "Was macht die Wade?", gestrichen: [] });
});

// ── Nach dem Training ──────────────────────────────────────────────────────

test("F-08: die Wade vor zwei Stunden geklaert, nach dem Training fragt keiner mehr danach", async () => {
  // Kraft um 11 Uhr, die Klaerung um 12, die Rueckmeldung jetzt um 14 Uhr.
  const { id, heute } = await konto({ profil: { beschwerden: [WADE] } });
  await schrieb(id, [120, "er", "Die Wade ist ruhig, ich merke nichts mehr."], [119, "du", "Schön, dann bleibt der Plan, wie er ist."]);
  await lauf(id, heute, { startedAt: `${heute}T10:00:00` });
  modell = ["Starker Lauf, 8 km locker und sauber im Puls. Was macht die Wade?"];
  await sendPostWorkoutFeedback(id);
  const [, erste, ...mehr] = await gesagt(id);
  assert.ok(erste.startsWith("Starker Lauf, 8 km locker und sauber im Puls."), erste);
  assert.doesNotMatch([erste, ...mehr].join(" "), /Wade/);
  const auftrag = anfragen.join(" ");
  assert.match(auftrag, /<gespraechsfaden>/, "der Schreiber bekommt den Gesprächsfaden");
  assert.match(auftrag, /der Stelle Wade \(heute [^)]*hat er davon geschrieben\)/);
  assert.doesNotMatch(auftrag, /nach der offenen Beschwerde/, "der Auftrag waehlt eine andere Frage");
  assert.match(erste, /\[\[rpe: /, "gefragt wird jetzt nach der Anstrengung");
});

test("die Anstrengung schon im Chat gesagt: eingetragen, nicht noch einmal gefragt", async () => {
  const { id, heute } = await konto();
  await schrieb(id, [100, "er", "Bin gelaufen, RPE 4"], [99, "du", "Sauber."]);
  const aid = await lauf(id, heute, { startedAt: `${heute}T10:00:00` });
  modell = ["Starker Lauf, 8 km locker und sauber im Puls. Wie hat es sich angefühlt?"];
  await sendPostWorkoutFeedback(id);
  const [a] = await db.select({ rpe: activities.rpe, von: activities.rpeSource }).from(activities).where(eq(activities.id, aid));
  assert.deepEqual(a, { rpe: 4, von: "chat" });
  const neu = (await gesagt(id)).slice(1);
  assert.equal(neu.length, 1);
  assert.doesNotMatch(neu[0], /angefühlt|\[\[rpe/);
});

test("nach dem Training kein Essens-Hinweis, wenn es eben ums Essen ging", async () => {
  const nachher = async (...zeilen) => {
    const { id, heute } = await konto();
    if (zeilen.length) await schrieb(id, ...zeilen);
    await lauf(id, heute, { startedAt: `${heute}T11:50:00`, durationMin: 110, distanceKm: 19 });
    modell = ["Starker langer Lauf, der Puls blieb bis zum Schluss ruhig."];
    anfragen = [];
    await sendPostWorkoutFeedback(id);
    return anfragen.join(" ");
  };
  assert.match(await nachher(), /Essen\/Trinken jetzt: ansprechen \(lange Einheit/, "sonst gehoert er nach so einem Lauf dazu");
  assert.match(await nachher([50, "er", "Was esse ich nach dem Lauf?"], [49, "du", "Reis mit Poulet und viel Wasser, das füllt die Speicher."]), /Essen\/Trinken jetzt: weglassen \(ueber Essen habt ihr/);
});

test("F-22: seit Tagen ohne Antwort, die Frage nach der Wade ruht; nach dem Lauf kommt sie einmal", async () => {
  const { id, heute } = await konto({ profil: { beschwerden: [WADE] } });
  const TAG = 1440;
  await schrieb(id, [4 * TAG, "du", "Was macht die Wade?"], [3 * TAG, "du", "Und die Wade, spürst du sie noch?"]);
  const frage = "Heute ist Ruhetag, der nächste Lauf kommt am Donnerstag. Was macht die Wade?";
  assert.equal((await durchsFrageTor(id, frage)).text, "Heute ist Ruhetag, der nächste Lauf kommt am Donnerstag.");
  await lauf(id, heute, { startedAt: `${heute}T12:00:00` });
  assert.equal((await durchsFrageTor(id, frage)).text, frage, "der Lauf ist der neue Auslöser");
  await schrieb(id, [1, "du", "Was macht die Wade?"]);
  assert.equal((await durchsFrageTor(id, frage)).text, "Heute ist Ruhetag, der nächste Lauf kommt am Donnerstag.");
});

// ── Der Morgen ─────────────────────────────────────────────────────────────

const MORGEN = { morningBriefingEnabled: true, morningBriefingTime: "07:00" };
const morgengruss = () => anfragen.find((a) => a.includes("Schreib ihm jetzt die Morgennachricht"));

test("die Nacht heute schon besprochen: der Morgengruss zaehlt sie nicht noch einmal auf", async () => {
  const { id, heute } = await konto({ stunde: 9, profil: MORGEN });
  await naechte(id, heute);
  await schrieb(id, [70, "er", "Wie war meine Nacht?"], [69, "du", "7.6 h Schlaf, Ruhepuls 49 und HRV 68, das ist eine gute Nacht."]);
  modell = ["Guten Morgen Lea. Zur Vollständigkeit: 7.6 h Schlaf, Ruhepuls 49 und HRV 68. Heute ist frei, geniess den ruhigen Tag und geh eine Runde an die Luft."];
  const out = await runDueProactiveWork(id);
  assert.equal(out.briefing, "gesendet", out.briefingGrund);
  const bericht = telegram.find((t) => t.includes("Guten Morgen"));
  assert.doesNotMatch(bericht, /7\.6|Ruhepuls|HRV/, bericht);
  assert.match(bericht, /Heute ist frei/);
  const auftrag = morgengruss();
  assert.match(auftrag, /2\. Die Nacht: darueber habt ihr heute schon geschrieben/);
  assert.doesNotMatch(auftrag.slice(auftrag.indexOf("[zahlen]"), auftrag.indexOf("</bereits_geprueft>")), /Ruhepuls|HRV|Schlaf/, "auch unter den Zahlen stehen sie nicht mehr");
});

test("Gegenprobe: war die Nacht noch kein Thema, nennt er sie vollstaendig", async () => {
  const { id, heute } = await konto({ stunde: 9, profil: MORGEN });
  await naechte(id, heute);
  await schrieb(id, [70, "er", "Guten Morgen"], [69, "du", "Guten Morgen, schön von dir zu hören."]);
  const text = "Guten Morgen Lea. 7.6 h Schlaf, Ruhepuls 49 und HRV 68, das ist eine gute Nacht. Heute ist frei.";
  modell = [text];
  await runDueProactiveWork(id);
  assert.ok(telegram.some((t) => t.includes("7.6 h Schlaf, Ruhepuls 49 und HRV 68")), telegram.join("|"));
  const auftrag = morgengruss();
  assert.doesNotMatch(auftrag, /darueber habt ihr heute schon geschrieben/);
  assert.match(auftrag.slice(auftrag.indexOf("[zahlen]")), /Ruhepuls/);
});

const LANG_HEUTE = { day: "Mo", detail: "Ruhig.", herkunft: "coach", title: "Langer Lauf", sessionTyp: "z1z2", durationMin: 120 };
/** Koerperdaten, aus denen der Tagesbedarf gerechnet wird. */
const KOERPER = { heightCm: 170, birthYear: 1996, sex: "w" };

test("ging es heute schon ums Essen, laesst der Morgengruss den Vorschlag weg", async () => {
  const morgen = async (...zeilen) => {
    const { id, heute } = await konto({ stunde: 9, profil: { ...MORGEN, ...KOERPER } });
    await naechte(id, heute, { weightKg: 62 });
    await db.insert(plannedWorkouts).values({ userId: id, date: heute, ...LANG_HEUTE });
    if (zeilen.length) await schrieb(id, ...zeilen);
    modell = ["Guten Morgen Lea. Heute steht der lange Lauf an, zwei Stunden ganz ruhig."];
    anfragen = [];
    const out = await runDueProactiveWork(id);
    assert.equal(out.briefing, "gesendet", out.briefingGrund);
    return morgengruss();
  };
  assert.match(await morgen(), /- Ernaehrung heute \(lange Einheit heute/, "sonst gehoert er an diesem Tag dazu");
  assert.doesNotMatch(await morgen([70, "er", "Was soll ich vor dem Lauf essen?"], [69, "du", "Iss zwei Stunden vorher Haferflocken und eine Banane."]), /- Ernaehrung heute/);
});

test("kommt der Morgengruss noch, wartet der Alarm, und ueber genannte Werte warnt er nicht", async () => {
  const lage = { wachBereit: true, fensterZu: false, stunde: 9 };
  assert.equal(darfAlarmRaus({ ...lage, briefing: "wartet" }), "wartet");
  assert.equal(darfAlarmRaus({ ...lage, briefing: "aus" }), "pruefen");

  const { id, heute } = await konto({ stunde: 9 });
  await naechte(id, heute, { restingHr: 66, hrv: 38, sleepHours: 5 });
  modell = ["Dein Ruhepuls ist heute deutlich erhöht. Lass den Tag ruhig angehen."];
  await schrieb(id, [60, "er", "Wie war meine Nacht?"], [59, "du", "5 h Schlaf, Ruhepuls 66 und HRV 38. Das ist deutlich über deinem Schnitt, mach heute langsam."]);
  assert.deepEqual(await checkHealthAlerts(id), { sent: false, grund: "besprochen" });
  assert.equal(anfragen.length, 0, "ohne Modellaufruf");

  // Dieselbe Lage, nichts besprochen: dann warnt er sehr wohl.
  const zwei = await konto({ stunde: 9 });
  await naechte(zwei.id, zwei.heute, { restingHr: 66, hrv: 38, sleepHours: 5 });
  assert.equal((await checkHealthAlerts(zwei.id)).sent, true);
  assert.match(telegram.at(-1), /Ruhepuls/);
});

test("F-07: «Uhr nicht getragen» gilt in jeder Nachricht dieses Tages", async () => {
  const { id, heute } = await konto({ stunde: 14, profil: { beschwerden: [] } });
  await naechte(id, heute, { sleepHours: 2.3, restingHr: 66, hrv: 38 });
  assert.equal(await merkeNachtMeldung(id, "Ich habe die Uhr in der Nacht nicht getragen"), "ohne_uhr");
  await lauf(id, heute, { startedAt: `${heute}T10:00:00` });
  modell = ["Starker Lauf, 8 km locker und sauber im Puls. Wie hat es sich angefühlt?"];
  await sendPostWorkoutFeedback(id);
  assert.deepEqual(await checkHealthAlerts(id), { sent: false, grund: "kein-alarm" });
  modell = ["Heute steht nichts mehr an."];
  await askCoach(id, "Was steht heute noch an?");
  assert.ok(anfragen.length >= 2, "Rückmeldung und Chat haben geschrieben");
  for (const a of anfragen) assert.doesNotMatch(a, /2\.3 ?h|Ruhepuls 66|RHR 66|HRV 38/, "kein Schreiber bekommt die Werte dieser Nacht");
});

// ── Die uebrigen Schreiber ─────────────────────────────────────────────────

const geplant = async (userId, text, teil = {}) => {
  const [n] = await db.insert(scheduledMessages).values({ userId, sendAt: vorMin(1), text, createdAt: vorMin(240), ...teil }).returning({ id: scheduledMessages.id });
  return n.id;
};
const planZeile = async (id) => (await db.select().from(scheduledMessages).where(eq(scheduledMessages.id, id)))[0];

test("eine geplante Nachfrage faellt weg, wenn er sie seither beantwortet hat, der Rest geht raus", async () => {
  const { id } = await konto({ profil: { beschwerden: [WADE] } });
  await schrieb(id, [241, "er", "Die Wade zwickt etwas"], [240, "du", "Ich frage dich später noch einmal."], [30, "er", "Die Wade ist wieder ruhig"], [29, "du", "Schön."]);
  const nur = await geplant(id, "Wie geht es der Wade jetzt?");
  const mehr = await geplant(id, "Denk an die Reflexweste, ab 17 Uhr ist es dunkel draussen. Und was macht die Wade?", { sendAt: vorMin(2) });
  await runDueProactiveWork(id);
  assert.ok((await planZeile(nur)).canceledAt, "sie fragte nur danach und entfällt");
  assert.deepEqual(telegram, ["Denk an die Reflexweste, ab 17 Uhr ist es dunkel draussen."]);
  assert.equal((await planZeile(mehr)).text, "Denk an die Reflexweste, ab 17 Uhr ist es dunkel draussen.", "ein zweiter Zustellversuch findet denselben Text");
  assert.ok((await planZeile(mehr)).sentAt);
  assert.equal((await gesagt(id)).at(-1), "Denk an die Reflexweste, ab 17 Uhr ist es dunkel draussen.");
});

test("ohne neue Antwort geht die geplante Nachfrage raus, und eine Serie immer", async () => {
  const { id } = await konto({ profil: { beschwerden: [WADE] } });
  await schrieb(id, [241, "er", "Die Wade zwickt etwas"], [240, "du", "Ich frage dich später noch einmal."]);
  await geplant(id, "Wie geht es der Wade jetzt?");
  await runDueProactiveWork(id);
  assert.deepEqual(telegram, ["Wie geht es der Wade jetzt?"]);

  // Die taegliche Nachfrage hat er so bestellt: sie kommt auch, wenn er heute schon davon schrieb.
  telegram.length = 0;
  const zwei = await konto({ profil: { beschwerden: [WADE] } });
  await schrieb(zwei.id, [30, "er", "Die Wade ist wieder ruhig"], [29, "du", "Schön."]);
  await geplant(zwei.id, "Wie geht es der Wade jetzt?", { wiederholung: { tage: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"], kette: randomUUID() } });
  await runDueProactiveWork(zwei.id);
  assert.deepEqual(telegram, ["Wie geht es der Wade jetzt?"]);
});

test("der Naehrstoff-Hinweis schreibt mit demselben Kern und wiederholt nichts", async () => {
  const { id, heute } = await konto({ stunde: 18, profil: { nutritionTargets: { calories: 2600, protein: 120, carbs: 330, fat: 80, rationale: "", setAt: "2026-12-01" } } });
  await db.insert(meals).values({ userId: id, dish: "Salat", calories: 250, protein: 8, carbs: 20, fat: 10, verdict: "", tip: "", createdAt: heuteGegessen() });
  await lauf(id, heute, { distanceKm: 18, durationMin: 100, startedAt: `${heute}T14:00:00` });
  // Zuerst rechnet er den Bedarf dieses Tages, danach kommt der Hinweis.
  modell = [JSON.stringify({ calories: 3300, carbs: 450, protein: 125, fat: 85, rationale: "Langer Lauf." }), JSON.stringify({ sufficient: false, message: "Nach dem langen Lauf fehlt dir noch eine Portion Kohlenhydrate, iss zum Znacht Reis oder Teigwaren. Was macht die Wade?" })];
  await schrieb(id, [400, "du", "Was macht die Wade?"]);
  const r = await checkNutritionSufficiency(id);
  assert.equal(r.gesendet, true, r.grund);
  assert.doesNotMatch(telegram[0], /Wade/);
  assert.match(telegram[0], /fehlt dir noch eine Portion Kohlenhydrate/);
  const auftrag = anfragen.at(-1);
  assert.match(auftrag, /Du bist der persoenliche Trainings- und Gesundheitscoach dieses Athleten/, "derselbe Kern-Prompt");
  assert.match(auftrag, /## Grundsaetze, in jeder Nachricht dieselben/);
  assert.match(auftrag, /Fragt er danach, antworte freundlich in einem Satz: du bist eine KI/, "eine ehrliche Antwort statt einer ausweichenden");
  assert.match(auftrag, /<gespraechsfaden>/);
  assert.doesNotMatch(auftrag, /Du bist Sporternährungsberater/);

  // Beim zweiten Mal ist es schon gesagt: kein Modellaufruf, nichts bezahlt.
  anfragen = [];
  const zweit = await checkNutritionSufficiency(id);
  assert.deepEqual([zweit.gesendet, zweit.bezahlt, anfragen.length], [false, false, 0], zweit.grund);
  assert.match(zweit.grund, /schon besprochen/);
});

test("die Krankheitsfrage: heute schon gefragt oder eben besprochen, dann nicht noch einmal", async () => {
  const krank = async (...verlauf) => {
    const { id, heute } = await konto();
    await executeHealthLogTool(id, { action: "add", date: shiftIsoDate(heute, -2), symptome: [{ name: "Husten", stufe: 2 }] });
    if (verlauf.length) await schrieb(id, ...verlauf);
    return pflegeKrankheitsFrage(id, heute);
  };
  const offen = await krank();
  assert.equal(typeof offen, "string", "Gegenprobe: ohne Gespräch fragt er");
  assert.equal(await krank([120, "du", "Hast du noch Husten?"]), null);
  assert.equal(await krank([120, "er", "Der Husten ist noch da"], [119, "du", "Dann bleibt heute Pause."]), null);
});

test("im Chat faellt die angehaengte Wiederholung weg, und das Modell kennt die Liste vorher", async () => {
  const { id } = await konto({ profil: { beschwerden: [WADE] } });
  await schrieb(id, [200, "du", "Was macht die Wade?"]);
  modell = ["Das ist eingetragen. Und wie geht es der Wade?"];
  const antwort = await askCoach(id, "Trag bitte 1 Liter Wasser ein");
  assert.match(antwort, /^Das ist eingetragen\./);
  assert.doesNotMatch(antwort, /Wade/);
  assert.match(anfragen[0], /Haeng keine Frage an nach .*der Stelle Wade \(heute [^)]*schon gefragt\)/);
  assert.match(anfragen[0], /Datenstand: alles hier ist eben gerechnet worden/);
});

// ── Derselbe Hinweis hoechstens einmal pro Woche (R-151) ───────────────────

const TAG_MIN = 1440;
const BETT = "Heute früh ins Bett, das ist dein grösster Hebel.";
const LAST = "Die Überlastungsprüfung ist unauffällig, ich verschärfe nichts.";

test("das Hinweis-Tor liest sieben Tage zurueck, nur den Coach, und nur die Absaetze mit einem Hinweis", async () => {
  const { id } = await konto();
  const text = `Stark gelaufen, dein Puls blieb bis zum Schluss ruhig. ${BETT}`;
  await schrieb(id, [8 * TAG_MIN, "du", BETT], [3 * TAG_MIN, "er", "Ich gehe jetzt früh ins Bett"]);
  assert.equal((await durchsHinweisTor(id, text)).text, text, "acht Tage her, und seine eigenen Worte zaehlen nicht");
  await schrieb(id, [6 * TAG_MIN, "du", "Der Lauf war gut.\n\nMehr Schlaf hilft dir jetzt am meisten.\n\nÜbermorgen ist Ruhetag."]);
  assert.deepEqual(await ladeCoachAbsaetze(id, vorMin(7 * TAG_MIN), HINWEIS_WOERTER), ["Mehr Schlaf hilft dir jetzt am meisten."]);
  const r = await durchsHinweisTor(id, text);
  assert.equal(r.text, "Stark gelaufen, dein Puls blieb bis zum Schluss ruhig.");
  assert.deepEqual(r.gestrichen, [{ thema: "schlaf", satz: BETT }]);
  // Das Laden scheitert: der Text bleibt.
  assert.deepEqual(await durchsHinweisTor("keine-kennung", text), { text, gestrichen: [] });
});

test("nach einem grossen geplanten Tag darf die Last einmal dastehen, auch wenn sich am Plan nichts aendert (R-128)", async () => {
  const { id } = await konto();
  const text = `Stark gefahren gestern. ${LAST}`;
  assert.equal((await durchsHinweisTor(id, text)).text, "Stark gefahren gestern.");
  assert.equal((await durchsHinweisTor(id, text, { lastHinweis: true })).text, text);
});

test("nach dem Training und am Morgen: der Hinweis der letzten Woche faellt weg, die Lastpruefung ohne Aenderung auch", async () => {
  const { id, heute } = await konto();
  await schrieb(id, [2 * TAG_MIN, "du", BETT]);
  await lauf(id, heute, { startedAt: `${heute}T10:00:00` });
  modell = [`Starker Lauf, 8 km locker und sauber im Puls. ${LAST} ${BETT}`];
  await sendPostWorkoutFeedback(id);
  const nachher = (await gesagt(id)).slice(1).join(" ");
  assert.match(nachher, /^Starker Lauf, 8 km locker und sauber im Puls\./);
  assert.doesNotMatch(nachher, /Bett|Hebel|Überlastung|verschärfe/, nachher);
  assert.match(anfragen[0], /Diese Hinweise hatte er in den letzten Tagen schon[^:]*: frueher ins Bett/, "das Modell weiss es vorher");
  assert.match(anfragen[0], /schreib nur davon, wenn dort steht, dass du es ihm sagst: bleibt der Plan, wie er ist, braucht das sonst keinen Satz/);

  const zwei = await konto({ stunde: 9, profil: MORGEN });
  await naechte(zwei.id, zwei.heute);
  await schrieb(zwei.id, [2 * TAG_MIN, "du", BETT]);
  modell = [`Guten Morgen Lea. Heute ist frei, geniess den ruhigen Tag und geh eine Runde an die Luft. ${LAST} ${BETT}`];
  assert.equal((await runDueProactiveWork(zwei.id)).briefing, "gesendet");
  const bericht = telegram.find((t) => t.includes("Guten Morgen Lea"));
  assert.match(bericht, /Heute ist frei/);
  assert.doesNotMatch(bericht, /Bett|Hebel|Überlastung|verschärfe/, bericht);
});

test("das erste Mal in der Woche steht der Hinweis da", async () => {
  const { id, heute } = await konto();
  await lauf(id, heute, { startedAt: `${heute}T10:00:00` });
  modell = [`Starker Lauf, 8 km locker und sauber im Puls. ${BETT}`];
  await sendPostWorkoutFeedback(id);
  assert.match((await gesagt(id)).join(" "), /Heute früh ins Bett/);
  assert.doesNotMatch(anfragen[0], /Diese Hinweise hatte er/);
});

test("im Gesundheits-Alarm ist der Hinweis der Inhalt: er bleibt, auch wenn er schon einmal kam", async () => {
  const { id, heute } = await konto({ stunde: 9 });
  await naechte(id, heute, { restingHr: 66, hrv: 38, sleepHours: 5 });
  await schrieb(id, [2 * TAG_MIN, "du", BETT]);
  modell = [`Dein Ruhepuls ist heute deutlich erhöht. ${BETT} Ich verschärfe diese Woche nichts.`];
  assert.equal((await checkHealthAlerts(id)).sent, true);
  assert.match(telegram.at(-1), /früh ins Bett.*verschärfe diese Woche nichts/s);
  assert.doesNotMatch(anfragen[0], /Diese Hinweise hatte er/);
});

test("auch der Naehrstoff-Hinweis wiederholt keinen Rat", async () => {
  const { id, heute } = await konto({ stunde: 18, profil: { nutritionTargets: { calories: 2600, protein: 120, carbs: 330, fat: 80, rationale: "", setAt: "2026-12-01" } } });
  await db.insert(meals).values({ userId: id, dish: "Salat", calories: 250, protein: 8, carbs: 20, fat: 10, verdict: "", tip: "", createdAt: heuteGegessen() });
  await lauf(id, heute, { distanceKm: 18, durationMin: 100, startedAt: `${heute}T14:00:00` });
  await schrieb(id, [2 * TAG_MIN, "du", "Heute genug trinken."]);
  modell = [JSON.stringify({ calories: 3300, carbs: 450, protein: 125, fat: 85, rationale: "Langer Lauf." }), JSON.stringify({ sufficient: false, message: "Nach dem langen Lauf fehlt dir noch eine Portion Kohlenhydrate, iss zum Znacht Reis oder Teigwaren. Und heute genug trinken." })];
  assert.equal((await checkNutritionSufficiency(id)).gesendet, true);
  assert.match(telegram[0], /fehlt dir noch eine Portion Kohlenhydrate/);
  assert.doesNotMatch(telegram[0], /trinken/, telegram[0]);
});

test("im Chat: ungefragt faellt der Hinweis weg, auf seine Nachricht zum Schlaf bleibt er", async () => {
  const { id } = await konto();
  await schrieb(id, [2 * TAG_MIN, "du", BETT]);
  modell = [`Morgen steht nichts an, geniess den freien Tag. ${BETT}`];
  const ohne = await askCoach(id, "Was habe ich morgen?");
  assert.match(ohne, /^Morgen steht nichts an, geniess den freien Tag\./);
  assert.doesNotMatch(ohne, /Bett/);
  assert.match(anfragen[0], /Diese Hinweise hatte er in den letzten Tagen schon.*ausser seine Nachricht unten handelt davon/);
  assert.match(await askCoach(id, "Ich habe wieder schlecht geschlafen"), /früh ins Bett/);
});

test("R-152: ein Satz, der ihm misstraut, geht nicht raus, weder im Chat noch nach dem Training", async () => {
  const { id, heute } = await konto();
  const MISSTRAUT = "RPE 2 zu diesem Puls nehme ich dir nicht ab.";
  modell = [`${MISSTRAUT} Morgen steht nichts an, geniess den freien Tag.`];
  const antwort = await askCoach(id, "Der Lauf war ganz locker");
  assert.match(antwort, /^Morgen steht nichts an/, "zweimal geschrieben, dann streicht der Code den Satz");
  assert.match(anfragen.at(-1), /weiss nur er: urteile nicht darüber/, "davor bekommt das Modell einen zweiten Anlauf");
  await lauf(id, heute, { startedAt: `${heute}T10:00:00` });
  modell = [`Starker Lauf, 8 km locker und sauber im Puls. ${MISSTRAUT}`];
  await sendPostWorkoutFeedback(id);
  assert.doesNotMatch((await gesagt(id)).join(" "), /nehme ich dir nicht ab/);
});

test("ein Ausweichmodell steht im Protokoll, auch bei Nachrichten von sich aus", async () => {
  const { id, heute } = await konto();
  await lauf(id, heute, { startedAt: `${heute}T10:00:00` });
  modell = ["Starker Lauf, 8 km locker und sauber im Puls. Wie hat es sich angefühlt?"];
  globalThis.__nutzung = [];
  // Das gewaehlte Modell faellt aus: der erste Anbieter lehnt ab, das Ausweichmodell antwortet.
  const vorher = globalThis.fetch;
  let gewaehlt = null;
  globalThis.fetch = async (url, init) => {
    const name = String(url).includes("openrouter.ai") ? JSON.parse(init?.body ?? "{}").model : null;
    gewaehlt ??= name;
    return name && name === gewaehlt ? json({ error: { message: "kein Anbieter", code: 503 } }, 503) : vorher(url, init);
  };
  try {
    await sendPostWorkoutFeedback(id);
    await new Promise((r) => setTimeout(r, 50));
  } finally {
    globalThis.fetch = vorher;
  }
  const zeile = globalThis.__nutzung.find((z) => z.label === "post-workout" && z.fallbackFrom);
  delete globalThis.__nutzung;
  assert.ok(zeile, "die Zeile der Nachricht nennt das ausgefallene Modell");
  assert.equal(zeile.fallbackFrom, gewaehlt);
  assert.ok(zeile.fallbackGrund, "und den Grund");
  assert.notEqual(zeile.model, gewaehlt);
});

test("die gemeinsame Runde schickt den fertigen Text durchs Tor und meldet, was wegfiel", async () => {
  const { id } = await konto({ profil: { beschwerden: [WADE] } });
  await schrieb(id, [200, "du", "Was macht die Wade?"]);
  modell = ["Geniess den ruhigen Abend und geh früh schlafen. Was macht die Wade?"];
  const r = await proaktiveWerkzeugRunde({ userId: id, label: "briefing", model: FLASH, maxTokens: 400, system: [{ type: "text", text: "x" }], messages: [{ role: "user", content: "Schreib." }], tools: [] });
  assert.equal(r.text, "Geniess den ruhigen Abend und geh früh schlafen.");
  assert.deepEqual(r.gestrichen, ["Was macht die Wade?"]);
});
