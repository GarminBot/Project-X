// Das Level aendert sich nur mit der Antwort des Athleten (lib/levelRueckfrage.ts).
//
// Der Anlass (Analyse aller Konten, 15.11.2026): ein Laeufer stand seit der Einrichtung als
// Einsteiger da, mit zwoelf Jahren Training im Profil. Entscheid 17.11.2026: nie still
// umstellen, einmal nachfragen, nur mit seiner Antwort umstellen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { levelFrageFaellig, levelFrageText, levelZugestimmt, levelAbgelehnt, LEVEL_FRAGE_AB_JAHREN, LEVEL_FRAGE_ANTWORTEN } = await import("../lib/levelRueckfrage.ts");

const SETUP = new Date("2026-11-05T10:00:00Z");

test("faellig ist die Rueckfrage nur fuer Einsteiger mit mehreren Trainingsjahren nach der Einrichtung", () => {
  assert.equal(levelFrageFaellig({ level: "einsteiger", trainingAgeYears: 12, setupCompletedAt: SETUP }), true, "der Fall vom 05.11.");
  assert.equal(levelFrageFaellig({ level: "einsteiger", trainingAgeYears: LEVEL_FRAGE_AB_JAHREN, setupCompletedAt: SETUP }), true);
  assert.equal(levelFrageFaellig({ level: "einsteiger", trainingAgeYears: LEVEL_FRAGE_AB_JAHREN - 1, setupCompletedAt: SETUP }), false);
  assert.equal(levelFrageFaellig({ level: "einsteiger", trainingAgeYears: 0, setupCompletedAt: SETUP }), false, "ein echter Neuling");
  assert.equal(levelFrageFaellig({ level: "einsteiger", trainingAgeYears: null, setupCompletedAt: SETUP }), false, "nie gefragt: die Einrichtung fragt danach");
  assert.equal(levelFrageFaellig({ level: "amateur", trainingAgeYears: 12, setupCompletedAt: SETUP }), false);
  assert.equal(levelFrageFaellig({ level: "einsteiger", trainingAgeYears: 12, setupCompletedAt: null }), false, "waehrend der Einrichtung nicht");
});

test("die Rueckfrage nennt die Jahre, beide Folgen und zwei Antworten — und stellt nichts um", () => {
  const t = levelFrageText(null, 12);
  assert.match(t, /als Einsteiger eingetragen, trainierst aber seit 12 Jahren/);
  assert.match(t, /Ich stelle nichts um, bevor du antwortest/);
  assert.ok(t.endsWith(`[[antworten: ${LEVEL_FRAGE_ANTWORTEN.join("|")}]]`));
  assert.doesNotMatch(t, /ß/);
  assert.doesNotMatch(t, /Framework|R-\d|Abschnitt \d/, "keine internen Verweise");
});

test("umgestellt wird nur mit seiner Antwort", () => {
  const frage = levelFrageText(null, 12);
  // Seine eigenen Worte.
  assert.equal(levelZugestimmt(LEVEL_FRAGE_ANTWORTEN[0], frage, "amateur"), true, "der Knopf «Amateur passt besser»");
  assert.equal(levelZugestimmt(LEVEL_FRAGE_ANTWORTEN[1], frage, "amateur"), false, "«Einsteiger passt» erlaubt nie Amateur");
  assert.equal(levelZugestimmt(LEVEL_FRAGE_ANTWORTEN[1], frage, "einsteiger"), true);
  assert.equal(levelZugestimmt("ich bin kein Anfänger mehr", "", "amateur"), true);
  assert.equal(levelZugestimmt("ich bin kein Anfänger mehr", "", "einsteiger"), false);
  assert.equal(levelZugestimmt("eher fortgeschritten", "", "amateur"), true);
  assert.equal(levelZugestimmt("stell mich auf Elite", "", "elite"), true);
  assert.equal(levelZugestimmt("stell mich auf Elite", "", "amateur"), false);
  // Ja auf eine Frage, die genau diese Stufe nennt.
  assert.equal(levelZugestimmt("Ja", "Soll ich dich als Amateur führen?", "amateur"), true);
  assert.equal(levelZugestimmt("ja gerne", "Soll ich dich als Amateur führen?", "amateur"), true);
  assert.equal(levelZugestimmt("Ja", "Wie war der Lauf?", "amateur"), false, "ein Ja ohne Frage zur Stufe");
  assert.equal(levelZugestimmt("Ja, lass es so", "Soll ich dich als Amateur führen?", "amateur"), false);
  assert.equal(levelZugestimmt("Nein", "Soll ich dich als Amateur führen?", "amateur"), false);
  // Ohne Athletentext: eine ungefragte Nachricht stellt nie um.
  assert.equal(levelZugestimmt("", "Soll ich dich als Amateur führen?", "amateur"), false);
  assert.match(levelAbgelehnt("amateur"), /^Level NICHT umgestellt \(auf «amateur»\)/);
});

test("ueber den Werkzeug-Weg: ohne Antwort bleibt das Level, mit ihr gilt das neue; die Rueckfrage kommt einmal", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.RESEND_API_KEY;
  const { db } = await import("../db/index.ts");
  const { users, coachMessages } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
  const { dispatchCoachTool } = await import("../lib/coachTools.ts");
  const { pflegeLevelFrage } = await import("../lib/levelRueckfragePflege.ts");
  const [u] = await db.insert(users).values({ email: `level-${randomUUID()}@test.local`, name: "Ian Test" }).returning();
  const aufruf = (input) => ({ type: "tool_use", id: `t-${randomUUID()}`, name: "update_athlete_settings", input });
  try {
    await getAthleteProfile(u.id);
    await updateAthleteProfile(u.id, { level: "einsteiger", trainingAgeYears: 12, coachIntroCompleted: true, setupCompletedAt: SETUP });

    // Die Rueckfrage: nachts nicht, tagsueber einmal, danach nie wieder.
    const nachts = await pflegeLevelFrage(u.id, await getAthleteProfile(u.id), { jetztMs: Date.parse("2026-11-17T23:30:00Z") });
    assert.match(nachts ?? "", /wartet aufs Tagesfenster/);
    const mittag = Date.parse("2026-11-17T11:30:00Z");
    assert.match((await pflegeLevelFrage(u.id, await getAthleteProfile(u.id), { jetztMs: mittag })) ?? "", /Level-Rueckfrage gestellt: Einsteiger mit 12 Trainingsjahren/);
    assert.equal(await pflegeLevelFrage(u.id, await getAthleteProfile(u.id), { jetztMs: mittag }), null, "einmal je Konto");
    const verlauf = await db.select().from(coachMessages).where(eq(coachMessages.userId, u.id));
    assert.equal(verlauf.length, 1);
    assert.match(verlauf[0].content, /trainierst aber seit 12 Jahren/);

    // Das Modell stellt von sich aus um (kein Athletentext, oder etwas anderes): abgelehnt.
    const still = await dispatchCoachTool(u.id, aufruf({ reasoning: "12 Jahre Training", level: "amateur" }));
    assert.match(still, /Level NICHT umgestellt/);
    assert.equal((await getAthleteProfile(u.id)).level, "einsteiger");
    const daneben = await dispatchCoachTool(u.id, aufruf({ reasoning: "passt besser", level: "amateur", goal: "Halbmarathon unter 1:45" }), "Einsteiger passt");
    assert.match(daneben, /Level NICHT umgestellt/);
    const p = await getAthleteProfile(u.id);
    assert.equal(p.level, "einsteiger");
    assert.equal(p.goal, "Halbmarathon unter 1:45", "der Rest des Aufrufs gilt");

    // Mit seiner Antwort.
    const mit = await dispatchCoachTool(u.id, aufruf({ reasoning: "auf seine Antwort", level: "amateur" }), "Amateur passt besser");
    assert.doesNotMatch(mit, /NICHT umgestellt/);
    assert.equal((await getAthleteProfile(u.id)).level, "amateur");
    assert.equal(await pflegeLevelFrage(u.id, await getAthleteProfile(u.id), { jetztMs: mittag }), null, "als Amateur nie mehr faellig");
  } finally {
    await db.delete(users).where(eq(users.id, u.id));
  }
});
