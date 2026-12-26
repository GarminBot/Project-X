// Die letzte Sicherung fuer schwere Beinkraft (lib/wochenvertragNetz.ts, lib/kraftAbstand.ts):
// im Neuaufbau vor dem Schreiben und im Planlauf auf dem gespeicherten Plan wird eine
// schwere Krafteinheit, die zu dicht vor einer harten Einheit, am Folgetag einer anderen
// oder zu oft in der Woche liegt, eine leichte. Die harte Einheit fasst die Sicherung nie an.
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
let db, users, athleteProfiles, eq, setPlannedWorkout, getPlannedWorkoutsByDate, erzwingeKraftAbstandImPlan, erzwingeAbstandImPlan, netzFuerNeuaufbau, kraftAbstandVerstoesseAn, LEICHTE_KRAFT_MAX_MIN;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles } = await import("../db/schema.ts"));
  ({ eq } = await import("drizzle-orm"));
  ({ setPlannedWorkout, getPlannedWorkoutsByDate } = await import("../lib/repo.ts"));
  ({ erzwingeKraftAbstandImPlan, erzwingeAbstandImPlan, netzFuerNeuaufbau, kraftAbstandVerstoesseAn, LEICHTE_KRAFT_MAX_MIN } = await import("../lib/wochenvertragNetz.ts"));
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

async function konto({ skelett = null, sport = "laufsport" } = {}) {
  const id = randomUUID();
  konten.push(id);
  // "einsteiger" haelt die Blockwoche aus dem Spiel; die Kraft-Regel gilt fuer jedes Level.
  await db.insert(users).values({ id, email: `kraftabstand-${id}@test.invalid`, name: "Kraft", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(athleteProfiles).values({ userId: id, sport, level: "einsteiger", weeklyGoalHours: 6, birthYear: 1998, coachIntroCompleted: true, trainingSkeleton: skelett });
  return id;
}

async function zeile(id, datum, typ, titel, o = {}) {
  await setPlannedWorkout(id, datum, {
    day: TAG[datum] ?? "x",
    title: titel,
    detail: o.detail ?? `${titel} — Text des Coachs`,
    sessionTyp: typ,
    durationMin: o.min ?? (typ === "ruhe" ? 0 : 60),
    arbeitMin: typ === "hit" ? 16 : typ === "schwelle" ? 24 : null,
    slot: o.slot ?? "ganztags",
    watchPlan: o.uhr ? { sport: o.uhr, steps: [{ dummy: true }] } : null,
    startTime: o.start ?? null,
    vereinbart: o.vereinbart === true,
    note: "Test",
  });
}
const typen = async (id, daten) =>
  Object.fromEntries(await Promise.all(daten.map(async (d) => [d, (await getPlannedWorkoutsByDate(id, d)).map((w) => `${w.slot}:${w.sessionTyp}:${w.title}`).join(" + ")])));

const SCHWER = "Krafttraining: Maximalkraft";
// Die leichte Einheit behaelt moderate Beinarbeit (Pruefer-Befund 16.11.2026): sonst haette die
// Woche nach ihrer einzigen schweren Einheit keine Kniebeuge mehr.
const LEICHT = "Kraft leicht: Beine moderat, Rumpf und Stabilität";

test("Gespeicherter Plan: die schwere Kraft am Vorabend der Intervalle wird leicht, die Intervalle bleiben", { skip: !LOKAL }, async () => {
  const id = await konto();
  await zeile(id, MO, "z1z2", "Lockerer Dauerlauf");
  await zeile(id, DI, "kraft", SCHWER, { slot: "pm", min: 45, uhr: "strength_training" });
  await zeile(id, MI, "hit", "VO2max-Intervalle", { slot: "am" });
  assert.equal((await kraftAbstandVerstoesseAn(id, HEUTE, [DI])).length, 1, "das Edit-Werkzeug sieht denselben Befund");

  const h = await erzwingeKraftAbstandImPlan(id, HEUTE);
  assert.equal(h.length, 1, JSON.stringify(h));
  assert.match(h[0], /2026-11-10: schwere Krafteinheit "Krafttraining: Maximalkraft" wird leicht \(vorReiz\)/);
  const [di] = await getPlannedWorkoutsByDate(id, DI);
  assert.equal(di.title, LEICHT);
  assert.equal(di.sessionTyp, "kraft", "es bleibt eine Krafteinheit");
  assert.equal(di.slot, "pm");
  assert.equal(di.durationMin, LEICHTE_KRAFT_MAX_MIN);
  assert.equal(di.pinned, false);
  assert.equal(di.note, "Angepasst: schwere Kraft vor einer harten Einheit");
  assert.match(di.detail, /^Moderate Kraft statt schwerer Lasten/);
  assert.doesNotMatch(di.detail, /harten Einheit|Stunden/, "nur die Ausfuehrung (lib/nurAusfuehrung.ts)");
  assert.deepEqual(di.watchPlan, { sport: "strength_training", steps: [] }, "die Schritte der schweren Einheit gehen nicht auf die Uhr");
  const [mi] = await getPlannedWorkoutsByDate(id, MI);
  assert.equal(mi.sessionTyp, "hit", "die harte Einheit fasst die Sicherung nie an");
  // Danach ist nichts mehr zu tun.
  assert.deepEqual(await erzwingeKraftAbstandImPlan(id, HEUTE), []);
});

test("Gespeicherter Plan: Folgetage und zu oft — und was nie angefasst wird", { skip: !LOKAL }, async () => {
  // Drei schwere Tage in Folge: der mittlere wird leicht.
  const folge = await konto();
  for (const d of [DI, MI, DO]) await zeile(folge, d, "kraft", SCHWER, { slot: "pm", min: 45 });
  const h = await erzwingeKraftAbstandImPlan(folge, HEUTE);
  assert.equal(h.length, 1, JSON.stringify(h));
  assert.deepEqual(await typen(folge, [DI, MI, DO]), { [DI]: `pm:kraft:${SCHWER}`, [MI]: `pm:kraft:${LEICHT}`, [DO]: `pm:kraft:${SCHWER}` });

  // Heute, Vereinbartes und der Tag eines festen Termins bleiben.
  const heute = await konto();
  await zeile(heute, HEUTE, "kraft", SCHWER, { slot: "pm" });
  await zeile(heute, MO, "hit", "VO2max-Intervalle", { slot: "am" });
  assert.deepEqual(await erzwingeKraftAbstandImPlan(heute, HEUTE), [], "heute hat der Athlet vielleicht schon angefangen");

  const vereinbart = await konto();
  await zeile(vereinbart, DI, "kraft", SCHWER, { slot: "pm", vereinbart: true });
  await zeile(vereinbart, MI, "hit", "VO2max-Intervalle", { slot: "am" });
  assert.deepEqual(await erzwingeKraftAbstandImPlan(vereinbart, HEUTE), []);
  assert.equal((await kraftAbstandVerstoesseAn(vereinbart, HEUTE, [MI])).length, 1, "gemeldet wird es weiterhin");

  const termin = await konto({ sport: "fitness", skelett: { eintraege: [{ tag: "Sa", rolle: "fix", sport: "fitness", hinweis: "CrossFit-Klasse" }] } });
  await zeile(termin, SA, "kraft", "Kraft/CrossFit: Squat-Schwerpunkt + WOD", { min: 90 });
  await zeile(termin, SO, "schwelle", "Schwellenlauf");
  assert.deepEqual(await erzwingeKraftAbstandImPlan(termin, HEUTE), [], "das Crossfit am Samstag ist der feste Termin");
  assert.equal((await kraftAbstandVerstoesseAn(termin, HEUTE, [SO])).length, 1, "der Schwellenlauf danach wird gemeldet");
});

test("Kontext: wo Kraft der Sport ist, gelten Folgetage und Wochenzahl nicht", { skip: !LOKAL }, async () => {
  const fit = await konto({ sport: "fitness" });
  for (const d of [MO, DI, DO, FR]) await zeile(fit, d, "kraft", "Kraft/CrossFit: Deadlift-Schwerpunkt + WOD", { min: 90 });
  assert.deepEqual(await erzwingeKraftAbstandImPlan(fit, HEUTE), []);
  // Fuer einen Laeufer sind dieselben vier Tage zwei Folgetag-Paare.
  const laeufer = await konto();
  for (const d of [MO, DI, DO, FR]) await zeile(laeufer, d, "kraft", SCHWER, { min: 45 });
  assert.equal((await erzwingeKraftAbstandImPlan(laeufer, HEUTE)).length, 2);
  assert.deepEqual(await typen(laeufer, [MO, DI, DO, FR]), { [MO]: `ganztags:kraft:${SCHWER}`, [DI]: `ganztags:kraft:${LEICHT}`, [DO]: `ganztags:kraft:${SCHWER}`, [FR]: `ganztags:kraft:${LEICHT}` });
});

test("Planlauf: zuerst der Abstand harter Tage — danach ist die Kraft davor wieder in Ordnung", { skip: !LOKAL }, async () => {
  // Montags keine harte Einheit: sonst wechselten die Intervalle dorthin, statt locker zu werden.
  const id = await konto({ skelett: { eintraege: [{ tag: "Mi", rolle: "fix", hinweis: "Matchli (freiwillig)" }], ausschluesse: [{ tag: "Mo", was: "intensitaet" }] } });
  // Di: Intervalle am Vortag des Matchli (weichen nach dem Abstand), Mo abends schwere Kraft.
  await zeile(id, MO, "kraft", SCHWER, { slot: "pm" });
  await zeile(id, DI, "hit", "VO2max-Intervalle", { slot: "am" });
  await zeile(id, MI, "fix", "Matchli (freiwillig)", { min: 90 });
  assert.equal((await erzwingeAbstandImPlan(id, HEUTE)).length, 1);
  assert.deepEqual(await erzwingeKraftAbstandImPlan(id, HEUTE), [], "die harte Einheit am Dienstag ist jetzt locker");
  const [mo] = await getPlannedWorkoutsByDate(id, MO);
  assert.equal(mo.title, SCHWER);
});

test("Neuaufbau: vor dem Schreiben wird die schwere Kraft leicht — vereinbarte Zeilen und die harte Einheit bleiben", { skip: !LOKAL }, async () => {
  const id = await konto();
  const tag = (date, sessionTyp, title, extra = {}) => ({ date, day: TAG[date], title, detail: "Text", watchEligible: true, watchSport: "running", slot: "ganztags", sessionTyp, durationMin: 60, arbeitMin: sessionTyp === "hit" ? 16 : sessionTyp === "schwelle" ? 24 : null, ...extra });
  const r = await netzFuerNeuaufbau(id, [tag(MO, "z1z2", "Lockerer Dauerlauf"), tag(DI, "kraft", SCHWER, { slot: "pm", durationMin: 50 }), tag(MI, "hit", "VO2max-Intervalle", { slot: "am" })], HEUTE, []);
  assert.deepEqual(r.kraft, [`2026-11-10 ("${SCHWER}")`]);
  const di = r.zeilen.find((w) => w.date === DI);
  assert.equal(di.title, LEICHT);
  assert.equal(di.sessionTyp, "kraft");
  assert.equal(di.durationMin, LEICHTE_KRAFT_MAX_MIN);
  assert.equal("fest" in di, false, "das Hilfsfeld geht nicht in die Datenbank");
  assert.equal(r.zeilen.find((w) => w.date === MI).sessionTyp, "hit");
  // Vereinbart (mit id): bleibt.
  const v = await netzFuerNeuaufbau(id, [tag(DI, "kraft", SCHWER, { slot: "pm", id: "vereinbart-1" }), tag(MI, "hit", "VO2max-Intervalle", { slot: "am" })], HEUTE, []);
  assert.deepEqual(v.kraft, []);
  // Die schwere Kraft von gestern (vergangene Planzeile) zaehlt fuer heute: zwei Tage in Folge.
  const g = await netzFuerNeuaufbau(id, [tag(HEUTE, "kraft", SCHWER), tag(MO, "z1z2", "Lockerer Dauerlauf")], HEUTE, [{ date: SA0, title: SCHWER, detail: "", sessionTyp: "kraft", durationMin: 45 }]);
  assert.deepEqual(g.kraft, [`2026-11-08 ("${SCHWER}")`]);
});

test("Neuaufbau am Sonntagabend: die Zeilen von heute zaehlen fuer Montag (Pruefer-Befund 16.11.2026)", { skip: !LOKAL }, async () => {
  // HEUTE ist Sonntag. Die Wochenplanung plant ab Montag; der Sonntag steht weder im Vorschlag
  // noch vor heute. Bis zum 16.11. sah die Sicherung ihn deshalb nicht.
  const id = await konto();
  const tag = (date, sessionTyp, title, extra = {}) => ({ date, day: TAG[date], title, detail: "Text", watchEligible: true, watchSport: "running", slot: "ganztags", sessionTyp, durationMin: 60, arbeitMin: sessionTyp === "hit" ? 16 : null, ...extra });
  const sonntag = [{ date: HEUTE, title: "VO2max 5x4", detail: "", sessionTyp: "hit", arbeitMin: 16, durationMin: 60, slot: "am" }];
  const r = await netzFuerNeuaufbau(id, [tag(MO, "hit", "VO2max-Intervalle", { slot: "am" }), tag(DI, "z1z2", "Lockerer Dauerlauf"), tag(MI, "z1z2", "Lockerer Dauerlauf")], HEUTE, sonntag);
  assert.deepEqual([r.abstand, r.verlegt], [[], [`${MO} → ${DI} ("VO2max-Intervalle")`]], "die harte Einheit am Montag weicht der vom Sonntag");
  assert.equal(r.zeilen.find((w) => w.date === MO).sessionTyp, "z1z2");
  // Plant der Neuaufbau ab heute (aus einem Ereignis), gehoert der Sonntag zum Vorschlag.
  const abHeute = await netzFuerNeuaufbau(id, [tag(HEUTE, "z1z2", "Lockerer Dauerlauf"), tag(MO, "hit", "VO2max-Intervalle", { slot: "am" })], HEUTE, sonntag);
  assert.deepEqual(abHeute.abstand, []);
});

test("Das Kraft-Netz legt vor eine Schwelle nur die leichte Fassung, und die Sicherung danach laesst sie stehen", { skip: !LOKAL }, async () => {
  const id = await konto();
  // Eine Woche ohne Kraft, in der nur der Tag vor der Schwelle frei ist.
  await zeile(id, MO, "z1z2", "Lockerer Dauerlauf", { min: 90 });
  await zeile(id, DI, "ruhe", "Ruhetag", { min: 0 });
  await zeile(id, MI, "schwelle", "Schwellenlauf", { slot: "pm" });
  await zeile(id, DO, "z1z2", "Lockerer Dauerlauf", { min: 90 });
  await zeile(id, FR, "ruhe", "Ruhetag", { min: 0 });
  await zeile(id, SA, "hit", "VO2max-Intervalle");
  await zeile(id, SO, "z1z2", "Long Run", { min: 110 });
  const { ergaenzeKraftNetz } = await import("../lib/wochenvertragNetz.ts");
  const h = await ergaenzeKraftNetz(id, HEUTE);
  assert.equal(h.length, 1, JSON.stringify(h));
  const [di] = await getPlannedWorkoutsByDate(id, DI);
  assert.match(di.title, /^Kraft \((?:Basis|Erhaltung), leicht\)$/);
  // Nur die Ausfuehrung: kein "am Tag danach steht eine harte Einheit" (lib/nurAusfuehrung.ts).
  assert.match(di.detail, /eigenen Körpergewicht oder leichten Gewichten/);
  assert.doesNotMatch(di.detail, /Tag danach|harte Einheit/);
  assert.deepEqual(await erzwingeKraftAbstandImPlan(id, HEUTE), [], "die leichte Fassung haelt die Regel");
});

test("Edit-Werkzeug: bei zwei schweren Tagen in Folge meldet es auch den Tag, der nicht weichen soll", { skip: !LOKAL }, async () => {
  const id = await konto();
  await zeile(id, MI, "kraft", SCHWER, { slot: "pm" });
  await zeile(id, DO, "kraft", SCHWER, { slot: "pm" });
  // Der Coach hat den Mittwoch gesetzt; weichen soll der Donnerstag. Vorher meldete das Werkzeug nichts.
  assert.equal((await kraftAbstandVerstoesseAn(id, HEUTE, [MI])).length, 1);
  assert.equal((await kraftAbstandVerstoesseAn(id, HEUTE, [DO])).length, 1);
  assert.equal((await kraftAbstandVerstoesseAn(id, HEUTE, [FR])).length, 0);
});

// Seit dem 23.12.2026 (lib/planAenderung.ts): zuerst die Rueckfrage, gespeichert erst auf seinen belegten Wunsch.
test("Edit-Werkzeug: schwere Kraft vor einer harten Einheit wird erst auf seinen Wunsch gespeichert", { skip: !LOKAL }, async () => {
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
  const heute = todayIsoZurich();
  const id = await konto();
  await zeile(id, shiftIsoDate(heute, 3), "hit", "VO2max-Intervalle", { slot: "am" });
  const op = { action: "set", date: shiftIsoDate(heute, 2), slot: "pm", title: SCHWER, detail: "Kniebeuge 4x4 @ 80-85 %.", sessionTyp: "kraft", durationMin: 45 };
  const abgelehnt = await executePlanEditTool(id, { operations: [op] });
  assert.match(abgelehnt, /^Nichts geändert/);
  assert.match(abgelehnt, /nie in den 24 h vor/);
  const antwort = await executePlanEditTool(id, { operations: [{ ...op, aufWunsch: "ich will die Kraft trotzdem dort" }] }, "Nein, ich will die Kraft trotzdem dort.");
  assert.match(antwort, /ACHTUNG, die Kraft liegt jetzt falsch/);
  assert.match(antwort, /nie in den 24 h vor/);
  // Mit zwei Tagen dazwischen sagt das Werkzeug nichts.
  const ok = await konto();
  await zeile(ok, shiftIsoDate(heute, 4), "hit", "VO2max-Intervalle", { slot: "am" });
  const ruhig = await executePlanEditTool(ok, {
    operations: [{ action: "set", date: shiftIsoDate(heute, 2), slot: "pm", title: SCHWER, detail: "Kniebeuge 4x4 @ 80-85 %.", sessionTyp: "kraft", durationMin: 45 }],
  });
  assert.match(ruhig, /^Direkt im Trainingsplan geändert/);
  assert.doesNotMatch(ruhig, /Kraft liegt jetzt falsch/);
});

test("Verdrahtet: Planlauf, Neuaufbau, Plan-Pruefung und Edit-Werkzeug rufen die Kraft-Regel", () => {
  const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const route = lies("../app/api/cron/plan-review/route.ts");
  const abstand = route.indexOf("await erzwingeAbstandImPlan(userId, heute)");
  const kraftAbstand = route.indexOf("await erzwingeKraftAbstandImPlan(userId, heute)");
  const kraftNetz = route.indexOf("await ergaenzeKraftNetz(userId, heute)");
  // Seit dem 16.11.2026 die Kraft-Sicherung NACH dem Netz: sie sieht die Kraft, die das Netz eintraegt.
  assert.ok(abstand > 0 && kraftNetz > abstand && kraftAbstand > kraftNetz, "Abstand, dann das Kraft-Netz, dann schwere Kraft");
  const plan = lies("../lib/plan.ts");
  assert.ok(plan.includes("...(wochenKontext ? kraftVerstoesseImVorschlag(r.workouts, gepinnt, profile.trainingSkeleton, planLevel, norm, wochenKontext.kontext) : []),"), "der Verstoss zaehlt fuer den zweiten Versuch");
  assert.ok(plan.includes('if (kraftK) wochenAuftrag += kraftAbstandAuftrag(kraftK, { mx: profile.sport === "mx" });'), "der Auftrag nennt die Regel");
  assert.ok(plan.includes("if (netz.kraft.length > 0) console.warn("), "was der Code erzwingt, steht im Protokoll");
  // Am Sonntagabend plant die Wochenplanung ab Montag: die Zeilen bis vor das Fenster zaehlen.
  assert.ok(plan.includes("vergangen: oldWorkouts.filter((w) => w.date < fenster.von),"), "der Zweitversuch sieht die Zeilen des Sonntags");
  const netz = lies("../lib/wochenvertragNetz.ts");
  const nachAbstand = netz.indexOf("const entschaerft = abstandK");
  const kraftSchritt = netz.indexOf("const kraftEntschaerft = kraftK");
  const kraftNetzSchritt = netz.indexOf("zeilen = ersetzeZeile(zeilen, kand, inhaltFuer(g, pruef.kontext.kraftphase, kand.vorSchwelle === true));");
  assert.ok(nachAbstand > 0 && kraftNetzSchritt > nachAbstand && kraftSchritt > kraftNetzSchritt, "im Neuaufbau: Abstand, Kraft-Netz, schwere Kraft");
  assert.ok(lies("../lib/planEditTool.ts").includes('const kraftAbstand = planGeaendert ? await kraftAbstandVerletzt(userId, operations) : "";'));
  assert.ok(lies("../lib/planSanity.ts").includes("befunde.push(...pruefeKraftAbstand(plan, ctx));"));
  assert.ok(lies("../lib/planPruefKontext.ts").includes("    kraftAbstand,\n"), "der Pruef-Kontext gibt den Kraft-Kontext mit");
});
