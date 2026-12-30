// Paket 6 (23.12.2026) ueber die echten Wege, gegen die lokale Datenbank und mit einem Ersatz fuer
// das Modell: F-16 (Beschwerde ohne Zahl), F-17 (Anstrengung vom Geraet), R-146 (Herkunft jedes
// Werts) und R-130 (eine Zahl, die nicht zum Puls passt, wird einmal nachgefragt).
//
// Die Regeln selbst stehen rein in wertBeleg.test.mjs, wertBelegWerkzeuge.test.mjs,
// rpePruefung.test.mjs und zitatPruefung.test.mjs.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import assert from "node:assert/strict";

process.env.APP_URL = "https://sniixx.com";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:herkunft";
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-herkunft";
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
const { activities, athleteProfiles, coachMessages, connections, plannedWorkouts, rateLimits, users } = await import("../db/schema.ts");
const { and, asc, eq, inArray } = await import("drizzle-orm");
const { askCoach } = await import("../lib/chatbot.ts");
const { dispatchCoachTool } = await import("../lib/coachTools.ts");
const { sendPostWorkoutFeedback } = await import("../lib/sync.ts");
const { handleTelegramUpdate } = await import("../lib/telegram.ts");
const { bewerteEinheit } = await import("../lib/rpeAblauf.ts");
const { leseSelbstEinschaetzung } = await import("../lib/garminActivityDetail.ts");
const { addManualHealthMetric, getRpeStand, setActivityGarminDetail } = await import("../lib/repo.ts");
const { pruefeAussagen, zitatStandFuer } = await import("../lib/aussagenPruefung.ts");
const { loadAthleteState } = await import("../lib/engines/state.ts");
const { currentTimeIn, todayIsoIn, todayIsoZurich, weekdayShortZurich } = await import("../lib/time.ts");

const echtesFetch = globalThis.fetch;
let antworten = [];
let anfragen = [];
let telegram = [];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    const body = JSON.parse(init?.body ?? "{}");
    anfragen.push(body);
    const a = antworten.length > 1 ? antworten.shift() : antworten[0];
    const message = typeof a === "string" ? { role: "assistant", content: a } : { role: "assistant", content: null, tool_calls: a };
    return json({ model: body.model, provider: "TestProvider", choices: [{ message, finish_reason: typeof a === "string" ? "stop" : "tool_calls" }], usage: { prompt_tokens: 100, completion_tokens: 20 } });
  }
  if (u.startsWith("https://api.telegram.org/")) {
    telegram.push({ methode: u.split("/").pop(), rumpf: init?.body && typeof init.body === "string" ? JSON.parse(init.body) : {} });
    return json({ ok: true, result: { message_id: 1 } });
  }
  return json({ error: "im Test gesperrt" }, 503);
};

const konten = [];
/** Zufaellig, damit zwei gleichzeitige Laeufe auf derselben Datenbank nicht denselben Chat benutzen. */
const CHAT_BASIS = 7_000_000_000 + Math.floor(Math.random() * 900_000_000);
after(async () => {
  globalThis.fetch = echtesFetch;
  await db.delete(rateLimits).where(inArray(rateLimits.schluessel, konten));
  await db.delete(users).where(inArray(users.id, konten));
});

/** Eine Zeitzone, in der gerade Tag ist: von 22 bis 6 Uhr ruht Telegram. */
const ZONE = ["Europe/Zurich", "America/New_York", "America/Los_Angeles", "Pacific/Honolulu", "Asia/Tokyo", "Asia/Kolkata", "Australia/Sydney", "Asia/Dubai"].find((k) => {
  const h = currentTimeIn(k).hour;
  return h >= 8 && h <= 20;
});
const HEUTE = todayIsoZurich();
const vorTagen = (n) => new Date(Date.parse(`${HEUTE}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
/** Der Coach hat eine Schwelle: 180 im Lauf. Ein Ø von 140 ist damit klar Grundlage. */
const SCHWELLEN = { lthrRun: 180 };

async function athlet(mehr = {}) {
  const id = randomUUID();
  konten.push(id);
  const chat = CHAT_BASIS + konten.length;
  await db.insert(users).values({ id, email: `herkunft-${id}@test.invalid`, name: "Test" });
  await db.insert(athleteProfiles).values({
    userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: ZONE, performanceSettings: SCHWELLEN, ...mehr,
  });
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(chat) });
  return { id, chat };
}
async function lauf(userId, mehr = {}) {
  const [a] = await db
    .insert(activities)
    .values({
      userId, source: "Garmin", externalId: `h-${randomUUID()}`, type: "Lauf", title: "Lockerer Lauf", date: HEUTE,
      distanceKm: 8, durationMin: 45, avgHr: 140, garminDetail: { maxHr: 155 }, garminDetailAt: new Date(), ...mehr,
    })
    .returning({ id: activities.id });
  return a.id;
}
const extern = async (id) => (await db.select({ x: activities.externalId }).from(activities).where(eq(activities.id, id)))[0].x;
const zeile = async (id) => (await db.select({ rpe: activities.rpe, quelle: activities.rpeSource, gefuehl: activities.feeling }).from(activities).where(eq(activities.id, id)))[0];
const beschwerden = async (uid) => (await db.select({ b: athleteProfiles.beschwerden }).from(athleteProfiles).where(eq(athleteProfiles.userId, uid)))[0].b ?? [];
const vomCoach = async (uid) =>
  (await db.select({ c: coachMessages.content }).from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "assistant"))).orderBy(asc(coachMessages.createdAt))).map((z) => z.c);
/** Den Hinweis «Mit Daten von Garmin-Geräten» hängt der Code an (lib/coachQuelle.ts), hier zählt nur der Text. */
const ohneQuelle = (t) => t.replace(/\n\n\[\[quelle: [^\]]*\]\]$/, "");
const ruft = (name, args) => [{ id: `t-${randomUUID().slice(0, 8)}`, type: "function", function: { name, arguments: JSON.stringify(args) } }];
/** Was das Modell nach dem Werkzeug zu lesen bekam. */
const werkzeugText = () => anfragen.at(-1).messages.filter((m) => m.role === "tool").map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n");

async function frage(uid, text, ...modell) {
  antworten = modell;
  anfragen = [];
  return askCoach(uid, text);
}

// ── F-16 ───────────────────────────────────────────────────────────────────

test("F-16: Beschwerde in Worten, ohne Zahl → der Coach fragt, kein Wert wird geschrieben; mit Zahl steht der Athlet als Urheber", async () => {
  const { id } = await athlet();
  const melden = { action: "report", ort: "Hüfte", sportarten: ["lauf"], schmerzBelastung: 3, alltagSchmerzfrei: true };
  const reply = await frage(id, "Die Hüfte zieht beim Laufen noch ein wenig, im Alltag nichts.", ruft("manage_injury", melden), "Wie stark ist der Schmerz beim Laufen, von 0 bis 10?");
  assert.match(werkzeugText(), /Schmerz bei Belastung 3 NICHT gespeichert: diese Zahl hat er nicht genannt/);
  assert.match(werkzeugText(), /von 0 \(nichts\) bis 10/);
  assert.match(reply, /von 0 bis 10\?/);
  assert.deepEqual((await beschwerden(id)).flatMap((b) => b.verlauf).filter((m) => m.schmerzBelastung != null), [], "kein Schmerzwert in der Datenbank");

  await frage(id, "so 3", ruft("manage_injury", melden), "Notiert, danke. Wir beobachten das.");
  const [b] = await beschwerden(id);
  assert.equal(b.verlauf[0].schmerzBelastung, 3);
  assert.equal(b.verlauf[0].urheber, "athlet");
});

test("F-05: Anstrengung und Knie in einer Nachricht erfragt, «3/10 vor allem bei den Planks» → kein Eintrag ohne Rückfrage, danach gilt seine Zahl", async () => {
  const { id } = await athlet();
  const einheit = await lauf(id);
  await db.insert(coachMessages).values({ userId: id, role: "assistant", content: `Sauber durchgezogen. Und wie fühlt sich das Knie an?\n\n[[rpe: ${einheit}]]` });
  const melden = { action: "report", ort: "Knie", sportarten: ["lauf"], schmerzBelastung: 3, alltagSchmerzfrei: true };
  await frage(id, "3/10 vor allem bei den Planks", ruft("manage_injury", melden), ruft("log_training", { action: "rate", activityId: einheit, rpe: 3 }), "Meinst du mit der 3 die Anstrengung oder das Knie?");
  const beides = anfragen.flatMap((a) => a.messages.filter((m) => m.role === "tool").map((m) => JSON.stringify(m.content))).join("\n");
  assert.match(beides, /Schmerz bei Belastung 3 NICHT gespeichert: du hattest nach der Anstrengung UND nach der Beschwerde gefragt/);
  assert.match(beides, /RPE 3 NICHT gespeichert: du hattest nach der Anstrengung UND nach der Beschwerde gefragt/);
  const schmerz = async () => (await beschwerden(id)).flatMap((b) => b.verlauf).filter((m) => m.schmerzBelastung != null).map((m) => m.schmerzBelastung);
  assert.deepEqual(await schmerz(), []);
  assert.equal((await zeile(einheit)).rpe, null);

  await frage(id, "Das Knie", ruft("manage_injury", melden), "Notiert, 3 von 10 am Knie.");
  assert.deepEqual(await schmerz(), [3], "nach der Rückfrage zählt die Zahl, ohne dass er sie wiederholt");
});

test("aus einer Umschreibung wird kein RPE, das Empfinden bleibt trotzdem", async () => {
  const { id } = await athlet();
  const a = await lauf(id);
  await frage(id, "War okay, ging so.", ruft("log_training", { action: "rate", activityId: a, rpe: 5, feeling: "ging so" }), "Wie anstrengend war es, von 1 bis 10?");
  assert.deepEqual(await zeile(a), { rpe: null, quelle: null, gefuehl: "ging so" });
  assert.match(werkzeugText(), /RPE 5 NICHT gespeichert/);
  await frage(id, "eher eine 6", ruft("log_training", { action: "rate", activityId: a, rpe: 6 }), "Danke, eingetragen.");
  assert.deepEqual(await zeile(a), { rpe: 6, quelle: "chat", gefuehl: "ging so" });
});

test("ein Foto belegt Messwerte, auch durch die Schleife hindurch", async () => {
  const { id } = await athlet();
  antworten = [ruft("log_health_metric", { action: "add", weightKg: 71.8, stressScore: 6 }), "Gewicht eingetragen. Wie gestresst bist du, von 1 bis 10?"];
  anfragen = [];
  await askCoach(id, "Von heute Morgen", [{ mediaType: "image/jpeg", data: "/9j/4AAQSkZJRg==" }]);
  assert.match(werkzeugText(), /71[.,]8/);
  assert.doesNotMatch(werkzeugText(), /Gewicht 71\.8 NICHT gespeichert/);
  assert.match(werkzeugText(), /Stress 6 NICHT gespeichert/);
});

test("ohne Nachricht des Athleten (KI-App) wird nichts abgelehnt, die Herkunft sagt es", async () => {
  const { id } = await athlet();
  const a = await lauf(id);
  const text = await dispatchCoachTool(id, { type: "tool_use", id: "x", name: "log_training", input: { action: "rate", activityId: a, rpe: 6 } });
  assert.match(text, /Festgehalten: RPE 6\/10/);
  assert.equal((await zeile(a)).quelle, "app");
  assert.deepEqual((await zitatStandFuer(id)).werte, [], "eine Zahl aus einer KI-App belegt kein «du hast gesagt»");
});

test("ein «du hast gesagt» belegen nur Werte, die von ihm stammen: weder ein geschätzter Schmerz noch ein Stress ohne Morgenkarte", async () => {
  const { id } = await athlet();
  // Ohne Nachricht des Athleten eingetragen, so wie der Coach bis zum 23.12.2026 schätzte.
  await dispatchCoachTool(id, { type: "tool_use", id: "x", name: "manage_injury", input: { action: "report", ort: "Hüfte", sportarten: ["lauf"], schmerzBelastung: 3, alltagSchmerzfrei: true } });
  assert.equal((await beschwerden(id))[0].verlauf[0].schmerzBelastung, 3, "der Wert steht da, nur ohne Urheber");
  await addManualHealthMetric(id, { date: vorTagen(1), stressScore: 6 });
  assert.deepEqual((await zitatStandFuer(id)).werte, []);

  await addManualHealthMetric(id, { date: HEUTE, stressScore: 8, morgenCheck: { muedigkeit: 4, stress: 4 } });
  await frage(id, "Hüfte beim Laufen 2/10, im Alltag nichts", ruft("manage_injury", { action: "report", ort: "Hüfte", sportarten: ["lauf"], schmerzBelastung: 2, alltagSchmerzfrei: true }), "Notiert.");
  assert.deepEqual(
    (await zitatStandFuer(id)).werte.sort((x, y) => x.feld.localeCompare(y.feld)),
    [{ feld: "muedigkeit", wert: 4 }, { feld: "schmerz", wert: 2 }, { feld: "stress", wert: 8 }],
  );
});

// ── F-17 und R-130 ─────────────────────────────────────────────────────────

test("F-17: das Gerät liefert 10, die niedrigste Stufe → gespeichert wird 1, und die Nachricht kennt keine höchste Anstrengung", async () => {
  // Garmin zaehlt in Zehnerschritten: 10 ist Stufe 1.
  const { rpe } = leseSelbstEinschaetzung({ rpe: 10, gefuehl: 75 });
  assert.equal(rpe, 1);
  const { id } = await athlet();
  const a = await lauf(id);
  await setActivityGarminDetail(id, await extern(a), { maxHr: 155 }, { selbst: { rpe, gefuehl: null } });
  assert.deepEqual(await zeile(a), { rpe: 1, quelle: "uhr", gefuehl: null });

  antworten = ["Schön locker, genau so soll es sein."];
  anfragen = [];
  telegram = [];
  await sendPostWorkoutFeedback(id);
  const auftrag = JSON.stringify(anfragen[0].messages);
  assert.match(auftrag, /Selbsteinschaetzung auf der Uhr: RPE 1\/10/);
  assert.doesNotMatch(auftrag, /RPE 10\/10|hoechste Anstrengung|, UNBESTAETIGT:/);
  const [n] = await vomCoach(id);
  assert.equal(ohneQuelle(n), "Schön locker, genau so soll es sein.", "keine Rückfrage, keine Skala: der Wert passt");
});

test("die Nachricht nach der Einheit sagt, woher die Zahl stammt: eine KI-App ist nicht seine Uhr", async () => {
  for (const [quelle, wort] of [["app", /Anstrengung, ueber eine KI-App eingetragen: RPE 4\/10/], ["knopf", /Selbsteinschaetzung, schon genannt: RPE 4\/10/]]) {
    const { id } = await athlet();
    await lauf(id, { rpe: 4, rpeSource: quelle });
    antworten = ["Sauber gelaufen."];
    anfragen = [];
    await sendPostWorkoutFeedback(id);
    const auftrag = JSON.stringify(anfragen[0].messages);
    assert.match(auftrag, wort);
    assert.doesNotMatch(auftrag, /Selbsteinschaetzung auf der Uhr/, quelle);
  }
});

test("R-130: höchste Anstrengung bei Grundlagenpuls → eine neutrale Rückfrage mit Skala, bis dahin zählt sie nicht", async () => {
  const { id } = await athlet();
  const a = await lauf(id, { rpe: 10, rpeSource: "uhr" });
  antworten = ["Sauber gelaufen, der Puls blieb unten."];
  anfragen = [];
  telegram = [];
  await sendPostWorkoutFeedback(id);
  assert.match(JSON.stringify(anfragen[0].messages), /RPE 10\/10, UNBESTAETIGT: sie passt nicht zum Puls \(Ø 140, Grundlagenbereich\)\. Nicht aufgreifen/);
  const [n] = await vomCoach(id);
  assert.match(n, /10 heisst am Limit, dein Puls lag im Schnitt bei 140, also im lockeren Bereich\. Stimmt die Zahl\?/);
  // Die Herkunft der Daten steht danach (lib/coachQuelle.ts).
  assert.ok(n.includes(`\n\n[[rpe: ${a}]]`), n);
  const { offen } = (await getRpeStand(id, [a], SCHWELLEN))[a];
  assert.equal(offen, true, "im Web-Chat bleibt die Skala offen");
});

test("im Gespräch genannt: das Modell bekommt den Auftrag, einmal neutral nachzufragen, danach gilt die Zahl", async () => {
  const { id } = await athlet();
  const a = await lauf(id);
  const eintrag = ruft("log_training", { action: "rate", activityId: a, rpe: 10 });
  await frage(id, "RPE 10", eintrag, "Stimmt die 10? 1 ist sehr locker, 10 am Limit.");
  assert.match(werkzeugText(), /Festgehalten: RPE 10\/10\..*Frag EINMAL und neutral/s);
  assert.equal((await zeile(a)).quelle, "chat");
  await frage(id, "Ja, RPE 10 stimmt", eintrag, "Danke, dann gilt sie.");
  assert.equal((await zeile(a)).quelle, "bestaetigt");
  assert.doesNotMatch(werkzeugText(), /Frag EINMAL/);
});

test("der Zustand, aus dem Alarm und Morgenbericht rechnen: unbestätigt steigt kein Empfinden", async () => {
  const { id } = await athlet();
  for (const [vor, rpe] of [[7, 3], [5, 3], [3, 4]]) await lauf(id, { date: vorTagen(vor), rpe, rpeSource: "knopf" });
  const a = await lauf(id, { date: vorTagen(1), rpe: 10, rpeSource: "uhr" });
  const steigt = async () => (await loadAthleteState(id)).overload.signals.find((s) => /RPE|Empfinden/.test(s.label)).active;
  assert.equal(await steigt(), false);
  await db.update(activities).set({ rpeSource: "bestaetigt" }).where(eq(activities.id, a));
  assert.equal(await steigt(), true);
});

test("Telegram: der erste Tipp fragt einmal nach, der zweite bestätigt, danach ist Ruhe", async () => {
  const { id, chat } = await athlet();
  const a = await lauf(id);
  const tippe = (wert) =>
    handleTelegramUpdate({
      callback_query: {
        id: `cb-${randomUUID()}`, data: `r:${a}:${wert}`, from: { id: chat },
        message: { message_id: 41, date: Math.floor(Date.now() / 1000), chat: { id: chat, type: "private" }, reply_markup: { inline_keyboard: [[{ text: "10", callback_data: `r:${a}:10` }]] } },
      },
    });
  telegram = [];
  await tippe(10);
  assert.deepEqual(await zeile(a), { rpe: 10, quelle: "knopf", gefuehl: null }, "seine Zahl steht sofort da");
  const fragen = telegram.filter((x) => x.methode === "sendMessage");
  assert.equal(fragen.length, 1);
  assert.match(fragen[0].rumpf.text, /Stimmt die Zahl\?/);
  assert.equal(fragen[0].rumpf.reply_markup.inline_keyboard.flat().length, 10, "mit derselben Skala darunter");
  assert.match((await vomCoach(id))[0], /Stimmt die Zahl\?/, "die Rückfrage steht auch im Verlauf");

  telegram = [];
  await tippe(10);
  assert.equal((await zeile(a)).quelle, "bestaetigt");
  assert.equal(telegram.filter((x) => x.methode === "sendMessage").length, 0, "kein zweites Mal");
  assert.equal((await getRpeStand(id, [a], SCHWELLEN))[a].offen, undefined);
});

test("getippte Zahl: die Quittung fragt einmal nach, die zweite Antwort gilt", async () => {
  const { id } = await athlet();
  const a = await lauf(id);
  await db.insert(coachMessages).values({ userId: id, role: "assistant", content: `Wie anstrengend war es?\n\n[[rpe: ${a}]]` });
  antworten = ["darf nicht gebraucht werden"];
  anfragen = [];
  const erste = await askCoach(id, "10");
  assert.equal(anfragen.length, 0, "ohne Modell");
  assert.match(erste, /^Notiert: 10\/10\. 10 heisst am Limit.*Stimmt die Zahl\?/s);
  assert.ok(erste.endsWith(`[[rpe: ${a}]]`));
  const zweite = await askCoach(id, "3");
  assert.doesNotMatch(zweite, /Stimmt die Zahl/);
  assert.deepEqual(await zeile(a), { rpe: 3, quelle: "chat", gefuehl: null });
});

test("Web: die Skala bleibt nach der Antwort des Servers stehen und fragt nach", () => {
  const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  assert.match(lies("lib/actions.ts"), /await bewerteEinheit\(user\.sub, activityId, wert, "knopf"\)[\s\S]{0,400}\(rueckfrage \? \{ rueckfrage \} : \{\}\)/);
  const skala = lies("components/coach/RpeSkala.tsx");
  assert.match(skala, /setFrage\(r\.rueckfrage \?\? null\)/);
  assert.match(skala, /if \(wert != null && !frage\)/, "erst ohne offene Frage steht der Haken");
});

test("eine fremde Einheit lässt sich nicht bewerten, eine passende Zahl fragt nie nach", async () => {
  const { id } = await athlet();
  const andere = await athlet();
  const fremd = await lauf(andere.id);
  assert.deepEqual(await bewerteEinheit(id, fremd, 10, "knopf"), { ok: false, rueckfrage: null });
  assert.equal((await zeile(fremd)).rpe, null);
  const eigen = await lauf(id);
  assert.deepEqual(await bewerteEinheit(id, eigen, 4, "knopf"), { ok: true, rueckfrage: null });
  assert.deepEqual(await zeile(eigen), { rpe: 4, quelle: "knopf", gefuehl: null });
});

test("das Detail der Uhr überschreibt keine Zahl des Athleten und keine Herkunft", async () => {
  const { id } = await athlet();
  const a = await lauf(id);
  await bewerteEinheit(id, a, 7, "knopf");
  await setActivityGarminDetail(id, await extern(a), { maxHr: 155 }, { selbst: { rpe: 2, gefuehl: null } });
  assert.deepEqual(await zeile(a), { rpe: 7, quelle: "knopf", gefuehl: null });
});

// ── «Du hast gesagt» ───────────────────────────────────────────────────────

test("Chat: eine erfundene Angabe wird neu geschrieben, eine echte bleibt", async () => {
  const { id } = await athlet();
  const gut = "Die Hüfte beobachten wir. Heute 40 Minuten locker.";
  const r = await frage(id, "Was machen wir heute?", "Du hast gestern bei der Hüfte 3/10 gemeldet. Heute 40 Minuten locker.", gut);
  assert.equal(r, gut);
  assert.equal(anfragen.length, 2);
  assert.match(JSON.stringify(anfragen[1].messages), /Diese Zahl hat er nie genannt/);

  const a = await lauf(id);
  await bewerteEinheit(id, a, 6, "knopf");
  const echt = "Du hast den Lauf mit 6/10 bewertet, das passt zum Puls.";
  assert.equal(ohneQuelle(await frage(id, "Wie war der Lauf?", echt)), echt);
  assert.equal(anfragen.length, 1, "belegt durch den Knopf, kein zweiter Aufruf");
});

test("Chat: bleibt das Modell dabei, fällt der Satz weg", async () => {
  const { id } = await athlet();
  const r = await frage(id, "Was machen wir heute?", "Du hast gestern bei der Hüfte 3/10 gemeldet. Heute 40 Minuten locker.");
  assert.equal(anfragen.length, 2, "genau einmal nachfassen");
  assert.equal(r, "Heute 40 Minuten locker.");
  assert.deepEqual(await vomCoach(id), [r]);
});

// ── Gezählt, nicht erzählt (R-153) ─────────────────────────────────────────

test("Chat: «12 Tage in Folge» bei vier wird mit der gezählten Zahl neu geschrieben", async () => {
  const { id } = await athlet();
  for (const n of [1, 2, 3, 4, 6, 8]) await lauf(id, { date: vorTagen(n) });
  const gut = "Vier Tage in Folge trainiert, heute ist frei.";
  assert.equal(ohneQuelle(await frage(id, "Was steht heute an?", "Nach zwölf Tagen ohne Ruhetag ist heute frei.", gut)), gut);
  assert.equal(anfragen.length, 2);
  const zweite = JSON.stringify(anfragen[1].messages);
  assert.match(zweite, /Gezaehlt aus seinen Aufzeichnungen: 4 Trainingstage in Folge/);
  // Dieselbe Zahl steht schon im Kontext der ersten Anfrage, samt Wochentag an der Einheit.
  assert.match(JSON.stringify(anfragen[0].messages), /Gezaehlt aus den Aufzeichnungen: 4 Trainingstage in Folge/);
  assert.match(JSON.stringify(anfragen[0].messages), new RegExp(`- (Mo|Di|Mi|Do|Fr|Sa|So) ${vorTagen(1)}: `));

  const r = await frage(id, "Und sonst?", "Nach zwölf Tagen ohne Ruhetag ist heute frei. Iss normal.");
  assert.equal(r, "Iss normal.", "bleibt das Modell dabei, fällt der Satz weg");
});

const tagNach = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const AUSGESCHRIEBEN = { Mo: "Montag", Di: "Dienstag", Mi: "Mittwoch", Do: "Donnerstag", Fr: "Freitag", Sa: "Samstag", So: "Sonntag" };

test("«gestern» ist sein gestern: gezählt wird ab dem Tag in seiner Zone, nicht ab dem in Zürich", async () => {
  // Eine der beiden Zonen hat gerade einen anderen Kalendertag als Zürich.
  const zone = ["Pacific/Kiritimati", "Pacific/Pago_Pago"].find((z) => todayIsoIn(z) !== HEUTE);
  assert.ok(zone, "eine Zone mit anderem Tag");
  const { id } = await athlet({ timezone: zone });
  const seinHeute = todayIsoIn(zone);
  await lauf(id, { date: tagNach(seinHeute, -1), durationMin: 45 });
  await lauf(id, { date: tagNach(seinHeute, -2), durationMin: 70 });
  assert.equal(await pruefeAussagen(id, "Die 45 Min Lauf gestern waren genug.", "ok"), null);
  const [falsch] = await pruefeAussagen(id, "Die 70 Min Lauf gestern waren genug.", "ok");
  assert.match(falsch.hinweis, /«Lockerer Lauf» 45 Min/);
});

test("zwei Quellen derselben Einheit zählen nicht doppelt", async () => {
  const { id } = await athlet();
  const gestern = tagNach(todayIsoIn(ZONE), -1);
  await lauf(id, { date: gestern, durationMin: 45 });
  await lauf(id, { date: gestern, durationMin: 45, source: "Wahoo" });
  assert.equal(await pruefeAussagen(id, "45 Min Training gestern waren genug.", "ok"), null);
  assert.equal((await pruefeAussagen(id, "90 Min Training gestern waren genug.", "ok"))?.length, 1, "zweimal 45 ist dieselbe Einheit");
});

test("«am Freitag» kann der kommende sein: steht die Zahl so im Plan, ist nichts falsch", async () => {
  const { id } = await athlet();
  const heute = todayIsoIn(ZONE);
  const kommt = tagNach(heute, 3);
  const wann = AUSGESCHRIEBEN[weekdayShortZurich(kommt)];
  await lauf(id, { date: tagNach(kommt, -7), durationMin: 80 });
  await lauf(id, { date: tagNach(heute, -6), durationMin: 137 });
  const text = `Dafür 137 Min Longrun am ${wann}.`;
  assert.equal((await pruefeAussagen(id, text, "ok"))?.length, 1, "ohne Plan eine Verwechslung mit der Einheit davor");
  await db.insert(plannedWorkouts).values({
    userId: id, date: kommt, day: weekdayShortZurich(kommt), title: "Longrun", detail: "Ruhig und gleichmässig.", durationMin: 137, herkunft: "coach",
  });
  assert.equal(await pruefeAussagen(id, text, "ok"), null);
});
