// Feste Vereinbarungen ueber Anzahl und Tageszeit — der Befund vom 26.10.2026.
//
// Zwei Athleten, ein Muster: die Abmachung stand im Gedaechtnis, nicht im
// Wochenskelett, und niemand pruefte den Plan dagegen.
//
//   Erich: "Di und Do Doppeltag — morgens Lauf, abends Kraft" (22.10.). Das
//   Skelett trug Di und Do als EINE Grundlage. Der Chat sah die Abmachung nicht
//   (17 von 46 Erinnerungen), der naechtliche Plan konnte keinen Doppeltag
//   schreiben und ueberschrieb beim Ausbauen des 29.10. den Morgenlauf mit der
//   Abend-Kraft. Am 03.11. und 05.11. stand je nur eine Einheit.
//
//   Noe: "Di-Do keine Doppeleinheit (ausser gekoppelt Di nachmittag)" und
//   "morgens Di-Fr kein Training". Sechs Neuaufbauten in 26 Minuten, und im
//   Ergebnis Kraft am Dienstagmorgen. Das Skelett kannte nur "keine harte
//   Einheit" als Schranke.
//
// Die Nachbarn dieses Befunds stehen in eigenen Dateien: der Nachtlauf ohne
// Doppeltag (planRollDoppeltag), das Gedaechtnis im Chat (gedaechtnisVoll) und
// Noes MX-Dienstag nach "Von vorne beginnen" (neustartSkelett).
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

const { normalisiereSkelett, mergeSkelett, renderSkelett, pruefeVereinbarungen, vereinbarungenAuftrag } = await import("../lib/skeleton.ts");
const { pruefePlan } = await import("../lib/planSanity.ts");
const { normalisierePlan } = await import("../lib/planNormalize.ts");

// Noes Abmachung vom 26.10.2026, so wie das Werkzeug sie jetzt speichert.
const NOE = normalisiereSkelett({
  eintraege: [
    { tag: "Mo", rolle: "ruhe" },
    { tag: "Fr", rolle: "ruhe" },
  ],
  ausschluesse: [
    ...["Mi", "Do"].map((tag) => ({ tag, was: "doppel" })),
    ...["Di", "Mi", "Do", "Fr"].map((tag) => ({ tag, was: "vormittag" })),
  ],
  gesetztAm: "2026-10-26T17:41:00.000Z",
  quelle: "chat",
});

// Erichs Abmachung vom 22.10.2026 als Skelett: Di und Do je ein Paar.
const ERICH = normalisiereSkelett({
  eintraege: [
    { tag: "Mo", rolle: "ruhe" },
    { tag: "Di", slot: "am", rolle: "schluessel", sport: "laufsport" },
    { tag: "Di", slot: "pm", rolle: "athletik" },
    { tag: "Do", slot: "am", rolle: "grundlage", sport: "laufsport" },
    { tag: "Do", slot: "pm", rolle: "athletik" },
    { tag: "Fr", rolle: "grundlage", sport: "radsport" },
    { tag: "So", rolle: "ruhe" },
  ],
  gesetztAm: "2026-10-22T04:52:00.000Z",
  quelle: "chat",
});

const z = (date, title, extra = {}) => ({ date, title, detail: "", durationMin: 60, sessionTyp: "z1z2", ...extra });

test("Skelett: die zwei neuen Schranken ueberleben die Normalisierung, Unbekanntes nicht", () => {
  assert.deepEqual(
    NOE.ausschluesse.map((a) => `${a.tag}|${a.was}`).sort(),
    ["Di|vormittag", "Do|doppel", "Do|vormittag", "Fr|vormittag", "Mi|doppel", "Mi|vormittag"],
    "zwei Arten am selben Tag bleiben beide",
  );
  const s = normalisiereSkelett({ eintraege: [], ausschluesse: [{ tag: "Mi", was: "nachts" }, { tag: "Mi", was: "doppel" }, { tag: "Mi", was: "doppel" }] });
  assert.deepEqual(s.ausschluesse, [{ tag: "Mi", was: "doppel" }], "unbekannte Art weg, Doppeltes entdoppelt");
});

test("Skelett: Aufheben trifft genau eine Art", () => {
  const mit = mergeSkelett(null, [], [], {
    ausschluesse: [
      { tag: "Fr", was: "intensitaet" },
      { tag: "Fr", was: "doppel" },
    ],
  });
  const ohneIntensitaet = mergeSkelett(mit, [], [], { ausschluesseEntfernen: [{ tag: "Fr", was: "intensitaet" }] });
  assert.deepEqual(ohneIntensitaet.ausschluesse, [{ tag: "Fr", was: "doppel" }], "'freitags wieder Schwelle' nimmt die Doppel-Schranke nicht mit");
  // Der alte Aufruf mit blossem Wochentag meint weiter "keine harte Einheit".
  const alt = mergeSkelett(mit, [], [], { ausschluesseEntfernen: ["Fr"] });
  assert.deepEqual(alt.ausschluesse, [{ tag: "Fr", was: "doppel" }]);
});

test("Kontext: das Skelett nennt Doppeltage und beide Schranken ausdruecklich", () => {
  const erich = renderSkelett(ERICH);
  assert.match(erich, /Doppeltage \(vereinbart\): an Di, Do stehen ZWEI Einheiten/);
  const noe = renderSkelett(NOE);
  assert.match(noe, /Hoechstens EINE Einheit \(keine Doppeleinheit\) an Mi, Do/);
  assert.match(noe, /Nie vormittags an Di, Mi, Do, Fr/);
  assert.doesNotMatch(noe, /steht NIE eine harte Einheit/, "eine Doppel-Schranke ist kein Intensitaets-Verbot");
});

test("Pruefung: Noes Dienstagmorgen und ein zweiter Mittwoch werden gefunden, die gekoppelte Einheit nicht", () => {
  const plan = [
    z("2026-10-27", "Krafttraining (Maximalkraft) + Longride (Z1/Z2)", { startTime: "13:00", durationMin: 150 }), // Di gekoppelt
    z("2026-10-28", "Lockere Einheit", { slot: "am" }), // Mi
    z("2026-10-28", "Kraft", { slot: "pm", sessionTyp: "kraft" }),
    z("2026-11-01", "Krafttraining", { slot: "am", sessionTyp: "kraft" }), // So — Doppel erlaubt
    z("2026-11-01", "Lockere Ausfahrt", { slot: "pm" }),
    z("2026-11-03", "Krafttraining", { slot: "am", sessionTyp: "kraft" }), // Di — vormittags
    z("2026-11-03", "Longride", { slot: "pm", durationMin: 210 }),
    z("2026-11-04", "Fahrtspiel", { startTime: "07:30" }), // Mi — Startzeit vor 12
    z("2026-11-05", "Schwelle", { startTime: "12:00", sessionTyp: "schwelle" }), // Do — genau 12 ist erlaubt
  ];
  const v = pruefeVereinbarungen(NOE, plan);
  assert.deepEqual(
    v.map((x) => `${x.datum}|${x.art}`),
    ["2026-10-28|doppel", "2026-10-28|vormittag", "2026-11-03|vormittag", "2026-11-04|vormittag"],
  );
  assert.match(v[0].text, /Mi 28\.10\.: 2 Einheiten .* hoechstens EINE Einheit/);
});

test("Pruefung: Erichs fehlende Haelfte am 03.11. und 05.11. wird gefunden", () => {
  const plan = [
    z("2026-10-27", "Sub-Schwelle-Intervalle", { slot: "am", sessionTyp: "schwelle" }),
    z("2026-10-27", "Kraft — praeventiv", { slot: "pm", sessionTyp: "kraft" }),
    z("2026-11-03", "VO2max — Ronnestad-Kurzintervalle", { sessionTyp: "hit" }),
    z("2026-11-05", "Kraft — Maximalkraft", { sessionTyp: "kraft" }),
    z("2026-11-02", "Ruhetag", { sessionTyp: "ruhe", durationMin: 0 }),
  ];
  const v = pruefeVereinbarungen(ERICH, plan);
  assert.deepEqual(v.map((x) => `${x.datum}|${x.art}`), ["2026-11-03|doppeltag", "2026-11-05|doppeltag"]);
  assert.match(v[0].text, /Di 03\.11\.: nur eine Einheit geplant — vereinbart ist ein Doppeltag \(am: schluessel \(laufsport\), pm: athletik\)/);
});

test("Pruefung: was der Athlet selbst vereinbart hat, ein Ruhetag und ein Einsteiger bleiben aussen vor", () => {
  assert.deepEqual(pruefeVereinbarungen(ERICH, [z("2026-11-03", "Ruhetag — Infekt", { sessionTyp: "ruhe", durationMin: 0 })]), [], "bewusster Ruhetag ist kein vergessenes Paar");
  assert.deepEqual(
    pruefeVereinbarungen(NOE, [z("2026-10-28", "A", { slot: "am", pinned: true }), z("2026-10-28", "B", { slot: "pm", pinned: true })]),
    [],
    "vom Athleten gepinnt — seine Entscheidung",
  );
  assert.deepEqual(pruefeVereinbarungen(ERICH, [z("2026-11-03", "Lockerer Lauf")], "einsteiger"), [], "Einsteiger: 8.4 macht aus dem Paar eine Einheit");
});

test("Auftrag ans Kontextende: genau die Tage dieser Planung, je Abmachung eine Zeile", () => {
  const daten = Array.from({ length: 14 }, (_, i) => new Date(Date.UTC(2026, 9, 26 + i)).toISOString().slice(0, 10));
  const noe = vereinbarungenAuftrag(NOE, daten);
  assert.match(noe, /^\n\n## Feste Vereinbarungen fuer diese Planung\n/);
  assert.match(noe, /- Mi 28\.10\., Do 29\.10\., Mi 04\.11\., Do 05\.11\.: hoechstens EINE Einheit/);
  assert.match(noe, /- Di 27\.10\., Mi 28\.10\., Do 29\.10\., Fr 30\.10\., Di 03\.11\.,.*: nichts vor 12 Uhr/);
  assert.match(noe, /- Mo 26\.10\., Fr 30\.10\., Mo 02\.11\., Fr 06\.11\.: Ruhetag\./);
  const erich = vereinbarungenAuftrag(ERICH, daten);
  // Die Rolle "schluessel" heisst seit dem 16.11.2026 "ein Qualitaetsreiz der Woche" (lib/skeleton.ts ROLLE_AUFTRAG).
  assert.match(erich, /- Di 27\.10\., Di 03\.11\.: zwei Einheiten, zwei Eintraege mit slot "am" und "pm" \(am: ein Qualitaetsreiz der Woche .*\(laufsport\); pm: Kraft\/Athletik\)/);
  assert.match(erich, /- Do 29\.10\., Do 05\.11\.: zwei Einheiten/);
  // Nur Tage, die geplant werden — der rollende Tag bekommt nur seinen.
  assert.doesNotMatch(vereinbarungenAuftrag(ERICH, ["2026-11-05"]), /Di 03\.11\./);
  // Nichts zu sagen, nichts zu wiederholen.
  assert.equal(vereinbarungenAuftrag(normalisiereSkelett({ eintraege: [{ tag: "Mi", rolle: "grundlage" }] }), daten), "");
  assert.equal(vereinbarungenAuftrag(null, daten), "");
});

test("Plan-Pruefung: Verstoesse sind Fehler, das fehlende Paar eine Warnung, und die Doppel-Schranke ist kein Intensitaets-Verbot", () => {
  const realitaet = { einheiten: 0, gruppen: [] };
  const noe = pruefePlan(
    [z("2026-10-28", "Schwelle", { slot: "am", sessionTyp: "schwelle" }), z("2026-10-28", "Kraft", { slot: "pm", sessionTyp: "kraft" })],
    realitaet,
    { skelett: NOE },
  );
  const struktur = noe.filter((b) => b.art === "struktur");
  assert.ok(struktur.some((b) => b.stufe === "fehler" && /hoechstens EINE Einheit/.test(b.text)));
  assert.ok(struktur.some((b) => b.stufe === "fehler" && /vormittags/.test(b.text)));
  assert.ok(!struktur.some((b) => /keine harte Einheit/.test(b.text)), "Mi hat 'hoechstens eine', nicht 'keine harte'");
  const erich = pruefePlan([z("2026-11-03", "VO2max", { sessionTyp: "hit" })], realitaet, { skelett: ERICH, varianten: { level: "amateur" } });
  assert.ok(erich.some((b) => b.art === "struktur" && b.stufe === "warnung" && /Doppeltag/.test(b.text)));
});

test("Normalisierung: an einem 'nie vormittags'-Tag verliert eine Einzel-Einheit Morgen-Slot und fruehe Startzeit — ein Paar und eine Vereinbarung nicht", () => {
  const { workouts, bericht } = normalisierePlan(
    [
      { date: "2026-11-03", day: "Di", title: "Kraft", detail: "", watchEligible: true, slot: "am", startTime: "07:00", sessionTyp: "kraft", durationMin: 60 },
      { date: "2026-11-04", day: "Mi", title: "A", detail: "", watchEligible: true, slot: "am", sessionTyp: "z1z2", durationMin: 60 },
      { date: "2026-11-04", day: "Mi", title: "B", detail: "", watchEligible: true, slot: "pm", sessionTyp: "kraft", durationMin: 60 },
      { id: "gepinnt", date: "2026-11-05", day: "Do", title: "Vereinbart", detail: "", watchEligible: true, slot: "ganztags", startTime: "08:00", sessionTyp: "z1z2", durationMin: 60 },
    ],
    { von: "2026-11-03", tage: 3, skelett: NOE },
  );
  const di = workouts.find((w) => w.date === "2026-11-03");
  assert.equal(di.slot, "ganztags");
  assert.equal(di.startTime, null);
  assert.deepEqual(workouts.filter((w) => w.date === "2026-11-04").map((w) => w.slot), ["am", "pm"], "welche weichen muss, entscheidet der Coach");
  assert.equal(workouts.find((w) => w.id === "gepinnt").startTime, "08:00", "vereinbart bleibt unangetastet");
  assert.deepEqual(bericht.vormittagBereinigt, ["2026-11-03"]);
  // Ohne Schranke aendert sich nichts an einer Startzeit.
  const { workouts: frei } = normalisierePlan(
    [{ date: "2026-11-03", day: "Di", title: "Kraft", detail: "", watchEligible: true, startTime: "07:00", sessionTyp: "kraft", durationMin: 60 }],
    { von: "2026-11-03", tage: 1, skelett: ERICH },
  );
  assert.equal(frei[0].startTime, "07:00");
});

test("Werkzeug: 'keine Doppeleinheit' und 'nie vormittags' landen im Skelett und in der Rueckmeldung", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { users } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { getAthleteProfile } = await import("../lib/repo.ts");
  const { executeSettingsTool } = await import("../lib/settingsTool.ts");
  const [u] = await db.insert(users).values({ email: `vereinbarung-${randomUUID()}@test.local`, name: "Vereinbarung" }).returning();
  try {
    await getAthleteProfile(u.id);
    const r = await executeSettingsTool(u.id, {
      reasoning: "Noe: Di-Do keine Doppeleinheiten, morgens Di-Fr kein Training",
      keineDoppelAn: ["Mi", "Do"],
      nieVormittagsAn: ["Di", "Mi", "Do", "Fr"],
    });
    assert.match(r, /hoechstens eine Einheit an Mi, Do/);
    assert.match(r, /nie vormittags an Di, Mi, Do, Fr/);
    const p = await getAthleteProfile(u.id);
    assert.deepEqual(p.trainingSkeleton.ausschluesse.map((a) => `${a.tag}|${a.was}`).sort(), ["Di|vormittag", "Do|doppel", "Do|vormittag", "Fr|vormittag", "Mi|doppel", "Mi|vormittag"]);
    // Gezielt aufheben: nur Mi darf wieder zwei, der Vormittag bleibt gesperrt.
    await executeSettingsTool(u.id, { reasoning: "Mi wieder zwei", keineDoppelAufheben: ["Mi"] });
    const q = await getAthleteProfile(u.id);
    assert.ok(!q.trainingSkeleton.ausschluesse.some((a) => a.tag === "Mi" && a.was === "doppel"));
    assert.ok(q.trainingSkeleton.ausschluesse.some((a) => a.tag === "Mi" && a.was === "vormittag"));
  } finally {
    await db.delete(users).where(eq(users.id, u.id));
  }
});

// Seit dem 23.12.2026 (lib/planAenderung.ts): zuerst die Rueckfrage, gespeichert erst auf seinen belegten Wunsch.
test("Werkzeug: zwei Einheiten auf einem 'hoechstens eine'-Tag speichert es erst auf seinen Wunsch", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const { todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");
  let tag = shiftIsoDate(todayIsoZurich(), 1);
  while (weekdayShortZurich(tag) !== "Mi") tag = shiftIsoDate(tag, 1);
  const id = randomUUID();
  await db.insert(users).values({ id, email: `doppel-${id}@test.invalid`, name: "Doppel" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "radsport", level: "amateur", coachIntroCompleted: true, trainingSkeleton: NOE });
  try {
    const operations = [
      { action: "set", date: tag, slot: "am", title: "Lockere Ausfahrt", detail: "60 Min locker", durationMin: 60, sessionTyp: "z1z2" },
      { action: "set", date: tag, slot: "pm", title: "Kraft", detail: "45 Min", durationMin: 45, sessionTyp: "kraft" },
    ];
    const abgelehnt = await executePlanEditTool(id, { operations });
    assert.match(abgelehnt, /^Nichts geändert/);
    assert.match(abgelehnt, /hoechstens EINE Einheit/);
    const antwort = await executePlanEditTool(id, { operations: operations.map((o) => ({ ...o, aufWunsch: "diese Woche mach ich beides" })) }, "Doch, diese Woche mach ich beides.");
    assert.match(antwort, /^Direkt im Trainingsplan geändert/);
    assert.match(antwort, /Gespeichert, weil er es so will\. Nenn ihm in dieser Antwort einmal, was es kostet/);
    assert.match(antwort, /hoechstens EINE Einheit/);
    assert.match(antwort, /vormittags/);
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});

test("Neuaufbau: der zweite Versuch zaehlt nur, was wirklich geschrieben wuerde", async () => {
  const { vereinbarungsVerstoesseImVorschlag } = await import("../lib/plan.ts");
  const vorschlag = [
    z("2026-10-28", "Lockere Ausfahrt", { slot: "am" }), // Mi: zwei Einheiten
    z("2026-10-28", "Kraft", { slot: "pm", sessionTyp: "kraft" }),
    z("2026-10-29", "Schwelle", { startTime: "07:00", sessionTyp: "schwelle" }), // Do: nur die Uhrzeit — behebt Regel 0c
    z("2026-10-30", "Ruhetag", { sessionTyp: "ruhe", durationMin: 0 }),
    z("2026-11-04", "Vom Modell", { slot: "am" }), // Mi: vereinbart, das Modell wird verdraengt
  ];
  const vereinbart = [{ id: "pin", date: "2026-11-04", title: "Vereinbarte Ausfahrt", slot: "ganztags", startTime: "18:00", sessionTyp: "z1z2", durationMin: 90 }];
  const v = vereinbarungsVerstoesseImVorschlag(vorschlag, vereinbart, NOE, "amateur", { von: "2026-10-26", tage: 14 });
  assert.deepEqual(v.map((x) => `${x.datum}|${x.art}`), ["2026-10-28|doppel", "2026-10-28|vormittag"]);
  assert.deepEqual(vereinbarungsVerstoesseImVorschlag(vorschlag, vereinbart, null, "amateur", { von: "2026-10-26", tage: 14 }), [], "ohne Skelett nichts zu pruefen");
});

test("Verdrahtung: der Neuaufbau (auch als Wochenplanung) haengt die Vereinbarungen ans Kontextende", () => {
  // Den Nachtlauf (lib/planRoll.ts), der sie fuer seine Tage eigens anhaengte, gibt es seit dem 12.11.2026 nicht mehr.
  const ohneKommentare = (s) => s.split("\n").filter((l) => !/^\s*(\/\/|\*)/.test(l)).join("\n");
  const plan = ohneKommentare(readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8"));
  assert.match(plan, /gelaendeGrenzen \+\s*vereinbarungenAuftrag\(profile\.trainingSkeleton, planDaten, planLevel, \{ ohnePaar: wettkampfDaten\(races\) \}\) \+\s*wochenAuftrag \+\s*beschwerdenAuftrag\(profile\.beschwerden, today\)\s*\+\s*krankheitsAuftrag\(krankheit, today\);/, "Neuaufbau: die Vereinbarungen stehen am Kontextende, es folgen nur der Wochenvertrag und die Sperren (Beschwerden, Krankheit)");
  // planDaten sind genau die Tage des Fensters, das geschrieben wird (lib/planFenster.ts).
  assert.match(plan, /const planDaten = fensterTage\(fenster\);/);
  assert.match(plan, /generatePlanFromKnowledge\(\s*context \+ korrektur,\s*fenster,\s*budgetEndetUm \? budgetEndetUm - SCHREIBRESERVE_MS : undefined,/, "Neuaufbau: der zweite Versuch bekommt den Befund und laesst Zeit zum Schreiben");
});

// ── Runde 2: Befunde der unabhaengigen Pruefung vom 26.10.2026 ──────────────

// Ein Doppeltag, dessen Abendhaelfte ein fester Termin ist (Vereinstraining).
const DO_FIX = normalisiereSkelett({
  eintraege: [
    { tag: "Do", slot: "am", rolle: "grundlage" },
    { tag: "Do", slot: "pm", rolle: "fix", hinweis: "Vereinstraining 19:30" },
  ],
  ausfaelle: [{ datum: "2026-11-05", tag: "Do", slot: "pm", grund: "Trainer hat abgesagt" }],
  gesetztAm: "2026-10-01T00:00:00Z",
  quelle: "chat",
});

test("Abgesagt heisst abgesagt: faellt die feste Haelfte aus, ist der Tag kein Doppeltag", () => {
  const plan = [z("2026-10-29", "Lockerer Lauf"), z("2026-11-05", "Lockerer Lauf")];
  assert.deepEqual(pruefeVereinbarungen(DO_FIX, plan).map((v) => v.datum), ["2026-10-29"], "der 05.11. ist abgesagt — kein Paar verlangt");
  const auftrag = vereinbarungenAuftrag(DO_FIX, ["2026-10-29", "2026-11-05"]);
  assert.match(auftrag, /- Do 29\.10\.: zwei Einheiten/);
  assert.doesNotMatch(auftrag, /05\.11\.: zwei Einheiten/);
  assert.doesNotMatch(auftrag, /05\.11\.[^\n]*fester Termin/, "der abgesagte Termin steht nicht als Vorgabe am Kontextende");
});

test("Wettkampftag: dort verlangt weder die Pruefung noch der Auftrag ein Paar", async () => {
  const { wettkampfDaten } = await import("../lib/skeleton.ts");
  const tage = wettkampfDaten([{ date: "2026-11-05", kind: "wettkampf" }, { date: "2026-11-03", kind: "lager" }]);
  assert.deepEqual([...tage], ["2026-11-05"], "ein Lager ist kein Wettkampftag");
  const plan = [z("2026-11-05", "Stadtlauf 10 km", { sessionTyp: "wettkampf" })];
  assert.equal(pruefeVereinbarungen(ERICH, plan).length, 1, "ohne Angabe: fehlendes Paar");
  assert.deepEqual(pruefeVereinbarungen(ERICH, plan, "amateur", { ohnePaar: tage }), []);
  assert.doesNotMatch(vereinbarungenAuftrag(ERICH, ["2026-11-05"], "amateur", { ohnePaar: tage }), /zwei Einheiten/);
  // Und auf /plan: dieselbe Ausnahme ueber den Pruef-Kontext.
  const befunde = pruefePlan(plan, { einheiten: 0, gruppen: [] }, { skelett: ERICH, wettkampfDaten: tage });
  assert.ok(!befunde.some((b) => b.vereinbarung === "doppeltag"));
});

test("Normalisierung: an einem 'hoechstens eine'-Tag ersetzt der feste Termin die eigene Einheit, statt ein Paar zu bilden", () => {
  const MI_FIX = normalisiereSkelett({
    eintraege: [{ tag: "Mi", rolle: "fix", hinweis: "Vereinstraining 18:00" }],
    ausschluesse: [{ tag: "Mi", was: "doppel" }, { tag: "Mi", was: "vormittag" }],
  });
  const { workouts, bericht } = normalisierePlan(
    [{ date: "2026-10-28", day: "Mi", title: "Kraft", detail: "45 Min", watchEligible: true, sessionTyp: "kraft", durationMin: 45 }],
    { von: "2026-10-28", tage: 1, skelett: MI_FIX },
  );
  assert.equal(workouts.length, 1, "nur der Termin");
  assert.match(workouts[0].title, /^Vereinstraining/);
  assert.deepEqual(bericht.fixErsetzt, ["2026-10-28"]);
  assert.deepEqual(pruefeVereinbarungen(MI_FIX, workouts), [], "nichts vormittags, nichts doppelt");
});

test("Neuaufbau: die Pruefung des Vorschlags laeuft durch die echte Normalisierung", async () => {
  const { vereinbarungsVerstoesseImVorschlag } = await import("../lib/plan.ts");
  // Nur "nie vormittags" (kein doppel) und ein fester Abendtermin: Regel 2
  // haengt den Termin an und schiebt die eigene Einheit auf den Morgen. Erst
  // die Normalisierung erzeugt also den Verstoss — die Pruefung muss ihn sehen.
  const MI = normalisiereSkelett({
    eintraege: [{ tag: "Mi", rolle: "fix", hinweis: "Vereinstraining 18:00" }],
    ausschluesse: [{ tag: "Mi", was: "vormittag" }],
  });
  const v = vereinbarungsVerstoesseImVorschlag([z("2026-10-28", "Kraft", { sessionTyp: "kraft" })], [], MI, "amateur", { von: "2026-10-28", tage: 1 });
  assert.deepEqual(v.map((x) => `${x.datum}|${x.art}`), ["2026-10-28|vormittag"]);
});

test("Neuaufbau: der zweite Vorschlag zaehlt nur mit weniger Verstoessen UND denselben Tagen", async () => {
  const { nimmZweitenVorschlag } = await import("../lib/plan.ts");
  const tage = (...d) => d.map((date) => ({ date }));
  assert.equal(nimmZweitenVorschlag(tage("2026-10-27", "2026-10-28"), 2, tage("2026-10-27", "2026-10-28"), 0), true);
  assert.equal(nimmZweitenVorschlag(tage("2026-10-27", "2026-10-28"), 2, tage("2026-10-27"), 0), false, "der betroffene Tag fehlt einfach");
  assert.equal(nimmZweitenVorschlag(tage("2026-10-27"), 1, tage("2026-10-27"), 1), false, "nicht besser");
});

test("Skelett: eine Tageshaelfte neben einem ganzen Tag wird ein Paar — neben einem Ruhetag ersetzt sie ihn", () => {
  const alt = normalisiereSkelett({ eintraege: [{ tag: "Di", rolle: "grundlage", sport: "laufsport" }, { tag: "Mo", rolle: "ruhe" }] });
  const paar = mergeSkelett(alt, [{ tag: "Di", slot: "pm", rolle: "athletik" }]);
  assert.deepEqual(
    paar.eintraege.filter((e) => e.tag === "Di").map((e) => `${e.slot}|${e.rolle}`),
    ["am|grundlage", "pm|athletik"],
    "'Di bleibt Lauf, dazu abends Kraft'",
  );
  const mo = mergeSkelett(alt, [{ tag: "Mo", slot: "pm", rolle: "athletik" }]);
  assert.deepEqual(mo.eintraege.filter((e) => e.tag === "Mo").map((e) => e.rolle), ["athletik"], "kein Paar aus Ruhetag und Kraft");
});

test("Werkzeug: 'Di bleibt Lauf, dazu abends Kraft' macht im Skelett aus dem Dienstag ein Paar", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { getAthleteProfile } = await import("../lib/repo.ts");
  const { executeSettingsTool } = await import("../lib/settingsTool.ts");
  const id = randomUUID();
  await db.insert(users).values({ id, email: `haelfte-${id}@test.invalid`, name: "Haelfte" });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    trainingSkeleton: normalisiereSkelett({ eintraege: [{ tag: "Di", rolle: "grundlage", sport: "laufsport" }], gesetztAm: "2026-10-04T00:00:00Z", quelle: "chat" }),
  });
  try {
    const r = await executeSettingsTool(id, { reasoning: "Di abends Kraft dazu", trainingSkeleton: [{ tag: "Di", slot: "pm", rolle: "athletik" }] });
    assert.match(r, /Di am grundlage, Di pm athletik/);
    const p = await getAthleteProfile(id);
    assert.deepEqual(p.trainingSkeleton.eintraege.map((e) => `${e.tag}|${e.slot}|${e.rolle}`), ["Di|am|grundlage", "Di|pm|athletik"]);
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});
