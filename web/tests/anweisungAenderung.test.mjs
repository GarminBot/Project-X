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

// ── Abschwaechen nur mit seiner Zustimmung (Entscheid vom 17.11.2026) ─────────
const { pruefeAnweisungsAenderung, anweisungZugestimmt, anweisungAbgelehnt } = await import("../lib/anweisungAenderung.ts");

test("was die Zustimmung braucht: abschwaechen oder ersetzen — ergaenzen und die erste Fassung nicht", () => {
  const fynn = pruefeAnweisungsAenderung(VORHER, NACHHER);
  assert.equal(fynn.zustimmungNoetig, true);
  assert.deepEqual(fynn.weggefallen, ["rad bleibt erhaltung, eine einheit pro woche"]);
  assert.equal(pruefeAnweisungsAenderung(VORHER, `${VORHER} Kein Velo bei Regen.`).zustimmungNoetig, false, "angehaengt");
  assert.equal(pruefeAnweisungsAenderung("", NACHHER).zustimmungNoetig, false, "die erste Fassung ersetzt nichts");
  const ersetzt = pruefeAnweisungsAenderung("Fussball Di und Do. Longrun am Sonntag.", "Longrun am Sonntag.");
  assert.equal(ersetzt.zustimmungNoetig, true, "ein Satz faellt weg");
  assert.deepEqual(ersetzt.weggefallen, ["fussball di und do"]);
  assert.equal(pruefeAnweisungsAenderung(VORHER, VORHER).zustimmungNoetig, false, "unveraendert");
});

test("seine Zustimmung: selbst verlangt, Ja auf den Vorschlag, oder die Abschwaechung in seinen Worten", () => {
  const fynn = pruefeAnweisungsAenderung(VORHER, NACHHER);
  // 07.11.2026: Fynn schrieb nur, er konzentriere sich aufs Laufen — kein Wort zu Rad oder Anweisungen.
  assert.equal(anweisungZugestimmt("konzentriere mich ab sofort voll auf running", "", fynn), false);
  const vorschlag = "Soll ich deine Anweisungen so anpassen: «Rad nur noch optional»?";
  assert.equal(anweisungZugestimmt("Ja", vorschlag, fynn), true);
  assert.equal(anweisungZugestimmt("👍", vorschlag, fynn), true);
  assert.equal(anweisungZugestimmt("Ja", "Wie war der Lauf?", fynn), false, "ein Ja ohne Vorschlag zu den Anweisungen");
  assert.equal(anweisungZugestimmt("Nein, lass es so", vorschlag, fynn), false);
  assert.equal(anweisungZugestimmt("Ja, aber lieber nicht jetzt", vorschlag, fynn), false);
  assert.equal(anweisungZugestimmt("Bitte ändere meine Anweisungen: Rad nur noch optional", "", fynn), true, "selbst verlangt");
  assert.equal(anweisungZugestimmt("Ja, passe meine Anweisungen so an", "", fynn), true, "getrenntes Verb");
  assert.equal(anweisungZugestimmt("Nimm das Fussball aus meinen Anweisungen raus", "", fynn), true);
  assert.equal(anweisungZugestimmt("Soll ich meine Anweisungen ändern?", "", fynn), false, "eine Frage nach Rat");
  assert.equal(anweisungZugestimmt("Wie machst du das mit meinen Anweisungen?", "", fynn), false, "eine Frage, kein Auftrag");
  assert.equal(anweisungZugestimmt("Kannst du das in meine Anweisungen schreiben?", "", fynn), true, "eine Bitte als Frage");
  // Die Abschwaechung in seinen eigenen Worten — ohne verlorene Zahl.
  const weich = pruefeAnweisungsAenderung("Rad als Erhaltung.", "Rad nur noch optional als Erhaltung.");
  assert.equal(anweisungZugestimmt("Rad ist ab jetzt nur noch optional", "", weich), true);
  assert.equal(anweisungZugestimmt("Rad ist ab jetzt optional", "", weich), false, "«nur noch» kam nicht von ihm");
  assert.match(anweisungAbgelehnt(fynn), /^methodologyPreference ABGELEHNT — seine Anweisungen sind unveraendert\. Die neue Fassung schwaecht ab oder ersetzt, was vorher stand \(«optional», .*«rad bleibt erhaltung, eine einheit pro woche» fehlt\)/);
});

test("ueber den Werkzeug-Weg des Chats: ohne Zustimmung bleibt der alte Text, mit ihr gilt der neue", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { users } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
  const { dispatchCoachTool } = await import("../lib/coachTools.ts");
  const [u] = await db.insert(users).values({ email: `anweisung-zustimmung-${randomUUID()}@test.local`, name: "Anweisung" }).returning();
  const aufruf = (input) => ({ type: "tool_use", id: `t-${randomUUID()}`, name: "update_athlete_settings", input });
  try {
    await getAthleteProfile(u.id);
    await updateAthleteProfile(u.id, { methodologyPreference: VORHER, goal: "Gippingen" });
    const ohne = await dispatchCoachTool(u.id, aufruf({ reasoning: "Fokus Laufen", methodologyPreference: NACHHER, goal: "Gippingen unter 40" }), "konzentriere mich ab sofort voll auf running");
    assert.match(ohne, /methodologyPreference ABGELEHNT/);
    const p = await getAthleteProfile(u.id);
    assert.equal(p.methodologyPreference, VORHER, "der alte Text bleibt");
    assert.equal(p.goal, "Gippingen unter 40", "der Rest des Aufrufs laeuft");
    const { getMemoryEntries } = await import("../lib/repo.ts");
    assert.equal(
      (await getMemoryEntries(u.id)).some((e) => /Fokus Laufen/.test(e.content)),
      false,
      "ohne Begruendung: die abgelehnte Aenderung steht nicht im Gedaechtnis",
    );
    const mit = await dispatchCoachTool(u.id, aufruf({ reasoning: "auf seinen Wunsch", methodologyPreference: NACHHER }), "Ja, passe meine Anweisungen so an");
    assert.doesNotMatch(mit, /ABGELEHNT/);
    assert.equal((await getAthleteProfile(u.id)).methodologyPreference, NACHHER);
    // Ergaenzen geht ohne Frage.
    const dazu = await dispatchCoachTool(u.id, aufruf({ reasoning: "Ergaenzung", methodologyPreference: `${NACHHER} Kein Velo bei Regen.` }), "Kein Velo bei Regen");
    assert.doesNotMatch(dazu, /ABGELEHNT/);
  } finally {
    await db.delete(users).where(eq(users.id, u.id));
  }
});
