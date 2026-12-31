// Eine Runde Golf gilt wie ein Spaziergang (R-161, Entscheid Fynn vom 30.12.2026).
//
// Sie dauert vier Stunden, meist ohne Puls. Als «Sonstiges» gezaehlt, rechnete die Last sie wie vier Stunden
// Ausdauer, und das Urteil riet nach einem Tag auf dem Golfplatz zum Kuerzen. Geprueft ist: was als Golf gilt,
// dass keine Zahl zu Umfang, Last und Muedigkeit die Runde kennt, und was Coach und Athlet darueber lesen.
// Dass eine Frage der Lastpruefung mit ihrem Grund verfaellt, steht in lastpruefungAblauf und massnahmeHorizont.
//
// Alle Daten erfunden. Heute ist Mittwoch, 09.12.2026; die laufende Woche beginnt am Montag, 07.12.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

process.env.APP_URL = "https://sniixx.com";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:golf";
for (const zeile of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities, connections, coachMessages } = await import("../db/schema.ts");
const { and, eq } = await import("drizzle-orm");
const { istGolf, istLastfrei, istLastfreiTitel } = await import("../lib/lastfrei.ts");
const { nichtGezaehlt, ohneUmfang, zaehltZumUmfang } = await import("../lib/pistentag.ts");
const { computeMonthlyVolume, computeWeeklyVolume } = await import("../lib/analyticsShaping.ts");
const { eingabenAusHistorie } = await import("../lib/levelRule.ts");
const { zusammenfassungText } = await import("../lib/kalibrierung.ts");
const { baueWochenband } = await import("../lib/planKlartext.ts");
const { wochenSummen } = await import("../lib/planNormalize.ts");
const { activityLoad, computeAcwr, wochenSprung } = await import("../lib/trainingLoad.ts");
const { berechneTrainingsRealitaet } = await import("../lib/trainingsRealitaet.ts");
const { vergangeneMinutenJeTag, wochenMinuten, wochenSchnitt } = await import("../lib/wochenumfang.ts");
const { baueWochenvergleich } = await import("../lib/wochenvergleich.ts");
const { urteileUeberlastung } = await import("../lib/overload.ts");
const { erholungHeute } = await import("../lib/readiness.ts");
const { ERKLAERUNG } = await import("../lib/erklaerungen.ts");
const { metFuerEinheit } = await import("../lib/tdee.ts");
const { schlussFrage } = await import("../lib/nachEinheitFrage.ts");
const { mapPolarSport } = await import("../lib/polar.ts");
const { sportAusTyp } = await import("../lib/googleHealth.ts");
const { workoutTyp } = await import("../lib/healthkit/abbildung.ts");
const { sportName } = await import("../lib/einheitBildDaten.ts");
const { baueDatenpaket } = await import("../lib/zweitmeinung.ts");
const { trainingFuerBedarf } = await import("../lib/bedarfTraining.ts");
const { trainingsserieZeile } = await import("../lib/inFolge.ts");
const { comparePlanToActual } = await import("../lib/plan.ts");
const { ohneZuordnungSatz, tagesStand } = await import("../lib/tagesStand.ts");
const { harteTageAus } = await import("../lib/erholungsfaehigkeit.ts");
const { getErholungsAufzeichnungen } = await import("../lib/repo.ts");
const { sendMorningBriefing } = await import("../lib/briefing.ts");
const { buildAthleteContext, jetztBlock, kalenderwochenSummenText } = await import("../lib/coach.ts");
const { entscheideNachTraining } = await import("../lib/engines/decision.ts");
const { schnellAntwort } = await import("../lib/engines/quickReply.ts");
const { pruefePlanAussagen } = await import("../lib/engines/planAussage.ts");
const { executeTrainingLogTool } = await import("../lib/trainingLogTool.ts");
const { sendPostWorkoutFeedback } = await import("../lib/sync.ts");
const { currentTimeIn, todayIsoIn } = await import("../lib/time.ts");

const konten = [];
const echtesFetch = globalThis.fetch;
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const HEUTE = "2026-12-09";
const MO = "2026-12-07";
const plus = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const E = (date, type, title, durationMin, distanceKm, avgHr, mehr = {}) => ({ id: `${date}-${title}`, date, type, title, durationMin, distanceKm, avgHr, rpe: null, avgPaceMinPerKm: null, source: "Garmin", ...mehr });

/** Zehn Wochen mit je drei Laeufen (220 Min), dazu zwei in der laufenden. Neueste zuerst, wie aus der Datenbank. */
const OHNE = [
  E(plus(MO, 1), "running", "Dauerlauf", 60, 10, 150),
  E(MO, "running", "Dauerlauf", 60, 10, 150),
  ...Array.from({ length: 10 }, (_, w) => plus(MO, -7 * (w + 1))).flatMap((mo) => [
    E(plus(mo, 5), "running", "Longrun", 100, 17, 150),
    E(plus(mo, 3), "running", "Dauerlauf", 60, 10, 150),
    E(plus(mo, 1), "running", "Dauerlauf", 60, 10, 150),
  ]),
];
/** Gestern von Hand eingetragen und schwer bewertet, dazu eine in der Vorwoche mit Uhr. */
const GOLF = [E(plus(MO, 1), "Sonstiges", "Golf", 225, 0, null, { source: "Manuell", rpe: 9 }), E(plus(MO, -4), "golf", "Beispielort", 240, 9, 98)];
const neuesteZuerst = (liste) => [...liste].sort((a, b) => b.date.localeCompare(a.date));
const MIT = neuesteZuerst([...GOLF, ...OHNE]);
/** Dieselben Minuten als etwas, das zaehlt: der Vergleich ist damit keine Leerrechnung. */
const ALS_TRAINING = neuesteZuerst([...GOLF.map((g) => ({ ...g, type: "Sonstiges", title: "Freies Training" })), ...OHNE]);

const SCHWELLEN = { lthrRun: 170 };
const NAECHTE = Array.from({ length: 42 }, (_, i) => ({ date: plus(HEUTE, -i), hrv: 60 + (i % 3), restingHr: 48 + (i % 2), restingHrMethod: "device", sleepHours: 7.5, bodyBattery: 80 }));
const urteil = (einheiten) => urteileUeberlastung({ activities: einheiten, healthDays: NAECHTE, performanceSettings: SCHWELLEN, today: HEUTE, sex: null, geplant: [] });

test("Golf ist, was Typ oder Titel so nennen: nie ein Lauf am Golfplatz, nie das Krafttraining fuer Golfer", () => {
  for (const e of [
    { type: "golf" },
    { type: "Golf", title: "Vormittag" },
    { type: "Sonstiges", title: "Golf" },
    { type: "other", title: "Golfrunde mit Freunden" },
    { type: "Sonstiges", title: "18 Loch Golf" },
    { type: null, title: "Golfen am Nachmittag" },
    { title: "Golfturnier, danach Stretching" },
    { title: "Golf statt Lauf" },
  ]) {
    assert.equal(istGolf(e), true, JSON.stringify(e));
    assert.equal(istLastfrei(e.type, e.title), true, JSON.stringify(e));
    assert.equal(zaehltZumUmfang(e), false, JSON.stringify(e));
  }
  for (const e of [
    { type: "running", title: "Golf" },
    { type: "running", title: "Lauf um den Golfplatz" },
    { type: "other", title: "Lauf um den Golfplatz" },
    { type: "other", title: "Golfplatzrunde joggen" },
    { type: "other", title: "Intervalle, danach Golf" },
    { type: "Sonstiges", title: "Golf-Fitness" },
    { type: "Sonstiges", title: "Golfkraft" },
    { type: "Kraft", title: "Golf" },
    { title: "Krafttraining für Golfer" },
    { title: null },
    {},
  ]) {
    assert.equal(istGolf(e), false, JSON.stringify(e));
    assert.equal(istLastfrei(e.type, e.title), false, JSON.stringify(e));
  }
  // Ohne Last, aber kein Golf.
  for (const title of ["Spaziergang statt Golf", "Spaziergang auf dem Golfplatz", "Golferarm dehnen"]) assert.deepEqual([istGolf({ title }), istLastfrei(null, title)], [false, true], title);
  // «Runde» ist kein «Run»: so stand «Golfrunde» neben einer Laufeinheit, und «Runde spazieren» trug eine Last.
  assert.equal(istLastfreiTitel("Runde spazieren"), true);
  assert.equal(istLastfreiTitel("Morning Run, Stretching"), false);
});

test("Jede Zahl zu Umfang, Last und Muedigkeit ist mit und ohne Golf dieselbe", async (t) => {
  const ruhe = (date) => ({ date, title: "Ruhetag", detail: "", durationMin: 0, sessionTyp: "ruhe", id: `p-${date}`, status: "geplant", slot: "ganztags", startTime: null, herkunft: "coach", wettkaempfe: [], grob: false, pinned: false });
  const plan = [0, 1, 2, 3, 4, 5, 6].map((n) => ruhe(plus(MO, n)));
  const tageslast = (e) => {
    const m = new Map();
    for (const a of e) m.set(a.date, (m.get(a.date) ?? 0) + activityLoad(a, SCHWELLEN));
    return m;
  };
  const stellen = {
    "Schnitt, aus dem die Planung ihre Grenze rechnet": (e) => wochenSchnitt(vergangeneMinutenJeTag(e, [], HEUTE), HEUTE),
    "Ausgangslage im Auftrag der Planung": (e) => (({ einheiten, minutenProWoche, laengsteEinheitMin }) => ({ einheiten, minutenProWoche, laengsteEinheitMin }))(berechneTrainingsRealitaet(e, null, HEUTE)),
    "Vorschlag in der Einrichtung": (e) => eingabenAusHistorie(e, HEUTE),
    Wochensprung: (e) => wochenSprung(e, HEUTE),
    "Balken je Woche": (e) => computeWeeklyVolume(e, HEUTE, 6),
    "Balken je Monat": (e) => computeMonthlyVolume(e, HEUTE, 2),
    "Kacheln der letzten sieben Tage": (e) => baueWochenvergleich(e, HEUTE).kennzahlen.map((k) => [k.label, k.wert, k.vorher, k.delta]),
    "Stand der Woche auf dem Plan": (e) => baueWochenband({ tage: plan.filter((z) => z.date >= HEUTE), heute: HEUTE, budgetStunden: null, rueckblick: [], aufzeichnungen: e, vergangen: plan.filter((z) => z.date < HEUTE) }).wochen[0].stand,
    "Load Ratio": (e) => computeAcwr(tageslast(e), HEUTE),
    "Urteil der Lastpruefung": urteil,
    "Erholung am Tag danach": (e) => erholungHeute({ tage: NAECHTE, stand: "fertig" }, e, HEUTE),
  };
  for (const [wo, rechne] of Object.entries(stellen))
    await t.test(wo, () => {
      const ohne = rechne(OHNE);
      assert.ok(ohne && JSON.stringify(ohne) !== "{}", "ohne Zahl prueft der Vergleich nichts");
      assert.deepEqual(rechne(MIT), ohne);
      assert.notDeepEqual(rechne(ALS_TRAINING), ohne);
    });
  await t.test("als Training gezaehlt, haette die Runde von gestern eine Kuerzung ausgeloest", () => {
    const gestern = (title) => urteil(neuesteZuerst([{ ...GOLF[0], title }, ...OHNE])).level;
    assert.deepEqual([gestern("Freies Training"), gestern("Golf")], ["reduzieren", "ok"]);
  });
  await t.test("eine Zahl zur Runde ist kein RPE-Trend", () => {
    const bewertet = OHNE.map((a, i) => (i < 2 ? { ...a, rpe: 6 - i } : a));
    const trend = (e) => urteil(neuesteZuerst(e)).signals.find((s) => s.key === "rpe")?.active ?? false;
    assert.equal(trend([...GOLF, ...bewertet]), false);
    assert.equal(trend([...GOLF.map((g) => ({ ...g, title: "Freies Training" })), ...bewertet]), true);
  });
  await t.test("die Last ist null, mit Puls, mit RPE und ohne beides", () => {
    for (const mehr of [{}, { avgHr: 105 }, { rpe: 8 }]) assert.equal(activityLoad({ ...GOLF[0], rpe: null, ...mehr }, SCHWELLEN), 0);
  });
});

test("Plan: eine geplante Runde steht an ihrem Tag, aber nicht in den Stunden der Woche", () => {
  const zeile = (date, title, durationMin, sessionTyp = "z1z2") => ({ date, title, detail: "", durationMin, sessionTyp, id: `p-${date}`, status: "geplant", slot: "ganztags", startTime: null, herkunft: "coach", wettkaempfe: [], grob: false, pinned: false });
  const ruhe = [1, 3, 6].map((n) => zeile(plus(MO, n), "Ruhetag", 0, "ruhe"));
  const woche = (sechster) => [zeile(MO, "Dauerlauf", 60), zeile(plus(MO, 2), "Dauerlauf", 60), zeile(plus(MO, 4), "Longrun", 100), sechster, ...ruhe].sort((a, b) => a.date.localeCompare(b.date));
  const samstag = plus(MO, 5);
  const [frei, golf, rad] = [zeile(samstag, "Ruhetag", 0, "ruhe"), zeile(samstag, "Golf mit Freunden", 240), zeile(samstag, "Radtour", 240)].map(woche);
  const minuten = (plan) => wochenMinuten(plan, { heute: MO, vergangenProTag: vergangeneMinutenJeTag([], [], MO) }, MO);
  assert.deepEqual([minuten(frei), minuten(golf), minuten(rad)], [220, 220, 460]);
  const summe = (plan) => wochenSummen(plan).map(({ minuten: m, einheiten }) => [m, einheiten]);
  assert.deepEqual(summe(golf), summe(frei));
  assert.notDeepEqual(summe(rad), summe(frei));
  const band = (plan) => baueWochenband({ tage: plan, heute: MO, budgetStunden: null, rueckblick: [] }).wochen[0];
  assert.deepEqual([band(golf).minuten, band(golf).einheiten], [band(frei).minuten, band(frei).einheiten]);
  assert.match(JSON.stringify(band(golf)), /Golf mit Freunden/, "der Tag selbst fehlt im Band");
});

test("Was der Coach liest: die Summe ohne Golf, daneben die Runde, und danach keine Einordnung als lange Einheit", () => {
  const golf = ", dazu 1× Golf (225 Min, zaehlt wie ein Spaziergang weder zum Umfang noch zur Last)";
  assert.equal(kalenderwochenSummenText(MIT, HEUTE, 1), `diese Woche (Mo 07.12. bis heute, laeuft noch): 2× 120 Min (Laufen 2× 20 km)${golf}`);
  assert.doesNotMatch(kalenderwochenSummenText(OHNE, HEUTE, 3), /Golf/);
  const ski = E(MO, "resort_skiing", "Beispielberg", 300, 40, 90);
  assert.equal(nichtGezaehlt([ski, GOLF[0]]), `, dazu ein Tag auf der Piste (300 Min, zaehlt nicht zum Umfang)${golf}`);
  assert.deepEqual([ohneUmfang([ski, ...GOLF]), ohneUmfang(GOLF), ohneUmfang(OHNE)], [["piste", "golf"], ["golf"], []]);

  // Zwoelf Tage nach der letzten Einheit, an einem Ruhetag, viel laenger als sonst.
  const state = { today: HEUTE, plan: [{ date: HEUTE, title: "Ruhetag", sessionTyp: "ruhe", detail: "" }], load: null, acwr: null, healthDays: [], tsbSeries: [], overload: { level: "ok", action: null, signals: [], activeCount: 0, hasData: true, nfor: false } };
  const nach = (e) => entscheideNachTraining({ ...state, activities: [e, ...OHNE.filter((a) => a.date < plus(HEUTE, -12))] }, e);
  const runde = { ...GOLF[0], date: HEUTE };
  assert.equal(nach(runde).kind, "training-routine");
  assert.equal(nach(runde).needsLlm, false);
  assert.match(nach(runde).fakten.join("\n"), /0 Einheiten, 0 Std, dazu 1× Golf \(225 Min/);
  assert.notEqual(nach({ ...runde, title: "Freies Training" }).kind, "training-routine");
});

test("In der Liste des Coachs steht hinter der Runde, dass sie nicht zaehlt", () => {
  const gestern = plus(todayIsoIn("Europe/Zurich"), -1);
  const zeile = (title) =>
    buildAthleteContext({
      profile: { sport: "laufsport", level: "amateur", memberSince: new Date(`${plus(gestern, -100)}T12:00:00Z`), performanceSettings: SCHWELLEN, timezone: "Europe/Zurich", secondarySports: [] },
      memory: [], activities: [{ ...GOLF[0], date: gestern, title }], healthDays: [], races: [], plan: [], compact: true,
    }).split("\n").find((z) => z.includes(title) && z.includes("225 Min")) ?? "(fehlt)";
  assert.match(zeile("Golf"), /zaehlt wie ein Spaziergang: keine Last, kein Umfang/);
  assert.match(zeile("Freies Training"), /225 Min/);
  assert.doesNotMatch(zeile("Freies Training"), /Spaziergang/);

  // Dasselbe in der Liste von heute.
  const heute = (title) =>
    jetztBlock({ timezone: "Europe/Zurich" }, null, undefined, null, null, null, null, [{ ...GOLF[0], date: todayIsoIn("Europe/Zurich"), title }]).split("\n").find((z) => z.startsWith(`- ${title}`)) ?? "(fehlt)";
  assert.match(heute("Golf"), /225 Min, zaehlt wie ein Spaziergang: keine Last, kein Umfang/);
  assert.match(heute("Freies Training"), /225 Min\)/);
});

test("Eine Runde ersetzt keine Einheit, und ein Ruhetag mit Golf bleibt einer", () => {
  const golf = { ...GOLF[0], date: HEUTE };
  const frei = { ...golf, title: "Freies Training" };
  const rad = E(HEUTE, "cycling", "Radtour", 90, 35, 130);
  const plan = (title, sessionTyp) => ({ date: HEUTE, day: "Mi", title, sessionTyp, detail: "", slot: null, durationMin: 50 });
  const ergebnis = (zeile, e) => comparePlanToActual([zeile], [e])[0].outcome;
  const [ruhe, schwelle] = [plan("Ruhetag", "ruhe"), plan("Schwelle 4x8 Min", "schwelle")];
  assert.deepEqual([ergebnis(ruhe, golf), ergebnis(ruhe, frei)], ["ruhetag", "trotzdem trainiert"]);
  assert.deepEqual([ergebnis(schwelle, golf), ergebnis(schwelle, frei)], ["ausgefallen", "gemacht"]);
  assert.equal(ergebnis(plan("Golf mit Freunden", "z1z2"), golf), "gemacht", "eine geplante Runde schon");

  // Der Lauf am Abend bleibt im Kalorienbedarf. Eine Radtour statt des Laufs ersetzt ihn dort.
  const lauf = plan("Lockerer Lauf", "z1z2");
  const offen = (e) => trainingFuerBedarf({ datum: HEUTE, aktivitaeten: [e], plan: [lauf] }).offen.length;
  assert.deepEqual([offen(golf), offen(rad)], [1, 0]);

  // Und der Coach fragt nicht, ob Golf den Lauf ersetzt hat.
  const satz = (...e) => ohneZuordnungSatz(tagesStand({ datum: HEUTE, plan: [lauf], aktivitaeten: e }));
  assert.match(satz(golf), /keiner geplanten Einheit zugeordnet .*: Golf, 225 Min\.$/);
  assert.match(satz(rad), /weiss nur er — frag/);
  assert.match(satz(golf, rad), /weiss nur er — frag/);

  // Eine geplante Schwelle gilt als harter Tag, wenn an dem Tag trainiert wurde. Golf belegt das nicht.
  const harteTage = (e) => harteTageAus({ aufzeichnungen: [{ ...e, teAnaerob: null, teAerob: null }], vergangen: [schwelle], wettkaempfe: [] });
  assert.deepEqual([harteTage(golf), harteTage(frei)], [[], [HEUTE]]);
});

test("Ein Tag nur mit Golf ist kein Trainingstag", () => {
  const serie = (title) => trainingsserieZeile([{ ...GOLF[0], date: plus(HEUTE, -1), title }, E(plus(HEUTE, -2), "running", "Dauerlauf", 60, 10, 150), E(plus(HEUTE, -3), "running", "Dauerlauf", 60, 10, 150)], HEUTE);
  assert.match(serie("Golf"), /: keine laufende Serie, letzter Tag ohne Einheit Di 08\.12\.; Trainingstage in den letzten 7 Tagen: 2,/);
  assert.match(serie("Freies Training"), /: 3 Trainingstage in Folge /);
});

test("Die Zweitmeinung liest keine Runde Golf, und eine von vor der Regel gilt nicht", (t) => {
  const paket = (title) =>
    baueDatenpaket({
      today: HEUTE, healthDays: [], activities: [{ ...GOLF[0], title }, ...OHNE], load: null, tsbSeries: [], acwr: null, rampRate: null,
      injuryRisk: { score: 0, label: "niedrig" }, readiness: { score: 50, label: "Moderat", hasData: false },
      overload: { level: "ok", activeCount: 0, action: null, nfor: false, signals: [] },
      plan: [{ date: plus(HEUTE, 3), title, durationMin: 240 }, { date: plus(HEUTE, 4), title: "Longrun", durationMin: 100 }], races: [],
    });
  assert.doesNotMatch(paket("Golf"), /Golf/);
  assert.match(paket("Golf"), /Dauerlauf \[running\] 60 Min[\s\S]*Longrun \(100 Min\)/);
  assert.match(paket("Freies Training"), /Freies Training \[Sonstiges\] 225 Min[\s\S]*Freies Training \(240 Min\)/);

  const am = (tag) => Date.parse(`${tag}T12:00:00+01:00`);
  t.mock.timers.enable({ apis: ["Date"], now: am("2026-12-30") });
  const steht = (date, titel) =>
    buildAthleteContext({
      profile: {
        sport: "laufsport", level: "amateur", memberSince: new Date("2026-06-01T12:00:00Z"), performanceSettings: SCHWELLEN, timezone: "Europe/Zurich", secondarySports: [],
        kiZweitmeinung: { date, einverstanden: true, risiko: "reduzieren", befunde: [{ titel, begruendung: "Viel an einem Tag." }], kurztext: "Eine Belastungsspitze.", modell: "test", erstelltAm: `${date}T06:00:00Z` },
      },
      memory: [], activities: [], healthDays: [], races: [], plan: [], compact: true,
    }).includes("## KI-Zweitmeinung");
  assert.deepEqual([steht("2026-12-30", "Tag mit Golf"), steht("2026-12-30", "Langer Tag")], [false, true]);
  t.mock.timers.setTime(am("2026-12-31"));
  assert.deepEqual([steht("2026-12-30", "Tag mit Golf"), steht("2026-12-31", "Golfturnier am Samstag")], [false, true]);
});

test("Nach der Anstrengung fragt nach Golf niemand, nach einer offenen Beschwerde schon", () => {
  const wade = [{ id: "b1", art: "schmerz", ort: "linke Wade", sportarten: ["lauf"], stufe: "beobachten", seit: "2026-12-01", verlauf: [] }];
  const frage = (title, beschwerden = []) => schlussFrage({ einheit: { type: "Sonstiges", title }, beschwerden, empfindenDa: false });
  assert.equal(frage("Golf").art, "keine");
  assert.match(frage("Golf").auftrag, /keine Frage zum Schluss.*Golf zählt nicht zur Belastung/);
  assert.equal(frage("Golf", wade).art, "beschwerde");
  assert.match(frage("Golf", wade).auftrag, /Wie anstrengend die Runde war, fragst du nicht/);
  assert.doesNotMatch(frage("Golf", wade).auftrag, /Skala 1–10/, "es kommt keine Skala");
  assert.equal(frage("Freies Training").art, "empfinden");

  // Eine blanke Zahl gehoert zur Einheit ohne RPE, nicht zur Runde davor.
  const heute = new Date().toISOString().slice(0, 10);
  const lauf = { ...OHNE[0], id: "lauf", date: heute };
  const golf = { ...GOLF[0], id: "golf", date: heute, rpe: null };
  const zahl = (liste) => schnellAntwort("7", { activities: liste, plan: [] }, "Wie hat es sich angefühlt? Antworte mit 1 bis 10.")?.rpe?.activityId;
  assert.deepEqual([zahl([golf, lauf]), zahl([golf]), zahl([lauf, golf])], ["lauf", undefined, "lauf"]);
});

test("Ein Tag nur mit Golf darf Ruhetag heissen", async () => {
  const tage = (title) => [
    { date: HEUTE, title: "Lockerer Lauf", sessionTyp: "z1z2", durationMin: 40 },
    { date: plus(MO, 4), title: "Ruhetag", sessionTyp: "ruhe" },
    { date: plus(MO, 5), title, sessionTyp: "z1z2", durationMin: 240 },
  ];
  const befund = async (title) => (await pruefePlanAussagen("Am Samstag ist Ruhetag.", null, async () => ({ heute: HEUTE, tage: tage(title), aenderungen: [] })))?.length ?? 0;
  assert.deepEqual([await befund("Golf mit Freunden"), await befund("Radtour")], [0, 1]);
});

test("Was der Athlet liest: ein Satz zu Golf nur, wer gespielt hat, und keiner zur Piste", () => {
  const info = (e) => baueWochenvergleich(e, HEUTE).kennzahlen.find((k) => k.label === "Volumen").info;
  assert.match(info(MIT).text, /Golf zählt hier nicht mit und auch nicht zur Trainingslast: Eine Runde gilt wie ein Spaziergang\./);
  assert.doesNotMatch(info(MIT).text, /Piste/);
  assert.equal(info(OHNE), undefined);
  for (const [name, text] of Object.entries({
    volumen7: (p) => ERKLAERUNG.volumen7(p).text,
    wocheDashboard: (p) => ERKLAERUNG.wocheDashboard(p).text,
    sportAnteil: (p) => ERKLAERUNG.sportAnteil(p).text,
    wochenVolumen: (p) => ERKLAERUNG.wochenVolumen(p).text,
  })) {
    assert.doesNotMatch(text({}), /Golf|Piste/, name);
    assert.match(text({ ohne: ["golf"] }), / Golf zählt hier nicht mit/, name);
    assert.match(text({ ohne: ["piste", "golf"] }), /Piste.*Golf/, name);
  }

  const umfang = (einheiten, pistentage, golfrunden) =>
    zusammenfassungText({ standort: "", abstand: "", stufen: "", einheiten, minutenProWoche: einheiten ? 120 : null, pistentage, golfrunden, tests: [], wochen: [] }).split("**Standort:** ")[1];
  assert.equal(umfang(4, 0, 1), "4 Einheiten, im Schnitt 2 Stunden pro Woche, dazu eine Runde Golf.");
  assert.equal(umfang(4, 1, 2), "4 Einheiten, im Schnitt 2 Stunden pro Woche, dazu ein Tag auf der Piste und 2 Runden Golf.");
  assert.equal(umfang(0, 0, 1), "Aufgezeichnet ist bisher nur eine Runde Golf. Sag mir, was du sonst gemacht hast.");
  assert.equal(umfang(0, 1, 1), "Aufgezeichnet sind bisher nur ein Tag auf der Piste und eine Runde Golf. Sag mir, was du sonst gemacht hast.");
});

test("Jede Quelle, die Golf kennt, gibt es als Golf weiter", () => {
  const quellen = {
    Garmin: { type: "golf", title: "Beispielort Golf" },
    "Apple Health": { type: workoutTyp("HKWorkoutActivityTypeGolf") },
    "Apple Health (Zahl)": { type: workoutTyp(21) },
    "Google Health": sportAusTyp("GOLF", "Vormittag"),
    Polar: mapPolarSport("OTHER", "GOLF"),
  };
  for (const [quelle, e] of Object.entries(quellen)) assert.match(e.type, /^golf$/i, quelle);
  // Diese Tabellen sind nicht exportiert.
  const tabelle = (datei) => readFileSync(new URL(`../lib/${datei}`, import.meta.url), "utf8");
  assert.match(tabelle("strava.ts"), /^ {2}Golf: "Golf",/m);
  assert.match(tabelle("whoop.ts"), /^ {2}golf: \{ title: "Golf", type: "Golf" \},/m);
  assert.deepEqual([sportName("golf"), sportName("Golf")], ["Golf", "Golf"]);
});

test("Der Verbrauch einer Runde ist der eines Spaziergangs, auch bei «Golfrunde»", () => {
  const met = (titel, mehr = {}) => metFuerEinheit({ titel, typ: "Sonstiges", minuten: 240, ...mehr }).met;
  assert.equal(met("Golf"), met("Spaziergang"));
  // «Golfrunde» enthaelt «run»: mit neun Kilometern in vier Stunden rechnete die Laufformel.
  assert.equal(met("Golfrunde", { distanzKm: 14 }), met("Spaziergang"));
  assert.ok(met("Freies Training") > met("Golf"));
});

// ── MIT DATENBANK ───────────────────────────────────────────────────────────

async function konto(mehr = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `golf-${id}@test.invalid`, name: "Golf" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, ...mehr });
  return id;
}

test("Von Hand eingetragen: die Antwort sagt, was zaehlt", async () => {
  const id = await konto();
  const eintrag = (title, type) => executeTrainingLogTool(id, { action: "add", date: todayIsoIn("Europe/Zurich"), title, type, durationMin: 90 });
  assert.match(await eintrag("Golf", "Sonstiges"), /Steht in der Liste und zählt im Ernährungsbedarf mit, sonst wie ein Spaziergang: weder zur Trainingslast noch zum Wochenumfang\. Am Plan ändert sich dadurch nichts\./);
  assert.ok(istGolf((await getErholungsAufzeichnungen(id, todayIsoIn("Europe/Zurich")))[0]), "die gelernte Erholung erkennt die Runde nicht");
  assert.match(await eintrag("Spaziergang", "Sonstiges"), /Zählt ab jetzt im Ernährungsbedarf mit, aber nicht zur Trainingslast\./);
  assert.match(await eintrag("Fussballmatch", "Fussball"), /Zählt ab jetzt in Trainingslast und Ernährungsbedarf mit\./);
});

/** Jede Anfrage an das Modell, der Reihe nach. Antworten nimmt der Mock von vorn, danach den Standardsatz. */
const anfragen = [];
let antworten = [];
function fangeModellAb() {
  anfragen.length = 0;
  antworten = [];
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("openrouter.ai")) {
      const body = JSON.parse(init?.body ?? "{}");
      anfragen.push(JSON.stringify(body.messages));
      return json({ model: body.model, provider: "Test", choices: [{ message: { content: antworten.shift() ?? "Schöne Runde, morgen geht es locker weiter." }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
    }
    if (u.startsWith("https://api.telegram.org/")) return json({ ok: true, result: { message_id: 1 } });
    return json({ error: "im Test gesperrt" }, 503);
  };
}

test("Morgengruss am Tag nach der Runde: verglichen wird mit dem letzten Training", async () => {
  fangeModellAb();
  const heute = todayIsoIn("Europe/Zurich");
  const zuletzt = async (title, chatId) => {
    const id = await konto({ timezone: "Europe/Zurich" });
    await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(chatId) });
    const lauf = E(plus(heute, -2), "running", "Dauerlauf", 60, 10, 150);
    for (const e of [{ ...GOLF[0], title, date: plus(heute, -1) }, lauf]) await db.insert(activities).values({ ...e, id: undefined, userId: id, externalId: `golf-${randomUUID()}` });
    anfragen.length = 0;
    const r = await sendMorningBriefing(id, heute);
    assert.equal(r.ok, true, JSON.stringify(r));
    return /Zuletzt: ([^(]+) am \d{4}-\d{2}-\d{2} \(/.exec(anfragen[0] ?? "")?.[1];
  };
  assert.deepEqual([await zuletzt("Golf", 990923), await zuletzt("Freies Training", 990924)], ["Dauerlauf", "Freies Training"]);
});

test("Nachricht nach der Runde: das Modell weiss, was sie zaehlt, und niemand fragt nach der Anstrengung", async () => {
  fangeModellAb();
  // Eine Zeitzone, in der es gerade Tag ist: nachts ruht die Rueckmeldung.
  const zone = ["Europe/Zurich", "America/New_York", "America/Los_Angeles", "Pacific/Honolulu", "Asia/Tokyo", "Asia/Kolkata", "Australia/Sydney", "Asia/Dubai"].find((k) => {
    const h = currentTimeIn(k).hour;
    return h >= 8 && h <= 20;
  });
  const nach = async (e, chatId) => {
    const id = await konto({ timezone: zone });
    await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(chatId) });
    // Mit Aufzeichnung: ohne sie wartet die Rueckmeldung (wartetAufAufzeichnung, lib/sync.ts).
    await db.insert(activities).values({ ...e, id: undefined, userId: id, externalId: `golf-${randomUUID()}`, date: todayIsoIn(zone), garminDetailAt: new Date() });
    anfragen.length = 0;
    await sendPostWorkoutFeedback(id);
    assert.ok(anfragen.length >= 1, "das Modell wurde nicht gefragt");
    const geschickt = await db.select({ content: coachMessages.content }).from(coachMessages).where(and(eq(coachMessages.userId, id), eq(coachMessages.role, "assistant")));
    return { auftrag: anfragen[0], geschickt: geschickt.map((z) => z.content).join("\n") };
  };
  // In der Probe bestand eine Antwort nur aus einer Marke, die es nicht gibt. Verschickt wird die zweite.
  antworten = ["[[plan: 2026-12-09T18:30]]"];
  const golf = await nach({ ...GOLF[1], elevationGainM: 150 }, 990921);
  assert.equal(anfragen.length, 2);
  assert.doesNotMatch(golf.geschickt, /\[\[plan/);
  assert.match(golf.auftrag, /Golf: Die Runde gilt wie ein Spaziergang\./);
  assert.match(golf.auftrag, /Kerndaten dieser Einheit: 150/);
  assert.doesNotMatch(golf.auftrag, /das ist der Hauptteil deiner Nachricht/);
  assert.match(golf.auftrag, /Essen\/Trinken jetzt: weglassen \(eine Runde Golf/);
  assert.match(golf.auftrag, /Wie anstrengend die Runde war, fragst du nicht/);
  assert.match(golf.geschickt, /Schöne Runde/);
  assert.doesNotMatch(golf.geschickt, /\[\[rpe:/, "die Skala haengt trotzdem daran");

  const rad = await nach({ ...GOLF[1], type: "cycling", title: "Radtour", durationMin: 240, distanceKm: 90 }, 990922);
  // Die Regel selbst liest der Coach immer (Abschnitt 5 der Trainingsgrundlagen), den Satz zu dieser Runde nicht.
  assert.doesNotMatch(rad.auftrag, /Golf: Die Runde|Golf zählt nicht zur Belastung/);
  assert.match(rad.auftrag, /das ist der Hauptteil deiner Nachricht/);
  assert.match(rad.auftrag, /Essen\/Trinken jetzt: ansprechen/);
  assert.match(rad.geschickt, /\[\[rpe:/);
});
