// Der Web-Chat, wirklich ausgefuehrt (24.12.2026).
//
// Bis hierher lief app/api/coach/route.ts in keinem Test: geprueft war nur, dass ihr Quelltext
// dasselbe aufruft wie der Messenger-Zwilling (lib/chatbot.ts). Eine Gegenprobe hat es gezeigt: das
// Frage-Tor liess sich aus der Route entfernen, und alle Tests blieben gruen. Hier laeuft die echte
// Route mit einem angemeldeten Konto gegen die lokale Datenbank, das Modell ist abgefangen.
//
//   Was der Athlet liest und was im Verlauf steht, ist dasselbe, und beides ist geprueft:
//   R-142  ein Wert der Uhr nur auf seine Frage, und gekennzeichnet
//   R-144  «steht auf der Uhr» nur, wenn es jemand nachgesehen hat
//   R-151  eine schon beantwortete Frage haengt er nicht noch einmal an, denselben Hinweis auch nicht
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
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-webchat";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
// Nur, damit lib/auth.ts nach einer Sitzung fragt; die liefert globalThis.__angemeldet (tests/hook.mjs).
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "attrappe";

const { db } = await import("../db/index.ts");
const { athleteProfiles, coachMessages, garminMetrics, healthMetrics, plannedWorkouts, users } = await import("../db/schema.ts");
const { and, asc, eq } = await import("drizzle-orm");
const { POST } = await import("../app/api/coach/route.ts");
const { shiftIsoDate, todayIsoIn } = await import("../lib/time.ts");

const ZONE = "Europe/Zurich";
const HEUTE = todayIsoIn(ZONE);
const echtesFetch = globalThis.fetch;
let anfragen = [];
/** Je Aufruf der naechste Schritt, der letzte bleibt: ein Text, oder ein Werkzeugaufruf. */
let modell = ["Alles klar."];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const strom = (text, model) =>
  new Response(
    [{ model, provider: "TestProvider", choices: [{ delta: { role: "assistant", content: text } }] }, { model, choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 20 } }]
      .map((o) => `data: ${JSON.stringify(o)}\n\n`)
      .join("") + "data: [DONE]\n\n",
    { headers: { "content-type": "text/event-stream" } },
  );
globalThis.fetch = async (url, init) => {
  if (!String(url).includes("openrouter.ai")) return json({ error: "im Test gesperrt" }, 503);
  const body = JSON.parse(init?.body ?? "{}");
  anfragen.push(JSON.stringify(body));
  const s = modell.length > 1 ? modell.shift() : modell[0];
  if (typeof s === "string" && body.stream) return strom(s, body.model);
  const message = typeof s === "string" ? { role: "assistant", content: s } : { role: "assistant", content: "", tool_calls: [{ id: randomUUID(), type: "function", function: { name: s.name, arguments: JSON.stringify(s.input) } }] };
  return json({ model: body.model, provider: "TestProvider", choices: [{ message, finish_reason: typeof s === "string" ? "stop" : "tool_calls" }], usage: { prompt_tokens: 10, completion_tokens: 20 } });
};
const konten = [];
beforeEach(() => {
  anfragen = [];
  modell = ["Alles klar."];
  globalThis.__angemeldet = undefined;
});
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const WADE = { id: "wade", art: "schmerz", ort: "linke Wade", sportarten: ["lauf"], stufe: "beobachten", seit: HEUTE, verlauf: [] };
async function konto(profil = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `webchat-${id}@test.invalid`, name: "Lea Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: ZONE, morningBriefingEnabled: false, lastBackgroundCheckAt: new Date(), ...profil });
  return id;
}
/** Zwanzig ruhige Naechte, heute eine gute; die Uhr selbst sagt etwas ganz anderes. */
async function guteNachtTiefeUhr(id) {
  const basis = { userId: id, source: "Garmin", restingHrMethod: "device", sleepStatus: "enhanced_confirmed_final" };
  const wach = new Date(Date.now() - 2 * 3_600_000);
  await db.insert(healthMetrics).values([
    ...Array.from({ length: 20 }, (_, i) => ({ ...basis, date: shiftIsoDate(HEUTE, -(i + 1)), sleepHours: 7.8, restingHr: 49, hrv: 68, sleepEndAt: new Date(wach.getTime() - (i + 1) * 86_400_000) })),
    { ...basis, date: HEUTE, sleepHours: 8.1, restingHr: 47, hrv: 74, sleepEndAt: wach },
  ]);
  await db.insert(garminMetrics).values({ userId: id, date: HEUTE, payload: { date: HEUTE, trainingReadinessScore: 10, trainingReadinessLevel: "LOW", recoveryTimeHours: 50 } });
}
const schrieb = (userId, ...zeilen) =>
  db.insert(coachMessages).values(zeilen.map(([min, wer, content]) => ({ userId, role: wer === "er" ? "user" : "assistant", content, createdAt: new Date(Date.now() - min * 60_000) })));

/** Eine Nachricht ueber die echte Route: was der Browser liest, und was im Verlauf steht. */
async function frag(id, content) {
  globalThis.__angemeldet = { sub: id, email: `webchat-${id}@test.invalid` };
  const antwort = await POST(new Request("https://sniixx.com/api/coach", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content }] }) }));
  const gelesen = await antwort.text();
  const zeilen = await db.select({ c: coachMessages.content }).from(coachMessages).where(and(eq(coachMessages.userId, id), eq(coachMessages.role, "assistant"))).orderBy(asc(coachMessages.createdAt));
  return { status: antwort.status, gelesen, gespeichert: zeilen.at(-1)?.c ?? "" };
}

test("ohne Sitzung 401, mit Sitzung die Antwort, und im Verlauf steht dieselbe", async () => {
  const id = await konto();
  const ohne = await POST(new Request("https://sniixx.com/api/coach", { method: "POST", body: "{}" }));
  assert.equal(ohne.status, 401);
  modell = ["Morgen steht nichts an, geniess den freien Tag."];
  const a = await frag(id, "Was habe ich morgen?");
  assert.equal(a.status, 200);
  assert.equal(a.gelesen, "Morgen steht nichts an, geniess den freien Tag.");
  assert.equal(a.gespeichert, a.gelesen);
});

test("R-151: die beantwortete Frage haengt er nicht noch einmal an", async () => {
  const id = await konto({ beschwerden: [WADE] });
  await schrieb(id, [130, "du", "Wie geht es der Wade?"], [120, "er", "Ist wieder ruhig"], [119, "du", "Schön, dann laufen wir locker weiter."]);
  // Der Ruhetag muss wirklich im Plan stehen (R-145), sonst fasst die Plan-Pruefung nach.
  await db.insert(plannedWorkouts).values({ userId: id, date: shiftIsoDate(HEUTE, 1), day: "Mo", title: "Ruhetag", detail: "", herkunft: "coach", sessionTyp: "ruhe", durationMin: 0 });
  modell = ["Morgen ist Ruhetag, geniess ihn. Wie geht es der Wade?"];
  const a = await frag(id, "Was habe ich morgen?");
  assert.equal(a.gelesen, "Morgen ist Ruhetag, geniess ihn.");
  assert.equal(a.gespeichert, a.gelesen);
});

test("R-151: der Hinweis der letzten Woche faellt weg, ausser er schreibt davon", async () => {
  const id = await konto();
  const BETT = "Heute früh ins Bett, das ist dein grösster Hebel.";
  await schrieb(id, [2880, "du", BETT]);
  modell = [`Morgen steht nichts an, geniess den freien Tag. ${BETT}`];
  const a = await frag(id, "Was habe ich morgen?");
  assert.equal(a.gelesen, "Morgen steht nichts an, geniess den freien Tag.");
  assert.equal(a.gespeichert, a.gelesen);
  assert.match(anfragen[0], /Diese Hinweise hatte er in den letzten Tagen schon/);
  assert.match((await frag(id, "Ich habe schlecht geschlafen")).gelesen, /früh ins Bett/);
});

test("R-151: «ich verschärfe nichts» steht nur da, wenn er in dieser Antwort am Plan etwas geaendert hat", async () => {
  const id = await konto();
  const morgen = shiftIsoDate(HEUTE, 1);
  await db.insert(plannedWorkouts).values({ userId: id, date: morgen, day: "Mo", title: "Lockerer Lauf", detail: "45 Min ruhig.", herkunft: "coach", sessionTyp: "z1z2", durationMin: 45, startTime: "07:00" });
  const text = "Der Lauf liegt morgen am Abend. Ich verschärfe diese Woche nichts.";
  modell = ["Alles klar, viel Spass morgen beim Lauf mit deinen Kollegen. Ich verschärfe diese Woche nichts."];
  assert.equal((await frag(id, "Wir laufen morgen zu dritt, das wird lustig")).gelesen, "Alles klar, viel Spass morgen beim Lauf mit deinen Kollegen.");
  modell = [{ name: "edit_planned_workouts", input: { operations: [{ action: "edit", date: morgen, startTime: "18:00" }] } }, text];
  assert.match((await frag(id, "Leg den Lauf von morgen bitte auf 18 Uhr")).gelesen, /Ich verschärfe diese Woche nichts\.$/);
  const zeilen = await db.select({ titel: plannedWorkouts.title, um: plannedWorkouts.startTime }).from(plannedWorkouts).where(and(eq(plannedWorkouts.userId, id), eq(plannedWorkouts.date, morgen)));
  assert.deepEqual(zeilen, [{ titel: "Lockerer Lauf", um: "18:00" }], anfragen.at(-1).slice(-900));
});

test("R-142: ein Wert der Uhr kommt nur auf seine Frage, und dann gekennzeichnet", async () => {
  const id = await konto();
  await guteNachtTiefeUhr(id);
  const uhr = "Deine Training Readiness steht bei 10.";
  modell = [`${uhr} Heute läufst du 45 Minuten locker.`, `${uhr} Heute läufst du 45 Minuten locker.`];
  const ungefragt = await frag(id, "Was steht heute an?");
  assert.equal(ungefragt.gelesen, "Heute läufst du 45 Minuten locker.", "zweimal behauptet, der Satz faellt");
  assert.equal(ungefragt.gespeichert, ungefragt.gelesen);
  assert.ok(!/Training Readiness: 10|Training Readiness 10|50 h/.test(anfragen[0]), "ungefragt steht der Wert gar nicht im Kontext");

  anfragen = [];
  modell = [uhr];
  const gefragt = await frag(id, "Was sagt meine Training Readiness?");
  assert.match(gefragt.gelesen, /^Deine Training Readiness steht bei 10\.\n\n/);
  assert.match(gefragt.gelesen, /Wert deiner Garmin-Uhr|Wert deiner Uhr/);
  assert.match(gefragt.gelesen, /Erholung \d+\/100/, "dazu der eigene Stand");
  assert.equal(gefragt.gespeichert, gefragt.gelesen);
  assert.match(anfragen[0], /Werte deiner Uhr|WERTE SEINER UHR|Werte seiner Uhr/i, "auf die Frage steht der Wert im Kontext");
});

test("auch direkt gestreamter Text wird geprueft: die Richtigstellung folgt, der Hinweis zur Uhr auch", async () => {
  const id = await konto();
  await guteNachtTiefeUhr(id);
  // Drei Runden nur Werkzeuge: die Antwort kommt aus dem Abschluss-Aufruf und steht beim Schreiben schon auf dem Bildschirm.
  const nachsehen = { name: "manage_memory", input: { action: "list" } };
  modell = [nachsehen, nachsehen, nachsehen, "Deine Training Readiness steht bei 10."];
  const gefragt = await frag(id, "Was sagt meine Training Readiness?");
  const ohneStatus = gefragt.gelesen.replace("⏳ Einen Moment …\n\n", "");
  assert.match(ohneStatus, /^Deine Training Readiness steht bei 10\.\n\n.*Uhr/s);
  assert.equal(gefragt.gespeichert, ohneStatus);

  // Ungefragt und dazu eine falsche Zahl unter altem Namen: der Nachsatz stellt beides richtig, einmal.
  modell = [nachsehen, nachsehen, nachsehen, "Heute locker. Deine Training Readiness steht bei 10."];
  const ungefragt = await frag(id, "Was steht heute an?");
  assert.match(ungefragt.gelesen, /Training Readiness steht bei 10\.\n\nDas ist der Wert deiner Uhr\. .*Für deinen Plan zählt deine Erholung\.$/);
  assert.doesNotMatch(ungefragt.gelesen, /Korrektur/);
  modell = [nachsehen, nachsehen, nachsehen, "Deine Tagesform liegt bei 45/100, heute also locker."];
  const alteZahl = await frag(id, "Was steht heute an?");
  assert.match(alteZahl.gelesen, /\n\nKorrektur: Deine Erholung liegt bei \d+\/100/);
});

test("R-140, F-05: zwei Fragen, deren Antwort er eintraegt, werden eine", async () => {
  const id = await konto();
  const eine = "Das klingt nach Pause. Wie stark ist der Schmerz beim Laufen, von 0 bis 10?";
  modell = ["Wie stark ist der Schmerz beim Laufen, von 0 bis 10? Und ist Gehen im Alltag schmerzfrei?", eine];
  const a = await frag(id, "Mein Knie zwickt seit gestern");
  assert.equal(a.gelesen.trim(), eine);
  assert.equal(a.gespeichert, a.gelesen);
  assert.equal(anfragen.length, 2, "einmal nachgefasst");
  assert.match(anfragen[1], /stellt mehrere Fragen, deren Antwort du eintraegst/);
});

test("R-144: «steht auf der Uhr» ohne nachzusehen kommt nicht durch", async () => {
  // Mit eigener Zeile fuer morgen: im Standardplan haengt es am Wochentag, und samstags stand dort ein
  // Ruhetag. Bis zum 26.12.2026 ging der Satz dann durch.
  const lauf = { title: "Lockerer Lauf", detail: "40 Min ruhig.", sessionTyp: "z1z2", durationMin: 40 };
  const ruhetag = { title: "Ruhetag", detail: "", sessionTyp: "ruhe", durationMin: 0 };
  for (const morgen of [lauf, ruhetag]) {
    anfragen = [];
    const id = await konto();
    await db.insert(plannedWorkouts).values({ userId: id, date: shiftIsoDate(HEUTE, 1), day: "Mo", herkunft: "coach", ...morgen });
    modell = ["Der Lauf von morgen steht auf deiner Uhr.", "Der Lauf von morgen steht auf deiner Uhr."];
    const a = await frag(id, "Ist der Lauf morgen bereit?");
    assert.ok(!/steht auf deiner Uhr\.$/.test(a.gelesen.trim()), a.gelesen);
    assert.ok(a.gelesen.length > 10);
    assert.equal(a.gespeichert, a.gelesen);
    assert.equal(anfragen.length, 2, `einmal nachgefasst: ${morgen.title}`);
  }
});
