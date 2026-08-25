// Phase 7 aus AUFTRAG-DATENBANK-ALS-ZENTRUM.md: was der Coach gesehen hat,
// ist nachtraeglich belegbar — und kein Baustein faellt mehr lautlos weg.
//
// ZWEI GETRENNTE PROBLEME.
//
// 1. Der gerenderte Kontext wurde nirgends festgehalten. `coach_last_turn`
//    protokollierte Runden, Werkzeuge, Tokens und Fehler, aber nicht den
//    Inhalt. Bei "der Bot hat X behauptet" liess sich damit nicht
//    unterscheiden, ob X im Kontext stand oder erfunden war — genau die Frage,
//    um die sich mehrere Fehlersuchen gedreht haben.
//
// 2. Jeder der acht Aufrufer sammelte die Bausteine selbst zusammen, und jeder
//    liess andere weg. Zweimal war das ein echter Fehler: die proaktiven
//    Kanaele uebergaben `mealsToday` nicht und behaupteten "heute noch nichts
//    erfasst", obwohl Mahlzeiten vorlagen; die Plan-Erstellung bekam den
//    Kalender nie. Beides faellt nicht auf, weil ein fehlendes optionales Feld
//    weder Typecheck noch Lint stoert.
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
const { athleteProfiles, users, plannedWorkouts, meals } = await import("../db/schema.ts");
const { ladeKontextBausteine, planFelder, beschreibeKontext } = await import("../lib/kontextBausteine.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = todayIsoZurich();

async function testkonto() {
  const [u] = await db
    .insert(users)
    .values({ email: `ktx-${Date.now()}-${Math.floor(performance.now() * 1000)}@example.invalid`, passwordHash: "x", name: "Ktx" })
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

test("Die Bausteine kommen vollstaendig von EINER Stelle", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });

  // Eine Mahlzeit von heute — genau der Baustein, der den proaktiven Kanaelen
  // fehlte und sie "heute noch nichts erfasst" behaupten liess.
  await db.insert(meals).values({
    userId,
    dish: "Haferbrei mit Beeren",
    calories: 450,
    protein: 15,
    carbs: 70,
    fat: 10,
    verdict: "passt",
    tip: "—",
  });

  const b = await ladeKontextBausteine(userId);

  await t.test("jeder Baustein ist da, keiner undefined", () => {
    for (const feld of ["profile", "memory", "activities", "healthDays", "races", "mealsToday", "sicht"]) {
      assert.notEqual(b[feld], undefined, `${feld} fehlt`);
    }
    // garmin und kalender duerfen null sein (kein Geraet, kein Kalender) —
    // aber sie muessen im Objekt vorkommen, sonst hat sie jemand vergessen.
    assert.ok("garmin" in b);
    assert.ok("kalender" in b);
  });

  await t.test("die Mahlzeit von heute ist dabei", () => {
    assert.equal(b.mealsToday.length, 1);
    assert.equal(b.mealsToday[0].dish, "Haferbrei mit Beeren");
  });

  await t.test("und landet im Kontext, statt dass er sie leugnet", () => {
    const text = buildAthleteContext({ ...b, ...planFelder(b.sicht), compact: true });
    assert.ok(text.includes("Haferbrei"), "die Mahlzeit fehlt im Kontext");
    assert.equal(
      /Heute noch nichts erfasst/.test(text),
      false,
      "der Kontext behauptet, es sei nichts erfasst — obwohl eine Mahlzeit vorliegt",
    );
  });

  await t.test("ohneKalender ist eine ENTSCHEIDUNG, kein Vergessen", async () => {
    // Die Chat-Pfade lassen ihn bewusst weg: dort kommt er ueber jetztBlock in
    // den fluechtigen Teil, weil er fremde Handlungen spiegelt. Der Unterschied
    // zu vorher ist, dass es jetzt ein benannter Parameter ist.
    const ohne = await ladeKontextBausteine(userId, { ohneKalender: true, profile: b.profile });
    assert.equal(ohne.kalender, null);
    assert.notEqual(ohne.mealsToday, undefined, "alles andere bleibt vollstaendig");
  });
});

test("Das Zug-Protokoll belegt, was der Coach gesehen hat", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });

  await db.insert(plannedWorkouts).values({
    userId,
    date: shiftIsoDate(HEUTE, 1),
    day: "X",
    title: "Longrun",
    detail: "90 Min.",
    status: "geplant",
    sessionTyp: "z1z2",
    durationMin: 90,
  });

  const b = await ladeKontextBausteine(userId);
  const text = buildAthleteContext({ ...b, ...planFelder(b.sicht), compact: true });
  const planTage = b.sicht.plan.length + b.sicht.roughPlan.length;
  const spur = beschreibeKontext(text, planTage);

  await t.test("die Gesamtlaenge stimmt mit dem echten Text ueberein", () => {
    assert.equal(spur.zeichen, text.length);
  });

  await t.test("jeder Abschnitt ist erfasst, mit seiner Laenge", () => {
    const imText = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    assert.deepEqual(
      spur.abschnitte.map((a) => a.name),
      imText,
      "die Abschnittsliste weicht vom Text ab",
    );
    assert.ok(spur.abschnitte.length >= 5, "zu wenige Abschnitte — die Erkennung greift nicht");
    for (const a of spur.abschnitte) assert.ok(a.zeichen > 0, `${a.name} hat Laenge 0`);
  });

  await t.test("die Laengen summieren sich nicht ueber den Text hinaus", () => {
    const summe = spur.abschnitte.reduce((s, a) => s + a.zeichen, 0);
    assert.ok(summe <= spur.zeichen, `${summe} > ${spur.zeichen} — Abschnitte ueberlappen`);
  });

  await t.test("die Zahl der Plan-Tage steht drin", () => {
    assert.equal(spur.planTage, planTage);
    assert.ok(planTage > 0);
  });

  await t.test("KEINE Gesundheitsdaten im Protokoll", () => {
    // Der Punkt der Struktur-statt-Inhalt-Entscheidung: gemessen ist der volle
    // Kontext 17'700-19'400 Zeichen, die Struktur rund 850 — und sie enthaelt
    // keine Werte, nur Namen und Laengen.
    const json = JSON.stringify(spur);
    assert.equal(json.includes("Longrun"), false, "ein Trainingstitel steht im Protokoll");
    assert.ok(json.length < 3000, `${json.length} Zeichen — zu gross fuer eine Struktur`);
  });

  await t.test('die "heute aufgezeichnet"-Zeile wird festgehalten', () => {
    // Genau diese Zeile war der Kern einer Beschwerde: der Coach sagte
    // dreimal, die Einheit sei "noch nicht vorgeladen", waehrend sie mit Dauer
    // und Puls im Kontext stand. Ab jetzt ist im Nachhinein belegbar, welche
    // der beiden Varianten er gesehen hat.
    assert.equal(typeof spur.heuteAufgezeichnet, "boolean");
    assert.equal(spur.heuteAufgezeichnet, text.includes("Heute BEREITS aufgezeichnet"));
  });

  await t.test("Gegenprobe: ein fehlender Abschnitt faellt auf", () => {
    // Ohne diese Pruefung koennte die Beschreibung alles bestaetigen.
    const ohnePlan = text.replace(/^## Trainingsplan.*$/m, "");
    const kaputt = beschreibeKontext(ohnePlan, planTage);
    assert.ok(
      spur.abschnitte.some((a) => a.name.startsWith("Trainingsplan")),
      "Voraussetzung: der Plan-Abschnitt war da",
    );
    assert.equal(
      kaputt.abschnitte.some((a) => a.name.startsWith("Trainingsplan")),
      false,
      "der fehlende Abschnitt haette auffallen muessen",
    );
  });
});
