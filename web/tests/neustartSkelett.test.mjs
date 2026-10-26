// "Von vorne beginnen" loeschte Gedaechtnis, Chat und Plan, liess aber das
// Wochenskelett stehen. Noe fing am 26.09.2026 nach dem Ende von Motocross
// neu an — und im ersten Plan stand wieder "MX Technik": der feste
// MX-Dienstag aus dem alten Skelett, den die Normalisierung als Fixtermin
// bei jedem Neuaufbau erzwingt.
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
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const { normalisiereSkelett } = await import("../lib/skeleton.ts");

test("'Von vorne beginnen' nimmt das Wochenskelett mit — der feste MX-Dienstag kommt nicht zurueck", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { getAthleteProfile, resetCoachKnowledge } = await import("../lib/repo.ts");
  const id = randomUUID();
  await db.insert(users).values({ id, email: `neustart-${id}@test.invalid`, name: "Neustart" });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "mx",
    level: "amateur",
    coachIntroCompleted: true,
    trainingSkeleton: normalisiereSkelett({ eintraege: [{ tag: "Di", rolle: "fix", sport: "mx", hinweis: "MX Technik Strecke" }], gesetztAm: "2026-09-01T00:00:00Z", quelle: "chat" }),
  });
  try {
    await resetCoachKnowledge(id);
    const p = await getAthleteProfile(id);
    assert.equal(p.trainingSkeleton, null);
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});
