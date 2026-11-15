// Die letzte Sicherung der Abstandsregel (lib/wochenvertragNetz.ts): liegt in einem
// GESPEICHERTEN Plan eine harte Einheit zu dicht an einem harten Tag, wird sie eine
// lockere — ohne Modell, im Planlauf, vor dem Kraft-Netz. Und der Neuaufbau erzwingt
// dasselbe vor dem Schreiben.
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
let db, users, athleteProfiles, activities, eq, setPlannedWorkout, getPlannedWorkoutsByDate, erzwingeAbstandImPlan, netzFuerNeuaufbau, abstandVerstoesseAn;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles, activities } = await import("../db/schema.ts"));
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

async function konto({ skelett = null, geburtsjahr = 1998 } = {}) {
  const id = randomUUID();
  konten.push(id);
  // Montag, 05.01.2026 als Beitritt; "einsteiger" haelt die Blockwoche aus dem Spiel
  // (dort stehen harte Tage absichtlich dicht, und die Regel prueft sie nicht).
  await db.insert(users).values({ id, email: `abstand-${id}@test.invalid`, name: "Abstand", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "einsteiger", weeklyGoalHours: 6, birthYear: geburtsjahr, coachIntroCompleted: true, trainingSkeleton: skelett });
  return id;
}

async function zeile(id, datum, typ, titel, o = {}) {
  await setPlannedWorkout(id, datum, {
    day: TAG[datum],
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

test("Gespeicherter Plan: die harte Einheit am Vortag eines festen harten Termins und die nach einem vereinbarten Reiz werden locker", { skip: !LOKAL }, async () => {
  const id = await konto({ skelett: { eintraege: [{ tag: "Mi", rolle: "fix", hinweis: "Matchli (freiwillig)" }] } });
  await zeile(id, MO, "z1z2", "Lockerer Dauerlauf");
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
  assert.match(di.detail, /mindestens 48 Stunden/);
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
  assert.match(don.detail, /mindestens 72 Stunden/);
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
  const r = await netzFuerNeuaufbau(id, normalisiert, HEUTE, []);
  assert.deepEqual(r.abstand, ['2026-11-15 ("Bossi-Variation")']);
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
  assert.deepEqual(nachDemTraining.abstand, ['2026-11-09 ("Schwellenlauf")'], "heute bleibt, morgen weicht");
  assert.equal(nachDemTraining.zeilen.find((w) => w.date === HEUTE).sessionTyp, "hit");
  // Ohne Verstoss bleibt alles, wie es ist.
  const sauber = await netzFuerNeuaufbau(id, [tag(DI, "hit", "VO2max-Intervalle"), tag(DO, "schwelle", "Schwellenlauf")], HEUTE, []);
  assert.deepEqual(sauber.abstand, []);
});
