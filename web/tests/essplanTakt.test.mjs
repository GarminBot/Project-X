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
  assert.equal(new Set(angestossen).size, 2);
  const rest = ids.find((id) => !angestossen.includes(id));

  // Naechster Takt: die zwei laufen gerade (Spur "laeuft"), der dritte kommt dran.
  const laeuft = { at: new Date(MONTAG.getTime() - 60_000).toISOString(), status: "laeuft", start: "2026-11-02" };
  const zweiter = await pruefeEssplaene({
    jetzt: MONTAG,
    anstossen,
    kandidaten: ids.map((id) => kandidat(id, id === rest ? null : laeuft)),
    hoechstens: 2,
  });
  assert.equal(zweiter.angestossen, 1);
  assert.equal(angestossen.at(-1), rest);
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

test("Deckel oder Frist erreicht: die Runde endet, ohne die uebrigen Konten abzufragen", async () => {
  const id = await konto();
  // Kaputte Kennungen: eine Abfrage fuer sie stuende als Fehler im Ergebnis.
  const kaputt = Array.from({ length: 5 }, (_, i) => kandidat(`kein-konto-${i}`));
  // Ein Platz, das echte Konto nimmt ihn: danach kein Konto mehr abfragen.
  const angestossen = [];
  const r = await pruefeEssplaene({ jetzt: MONTAG, anstossen: async (u) => (angestossen.push(u), { ok: true }), kandidaten: [kandidat(id)], hoechstens: 1 });
  assert.deepEqual(angestossen, [id]);
  const voll = await pruefeEssplaene({ jetzt: MONTAG, anstossen: async () => ({ ok: true }), kandidaten: kaputt, hoechstens: 0 });
  assert.deepEqual(voll.fehler, [], "nach dem Deckel wurde trotzdem abgefragt");
  assert.equal(voll.verschoben, 5);
  assert.equal(r.verschoben, 0);
  const frist = await pruefeEssplaene({ jetzt: MONTAG, anstossen: async () => ({ ok: true }), kandidaten: kaputt, bisMs: 1, uhr: () => 2 });
  assert.deepEqual(frist.fehler, [], "nach der Frist wurde trotzdem abgefragt");
  assert.equal(frist.verschoben, 5);
});

test("eine Absage belegt keinen Platz, und bei Gleichstand rotiert die Reihe je Takt — niemand verhungert", () => {
  const liste = Array.from({ length: 4 }, (_, i) => ({ name: String(i), spur: null }));
  const vorn = new Set();
  for (let takt = 0; takt < 4; takt++) vorn.add(essplanReihenfolge(liste, takt * 600_000)[0].name);
  assert.equal(vorn.size, 4, "nicht jedes Konto kommt einmal vorne an");
  const quelle = readFileSync(new URL("../lib/essplanRunde.ts", import.meta.url), "utf8");
  // Gezaehlt wird erst nach darfProaktiv.
  const absage = quelle.indexOf("if (!(await darfProaktiv(k.userId, ESSPLAN_LABEL)).erlaubt) continue;");
  assert.ok(absage > 0 && quelle.indexOf("anstoesse += 1;", absage) > absage);
});
