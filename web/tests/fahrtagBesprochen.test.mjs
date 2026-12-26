// Hat er vom Fahrtag schon selbst erzaehlt, stellt der Code seine Frage zwei Tage vorher nicht mehr
// (lib/engines/fahrtagBesprochen.ts, lib/fahrtagFragePflege.ts; R-111 und R-141). Alle Saetze sind erfunden.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const mitDb = { skip: !LOKAL };
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { fahrtagBesprochen } = await import("../lib/engines/fahrtagBesprochen.ts");
const { shiftIsoDate, wochenMontag, weekdayShortZurich, zurichDayKey } = await import("../lib/time.ts");

// Samstag, 26. Dezember; der Fahrtag ist am Montag.
const MONTAG = "2026-12-28";
const er = (content, createdAt = "2026-12-26T09:00:00Z") => ({ role: "user", content, createdAt });

test("er hat den Tag und das Fahren im selben Satz genannt: dann ist es besprochen", () => {
  for (const satz of [
    "Am Montag ist der erste Fahrtag, morgen fahren wir los.",
    "Übermorgen gehts auf die Strecke, freu mich!",
    "Am 28.12. fahre ich Motocross",
    "Der Fahrtag am 28. Dezember steht",
    "Montag Morgen MX in Italien",
    "Was mache ich heute noch? Montag ist Fahrtag.",
  ]) {
    assert.equal(fahrtagBesprochen([er(satz)], MONTAG), true, satz);
  }
  assert.equal(fahrtagBesprochen([er("Übermorgen Fahrtag!", "2026-12-25T23:30:00Z")], MONTAG), true, "um 00:30 in Zürich ist schon Samstag");
});

test("anderer Tag, andere Sache, unsicher, abgesagt oder vorbei: die Frage bleibt", () => {
  for (const satz of [
    "Am Dienstag ist Fahrtag",
    "Morgen gehts auf die Strecke",
    "Am Montag habe ich frei.",
    "Am Montag habe ich frei. Den Fahrtag machen wir später.",
    "Der Fahrtag am Montag fällt aus",
    "Der Fahrtag am Montag ist abgesagt",
    "Am Montag wird es nichts mit dem Fahrtag",
    "Klappt der Fahrtag am Montag, wenn es regnet?",
    "Ob der Fahrtag am Montag stattfindet, sehe ich morgen",
    "Vielleicht am Montag Motocross",
    "Am Montag war der Fahrtag super",
    "Am Montag Fahrtag. Das Motorrad ist aber noch kaputt.",
    "Fahrtag am 28.1.",
  ]) {
    assert.equal(fahrtagBesprochen([er(satz)], MONTAG), false, satz);
  }
  assert.equal(fahrtagBesprochen([{ ...er("Am Montag ist Fahrtag"), role: "assistant" }], MONTAG), false, "der Coach selbst zählt nicht");
  assert.equal(fahrtagBesprochen([], MONTAG), false);
  assert.equal(fahrtagBesprochen([er("Ok"), er("Am Montag Fahrtag, bin bereit")], MONTAG), true, "eine von mehreren reicht");
});

test("Verdrahtung: zuletzt vor dem Versand, mit dem Verlauf der letzten Tage", () => {
  const pflege = readFileSync(new URL("../lib/fahrtagFragePflege.ts", import.meta.url), "utf8");
  const stellen = ["await darfProaktiv(", "fahrtagBesprochen(await getCoachMessages(userId, FAHRTAG_FRAGE_TAGE_VORHER + 1, 80), fahrtag.date)", "await meldeAthleten("].map((s) => pflege.indexOf(s));
  assert.ok(stellen.every((x) => x > 0) && stellen[0] < stellen[1] && stellen[1] < stellen[2], stellen.join(", "));
});

// ── Gegen die lokale Datenbank ──────────────────────────────────────────────

const { db } = await import("../db/index.ts");
const { users, coachMessages, plannedWorkouts } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const { pflegeFahrtagFrage } = await import("../lib/fahrtagFragePflege.ts");

const konten = [];
after(async () => {
  if (LOKAL) for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

/** Ein MX-Konto mit einem Fahrtag in zwei Tagen; `satz` hat er heute Vormittag geschrieben. `dazu`: weitere Fahrtage, in Tagen ab heute. */
async function frage(satz, { dazu = [], profil = {} } = {}) {
  const id = randomUUID();
  konten.push(id);
  const heute = zurichDayKey(new Date());
  await db.insert(users).values({ id, email: `fahrtag-${id}@test.invalid`, name: "Fahrtag" });
  await repo.getAthleteProfile(id);
  await repo.updateAthleteProfile(id, { sport: "mx", level: "amateur", ...profil });
  for (const n of [2, ...dazu]) {
    await db.insert(plannedWorkouts).values({ userId: id, date: shiftIsoDate(heute, n), day: weekdayShortZurich(shiftIsoDate(heute, n)), title: "Motocross Moto-Serie", detail: "3x15 Min", status: "geplant", durationMin: 120, sessionTyp: "hit" });
  }
  if (satz) await db.insert(coachMessages).values({ userId: id, role: "user", content: satz, createdAt: new Date(`${heute}T08:00:00Z`) });
  const was = await pflegeFahrtagFrage(id, await repo.getAthleteProfile(id), { jetztMs: Date.parse(`${heute}T11:00:00Z`) });
  const texte = (await repo.getCoachMessages(id)).filter((m) => m.role === "assistant").map((m) => m.content);
  return { was, texte };
}

test("ohne ein Wort von ihm fragt der Code, nach seiner Nachricht nicht mehr", mitDb, async () => {
  const still = await frage(null);
  assert.match(still.was, /gestellt/);
  assert.equal(still.texte.length, 1);
  assert.match(still.texte[0], /Klappt es mit Strecke, Wetter, Motorrad und Transport\?/);

  const erzaehlt = await frage("Übermorgen ist der erste Fahrtag, morgen fahren wir los.");
  assert.match(erzaehlt.was, /entfaellt: schon besprochen/);
  assert.deepEqual(erzaehlt.texte, []);

  const unsicher = await frage("Übermorgen Fahrtag, falls das Wetter mitmacht.");
  assert.equal(unsicher.texte.length, 1, "unsicher heisst: die Frage bleibt");
});

test("mitten in einem Block fragt der Code nicht, vor dem ersten Tag nennt er die weiteren", mitDb, async () => {
  const heute = zurichDayKey(new Date());
  const mitten = await frage(null, { dazu: [1] });
  assert.equal(mitten.was, null);
  assert.deepEqual(mitten.texte, []);

  const amAnfang = await frage(null, { dazu: [3] });
  assert.equal(amAnfang.texte.length, 1);
  assert.match(amAnfang.texte[0], /, danach noch .+ Klappt es am ersten Tag/);

  const abgesagt = { datum: shiftIsoDate(heute, 1), sport: "mx", moeglich: false, grund: null, am: new Date().toISOString(), quelle: "frage" };
  const nachAbsage = await frage(null, { dazu: [1], profil: { verfuegbarkeit: [abgesagt] } });
  assert.equal(nachAbsage.texte.length, 1, "der erste Tag ist abgesagt: nach dem zweiten wird gefragt");

  // Seit ueber einer Woche jeden zweiten Tag: die Zeilen vor heute zaehlen mit.
  const seitLangem = await frage(null, { dazu: [0, -2, -4, -6] });
  const montag = wochenMontag(shiftIsoDate(heute, 2));
  assert.equal(seitLangem.texte.length, heute < montag ? 1 : 0, "nur am ersten Fahrtag der Kalenderwoche");
});
