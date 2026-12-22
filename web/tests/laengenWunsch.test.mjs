// «Fass dich kürzer» wird vom Code gespeichert und ist nur eine Mitteilung ans Modell.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";


const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const { wuenschtKuerzer, merkeLaengenWunsch } = await import("../lib/laengenWunsch.ts");
const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { getAthleteProfile } = await import("../lib/repo.ts");

test("Erkannt wird der Wunsch nach kürzeren Antworten, auch in Mundart", () => {
  for (const t of [
    "Fass dich bitte in Zukunft kürzer.",
    "fass dich kurz bitte",
    "Danke. Fasse dich ab jetzt etwas knapper!",
    "fass di bitte chürzer",
    "Schreib mir bitte kürzer",
    "Kannst du in Zukunft kürzere Nachrichten schicken?",
    "deine Antworten sind mir viel zu lang",
  ]) assert.equal(wuenschtKuerzer(t), true, t);
});

test("Kürzeres Training, ein einzelnes Mal und das Gegenteil sind kein Wunsch", () => {
  for (const t of [
    "Kannst du das Training heute kürzer machen?",
    "Schreib mir kürzere Intervalle rein",
    "Fass dich heute kurz",
    "Fass dich nicht so kurz, ich will das Warum wissen",
    "Die Einheiten sind mir zu lang",
    "Ich fasse mich kurz: Knie tut weh",
    "Fass mir die Woche kurz zusammen",
    "Mach die Pausen kürzer",
  ]) assert.equal(wuenschtKuerzer(t), false, t);
});

test("Gespeichert wird die Einstellung, sonst bleibt das Profil unberührt", { skip: !LOKAL }, async () => {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `kurz-${id}@test.invalid`, name: "Kurz" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  try {
    const vorher = await getAthleteProfile(id);
    assert.equal(await merkeLaengenWunsch(id, "Mach das Training kürzer"), false);
    assert.equal((await getAthleteProfile(id)).replyLength, vorher.replyLength);
    assert.equal(await merkeLaengenWunsch(id, "Fass dich bitte in Zukunft kürzer."), true);
    const nachher = await getAthleteProfile(id);
    assert.equal(nachher.replyLength, "kurz");
    assert.equal(nachher.level, vorher.level);
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});

test("Beide Chat-Wege merken ihn, bevor sie das Profil laden", () => {
  for (const [datei, aufruf] of [
    ["../lib/chatbot.ts", "await merkeLaengenWunsch(userId, userText);"],
    ["../app/api/coach/route.ts", "await merkeLaengenWunsch(user.sub, lastUserMessage.content);"],
  ]) {
    const s = readFileSync(new URL(datei, import.meta.url), "utf8");
    const a = s.indexOf(aufruf);
    assert.ok(a > 0, datei);
    assert.ok(a < s.indexOf("const [profile, activities, healthDays"), `${datei}: vor dem Laden`);
  }
});
