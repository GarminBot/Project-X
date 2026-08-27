// Zwei Ausloeser kurz hintereinander legten je einen bezahlten Batch an — und
// der zweite ueberschrieb die id des ersten.
//
// `merkeZustand` war ein bedingungsloses UPDATE auf `planBatch`. Der erste Job
// lief bei Anthropic weiter, wurde bezahlt, und niemand holte je sein Ergebnis
// ab. Von aussen unsichtbar: der Athlet sah nur einen Banner, der von "seit
// 18 Min" auf "seit 1 Min" zuruecksprang.
//
// `gibBatchFrei` (dieselbe Datei) hat die Bedingung schon, mit einer
// Begruendung, die hier wortgleich gilt — dieselben Laeufe, dieselbe Ursache,
// nur die andere Richtung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// ── LOKALE DATENBANK, UND ZWAR NACHWEISLICH ────────────────────────────────
//
// Gleiche Schutzpruefung wie in tests/batchFreigabe.test.mjs, aus demselben
// Grund: in diesem Projekt hat ein Test schon einmal in die PRODUKTIONS-
// Datenbank geschrieben, weil ein Werkzeug im Hintergrund
// .env.production.local gelesen hat.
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
// Nur damit der Aufruf ueberhaupt bis zur frueheren Rueckkehr kommt — er
// erreicht Anthropic in diesen Faellen nie.
process.env.ANTHROPIC_API_KEY ??= "sk-test-nur-fuer-die-fruehe-rueckkehr";
// Die PRODUKTIONS-Lage seit Phase 1: OpenRouter aktiv, Plan-Vorgabe GLM.
// Ohne diese Zeile prueft der Test dauerhaft die Sonnet-Lage — und wuerde
// eine erneute Umkehr der Pruef-Reihenfolge in startePlanBatch (laufender
// Batch NACH dem Routing) nicht mehr melden, weil die Sonnet-Lage sie nie
// erreicht.
process.env.ENABLE_OPENROUTER = "1";

const { db } = await import("../db/index.ts");
const { athleteProfiles, userModelSettings, users } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { startePlanBatch, BATCH_GEDULD_MS } = await import("../lib/planBatch.ts");

async function testkonto() {
  const email = `batchtest-${randomUUID()}@example.invalid`;
  const [u] = await db.insert(users).values({ email, passwordHash: "x", name: "Batch-Test" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  return u.id;
}
const aufraeumen = (id) => db.delete(users).where(eq(users.id, id));
const setzeBatch = (id, z) => db.update(athleteProfiles).set({ planBatch: z }).where(eq(athleteProfiles.userId, id));
const leseBatch = async (id) => {
  const [r] = await db
    .select({ planBatch: athleteProfiles.planBatch })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.userId, id));
  return r?.planBatch ?? null;
};

test("ein laufender Batch wird nicht ueberschrieben — auch in der GLM-Lage", async (t) => {
  // BEWUSST OHNE Sonnet-Wahl: das Routing liefert hier batch:false (GLM).
  // Genau deshalb muss die Laufend-Pruefung VOR dem Routing stehen — sonst
  // liefe der Direktweg parallel zum laufenden, bereits bezahlten Job
  // (Review-Befund Phase 1).
  const userId = await testkonto();
  try {
    const laufend = { batchId: "msgbatch_LAEUFT", gestartetUm: Date.now() - 3 * 60_000, todayIso: "2026-08-24" };
    await setzeBatch(userId, laufend);

    const ergebnis = await startePlanBatch(userId, "Kontext", "2026-08-24");

    await t.test("es entsteht kein zweiter Job", async () => {
      const jetzt = await leseBatch(userId);
      assert.equal(jetzt.batchId, "msgbatch_LAEUFT", "die id des laufenden Jobs wurde ueberschrieben");
      assert.equal(jetzt.gestartetUm, laufend.gestartetUm, "der Startzeitpunkt wurde zurueckgesetzt");
    });

    await t.test("und zurueck kommt die BESTEHENDE id, nicht null", () => {
      // Das ist der Kern: bei null faellt lib/plan.ts auf den DIREKTEN Weg
      // zurueck — also einen vollen, sofort bezahlten Aufruf, waehrend der
      // Batch weiterlaeuft. Das waere schlimmer als das Problem.
      assert.equal(ergebnis, "msgbatch_LAEUFT");
    });
  } finally {
    await aufraeumen(userId);
  }
});

test("ohne laufenden Batch nimmt die GLM-Lage den Direktweg (null)", async () => {
  // Kein Batch-Zustand, keine Wahl -> Routing GLM -> batch:false -> null.
  // Der Aufrufer (lib/plan.ts) rechnet dann direkt — ohne je Anthropic
  // anzufassen.
  const userId = await testkonto();
  try {
    assert.equal(await startePlanBatch(userId, "Kontext", "2026-08-24"), null);
  } finally {
    await aufraeumen(userId);
  }
});

test("ein abgelaufener Batch blockiert nicht", async (t) => {
  // Dieser Fall braucht die BATCH-Lage: der Athlet hat Sonnet als
  // Plan-Modell gewaehlt, das Routing liefert batch:true, und der Aufruf
  // laeuft ueber die Laufend-Pruefung hinaus bis zum echten
  // Anthropic-Request (der am Testschluessel scheitert).
  const userId = await testkonto();
  // updatedBy ist eine UUID-Spalte (Verweis auf users) — das Testkonto selbst.
  await db.insert(userModelSettings).values({ userId, planModel: "claude-sonnet-5", updatedBy: userId });
  try {
    // Aelter als die Geduld: dieser Job gilt als aufgegeben, ein neuer darf
    // ihn ersetzen.
    const alt = {
      batchId: "msgbatch_ALT",
      gestartetUm: Date.now() - (BATCH_GEDULD_MS + 60_000),
      todayIso: "2026-08-01",
    };
    await setzeBatch(userId, alt);

    // Der Aufruf laeuft ueber die frueherer Rueckkehr hinaus bis zum echten
    // Anthropic-Request und scheitert dort am ungueltigen Schluessel — genau
    // das beweist, dass er NICHT frueh zurueckgekehrt ist.
    const ergebnis = await startePlanBatch(userId, "Kontext", "2026-08-24");

    await t.test("er kehrt nicht mit der alten id zurueck", () => {
      assert.notEqual(ergebnis, "msgbatch_ALT", "ein abgelaufener Job wuerde jede Neuplanung dauerhaft blockieren");
    });

    await t.test("und der alte Zustand bleibt unangetastet, weil nichts entstand", async () => {
      // Scheitert das Anlegen, darf der Zustand nicht halb ueberschrieben
      // sein — sonst waere der alte Job weg und der neue existiert nicht.
      const jetzt = await leseBatch(userId);
      assert.equal(jetzt?.batchId, "msgbatch_ALT");
    });
  } finally {
    await aufraeumen(userId);
  }
});

test("die Bedingung steht im Code und ist begruendet", async (t) => {
  const s = readFileSync(new URL("../lib/planBatch.ts", import.meta.url), "utf8");

  await t.test("merkeZustand schreibt bedingt und meldet das Ergebnis", () => {
    const i = s.indexOf("async function merkeZustand");
    assert.ok(i > 0);
    const rumpf = s.slice(i, i + 900);
    assert.match(rumpf, /erwartet/);
    assert.match(rumpf, /returning/);
    assert.match(rumpf, /Promise<boolean>/);
  });

  await t.test("ein verlorenes Rennen wird laut geloggt", () => {
    // Das ist der einzige verbleibende Weg zu einem verwaisten, bezahlten Job
    // — er soll nicht stillschweigend passieren.
    assert.match(s, /dieser Job verwaist/);
  });

  await t.test("und der Aufrufer bekommt dann null", () => {
    // Sonst meldete er dem Athleten "dein Plan wird gerade erstellt" fuer
    // einen Job, dessen Ergebnis niemand abholt.
    const i = s.indexOf("dieser Job verwaist");
    assert.match(s.slice(i, i + 220), /return null;/);
  });
});
