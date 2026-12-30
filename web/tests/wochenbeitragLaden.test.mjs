// Der Satz zum Beitrag der Woche, geladen aus der lokalen Datenbank, und seine Reservierung: genau
// einmal je Woche (R-134, 26.12.2026). Ein erfundener Laeufer mit dem heutigen Datum.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

process.env.DATABASE_URL ??= /DATABASE_URL="?([^"\n]+)/.exec(readFileSync(new URL("../.env.local", import.meta.url), "utf8"))[1];
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.SESSION_SECRET ??= "x".repeat(40);
process.env.APP_URL = "https://sniixx.com";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:woche";

const { db } = await import("../db/index.ts");
const { activities, athleteProfiles, connections, plannedWorkouts, users } = await import("../db/schema.ts");
const { sendMorningBriefing } = await import("../lib/briefing.ts");
const { ladeWochensatz, wochenzeileFuer } = await import("../lib/wochenbeitragLaden.ts");
const { shiftIsoDate, todayIsoZurich, weekdayShortZurich, wochenMontag } = await import("../lib/time.ts");
const { laeufe } = await import("./zielHilfe.mjs");
const { eq } = await import("drizzle-orm");

const HEUTE = todayIsoZurich();
const MONTAG = wochenMontag(HEUTE);
const SONNTAG = shiftIsoDate(MONTAG, 6);

async function mitLaeufer(fn, { profil = {}, herkunft = "coach" } = {}) {
  const [u] = await db.insert(users).values({ email: `wochenzeile-${randomUUID()}@test.local`, name: "Wochen-Test" }).returning({ id: users.id });
  try {
    await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, birthYear: 1996, trainingAgeYears: 3, goal: "10 km unter 35 Minuten", performanceSettings: { thresholdPaceMinPerKm: 4.21 }, ...profil });
    await db.insert(activities).values(
      laeufe().map((l, i) => ({ userId: u.id, date: shiftIsoDate(HEUTE, -2 - 3 * i), type: l.type, title: l.title, source: l.source, distanceKm: l.distanceKm, durationMin: l.durationMin, avgHr: l.avgHr, avgPaceMinPerKm: l.avgPaceMinPerKm, externalId: `${u.id}-${l.id}` })),
    );
    // Der Sonntag ist immer noch kommend oder heute, gleich an welchem Tag der Test laeuft.
    await db.insert(plannedWorkouts).values({ userId: u.id, date: SONNTAG, day: weekdayShortZurich(SONNTAG), title: "Langer Lauf", detail: "Locker, gleichmässig.", sessionTyp: "z1z2", durationMin: 110, herkunft });
    await fn(u.id);
  } finally {
    await db.delete(users).where(eq(users.id, u.id));
  }
}

test("Der Satz nennt das Ziel und den langen Lauf aus dem Plan", async () => {
  await mitLaeufer(async (id) => {
    const satz = await ladeWochensatz(id, HEUTE);
    assert.match(satz, /10 km in 35:00/);
    assert.match(satz, /Ausdauer am Sonntag mit dem langen Lauf/);
  });
});

test("Ohne Ziel und ohne Plan des Coachs keine Zeile", async () => {
  await mitLaeufer(async (id) => assert.equal(await ladeWochensatz(id, HEUTE), null), { profil: { goal: "" } });
  await mitLaeufer(async (id) => assert.equal(await ladeWochensatz(id, HEUTE), null), { herkunft: "standard" });
});

test("Genau einmal je Woche; nach einem gescheiterten Versand noch einmal", async () => {
  await mitLaeufer(async (id) => {
    const erste = await wochenzeileFuer(id, HEUTE);
    assert.match(erste.satz, /Ausdauer am Sonntag/);
    assert.equal(await wochenzeileFuer(id, HEUTE), null, "schon reserviert");
    await erste.fertig(false);
    const zweite = await wochenzeileFuer(id, HEUTE);
    assert.ok(zweite, "nicht zugestellt: die naechste Nachricht traegt sie");
    await zweite.fertig(true);
    assert.equal(await wochenzeileFuer(id, HEUTE), null, "zugestellt: diese Woche nicht mehr");
  });
});

test("Die erste Morgennachricht der Woche endet mit dem Satz, ueber den echten Versand", async (t) => {
  const gesendet = [];
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const u = String(url);
    const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}");
    if (u.includes("openrouter.ai")) return json({ model: body.model, provider: "TestProvider", choices: [{ message: { content: "Guten Morgen, heute ist ein ruhiger Tag." }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 20 } });
    if (!u.startsWith("https://api.telegram.org/")) return json({ error: "im Test gesperrt" }, 503);
    if (body.text) gesendet.push(body.text);
    return json({ ok: true, result: { message_id: 1 } });
  });
  await mitLaeufer(async (id) => {
    await db.insert(connections).values({ userId: id, provider: "telegram", externalId: "990488" });
    const r = await sendMorningBriefing(id, HEUTE);
    assert.equal(r.ok, true, JSON.stringify(r));
    const text = gesendet.find((x) => /Guten Morgen/.test(x));
    assert.match(text, /Guten Morgen, heute ist ein ruhiger Tag\.[\s\S]*\n\n.*10 km in 35:00.*Ausdauer am Sonntag mit dem langen Lauf/);
    assert.equal(await wochenzeileFuer(id, HEUTE), null, "zugestellt: diese Woche kommt er nicht nochmals");
  });
});

test("Ohne Satz bleibt die Woche frei, damit eine spaetere Nachricht sie noch bringt", async () => {
  await mitLaeufer(
    async (id) => {
      assert.equal(await wochenzeileFuer(id, HEUTE), null);
      await db.update(athleteProfiles).set({ goal: "10 km unter 35 Minuten" }).where(eq(athleteProfiles.userId, id));
      assert.ok(await wochenzeileFuer(id, HEUTE));
    },
    { profil: { goal: "" } },
  );
});
