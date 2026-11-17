// Die Morgennachricht und ein Schlafwert, den der Athlet SELBST genannt hat.
//
// Der Fall (01.10.2026, Apple-Watch-Athlet, Morgenzeit 07:15): er ist seit
// 05-06 Uhr wach, die Nacht ist nur auf seinem iPhone, nicht beim Server. Um
// 07:58 schreibt er dem Coach "6 h 45 geschlafen", der Coach traegt es ein
// (Quelle "Manuell"). Die Aufwach-Pruefung sah daraufhin "kein Status, kein
// Nachtende — 6.75 h koennen ein Teilwert sein" und wartete bis zur
// Notbremse um 11:00. Dasselbe am 24.09. (7.5 h um 09:03 genannt, Nachricht
// 11:00) und am 13.09.
//
// Erster Teil: die Regel selbst (pruefeAufwachen). Zweiter Teil: der echte
// proaktive Lauf gegen die lokale Datenbank — nur der beweist, dass die
// Herkunft "Manuell" auch wirklich bei der Pruefung ankommt.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const { pruefeAufwachen } = await import("../lib/engines/wake.ts");

const HEUTE = "2026-10-01";
// Ortszeit Zuerich im Sommer = UTC+2; die Regel rechnet mit aktuelleStunde/-Minute.
const um = (hh, mm) => ({ aktuelleStunde: hh, aktuelleMinute: mm, jetzt: new Date(`${HEUTE}T${String(hh - 2).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00Z`) });
const robin = {
  todayIso: HEUTE,
  schlafSignalMoeglich: true,
  wunschStunde: 7,
  wunschMinute: 15,
  zeitzone: "Europe/Zurich",
  sleepStatus: null,
  sleepEndAt: null,
  schlafNormStunden: 6.6,
};

// ── Der echte Lauf gegen die lokale Datenbank ──────────────────────────────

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
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, healthMetrics } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { runDueProactiveWork } = await import("../lib/proactive.ts");
const { todayIsoIn } = await import("../lib/time.ts");

// Kein Netz ausser einem abgefangenen Modell — der Lauf darf nichts zustellen.
const echtesFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).includes("openrouter.ai")) {
    const body = JSON.parse(init?.body ?? "{}");
    return new Response(
      JSON.stringify({
        model: body.model,
        provider: "TestProvider",
        choices: [{ message: { content: "{}" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }
  throw new Error(`Kein Netz im Test: ${url}`);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

/**
 * Eine Zone, in der es JETZT 07:xx Uhr ist, und eine Morgenzeit hoechstens 15 Minuten
 * davor: die Morgenzeit ist vorbei, die Geduld (eine Stunde, seit dem 17.11.2026) noch
 * lange nicht. So prueft der Lauf mit der echten Uhr, ohne dass der Test an der
 * Tageszeit haengt, auch kurz vor der vollen Stunde. Etc/GMT-N heisst UTC+N.
 */
function morgenZone() {
  let versatz = (((7 - new Date().getUTCHours()) % 24) + 24) % 24;
  if (versatz > 14) versatz -= 24;
  return versatz === 0 ? "Etc/GMT" : `Etc/GMT${versatz > 0 ? "-" : "+"}${Math.abs(versatz)}`;
}
const morgenZeit = () => `07:${String(Math.max(0, new Date().getUTCMinutes() - 15)).padStart(2, "0")}`;

async function konto({ quelle, status }) {
  const id = randomUUID();
  konten.push(id);
  const zone = morgenZone();
  const heute = todayIsoIn(zone);
  await db.insert(users).values({ id, email: `morgen-${id}@test.invalid`, name: "Robin Test" });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "fussball",
    level: "amateur",
    coachIntroCompleted: true,
    timezone: zone,
    morningBriefingTime: morgenZeit(),
    // Aus: der Lauf prueft trotzdem und schreibt den Grund, aber er ruft kein
    // Modell fuer den Gruss und stellt nichts zu.
    morningBriefingEnabled: false,
    // Den Wert hat der Lauf vor einer halben Stunde schon einmal gesehen —
    // wie in der Produktion, wo er seit 08:00 unveraendert dastand.
    wakeState: { date: heute, sleepHours: 6.75, sleepStatus: status, seenAt: new Date(Date.now() - 30 * 60_000).toISOString() },
    lastBackgroundCheckAt: new Date(),
  });
  await db.insert(healthMetrics).values({ userId: id, date: heute, source: quelle, sleepHours: 6.75, sleepStatus: status });
  return { id, zone };
}


// Alle top-level awaits (Importe, Netz-Faenger, after) stehen VOR dem ersten
// test(): sonst laufen die reinen Tests schon, waehrend das Modul noch wartet,
// die Wurzel gilt als fertig, und ein spaeter registriertes after() laeuft
// sofort — es stellte das echte fetch wieder her und loeschte keine Konten.

// ── Die reinen Regeln ──────────────────────────────────────────────────────

test("Von Hand genannter Schlaf: fertig, und der Athlet ist wach", async (t) => {
  await t.test("der Produktionsfall vom 01.10.: 6.75 h genannt, seit 08:00 gesehen — um 08:10 geht die Nachricht", () => {
    const vorher = { date: HEUTE, sleepHours: 6.75, sleepStatus: null, seenAt: `${HEUTE}T06:00:29Z` };
    const r = pruefeAufwachen({ ...robin, ...um(8, 10), sleepHours: 6.75, vorher, schlafVonHand: true });
    assert.equal(r.bereit, true, r.grund);
    assert.match(r.grund, /selbst genannt/);
    assert.equal(r.vorbehalt, undefined, "seine eigene Angabe braucht keinen Vorbehalt");
  });

  await t.test("derselbe Stand OHNE die Herkunft wartet — seit dem 17.11.2026 hoechstens eine Stunde", () => {
    // Bis zum 17.11. wartete dieser Stand bis zur Notbremse um 11:00 (Lauf um 10:00 in der
    // Produktion, wortgleich mit diesem Grund). Seither gilt «puenktlich vor vollstaendig»:
    // eine Stunde nach der Morgenzeit (07:15) geht der Gruss, ohne Nachtende mit Vorbehalt.
    const vorher = { date: HEUTE, sleepHours: 6.75, sleepStatus: null, seenAt: `${HEUTE}T06:00:29Z` };
    const r = pruefeAufwachen({ ...robin, ...um(8, 14), sleepHours: 6.75, vorher });
    assert.equal(r.bereit, false);
    assert.match(r.grund, /kein Nachtende/);
    const geduld = pruefeAufwachen({ ...robin, ...um(8, 15), sleepHours: 6.75, vorher });
    assert.equal(geduld.bereit, true, "um 08:15, nicht erst um 11:00");
    assert.ok(geduld.vorbehalt, "ohne Nachtende nennt der Gruss die Zahl nicht als Tatsache");
  });

  await t.test("beim ERSTEN Sehen kein 'waechst noch' — eine genannte Zahl waechst nicht", () => {
    const r = pruefeAufwachen({ ...robin, ...um(8, 0), sleepHours: 6.75, vorher: null, schlafVonHand: true });
    assert.equal(r.bereit, true, r.grund);
    assert.equal(r.neuerZustand?.sleepHours, 6.75, "der Zustand wird trotzdem fortgeschrieben");
  });

  await t.test("eine kurze genannte Nacht ist eine kurze Nacht, kein Teil-Scan", () => {
    const r = pruefeAufwachen({ ...robin, ...um(8, 0), sleepHours: 3.5, vorher: null, schlafVonHand: true });
    assert.equal(r.bereit, true, r.grund);
    assert.equal(r.vorbehalt, undefined);
  });

  await t.test("vor der eingestellten Morgenzeit bleibt es still", () => {
    const r = pruefeAufwachen({ ...robin, ...um(6, 40), sleepHours: 6.75, vorher: null, schlafVonHand: true });
    assert.equal(r.bereit, false);
    assert.match(r.grund, /eingestellten Zeit \(07:15\)/);
  });

  await t.test("nach dem Morgenfenster bleibt es still", () => {
    const r = pruefeAufwachen({ ...robin, ...um(13, 30), sleepHours: 6.75, vorher: null, schlafVonHand: true });
    assert.equal(r.bereit, false);
    assert.equal(r.fensterZu, true);
  });

  await t.test("ein Morgen-Check ohne Schlafzahl sagt nichts ueber die Nacht", () => {
    const r = pruefeAufwachen({ ...robin, ...um(8, 0), sleepHours: null, vorher: null, schlafVonHand: true });
    assert.equal(r.bereit, false);
    assert.match(r.grund, /Noch kein Schlafwert/);
  });

  await t.test("ohne Morgenzeit: Fruehstart ab 04 Uhr, auch wenn die Zahl unter der Norm liegt", () => {
    // 5.2 h bei einer Norm von 9 h waere als Geraetewert ein Teil-Scan-Verdacht
    // (unter 60 % der Norm) — genannt ist es seine Nacht.
    const basis = { ...robin, wunschStunde: null, wunschMinute: 0, schlafNormStunden: 9 };
    const r = pruefeAufwachen({ ...basis, ...um(5, 30), sleepHours: 5.2, vorher: null, schlafVonHand: true });
    assert.equal(r.bereit, true, r.grund);
    assert.match(r.grund, /von Hand genannt/);
    const nachts = pruefeAufwachen({ ...basis, ...um(3, 30), sleepHours: 5.2, vorher: null, schlafVonHand: true });
    assert.equal(nachts.bereit, false, "vor der Nachtschutz-Grenze nie");
  });

  await t.test("ein Geraetewert ohne Nachtende wartet weiterhin (Garmin-Teilwert, 10.08.)", () => {
    const vorher = { date: HEUTE, sleepHours: 3.2, sleepStatus: "enhanced_confirmed", seenAt: `${HEUTE}T05:00:00Z` };
    const r = pruefeAufwachen({ ...robin, ...um(8, 10), sleepHours: 3.2, sleepStatus: "enhanced_confirmed", vorher, schlafVonHand: false });
    assert.equal(r.bereit, false);
  });
});

// ── Gegen die Datenbank ────────────────────────────────────────────────────

test("Proaktiver Lauf: die Herkunft 'Manuell' kommt bei der Aufwach-Pruefung an", async (t) => {
  await t.test("vom Athleten genannt (Quelle Manuell): bereit", async () => {
    const { id, zone } = await konto({ quelle: "Manuell", status: null });
    const out = await runDueProactiveWork(id);
    assert.match(out.briefingGrund, /selbst genannt/, `Zone ${zone}: ${out.briefingGrund}`);
  });

  await t.test("derselbe Wert vom Geraet ohne Nachtende: wartet", async () => {
    const { id, zone } = await konto({ quelle: "Garmin", status: "enhanced_confirmed" });
    const out = await runDueProactiveWork(id);
    assert.match(out.briefingGrund, /kein Nachtende/, `Zone ${zone}: ${out.briefingGrund}`);
  });
});
