/**
 * manage_day_blocks ende-zu-ende gegen die lokale Datenbank — ueber den
 * echten Werkzeug-Pfad, wie ihn der Coach im Gespraech nimmt.
 *
 * Geprueft wird die Kette, die der Anlass verlangt: der Athlet sagt "heute
 * bis 17 Uhr Arbeit, um 18:30 ein Termin, und jeden Werktag bis 17" — danach
 * muss es (1) in der Tabelle stehen, (2) fuer den Tag richtig aufgeloest
 * sein, (3) im Coach-Kontext (ladeKalenderFuerKontext) auftauchen, auch OHNE
 * einen verbundenen Kalender, und (4) sich ueber Ausnahme, Aenderung und
 * Loeschen wieder zuruecknehmen lassen.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test schreibt Testkonten — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, tagesbloecke } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { executeDayBlockTool } = await import("../lib/tagesblockTool.ts");
const { getTagesbloeckeAufgeloest, getTagesbloecke } = await import("../lib/repo.ts");
const { ladeKalenderFuerKontext } = await import("../lib/calendar/kontext.ts");
const { todayIsoIn, shiftIsoDate } = await import("../lib/time.ts");

async function testkonto() {
  const email = `tagesblock-${randomUUID()}@example.invalid`;
  const [u] = await db.insert(users).values({ email, name: "Block" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  return u.id;
}

const heute = todayIsoIn("Europe/Zurich");
const morgen = shiftIsoDate(heute, 1);
const idAus = (text) => /\[id ([0-9a-f-]{36})\]/.exec(text)?.[1] ?? null;

test("add einmalig: Termin heute 18:30-20:00 landet in der Tabelle und im Kontext", async () => {
  const userId = await testkonto();
  try {
    const antwort = await executeDayBlockTool(userId, {
      action: "add",
      title: "Termin",
      date: heute,
      startTime: "18:30",
      endTime: "20:00",
    });
    assert.match(antwort, /Eingetragen/);
    assert.match(antwort, /STAND JETZT/);
    assert.match(antwort, /edit_planned_workouts/, "nennt den Weg, falls eine Einheit kollidiert");

    const heuteBloecke = await getTagesbloeckeAufgeloest(userId, heute, heute);
    assert.equal(heuteBloecke.length, 1);
    assert.equal(heuteBloecke[0].startTime, "18:30");
    assert.equal(heuteBloecke[0].wiederkehrend, false);

    // Ohne einen einzigen verbundenen Kalender muss der Kontext trotzdem
    // entstehen — sonst saehe der Coach seinen eigenen Eintrag nicht.
    const kontext = await ladeKalenderFuerKontext(userId, "Europe/Zurich");
    assert.ok(kontext, "Kontext auch ohne Kalender");
    assert.equal(kontext.gesamt, 0);
    assert.equal(kontext.eigene.length, 1);
    assert.equal(kontext.eigene[0].title, "Termin");
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("add Regel 'werktags 08:00-17:00': gilt an Werktagen, Ausnahme per skip und update+date", async () => {
  const userId = await testkonto();
  try {
    const antwort = await executeDayBlockTool(userId, {
      action: "add",
      title: "Arbeit",
      weekdays: ["werktags"],
      startTime: "8:00",
      endTime: "17:00",
    });
    assert.match(antwort, /Regel eingetragen: Arbeit, jeden Werktag, 08:00-17:00/);
    const regelId = idAus(antwort);
    assert.ok(regelId);

    // Naechster Montag muss belegt sein, naechster Samstag nicht.
    const d = new Date(`${heute}T12:00:00Z`);
    const tagBis = (wd) => {
      const x = new Date(d);
      while (x.getUTCDay() !== wd) x.setUTCDate(x.getUTCDate() + 1);
      return x.toISOString().slice(0, 10);
    };
    const montag = tagBis(1);
    const samstag = tagBis(6);
    assert.equal((await getTagesbloeckeAufgeloest(userId, montag, montag)).length, 1);
    assert.equal((await getTagesbloeckeAufgeloest(userId, samstag, samstag)).length, 0);

    // skip: am Montag entfaellt die Arbeit.
    const skip = await executeDayBlockTool(userId, { action: "skip", id: regelId, date: montag });
    assert.match(skip, /gilt die Regel nicht/);
    assert.equal((await getTagesbloeckeAufgeloest(userId, montag, montag)).length, 0);

    // update + date: am Dienstag nur bis 15 Uhr — die Regel selbst bleibt.
    const dienstag = tagBis(2);
    const upd = await executeDayBlockTool(userId, { action: "update", id: regelId, date: dienstag, endTime: "15:00" });
    assert.match(upd, /Ausnahme gesetzt/);
    const di = await getTagesbloeckeAufgeloest(userId, dienstag, dienstag);
    assert.equal(di[0].endTime, "15:00");
    assert.equal(di[0].ausnahme, true);
    const mi = tagBis(3);
    assert.equal((await getTagesbloeckeAufgeloest(userId, mi, mi))[0].endTime, "17:00", "Mittwoch unveraendert");

    // list nennt Regel und beide Ausnahmen mit id.
    const liste = await executeDayBlockTool(userId, { action: "list" });
    assert.match(liste, /Regeln:/);
    assert.match(liste, /Ausnahmen von Regeln:/);
    assert.match(liste, /entfaellt/);

    // delete der Regel nimmt die Ausnahmen mit (Cascade).
    const del = await executeDayBlockTool(userId, { action: "delete", id: regelId });
    assert.match(del, /Geloescht/);
    assert.equal((await getTagesbloecke(userId)).length, 0, "keine Waisen");
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("Ablehnungen: beides oder nichts, Ende vor Beginn, Vergangenheit, fremde id", async () => {
  const userId = await testkonto();
  const fremd = await testkonto();
  try {
    assert.match(
      await executeDayBlockTool(userId, { action: "add", title: "x", date: heute, weekdays: ["Mo"], startTime: "08:00", endTime: "09:00" }),
      /genau eines/,
    );
    assert.match(await executeDayBlockTool(userId, { action: "add", title: "x", startTime: "08:00", endTime: "09:00" }), /genau eines/);
    assert.match(
      await executeDayBlockTool(userId, { action: "add", title: "x", date: heute, startTime: "18:00", endTime: "17:00" }),
      /liegt nicht nach dem Beginn/,
    );
    assert.match(
      await executeDayBlockTool(userId, { action: "add", title: "x", date: shiftIsoDate(heute, -3), startTime: "08:00", endTime: "09:00" }),
      /Vergangenheit/,
    );
    assert.match(await executeDayBlockTool(userId, { action: "add", title: "x", date: heute }), /startTime und endTime/);
    assert.match(await executeDayBlockTool(userId, { action: "add", date: heute, startTime: "08:00", endTime: "09:00" }), /Titel/);

    // Ein Block des anderen Athleten ist unerreichbar.
    const fremdAntwort = await executeDayBlockTool(fremd, { action: "add", title: "Fremd", date: morgen, allDay: true });
    const fremdId = idAus(fremdAntwort);
    assert.ok(fremdId);
    assert.match(await executeDayBlockTool(userId, { action: "delete", id: fremdId }), /nichts geloescht/);
    assert.match(await executeDayBlockTool(userId, { action: "update", id: fremdId, title: "Meins" }), /Keine Zeitangabe mit dieser id gefunden/);
    assert.equal((await getTagesbloecke(fremd)).length, 1, "beim anderen unveraendert");
    assert.equal((await getTagesbloecke(userId)).length, 0);
  } finally {
    await db.delete(users).where(eq(users.id, userId));
    await db.delete(users).where(eq(users.id, fremd));
  }
});

test("allDay: ganztaegig belegt, keine Uhrzeiten, erscheint im Kontext als ganztaegig", async () => {
  const userId = await testkonto();
  try {
    const a = await executeDayBlockTool(userId, { action: "add", title: "Weg", date: morgen, allDay: true });
    assert.match(a, /ganztaegig Weg/);
    const rows = await db.select().from(tagesbloecke).where(eq(tagesbloecke.userId, userId));
    assert.equal(rows[0].allDay, true);
    assert.equal(rows[0].startTime, null);
    const kontext = await ladeKalenderFuerKontext(userId, "Europe/Zurich");
    assert.equal(kontext?.eigene[0].allDay, true);
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("Loeschen des Kontos laesst keine Bloecke zurueck (Cascade)", async () => {
  const userId = await testkonto();
  await executeDayBlockTool(userId, { action: "add", title: "Arbeit", weekdays: ["Mo"], startTime: "08:00", endTime: "17:00" });
  await db.delete(users).where(eq(users.id, userId));
  const rest = await db.select().from(tagesbloecke).where(eq(tagesbloecke.userId, userId));
  assert.equal(rest.length, 0);
});

// ── Nachtraege aus der Pruefung vom 02.09. ────────────────────────────────

test("update auf einer ganztaegigen Zeile mit Uhrzeiten macht sie zeitlich", async () => {
  const userId = await testkonto();
  try {
    const a = await executeDayBlockTool(userId, { action: "add", title: "Termin", date: morgen, allDay: true });
    const id = idAus(a);
    const u = await executeDayBlockTool(userId, { action: "update", id, startTime: "14:00", endTime: "16:00" });
    assert.match(u, /Geaendert: Termin/);
    const rows = await db.select().from(tagesbloecke).where(eq(tagesbloecke.userId, userId));
    assert.equal(rows[0].allDay, false, "Uhrzeiten heben ganztaegig auf");
    assert.equal(rows[0].startTime, "14:00");
    assert.equal(rows[0].endTime, "16:00");
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("Ausnahme an einem Tag ausserhalb der Regel wird abgelehnt", async () => {
  const userId = await testkonto();
  try {
    const a = await executeDayBlockTool(userId, { action: "add", title: "Arbeit", weekdays: ["werktags"], startTime: "08:00", endTime: "17:00" });
    const regelId = idAus(a);
    const d = new Date(`${heute}T12:00:00Z`);
    while (d.getUTCDay() !== 6) d.setUTCDate(d.getUTCDate() + 1);
    const samstag = d.toISOString().slice(0, 10);
    const u = await executeDayBlockTool(userId, { action: "update", id: regelId, date: samstag, startTime: "08:00", endTime: "12:00" });
    assert.match(u, /gilt am .* nicht/);
    assert.equal((await getTagesbloecke(userId)).length, 1, "keine wirkungslose Ausnahme angelegt");
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("update auf einer entfaellt-Ausnahme setzt sie neu — der Tag gilt wieder, mit den neuen Zeiten", async () => {
  const userId = await testkonto();
  try {
    const a = await executeDayBlockTool(userId, { action: "add", title: "Arbeit", weekdays: ["werktags"], startTime: "08:00", endTime: "17:00" });
    const regelId = idAus(a);
    const d = new Date(`${heute}T12:00:00Z`);
    while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
    const montag = d.toISOString().slice(0, 10);
    await executeDayBlockTool(userId, { action: "skip", id: regelId, date: montag });
    const ausnahme = (await getTagesbloecke(userId)).find((z) => z.regelId);
    assert.ok(ausnahme?.entfaellt);
    const u = await executeDayBlockTool(userId, { action: "update", id: ausnahme.id, endTime: "12:00" });
    assert.match(u, /Ausnahme gesetzt/);
    const mo = await getTagesbloeckeAufgeloest(userId, montag, montag);
    assert.equal(mo.length, 1, "der Tag gilt wieder");
    assert.equal(mo[0].endTime, "12:00");
    assert.equal(mo[0].startTime, "08:00", "Beginn von der Regel geerbt");
    assert.equal((await getTagesbloecke(userId)).filter((z) => z.regelId).length, 1, "genau eine Ausnahme fuer den Tag");
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("'Heute nicht' auf einem Regel-Tag loescht die Regel NICHT (Ausnahme statt delete)", async () => {
  const userId = await testkonto();
  try {
    const a = await executeDayBlockTool(userId, { action: "add", title: "Arbeit", weekdays: ["täglich"], startTime: "08:00", endTime: "17:00" });
    const regelId = idAus(a);
    const { setzeTagesblockAusnahme } = await import("../lib/repo.ts");
    // Dasselbe, was lib/tagesblockActions.ts bei regelId tut.
    await setzeTagesblockAusnahme(userId, regelId, heute, { entfaellt: true });
    assert.equal((await getTagesbloeckeAufgeloest(userId, heute, heute)).length, 0, "heute weg");
    assert.equal((await getTagesbloeckeAufgeloest(userId, morgen, morgen)).length, 1, "morgen gilt die Regel weiter");
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});
