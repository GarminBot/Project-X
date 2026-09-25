// Die Kurzbefehle ueber den echten Weg: askCoach → Schnellantwort → Datenbank.
//
// tests/schnellAntwort.test.mjs prueft die Texte rein. Hier geht es um das,
// was lib/chatbot.ts danach TUT: den Verlauf speichern (der Web-Chat zeigt
// denselben Wortwechsel), das Referenzmass loeschen (/kalibrieren) und sich
// das Essplan-Angebot merken — und darum, dass dafuer nie ein Modell laeuft.
// Das Netz ist gesperrt: jeder Aufruf nach draussen liesse den Test scheitern.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, plannedWorkouts, coachMessages } = await import("../db/schema.ts");
const { eq, asc } = await import("drizzle-orm");
const { askCoach } = await import("../lib/chatbot.ts");
const { todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");

const echtesFetch = globalThis.fetch;
const netzAufrufe = [];
globalThis.fetch = async (url) => {
  netzAufrufe.push(String(url));
  throw new Error(`Netz ist in diesem Test gesperrt: ${url}`);
};

const HEUTE = todayIsoZurich();
const MORGEN = shiftIsoDate(HEUTE, 1);

const [u] = await db
  .insert(users)
  .values({ email: `kurzbefehle-${Date.now()}@example.invalid`, name: "Kurzbefehle" })
  .returning({ id: users.id });
const USER = u.id;
await db.insert(athleteProfiles).values({
  userId: USER,
  sport: "laufsport",
  level: "amateur",
  coachIntroCompleted: true,
  memberSince: new Date("2026-08-03T00:00:00Z"),
  indexFingerCm: 8.5,
});
await db.insert(plannedWorkouts).values([
  { userId: USER, date: HEUTE, day: weekdayShortZurich(HEUTE), title: "Schwelle 3x10", detail: "3x10 Min an der Schwelle.", status: "heute", sessionTyp: "schwelle", durationMin: 60 },
  { userId: USER, date: MORGEN, day: weekdayShortZurich(MORGEN), title: "Longrun Zone 1-2", detail: "Ruhig.", status: "geplant", sessionTyp: "z1z2", durationMin: 90 },
]);

after(async () => {
  globalThis.fetch = echtesFetch;
  await db.delete(users).where(eq(users.id, USER));
});

const verlauf = async () =>
  (await db.select({ role: coachMessages.role, content: coachMessages.content }).from(coachMessages).where(eq(coachMessages.userId, USER)).orderBy(asc(coachMessages.createdAt)));
const profil = async () => (await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, USER)))[0];

test("/heute und /woche: der Plan aus der Datenbank, im Verlauf gespeichert, ohne einen Netzaufruf", async () => {
  const heute = await askCoach(USER, "/heute");
  assert.match(heute, /^\*\*Heute, /);
  assert.match(heute, /\*\*Schwelle 3x10\*\*\n60 Min\n3x10 Min an der Schwelle\./);
  const woche = await askCoach(USER, "/woche");
  assert.match(woche, /Schwelle 3x10 · 60 Min/);
  assert.match(woche, /Longrun Zone 1-2 · 90 Min, Grundlage/);
  const v = await verlauf();
  assert.deepEqual(
    v.map((m) => [m.role, m.content.split("\n")[0]]),
    [
      ["user", "/heute"],
      ["assistant", heute.split("\n")[0]],
      ["user", "/woche"],
      ["assistant", "**Deine nächsten 7 Tage**"],
    ],
    "der Web-Chat zeigt denselben Wortwechsel",
  );
  assert.deepEqual(netzAufrufe, [], "ein Kurzbefehl braucht kein Modell");
});

test("/kalibrieren loescht das Referenzmass — jetzt ueber denselben Weg wie jeder Befehl", async () => {
  assert.equal((await profil()).indexFingerCm, 8.5);
  const a = await askCoach(USER, "/kalibrieren");
  assert.match(a, /Referenzmass zurückgesetzt/);
  assert.equal((await profil()).indexFingerCm, null);
  assert.deepEqual(netzAufrufe, []);
});

test("/essplan, nie gefragt: das Angebot — und der Coach liest danach «angeboten am heute»", async () => {
  assert.equal((await profil()).essplanSpur, null);
  const a = await askCoach(USER, "/essplan");
  assert.match(a, /Neu: dein Ernährungsplan für die Woche/);
  assert.match(a, /\[\[antworten: Ja, montags/, "die Knoepfe gehen mit; Telegram schreibt sie beim Senden aus");
  assert.equal((await profil()).essplanSpur?.angebotAm, HEUTE);
  assert.deepEqual(netzAufrufe, []);
});
