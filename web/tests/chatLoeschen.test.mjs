// Phase 9.1 aus AUFTRAG-DATENBANK-ALS-ZENTRUM.md: der Coach kann den
// Chatverlauf gezielt loeschen.
//
// Bis hierhin gab es nur "Coach-Wissen loeschen & neu starten" auf /profil —
// alles oder nichts. Wer eine einzelne Unterhaltung weghaben wollte, musste
// den gesamten Verlauf samt Gedaechtnis opfern.
//
// ZWEI EIGENSCHAFTEN SIND HIER WICHTIGER ALS DIE FUNKTION SELBST:
//
// 1. Geloescht wird immer ein ganzer WORTWECHSEL (Frage samt Antworten). Die
//    Messages-API verlangt strengen Rollenwechsel; bliebe eine Antwort ohne
//    ihre Frage stehen, waere der Verlauf fuer den naechsten Aufruf eine
//    Stolperstelle — genau die Fehlerklasse aus Session 7 und 28.
// 2. Geaendert wird NIE. Ein Umschreiben waere unsichtbar, ein Loeschen ist
//    es nicht.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}

const { eq, asc } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, users, coachMessages, memoryEntries } = await import("../db/schema.ts");
const { executeMemoryTool } = await import("../lib/memoryTool.ts");
const { deleteCoachMessagesByIds } = await import("../lib/repo.ts");
const { toAlternatingMessages } = await import("../lib/conversation.ts");

async function testkonto(name = "Chat") {
  const [u] = await db
    .insert(users)
    .values({ email: `chat-${Date.now()}-${Math.floor(performance.now() * 1000)}@example.invalid`, passwordHash: "x", name })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  return u.id;
}

/** Nachrichten mit kontrollierten Zeitstempeln — sonst ist die Reihenfolge Zufall. */
async function schreibe(userId, eintraege) {
  const basis = Date.now() - eintraege.length * 60_000;
  for (let i = 0; i < eintraege.length; i++) {
    const [role, content] = eintraege[i];
    await db.insert(coachMessages).values({ userId, role, content, createdAt: new Date(basis + i * 60_000) });
  }
}

async function verlauf(userId) {
  return db
    .select({ role: coachMessages.role, content: coachMessages.content })
    .from(coachMessages)
    .where(eq(coachMessages.userId, userId))
    .orderBy(asc(coachMessages.createdAt));
}

test("Geloescht wird der ganze Wortwechsel, nie eine halbe Unterhaltung", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });

  await schreibe(userId, [
    ["user", "Wie war mein Longrun?"],
    ["assistant", "Stark gelaufen."],
    ["user", "Und die Woche?"],
    ["assistant", "Passt."],
    ["assistant", "Nachtrag zur Woche."],
    ["user", "Peinliche Frage"],
    ["assistant", "Peinliche Antwort"],
  ]);

  await t.test("der letzte Wortwechsel geht komplett weg", async () => {
    const antwort = await executeMemoryTool(userId, { action: "delete_chat", letzte: 1 });
    assert.match(antwort, /2 Nachrichten/);
    const rest = await verlauf(userId);
    assert.equal(rest.length, 5);
    assert.equal(
      rest.some((r) => r.content.startsWith("Peinlich")),
      false,
      "die Frage oder ihre Antwort steht noch da",
    );
  });

  await t.test("ein Wortwechsel mit MEHREREN Antworten geht auch ganz weg", async () => {
    await executeMemoryTool(userId, { action: "delete_chat", letzte: 1 });
    const rest = await verlauf(userId);
    assert.deepEqual(
      rest.map((r) => r.content),
      ["Wie war mein Longrun?", "Stark gelaufen."],
      "der Block 'Und die Woche?' hatte zwei Antworten und muss vollstaendig verschwinden",
    );
  });

  await t.test("was uebrig bleibt, ist ein gueltiger Dialog", async () => {
    const rest = await verlauf(userId);
    const msgs = toAlternatingMessages(rest.map((r) => ({ role: r.role, content: r.content })));
    for (let i = 1; i < msgs.length; i++) {
      assert.notEqual(msgs[i].role, msgs[i - 1].role, "zwei gleiche Rollen hintereinander");
    }
    assert.equal(msgs[0]?.role, "user");
  });
});

test("Eine proaktive Nachricht ist fuer sich loeschbar", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });

  // Morgengruss ohne vorangehende Frage — genau der Fall, der ohne eigenen
  // Block gar nicht ansprechbar waere.
  await schreibe(userId, [
    ["assistant", "Guten Morgen! Heute Shakeout."],
    ["user", "Danke"],
    ["assistant", "Gern."],
  ]);

  const antwort = await executeMemoryTool(userId, { action: "delete_chat", letzte: 2 });
  assert.match(antwort, /3 Nachrichten/);
  assert.equal((await verlauf(userId)).length, 0);
});

test("Ein Zeitraum nimmt genau seine Tage", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });

  const tag = (versatz, stunde) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + versatz);
    d.setUTCHours(stunde, 0, 0, 0);
    return d;
  };
  const iso = (versatz) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + versatz);
    return d.toISOString().slice(0, 10);
  };

  await db.insert(coachMessages).values([
    { userId, role: "user", content: "vorgestern", createdAt: tag(-2, 12) },
    { userId, role: "assistant", content: "antwort vorgestern", createdAt: tag(-2, 12) },
    { userId, role: "user", content: "gestern", createdAt: tag(-1, 12) },
    { userId, role: "assistant", content: "antwort gestern", createdAt: tag(-1, 12) },
  ]);

  await executeMemoryTool(userId, { action: "delete_chat", von: iso(-1), bis: iso(-1) });
  const rest = await verlauf(userId);
  assert.deepEqual(rest.map((r) => r.content), ["vorgestern", "antwort vorgestern"]);
});

test("Ohne klare Ansage passiert nichts", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  await schreibe(userId, [["user", "hallo"], ["assistant", "hallo zurueck"]]);

  await t.test("kein Selektor loescht nicht", async () => {
    const antwort = await executeMemoryTool(userId, { action: "delete_chat" });
    assert.match(antwort, /Sag mir, was weg soll/);
    assert.equal((await verlauf(userId)).length, 2);
  });

  await t.test("ein unlesbares Datum loescht nicht", async () => {
    const antwort = await executeMemoryTool(userId, { action: "delete_chat", von: "gestern" });
    assert.match(antwort, /konnte ich nicht als Datum lesen/);
    assert.equal((await verlauf(userId)).length, 2);
  });

  await t.test("ein Zeitraum ohne Treffer loescht nicht", async () => {
    const antwort = await executeMemoryTool(userId, { action: "delete_chat", von: "2020-01-01", bis: "2020-01-02" });
    assert.match(antwort, /nichts geloescht|nichts gelöscht/);
    assert.equal((await verlauf(userId)).length, 2);
  });
});

test("VERWEIGERUNG: fremde Nachrichten bleiben unangetastet", async (t) => {
  const meins = await testkonto("Ich");
  const fremd = await testkonto("Fremd");
  t.after(async () => {
    await db.delete(users).where(eq(users.id, meins));
    await db.delete(users).where(eq(users.id, fremd));
  });

  await schreibe(fremd, [["user", "geheim"], ["assistant", "auch geheim"]]);
  const fremdeIds = await db
    .select({ id: coachMessages.id })
    .from(coachMessages)
    .where(eq(coachMessages.userId, fremd));

  // Die ids kommen im echten Betrieb aus Modellausgabe. Eine halluzinierte
  // oder eingeschleuste id darf nicht in einen fremden Verlauf greifen.
  const weg = await deleteCoachMessagesByIds(meins, fremdeIds.map((r) => r.id));
  assert.equal(weg, 0, "es wurde etwas geloescht, das einem anderen Athleten gehoert");
  assert.equal((await verlauf(fremd)).length, 2);

  // Und das Werkzeug selbst sieht den fremden Verlauf gar nicht erst.
  const antwort = await executeMemoryTool(meins, { action: "list_chat", letzte: 10 });
  assert.equal(antwort.includes("geheim"), false);
});

test("Die zwei Speicher bleiben getrennt", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  await schreibe(userId, [["user", "ich vertrage keine Gels"], ["assistant", "gemerkt"]]);
  await executeMemoryTool(userId, { action: "add", content: "Vertraegt keine Gels" });

  await t.test("delete_chat laesst das Gedaechtnis stehen", async () => {
    await executeMemoryTool(userId, { action: "delete_chat", letzte: 5 });
    const eintraege = await db.select().from(memoryEntries).where(eq(memoryEntries.userId, userId));
    assert.equal(eintraege.length, 1);
    assert.equal((await verlauf(userId)).length, 0);
  });

  await t.test("und das Loeschen im Gedaechtnis ruehrt den Verlauf nicht an", async () => {
    await schreibe(userId, [["user", "noch da?"], ["assistant", "ja"]]);
    await executeMemoryTool(userId, { action: "delete", match: "Gels" });
    const eintraege = await db.select().from(memoryEntries).where(eq(memoryEntries.userId, userId));
    assert.equal(eintraege.length, 0);
    assert.equal((await verlauf(userId)).length, 2);
  });
});
