// Die Essplan-Runde im activity-check: hoechstens eine feste Zahl Anstoesse
// je Takt und nur innerhalb einer Frist (Chlauslauf-Audit, 01.12.2026). Sie
// lief VOR dem Zeitbudget des Takts, der Reihe nach und ohne Obergrenze —
// bei hundert Faelligen am Versandtag frass sie den ganzen Takt.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { pruefeEssplaene, essplanReihenfolge, ESSPLAN_ANSTOESSE_JE_TAKT } = await import("../lib/essplanRunde.ts");

const angelegt = [];
after(async () => {
  for (const id of angelegt) await db.delete(users).where(eq(users.id, id));
});

async function konto() {
  const [u] = await db.insert(users).values({ email: `essplan-takt-${randomUUID()}@test.invalid`, name: "Takt" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({
    userId: u.id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    timezone: "Europe/Zurich",
    setupCompletedAt: new Date(Date.now() - 5 * 86_400_000),
    essplanVersandtag: "Mo",
  });
  angelegt.push(u.id);
  return u.id;
}

// Montag, 02.11.2026, 09:30 in Zuerich.
const MONTAG = new Date("2026-11-02T08:30:00Z");
const kandidat = (userId, spur = null) => ({ userId, versandtag: "Mo", timezone: "Europe/Zurich", coachIntroCompleted: true, setupCompletedAt: new Date(), spur });

test("hoechstens die feste Zahl je Takt — der Rest kommt im naechsten Takt dran", async () => {
  assert.ok(ESSPLAN_ANSTOESSE_JE_TAKT > 0 && ESSPLAN_ANSTOESSE_JE_TAKT <= 10);
  const ids = [await konto(), await konto(), await konto()];
  const angestossen = [];
  const anstossen = async (userId) => (angestossen.push(userId), { ok: true });

  const erster = await pruefeEssplaene({ jetzt: MONTAG, anstossen, kandidaten: ids.map((id) => kandidat(id)), hoechstens: 2 });
  assert.equal(erster.angestossen, 2);
  assert.equal(erster.verschoben, 1, "wer nicht drankam, zaehlt als verschoben");
  assert.deepEqual(angestossen, ids.slice(0, 2));

  // Naechster Takt: die zwei laufen gerade (Spur "laeuft"), der dritte kommt dran.
  const laeuft = { at: new Date(MONTAG.getTime() - 60_000).toISOString(), status: "laeuft", start: "2026-11-02" };
  const zweiter = await pruefeEssplaene({
    jetzt: MONTAG,
    anstossen,
    kandidaten: [kandidat(ids[0], laeuft), kandidat(ids[1], laeuft), kandidat(ids[2])],
    hoechstens: 2,
  });
  assert.equal(zweiter.angestossen, 1);
  assert.equal(angestossen.at(-1), ids[2]);
});

test("nach der Frist beginnt kein neuer Anstoss", async () => {
  const id = await konto();
  const angestossen = [];
  const r = await pruefeEssplaene({
    jetzt: MONTAG,
    anstossen: async (u) => (angestossen.push(u), { ok: true }),
    kandidaten: [kandidat(id)],
    bisMs: 1_000,
    uhr: () => 2_000,
  });
  assert.deepEqual(angestossen, []);
  assert.equal(r.verschoben, 1);
});

test("Reihenfolge: ohne Versuch zuerst, dann der aelteste — ein gerade gescheiterter steht hinten", () => {
  const a = { name: "a", spur: { at: "2026-11-02T08:20:00Z" } };
  const b = { name: "b", spur: null };
  const c = { name: "c", spur: { at: "2026-11-02T07:00:00Z" } };
  const d = { name: "d", spur: {} };
  assert.deepEqual(essplanReihenfolge([a, b, c, d]).map((k) => k.name), ["b", "d", "c", "a"]);
});

test("Verdrahtung: der Takt gibt der Runde eine Frist", () => {
  const route = readFileSync(new URL("../app/api/cron/activity-check/route.ts", import.meta.url), "utf8");
  assert.match(route, /pruefeEssplaene\(\{ bisMs: Date\.now\(\) \+ ESSPLAN_ZEIT_MS \}\)/);
});
