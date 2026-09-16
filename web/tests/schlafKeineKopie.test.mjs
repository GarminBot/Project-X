// Der Coach darf keine gerundete Kopie der eigenen Messung als Selbstauskunft
// eintragen.
//
// DER VORFALL: die Regel im System-Prompt ("erwaehnte Schlaf-/Puls-/HRV-Werte
// gehoeren mit log_health_metric in die Daten") liess den Coach den Wert
// nachtragen, den er selbst im Kontext gelesen hatte — auch wenn der Athlet
// gar nichts gesagt hatte. An Robins Daten (16.09.2026): gemessen 5.42 h,
// eingetragen 5.4 h, an sechs Tagen in Folge. Der Athlet hat an diesem Morgen
// nachweislich nur ein Foto geschickt und "Schmerzen im Fussgelenk" gemeldet.
//
// WARUM DIE PRUEFUNG IN CODE STEHT UND NICHT IM PROMPT: der Prompt sagte
// schon das Richtige. Eine Regel, die das Modell bei jeder Morgennachricht neu
// befolgen muss, ist keine Zusicherung — diese hier ist eine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// Lokale Datenbank, nachweislich — dieser Test SCHREIBT.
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
const { healthMetrics, users, athleteProfiles } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const { upsertHealthMetrics, leseGemesseneSchlafdauer } = await import("../lib/repo.ts");
const { executeHealthLogTool } = await import("../lib/healthLogTool.ts");

const TAG = "2026-09-16";

async function athletMitMessung(sleepHours) {
  const email = `kopie-${randomUUID()}@example.invalid`;
  const [u] = await db.insert(users).values({ email, name: "Kopie-Test" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  if (sleepHours != null) {
    await upsertHealthMetrics(u.id, "Apple Health", [
      { date: TAG, sleepHours, restingHr: 58, hrv: 47.7, sleepDetail: { tiefMin: 51, remMin: 67 } },
    ]);
  }
  return u.id;
}
const manuelleZeile = async (uid) => {
  const [r] = await db
    .select()
    .from(healthMetrics)
    .where(and(eq(healthMetrics.userId, uid), eq(healthMetrics.source, "Manuell")));
  return r ?? null;
};
const aufraeumen = (uid) => db.delete(users).where(eq(users.id, uid));

test("der gemeldete Fall: 5.4 gegen gemessene 5.42 wird NICHT eingetragen", async () => {
  const uid = await athletMitMessung(5.42);
  try {
    const antwort = await executeHealthLogTool(uid, { action: "add", date: TAG, sleepHours: 5.4 });
    assert.match(antwort, /NICHT eingetragen/i, "die Antwort muss den Grund nennen");
    assert.match(antwort, /5\.42/, "und die gemessene Zahl, damit der Coach sie weitergeben kann");
    assert.equal(await manuelleZeile(uid), null, "es darf gar keine manuelle Zeile entstehen");
  } finally {
    await aufraeumen(uid);
  }
});

test("eine ECHTE Abweichung kommt durch — der Athlet weiss es besser", async () => {
  // "Ich lag zwar im Bett, geschlafen habe ich vielleicht 4 Stunden."
  const uid = await athletMitMessung(7.5);
  try {
    const antwort = await executeHealthLogTool(uid, { action: "add", date: TAG, sleepHours: 4 });
    assert.match(antwort, /eingetragen: 4 h Schlaf/);
    const zeile = await manuelleZeile(uid);
    assert.equal(Number(zeile?.sleepHours), 4);
  } finally {
    await aufraeumen(uid);
  }
});

test("ohne Messung wird der genannte Wert immer eingetragen", async () => {
  // Robins 13.09.: die Uhr hat nichts aufgezeichnet, er nannte 6.5 h. Dann ist
  // seine Angabe die einzige Information ueber diese Nacht.
  const uid = await athletMitMessung(null);
  try {
    const antwort = await executeHealthLogTool(uid, { action: "add", date: TAG, sleepHours: 6.5 });
    assert.match(antwort, /eingetragen: 6\.5 h Schlaf/);
    assert.equal(Number((await manuelleZeile(uid))?.sleepHours), 6.5);
  } finally {
    await aufraeumen(uid);
  }
});

test("die Ablehnung reisst die anderen Werte NICHT mit", async () => {
  // Der haeufigste reale Aufruf: der Morgen-Check kommt zusammen mit dem
  // Schlafwert. Wuerde die Absage alles blockieren, waeren die vier
  // subjektiven Items weg — und die sind das Einzige, was nur der Athlet weiss.
  const uid = await athletMitMessung(5.42);
  try {
    const antwort = await executeHealthLogTool(uid, {
      action: "add",
      date: TAG,
      sleepHours: 5.4,
      morgenCheck: { muedigkeit: 4, muskelkater: 2, motivation: 3, stress: 4 },
    });
    const zeile = await manuelleZeile(uid);
    assert.ok(zeile, "die Morgen-Items muessen gespeichert sein");
    assert.equal(zeile.morgenCheck?.muedigkeit, 4);
    assert.equal(zeile.sleepHours, null, "aber der Schlafwert nicht");
    assert.match(antwort, /Muedigkeit 4\/5/, "die Antwort nennt, was eingetragen wurde");
    assert.match(antwort, /NICHT eingetragen/i, "und was nicht");
  } finally {
    await aufraeumen(uid);
  }
});

test("leseGemesseneSchlafdauer sieht die MESSUNG, nicht die manuelle Zeile", async () => {
  // Die Funktion muss die rohe Gerätezeile lesen. Ginge sie ueber
  // getHealthMetrics, haette die manuelle Zeile die gemessene dort bereits
  // verdraengt — die Frage waere unbeantwortbar, genau die, um die es geht.
  const uid = await athletMitMessung(5.42);
  try {
    await executeHealthLogTool(uid, { action: "add", date: TAG, sleepHours: 4 });
    assert.equal(await leseGemesseneSchlafdauer(uid, TAG), 5.42);
  } finally {
    await aufraeumen(uid);
  }
});
