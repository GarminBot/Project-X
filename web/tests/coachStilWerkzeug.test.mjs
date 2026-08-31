// Phase 3: den Stil im Gespraech umstellen.
//
// "Fass dich kuerzer" soll wirken, ohne dass der Athlet eine Seite aufsuchen
// muss. Geprueft wird der echte Werkzeug-Pfad gegen die lokale Datenbank —
// nicht nur, DASS die Felder im Schema stehen, sondern dass ein Aufruf sie
// wirklich schreibt und ein Unfug-Wert sprechend abgelehnt wird.
//
// Die wichtigste Zusage steht unten und ist eine NEGATIVE: eine Stilaenderung
// darf KEINE Neuplanung ausloesen. Ein Plan-Neuaufbau kostet ~0.12 $ und
// zwei Wochen Trainingsinhalt — beides fuer jemanden, der nur kuerzere
// Antworten wollte, waere absurd.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// ── LOKALE DATENBANK, UND ZWAR NACHWEISLICH ────────────────────────────────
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

const { db } = await import("../db/index.ts");
const { users } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { getAthleteProfile } = await import("../lib/repo.ts");
const { executeSettingsTool, SETTINGS_TOOL } = await import("../lib/settingsTool.ts");

async function neuerNutzer() {
  const [u] = await db
    .insert(users)
    .values({ email: `stilwerkzeug-${randomUUID()}@test.local`, passwordHash: "x", name: "Werkzeugtest" })
    .returning();
  await getAthleteProfile(u.id); // legt das Profil an
  return u.id;
}

test("das Schema bietet beide Felder mit genau den erlaubten Werten", async () => {
  const { COACH_STYLES, REPLY_LENGTHS } = await import("../lib/coachStil.ts");
  const p = SETTINGS_TOOL.input_schema.properties;
  assert.deepEqual(p.coachStyle.enum, [...COACH_STYLES]);
  assert.deepEqual(p.replyLength.enum, [...REPLY_LENGTHS]);
  // ABGELEITET, nicht abgeschrieben: sonst laufen Schema und Modul
  // auseinander, sobald jemand einen Wert ergaenzt.
  const q = readFileSync(new URL("../lib/settingsTool.ts", import.meta.url), "utf8");
  assert.match(q, /enum:\s*\[\.\.\.COACH_STYLES\]/);
  assert.match(q, /enum:\s*\[\.\.\.REPLY_LENGTHS\]/);
});

test("die Beschreibung verbietet die stille Ableitung aus dem Schreibstil", () => {
  // Ausdrueckliche Entscheidung des Betreibers: dass jemand kurz schreibt,
  // heisst nicht, dass er kurz lesen will. Nur eine ausgesprochene Bitte zaehlt.
  const p = SETTINGS_TOOL.input_schema.properties;
  assert.match(p.coachStyle.description, /NIE aus seinem Schreibstil ableiten/);
  assert.match(p.replyLength.description, /nie weil er selbst kurz schreibt/);
  // Und die Ehrlichkeit ueber den Zeitpunkt: der System-Prompt steht beim
  // Aufruf schon fest.
  assert.match(p.coachStyle.description, /NAECHSTEN Nachricht/);
  assert.match(p.replyLength.description, /naechsten Nachricht/);
});

test("ein Aufruf schreibt den Stil wirklich", async () => {
  const userId = await neuerNutzer();
  try {
    const r = await executeSettingsTool(userId, {
      reasoning: "Er hat ausdruecklich um kuerzere und direktere Antworten gebeten.",
      coachStyle: "director",
      replyLength: "kurz",
    });
    assert.ok(r.length > 0, "das Werkzeug gibt einen String zurueck, keine Struktur");
    const profil = await getAthleteProfile(userId);
    assert.equal(profil.coachStyle, "director");
    assert.equal(profil.replyLength, "kurz");
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("ein unbekannter Wert wird sprechend abgelehnt statt still gespeichert", async () => {
  const userId = await neuerNutzer();
  try {
    const r = await executeSettingsTool(userId, {
      reasoning: "Test",
      coachStyle: "kumpel",
      replyLength: "short",
    });
    const profil = await getAthleteProfile(userId);
    assert.equal(profil.coachStyle, "partner", "der Unfug-Wert wurde gespeichert");
    assert.equal(profil.replyLength, "mittel");
    assert.match(r, /kumpel/);
    assert.match(r, /short/);
    // Die Ablehnung muss die erlaubten Werte nennen — sonst raet das Modell
    // beim naechsten Versuch erneut.
    assert.match(r, /director/);
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("KEINE Neuplanung: eine Stilaenderung ist keine Trainingsaenderung", () => {
  // Ein Neuaufbau kostet ~0.12 $ und schreibt zwei Wochen Trainingsinhalt neu.
  // Fuer jemanden, der kuerzere Antworten wollte, waere das absurd — und es
  // waere zugleich ein Bruch der Kernzusage: der Ton beruehrt die
  // Trainingsentscheidung nicht.
  const q = readFileSync(new URL("../lib/settingsTool.ts", import.meta.url), "utf8");
  const block = q.slice(q.indexOf("if (input.coachStyle != null)"), q.indexOf("if (input.goal != null)"));
  assert.ok(block.length > 100, "der Stil-Block wurde nicht gefunden");
  assert.ok(
    !block.includes("needsReplan"),
    "eine Stilaenderung stoesst eine Neuplanung an — das ist eine Trainingsaenderung fuer einen Tonwunsch",
  );
});

test("der Werkzeug-Katalog nennt die Felder — sonst findet der Coach sie nicht", () => {
  // Die Werkzeuge werden ueber den Katalog gesucht; was dort nicht steht, ist
  // von aussen nicht von einem fehlenden Werkzeug zu unterscheiden.
  const q = readFileSync(new URL("../lib/werkzeugKatalog.ts", import.meta.url), "utf8");
  assert.match(q, /Auftreten und Antwortlänge/);
  assert.match(q, /fass dich kürzer/);
  assert.match(q, /nie aus dem Schreibstil des Athleten ableiten/);
});
