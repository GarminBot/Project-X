// Was der Athlet dem Coach zum Renntag sagt (R-155): manage_races, action renntag, bis auf die Uhr,
// und was der Coach dazu in der Rennwoche liest.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { NAME, aufDerUhr, garmin, heute, konto, lies, zeile } from "./renntagHilfe.mjs";

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { connections, races } = await import("../db/schema.ts");
const { executeRaceTool, RACE_TOOL } = await import("../lib/raceTool.ts");
const { executeWatchPushTool } = await import("../lib/watchPushTool.ts");
const { istAblehnung } = await import("../lib/engines/speicherBehauptung.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { getAthleteProfile, getRaces } = await import("../lib/repo.ts");
const { UHR_WAHLEN, rennStart, renntagUhr, renntagZeile } = await import("../lib/renntag.ts");
const { lastDaysZurich, shiftIsoDate } = await import("../lib/time.ts");
const { pushEligibleWorkoutsToWatch } = await import("../lib/garminWorkouts.ts");
after(() => db.$client.end?.());

const gespeichert = async (userId, id) => (await getRaces(userId, { mitAbgesagten: true })).find((r) => r.id === id)?.wettkampfDaten?.renntag;
const sage = (userId, id, was) => executeRaceTool(userId, { action: "renntag", id, ...was });
const ohneUhr = (userId) => db.delete(connections).where(eq(connections.userId, userId));

test("Startzeit: gespeichert am Rennen, die Planzeile und die Uhr bleiben, wie sie sind", async (t) => {
  const { userId, rennen } = await konto(t);
  const g = garmin(t);
  const r = await zeile(userId);
  const text = await sage(userId, rennen.id, { startzeit: "11.20 Uhr" });
  assert.match(text, /^Gespeichert für «Gippingen Stauseelauf 7\.53 km»/);
  // 12 Min und 3 Steigerungen sind 16 Min, dazu 10 Min Reserve: 10:54, abgerundet 10:50.
  assert.match(text, /Start 11:20, Einlaufen ab 10:50 \(12 Min locker, dann 3 Steigerungen über 20 Sek\)\./);
  assert.equal(istAblehnung(text), false);
  assert.equal((await gespeichert(userId, rennen.id)).startzeit, "11:20");
  assert.deepEqual(await lies(r.id), r);
  assert.equal(g.trainings.size, 0);

  // Leere Felder kommen von Modellen oft mit: sie loeschen nichts.
  await sage(userId, rennen.id, { uhr: "einlaufen", startzeit: "", zielPace: "" });
  assert.equal((await gespeichert(userId, rennen.id)).startzeit, "11:20");
  await executeRaceTool(userId, { action: "update", id: rennen.id, note: "Startnummer 12", startzeit: "" });
  assert.equal((await gespeichert(userId, rennen.id)).startzeit, "11:20");
  // Allein geschickt schon.
  assert.match(await sage(userId, rennen.id, { startzeit: "" }), /Ohne Startzeit\./);
  assert.equal((await gespeichert(userId, rennen.id)).startzeit, undefined);
});

test("Zielpace: aus der Notiz am Rennen, und mit Auto-Push liegt sie gleich auf der Uhr", async (t) => {
  const { userId, rennen } = await konto(t, null, { note: "Ziel Athlet: Durchschnitt 4:00/km" }, {}, { autoPushWorkouts: true });
  const g = garmin(t);
  const r = await zeile(userId);
  await pushEligibleWorkoutsToWatch(userId);
  assert.deepEqual(aufDerUhr(g), [`Einlaufen: ${NAME}`]);

  const text = await sage(userId, rennen.id, { uhr: "zielpace" });
  assert.deepEqual(aufDerUhr(g), [`Rennen: ${NAME}`], "die alte Fassung ist weg");
  assert.match(text, /nur das Rennen mit Zielpace 3:55–4:05\/km/);
  assert.match(text, /Starte es beim Startschuss und stopp im Ziel/);
  assert.match(text, /Das Training liegt auf der Uhr/);
  assert.match(text, /vor dem Rennen einmal zu starten/);
  assert.equal((await lies(r.id)).watchPlan.renntag, "zielpace");
  // Sein Ziel steht nur in der Notiz: am Rennen wird keine zweite Pace gespeichert, auch nicht, wenn er dieselbe nennt.
  await sage(userId, rennen.id, { uhr: "zielpace", zielPace: "4:00/km" });
  assert.equal((await gespeichert(userId, rennen.id)).zielPace, undefined);

  // Eine Pace allein genuegt, und «alles in einem» bleibt dabei stehen.
  await sage(userId, rennen.id, { uhr: "ganz" });
  await sage(userId, rennen.id, { zielPace: "3:50-4:00" });
  const s = await gespeichert(userId, rennen.id);
  assert.deepEqual([s.uhr, s.zielPace], ["ganz", { vonSek: 230, bisSek: 240 }]);
  assert.equal(g.termine.size, 1);
  assert.equal([...g.trainings.values()][0].segments[0].steps.length, 4);
});

test("nichts auf die Uhr, und wieder zurueck", async (t) => {
  const { userId, rennen } = await konto(t, null, {}, {}, { autoPushWorkouts: true });
  const g = garmin(t);
  const r = await zeile(userId);
  await pushEligibleWorkoutsToWatch(userId);
  const text = await sage(userId, rennen.id, { uhr: "nichts" });
  assert.match(text, /Für die Uhr: nichts\. Das Training, das schon auf der Uhr lag, ist dort weg\./);
  assert.deepEqual([g.trainings.size, g.termine.size], [0, 0]);
  let n = await lies(r.id);
  assert.deepEqual([n.watchEligible, n.watchPlan, n.watchStatus, n.garminWorkoutId], [false, null, "none", null]);
  assert.deepEqual([n.title, n.detail, n.durationMin], [r.title, r.detail, r.durationMin], "der Plan aendert sich nicht");
  // Von Hand geht dann auch nichts, und die Antwort sagt, wie es anders geht.
  assert.match(await executeWatchPushTool(userId, { date: heute }), /nichts für die Uhr vorgesehen.*action renntag/);

  assert.match(await sage(userId, rennen.id, { uhr: "einlaufen" }), /Das Training liegt auf der Uhr/);
  n = await lies(r.id);
  assert.deepEqual([n.watchEligible, n.watchPlan.renntag, n.watchStatus], [true, "einlaufen", "pushed"]);
  assert.deepEqual(aufDerUhr(g), [`Einlaufen: ${NAME}`]);
});

test("ohne Auto-Push geht nichts von selbst hinaus, ohne Uhr sagt er es", async (t) => {
  const { userId, rennen } = await konto(t);
  const g = garmin(t);
  const r = await zeile(userId);
  const text = await sage(userId, rennen.id, { zielPace: "4:00" });
  assert.match(text, /noch nicht.*push_workout_to_watch/);
  assert.equal(g.trainings.size, 0);
  assert.equal((await lies(r.id)).watchStatus, "pending_approval");
  // Erst auf seinen Wunsch.
  assert.match(await executeWatchPushTool(userId, { date: heute }), /liegt auf der Uhr/);
  assert.deepEqual(aufDerUhr(g), [`Rennen: ${NAME}`]);

  const ohne = await konto(t);
  await ohneUhr(ohne.userId);
  await zeile(ohne.userId);
  const antwort = await sage(ohne.userId, ohne.rennen.id, { uhr: "zielpace", zielPace: "4:00/km" });
  assert.match(antwort, /Eine Uhr ist nicht verbunden: auf \/plan/);
  assert.equal(istAblehnung(antwort), false);
});

test("steht der Renntag noch nicht im Plan, gilt die Wahl, sobald er geplant ist", async (t) => {
  const { userId, rennen } = await konto(t, null, { date: shiftIsoDate(heute, 40) });
  assert.match(await sage(userId, rennen.id, { uhr: "zielpace", zielPace: "4:00" }), /Es gilt, sobald der Renntag im Plan steht\./);
  assert.equal((await gespeichert(userId, rennen.id)).uhr, "zielpace");
});

test("was nicht geht, wird abgelehnt und erklaert, und gespeichert ist nichts", async (t) => {
  const faelle = [
    [{}, { uhr: "zielpace", zielPace: "4:00" }, null, "fremde-id"],
    [{ cancelledAt: new Date() }, { startzeit: "11:20" }, /ist abgesagt/],
    [{ date: shiftIsoDate(heute, -1) }, { startzeit: "11:20" }, /ist vorbei/],
    [{ kind: "trainingslager" }, { startzeit: "11:20" }, /ist kein Rennen/],
    [{}, { startzeit: "mittags" }, /keine Uhrzeit/],
    [{}, { uhr: "zielpace", zielPace: "schnell" }, /keine lesbare Pace/],
    [{}, { uhr: "zielpace" }, /weder eine Zielzeit noch eine Pace\. Frag ihn/],
    [{}, { uhr: "alles" }, /kennt nur einlaufen, zielpace, ganz, nichts/],
    [{ name: "Trail 20 km", eckdaten: { distanzKm: 20, hmAuf: 1200, herkunft: "athlet" } }, { uhr: "zielpace", zielPace: "5:00" }, /bergauf wäre sie zu schnell.*Möglich sind hier: einlaufen \(nur das Einlaufen\); nichts/],
    [{ name: "HYROX Basel", sport: "hyrox" }, { uhr: "zielpace", zielPace: "4:30" }, /HYROX gibt es keine Zielpace.*ganz \(alle Läufe und Stationen als Liste\)/],
    [{ name: "Zeitfahren Biel", sport: "radsport" }, { uhr: "ganz" }, /strecke_auf_uhr.*nur das Einfahren/],
    [{ name: "Triathlon Uster", sport: "triathlon" }, { uhr: "ganz" }, /Triathlon-Modus/],
    [{ name: "SM Lauf 3", sport: "mx" }, { uhr: "einlaufen" }, /ohne Programm auf der Uhr/],
    [{ name: "Match gegen Aarau", sport: "fussball" }, { uhr: "zielpace", zielPace: "4:00" }, /kein Programm auf der Uhr/],
    [{}, {}, /Nichts angegeben/],
  ];
  for (const [werte, was, muster, id] of faelle) {
    const { userId, rennen } = await konto(t, null, werte);
    const text = await sage(userId, id ?? rennen.id, was);
    const fall = `${JSON.stringify(werte)} ${JSON.stringify(was)}: ${text}`;
    if (muster) assert.match(text, muster, fall);
    assert.equal(istAblehnung(text), true, fall);
    assert.equal(await gespeichert(userId, rennen.id), undefined, fall);
  }
  assert.match(await sage((await konto(t)).userId, undefined, { startzeit: "11:20" }), /brauche ich die id/);
});

test("Startzeit beim Eintragen und beim Aendern gleich mit", async (t) => {
  const { userId, rennen } = await konto(t);
  const nur = await executeRaceTool(userId, { action: "update", id: rennen.id, startzeit: "11:20" });
  assert.match(nur, /^Gespeichert für/, "ohne den Satz, es sei nichts zu aendern");
  const beides = await executeRaceTool(userId, { action: "update", id: rennen.id, name: "Stauseelauf 7.53 km", startzeit: "11:30" });
  assert.match(beides, /Start 11:30/);
  const r = (await getRaces(userId)).find((x) => x.id === rennen.id);
  assert.deepEqual([r.name, r.wettkampfDaten.renntag.startzeit], ["Stauseelauf 7.53 km", "11:30"]);

  const datum = shiftIsoDate(heute, 60);
  const neu = await executeRaceTool(userId, { action: "add", name: "Kerzerslauf", date: datum, priority: "C", sport: "laufsport", startzeit: "13:30" });
  assert.match(neu, /eingetragen.*Gespeichert für «Kerzerslauf».*Start 13:30/s);
  assert.equal((await getRaces(userId)).find((x) => x.date === datum).wettkampfDaten.renntag.startzeit, "13:30");
});

const paceAufDerUhr = (g) => [...g.trainings.values()].map((x) => x.segments[0].steps.map((s) => [s.targetValueLow, s.targetValueHigh].map((v) => Math.round(1000 / v)).sort((a, b) => a - b)));

test("neue Zielzeit am Rennen: die Pace auf der Uhr zieht mit", async (t) => {
  const { userId, rennen } = await konto(t, { uhr: "zielpace" }, { note: "Ziel 4:00/km" }, {}, { autoPushWorkouts: true });
  const g = garmin(t);
  const r = await zeile(userId);
  await pushEligibleWorkoutsToWatch(userId);
  assert.deepEqual(paceAufDerUhr(g), [[[235, 245]]]);
  const aendere = (was) => executeRaceTool(userId, { action: "update", id: rennen.id, ...was });

  assert.match(await aendere({ note: "Ziel 3:45/km" }), /Zielpace 3:40–3:50\/km.*Das Training liegt auf der Uhr/s);
  assert.deepEqual(paceAufDerUhr(g), [[[220, 230]]]);
  // Am Ziel aendert sich nichts: dann bleibt die Uhr in Ruhe.
  const vorher = [...g.trainings.keys()];
  assert.doesNotMatch(await aendere({ note: "Ziel 3:45/km, Startnummer 12" }), /Uhr/);
  assert.doesNotMatch(await aendere({ priority: "B" }), /Uhr/);
  assert.deepEqual([...g.trainings.keys()], vorher);
  // Kein Ziel mehr, oder zu viele Hoehenmeter: dann ist dort wieder nur das Einlaufen.
  assert.match(await aendere({ note: "Startnummer 12" }), /Für die Uhr: nur das Einlaufen/);
  assert.deepEqual(aufDerUhr(g), [`Einlaufen: ${NAME}`]);
  await aendere({ note: "Ziel 3:45/km" });
  assert.deepEqual(aufDerUhr(g), [`Rennen: ${NAME}`]);
  assert.match(await aendere({ eckdaten: { distanzKm: 7.53, hmAuf: 400 } }), /Für die Uhr: nur das Einlaufen/);
  assert.deepEqual(aufDerUhr(g), [`Einlaufen: ${NAME}`]);
  assert.equal((await lies(r.id)).watchPlan.renntag, "einlaufen");
});

test("eine Pace, die er eigens fuer die Uhr nennt, bleibt stehen, mit einem Hinweis", async (t) => {
  const { userId, rennen } = await konto(t, null, { note: "Ziel 4:00/km" });
  const text = await sage(userId, rennen.id, { uhr: "zielpace", zielPace: "3:50" });
  assert.match(text, /Als Ziel für das Rennen gilt weiter 4:00\/km\. Ist die neue Pace sein Ziel, ändere es am Rennen/);
  assert.deepEqual((await gespeichert(userId, rennen.id)).zielPace, { vonSek: 225, bisSek: 235 });
  assert.match(await executeRaceTool(userId, { action: "update", id: rennen.id, note: "Ziel 4:20/km" }), /gilt weiter die Zielpace 3:45–3:55\/km, die er dafür genannt hat/);
  // Wird sie zu seinem Ziel, gilt ab jetzt das Ziel, in beiden Reihenfolgen: aendert er es, zieht die Uhr mit.
  assert.doesNotMatch(await executeRaceTool(userId, { action: "update", id: rennen.id, note: "Ziel 3:50/km" }), /Zielpace/);
  assert.equal((await gespeichert(userId, rennen.id)).zielPace, undefined);
  assert.equal((await gespeichert(userId, rennen.id)).uhr, "zielpace");
  assert.match(await executeRaceTool(userId, { action: "update", id: rennen.id, note: "Ziel 4:20/km" }), /Für die Uhr: nur das Rennen mit Zielpace 4:15–4:25\/km/);
  assert.doesNotMatch(await sage(userId, rennen.id, { zielPace: "4:20" }), /gilt weiter/);
  assert.equal((await gespeichert(userId, rennen.id)).zielPace, undefined);

  const ohneZiel = await konto(t);
  assert.match(await sage(ohneZiel.userId, ohneZiel.rennen.id, { zielPace: "4:00" }), /Ein Ziel steht am Rennen noch nicht\./);
});

test("nach dem Rennen steht in der Notiz das Ergebnis: auf die Uhr geht davon nichts", async (t) => {
  const { userId, rennen } = await konto(t, { uhr: "zielpace" }, { note: "Ziel 4:00/km", date: shiftIsoDate(heute, -1) }, {}, { autoPushWorkouts: true });
  const g = garmin(t);
  await zeile(userId, { date: shiftIsoDate(heute, -1) });
  assert.doesNotMatch(await executeRaceTool(userId, { action: "update", id: rennen.id, note: "Gelaufen in 29:10, 3:52/km" }), /Uhr/);
  assert.equal(g.trainings.size, 0);
});

test("das Resultat eines Rennens bleibt neben dem Renntag stehen, und der Renntag allein ist keine Diagnose", async (t) => {
  const { userId, rennen } = await konto(t);
  await sage(userId, rennen.id, { startzeit: "11:20" });
  await executeRaceTool(userId, { action: "taktik", id: rennen.id, punkte: [{ art: "pacing", text: "Km 1 in 4:05" }] });
  let r = (await getRaces(userId)).find((x) => x.id === rennen.id);
  assert.equal(r.wettkampfDaten.renntag.startzeit, "11:20");
  await executeRaceTool(userId, { action: "taktik", id: rennen.id, punkte: [] });
  r = (await getRaces(userId)).find((x) => x.id === rennen.id);
  assert.equal(r.wettkampfDaten.renntag.startzeit, "11:20", "ohne Taktik bleibt die Startzeit");
  assert.equal(r.wettkampfDaten.taktik, undefined);
});

// ── Was der Coach liest ─────────────────────────────────────────────────────

const inTagen = (n) => shiftIsoDate(heute, n);
async function kontext(t, rennen, { compact = true, plan = [], verbundeneApps = new Set(["garmin"]) } = {}) {
  const { userId } = await konto(t);
  return buildAthleteContext({
    profile: await getAthleteProfile(userId), memory: [], activities: [],
    healthDays: lastDaysZurich(5).days.map((date) => ({ date, source: "Manuell", sleepHours: 7.5 })),
    zyklusTage: [], krankheitsVorher: [], races: rennen, plan, compact, mahlzeitenFenster: [], verbundeneApps,
  });
}
const lauf = (tage, renntag, mehr = {}) => ({ id: `r${tage}`, name: NAME, date: inTagen(tage), priority: "A", sport: "laufsport", kind: "wettkampf", ...(renntag ? { wettkampfDaten: { renntag } } : {}), ...mehr });
// Die Zeile aus der Liste der Wettkaempfe, nicht die gleichnamige aus dem Plan.
const zeileZu = (text) => {
  const zeilen = text.split("\n");
  const i = zeilen.findIndex((z) => z.startsWith("- ") && z.includes("[id r"));
  return [zeilen[i], zeilen[i + 1]?.startsWith("  Renntag") ? zeilen[i + 1] : ""].join("\n");
};

test("Rennwoche: der Coach sieht Startzeit, Einlaufen und was auf die Uhr gehoert", async (t) => {
  const plan = [{ date: inTagen(4), day: "Do", title: NAME, detail: "20 Min locker einlaufen, dann 3 Steigerungen.", status: "geplant", sessionTyp: "wettkampf" }];
  const text = zeileZu(await kontext(t, [lauf(4, { startzeit: "11:20" })], { plan }));
  // Was im Plan steht, gilt: 20 Min und 3 Steigerungen sind 24, dazu 10 Min Reserve.
  assert.match(text, /\[id r4\]\n {2}Renntag \(manage_races, action renntag\): Start 11:20, Einlaufen ab 10:45 \(20 Min locker, dann 3 Steigerungen über 20 Sek\)\./);
  assert.match(text, /Für die Uhr: nur das Einlaufen, das Rennen startet er selbst als eigene Aktivität\./);
  assert.match(text, /Will er es anders: zielpace \(.*\), ganz \(Einlaufen und Rennen in einem Programm\), nichts\./);

  const ohne = zeileZu(await kontext(t, [lauf(4)]));
  // Gefragt wird aus dem Planlauf (lib/startzeitFrage.ts): was hier steht, liest das Modell bei jeder Nachricht.
  assert.match(ohne, /Einlaufen: 12 Min locker, dann 3 Steigerungen über 20 Sek\. Die Startzeit fehlt\. Nennt er sie, auch weiter oben im Verlauf, trag sie ein\. Von dir aus musst du nicht danach fragen\./);
  assert.doesNotMatch(ohne, /einmal|jetzt/i);
  assert.doesNotMatch(zeileZu(await kontext(t, [lauf(4)], { verbundeneApps: new Set(["oura"]) })), /Uhr:/, "ohne Uhr nur die Zeiten");

  // Steht die Distanz nur im Titel der Planzeile, rechnet der Coach mit derselben wie die Uhr.
  const nurImPlan = [{ ...plan[0], title: "Stadtlauf 10 km" }];
  const mitZiel = zeileZu(await kontext(t, [lauf(4, { uhr: "zielpace" }, { name: "Stadtlauf", note: "Ziel 40:00" })], { plan: nurImPlan }));
  assert.match(mitZiel, /Für die Uhr: nur das Rennen mit Zielpace 3:55–4:05\/km/);
});

test("ausserhalb der Rennwoche steht nur die Startzeit, und beim Planen fragt niemand nach", async (t) => {
  const spaeter = zeileZu(await kontext(t, [lauf(30, { startzeit: "11:20" })]));
  assert.match(spaeter, / · Start 11:20\n$/);
  const planen = zeileZu(await kontext(t, [lauf(4)], { compact: false }));
  assert.doesNotMatch(planen, /Startzeit fehlt|Renntag/);
  assert.match(zeileZu(await kontext(t, [lauf(4, null, { note: "Start 14:05 Uhr" })], { compact: false })), / · Start 14:05\n$/);
});

test("jede Sportart bekommt, was bei ihr geht", () => {
  const z = (name, sport, mehr) => renntagZeile({ name, date: heute, sport, ...mehr }, null, { level: "amateur", sport });
  assert.match(z("HYROX Zürich", "hyrox"), /ganz \(alle Läufe und Stationen als Liste\)/);
  // Die Liste beginnt beim Startschuss: das Einlaufen ist nicht darin, und daneben laeuft keine zweite Aufzeichnung.
  assert.match(z("HYROX Zürich", "hyrox", { wettkampfDaten: { renntag: { uhr: "ganz" } } }), /Für die Uhr: alle Läufe und Stationen als Liste, damit zeichnet er das Rennen auf; das Einlaufen macht er vorher ohne Programm\./);
  assert.match(z("Zeitfahren Biel", "radsport", { wettkampfDaten: { renntag: { startzeit: "09:00" } } }), /Start 09:00, Einfahren ab 08:25 \(20 Min locker, dann 3 Antritte über 20 Sek\)\. Für die Uhr: nur das Einfahren/);
  assert.match(z("SM Lauf 3", "mx", { wettkampfDaten: { renntag: { startzeit: "13:00" } } }), /Start 13:00, Aufwärmen ab 12:40\.$/);
  assert.match(z("Engadin Skimarathon", "ski"), /Startzeit fehlt[^U]*$/, "im Langlauf gibt es nichts fuer die Uhr");
  assert.equal(z("Match gegen Aarau", "fussball"), "", "beim Match weiss es das Team");
  assert.match(z("Jungfrau-Marathon", "laufsport", { eckdaten: { distanzKm: 42.2, hmAuf: 1800, herkunft: "veranstalter" }, wettkampfDaten: { renntag: { startzeit: "08:30" } } }), /Start 08:30\. Für die Uhr: nichts\.|Start 08:30\./);
});

test("ohne eigenes Einlaufen, etwa im Marathon, bietet der Coach auch keines an", () => {
  const athlet = { level: "amateur", sport: "laufsport" };
  const marathon = (uhr) => ({ name: "Zürich Marathon", date: heute, sport: "laufsport", note: "Ziel 4:30/km", wettkampfDaten: { renntag: { startzeit: "08:30", ...(uhr ? { uhr } : {}) } } });
  const sagt = (uhr, detail = null) => renntagZeile(marathon(uhr), detail, athlet).replace(/^.*?renntag\): /s, "");
  assert.equal(sagt(null), "Start 08:30. Für die Uhr: nichts. Will er es anders: zielpace (nur das Rennen mit Zielpace).");
  assert.equal(sagt("zielpace"), "Start 08:30. Für die Uhr: nur das Rennen mit Zielpace 4:25–4:35/km. Will er es anders: nichts.");
  assert.equal(sagt("ganz"), sagt("zielpace"), "ohne Einlaufen ist beides dasselbe");
  for (const uhr of ["zielpace", "ganz"]) assert.doesNotMatch(renntagUhr(marathon(uhr), { title: "Zürich Marathon", detail: "" }, athlet).plan.kurz, /einlauf/i, uhr);
  // Steht im Plan doch eines, gibt es wieder alle vier.
  assert.match(sagt(null, "10 Min locker einlaufen."), /^Start 08:30, Einlaufen ab 08:10 \(10 Min locker\)\. Für die Uhr: nur das Einlaufen, .*zielpace \(.*ganz \(.*nichts\.$/);
  // Huegelig faellt auch die Zielpace weg: dann steht zur Uhr gar nichts da.
  const berg = { name: "Jungfrau-Marathon", date: heute, sport: "laufsport", eckdaten: { distanzKm: 42.2, hmAuf: 1800, herkunft: "veranstalter" }, wettkampfDaten: { renntag: { startzeit: "08:30" } } };
  assert.match(renntagZeile(berg, null, athlet), /renntag\): Start 08:30\.$/);
});

test("Startzeit aus der Notiz: nur, wo Start davor steht, und nie eine Pace", () => {
  const aus = (note) => rennStart({ note });
  assert.equal(aus("Start 11:20"), "11:20");
  assert.equal(aus("Startzeit: 9.30 Uhr, Garderobe in der Turnhalle"), "09:30");
  assert.equal(aus("Startschuss um 14 Uhr"), "14:00");
  assert.equal(aus("Anpfiff 15:00"), "15:00");
  for (const nein of ["Startnummern ab 9:00 Uhr", "Start 5:20/km, dann steigern", "Start 4:00", "Ziel 1:45", "Start in Aarau", "", null]) assert.equal(aus(nein), null, String(nein));
  assert.equal(rennStart({ note: "Start 11:20", wettkampfDaten: { renntag: { startzeit: "11:40" } } }), "11:40", "was er zuletzt sagt, gilt");
});

test("das Werkzeug kennt dieselben vier Moeglichkeiten wie die Rechnung", () => {
  assert.deepEqual(RACE_TOOL.input_schema.properties.uhr.enum, [...UHR_WAHLEN]);
  assert.ok(RACE_TOOL.input_schema.properties.action.enum.includes("renntag"));
});
