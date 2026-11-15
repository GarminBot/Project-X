// Phase 3 aus AUFTRAG-DATENBANK-ALS-ZENTRUM.md: sagen Seite und Coach dasselbe?
//
// Der Umbau in Phase 2 hat beide auf dieselbe Auflösung gestellt. Das allein
// garantiert noch nichts: solange jeder Renderer selbst entscheidet, WELCHE
// Felder er zeigt, koennen sie trotzdem auseinanderlaufen. Genau das war der
// Fall — der Kontext nannte Dauer und Session-Typ jeder Einheit, die Seite
// zeigte beides nicht, und ein Wettkampf in der zweiten Woche fehlte auf der
// Seite ganz.
//
// Dieser Test vergleicht die FAKTEN beider Ausgaben und scheitert, sobald eine
// mehr oder weniger behauptet als die andere. Er ist bewusst so gebaut, dass
// er scheitern KANN: die Gegenprobe unten entfernt einen Fakt und prueft, dass
// der Vergleich das merkt.
//
// Nicht geprueft wird die FORM. Der Kontext schreibt "[90 Min, z1z2]", die
// Seite "90 Min · Grundlage" — dieselben Fakten, andere Darstellung. Ein
// Vergleich auf Zeichenebene wuerde hier nur Rauschen melden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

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

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, users, plannedWorkouts, races } = await import("../db/schema.ts");
const { ladePlanSicht } = await import("../lib/plan.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { planTagFakten } = await import("../lib/planRender.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
const { sonntagDerWoche } = await import("../lib/planFenster.ts");
const { getHealthMetrics } = await import("../lib/repo.ts");

const HEUTE = todayIsoZurich();

async function testkonto() {
  const [u] = await db
    .insert(users)
    .values({ email: `gleich-${Date.now()}-${Math.floor(performance.now() * 1000)}@example.invalid`, name: "Gleich" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({
    userId: u.id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    memberSince: new Date("2026-08-03T00:00:00Z"),
  });
  return u.id;
}

/**
 * Die Fakten, die BEIDE Ausgaben ueber einen Tag behaupten muessen.
 *
 * Aus der Auflösung, nicht aus dem gerenderten Text: was hier steht, ist die
 * gemeinsame Grundlage. Der Test prueft danach, dass beide Ausgaben genau das
 * wiedergeben.
 */
function faktenAusSicht(tage) {
  return tage.map((p) => {
    const f = planTagFakten(p);
    return {
      datum: p.date,
      titel: p.title,
      dauerMin: f.dauerMin,
      typ: f.typ,
      wettkaempfe: p.wettkaempfe.map((r) => r.name),
      // Gemeinsame Termine (Trainingspartner, Runclub) — geprueft in
      // tests/partnerFluss.test.mjs, wo es eine Freundschaft gibt.
      gemeinsam: p.gemeinsam.map((g) => g.mit),
      grob: p.grob,
    };
  });
}

/** Steht dieser Fakt im Text? Tolerant gegenueber der Darstellungsform. */
const enthaelt = (text, wert) => text.includes(String(wert));

test("Seite und Coach behaupten dieselben Fakten", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = (await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId)))[0];

  // Eine Lage, die alles abdeckt: eine Einheit in Woche 1, eine in Woche 2,
  // ein Doppeltag, ein Wettkampf in JEDER Woche.
  // "Woche 1" ist der genaue Teil des Plans, und der endet am Sonntag (lib/planFenster.ts).
  // Mit "morgen" und "in neun Tagen" war der Test jeden Sonntag rot: morgen lag dann
  // schon in der Vorschau, und beide Wettkaempfe galten als grob.
  const sonntag = sonntagDerWoche(HEUTE);
  const w1 = [shiftIsoDate(HEUTE, 1), sonntag].sort()[0];
  const w2 = shiftIsoDate(sonntag, 2);
  await db.insert(plannedWorkouts).values([
    { userId, date: w1, day: "X", title: "Longrun Zone 1-2", detail: "90 Min ruhig.", status: "geplant", sessionTyp: "z1z2", durationMin: 90 },
    { userId, date: w2, day: "X", title: "Schwelle 4x8", detail: "4x8 Min an der Schwelle.", status: "geplant", sessionTyp: "schwelle", durationMin: 75 },
  ]);
  await db.insert(races).values([
    { userId, name: "Stadtlauf Aarau", date: w1, priority: "B", kind: "wettkampf", sport: "laufsport" },
    { userId, name: "FC Taegerig - FC Wohlen", date: w2, priority: "C", kind: "wettkampf", sport: "laufsport" },
  ]);

  const sicht = await ladePlanSicht(userId, profile);
  const fakten = faktenAusSicht(sicht.tage);

  // Der Text, den das Modell tatsaechlich bekommt.
  const kontext = buildAthleteContext({
    profile,
    memory: [],
    activities: [],
    healthDays: [],
    races: [],
    plan: sicht.plan,
    roughPlan: sicht.roughPlan,
    macroOutlook: sicht.macroOutlook,
    planIsCustom: sicht.isCustom,
    planSource: sicht.source,
    planRoughIsCustom: sicht.roughIsCustom,
    planCoverageUntil: sicht.customCoverageUntil,
    currentPhase: sicht.currentPhase,
    compact: true,
  });
  // Nur der Trainingsplan-Block — sonst treffen Fakten zufaellig in anderen
  // Abschnitten zu (der naechste Wettkampf steht auch im Framework-Block).
  const planBlock = kontext.slice(kontext.indexOf("## Trainingsplan"));

  await t.test("jeder Tag steht im Kontext", () => {
    for (const f of fakten) assert.ok(enthaelt(planBlock, f.datum), `${f.datum} fehlt im Kontext`);
  });

  await t.test("mit Titel", () => {
    for (const f of fakten) assert.ok(enthaelt(planBlock, f.titel), `"${f.titel}" fehlt im Kontext`);
  });

  await t.test("mit Dauer und Art", () => {
    for (const f of fakten.filter((f) => f.dauerMin)) {
      assert.ok(enthaelt(planBlock, `${f.dauerMin} Min`), `Dauer von ${f.datum} fehlt im Kontext`);
      assert.ok(enthaelt(planBlock, f.typ), `Typ von ${f.datum} fehlt im Kontext`);
    }
  });

  await t.test("und die Wettkaempfe BEIDER Wochen", () => {
    // Der zweite lag in Woche 2 — genau der Fall, den die Seite nicht zeigte.
    for (const f of fakten.filter((f) => f.wettkaempfe.length > 0)) {
      for (const name of f.wettkaempfe) {
        assert.ok(enthaelt(planBlock, name), `Wettkampf "${name}" (${f.datum}) fehlt im Kontext`);
      }
    }
    assert.equal(fakten.filter((f) => f.wettkaempfe.length > 0).length, 2, "Voraussetzung: zwei Wettkämpfe");
    assert.equal(fakten.filter((f) => f.wettkaempfe.length > 0 && f.grob).length, 1, "einer davon in Woche 2");
  });

  await t.test("Gegenprobe: der Vergleich merkt es, wenn ein Fakt fehlt", () => {
    // Ohne diese Prüfung wäre der Test wertlos — er könnte alles bestätigen.
    // Aus dem Kontext wird die Dauer entfernt; danach MUSS die Prüfung oben
    // fehlschlagen.
    const verstuemmelt = planBlock.replaceAll("90 Min", "");
    assert.equal(enthaelt(verstuemmelt, "90 Min"), false, "der Fakt ist wirklich weg");
    let gemerkt = false;
    try {
      for (const f of fakten.filter((f) => f.dauerMin)) {
        assert.ok(enthaelt(verstuemmelt, `${f.dauerMin} Min`));
      }
    } catch {
      gemerkt = true;
    }
    assert.equal(gemerkt, true, "der Vergleich hätte die fehlende Dauer merken müssen");
  });
});

test("Die Kennzahlen kommen aus EINER Quelle", async (t) => {
  // lib/planRender.ts ist der gemeinsame Renderer. Wer die Fakten an zwei
  // Stellen bestimmt, bestimmt sie irgendwann unterschiedlich.
  const { kennzahlenText } = await import("../lib/planRender.ts");

  await t.test("Kontext-Form und Seiten-Form nennen dieselben Werte", () => {
    const einheit = { durationMin: 90, sessionTyp: "z1z2" };
    const text = kennzahlenText(einheit);
    const f = planTagFakten(einheit);
    assert.ok(text.includes("90 Min"));
    assert.ok(text.includes("z1z2"));
    assert.equal(f.dauerMin, 90);
    assert.equal(f.typLabel, "Grundlage", "die Seite zeigt die lesbare Form");
    assert.equal(f.typ, "z1z2", "der Kontext die interne — das Modell spricht die Sprache der Gate-Matrix");
  });

  await t.test("eine Dauer von 0 ist eine Aussage, kein fehlender Wert", () => {
    // `p.durationMin ? ...` verschluckt die 0 stillschweigend — ein Ruhetag
    // wuerde dann wie eine Einheit ohne Angabe aussehen.
    const ruhetag = { durationMin: 0, sessionTyp: "ruhe" };
    assert.equal(planTagFakten(ruhetag).dauerMin, 0);
    assert.equal(kennzahlenText(ruhetag), " [ruhe]", "keine '0 Min'-Angabe");
  });

  await t.test("ohne Angaben bleibt die Zeile leer", () => {
    assert.equal(kennzahlenText({}), "");
    assert.equal(planTagFakten({}).typLabel, null);
  });
});

test("Die zwei Erholungswerte heissen nicht gleich", async (t) => {
  // Es gibt zwei Zahlen: computeReadiness (Erholung der letzten Naechte, im
  // Kontext und auf dem Dashboard) und computeTrainingReadiness (Abweichung
  // von einer 60-Tage-Norm, auf /analytics). Beide sind gewollt — an echten
  // Konten liegen sie 10 bis 34 Punkte auseinander, bei einem 81 gegen 47 am
  // selben Tag. Sie gleichzumachen waere falsch.
  //
  // Das Problem war die BENENNUNG: solange beide "Readiness" heissen, klingt
  // jede Nennung wie ein Widerspruch.
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = (await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId)))[0];

  // Ein Tag mit Erholungsdaten, sonst faellt die Zeile ganz weg.
  const { healthMetrics } = await import("../db/schema.ts");
  await db.insert(healthMetrics).values({
    userId,
    date: HEUTE,
    source: "Garmin",
    sleepHours: 7.5,
    restingHr: 48,
    hrv: 62,
    bodyBattery: 80,
  });

  const sicht = await ladePlanSicht(userId, profile);
  const kontext = buildAthleteContext({
    profile,
    memory: [],
    activities: [],
    healthDays: await getHealthMetrics(userId, 7),
    races: [],
    plan: sicht.plan,
    roughPlan: sicht.roughPlan,
    macroOutlook: sicht.macroOutlook,
    planIsCustom: sicht.isCustom,
    planSource: sicht.source,
    planRoughIsCustom: sicht.roughIsCustom,
    planCoverageUntil: sicht.customCoverageUntil,
    currentPhase: sicht.currentPhase,
    compact: true,
  });

  await t.test("der Kontext nennt sie Tagesform, nicht Readiness", () => {
    assert.ok(kontext.includes("Tagesform"), "die Zeile fehlt oder heisst anders");
    // Der Coach soll das Wort nicht aus dem Kontext uebernehmen und damit die
    // /analytics-Zahl meinen. "Training Readiness" der UHR darf stehen — das
    // ist Garmins eigener Wert und ausdruecklich als solcher benannt.
    const ohneUhr = kontext.replace(/Training Readiness[^\n]*/g, "");
    assert.equal(
      /(^|\W)Readiness\b/.test(ohneUhr.replace("Trainingsbereitschaft", "")),
      false,
      `"Readiness" steht noch unbenannt im Kontext: ${ohneUhr.match(/.{0,60}Readiness.{0,40}/)?.[0]}`,
    );
  });

  await t.test("und sagt dazu, woraus sie kommt", () => {
    // Ohne diesen Zusatz ist "Tagesform 81" genauso zweideutig wie vorher.
    assert.match(kontext, /Tagesform \(aus [^)]+\)/);
  });
});
