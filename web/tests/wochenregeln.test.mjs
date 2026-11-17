// Vereinbarte Wochenzahlen (TrainingSkeleton.wochenregeln): eine Zahl pro
// Kalenderwoche, die der Coach ueber update_athlete_settings speichert.
//
// Anlass (Audit Erich, 10.11.2026, Rueckschluss 5): der Coach sagte "zwei
// Qualitaetsreize pro Woche" zu und schrieb es ins Gedaechtnis. Die Planpruefung
// kannte nur den Standardwert: "2 harte Einheiten, die Zyklus-Woche traegt 1" — als
// Warnung in jedem Gespraech. Im Gedaechtnis stand "zwei", in der Pruefung
// "hoechstens einer", und wer gewinnt, entschied das Modell bei jeder Planung neu.
// Und der Plan-Audit (K-6): "eine Wochenzahl ist im Skelett nicht ausdrueckbar".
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

const { normalisiereSkelett, mergeSkelett, renderSkelett, wochenregelText, wochenregelLabel } = await import("../lib/skeleton.ts");
const { wendeRegelnAn } = await import("../lib/wochenvertrag.ts");
const { wochenregelnAusEingabe, SETTINGS_TOOL } = await import("../lib/settingsTool.ts");
const { baueWochenKontext } = await import("../lib/planPruefKontext.ts");
const { pruefePlan } = await import("../lib/planSanity.ts");
const { istBlockwoche } = await import("../lib/zyklus.ts");
const { shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = "2026-11-11";
const skelett = (o) => normalisiereSkelett({ eintraege: [], gesetztAm: "2026-11-10T08:00:00.000Z", quelle: "chat", ...o });

test("Eingabe: gueltige Zahlen werden Regeln — was nicht passt, wird EINZELN abgelehnt und gemeldet", () => {
  const { regeln, abgelehnt } = wochenregelnAusEingabe(
    [
      { typ: "qualitaet", min: 2, max: 2, grund: "  zwei Reize pro Woche  " },
      { typ: "kraft", min: 0, bis: "2026-11-15", grund: "Knie" },
      { typ: "ausdauer", min: 3 },
      { typ: "qualitaet" },
      { typ: "qualitaet", min: 7 },
      { typ: "qualitaet", min: 3, max: 1 },
      { typ: "kraft", min: 1, bis: "15.11.2026" },
      { typ: "kraft", min: 1, bis: "2026-02-31" },
      { typ: "kraft", min: 1, bis: "2026-11-01" },
      { typ: "kraft", max: 2 },
    ],
    HEUTE,
  );
  assert.deepEqual(regeln, [
    { typ: "qualitaet", min: 2, max: 2, grund: "zwei Reize pro Woche" },
    { typ: "kraft", min: 0, bis: "2026-11-15", grund: "Knie" },
  ]);
  assert.equal(abgelehnt.length, 8, abgelehnt.join("\n"));
  for (const a of abgelehnt) assert.match(a, /NICHT gespeichert/);
  assert.ok(abgelehnt.some((a) => /Vergangenheit/.test(a)), "ein Ende vor heute ist ein Versehen");
  assert.ok(abgelehnt.some((a) => /Kraft kennt nur eine Untergrenze/.test(a)));
  // Kraft kennt kein Maximum: ein mitgeschicktes max faellt weg, die Regel steht.
  assert.deepEqual(wochenregelnAusEingabe([{ typ: "kraft", min: 2, max: 4 }], HEUTE).regeln, [{ typ: "kraft", min: 2 }]);
  // Das Modell schickt eine einzelne Regel auch als Objekt oder als JSON-Text.
  assert.equal(wochenregelnAusEingabe({ typ: "qualitaet", max: 1 }, HEUTE).regeln.length, 1);
  assert.equal(wochenregelnAusEingabe('[{"typ":"kraft","min":2}]', HEUTE).regeln.length, 1);
  assert.deepEqual(wochenregelnAusEingabe(undefined, HEUTE), { regeln: [], abgelehnt: [] });
});

test("Skelett: eine Wochenzahl allein ist ein gueltiges Skelett; je Art eine, die juengste gewinnt", () => {
  const s = skelett({ wochenregeln: [{ typ: "qualitaet", min: 1 }, { typ: "kraft", min: 2 }, { typ: "qualitaet", min: 2, max: 2 }, { typ: "kraft", min: 9 }, { typ: "x", min: 1 }] });
  assert.ok(s, "ohne einen einzigen Wochentag");
  assert.deepEqual(s.wochenregeln, [{ typ: "qualitaet", min: 2, max: 2 }, { typ: "kraft", min: 2 }]);
  assert.equal(skelett({ wochenregeln: [{ typ: "kraft" }] }), null, "eine Regel ohne Zahl ist keine");
  // DIE NORMALISIERUNG LIEST KEINE UHR: eine abgelaufene Regel bleibt gespeichert,
  // ob sie gilt, entscheidet der Wochenvertrag je Woche. Sonst faellt dieselbe Eingabe
  // morgen anders aus, und ein Test mit festem Datum wird von selbst rot.
  const alt = skelett({ wochenregeln: [{ typ: "kraft", min: 0, bis: "2020-01-05" }] });
  assert.deepEqual(alt.wochenregeln, [{ typ: "kraft", min: 0, bis: "2020-01-05" }]);
  const SOLL = { kraft: { min: 1, ziel: 2, grund: "Test" }, qualitaet: { min: 1, max: 1 }, ausnahmen: [] };
  assert.deepEqual(wendeRegelnAn(SOLL, alt.wochenregeln, "2026-11-16", "2026-11-22").ausnahmen, [], "abgelaufen: die Kraft ist wieder verlangt");
});

test("Zusammenfuehren: eine neue Zahl ersetzt die alte derselben Art, Aufheben trifft genau eine — der Rest des Skeletts bleibt", () => {
  const alt = skelett({ eintraege: [{ tag: "Mo", rolle: "ruhe" }], ausschluesse: [{ tag: "Di", was: "doppel" }], wochenregeln: [{ typ: "qualitaet", min: 2, max: 2 }, { typ: "kraft", min: 2 }] });
  const neu = mergeSkelett(alt, [], [], { quelle: "chat", wochenregeln: [{ typ: "qualitaet", max: 1 }] });
  assert.deepEqual(neu.wochenregeln, [{ typ: "qualitaet", max: 1 }, { typ: "kraft", min: 2 }], "die ersetzte Regel behaelt ihren Platz");
  assert.deepEqual(neu.eintraege.map((e) => `${e.tag}|${e.rolle}`), ["Mo|ruhe"]);
  assert.deepEqual(neu.ausschluesse.map((a) => `${a.tag}|${a.was}`), ["Di|doppel"]);
  const ohne = mergeSkelett(neu, [], [], { quelle: "chat", wochenregelnAufheben: ["kraft"] });
  assert.deepEqual(ohne.wochenregeln, [{ typ: "qualitaet", max: 1 }]);
  // Aus dem Nichts: ein Konto ohne Skelett bekommt eines aus der Wochenzahl.
  assert.deepEqual(mergeSkelett(null, [], [], { quelle: "chat", wochenregeln: [{ typ: "kraft", min: 2 }] }).wochenregeln, [{ typ: "kraft", min: 2 }]);
  // Eine Aenderung an einem Wochentag laesst die Wochenzahlen stehen.
  const tag = mergeSkelett(alt, [{ tag: "Fr", rolle: "ruhe" }], [], { quelle: "chat" });
  assert.deepEqual(tag.wochenregeln, alt.wochenregeln);
});

test("Wortlaut: jede Form in Worten, mit Ende und Grund", () => {
  assert.equal(wochenregelText({ typ: "qualitaet", min: 2, max: 2 }), "genau 2 harte Einheiten (Schwelle/HIT) je Woche, dauerhaft");
  assert.equal(wochenregelText({ typ: "qualitaet", min: 1, max: 3 }), "1 bis 3 harte Einheiten (Schwelle/HIT) je Woche, dauerhaft");
  assert.equal(wochenregelText({ typ: "qualitaet", min: 2 }), "mindestens 2 harte Einheiten (Schwelle/HIT) je Woche, dauerhaft");
  assert.equal(wochenregelText({ typ: "qualitaet", max: 1 }), "hoechstens 1 harte Einheit (Schwelle/HIT) je Woche, dauerhaft");
  assert.equal(wochenregelText({ typ: "qualitaet", max: 0, bis: "2026-12-06", grund: "Wade" }), "keine harte Einheit (Schwelle/HIT) je Woche bis 2026-12-06 — Wade");
  assert.equal(wochenregelText({ typ: "kraft", min: 2 }), "mindestens 2 Krafteinheiten je Woche, dauerhaft");
  assert.equal(wochenregelText({ typ: "kraft", min: 0, bis: "2026-11-15", grund: "Knie" }), "keine Krafteinheit verlangt je Woche bis 2026-11-15 — Knie");
});

test("Kontext: der Skelett-Block zeigt dem Coach die gespeicherten Wochenzahlen — eine abgelaufene nicht mehr", () => {
  const s = skelett({ wochenregeln: [{ typ: "qualitaet", min: 2, max: 2 }, { typ: "kraft", min: 0, bis: "2026-11-15", grund: "Umzug" }] });
  const block = renderSkelett(s, [], HEUTE);
  assert.match(block, /Wochenzahlen \(vereinbart, je Kalenderwoche Montag bis Sonntag/);
  assert.match(block, /genau 2 harte Einheiten/);
  assert.match(block, /keine Krafteinheit verlangt je Woche bis 2026-11-15 — Umzug/);
  const spaeter = renderSkelett(s, [], "2026-11-16");
  assert.match(spaeter, /genau 2 harte Einheiten/);
  assert.doesNotMatch(spaeter, /Umzug|keine Krafteinheit verlangt/);
  assert.doesNotMatch(renderSkelett(skelett({ eintraege: [{ tag: "Mo", rolle: "ruhe" }] }), [], HEUTE), /Wochenzahlen/);
});

test("Wochenvertrag: 'hoechstens' senkt auch die Untergrenze, 'mindestens' zieht das Maximum mit", () => {
  const SOLL = { kraft: null, qualitaet: { min: 1, max: 3 }, ausnahmen: [] };
  const fenster = (q) => ({ min: q.min, max: q.max });
  const an = (r) => fenster(wendeRegelnAn(SOLL, [r], "2026-11-16", "2026-11-22").qualitaet);
  // Eine Zahl aus einer Wochenregel ist als Abmachung markiert: dann ist auch ihr Fehlen eine Warnung.
  assert.equal(wendeRegelnAn(SOLL, [{ typ: "qualitaet", min: 2 }], "2026-11-16", "2026-11-22").qualitaet.vereinbart, true);
  assert.equal(SOLL.qualitaet.vereinbart, undefined);
  assert.deepEqual(an({ typ: "qualitaet", max: 2 }), { min: 1, max: 2 });
  // Vorher hob die Standard-Untergrenze das vereinbarte Maximum wieder an: aus "keine harte
  // Einheit" wurde { min 1, max 1 }.
  assert.deepEqual(an({ typ: "qualitaet", max: 0 }), { min: 0, max: 0 });
  assert.deepEqual(fenster(wendeRegelnAn({ ...SOLL, qualitaet: { min: 2, max: 3 } }, [{ typ: "qualitaet", max: 1 }], "2026-11-16", "2026-11-22").qualitaet), { min: 1, max: 1 });
  assert.deepEqual(an({ typ: "qualitaet", min: 4 }), { min: 4, max: 4 });
  assert.deepEqual(an({ typ: "qualitaet", min: 2 }), { min: 2, max: 3 });
  assert.deepEqual(an({ typ: "qualitaet", min: 2, max: 2 }), { min: 2, max: 2 });
});

test("Erichs Fall: zwei Qualitaetstage sind fuer den Laeufer der Standard — ohne Ausdauerkern deckt sie erst die Wochenzahl", () => {
  const MEMBER = new Date("2026-01-05T00:00:00Z");
  // Eine normale LIT-Woche suchen (keine Blockwoche im Zyklus ohne Ausdauerkern, keine Entlastungswoche).
  const profil = (trainingSkeleton, sport = "laufsport") => ({ sport, level: "amateur", memberSince: MEMBER, birthYear: 1990, weeklyGoalHours: 8.5, trainingSkeleton });
  let mo = "2026-11-16";
  const heute = "2026-11-15";
  const standard = (m, sport) => baueWochenKontext({ profile: profil(null, sport), races: [], heute, aktivitaeten: [] }).soll(m, shiftIsoDate(m, 6));
  while (istBlockwoche(MEMBER, mo, "amateur", "hyrox") || standard(mo).ausnahmen.length > 0) mo = shiftIsoDate(mo, 7);
  // Seit dem 16.11.2026 plant Laufen kontinuierlich (lib/grundmodell.ts): 6-10 h tragen 2-3 Reize, jede Woche.
  assert.deepEqual(standard(mo).qualitaet, { min: 2, max: 3 }, "Laufen, 6-10 h: der Mindestkatalog");
  assert.deepEqual(standard(mo, "hyrox").qualitaet, { min: 1, max: 1 }, "ohne Ausdauerkern: ein Reiz je LIT-Woche");

  const tag = (i, title, sessionTyp, durationMin = 60) => ({ date: shiftIsoDate(mo, i), title, detail: "", durationMin, sessionTyp });
  const zwei = [tag(0, "Grundlage", "z1z2"), tag(1, "Schwelle 3x12", "schwelle"), tag(2, "Grundlage", "z1z2"), tag(3, "Kraft", "kraft", 45), tag(4, "4x4 ueber der Schwelle", "hit"), tag(5, "Long Run", "z1z2", 95), tag(6, "Ruhetag", "ruhe", 0)];
  const OHNE_HISTORIE = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
  const harte = (plan, sk, sport = "laufsport") =>
    pruefePlan(plan, OHNE_HISTORIE, baueWochenKontext({ profile: profil(sk, sport), races: [], heute, aktivitaeten: [] }).kontext).filter((b) => /harte Einheit/.test(b.text));

  const vereinbart = skelett({ wochenregeln: [{ typ: "qualitaet", min: 2, max: 2, grund: "zwei Reize pro Woche" }] });
  // Laufen: zwei Reize sind kein Befund, mit oder ohne Abmachung.
  assert.deepEqual(harte(zwei, null), []);
  assert.deepEqual(harte(zwei, vereinbart), []);
  // Ohne Ausdauerkern ist es Erichs alter Fall: zwei sind eine Warnung, die Wochenzahl deckt sie.
  const ohne = harte(zwei, null, "hyrox");
  assert.equal(ohne.length, 1);
  assert.equal(ohne[0].stufe, "warnung");
  assert.match(ohne[0].text, /2 harte Einheiten, vorgesehen sind hoechstens 1/);
  assert.deepEqual(harte(zwei, vereinbart, "hyrox"), [], "die Zusage ist jetzt gedeckt");
  // Und die Zahl bindet in beide Richtungen: nur EIN Reiz in dieser Woche ist dann der Befund.
  const einer = zwei.map((t) => (t.sessionTyp === "hit" ? { ...t, title: "Grundlage", sessionTyp: "z1z2" } : t));
  // ... und zwar als WARNUNG: eine Abmachung, die nur gegen "zu viel" hielte, hielte die Zusage nicht.
  const zuWenig = harte(einer, vereinbart);
  assert.equal(zuWenig.length, 1);
  assert.equal(zuWenig[0].stufe, "warnung");
  assert.equal(zuWenig[0].wochenregel, "qualitaet");
  assert.match(zuWenig[0].text, /VEREINBART sind 2 je Woche/);
  // Ohne Abmachung: beim Laeufer ein Hinweis (unter dem Standard, aber keine Abmachung gebrochen),
  // ohne Ausdauerkern ist ein Reiz in der LIT-Woche genau der Standard.
  const hinweis = harte(einer, null);
  assert.equal(hinweis.length, 1);
  assert.equal(hinweis[0].stufe, "hinweis");
  assert.match(hinweis[0].text, /1 harte Einheit \(Schwelle oder HIT\) — vorgesehen sind 2 bis 3\. Die Zahl ist die Untergrenze nach Wochenstunden/);
  assert.doesNotMatch(hinweis[0].text, /65:35-Floor/, "die Begruendung des alten Modells gilt hier nicht");
  assert.deepEqual(harte(einer, null, "hyrox"), []);
  // Null: "keine harte Einheit", nicht "keine harte Einheiten".
  const keine = harte(einer.map((t) => (t.sessionTyp === "schwelle" ? { ...t, title: "Grundlage", sessionTyp: "z1z2" } : t)), null);
  assert.match(keine[0].text, /: keine harte Einheit \(Schwelle oder HIT\) — vorgesehen sind 2 bis 3\./);
});

test("Werkzeug: das Schema kennt wochenregeln und wochenregelnAufheben", () => {
  const p = SETTINGS_TOOL.input_schema.properties;
  // "vo2max" ist der Entwicklungsblock fuer Masters (R-83, tests/mastersEntwicklung.test.mjs).
  // "sport" ist eine weitere Sportart je Woche ("Rad 1x pro Woche", tests/sportWochenregel.test.mjs).
  // "block" ist die Blockphase fuer Rad und MTB (seit 17.11.2026, tests/blockphase.test.mjs).
  assert.deepEqual(p.wochenregeln.items.properties.typ.enum, ["kraft", "qualitaet", "vo2max", "sport", "block"]);
  assert.deepEqual(p.wochenregeln.items.required, ["typ"]);
  assert.deepEqual(p.wochenregelnAufheben.items.enum, ["kraft", "qualitaet", "vo2max", "sport", "block"]);
  assert.match(p.wochenregeln.description, /NUR DIESES FELD HAELT EINE WOCHENZAHL/);
  // Der Coach weiss es aus dem System-Prompt: eine Zahl pro Woche gehoert in die Wochenregeln.
  const prompt = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  assert.match(prompt, /EINE ZAHL PRO WOCHE GEHOERT IN DIE WOCHENREGELN, nicht nur ins Gedaechtnis/);
});

test("Werkzeug: die Wochenzahl landet im Skelett und in der Rueckmeldung, eine neue ersetzt die alte, Aufheben nimmt sie weg", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { users } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { getAthleteProfile } = await import("../lib/repo.ts");
  const { executeSettingsTool } = await import("../lib/settingsTool.ts");
  const { todayIsoZurich } = await import("../lib/time.ts");
  const [u] = await db.insert(users).values({ email: `wochenregel-${randomUUID()}@test.local`, name: "Wochenregel" }).returning();
  try {
    await getAthleteProfile(u.id);
    const sonntag = shiftIsoDate(todayIsoZurich(), 6);
    const r = await executeSettingsTool(u.id, {
      reasoning: "Erich: zwei Qualitaetsreize pro Woche; diese Woche keine Kraft",
      wochenregeln: [{ typ: "qualitaet", min: 2, max: 2 }, { typ: "kraft", min: 0, bis: sonntag, grund: "Knie" }],
    });
    assert.match(r, /Wochenzahlen: genau 2 harte Einheiten \(Schwelle\/HIT\) je Woche, dauerhaft \| keine Krafteinheit verlangt je Woche bis/, r);
    const regeln = async () => (await getAthleteProfile(u.id)).trainingSkeleton?.wochenregeln ?? [];
    assert.deepEqual(await regeln(), [{ typ: "qualitaet", min: 2, max: 2 }, { typ: "kraft", min: 0, bis: sonntag, grund: "Knie" }]);

    // Eine neue Zahl derselben Art ersetzt die alte; die andere bleibt.
    await executeSettingsTool(u.id, { reasoning: "doch nur einer", wochenregeln: { typ: "qualitaet", max: 1 } });
    assert.deepEqual(await regeln(), [{ typ: "qualitaet", max: 1 }, { typ: "kraft", min: 0, bis: sonntag, grund: "Knie" }]);

    // Was nicht passt, steht in der Rueckmeldung und aendert nichts.
    const kaputt = await executeSettingsTool(u.id, { reasoning: "Tippfehler", wochenregeln: [{ typ: "qualitaet", min: 9 }] });
    assert.match(kaputt, /NICHT gespeichert/, kaputt);
    assert.equal((await regeln()).length, 2);

    await executeSettingsTool(u.id, { reasoning: "aufheben", wochenregelnAufheben: ["qualitaet", "kraft"] });
    assert.deepEqual(await regeln(), []);
  } finally {
    await db.delete(users).where(eq(users.id, u.id));
  }
});

test("/plan zeigt die Wochenzahlen bei der festen Struktur — in den Worten des Athleten, mit Umlauten", () => {
  assert.equal(wochenregelLabel({ typ: "qualitaet", min: 2, max: 2, bis: "2026-12-06", grund: "x" }), "genau 2 harte Einheiten");
  assert.equal(wochenregelLabel({ typ: "qualitaet", max: 1 }), "höchstens 1 harte Einheit");
  assert.equal(wochenregelLabel({ typ: "qualitaet", max: 0 }), "keine harte Einheit");
  assert.equal(wochenregelLabel({ typ: "kraft", min: 2 }), "mindestens 2 Krafteinheiten");
  assert.equal(wochenregelLabel({ typ: "kraft", min: 0 }), "keine Krafteinheit verlangt");
  for (const r of [{ typ: "qualitaet", max: 1 }, { typ: "kraft", min: 2 }]) assert.doesNotMatch(wochenregelLabel(r), /oe|ue|ae|Schwelle|HIT|dauerhaft/);
  const seite = readFileSync(new URL("../app/plan/page.tsx", import.meta.url), "utf8");
  // Nur was noch gilt, und der Abschnitt erscheint auch, wenn das Skelett NUR eine Wochenzahl traegt.
  assert.match(seite, /const wochenzahlen = \(skelett\?\.wochenregeln \?\? \[\]\)\.filter\(\(r\) => r\.bis == null \|\| r\.bis >= today\)/);
  assert.match(seite, /\(skelett\.ausschluesse \?\? \[\]\)\.length > 0 \|\| wochenzahlen\.length > 0\)/);
  assert.match(seite, /\{wochenregelLabel\(r\)\}/);
});
