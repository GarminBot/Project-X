// Phase 1 aus AUFTRAG-DATENBANK-ALS-ZENTRUM.md: der Standardplan existierte
// nur im Arbeitsspeicher.
//
// generateWeekPlan lief bei JEDEM Seitenaufruf und JEDEM Kontextaufbau neu und
// wurde nie gespeichert. Solange kein individueller Plan existierte, nannte der
// Coach also Einheiten, zu denen es keine Zeile gab — und edit_planned_workouts
// konnte sie nicht anfassen, weil es nichts zum Anfassen gab.
//
// Dieser Test haelt ZUERST fest, was gleich bleiben MUSS: derselbe Plan, dieselbe
// Reihenfolge, dieselbe isCustom-Aussage. Der Umbau darf die Herkunft der Zeilen
// aendern, nicht ihren Inhalt. (Arbeitsregel 6 des Auftragsdokuments.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Nachweislich lokale Datenbank — dieser Test legt Zeilen an.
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
const { athleteProfiles, users, plannedWorkouts } = await import("../db/schema.ts");
// Der oeffentliche Weg seit Phase 2 — dieselbe Funktion, die auch Seiten und
// Kanaele benutzen. getActivePlan/getExtendedPlan sind seither intern.
const { ladePlanSicht } = await import("../lib/plan.ts");
const getActivePlan = ladePlanSicht;
const getExtendedPlan = ladePlanSicht;
const { generateWeekPlan } = await import("../lib/planner.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = todayIsoZurich();
// Ein Konto ohne Wochenplanung ist genau bis zum Sonntag dieser Woche (lib/planFenster.ts).
const { sonntagDerWoche } = await import("../lib/planFenster.ts");
const SONNTAG = sonntagDerWoche(HEUTE);
const TAGE_BIS_SONNTAG = Math.round((Date.parse(`${SONNTAG}T00:00:00Z`) - Date.parse(`${HEUTE}T00:00:00Z`)) / 86_400_000) + 1;
// Die Saat reicht bis zum Sonntag der Vorschau-Woche (saatEnde in lib/plan.ts): 8 bis 14 Tage.
const SAAT = TAGE_BIS_SONNTAG + 7;
// "In n Tagen", aber hoechstens der Sonntag: dort endet der genaue Plan. Am Samstag und
// Sonntag laege "in zwei Tagen" schon in der Vorschau-Woche — die zeigt
// getActivePlan().plan nicht, und isCustom haengt nicht an ihr. Die zwei Tests unten
// waren deshalb an jedem Wochenende rot.
const imGenauen = (tage) => [shiftIsoDate(HEUTE, tage), SONNTAG].sort()[0];

// Der Standardplan von heute bis `bis`, unabhaengig nachgerechnet: ganze Kalenderwochen ab
// Montag, jede mit ihrer Zyklus-Lage, dann der Abstand harter Tage ueber die Wochengrenze
// (lib/planner.ts standardplanMitAbstand). So rechnen Saat und Rueckfall seit dem 16.11.2026
// (lib/plan.ts standardplanBis); vorher begann das Fenster am heutigen Tag.
async function standardplanErwartet(profile, bis = SONNTAG) {
  const { derivedMesocycleWeek, zyklusLage } = await import("../lib/zyklus.ts");
  const { standardplanMitAbstand } = await import("../lib/planner.ts");
  const { wochenMontag } = await import("../lib/time.ts");
  const wochen = [];
  for (let start = wochenMontag(HEUTE); start <= bis; start = shiftIsoDate(start, 7)) {
    wochen.push(
      ...generateWeekPlan(
        profile.sport,
        profile.level,
        derivedMesocycleWeek(profile.memberSince, start),
        start,
        profile.trainingSkeleton,
        zyklusLage(profile.memberSince, start, profile.level).testwoche,
      ),
    );
  }
  return standardplanMitAbstand(wochen.filter((p) => p.date >= HEUTE && p.date <= bis), profile.sport);
}

async function testkonto(felder = {}) {
  const [u] = await db
    .insert(users)
    .values({ email: `saat-${Date.now()}-${Math.floor(performance.now() * 1000)}@example.invalid`, name: "Saat" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({
    userId: u.id,
    sport: "laufsport",
    level: "amateur",
    // memberSince bestimmt die Zyklus-Woche und damit den Inhalt des
    // Standardplans. Fest gesetzt, damit der Test nicht davon abhaengt, wann
    // er laeuft.
    memberSince: new Date("2026-08-03T00:00:00Z"),
    ...felder,
  });
  return u.id;
}

const profilVon = async (userId) =>
  (await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId)))[0];

const zeilen = async (userId) =>
  db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, userId));

test("saatEnde: bis zum Sonntag der Vorschau-Woche, nach der Wochenplanung eine Woche weiter", async () => {
  const { saatEnde } = await import("../lib/plan.ts");
  assert.equal(saatEnde("2026-11-12", null), "2026-11-22", "Do: diese und die naechste Kalenderwoche");
  assert.equal(saatEnde("2026-11-16", null), "2026-11-29", "Mo");
  assert.equal(saatEnde("2026-11-15", null), "2026-11-22", "So vor der Wochenplanung");
  // So nach 18 Uhr mit einem Neuaufbau seither: die naechste Woche ist genau, die Vorschau die danach.
  assert.equal(saatEnde("2026-11-15", new Date("2026-11-15T17:30:00Z")), "2026-11-29");
  assert.equal(saatEnde("2026-11-15", new Date("2026-11-15T16:59:00Z")), "2026-11-22", "17:59 ist noch vor der Wochenplanung");
});

test("Standardplan: der Inhalt bleibt, die Herkunft aendert sich", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);

  // Die Messlatte, unabhaengig nachgerechnet (standardplanErwartet unten).
  const erwartet = await standardplanErwartet(profile);

  await t.test("ohne eigene Zeilen kommt der Standardplan, genau bis Sonntag", async () => {
    // Seit dem 12.11.2026 endet der genaue Teil am Sonntag (lib/planFenster.ts); die
    // Saat selbst deckt weiter 14 Tage, der Rest steht in der Vorschau.
    const { plan, isCustom } = await getActivePlan(userId, profile);
    assert.equal(plan.length, TAGE_BIS_SONNTAG);
    assert.equal(isCustom, false, "ein Standardplan ist kein individueller Plan");
    assert.deepEqual(
      plan.map((p) => `${p.date} ${p.title}`),
      erwartet.map((p) => `${p.date} ${p.title}`),
      "Inhalt und Reihenfolge muessen exakt dem entsprechen, was die Saat rechnet",
    );
  });

  await t.test("der erste Tag ist heute, nicht gestern", async () => {
    // Auf Vercel laeuft der Server in UTC. Ohne uebergebenes Startdatum begann
    // der Plan zwischen 00:00 und 02:00 Zurich GESTERN — und das Dashboard
    // sucht die heutige Einheit ueber das Datum, faende also keine.
    const { plan } = await getActivePlan(userId, profile);
    assert.equal(plan[0].date, HEUTE);
    assert.equal(plan[0].status, "heute");
  });

  await t.test("die Vorschau schliesst luecklos an", async () => {
    const { plan, roughPlan } = await getExtendedPlan(userId, profile);
    assert.equal(plan.length, TAGE_BIS_SONNTAG);
    assert.equal(roughPlan.length, 7, "die Vorschau ist genau die naechste Kalenderwoche");
    assert.equal(roughPlan[0].date, shiftIsoDate(SONNTAG, 1), "der Montag folgt direkt auf den Sonntag");
    const alle = [...plan, ...roughPlan].map((p) => p.date);
    assert.equal(new Set(alle).size, SAAT, "jeder Tag bis zum Sonntag der Vorschau-Woche, keiner doppelt");
  });
});

test("Waehrend des Kennenlernens wird NICHT gesaet", async (t) => {
  // Sportart und Level stehen dort noch nicht fest — eine Saat waere veraltet,
  // bevor der Athlet sie sieht. Es gilt der Notfall-Pfad, wie vor Phase 1.
  const userId = await testkonto({ coachIntroCompleted: false });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);

  const { plan, isCustom } = await getActivePlan(userId, profile);
  assert.equal(plan.length, TAGE_BIS_SONNTAG, "der Plan wird trotzdem angezeigt (genau bis Sonntag)");
  assert.equal(isCustom, false);
  assert.equal((await zeilen(userId)).length, 0, "aber es entsteht keine Zeile");
  assert.equal(plan[0].id, undefined, "und damit auch keine id zum Anfassen");
});

test("Die Rueckfaelle halten den Abstand ueber die Wochengrenze wie die Saat", async (t) => {
  // Schluessel-Tage am Montag und am Sonntag: liegt am Sonntag ein harter Tag, macht die Saat
  // den Montag danach locker (48 h, lib/planner.ts standardplanMitAbstand). Rechnete der
  // Rueckfall die Vorschau-Woche erst ab Montag, bliebe dieser Montag hart.
  const { normalisiereSkelett } = await import("../lib/skeleton.ts");
  const skelett = normalisiereSkelett({
    eintraege: [{ tag: "Mo", rolle: "schluessel" }, { tag: "So", rolle: "schluessel" }],
    gesetztAm: "2026-11-01T00:00:00.000Z",
    quelle: "chat",
  });
  const userId = await testkonto({ coachIntroCompleted: true, trainingSkeleton: skelett });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);
  const kurz = (liste) => liste.map((p) => `${p.date} ${p.title} ${p.sessionTyp}`);
  const hart = (p) => p?.sessionTyp === "hit" || p?.sessionTyp === "schwelle";

  const ohneZeile = await ladePlanSicht(userId, profile, [], [], []);
  const sonntag = ohneZeile.plan.at(-1);
  const montag = ohneZeile.roughPlan[0];
  if (hart(sonntag)) assert.ok(!hart(montag), `nach dem harten Sonntag ist der Montag locker: ${kurz([sonntag, montag]).join(" | ")}`);

  const gesaet = await getExtendedPlan(userId, profile);
  assert.ok(gesaet.plan.every((p) => p.id), "jetzt gesaet");
  assert.deepEqual(kurz(ohneZeile.plan), kurz(gesaet.plan), "genauer Teil");
  assert.deepEqual(kurz(ohneZeile.roughPlan), kurz(gesaet.roughPlan), "Vorschau-Woche");
});

test("Nach dem Kennenlernen steht der Standardplan in der Datenbank", async (t) => {
  const userId = await testkonto({ coachIntroCompleted: true });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);

  await t.test("der erste Aufruf saet bis zum Sonntag der Vorschau-Woche", async () => {
    assert.equal((await zeilen(userId)).length, 0, "vorher ist nichts da");
    await getActivePlan(userId, profile);
    const nachher = await zeilen(userId);
    assert.equal(nachher.length, SAAT, "diese und die naechste Kalenderwoche, so weit wie /plan zeigt");
    assert.ok(
      nachher.every((z) => z.herkunft === "standard"),
      "alles Saat, keine Abmachung",
    );
  });

  await t.test("jede angezeigte Einheit hat jetzt eine id — der Kern von Phase 1", async () => {
    const { plan, roughPlan } = await getExtendedPlan(userId, profile);
    for (const p of [...plan, ...roughPlan]) {
      assert.ok(p.id, `${p.date} hat keine id — der Coach koennte sie nicht aendern`);
    }
  });

  await t.test("eine Saat ist trotzdem kein individueller Plan", async () => {
    const { isCustom, roughIsCustom } = await getExtendedPlan(userId, profile);
    assert.equal(isCustom, false, "sonst behauptet der Coach, der Plan sei fuer ihn gemacht");
    assert.equal(roughIsCustom, false);
  });

  await t.test("der Inhalt ist derselbe wie vorher", async () => {
    const erwartet = await standardplanErwartet(profile);
    const { plan } = await getActivePlan(userId, profile);
    assert.deepEqual(
      plan.map((p) => `${p.date} ${p.title}`),
      erwartet.map((p) => `${p.date} ${p.title}`),
      "die Saat darf den Plan nicht veraendern, nur festhalten",
    );
  });

  await t.test("die Rueckfaelle ohne Zeile zeigen denselben Plan wie die Saat", async () => {
    // getActivePlan und getExtendedPlan rechnen ohne Planzeile selbst (Notfall). Sie muessen
    // dasselbe zeigen wie die Saat, nur ohne ids — bis zum 16.11.2026 rechneten sie ab heute,
    // die Saat in Kalenderwochen ab Montag mit Abstand.
    const kurz = (liste) => liste.map((p) => `${p.date} ${p.title} ${p.sessionTyp}`);
    const gesaet = await getExtendedPlan(userId, profile);
    const ohneZeile = await ladePlanSicht(userId, profile, [], [], []);
    assert.ok(ohneZeile.plan.length > 0 && ohneZeile.plan.every((p) => !p.id), "der Rueckfall hat keine ids");
    assert.deepEqual(kurz(ohneZeile.plan), kurz(gesaet.plan), "genauer Teil");
    assert.deepEqual(kurz(ohneZeile.roughPlan), kurz(gesaet.roughPlan), "Vorschau-Woche");
  });

  await t.test("ein zweiter Aufruf saet nicht nochmal", async () => {
    await getActivePlan(userId, profile);
    await getExtendedPlan(userId, profile);
    assert.equal((await zeilen(userId)).length, SAAT, "sonst waechst der Plan bei jedem Seitenaufruf");
  });
});

test("R-35: eine gesaete Einheit ist uhr-tauglich, ausser sie ist es nicht", async (t) => {
  const userId = await testkonto({ coachIntroCompleted: true, sport: "laufsport" });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);
  await getActivePlan(userId, profile);
  const alle = await zeilen(userId);

  await t.test("Trainingstage gehen als 'bereit fuer die Uhr' rein", () => {
    const training = alle.filter((z) => z.sessionTyp !== "ruhe" && z.sessionTyp !== "fix");
    assert.ok(training.length > 0, "Voraussetzung: es gibt Trainingstage");
    for (const z of training) {
      assert.equal(z.watchEligible, true, `${z.date} (${z.sessionTyp}) sollte pushbar sein`);
      assert.equal(z.watchStatus, "pending_approval");
      assert.ok(z.watchPlan?.sport, "ohne Sportart nimmt Garmin das Workout nicht an");
      // Die Schrittfolge entsteht erst beim Push aus dem detail-Text — genau
      // wie bei einer vom Coach gesetzten Einheit.
      assert.deepEqual(z.watchPlan.steps, []);
    }
  });

  await t.test("Krafttraining wird als 'strength' gepusht, nicht als Lauf", () => {
    const kraft = alle.filter((z) => z.sessionTyp === "kraft");
    assert.ok(kraft.length > 0, "der Amateur-Laufplan enthaelt Krafttage");
    for (const z of kraft) assert.equal(z.watchPlan.sport, "strength");
  });

  await t.test("Laufeinheiten als 'running'", () => {
    const laufen = alle.filter((z) => !["ruhe", "fix", "kraft"].includes(z.sessionTyp));
    for (const z of laufen) assert.equal(z.watchPlan.sport, "running");
  });

  await t.test("Ruhetage gehoeren nicht auf die Uhr", () => {
    for (const z of alle.filter((z) => z.sessionTyp === "ruhe")) {
      assert.equal(z.watchEligible, false);
      assert.equal(z.watchPlan, null);
      assert.equal(z.watchStatus, "none");
    }
  });
});

test("Ohne eindeutige Uhr-Sportart wird nicht geraten", async (t) => {
  // Fuer hyrox, fitness, fussball, mx und ski gibt es keinen belastbaren
  // Garmin-Trainingstyp. Lieber keine Uhr-Einheit als eine, die unter der
  // falschen Trainingsart landet und die Statistik verfaelscht.
  const userId = await testkonto({ coachIntroCompleted: true, sport: "fussball" });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);
  await getActivePlan(userId, profile);
  const alle = await zeilen(userId);

  const ausdauer = alle.filter((z) => !["ruhe", "fix", "kraft"].includes(z.sessionTyp));
  assert.ok(ausdauer.length > 0);
  for (const z of ausdauer) {
    assert.equal(z.watchEligible, false, `${z.date}: die Sportart waere geraten`);
  }
  // Krafttraining ist trotzdem eindeutig — es haengt nicht an der Sportart.
  for (const z of alle.filter((z) => z.sessionTyp === "kraft")) {
    assert.equal(z.watchPlan?.sport, "strength");
  }
});

test("Fuenf gleichzeitige Aufrufe saeen genau einen Plan", async (t) => {
  // Der eigentliche Fall: mehrere Vercel-Invocations, jede mit eigenem
  // Prozessspeicher. Ohne Reservierung entstehen fuenf Plaene uebereinander.
  const userId = await testkonto({ coachIntroCompleted: true });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);

  await Promise.all(Array.from({ length: 5 }, () => getActivePlan(userId, profile)));

  const alle = await zeilen(userId);
  assert.equal(alle.length, SAAT, `${alle.length} Zeilen statt ${SAAT} — die Reservierung greift nicht`);
  const proTag = new Map();
  for (const z of alle) proTag.set(z.date, (proTag.get(z.date) ?? 0) + 1);
  assert.ok([...proTag.values()].every((n) => n === 1), "kein Tag doppelt");
});

test("Die Saat fuellt leere Tage und laesst belegte in Ruhe", async (t) => {
  const userId = await testkonto({ coachIntroCompleted: true });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);

  // Ein Plan, der heute beginnt, aber nach vier Tagen aufhoert — und einen
  // bewusst freien Tag in der Mitte hat.
  const geplant = [0, 1, 3, 4].map((v) => shiftIsoDate(HEUTE, v));
  await db.insert(plannedWorkouts).values(
    geplant.map((d) => ({
      userId,
      date: d,
      day: "X",
      title: "Vom Coach",
      detail: "60 Min locker.",
      status: "geplant",
      sessionTyp: "z1z2",
      durationMin: 60,
    })),
  );

  await getExtendedPlan(userId, profile);
  const alle = await zeilen(userId);
  const luecke = shiftIsoDate(HEUTE, 2);

  await t.test("das Fenster ist danach lueckenlos", () => {
    // Ein ungeplanter Tag ist in diesem Projekt keine Entscheidung: ein
    // bewusst freier Tag ist eine Ruhetag-ZEILE (normalisierePlan ergaenzt
    // sie, `clear` im Chat legt sie an). Eine echte Luecke heisst "hier wurde
    // nie geplant" — und genau die soll die Saat schliessen.
    assert.equal(alle.length, SAAT, "jeder Tag bis zum Sonntag der Vorschau-Woche, keiner offen");
    assert.equal(alle.filter((z) => z.date === luecke).length, 1, "auch der Tag zwischen den Plantagen");
    assert.equal(alle.find((z) => z.date === luecke).herkunft, "standard");
  });

  await t.test("die Zeilen des Coachs bleiben unveraendert", () => {
    for (const d of geplant) {
      const z = alle.find((x) => x.date === d);
      assert.equal(z.title, "Vom Coach");
      assert.equal(z.herkunft, "coach");
    }
  });

  await t.test("und der Plan gilt weiterhin als individuell", async () => {
    const { isCustom } = await getActivePlan(userId, profile);
    assert.equal(isCustom, true, "eine Saat daneben macht ihn nicht zum Standardplan");
  });
});

test("Krank gemeldet: die Saat legt kein Training in den Stopp und nichts Hartes in den Plan", async (t) => {
  const userId = await testkonto({ coachIntroCompleted: true });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const { healthMetrics } = await import("../db/schema.ts");
  await db.insert(healthMetrics).values({ userId, source: "Manuell", date: HEUTE, tagesDetail: { symptome: { Fieber: 3 } } });
  const profile = await profilVon(userId);

  // Gegenstueck: ohne die Meldung hat derselbe Rhythmus harte Tage.
  const HART = new Set(["schwelle", "hit"]);
  const ohne = await standardplanErwartet(profile, shiftIsoDate(HEUTE, SAAT - 1));
  assert.ok(ohne.some((p) => HART.has(p.sessionTyp)), "der Standardplan haette sonst harte Einheiten");

  const sicht = await getExtendedPlan(userId, profile);
  const alle = await zeilen(userId);
  assert.equal(alle.length, SAAT, "jeder Tag hat weiter genau eine Zeile");
  assert.deepEqual(alle.filter((z) => HART.has(z.sessionTyp)).map((z) => z.title), []);
  for (const tag of [HEUTE, shiftIsoDate(HEUTE, 1)]) {
    assert.equal(alle.find((z) => z.date === tag).sessionTyp, "ruhe", `${tag}: kein Training mit Fieber`);
  }
  assert.ok(alle.every((z) => z.herkunft === "standard"), "es bleibt der Standardplan");
  assert.ok(alle.filter((z) => z.sessionTyp === "ruhe").every((z) => z.watchPlan === null), "ein Ruhetag geht nicht auf die Uhr");
  assert.deepEqual([...sicht.plan, ...sicht.roughPlan].filter((p) => HART.has(p.sessionTyp)).map((p) => p.title), []);
  // Keine Meldung ueber eine Aenderung: er hat die harten Einheiten nie gesehen.
  const { setzeKrankheitDurch } = await import("../lib/krankheitAblauf.ts");
  assert.deepEqual(await setzeKrankheitDurch(userId, { ohneUhr: true }), [], "das Netz dahinter findet nichts mehr");
  const { ungemeldeteAenderungen } = await import("../lib/planProtokoll.ts");
  assert.deepEqual(await ungemeldeteAenderungen(userId), []);
});

test("Solange er im Kennenlernen ist, zeigt auch der gerechnete Rhythmus krank nichts Hartes", async (t) => {
  const userId = await testkonto({ coachIntroCompleted: false });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const { healthMetrics } = await import("../db/schema.ts");
  await db.insert(healthMetrics).values({ userId, source: "Manuell", date: HEUTE, tagesDetail: { symptome: { Fieber: 3 } } });
  const sicht = await getExtendedPlan(userId, await profilVon(userId));
  const tage = [...sicht.plan, ...sicht.roughPlan];
  assert.ok(tage.length > 0);
  assert.deepEqual(tage.filter((p) => ["schwelle", "hit"].includes(p.sessionTyp)).map((p) => p.title), []);
  assert.equal(tage.find((p) => p.date === HEUTE).sessionTyp, "ruhe");
  assert.equal((await zeilen(userId)).length, 0, "gespeichert wird dabei nichts");
});

test("Eine pausierte Sportart steht nicht in der Saat, der Ersatz traegt seine eigene Uhr-Sportart", async (t) => {
  const userId = await testkonto({
    coachIntroCompleted: true,
    secondarySports: ["radsport"],
    beschwerden: [{ id: "b1", art: "schmerz", ort: "linke Wade", seit: HEUTE, stufe: "pause", sportarten: ["lauf"], status: "offen", verlauf: [{ datum: HEUTE, text: "Stich beim Laufen", schmerz: 5 }] }],
  });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const { normalisiereBeschwerden, sperreAus } = await import("../lib/beschwerden.ts");
  const profile = await profilVon(userId);
  assert.equal(sperreAus(normalisiereBeschwerden(profile.beschwerden), HEUTE).leer, false, "Voraussetzung: die Beschwerde sperrt");
  await getExtendedPlan(userId, profile);
  const aktiv = (await zeilen(userId)).filter((z) => !["ruhe", "kraft"].includes(z.sessionTyp));
  assert.ok(aktiv.length > 0);
  assert.deepEqual(aktiv.filter((z) => z.watchPlan?.sport === "running").map((z) => z.title), [], "kein Lauf auf die Uhr");
});

test("Ein Sportartwechsel wirft die Saat weg, nicht die Abmachungen", async (t) => {
  const userId = await testkonto({ coachIntroCompleted: true });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const { verwerfeVeralteteSaat } = await import("../lib/plan.ts");

  const profile = await profilVon(userId);
  await getActivePlan(userId, profile);

  // Eine Abmachung mitten in der gesaeten Strecke.
  const abmachung = shiftIsoDate(HEUTE, 3);
  const vorher = await zeilen(userId);
  assert.equal(vorher.length, SAAT, "Voraussetzung: es wurde gesaet");
  const eine = vorher.find((z) => z.date === abmachung);
  await db.update(plannedWorkouts).set({ herkunft: "coach", title: "Abgemacht" }).where(eq(plannedWorkouts.id, eine.id));

  await verwerfeVeralteteSaat(userId);
  const nachher = await zeilen(userId);

  assert.equal(nachher.length, 1, "alle Saat-Zeilen ab heute sind weg");
  assert.equal(nachher[0].title, "Abgemacht", "die Abmachung ueberlebt");

  // Und beim naechsten Lesen entsteht die Saat neu — jetzt fuer die neue Lage.
  await getActivePlan(userId, profile);
  const wieder = await zeilen(userId);
  assert.ok(wieder.length > 1, "es wird neu gesaet");
  assert.equal(
    wieder.find((z) => z.date === abmachung).title,
    "Abgemacht",
    "und die Abmachung wird dabei nicht ueberschrieben",
  );
});

test("Aendert der Coach eine gesaete Einheit, ist sie danach seine", async (t) => {
  // Der Kern von Phase 1, an dem echten Werkzeug-Pfad: vorher gab es keine
  // Zeile, die der Coach haette anfassen koennen.
  const userId = await testkonto({ coachIntroCompleted: true });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");

  await getActivePlan(userId, profile);
  const ziel = imGenauen(2);
  const vorher = (await zeilen(userId)).find((z) => z.date === ziel);
  assert.equal(vorher.herkunft, "standard", "Voraussetzung: der Tag ist Saat");

  await executePlanEditTool(userId, {
    operations: [{ action: "set", date: ziel, title: "Longrun", detail: "90 Min ruhig.", sessionTyp: "z1z2", durationMin: 90 }],
  });

  const alle = await zeilen(userId);
  const nachher = alle.filter((z) => z.date === ziel);

  await t.test("dieselbe Zeile wird geaendert, keine zweite angelegt", () => {
    assert.equal(nachher.length, 1);
    assert.equal(nachher[0].id, vorher.id, "die id muss dieselbe bleiben");
    assert.equal(nachher[0].title, "Longrun");
    assert.equal(alle.length, SAAT, "der Plan waechst nicht");
  });

  await t.test("und sie zaehlt ab jetzt als Entscheidung, nicht als Saat", () => {
    // Sonst wuerfe der naechste Sportart- oder Skelettwechsel genau diese
    // Aenderung weg — und der Plan gaelte weiter als blosser Rhythmus.
    assert.equal(nachher[0].herkunft, "coach");
  });

  await t.test("der Plan gilt damit als individuell", async () => {
    const { isCustom } = await getActivePlan(userId, profile);
    assert.equal(isCustom, true);
  });

  await t.test("und ueberlebt das Verwerfen der Saat", async () => {
    const { verwerfeVeralteteSaat } = await import("../lib/plan.ts");
    await verwerfeVeralteteSaat(userId);
    const uebrig = await zeilen(userId);
    assert.equal(uebrig.length, 1);
    assert.equal(uebrig[0].title, "Longrun");
  });
});

test("Ein individueller Plan wird vom Standardplan nicht angetastet", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);

  // Genau EIN Tag, mitten im Fenster: so sieht es aus, wenn der Coach im
  // Gespraech etwas gesetzt hat.
  const derTag = imGenauen(2);
  await db.insert(plannedWorkouts).values({
    userId,
    date: derTag,
    day: "Mi",
    title: "Vereinstraining",
    detail: "Fix, 90 Min.",
    status: "geplant",
    sessionTyp: "fix",
    durationMin: 90,
    pinned: true,
  });

  await t.test("die vereinbarte Einheit ueberlebt und behaelt ihre id", async () => {
    const vorher = (await zeilen(userId)).find((z) => z.date === derTag);
    const { plan } = await getActivePlan(userId, profile);
    const nachher = (await zeilen(userId)).find((z) => z.date === derTag);

    assert.equal(nachher.id, vorher.id, "die Zeile darf nicht ersetzt werden");
    assert.equal(nachher.title, "Vereinstraining");
    assert.equal(nachher.pinned, true, "ein Pin ist eine Abmachung, kein Zwischenstand");

    const imPlan = plan.find((p) => p.date === derTag);
    assert.ok(imPlan, "der vereinbarte Tag muss im Plan auftauchen");
    assert.equal(imPlan.title, "Vereinstraining");
  });

  await t.test("und der Plan gilt als individuell", async () => {
    const { isCustom } = await getActivePlan(userId, profile);
    assert.equal(isCustom, true);
  });
});

// ── Grenze 4: nie in einen Plan des Coachs (24.10.2026) ─────────────────────
//
// Vom 25.08. bis 24.10. hat der naechtliche Planlauf keinen einzigen Tag
// angehaengt: der Pflegelauf (app/api/cron/plan-review/route.ts) liest den Plan
// direkt vor dem Rollen mit ladePlanSicht, und dieses Lesen saete den leeren
// Tag am Ende. Fuer das Rollen war das Fenster damit immer voll, und die
// Vorschau der zweiten Woche wurde bei allen zehn Konten zum Standard-Rhythmus.
// Diese Tests spielen genau diese Reihenfolge an der echten Datenbank nach —
// der Test, der dafuer gefehlt hat.
//
// Seit dem 12.11.2026 rollt nichts mehr (lib/planFenster.ts): die Wochenplanung
// schreibt am Sonntagabend ab Montag das ganze Fenster neu. Die Grenze bleibt
// trotzdem wichtig — eine Saat verdeckte sonst, wie weit der Coach wirklich
// geplant hat, und der Neuaufbau unter PLAN_MIN_COVERAGE_DAYS kaeme nie.
const { replacePlannedWorkouts } = await import("../lib/repo.ts");

async function coachZeilen(userId, tage, herkunft = "coach") {
  await db.insert(plannedWorkouts).values(
    tage.map((v) => ({
      userId,
      date: shiftIsoDate(HEUTE, v),
      day: "X",
      title: herkunft === "coach" ? "Vom Coach" : "Schwelleneinheit",
      detail: "60 Min locker.",
      status: "geplant",
      sessionTyp: "z1z2",
      durationMin: 60,
      herkunft,
    })),
  );
}
const tage = (von, bis) => Array.from({ length: bis - von + 1 }, (_, i) => von + i);

test("Mitternacht in einem Plan des Coachs: der neue Tag bleibt leer", async (t) => {
  const userId = await testkonto({ coachIntroCompleted: true, planPhaseLabel: "Grundlage" });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);
  // So sieht das Fenster kurz nach Mitternacht aus: 13 Tage geplant, der
  // vierzehnte ist gerade neu dazugekommen und hat noch keine Zeile.
  await coachZeilen(userId, tage(0, 12));

  // Genau der Aufruf des Pflegelaufs vor der Entscheidung — ohne vorgeladene Zeilen.
  const sicht = await ladePlanSicht(userId, profile);
  const alle = await zeilen(userId);

  await t.test("es wird nichts gesaet", () => {
    assert.equal(alle.filter((z) => z.herkunft === "standard").length, 0, "vorher: der Tag 14 als Standard");
    assert.equal(alle.length, 13);
  });

  await t.test("und die Abdeckung sagt, wie weit der Coach geplant hat", () => {
    // Daran haengt planRefreshNeed (PLAN_MIN_COVERAGE_DAYS) — das Netz, falls die
    // Wochenplanung ausfaellt. Eine Saat am Ende haette es zugedeckt.
    assert.equal(sicht.customCoverageUntil, shiftIsoDate(HEUTE, 12));
  });
});

test("Saat, die schon in einem Plan des Coachs steht, ist ein Platzhalter — die naechste Planung ersetzt sie", async (t) => {
  // Alains Fenster am 24.10.: acht Tage vom Coach, sechs Tage Saat.
  const userId = await testkonto({ coachIntroCompleted: true, planPhaseLabel: "Grundlage" });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);
  await coachZeilen(userId, tage(0, 7));
  await coachZeilen(userId, tage(8, 13), "standard");

  await t.test("der Plan schreibt ab seinem ersten Tag ueber die Saat hinweg", async () => {
    // So schreibt die Wochenplanung (ab dem Montag) und jeder Neuaufbau (ab heute):
    // ueber replacePlannedWorkouts. Bis zum 12.11.2026 ersetzte das Rollen die Saat
    // drei Tage je Nacht; jetzt verschwindet sie mit der naechsten Planung ganz.
    const ab = shiftIsoDate(HEUTE, 8);
    await replacePlannedWorkouts(
      userId,
      tage(8, 13).map((v) => ({ date: shiftIsoDate(HEUTE, v), day: "X", title: "Neu geplant", detail: "45 Min locker.", sessionTyp: "z1z2", durationMin: 45 })),
      ab,
    );
    const nachher = await zeilen(userId);
    assert.equal(nachher.filter((z) => z.herkunft === "standard").length, 0, "Saat ueberlebt die Planung");
    assert.equal(nachher.filter((z) => z.date >= ab && z.title === "Neu geplant").length, 6);
    assert.equal(nachher.filter((z) => z.date < ab && z.title === "Vom Coach").length, 8, "vor dem ersten Tag bleibt alles stehen");
    // Fuer den Test darunter wieder der Ausgangszustand.
    await db.delete(plannedWorkouts).where(eq(plannedWorkouts.userId, userId));
    await coachZeilen(userId, tage(0, 7));
    await coachZeilen(userId, tage(8, 13), "standard");
  });

  await t.test("und bis dahin sieht der Coach sie als Platzhalter", async () => {
    const { buildAthleteContext } = await import("../lib/coach.ts");
    const sicht = await ladePlanSicht(userId, profile);
    assert.equal(sicht.isCustom, true);
    assert.equal(sicht.roughIsCustom, true, "gemischte Woche: Tag 7 ist vom Coach");
    const kontext = buildAthleteContext({
      profile,
      garmin: null,
      memory: [],
      activities: [],
      healthDays: [],
      zyklusTage: [],
      races: [],
      eigenePrognose: null,
      plan: sicht.plan,
      roughPlan: sicht.roughPlan,
      macroOutlook: sicht.macroOutlook,
      planIsCustom: sicht.isCustom,
      planSource: sicht.source,
      planRoughIsCustom: sicht.roughIsCustom,
    });
    const saat = tage(8, 13).map((v) => shiftIsoDate(HEUTE, v)).join(", ");
    assert.match(kontext, new RegExp(`an ${saat} nur Platzhalter aus dem Standard-Rhythmus`));
  });
});

test("Ein Plan des Coachs ohne zweite Woche zeigt keine gerechnete", async (t) => {
  // Nur nach einer Woche ausgefallener Laeufe. Vorher stand dort der
  // Standard-Rhythmus aus generateWeekPlan — Platzhalter ohne Zeile.
  const userId = await testkonto({ coachIntroCompleted: true, planPhaseLabel: "Grundlage" });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);
  // Seit dem 12.11.2026 ist die zweite Woche die naechste KALENDERWOCHE (die
  // Vorschau ab Montag): der Coach hat nur bis zu diesem Sonntag geplant.
  await coachZeilen(userId, tage(0, TAGE_BIS_SONNTAG - 1));

  const sicht = await ladePlanSicht(userId, profile);

  await t.test("keine zweite Woche, keine Saat", async () => {
    assert.equal(sicht.roughPlan.length, 0);
    assert.equal((await zeilen(userId)).length, TAGE_BIS_SONNTAG);
  });

  await t.test("und die Abdeckung sagt ehrlich, wie weit der Plan reicht", () => {
    assert.equal(sicht.customCoverageUntil, SONNTAG);
  });
});

test("Wer den Standardplan hat, bekommt ihn weiter ganz — auch nach einer Aenderung im Chat", async (t) => {
  // Ohne Phase vom Coach (erster Neuaufbau ausstehend oder "Zurueck zum
  // Standardplan") gilt Grenze 4 nicht. Siehe auch "Die Saat fuellt leere
  // Tage und laesst belegte in Ruhe" oben.
  const userId = await testkonto({ coachIntroCompleted: true });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);
  await coachZeilen(userId, [3]);

  await ladePlanSicht(userId, profile);
  const alle = await zeilen(userId);

  await t.test("die Saat steht um den geaenderten Tag herum", () => {
    assert.equal(alle.length, SAAT);
    assert.equal(alle.filter((z) => z.herkunft === "standard").length, SAAT - 1);
  });
  // Die Wochenplanung fasst sie nicht an: sie plant nur Konten mit einer Phase vom
  // Coach (lib/wochenplanung.ts, tests/wochenplanung.test.mjs).
});

test("REVIEW-BEFUND: Verschieben in einem Plan des Coachs laesst kein Loch und stoesst keinen Neuaufbau an", async (t) => {
  // "heute keine Zeit, schieb es auf morgen": vorher fuellte die Saat den
  // geraeumten Tag mit dem Standardplan, ohne sie waere er ein Loch — die
  // Abdeckung endete dort, und planRefreshNeed meldete "noch kein Plan".
  const userId = await testkonto({
    coachIntroCompleted: true,
    planPhaseLabel: "Grundlage",
    planLastRegeneratedAt: new Date(Date.now() - 2 * 86_400_000),
  });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);
  await coachZeilen(userId, tage(0, 13));
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const { planRefreshNeed } = await import("../lib/plan.ts");

  // Morgen steht schon eine Einheit: sie faellt nur weg, wenn er es sagt (R-148) — hier sagt er es.
  await executePlanEditTool(userId, { operations: [{ action: "clear", date: shiftIsoDate(HEUTE, 1) }, { action: "move", date: HEUTE, toDate: shiftIsoDate(HEUTE, 1) }] });
  const sicht = await ladePlanSicht(userId, profile);
  const alle = await zeilen(userId);

  await t.test("heute steht ein Ruhetag, keine Saat", () => {
    const heute = alle.filter((z) => z.date === HEUTE);
    assert.equal(heute.length, 1);
    assert.equal(heute[0].title, "Ruhetag");
    assert.equal(alle.filter((z) => z.herkunft === "standard").length, 0);
  });

  await t.test("die Abdeckung reicht weiter bis zum Fensterende", () => {
    assert.equal(sicht.customCoverageUntil, shiftIsoDate(HEUTE, 13));
  });

  await t.test("kein Neuaufbau", () => {
    const need = planRefreshNeed(profile, sicht.customCoverageUntil, HEUTE);
    assert.equal(need.needed, false, need.reason);
  });
});

test("REVIEW-BEFUND: ein Plan des Coachs mit leerer erster Woche zeigt keinen gerechneten Rhythmus", async (t) => {
  // Nur nach einer Woche ohne Planlauf und Neuaufbau (Anbieter weg, Notbremse).
  // Vorher kam der Notfall-Zweig: 14 Tage generateWeekPlan, als "coach"
  // ausgewiesen, und der Planlauf haette sie als Vorgabe abgeschrieben.
  const userId = await testkonto({ coachIntroCompleted: true, planPhaseLabel: "Grundlage" });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });
  const profile = await profilVon(userId);
  await coachZeilen(userId, [-2, -1]);

  const sicht = await ladePlanSicht(userId, profile);

  await t.test("erste und zweite Woche leer, nichts gesaet", async () => {
    assert.equal(sicht.plan.length, 0);
    assert.equal(sicht.roughPlan.length, 0);
    assert.equal((await zeilen(userId)).filter((z) => z.date >= HEUTE).length, 0);
  });

  await t.test("die fehlende Abdeckung stoesst den Neuaufbau an", async () => {
    const { planRefreshNeed } = await import("../lib/plan.ts");
    assert.equal(planRefreshNeed(profile, sicht.customCoverageUntil, HEUTE).needed, true);
  });
});
