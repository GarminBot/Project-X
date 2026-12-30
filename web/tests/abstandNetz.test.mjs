// Die letzte Sicherung der Abstandsregel (lib/wochenvertragNetz.ts): liegt in einem
// GESPEICHERTEN Plan eine harte Einheit zu dicht an einem harten Tag und passt sie an keinen
// anderen Tag der Woche, wird sie eine lockere — ohne Modell, im Planlauf, vor dem Kraft-Netz.
// Und der Neuaufbau erzwingt dasselbe vor dem Schreiben. Das Verschieben davor prueft
// tests/reizNetz.test.mjs.
//
// Gegen die lokale Datenbank: gelesen werden Profil, Wettkaempfe, Aktivitaeten und
// Gesundheitsdaten, geschrieben Planzeilen.
import { test, after } from "node:test";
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

const konten = [];
let db, users, athleteProfiles, activities, races, plannedWorkouts, eq, setPlannedWorkout, getPlannedWorkoutsByDate, erzwingeAbstandImPlan, netzFuerNeuaufbau, abstandVerstoesseAn;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles, activities, races, plannedWorkouts } = await import("../db/schema.ts"));
  ({ eq } = await import("drizzle-orm"));
  ({ setPlannedWorkout, getPlannedWorkoutsByDate } = await import("../lib/repo.ts"));
  ({ erzwingeAbstandImPlan, netzFuerNeuaufbau, abstandVerstoesseAn } = await import("../lib/wochenvertragNetz.ts"));
}
after(async () => {
  if (!LOKAL) return;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

// Heute ist Sonntag, 08.11.2026. Die Woche Mo 09.11. bis So 15.11. liegt davor.
const SA0 = "2026-11-07";
const HEUTE = "2026-11-08";
const MO = "2026-11-09";
const DI = "2026-11-10";
const MI = "2026-11-11";
const DO = "2026-11-12";
const FR = "2026-11-13";
const SA = "2026-11-14";
const SO = "2026-11-15";
const TAG = { [SA0]: "Sa", [HEUTE]: "So", [MO]: "Mo", [DI]: "Di", [MI]: "Mi", [DO]: "Do", [FR]: "Fr", [SA]: "Sa", [SO]: "So" };

async function konto({ skelett = null, geburtsjahr = 1998, level = "einsteiger", sport = "laufsport" } = {}) {
  const id = randomUUID();
  konten.push(id);
  // Montag, 05.01.2026 als Beitritt (der Zyklus zaehlt ab der Registrierung): damit ist
  // fest, welche Wochen Blockwochen sind — fuer "amateur" die ab dem 02.11.2026, die
  // Testwoche ab dem 09.11. nicht. "einsteiger" hat nie eine, und seit dem 16.11.2026
  // auch Laufen, Triathlon, Langlauf, Rad und MTB nicht mehr (lib/grundmodell.ts).
  await db.insert(users).values({ id, email: `abstand-${id}@test.invalid`, name: "Abstand", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(athleteProfiles).values({ userId: id, sport, level, weeklyGoalHours: 6, birthYear: geburtsjahr, coachIntroCompleted: true, trainingSkeleton: skelett });
  return id;
}

async function zeile(id, datum, typ, titel, o = {}) {
  await setPlannedWorkout(id, datum, {
    day: TAG[datum] ?? "x",
    title: titel,
    detail: `${titel} — Text des Coachs`,
    sessionTyp: typ,
    durationMin: o.min ?? (typ === "ruhe" ? 0 : 60),
    arbeitMin: typ === "hit" ? 16 : typ === "schwelle" ? 24 : null,
    slot: o.slot ?? "ganztags",
    watchPlan: o.uhr ? { sport: "running", steps: [{ dummy: true }] } : null,
    startTime: o.start ?? null,
    vereinbart: o.vereinbart === true,
    note: "Test",
  });
}
const typen = async (id, daten) => Object.fromEntries(await Promise.all(daten.map(async (d) => [d, (await getPlannedWorkoutsByDate(id, d)).map((w) => `${w.slot}:${w.sessionTyp}`).join("+")])));

test("Gespeicherter Plan: ohne freien Tag werden die harte Einheit am Vortag eines festen harten Termins und die nach einem vereinbarten Reiz locker", { skip: !LOKAL }, async () => {
  const id = await konto({ skelett: { eintraege: [{ tag: "Mi", rolle: "fix", hinweis: "Matchli (freiwillig)" }] } });
  // Nur der Montag hielte den Abstand, und der ist abgemacht.
  await zeile(id, MO, "z1z2", "Lockerer Dauerlauf", { vereinbart: true });
  await zeile(id, DI, "hit", "VO2max-Intervalle", { uhr: true, start: "18:00", min: 62 });
  await zeile(id, MI, "fix", "Matchli (freiwillig)", { min: 90 });
  await zeile(id, DO, "ruhe", "Ruhetag");
  await zeile(id, FR, "z1z2", "Lockerer Dauerlauf");
  await zeile(id, SA, "schwelle", "Schwellenlauf", { vereinbart: true });
  await zeile(id, SO, "hit", "Bossi-Variation", { min: 65 });

  assert.equal((await abstandVerstoesseAn(id, HEUTE, [DI])).length, 1, "das Edit-Werkzeug sieht denselben Befund");

  const hinweise = await erzwingeAbstandImPlan(id, HEUTE);
  assert.equal(hinweise.length, 2, JSON.stringify(hinweise));
  assert.match(hinweise.join(" | "), /2026-11-10: harte Einheit "VO2max-Intervalle" wird locker/);
  assert.match(hinweise.join(" | "), /2026-11-15: harte Einheit "Bossi-Variation" wird locker/);

  assert.deepEqual(await typen(id, [MO, DI, MI, DO, FR, SA, SO]), {
    [MO]: "ganztags:z1z2",
    [DI]: "ganztags:z1z2",
    [MI]: "ganztags:fix",
    [DO]: "ganztags:ruhe",
    [FR]: "ganztags:z1z2",
    [SA]: "ganztags:schwelle",
    [SO]: "ganztags:z1z2",
  });
  const [di] = await getPlannedWorkoutsByDate(id, DI);
  assert.equal(di.title, "Lockerer Dauerlauf");
  assert.equal(di.detail, "Locker im Grundlagenbereich, gleichmässig und ohne Tempoanteile.");
  assert.equal(di.durationMin, 62, "die Dauer bleibt");
  assert.equal(di.arbeitMin, null);
  assert.equal(di.startTime, "18:00", "die Startzeit bleibt");
  assert.equal(di.pinned, false, "eine Regel ist keine Abmachung");
  assert.equal(di.note, "Angepasst: Abstand harter Tage");
  assert.equal(di.watchEligible, true, "uhr-tauglich bleibt sie");
  assert.deepEqual(di.watchPlan, { sport: "running", steps: [] }, "die alten Schritte gehen nicht mit auf die Uhr");
  const [sa] = await getPlannedWorkoutsByDate(id, SA);
  assert.equal(sa.title, "Schwellenlauf");
  assert.equal(sa.pinned, true);

  // Danach ist nichts mehr zu tun.
  assert.deepEqual(await erzwingeAbstandImPlan(id, HEUTE), []);
  assert.deepEqual(await abstandVerstoesseAn(id, HEUTE, [DI, SO]), []);
});

test("Gespeicherter Plan: der heutige Tag bleibt, was er ist — und beide Seiten vereinbart ebenso", { skip: !LOKAL }, async () => {
  const heuteHart = await konto();
  await zeile(heuteHart, SA0, "schwelle", "Schwellenlauf");
  await zeile(heuteHart, HEUTE, "hit", "VO2max-Intervalle");
  await zeile(heuteHart, MO, "z1z2", "Lockerer Dauerlauf");
  assert.deepEqual(await erzwingeAbstandImPlan(heuteHart, HEUTE), [], "heute hat der Athlet vielleicht schon begonnen");
  assert.deepEqual(await typen(heuteHart, [HEUTE]), { [HEUTE]: "ganztags:hit" });

  // Heute hart, morgen hart: morgen weicht.
  const morgen = await konto();
  await zeile(morgen, HEUTE, "hit", "VO2max-Intervalle");
  await zeile(morgen, MO, "schwelle", "Schwellenlauf");
  assert.equal((await erzwingeAbstandImPlan(morgen, HEUTE)).length, 1);
  assert.deepEqual(await typen(morgen, [HEUTE, MO]), { [HEUTE]: "ganztags:hit", [MO]: "ganztags:z1z2" });

  const beide = await konto();
  await zeile(beide, SA, "schwelle", "Schwellenlauf", { vereinbart: true });
  await zeile(beide, SO, "hit", "VO2max-Intervalle", { vereinbart: true });
  assert.deepEqual(await erzwingeAbstandImPlan(beide, HEUTE), []);
  assert.deepEqual(await typen(beide, [SA, SO]), { [SA]: "ganztags:schwelle", [SO]: "ganztags:hit" });
  assert.equal((await abstandVerstoesseAn(beide, HEUTE, [SO])).length, 1, "gemeldet wird es weiterhin");
});

test("Gespeicherter Plan: an einem Doppeltag weicht nur die harte Haelfte, und ab 45 Jahren gelten 72 Stunden", { skip: !LOKAL }, async () => {
  const paar = await konto();
  await zeile(paar, DI, "schwelle", "Schwellenlauf");
  await zeile(paar, MI, "hit", "VO2max-Intervalle", { slot: "am" });
  await zeile(paar, MI, "kraft", "Kraft", { slot: "pm", min: 40 });
  assert.equal((await erzwingeAbstandImPlan(paar, HEUTE)).length, 1);
  assert.deepEqual(await typen(paar, [DI, MI]), { [DI]: "ganztags:schwelle", [MI]: "am:z1z2+pm:kraft" });
  const kraft = (await getPlannedWorkoutsByDate(paar, MI)).find((w) => w.slot === "pm");
  assert.equal(kraft.title, "Kraft", "die Abendeinheit bleibt unberuehrt");
  // Liegt die harte Einheit am ABEND, bleibt die Morgeneinheit unberuehrt: geschrieben
  // wird der Tagesabschnitt der Zeile, nicht "die Einheit des Tages".
  const abends = await konto();
  await zeile(abends, DI, "schwelle", "Schwellenlauf");
  await zeile(abends, MI, "kraft", "Kraft", { slot: "am", min: 40 });
  await zeile(abends, MI, "hit", "VO2max-Intervalle", { slot: "pm" });
  assert.equal((await erzwingeAbstandImPlan(abends, HEUTE)).length, 1);
  assert.deepEqual(await typen(abends, [MI]), { [MI]: "am:kraft+pm:z1z2" });
  assert.equal((await getPlannedWorkoutsByDate(abends, MI)).find((w) => w.slot === "am").title, "Kraft");

  // 48 h Abstand: unter 45 in Ordnung, ab 45 zu dicht.
  const jung = await konto();
  await zeile(jung, DI, "hit", "VO2max-Intervalle");
  await zeile(jung, DO, "schwelle", "Schwellenlauf");
  assert.deepEqual(await erzwingeAbstandImPlan(jung, HEUTE), []);
  const masters = await konto({ geburtsjahr: 1974 });
  await db.update(athleteProfiles).set({ level: "amateur" }).where(eq(athleteProfiles.userId, masters));
  await zeile(masters, DI, "hit", "VO2max-Intervalle");
  await zeile(masters, DO, "schwelle", "Schwellenlauf");
  const h = await erzwingeAbstandImPlan(masters, HEUTE);
  assert.equal(h.length, 1, JSON.stringify(h));
  const [don] = await getPlannedWorkoutsByDate(masters, DO);
  assert.equal(don.sessionTyp, "z1z2");
  // Ab 45 gelten 72 Stunden: der Donnerstag weicht (48 Stunden haetten ihn stehen lassen).
  assert.equal(don.detail, "Locker im Grundlagenbereich, gleichmässig und ohne Tempoanteile.");

  // Der harte Tag von GESTERN zaehlt auch im gespeicherten Plan: mit 72 Stunden liegt
  // die harte Einheit von morgen zu dicht an ihm.
  const gestern = await konto({ geburtsjahr: 1974, level: "amateur" });
  await zeile(gestern, SA0, "schwelle", "Schwellenlauf");
  await zeile(gestern, MO, "hit", "VO2max-Intervalle");
  const hg = await erzwingeAbstandImPlan(gestern, HEUTE);
  assert.equal(hg.length, 1, JSON.stringify(hg));
  assert.match(hg[0], /2026-11-09/);
});

test("Neuaufbau: vor dem Schreiben wird der Abstand erzwungen — vereinbarte Zeilen bleiben", { skip: !LOKAL }, async () => {
  const id = await konto();
  const tag = (date, sessionTyp, title, extra = {}) => ({ date, day: TAG[date], title, detail: "Text", watchEligible: true, watchSport: "running", slot: "ganztags", sessionTyp, durationMin: 60, arbeitMin: sessionTyp === "hit" ? 16 : sessionTyp === "schwelle" ? 24 : null, ...extra });
  const normalisiert = [
    tag(MO, "z1z2", "Lockerer Dauerlauf"),
    tag(DI, "z1z2", "Lockerer Dauerlauf"),
    tag(MI, "z1z2", "Lockerer Dauerlauf"),
    tag(DO, "ruhe", "Ruhetag", { durationMin: 0 }),
    tag(FR, "z1z2", "Lockerer Dauerlauf"),
    // Mit id: im Gespraech vereinbart.
    tag(SA, "schwelle", "Schwellenlauf", { id: "vereinbart-1" }),
    tag(SO, "hit", "Bossi-Variation"),
  ];
  // Mittwoch ist frei und haelt den Abstand: dorthin kommt sie, und nichts faellt weg.
  const frei = await netzFuerNeuaufbau(id, normalisiert, HEUTE, []);
  assert.deepEqual([frei.abstand, frei.verlegt], [[], ['2026-11-15 → 2026-11-11 ("Bossi-Variation")']]);
  assert.equal(frei.zeilen.find((w) => w.date === MI).title, "Bossi-Variation");
  // Ist der Rest der Woche abgemacht, wird sie locker. Mit Kraft am Montag und Mittwoch: sonst
  // braeuchte das Kraft-Netz den Sonntag, den einzigen freien Tag, fuer die fehlende Kraft.
  const abgemacht = normalisiert.map((w) => (w.date < SA ? { ...w, ...([MO, MI].includes(w.date) ? { sessionTyp: "kraft", title: "Kraft Basis" } : {}), id: `vereinbart-${w.date}` } : w));
  const r = await netzFuerNeuaufbau(id, abgemacht, HEUTE, []);
  assert.deepEqual([r.abstand, r.verlegt], [['2026-11-15 ("Bossi-Variation")'], []]);
  const so = r.zeilen.find((w) => w.date === SO);
  assert.equal(so.sessionTyp, "z1z2");
  assert.equal(so.title, "Lockerer Dauerlauf");
  assert.equal(so.arbeitMin, null);
  assert.equal("fest" in so, false, "das Hilfsfeld geht nicht in die Datenbank");
  const sa = r.zeilen.find((w) => w.date === SA);
  assert.equal(sa.sessionTyp, "schwelle");
  assert.equal(sa.id, "vereinbart-1");

  // Der harte Tag von gestern (vergangene Planzeile) zaehlt fuer den ersten Plantag.
  const mitGestern = await netzFuerNeuaufbau(id, [tag(HEUTE, "hit", "VO2max-Intervalle"), tag(MO, "z1z2", "Lockerer Dauerlauf")], HEUTE, [
    { date: SA0, title: "Schwellenlauf", detail: "", sessionTyp: "schwelle", arbeitMin: 24, durationMin: 60 },
  ]);
  assert.deepEqual(mitGestern.abstand, ['2026-11-08 ("VO2max-Intervalle")']);
  // Ist heute schon etwas aufgezeichnet, bleibt die heutige Zeile, wie sie ist: die
  // Einheit ist gelaufen. Der harte Tag zaehlt dann fuer morgen.
  const gelaufen = await konto();
  await db.insert(activities).values({ userId: gelaufen, date: HEUTE, title: "Intervalle", type: "Lauf", distanceKm: 10, durationMin: 55, source: "Garmin", externalId: `abstand-${gelaufen}` });
  const nachDemTraining = await netzFuerNeuaufbau(gelaufen, [tag(HEUTE, "hit", "VO2max-Intervalle"), tag(MO, "schwelle", "Schwellenlauf"), tag(DI, "z1z2", "Lockerer Dauerlauf")], HEUTE, [
    { date: SA0, title: "Schwellenlauf", detail: "", sessionTyp: "schwelle", arbeitMin: 24, durationMin: 60 },
  ]);
  assert.deepEqual([nachDemTraining.abstand, nachDemTraining.verlegt], [[], ['2026-11-09 → 2026-11-10 ("Schwellenlauf")']], "heute bleibt, morgen weicht auf den naechsten Tag aus");
  assert.equal(nachDemTraining.zeilen.find((w) => w.date === HEUTE).sessionTyp, "hit");
  // Ohne Verstoss bleibt alles, wie es ist.
  const sauber = await netzFuerNeuaufbau(id, [tag(DI, "hit", "VO2max-Intervalle"), tag(DO, "schwelle", "Schwellenlauf")], HEUTE, []);
  assert.deepEqual(sauber.abstand, []);

  // Ist die SPAETERE Einheit vereinbart, weicht die fruehere des Modells — nie die vereinbarte.
  const spaeter = await netzFuerNeuaufbau(id, [tag(SA, "hit", "VO2max-Intervalle"), tag(SO, "schwelle", "Schwellenlauf", { id: "vereinbart-2" })], HEUTE, []);
  assert.deepEqual(spaeter.abstand, ['2026-11-14 ("VO2max-Intervalle")']);
  const so2 = spaeter.zeilen.find((w) => w.date === SO);
  assert.equal(so2.sessionTyp, "schwelle", "die vereinbarte Einheit bleibt hart");
  assert.equal(so2.id, "vereinbart-2");
  assert.equal(spaeter.zeilen.find((w) => w.date === SA).sessionTyp, "z1z2");
});

test("Gespeicherter Plan: Platzhalter des Standardplans zaehlen nicht und werden nie angefasst", { skip: !LOKAL }, async () => {
  const id = await konto();
  const saat = (date, sessionTyp, title) =>
    db.insert(plannedWorkouts).values({ userId: id, date, day: TAG[date], title, detail: "Saat", status: "geplant", sessionTyp, durationMin: 60, arbeitMin: sessionTyp === "hit" ? 16 : null, herkunft: "standard" });
  // Ein harter Platzhalter am Dienstag, die harte Einheit des Coachs am Mittwoch, ein harter Platzhalter am Donnerstag.
  await saat(DI, "hit", "Intervalle (Standard)");
  await zeile(id, MI, "schwelle", "Schwellenlauf");
  await saat(DO, "hit", "Intervalle (Standard)");
  assert.deepEqual(await erzwingeAbstandImPlan(id, HEUTE), []);
  const [mi] = await getPlannedWorkoutsByDate(id, MI);
  assert.equal(mi.sessionTyp, "schwelle", "die Einheit des Coachs weicht keinem Platzhalter");
  const [don] = await getPlannedWorkoutsByDate(id, DO);
  assert.equal(don.herkunft, "standard", "der Platzhalter bleibt Saat — die naechste Planung ersetzt ihn");
  assert.equal(don.sessionTyp, "hit");
});

// ── DER KONTEXT ─────────────────────────────────────────────────────────────
//
// Die Regel selbst ist rein und in tests/harteTage.test.mjs geprueft. Hier steht, dass
// der Kontext, den sie braucht, wirklich aus dem Konto kommt (lib/planPruefKontext.ts):
// ohne diese Tests bliebe alles gruen, wenn dort die Blockwoche oder der feste Termin
// des Skeletts fehlte — und das Netz wuerde nachts Blockwochen zerlegen.
const planTag = (date, sessionTyp, title, extra = {}) => ({ date, day: TAG[date] ?? "x", title, detail: "Text", watchEligible: true, watchSport: "running", slot: "ganztags", sessionTyp, durationMin: 60, arbeitMin: sessionTyp === "hit" ? 16 : sessionTyp === "schwelle" ? 24 : null, ...extra });

test("Kontext: der feste Termin kommt aus dem Skelett — auch wenn der Titel der Zeile die Sportart nicht nennt", { skip: !LOKAL }, async () => {
  const skelett = { eintraege: [{ tag: "Mi", rolle: "fix", sport: "fussball", hinweis: "Training mit der ersten Mannschaft" }] };
  const verein = await konto({ skelett });
  await zeile(verein, DI, "hit", "VO2max-Intervalle");
  // Die Zeile des Modells deckt den Termin ab, getippt als lockere Einheit.
  await zeile(verein, MI, "z1z2", "Training mit der ersten Mannschaft", { min: 90 });
  const h = await erzwingeAbstandImPlan(verein, HEUTE);
  assert.equal(h.length, 1, JSON.stringify(h));
  assert.deepEqual(await typen(verein, [DI, MI]), { [DI]: "ganztags:z1z2", [MI]: "ganztags:z1z2" });
  const [mi] = await getPlannedWorkoutsByDate(verein, MI);
  assert.equal(mi.title, "Training mit der ersten Mannschaft", "der Termin bleibt, wie er ist");

  // Faellt der Termin an diesem Datum aus, ist der Tag nicht hart.
  const abgesagt = await konto({ skelett: { ...skelett, ausfaelle: [{ datum: MI, tag: "Mi", grund: "vom Trainer abgesagt" }] } });
  await zeile(abgesagt, DI, "hit", "VO2max-Intervalle");
  await zeile(abgesagt, MI, "z1z2", "Lockerer Dauerlauf");
  assert.deepEqual(await erzwingeAbstandImPlan(abgesagt, HEUTE), []);

  // Ein Lauftreff ist ein fester Termin, aber nicht von selbst ein harter Tag.
  const treff = await konto({ skelett: { eintraege: [{ tag: "Mi", rolle: "fix", sport: "laufen", hinweis: "Lauftreff" }] } });
  await zeile(treff, DI, "hit", "VO2max-Intervalle");
  await zeile(treff, MI, "fix", "Lauftreff (fix)");
  assert.deepEqual(await erzwingeAbstandImPlan(treff, HEUTE), []);
});

test("Kontext: was gestern aufgezeichnet wurde und hart war, zaehlt — auch ohne Planzeile", { skip: !LOKAL }, async () => {
  const kicker = await konto();
  await db.insert(activities).values({ userId: kicker, date: SA0, title: "Fussball", type: "Fussball", distanceKm: 6, durationMin: 95, source: "Garmin", externalId: `abstand-f-${kicker}` });
  const nachMatch = await netzFuerNeuaufbau(kicker, [planTag(HEUTE, "hit", "VO2max-Intervalle"), planTag(MO, "z1z2", "Lockerer Dauerlauf")], HEUTE, []);
  assert.deepEqual(nachMatch.abstand, ['2026-11-08 ("VO2max-Intervalle")']);
  // Ein lockerer Lauf von gestern ist kein harter Tag.
  const laeufer = await konto();
  await db.insert(activities).values({ userId: laeufer, date: SA0, title: "Dauerlauf", type: "Lauf", distanceKm: 12, durationMin: 70, source: "Garmin", externalId: `abstand-l-${laeufer}` });
  const nachLauf = await netzFuerNeuaufbau(laeufer, [planTag(HEUTE, "hit", "VO2max-Intervalle"), planTag(MO, "z1z2", "Lockerer Dauerlauf")], HEUTE, []);
  assert.deepEqual(nachLauf.abstand, []);
});

test("Kontext: in der Blockwoche und im Trainingslager stehen harte Tage absichtlich dicht — danach gilt der Abstand wieder", { skip: !LOKAL }, async () => {
  // Fuer dieses Konto (Beitritt 05.01.2026, amateur, Hyrox mit eigenem Zyklus) ist die Woche
  // ab dem 02.11.2026 eine Blockwoche.
  const block = await konto({ level: "amateur", sport: "hyrox" });
  for (const d of ["2026-11-03", "2026-11-04", "2026-11-05"]) await zeile(block, d, "hit", "VO2max-Intervalle");
  assert.deepEqual(await erzwingeAbstandImPlan(block, "2026-11-01"), [], "die Blockwoche bleibt, wie der Coach sie gebaut hat");
  // Laufen hat seit dem 16.11.2026 keine Blockwoche mehr: dieselbe Woche, der mittlere Tag weicht.
  const laeufer = await konto({ level: "amateur" });
  for (const d of ["2026-11-03", "2026-11-04", "2026-11-05"]) await zeile(laeufer, d, "hit", "VO2max-Intervalle");
  const ohneBlock = await erzwingeAbstandImPlan(laeufer, "2026-11-01");
  assert.equal(ohneBlock.length, 1, JSON.stringify(ohneBlock));
  assert.match(ohneBlock[0], /2026-11-04/);
  // Dieselben drei Tage in der Woche danach (keine Blockwoche): der mittlere weicht.
  for (const d of [DI, MI, DO]) await zeile(block, d, "hit", "VO2max-Intervalle");
  const danach = await erzwingeAbstandImPlan(block, HEUTE);
  assert.equal(danach.length, 1, JSON.stringify(danach));
  assert.match(danach[0], /2026-11-11/);
  // Ein Einsteiger hat keine Blockwoche: dort gilt der Abstand auch in jener Woche.
  const neuling = await konto();
  for (const d of ["2026-11-03", "2026-11-04", "2026-11-05"]) await zeile(neuling, d, "hit", "VO2max-Intervalle");
  assert.equal((await erzwingeAbstandImPlan(neuling, "2026-11-01")).length, 1);

  // Trainingslager Di bis Do: die Tage des Lagers sind ausgenommen, die Woche danach nicht.
  const lager = await konto();
  await db.insert(races).values({ userId: lager, name: "Trainingslager", date: DI, endDate: DO, priority: "C", kind: "trainingslager", sport: "laufsport" });
  await zeile(lager, DI, "hit", "VO2max-Intervalle");
  await zeile(lager, MI, "schwelle", "Schwellenlauf");
  await zeile(lager, "2026-11-17", "hit", "VO2max-Intervalle");
  await zeile(lager, "2026-11-18", "schwelle", "Schwellenlauf");
  const imLager = await erzwingeAbstandImPlan(lager, HEUTE);
  assert.equal(imLager.length, 1, JSON.stringify(imLager));
  assert.match(imLager[0], /2026-11-18/, "im Lager bleibt das Paar, in der Woche danach gilt der Abstand");
});

// Seit dem 23.12.2026 (lib/planAenderung.ts) wird eine solche Aenderung nicht mehr gespeichert und danach
// gemeldet: zuerst die Rueckfrage mit den Werten, gespeichert erst auf seinen belegten Wunsch.
test("Edit-Werkzeug: eine harte Einheit neben einem harten Tag wird erst auf seinen Wunsch gespeichert", { skip: !LOKAL }, async () => {
  // Das Werkzeug rechnet mit der echten Uhr — deshalb Tage ab heute, und ein Einsteiger
  // (nie eine Blockwoche): so haengt der Test an keinem Wochentag und keiner Zykluswoche.
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
  const heute = todayIsoZurich();
  const id = await konto();
  await zeile(id, shiftIsoDate(heute, 2), "hit", "VO2max-Intervalle");
  const op = { action: "set", date: shiftIsoDate(heute, 3), title: "Schwellenlauf", detail: "3×8 Min an der Schwelle.", sessionTyp: "schwelle", durationMin: 60, arbeitMin: 24 };
  const abgelehnt = await executePlanEditTool(id, { operations: [op] });
  assert.match(abgelehnt, /^Nichts geändert/);
  assert.match(abgelehnt, /mindestens 48 h/);
  assert.equal((await getPlannedWorkoutsByDate(id, op.date)).length, 0, "nichts gespeichert");
  const antwort = await executePlanEditTool(id, { operations: [{ ...op, aufWunsch: "mach es trotzdem am gleichen Tag" }] }, "Ja, mach es trotzdem am gleichen Tag!");
  assert.match(antwort, /ACHTUNG, zwei harte Tage liegen jetzt zu dicht beieinander/);
  assert.match(antwort, /mindestens 48 h/);
  assert.equal((await getPlannedWorkoutsByDate(id, op.date)).length, 1);
  // Mit Abstand sagt das Werkzeug nichts. Eine Woche spaeter: in derselben Woche waere es fuer den
  // Einsteiger die zweite harte Einheit, und auch das fragt zuerst.
  const ok = await konto();
  await zeile(ok, shiftIsoDate(heute, 2), "hit", "VO2max-Intervalle");
  const ruhig = await executePlanEditTool(ok, {
    operations: [{ action: "set", date: shiftIsoDate(heute, 9), title: "Schwellenlauf", detail: "3×8 Min an der Schwelle.", sessionTyp: "schwelle", durationMin: 60, arbeitMin: 24 }],
  });
  assert.match(ruhig, /^Direkt im Trainingsplan geändert/);
  assert.doesNotMatch(ruhig, /zu dicht beieinander/);
});

test("Verdrahtet: Planlauf, Neuaufbau und Edit-Werkzeug rufen die Abstandsregel", () => {
  const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const route = lies("../app/api/cron/plan-review/route.ts");
  const abstand = route.indexOf("await erzwingeAbstandImPlan(userId, heute)");
  const kraft = route.indexOf("await ergaenzeKraftNetz(userId, heute)");
  assert.ok(abstand > 0 && kraft > abstand, "der Planlauf erzwingt den Abstand, und zwar VOR dem Kraft-Netz");
  const reservierung = route.lastIndexOf('claimNotification(userId, "plan-netz", heute)', abstand);
  assert.ok(reservierung > 0, "in der Reservierung des Netzes: einmal am Tag, nur wenn geplant werden darf");
  assert.ok(route.lastIndexOf("darfProaktiv(userId, \"plan\")", abstand) > 0, "nicht in der Abo-Pause und nicht nach der Probezeit");

  const plan = lies("../lib/plan.ts");
  assert.ok(plan.includes("...(wochenKontext ? abstandsVerstoesseImVorschlag(r.workouts, gepinnt, profile.trainingSkeleton, planLevel, norm, wochenKontext.kontext) : []),"), "der Verstoss zaehlt fuer den zweiten Versuch");
  assert.ok(plan.includes("wochenAuftrag += abstandAuftrag("), "der Auftrag an den Neuaufbau nennt die Regel und die harten Tage, die feststehen");
  assert.ok(plan.includes("if (netz.abstand.length > 0) console.warn("), "was der Code erzwingt, steht im Protokoll");

  const edit = lies("../lib/planEditTool.ts");
  assert.ok(edit.includes('const abstand = planGeaendert ? await abstandVerletzt(userId, operations) : "";'));

  const sanity = lies("../lib/planSanity.ts");
  assert.ok(sanity.includes("befunde.push(...pruefeAbstand(plan, ctx));"), "/plan und Chat lesen denselben Befund");
});
