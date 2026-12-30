// Der Uhr-Push, der nach WATCH_PUSH_MAX_VERSUCHE aufgegeben wird, meldet sich
// beim Athleten — mit den Daten des Trainings (lib/uhr/pushAufgegeben.ts).
//
// Der Text rein; dann der echte Pfad ueber lib/garminWorkouts.ts gegen die
// lokale Datenbank, mit einer Sitzung, die nicht wiederherstellbar ist
// (globalThis.__garminSitzung, tests/hook.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

process.env.APP_URL = "https://sniixx.com";
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
delete process.env.RESEND_API_KEY;
delete process.env.TELEGRAM_BOT_TOKEN;

const { pushAufgegebenText, strukturZeilen } = await import("../lib/uhr/pushAufgegeben.ts");

const PLAN = {
  sport: "running",
  steps: [
    { kind: "single", stepType: "warmup", durationMinutes: 10, target: { type: "heart_rate", min: 120, max: 140 } },
    {
      kind: "repeat",
      iterations: 6,
      description: "Hauptsatz",
      steps: [
        { kind: "single", stepType: "interval", durationMinutes: 3, description: "3 Min schnell", target: { type: "pace", min: 4, max: 4.3 } },
        { kind: "single", stepType: "recovery", durationMinutes: 2 },
      ],
    },
    { kind: "single", stepType: "cooldown", distanceMeters: 1500 },
  ],
};

test("Schrittfolge als Liste: Name oder Schrittart, Dauer/Distanz, Ziel, Wiederholung", () => {
  assert.deepEqual(strukturZeilen(PLAN), [
    "Aufwärmen: 10 Min @ 120–140 bpm",
    "6× Hauptsatz {",
    "   3 Min schnell: 3 Min @ 4–4.3 min/km",
    "   Erholung: 2 Min",
    "}",
    "Auslaufen: 1.5 km",
  ]);
  // Das Modell schreibt den Namen oft in `uebung` und die Ausfuehrung in `hinweis` (lib/uhr/schrittText.ts).
  assert.deepEqual(
    strukturZeilen({ sport: "cycling", steps: [{ kind: "single", stepType: "interval", durationMinutes: 5, uebung: "Kadenz-Block", hinweis: "95-105 U/min", target: { type: "power", min: 150, max: 180 } }] }),
    ["Kadenz-Block: 5 Min @ 150–180 W — 95-105 U/min"],
  );
  assert.deepEqual(strukturZeilen(null), []);
});

test("der Text traegt Titel, Tag, Slot, Dauer, Beschreibung, Schritte, Grund und den Weg zurueck", () => {
  const t = pushAufgegebenText(
    {
      title: "Intervalle 6×3 Min",
      date: "2026-09-26",
      slot: "pm",
      startTime: "18:30",
      durationMin: 55,
      detail: "Sechs schnelle Dreier auf der flachen Runde, Trabpausen.",
      watchPlan: PLAN,
      watchPushError: "Garmin-Sitzung nicht wiederherstellbar: kein Refresh-Token — bitte auf /verbindungen neu verbinden.",
    },
    5,
    "https://sniixx.com/plan",
  );
  assert.match(t, /^⚠️ Ich habe es 5-mal versucht, aber \*\*Intervalle 6×3 Min\*\* kommt nicht auf deine Uhr\./);
  assert.match(t, /Samstag, 26\.09\.2026, abends, 18:30 Uhr\*\*, 55 Min/);
  assert.match(t, /Sechs schnelle Dreier/);
  assert.match(t, /• 6× Hauptsatz \{/);
  assert.match(t, /kein Refresh-Token/);
  assert.match(t, /https:\/\/sniixx\.com\/plan/);
  assert.match(t, /verbinde Garmin unter \/verbindungen neu/);
  // Ohne Slot, Uhrzeit, Dauer, Struktur: keine leeren Klammern, kein "undefined".
  const knapp = pushAufgegebenText({ title: "Lockerer Lauf", date: "2026-09-27", slot: "ganztags", detail: "" }, 5, "https://x/plan");
  assert.match(knapp, /Sonntag, 27\.09\.2026\*\*:/);
  assert.ok(!/undefined|null/.test(knapp), knapp);
  assert.ok(!/Die Schritte/.test(knapp));
});

// ── Der echte Pfad ──────────────────────────────────────────────────────────

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, connections, plannedWorkouts, users, coachMessages, sentNotifications } = await import("../db/schema.ts");
const { WATCH_PUSH_MAX_VERSUCHE } = await import("../lib/repo.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
const gw = await import("../lib/garminWorkouts.ts");

test("nach dem letzten erlaubten Versuch steht die Einheit mit ihren Daten im Chat — genau einmal", async () => {
  const [u] = await db
    .insert(users)
    .values({ email: `aufgegeben-${Date.now()}@example.invalid`, name: "Uhrtest" })
    .returning({ id: users.id });
  const userId = u.id;
  try {
    await db.insert(athleteProfiles).values({ userId, coachIntroCompleted: true });
    // Garmin verbunden — ohne Verbindung gibt es keinen Push (ohneGarminVerbindung).
    await db.insert(connections).values({ userId, provider: "garmin", accessTokenEnc: "test-zugang" });
    const datum = shiftIsoDate(todayIsoZurich(), 2);
    const [w] = await db
      .insert(plannedWorkouts)
      .values({ userId, date: datum, day: "Mi", slot: "am", title: "Intervalle 6×3", detail: "Sechs Dreier.", durationMin: 50, watchEligible: true, watchPlan: PLAN, watchStatus: "pending_approval" })
      .returning();
    globalThis.__garminSitzung = async () => ({ error: "Garmin-Sitzung abgelaufen — bitte auf /verbindungen neu verbinden." });

    const push = () =>
      gw.pushWorkoutToWatch(userId, { id: w.id, title: w.title, detail: w.detail, date: w.date, watchEligible: true, watchPlan: w.watchPlan });
    const chat = () => db.select().from(coachMessages).where(eq(coachMessages.userId, userId));

    for (let i = 1; i < WATCH_PUSH_MAX_VERSUCHE; i++) {
      const r = await push();
      assert.equal(r.ok, false);
      assert.equal((await chat()).length, 0, `nach Versuch ${i} darf noch keine Meldung stehen`);
    }
    const letzter = await push();
    assert.equal(letzter.ok, false);
    const [zeile] = await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.id, w.id));
    assert.equal(zeile.watchPushAttempts, WATCH_PUSH_MAX_VERSUCHE);
    assert.equal(zeile.watchStatus, "push_failed");

    const nachrichten = await chat();
    assert.equal(nachrichten.length, 1, "nach dem letzten Versuch fehlt die Meldung");
    assert.match(nachrichten[0].content, new RegExp(`${WATCH_PUSH_MAX_VERSUCHE}-mal versucht`));
    assert.match(nachrichten[0].content, /Intervalle 6×3/);
    assert.match(nachrichten[0].content, /morgens/);
    assert.match(nachrichten[0].content, /Sechs Dreier/);
    assert.match(nachrichten[0].content, /6× Hauptsatz/);
    assert.match(nachrichten[0].content, /Sitzung abgelaufen/);

    // Ein weiterer manueller Versuch (Zaehler 6): keine zweite Meldung.
    await push();
    assert.equal((await chat()).length, 1, "jeder weitere Fehlversuch schrieb eine neue Meldung");
    const belege = await db.select().from(sentNotifications).where(eq(sentNotifications.userId, userId));
    assert.equal(belege.length, 1);
    assert.equal(belege[0].kind, "uhr-push-aufgegeben");
  } finally {
    delete globalThis.__garminSitzung;
    await db.delete(users).where(eq(users.id, userId));
  }
});
