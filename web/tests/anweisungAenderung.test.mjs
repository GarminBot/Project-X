// Die Anweisungen an den Coach werden nicht still abgeschwaecht.
//
// Fynn, 05./07.11.2026: der Coach sagte "Rad bleibt Erhaltung, eine Einheit pro Woche",
// Fynn "Top". Zwei Tage spaeter schrieb der Coach die Anweisungen neu: "Rad nur noch
// optional als Erhaltung (0-1x/Woche …)". Die Rueckmeldung sagte nur "Anweisungen an den
// Coach aktualisiert", und danach galt der neue Text als Wille des Athleten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

const { anweisungsAenderung, anweisungsRueckmeldung } = await import("../lib/anweisungAenderung.ts");

const VORHER = "Fokus Gippingen. Rad bleibt Erhaltung, eine Einheit pro Woche.";
const NACHHER = "Fokus Gippingen. Rad nur noch optional als Erhaltung (0-1x/Woche, bei schlechtem Wetter auch drinnen), nicht als Ersatz fuer Laufkilometer.";

test("Fynns Fall vom 07.11.: die Abschwaechung und die verlorene Zahl werden genannt", () => {
  const a = anweisungsAenderung(VORHER, NACHHER);
  assert.deepEqual(a.abschwaechungen, ["«optional»", "eine Spanne ab null («0-1x»)", "«nur noch»"]);
  assert.deepEqual(a.verloreneZahlen, ["eine einheit pro woche"]);
  const r = anweisungsRueckmeldung(VORHER, NACHHER, { wochenregelGesetzt: false });
  assert.match(r, /^Anweisungen vorher: «Fokus Gippingen\. Rad bleibt Erhaltung, eine Einheit pro Woche\.» — jetzt: «Fokus Gippingen\. Rad nur noch optional/);
  assert.match(r, /ACHTUNG: Der neue Text schwaecht ab, was vorher stand \(«optional», eine Spanne ab null \(«0-1x»\), «nur noch», die Zahl «eine einheit pro woche» fehlt\)/);
  assert.match(r, /Die Zahl pro Woche \(«1x\/woche»\) zaehlt als Satz niemand: setz sie zusaetzlich als wochenregeln/);
});

test("was nichts abschwaecht, wird nicht gewarnt — und eine gesetzte Wochenregel braucht keinen Hinweis", () => {
  assert.equal(anweisungsRueckmeldung(VORHER, VORHER, { wochenregelGesetzt: false }), "", "unveraendert: nichts");
  const staerker = anweisungsRueckmeldung("Rad optional.", "Rad einmal pro Woche.", { wochenregelGesetzt: true });
  assert.doesNotMatch(staerker, /ACHTUNG/);
  assert.doesNotMatch(staerker, /zaehlt als Satz niemand/);
  assert.match(staerker, /Anweisungen vorher: «Rad optional\.» — jetzt: «Rad einmal pro Woche\.»/);
  // Eine Abschwaechung, die schon vorher dastand, ist keine neue.
  assert.doesNotMatch(anweisungsRueckmeldung("Rad optional, 0-1x pro Woche.", "Rad optional, 0-1x pro Woche. Kein Velo bei Regen.", { wochenregelGesetzt: false }), /ACHTUNG/);
});

test("ueber das Werkzeug: die Rueckmeldung traegt Vorher, Nachher und die Warnung", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { users } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
  const { executeSettingsTool } = await import("../lib/settingsTool.ts");
  const [u] = await db.insert(users).values({ email: `anweisung-${randomUUID()}@test.local`, name: "Anweisung" }).returning();
  try {
    await getAthleteProfile(u.id);
    await updateAthleteProfile(u.id, { methodologyPreference: VORHER });
    const r = await executeSettingsTool(u.id, { reasoning: "konzentriere mich voll aufs Laufen", methodologyPreference: NACHHER });
    assert.match(r, /Anweisungen an den Coach aktualisiert/);
    assert.match(r, /Anweisungen vorher: «Fokus Gippingen\. Rad bleibt Erhaltung/);
    assert.match(r, /ACHTUNG: Der neue Text schwaecht ab/);
    assert.equal((await getAthleteProfile(u.id)).methodologyPreference, NACHHER, "verboten wird nichts");
  } finally {
    await db.delete(users).where(eq(users.id, u.id));
  }
});
