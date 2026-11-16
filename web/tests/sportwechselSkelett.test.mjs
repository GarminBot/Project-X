// Ein Sportartwechsel fragt nach, statt still weiterzufuehren oder still zu loeschen
// (Fynns Delta vom 14.11.2026: feste Termine der beendeten Sportart "zur Bestaetigung
// vorlegen statt still weiterfuehren").
//
// Fynn nahm am 10.11.2026 Fussball aus seinen Sportarten. "Mi fix Matchli
// (freiwillig)" blieb stehen, weil das Aufraeumen nur "fussball" und "Fussball"
// kannte, und die Normalisierung erzwang das Matchli weiter jede Woche. Niemand
// fragte. Er spielte es am 11.11. noch — still loeschen waere ebenso falsch gewesen.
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

const { normalisiereSkelett, mergeSkelett, mitAusfall, renderSkelett, skelettNachSportwechsel, offeneSportBezuege } = await import("../lib/skeleton.ts");

const AM = "2026-11-10T20:53:00.000Z";
const FUSSBALL = { id: "fussball", name: "Fussball", worte: ["fussball", "Fussball"] };
const FYNN = normalisiereSkelett({
  eintraege: [
    { tag: "Di", rolle: "fix", hinweis: "Fussballtraining 19:30" },
    { tag: "Mi", rolle: "fix", hinweis: "Matchli (freiwillig)", freiwillig: true },
    { tag: "So", rolle: "grundlage", hinweis: "Longrun", anker: true },
  ],
  gesetztAm: "2026-10-30T10:00:00Z",
  quelle: "chat",
});

test("Fussball faellt weg: das Training geht und wird genannt, das Matchli bleibt und ist eine offene Frage", () => {
  const neu = skelettNachSportwechsel(FYNN, ["laufsport", "radsport"], [FUSSBALL], AM);
  assert.deepEqual(
    neu.eintraege.map((e) => `${e.tag}:${e.rolle}`),
    ["Mi:fix", "So:grundlage"],
  );
  assert.equal(neu.eintraege.find((e) => e.tag === "Mi").freiwillig, true, "das Matchli bleibt, wie es war");
  assert.deepEqual(neu.sportwechsel.entfernt, ["Di Fussballtraining 19:30"]);
  assert.deepEqual(neu.sportwechsel.offen, [{ tag: "Mi", sport: "fussball", name: "Fussball" }]);
  assert.deepEqual(offeneSportBezuege(neu), [{ tag: "Mi", termin: "Matchli (freiwillig)", sportName: "Fussball" }]);
});

test("der Coach sieht es im Kontext — bis die naechste Vereinbarung es beantwortet; ein Ausfall beantwortet nichts", () => {
  const neu = skelettNachSportwechsel(FYNN, ["laufsport", "radsport"], [FUSSBALL], AM);
  const text = renderSkelett(neu);
  assert.match(text, /Beim Sportartwechsel am 2026-11-10 aus dem Skelett entfernt: Di Fussballtraining 19:30\./);
  assert.match(text, /OFFEN seit dem Sportartwechsel am 2026-11-10: Mi "Matchli \(freiwillig\)" nennt Fussball, das nicht mehr zu seinen Sportarten gehoert\. Der Termin gilt weiter, bis er etwas sagt/);
  assert.ok(mitAusfall(neu, { datum: "2026-11-18", tag: "Mi", grund: "Regen" }).sportwechsel, "ein Ausfall ist keine Antwort");
  const bestaetigt = mergeSkelett(neu, [{ tag: "Mi", rolle: "fix", hinweis: "Matchli (freiwillig)" }]);
  assert.equal(bestaetigt.sportwechsel, undefined);
  assert.deepEqual(offeneSportBezuege(bestaetigt), []);
  assert.doesNotMatch(renderSkelett(bestaetigt), /OFFEN seit/);
  // Wird der Termin entfernt, ist die Frage ebenfalls erledigt.
  const weg = normalisiereSkelett({ ...neu, eintraege: neu.eintraege.filter((e) => e.tag !== "Mi") });
  assert.deepEqual(offeneSportBezuege(weg), []);
});

test("ein Wechsel, der nichts betrifft, laesst das Skelett unberuehrt — auch einen frueheren offenen Wechsel", () => {
  assert.equal(skelettNachSportwechsel(FYNN, ["laufsport", "radsport", "fussball", "ski"], [], AM), FYNN);
  const offen = skelettNachSportwechsel(FYNN, ["laufsport", "radsport"], [FUSSBALL], AM);
  const ski = { id: "ski", name: "Langlauf", worte: ["ski", "Langlauf"] };
  assert.equal(skelettNachSportwechsel(offen, ["laufsport", "radsport"], [ski], "2026-12-01T00:00:00Z"), offen);
});

test("was weiter betrieben wird, ist keine Frage: Triathlon laeuft, Moto-Training nach MX schon", () => {
  const TRI = normalisiereSkelett({ eintraege: [{ tag: "Sa", rolle: "fix", hinweis: "Lauftreff" }], gesetztAm: AM, quelle: "chat" });
  const lauf = { id: "laufsport", name: "Laufsport", worte: ["laufsport", "Laufsport"] };
  assert.equal(skelettNachSportwechsel(TRI, ["triathlon"], [lauf], AM), TRI);
  const NOE = normalisiereSkelett({
    eintraege: [
      { tag: "Di", rolle: "fix", hinweis: "MX Technik" },
      { tag: "Sa", rolle: "fix", hinweis: "Moto-Training" },
    ],
    gesetztAm: AM,
    quelle: "chat",
  });
  const mx = skelettNachSportwechsel(NOE, ["radsport"], [{ id: "mx", name: "Motocross", worte: ["mx", "Motocross"] }], AM);
  assert.deepEqual(mx.sportwechsel.entfernt, ["Di MX Technik"], "wie bisher: erkannt am Namen, entfernt — jetzt genannt");
  assert.deepEqual(mx.sportwechsel.offen, [{ tag: "Sa", sport: "mx", name: "Motocross" }]);
});

test("ueber den einzigen Schreibweg: der Wechsel auf /profil schreibt die offene Frage ins Skelett", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
  const id = randomUUID();
  await db.insert(users).values({ id, email: `sportwechsel-${id}@test.invalid`, name: "Sportwechsel" });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "laufsport",
    secondarySports: ["fussball", "radsport"],
    level: "amateur",
    coachIntroCompleted: true,
    trainingSkeleton: FYNN,
  });
  try {
    await updateAthleteProfile(id, { secondarySports: ["radsport"] });
    const s = (await getAthleteProfile(id)).trainingSkeleton;
    assert.deepEqual(s.eintraege.map((e) => e.tag), ["Mi", "So"]);
    assert.deepEqual(offeneSportBezuege(s), [{ tag: "Mi", termin: "Matchli (freiwillig)", sportName: "Fussball" }]);
    assert.deepEqual(s.sportwechsel.entfernt, ["Di Fussballtraining 19:30"]);
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});
