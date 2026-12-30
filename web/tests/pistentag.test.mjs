// Ein Tag auf der Piste (lib/pistentag.ts, 26.12.2026).
//
// Nach einem Skitag standen die Hoehenmeter des Lifts als Kerndaten im Auftrag; der Coach lobte sie wie einen
// Berglauf und nannte den Tag einen Ausdauerreiz, der den Longrun ersetze. Geprueft: was als Pistentag gilt,
// was ueberall statt der Hoehenmeter steht, und was das Modell in der Nachricht nach dem Training liest.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

process.env.APP_URL = "https://sniixx.com";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:piste";
for (const zeile of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities, connections } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { istPistentag, pistentagFakt } = await import("../lib/pistentag.ts");
const { hoehenText } = await import("../lib/hoehenmeter.ts");
const { werteZeilen } = await import("../lib/einheitWerte.ts");
const { renderEinheitUrteil } = await import("../lib/garminActivityDetail.ts");
const { bildDaten } = await import("../lib/einheitBildDaten.ts");
const { einheitDetailText, einheitZeile } = await import("../lib/mcp/lesen.ts");
const { zonenZeile } = await import("../lib/coach.ts");
const { sendPostWorkoutFeedback } = await import("../lib/sync.ts");
const { currentTimeIn, todayIsoIn } = await import("../lib/time.ts");

const konten = [];
const echtesFetch = globalThis.fetch;
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const DETAIL = {
  maxHr: 160,
  hoehenmeter: 3900,
  hoehenmeterAb: 4600,
  runden: [{ puls: 95, distanzM: 5000, sekunden: 1800, paceMinProKm: 6 }],
  zonenMinuten: [
    { zone: 1, minuten: 50 },
    { zone: 2, minuten: 20 },
  ],
};
const SKITAG = {
  id: "ski",
  title: "Beispielberg Skifahren",
  date: "2026-12-26",
  startedAt: "2026-12-26 09:00:00",
  type: "resort_skiing",
  distanceKm: 48,
  durationMin: 280,
  avgHr: 95,
  avgPaceMinPerKm: 5.8,
  elevationGainM: 3900,
  elevationLossM: 4600,
  source: "Garmin",
  garminDetail: DETAIL,
};
const BERGLAUF = { ...SKITAG, type: "trail_running", title: "Berglauf", elevationGainM: 900, elevationLossM: 880, garminDetail: { ...DETAIL, hoehenmeter: 900, hoehenmeterAb: 880 } };

test("Pistentag ist, was Typ oder Titel so nennen: Abfahrt und Snowboard, nie eine Tour, ein Lauf oder ein Mountainbike", () => {
  for (const e of [
    { type: "resort_skiing" },
    { type: "resort_skiing_snowboarding_ws" },
    { type: "Snowboard" },
    { type: "snowboarding", title: "Beispielberg" },
    { type: "Ski", title: "Abfahrt Piste" },
    { type: "other", title: "Skifahren Skipiste" },
  ])
    assert.equal(istPistentag(e), true, JSON.stringify(e));
  for (const e of [
    { type: "backcountry_skiing_snowboarding_ws" },
    { type: "Skitour", title: "Skitour ueber die Piste" },
    { type: "Ski", title: "Skialpinismus" },
    { type: "Skilanglauf" },
    { type: "skate_skiing_ws" },
    { type: "Ski" },
    { type: "running", title: "Lauf neben der Skipiste" },
    { type: "running", title: "Skipiste hinauf" },
    { type: "hiking", title: "Skipiste hoch" },
    { type: "mountain_biking", title: "Downhill Bikepark" },
    { type: "strength_training", title: "Snowboard-Kraft" },
    { type: null, title: null },
  ])
    assert.equal(istPistentag(e), false, JSON.stringify(e));
});

test("statt der Hoehenmeter des Lifts steht ueberall die Abfahrt; beim Berglauf bleibt alles, wie es war", () => {
  assert.equal(hoehenText(SKITAG), "4600 m Abfahrt");
  assert.equal(hoehenText({ ...SKITAG, elevationLossM: null, garminDetail: null }), null, "ohne Abstieg keine Zahl, nie der Lift");
  assert.equal(hoehenText(BERGLAUF), "900 Hm");
  assert.equal(hoehenText({ ...BERGLAUF, elevationGainM: 40, garminDetail: null }), null);
  assert.equal(hoehenText({ ...BERGLAUF, elevationGainM: 80 }, 100), null, "die Schwelle gibt der Aufrufer vor");

  const stellen = (e) => ({
    "Zeile im Chat": zonenZeile([e]),
    "Urteil der Uhr": renderEinheitUrteil(e.garminDetail, e),
    "Sniixx in KI-Apps": einheitZeile(e),
  });
  for (const [wo, text] of Object.entries(stellen(SKITAG))) {
    assert.match(text, /4600 m Abfahrt/, `${wo}: ${text}`);
    assert.doesNotMatch(text, /3900/, `${wo}: ${text}`);
  }
  for (const [wo, text] of Object.entries(stellen(BERGLAUF))) {
    assert.match(text, /900 Hm/, `${wo}: ${text}`);
    assert.doesNotMatch(text, /Abfahrt/, `${wo}: ${text}`);
  }
  assert.ok(werteZeilen(SKITAG).includes("Höhe: 3900 m bergauf mit dem Lift, 4600 m bergab"), werteZeilen(SKITAG).join("\n"));
  assert.ok(werteZeilen(BERGLAUF).includes("Höhe: 900 m bergauf, 880 m bergab"), werteZeilen(BERGLAUF).join("\n"));
});

test("das Bild nach der Einheit zeigt die Abfahrt, auch ueber der Kurve", () => {
  const bild = (e) => bildDaten({ einheit: e, detail: e.garminDetail, nennung: null, route: null, kurven: [{ art: "hoehe", werte: [1, 2, 3] }], dauerSek: null, belastung: 60 });
  const zahlen = (d) => d.kennzahlen.map((k) => `${k.label} ${k.wert}`);
  const ski = bild(SKITAG);
  assert.ok(zahlen(ski).includes("Abfahrt 4600"), zahlen(ski).join(", "));
  assert.equal(ski.kurven[0].mittel, "−4600 m");
  const lauf = bild(BERGLAUF);
  assert.ok(zahlen(lauf).includes("Aufstieg 900"), zahlen(lauf).join(", "));
  assert.equal(lauf.kurven[0].mittel, "+900 m");
});

test("der Satz fuer den Coach nennt die Minuten in einer Pulszone nur, wenn die Uhr sie hat", () => {
  assert.match(pistentagFakt(280, DETAIL.zonenMinuten), /^Tag auf der Piste: .*Lift.* In einer Pulszone lagen davon 70 Minuten, der Rest darunter\./);
  for (const ohne of [null, undefined, [], [{ minuten: 300 }]]) assert.doesNotMatch(pistentagFakt(280, ohne), /Pulszone/);
});

test("Nachricht nach dem Training: das Modell liest die Abfahrt und was der Lift macht, nach einem Berglauf nichts davon", async () => {
  const anfragen = [];
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("openrouter.ai")) {
      const body = JSON.parse(init?.body ?? "{}");
      anfragen.push(JSON.stringify(body.messages));
      return json({ model: body.model, provider: "Test", choices: [{ message: { content: "Schöner Tag draussen, morgen ist Ruhetag." }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
    }
    if (u.startsWith("https://api.telegram.org/")) return json({ ok: true, result: { message_id: 1 } });
    return json({ error: "im Test gesperrt" }, 503);
  };
  // Eine Zeitzone, in der es gerade Tag ist: nachts ruht die Rueckmeldung.
  const zone = ["Europe/Zurich", "America/New_York", "America/Los_Angeles", "Pacific/Honolulu", "Asia/Tokyo", "Asia/Kolkata", "Australia/Sydney", "Asia/Dubai"].find((k) => {
    const h = currentTimeIn(k).hour;
    return h >= 8 && h <= 20;
  });
  const nachricht = async (e, chatId) => {
    const id = randomUUID();
    konten.push(id);
    await db.insert(users).values({ id, email: `piste-${id}@test.invalid`, name: "Piste" });
    await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: zone });
    await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(chatId) });
    // Mit Aufzeichnung: ohne sie wartet die Rueckmeldung (wartetAufAufzeichnung, lib/sync.ts).
    await db.insert(activities).values({ ...e, id: undefined, startedAt: undefined, userId: id, externalId: `piste-${randomUUID()}`, date: todayIsoIn(zone), garminDetailAt: new Date() });
    anfragen.length = 0;
    await sendPostWorkoutFeedback(id);
    assert.ok(anfragen.length >= 1, "das Modell wurde nicht gefragt");
    return anfragen[0];
  };
  const ski = await nachricht(SKITAG, 990911);
  assert.match(ski, /Kerndaten dieser Einheit: [^.]*4600 m Abfahrt/);
  assert.match(ski, /Tag auf der Piste: Den Aufstieg macht der Lift, und in den 280 Minuten/);
  assert.doesNotMatch(ski, /3900 Hm/, "die Hoehenmeter des Lifts stehen noch irgendwo als Leistung");
  const skiKonto = konten.at(-1);
  const [zeile] = await db.select({ id: activities.id }).from(activities).where(eq(activities.userId, skiKonto));
  assert.match(await einheitDetailText(skiKonto, { activity_id: zeile.id }), /\+3900\/-4600 Hm \(hinauf mit dem Lift\)/);
  const lauf = await nachricht(BERGLAUF, 990912);
  assert.match(lauf, /Kerndaten dieser Einheit: [^.]*900 Hm/);
  assert.doesNotMatch(lauf, /Tag auf der Piste|m Abfahrt/);
});
