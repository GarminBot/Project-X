// Der Widerruf der Zyklus-Einwilligung loescht auch, was der Coach nach dem
// Check-in ins Gedaechtnis geschrieben hat — nicht nur health_metrics.
//
// ── WOGEGEN DIESER TEST SCHUETZT ───────────────────────────────────────────
//
// setzeZyklusEinwilligung leerte ART9_HEALTH_FELDER und den HealthKit-Tresor.
// memory_entries blieb unangetastet: "Periode bleibt seit sechs Wochen aus"
// (vom Coach ueber manage_memory festgehalten, Quelle coach-memo) stand nach
// dem Widerruf weiter im Kontext jeder Nachricht. Eine besondere Kategorie
// nach Art. 9, nur als Satz statt als Messwert.
//
// Zwei Arten von Zusagen:
//   1. REIN (lib/zyklusMemo.ts): welche Eintraege als Zyklusdaten gelten —
//      inklusive der Falle, dass "Zyklus" in diesem Projekt meist den
//      TRAININGSZYKLUS meint.
//   2. GEGEN DIE DATENBANK: nach dem Widerruf ist der Zyklus-Eintrag weg, die
//      uebrigen (Verdauung, Verletzung, Trainingszyklus) stehen noch.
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
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { istZyklusMemo } = await import("../lib/zyklusMemo.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, memoryEntries } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { setzeZyklusEinwilligung, addMemoryEntry, getMemoryEntries, MEMO_SOURCE } = await import("../lib/repo.ts");

// ── 1. Die Erkennung, rein ──────────────────────────────────────────────────

test("Zyklusdaten werden erkannt — so, wie der Coach sie nach dem Check-in schreibt", async (t) => {
  const ZYKLUS = [
    "Zyklus regelmaessig, etwa 28 Tage; letzte Periode am 20.08.",
    "Periode bleibt seit sechs Wochen aus — aerztliche Abklaerung empfohlen",
    "Starke Regelblutung an den ersten zwei Tagen, danach normal",
    "Nimmt seit Maerz die Pille, Zyklus dadurch sehr regelmaessig",
    "PMS-Beschwerden in der Woche vor der Blutung, Schlaf schlechter",
    "Berichtet unregelmässige Zyklen seit dem Trainingslager",
    "Eisprung meist um Tag 14, Lutealphase mit hoeherem Ruhepuls",
    "Menstruation seit drei Monaten ausgeblieben (Amenorrhoe-Verdacht laut Aerztin)",
    "Periodenschmerzen am ersten Tag, dann trainiert sie lockerer",
  ];
  for (const s of ZYKLUS) {
    await t.test(`erkannt: ${s.slice(0, 40)}…`, () => assert.equal(istZyklusMemo(s), true));
  }
});

test("Trainingszyklus und die anderen Check-in-Bereiche bleiben stehen", async (t) => {
  const KEIN_ZYKLUS = [
    // Der 3:1-Trainingszyklus — das haeufigste "Zyklus" in diesem Projekt.
    "Zyklus-Woche 2 von 4, naechste Deloadwoche nach 3 Zyklen",
    "Mesozyklus 1 laeuft bis KW30, dann Test",
    "Blockzyklus: Mo/Mi/Fr HIT, Athletik Di/Do",
    "Periodisierung 3:1, Trainingsperiode Aufbau bis Oktober",
    // Die beiden anderen Check-in-Bereiche (Verdauung, Verletzung/Krankheit)
    // brauchen keine Zyklus-Einwilligung — sie duerfen den Widerruf NICHT
    // mitreissen.
    "Verdauung: Voellegefuehl nach Gels im Longrun, vertraegt Riegel besser",
    "Verletzungen: Knie zwickt seit zwei Wochen, keine Krankheitstage",
    "Erkaeltung vom 12.08. bis 15.08., danach vorsichtig wieder eingestiegen",
    // Alltagssprache mit den gefaehrlichen Teilwoertern.
    "In der Regel laeuft sie morgens vor der Arbeit",
    "Ziel: Halbmarathon unter 1:45, Saisonhoehepunkt im Oktober",
    "",
  ];
  for (const s of KEIN_ZYKLUS) {
    await t.test(`bleibt: ${s.slice(0, 40) || "(leer)"}`, () => assert.equal(istZyklusMemo(s), false));
  }
});

// ── 2. Gegen die Datenbank ─────────────────────────────────────────────────

async function konto() {
  const [u] = await db
    .insert(users)
    .values({ email: `zyklusmemo-${randomUUID()}@example.invalid`, name: "Memo" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", sex: "w" });
  return u.id;
}
const weg = (userId) => db.delete(users).where(eq(users.id, userId));

test("nach dem Widerruf ist der Zyklus-Eintrag weg — die uebrigen stehen noch", async () => {
  const userId = await konto();
  try {
    await setzeZyklusEinwilligung(userId, true);
    // Vier Eintraege, wie sie nach einem Check-in und im Alltag entstehen —
    // ueber verschiedene Quellen, weil Art. 9 am Inhalt haengt, nicht an der
    // Quelle.
    await addMemoryEntry(userId, "Periode bleibt seit sechs Wochen aus — aerztliche Abklaerung empfohlen", MEMO_SOURCE);
    await addMemoryEntry(userId, "Verdauung: Voellegefuehl nach Gels im Longrun", MEMO_SOURCE);
    await addMemoryEntry(userId, "Zyklus-Woche 2 von 4, naechste Deloadwoche nach 3 Zyklen", "chat");
    await addMemoryEntry(userId, "Meine Periodisierung: 3:1, Aufbau bis Oktober", "manual");
    const vorher = await getMemoryEntries(userId);
    assert.equal(vorher.length, 4, "das Fixture ist nicht angekommen — der Test misst nichts");

    await setzeZyklusEinwilligung(userId, false);

    const nachher = await getMemoryEntries(userId);
    const texte = nachher.map((e) => e.content);
    assert.equal(nachher.length, 3, `erwartet 3 verbleibende Eintraege, sind ${nachher.length}: ${JSON.stringify(texte)}`);
    assert.ok(!texte.some((c) => c.includes("Periode bleibt")), "der Zyklus-Eintrag hat den Widerruf ueberlebt");
    assert.ok(texte.some((c) => c.startsWith("Verdauung")), "der Verdauungs-Eintrag wurde mitgerissen");
    assert.ok(texte.some((c) => c.startsWith("Zyklus-Woche")), "der Trainingszyklus-Eintrag wurde mitgerissen");
    assert.ok(texte.some((c) => c.startsWith("Meine Periodisierung")), "der manuelle Periodisierungs-Eintrag wurde mitgerissen");
  } finally {
    await weg(userId);
  }
});

test("ein Widerruf ohne Zyklus-Eintraege laesst das Gedaechtnis unberuehrt (Regression)", async () => {
  const userId = await konto();
  try {
    await setzeZyklusEinwilligung(userId, true);
    await addMemoryEntry(userId, "Vertraegt keine Gels, nimmt Riegel", "manual");
    await setzeZyklusEinwilligung(userId, false);
    const nachher = await getMemoryEntries(userId);
    assert.equal(nachher.length, 1);
  } finally {
    await weg(userId);
  }
});

// ── 3. Verdrahtung ─────────────────────────────────────────────────────────

test("der Loeschpfad raeumt das Gedaechtnis VOR dem Entfernen der Einwilligung", () => {
  // Dieselbe Reihenfolge wie bei den Messwerten: erst die Daten, dann die
  // Einwilligung — sonst gibt es ein Fenster, in dem Art.-9-Saetze ohne
  // Einwilligung in der Datenbank stehen.
  const repo = readFileSync(new URL("../lib/repo.ts", import.meta.url), "utf8");
  const fn = repo.slice(repo.indexOf("export async function setzeZyklusEinwilligung"));
  const koerper = fn.slice(0, fn.indexOf("\n}\n"));
  const memos = koerper.indexOf("loescheZyklusMemos(userId)");
  const einwilligung = koerper.indexOf("cycleConsentAt: null");
  assert.ok(memos >= 0, "der Widerruf loescht das Gedaechtnis nicht");
  assert.ok(einwilligung >= 0, "der Widerruf entfernt die Einwilligung nicht mehr — Test anpassen");
  assert.ok(memos < einwilligung, "das Gedaechtnis wird NACH der Einwilligung geloescht — falsche Reihenfolge");
});
