// Feste Wochenstruktur aus /profil und der Einrichtung ins Wochenskelett
// (lib/wochenstrukturText.ts). Anlass: Noe schrieb "Mo und Fr Ruhetag" auf
// /profil — es wurde ein Gedaechtnis-Eintrag und sonst nichts. Ein neues
// Konto mit "Di-Do keine Doppeleinheiten, morgens nie" in der Einrichtung stand
// genauso da. Dazu: der Sportwechsel raeumt feste Termine der alten Sportart ab.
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

const { nenntWochenstruktur, pruefeWochenstruktur, wendeWochenstrukturAn, uebernimmWochenstruktur, wochenstrukturSatz } = await import("../lib/wochenstrukturText.ts");
const { normalisiereSkelett, bereinigeSkelettSportarten } = await import("../lib/skeleton.ts");
const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("Vorfilter: nur Texte mit Wochentag UND Struktur-Wort kosten einen Aufruf", () => {
  assert.equal(nenntWochenstruktur("Mo und Fr Ruhetag"), true);
  assert.equal(nenntWochenstruktur("Dienstag bis Donnerstag keine Doppeleinheiten, morgens nie"), true);
  assert.equal(nenntWochenstruktur("Knie-Operation 2019, seither Probleme ueber 60 Min."), false);
  assert.equal(nenntWochenstruktur("so ist es nie gewesen"), false, "kleines 'so' ist kein Sonntag");
});

test("Antwort pruefen: Unbekanntes faellt weg, Widerspruechliches auch, leer ist null", () => {
  const w = pruefeWochenstruktur({
    ruhetage: ["Mo", "Fr", "Xy", "Di"],
    keineDoppelAn: ["Mi", "Do", "Di"],
    nieVormittagsAn: ["Di", "Mi", "Do", "Fr"],
    doppeltage: [{ tag: "Di", am: "grundlage", pm: "athletik" }, { tag: "Sa", am: "fix", pm: "athletik" }],
  });
  assert.deepEqual(w.ruhetage, ["Mo", "Fr"], "Di ist zugleich Ruhetag und Doppeltag — keins von beiden");
  assert.deepEqual(w.doppeltage, [], "Sa mit unbekannter Rolle faellt weg, Di war widerspruechlich");
  assert.deepEqual(w.keineDoppelAn, ["Mi", "Do", "Di"]);
  assert.equal(pruefeWochenstruktur({ ruhetage: [], keineDoppelAn: [], nieVormittagsAn: [], doppeltage: [] }), null);
  assert.equal(pruefeWochenstruktur("kein objekt"), null);
});

test("Ins Skelett: Teil-Aenderung wie im Werkzeug, Bestehendes bleibt", () => {
  const alt = normalisiereSkelett({ eintraege: [{ tag: "Sa", rolle: "grundlage", hinweis: "Longrun" }], gesetztAm: "2026-10-01T00:00:00Z" });
  const neu = wendeWochenstrukturAn(
    alt,
    { ruhetage: ["Mo", "Fr"], keineDoppelAn: ["Di", "Mi", "Do"], nieVormittagsAn: ["Di", "Mi", "Do", "Fr"], doppeltage: [{ tag: "So", am: "athletik", pm: "grundlage" }] },
    "Mo und Fr Ruhetag, Di-Do keine Doppeleinheiten, morgens nie, So Kraft und Ausfahrt",
  );
  assert.deepEqual(neu.eintraege.map((e) => `${e.tag}${e.slot ? "/" + e.slot : ""}:${e.rolle}`), ["Mo:ruhe", "Fr:ruhe", "Sa:grundlage", "So/am:athletik", "So/pm:grundlage"]);
  assert.equal(neu.ausschluesse.filter((a) => a.was === "doppel").length, 3);
  assert.equal(neu.ausschluesse.filter((a) => a.was === "vormittag").length, 4);
  assert.equal(neu.quelle, "profil");
  assert.match(wochenstrukturSatz({ ruhetage: ["Mo"], keineDoppelAn: ["Mi"], nieVormittagsAn: [], doppeltage: [] }), /Ruhetage Mo; höchstens eine Einheit Mi/);
});

test("Ablauf: ohne Fund nichts geschrieben, mit Fund genau einmal, ein Fehler reisst nichts mit", async () => {
  const geschrieben = [];
  const deps = (erkenne) => ({ erkenne, lese: async () => null, schreibe: async (s) => geschrieben.push(s) });
  let aufrufe = 0;
  const zaehlend = async () => {
    aufrufe++;
    return { ruhetage: ["Mo"], keineDoppelAn: [], nieVormittagsAn: [], doppeltage: [] };
  };
  assert.equal(await uebernimmWochenstruktur("u", "Knie-OP 2019, seither Schmerzen ueber 60 Min.", deps(zaehlend)), null);
  assert.equal(aufrufe, 0, "ohne Wochentag kein Modellaufruf");
  assert.equal(geschrieben.length, 0);
  const satz = await uebernimmWochenstruktur("u", "Mo und Fr Ruhetag", deps(async () => ({ ruhetage: ["Mo", "Fr"], keineDoppelAn: [], nieVormittagsAn: [], doppeltage: [] })));
  assert.equal(satz, "Ruhetage Mo, Fr");
  assert.equal(geschrieben.length, 1);
  assert.equal(await uebernimmWochenstruktur("u", "Mo Ruhetag", deps(async () => { throw new Error("Modell weg"); })), null, "wirft nie");
});

test("Verdrahtung: Einrichtung und /profil rufen die Uebernahme, die Einrichtung parallel zur Zerlegung", () => {
  const einrichten = lies("../lib/einrichtenActions.ts");
  assert.match(einrichten, /const \[r\] = await Promise\.all\(\[\s*verarbeiteGesundheit\(text,[\s\S]*?uebernimmWochenstruktur\(user\.sub, text,/);
  const actions = lies("../lib/actions.ts");
  const i = actions.indexOf("export async function submitAthleteKnowledgeAction");
  const block = actions.slice(i, actions.indexOf("\n}\n", i));
  assert.ok(block.indexOf("uebernimmWochenstruktur(user.sub, pastedText") > 0, "/profil uebernimmt die Struktur");
  assert.ok(block.indexOf("uebernimmWochenstruktur") < block.indexOf("deferPlanRegeneration"), "vor der Neuplanung");
});

test("Sportwechsel: der feste Termin der alten Sportart faellt weg, die Struktur bleibt", () => {
  const s = normalisiereSkelett({
    eintraege: [
      { tag: "Di", rolle: "fix", hinweis: "MX Technik Strecke" },
      { tag: "Do", rolle: "fix", sport: "mx", hinweis: "Training Rixheim" },
      { tag: "Sa", rolle: "grundlage", sport: "mx" },
      { tag: "Mi", rolle: "fix", hinweis: "Social Ride" },
    ],
  });
  const neu = bereinigeSkelettSportarten(s, ["radsport"], [{ id: "mx", worte: ["mx", "Motocross"] }]);
  assert.deepEqual(neu.eintraege.map((e) => `${e.tag}:${e.rolle}${e.sport ? ":" + e.sport : ""}`), ["Mi:fix", "Sa:grundlage"]);
  // Triathlon betreibt Laufen und Rad weiter — da faellt nichts.
  const tri = normalisiereSkelett({ eintraege: [{ tag: "Mi", rolle: "fix", sport: "radsport", hinweis: "Social Ride" }] });
  assert.equal(bereinigeSkelettSportarten(tri, ["triathlon"], [{ id: "radsport", worte: ["radsport"] }]), tri);
});

test("Sportwechsel ueber den einzigen Schreibweg: MX -> Rad nimmt den MX-Dienstag aus dem Skelett", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
  const id = randomUUID();
  await db.insert(users).values({ id, email: `wechsel-${id}@test.invalid`, name: "Wechsel" });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "mx",
    level: "amateur",
    coachIntroCompleted: true,
    trainingSkeleton: normalisiereSkelett({ eintraege: [{ tag: "Di", rolle: "fix", hinweis: "MX Technik" }, { tag: "Mo", rolle: "ruhe" }], gesetztAm: "2026-09-01T00:00:00Z", quelle: "chat" }),
  });
  try {
    await updateAthleteProfile(id, { sport: "radsport" });
    const p = await getAthleteProfile(id);
    assert.deepEqual(p.trainingSkeleton.eintraege.map((e) => `${e.tag}:${e.rolle}`), ["Mo:ruhe"]);
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});

test("Batch-Weg: verletzt sein Ergebnis eine harte Abmachung, folgt ein direkter Neuaufbau", () => {
  const plan = lies("../lib/plan.ts");
  const i = plan.indexOf("export async function holePlanBatchErgebnis");
  const block = plan.slice(i, plan.indexOf("\n}\n", i));
  assert.match(block, /vereinbarungsVerstoesseImVorschlag\(/);
  assert.match(block, /deferPlanRegeneration\(userId, "Batch verletzte Vereinbarungen", true, true\)/);
});
