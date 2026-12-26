// Der Renntag auf der Uhr (R-155): was aus lib/renntag.ts auf jedem Weg ankommt.
//
// Vorher baute der Generator auch fuer ein Rennen Schritte ueber die ganze Dauer der Planzeile: beim
// Stauseelauf 12 Min Einlaufen, 35 Min «Locker» und zwei Steigerungen, fuer ein Rennen von 30 Min.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Decoder, Stream } from "@garmin/fitsdk";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  const i = zeile.indexOf("=");
  if (i < 0) continue;
  const name = zeile.slice(0, i).trim();
  if (name === "DATABASE_URL" || name === "ENCRYPTION_KEY") process.env[name] = zeile.slice(i + 1).trim().replace(/^"|"$/g, "");
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}
process.env.GARMIN_CLIENT_ID = "unsere-id";
process.env.GARMIN_CLIENT_SECRET = "s";

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, connections, plannedWorkouts, races, users, watchZiele } = await import("../db/schema.ts");
const { encrypt } = await import("../lib/vault.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
const { renntagUhr } = await import("../lib/renntag.ts");
const { bildeAb } = await import("../lib/uhr/abbildung.ts");
const { FIT, GARMIN } = await import("../lib/uhr/faehigkeiten.ts");
const { baueTraining } = await import("../lib/uhr/garminTraining.ts");
const { baueCorosWorkout, COROS } = await import("../lib/uhr/corosPlan.ts");
const { WAHOO } = await import("../lib/uhr/wahooPlan.ts");
const { baueWorkoutFit } = await import("../lib/workoutFile.ts");
const { baueAufbau } = await import("../lib/uhr/aufbau.ts");
const { ablaufKurz, einheitNachricht, planZeileText } = await import("../lib/planRender.ts");
const { intensitaetsProfil } = await import("../lib/intensitaetsProfil.ts");
const { fremdeSchritte, uhrHinweis, uhrNachbesserungNoetig } = await import("../lib/uhr/strukturPruefung.ts");
const { beschaffeStruktur } = await import("../lib/uhr/struktur.ts");
const { pushEinheit, raeumeZielWaisen } = await import("../lib/uhr/zielPush.ts");
const gw = await import("../lib/garminWorkouts.ts");
after(() => db.$client.end?.());

const ID = "11111111-1111-4111-8111-111111111111";
const NAME = "Gippingen Stauseelauf 7.53 km";
const TEXT = "12 Min locker einlaufen, 2–3 Steigerungen. Ohne Verpflegung unterwegs.";
const PACE = { vonSek: 235, bisSek: 245 };
const rennen = (renntag, mehr = {}) => ({ name: NAME, date: "2026-12-31", sport: "laufsport", kind: "wettkampf", priority: "A", ...(renntag ? { wettkampfDaten: { renntag } } : {}), ...mehr });
const plan = (renntag, mehr, athlet = { level: "amateur" }) => renntagUhr(rennen(renntag, mehr), { title: NAME, detail: TEXT }, athlet).plan;
const EINLAUFEN = plan();
const NUR_RENNEN = plan({ uhr: "zielpace", zielPace: PACE });
const ALLES = plan({ uhr: "ganz", zielPace: PACE });
const HYROX = plan({ uhr: "ganz" }, { name: "HYROX Zürich", sport: "hyrox" }, { sex: "male", hyroxDivision: "open" });
const OFFIZIELL = { ...GARMIN, offeneSchritte: true };
const schritte = (t) => t.segments[0].steps;

// ── Was die Geraete bekommen ────────────────────────────────────────────────

test("offener Schritt: wo das Geraet es kann, bleibt er offen, sonst gilt das Ersatzmass, und das steht dabei", () => {
  const kann = bildeAb(ALLES, OFFIZIELL, null);
  assert.equal(kann.unmoeglich, null);
  assert.deepEqual(kann.verluste, []);
  for (const s of kann.plan.steps.slice(2)) assert.deepEqual([s.offen, s.durationMinutes, s.distanceMeters], [true, undefined, undefined]);

  const kannNicht = bildeAb(ALLES, GARMIN, null);
  assert.equal(kannNicht.unmoeglich, null);
  assert.deepEqual(kannNicht.plan.steps.slice(2).map((s) => [s.offen, s.durationMinutes, s.distanceMeters]), [[undefined, 30, undefined], [undefined, undefined, 8000]]);
  assert.deepEqual(kannNicht.verluste.map((v) => v.art), ["offener-schritt", "offener-schritt"]);
  assert.match(kannNicht.verluste[1].text, /«Rennen» endet nach 8 km statt erst auf Tastendruck/);
  assert.ok(!/undefined|null/.test(kannNicht.verluste.map((v) => v.text).join(" ")));
  // Der Name und der Satz fuer die Uhr gehen durch die Abbildung mit, und nur am Renntag.
  assert.deepEqual([kann.plan.titel, kann.plan.kurz, kann.plan.renntag], [ALLES.titel, ALLES.kurz, "ganz"]);
  const gewoehnlich = bildeAb({ sport: "running", steps: [{ kind: "single", stepType: "interval", durationMinutes: 5 }], kurz: "x" }, GARMIN, null).plan;
  assert.deepEqual(Object.keys(gewoehnlich), ["sport", "steps"]);
});

test("HYROX-Liste: ohne offene Schritte geht sie nicht, und die Meldung sagt, was stattdessen geht", async () => {
  for (const geraet of [GARMIN, WAHOO]) {
    const ab = bildeAb(HYROX, geraet, null);
    assert.match(ab.unmoeglich, /Lap-Taste.*nur das Einlaufen/, geraet.label);
  }
  await assert.rejects(gw.buildCreateWorkoutInput({}, "x", bildeAb(HYROX, GARMIN, null).plan, ID), /Lap-Taste/, "der alte Weg sagt dasselbe");
  assert.equal(bildeAb(HYROX, OFFIZIELL, null).unmoeglich, null);
});

test("Garmin: das Einlaufen ist ein kurzes Training, das Rennen steht nicht darin", () => {
  const t = baueTraining(EINLAUFEN.titel, bildeAb(EINLAUFEN, OFFIZIELL, null).plan, ID, { text: TEXT });
  assert.equal(t.workoutName, `Einlaufen: ${NAME}`);
  const [warm, block] = schritte(t);
  assert.equal(schritte(t).length, 2);
  assert.deepEqual([warm.intensity, warm.durationType, warm.durationValue, warm.targetType], ["WARMUP", "TIME", 720, "OPEN"]);
  assert.equal(block.repeatValue, 3);
  assert.deepEqual(block.steps.map((s) => s.durationValue), [20, 60]);
  assert.match(t.description, /^Hier steht nur das Einlaufen\./);
  assert.match(t.description, /\n\n12 Min Einlaufen\n3 × 20 Sek Steigerung \/ 1 Min Locker traben\n\n/);
  assert.ok(!t.description.includes("Verpflegung"), "der Plantext steht im Plan, hier steht der Ablauf");
  assert.ok(gw.gehoertZurZeile(t.description, ID));
});

test("Garmin: Zielpace ist ein offener Schritt mit Band, «alles in einem» endet mit dem Rennen", () => {
  const nur = schritte(baueTraining(NUR_RENNEN.titel, bildeAb(NUR_RENNEN, OFFIZIELL, null).plan, ID));
  assert.equal(nur.length, 1);
  assert.equal(nur[0].durationType, "OPEN");
  assert.equal(nur[0].durationValue ?? null, null, "keine Distanz: sonst waere das Training vor dem Ziel zu Ende");
  assert.equal(nur[0].targetType, "PACE");
  // 4:05 und 3:55 je Kilometer in Metern je Sekunde.
  assert.ok(Math.abs(nur[0].targetValueLow - 1000 / 245) < 0.01 && Math.abs(nur[0].targetValueHigh - 1000 / 235) < 0.01, JSON.stringify(nur[0]));

  const t = baueTraining(ALLES.titel, bildeAb(ALLES, OFFIZIELL, null).plan, ID);
  const alle = schritte(t);
  assert.deepEqual(alle.map((s) => s.durationType ?? s.type), ["TIME", "WorkoutRepeatStep", "OPEN", "OPEN"]);
  assert.match(alle[2].description, /Lap-Taste beim Startschuss/);
  assert.equal(alle[3].targetType, "PACE");
  assert.match(t.description, /Am Start · bis zur Lap-Taste\nRennen · bis zum Stopp · Pace 3:55–4:05/);
});

test("Garmin: die HYROX-Liste hat 16 Schritte, und ihre Beschreibung passt mit Marker hinein", () => {
  const t = baueTraining(HYROX.titel, bildeAb(HYROX, OFFIZIELL, null).plan, ID, { text: TEXT });
  assert.equal(schritte(t).length, 16);
  assert.ok(schritte(t).every((s) => s.durationType === "OPEN" && s.targetType === "OPEN"));
  assert.deepEqual(schritte(t).slice(0, 4).map((s) => s.description), ["Lauf 1 von 8: 1 km", "SkiErg 1000 m", "Lauf 2 von 8: 1 km", "Sled Push 50 m, 152 kg"]);
  assert.match(t.description, /^Auf der Uhr stehen alle Läufe und Stationen\./);
  assert.ok(t.description.length <= 900 && gw.gehoertZurZeile(t.description, ID));
});

test("FIT-Datei und COROS: das Rennen bleibt offen, mit Zielpace", () => {
  const stream = Stream.fromByteArray(baueWorkoutFit(bildeAb(ALLES, FIT, null).plan, ALLES.titel, new Date("2026-12-31T06:00:00Z")));
  const { messages, errors } = new Decoder(stream).read();
  assert.deepEqual(errors, []);
  const fit = messages.workoutStepMesgs;
  assert.deepEqual(fit.map((s) => s.durationType), ["time", "time", "time", "time", "time", "time", "time", "open", "open"]);
  assert.equal(fit.at(-1).targetType, "speed");

  const coros = baueCorosWorkout(bildeAb(ALLES, COROS, null).plan, { title: ALLES.titel, plannedWorkoutId: ID, date: "2026-12-31" });
  assert.ok(coros.ok, coros.error);
  assert.deepEqual(coros.workout.Structure.slice(-2).map((s) => s.Length.Unit), ["EndManually", "EndManually"]);
});

// ── Was der Athlet auf der Karte sieht ──────────────────────────────────────

test("Karte: die Abschnitte heissen, was sie sind, und HYROX ist ein Block mit 16 Zeilen", () => {
  const titel = (p) => baueAufbau(p).bloecke.map((b) => b.titel);
  assert.deepEqual(titel(EINLAUFEN), ["Einlaufen", "Steigerungen"]);
  assert.deepEqual(titel(NUR_RENNEN), ["Rennen"]);
  assert.deepEqual(titel(ALLES), ["Einlaufen", "Steigerungen", "Am Start", "Rennen"]);
  assert.equal(baueAufbau(NUR_RENNEN).bloecke[0].vorgabe, "bis zum Stopp · Pace 3:55-4:05");
  assert.equal(baueAufbau(ALLES).bloecke[2].text, "Lap-Taste beim Startschuss");
  assert.deepEqual(titel(HYROX), ["Rennen"]);
  const [block] = baueAufbau(HYROX).bloecke;
  assert.equal(block.zeilen.length, 16);
  assert.deepEqual(block.zeilen.slice(2, 4).map((z) => [z.name, z.vorgabe]), [["Lauf 2 von 8", "1 km"], ["Sled Push", "50 m, 152 kg"]]);
  assert.match(ablaufKurz(baueAufbau(HYROX), 900), /^Lauf 1 von 8: 1 km \/ SkiErg 1000 m \/ Lauf 2 von 8: 1 km \/ Sled Push 50 m, 152 kg \/ /);
});

test("Coach und Messenger sagen, dass nur das Einlaufen auf der Uhr ist", () => {
  const p = { date: "2026-12-31", day: "Do", title: NAME, detail: TEXT, durationMin: 50, sessionTyp: "wettkampf", watchStatus: "pushed" };
  assert.match(planZeileText({ ...p, aufbau: baueAufbau(EINLAUFEN) }, false), /\[auf der Uhr: nur das Einlaufen, das Rennen startet der Athlet selbst\]/);
  assert.match(planZeileText({ ...p, aufbau: baueAufbau(NUR_RENNEN) }, false), /\[auf der Uhr\]/);
  assert.match(planZeileText(p, false), /\[auf der Uhr\]/);
  const nachricht = einheitNachricht({ ...p, aufbau: baueAufbau(EINLAUFEN) }, false);
  assert.match(nachricht, /50 Min, Wettkampf · Einlaufen auf der Uhr\n12 Min locker einlaufen/);
  assert.match(einheitNachricht({ ...p, aufbau: baueAufbau(ALLES) }, false), /Wettkampf · auf der Uhr\n/);
});

test("Karte: das Profil zeigt den ganzen Tag, das Rennen als harten Rest", () => {
  const p = intensitaetsProfil(EINLAUFEN, "wettkampf", 50);
  assert.equal(p.at(-1).stufe, "hart");
  // 16 Min Einlaufen samt Steigerungen, der Rest der 50 Min ist das Rennen.
  assert.ok(Math.abs(p.at(-1).anteil - 34 / 50) < 0.02, JSON.stringify(p));
  assert.deepEqual(intensitaetsProfil(NUR_RENNEN, "wettkampf", 50), [{ anteil: 1, stufe: "hart" }]);
  assert.ok(intensitaetsProfil(EINLAUFEN, "wettkampf", null).every((a) => Number.isFinite(a.anteil)), "ohne Dauer nur das Einlaufen");
});

test("die Dauerpruefung meldet am Renntag nichts, und alte Schritte erkennt sie als fremd", () => {
  const zeile = { title: NAME, detail: TEXT, durationMin: 50, sessionTyp: "wettkampf" };
  assert.equal(uhrHinweis({ ...zeile, watchPlan: EINLAUFEN }), null, "16 von 50 Min sind hier richtig");
  assert.equal(uhrNachbesserungNoetig({ ...zeile, watchPlan: EINLAUFEN }), false);
  const alt = { sport: "running", quelle: "code", steps: [{ kind: "single", stepType: "warmup", durationMinutes: 12 }, { kind: "single", stepType: "interval", durationMinutes: 35, description: "Locker" }] };
  assert.equal(fremdeSchritte({ ...zeile, watchPlan: alt }), true);
  assert.equal(uhrNachbesserungNoetig({ ...zeile, watchPlan: alt }), true, "liegt das falsche Training schon auf der Uhr, geht das richtige noch einmal hin");
  // Aus dem Rennen wurde ein lockerer Lauf: das Einlaufen von damals gehoert nicht mehr dazu.
  assert.equal(fremdeSchritte({ ...zeile, sessionTyp: "z1z2", watchPlan: EINLAUFEN }), true);
  assert.equal(fremdeSchritte({ ...zeile, sessionTyp: "z1z2", watchPlan: alt }), false);
  assert.equal(fremdeSchritte({ ...zeile, watchPlan: null }), false);
});

// ── Der ganze Weg, mit Datenbank und nachgestelltem Garmin ──────────────────

const echtesFetch = globalThis.fetch;
function garmin(t) {
  const g = { trainings: new Map(), termine: new Map(), naechste: 1000 };
  t.after(() => {
    globalThis.fetch = echtesFetch;
  });
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    assert.equal(u.origin, "https://apis.garmin.com");
    const methode = init.method ?? "GET";
    const rumpf = init.body ? JSON.parse(init.body) : null;
    const id = u.pathname.split("/").pop();
    if (u.pathname.endsWith("/user/permissions")) return Response.json({ permissions: ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT"] });
    if (methode === "POST" && u.pathname === "/workoutportal/workout/v2") {
      const neu = ++g.naechste;
      g.trainings.set(String(neu), rumpf);
      return Response.json({ ...rumpf, workoutId: neu });
    }
    if (methode === "POST" && u.pathname === "/training-api/schedule/") {
      const neu = ++g.naechste;
      g.termine.set(String(neu), { scheduleId: neu, workoutId: rumpf.workoutId, date: rumpf.date });
      return Response.json(neu);
    }
    if (u.pathname === "/training-api/schedule") return Response.json([...g.termine.values()].filter((x) => x.date >= u.searchParams.get("startDate") && x.date <= u.searchParams.get("endDate")));
    const wo = u.pathname.includes("/schedule/") ? g.termine : g.trainings;
    if (!wo.has(id)) return Response.json({ errorMessage: "not yours" }, { status: 404 });
    if (methode === "DELETE") return wo.delete(id), new Response(null, { status: 204 });
    return Response.json(wo.get(id));
  };
  return g;
}

const heute = todayIsoZurich();
let nr = 0;
/** Ein Konto mit offizieller Garmin-Verbindung und dem Rennen von heute im Kalender. */
async function konto(t, renntag, rennwerte = {}, profil = {}) {
  const [u] = await db.insert(users).values({ email: `renntag-${Date.now()}-${process.pid}-${++nr}@example.invalid`, name: "R" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, level: "amateur", sport: "laufsport", planLastRegeneratedAt: new Date(), ...profil });
  await db.insert(connections).values({
    userId: u.id, provider: "garmin", accessTokenEnc: encrypt("zugang"), refreshTokenEnc: encrypt("neu"), expiresAt: new Date(Date.now() + 86_400_000),
    externalId: `rt-${process.pid}-${nr}`, meta: { weg: "offiziell", garminRechte: ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT"] },
  });
  const [r] = await db.insert(races).values({ userId: u.id, name: NAME, date: heute, priority: "A", sport: "laufsport", wettkampfDaten: renntag ? { renntag } : null, ...rennwerte }).returning();
  t.after(() => db.delete(users).where(eq(users.id, u.id)));
  return { userId: u.id, rennen: r };
}
const ALT = { sport: "running", quelle: "code", steps: [{ kind: "single", stepType: "warmup", durationMinutes: 12, description: "Locker einlaufen" }, { kind: "single", stepType: "interval", durationMinutes: 35, description: "Locker" }] };
async function zeile(userId, werte = {}) {
  const [r] = await db.insert(plannedWorkouts).values({ userId, day: "Do", date: heute, title: NAME, detail: TEXT, sessionTyp: "wettkampf", durationMin: 50, watchEligible: true, watchPlan: ALT, watchStatus: "pending_approval", ...werte }).returning();
  return r;
}
const lies = async (id) => (await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.id, id)))[0];
const aufDerUhr = (g) => [...g.termine.values()].map((x) => g.trainings.get(String(x.workoutId))?.workoutName);

test("einzeln geschickt: auf der Uhr liegt nur das Einlaufen, die Planzeile heisst weiter wie das Rennen", async (t) => {
  const { userId } = await konto(t);
  const g = garmin(t);
  const r = await zeile(userId);
  const erg = await gw.pushWorkoutToWatch(userId, r);
  assert.equal(erg.ok, true, erg.error);
  assert.deepEqual(erg.verluste ?? [], [], "kein Hinweis auf fehlende 34 Minuten");
  assert.deepEqual(aufDerUhr(g), [`Einlaufen: ${NAME}`]);
  assert.equal(schritte([...g.trainings.values()][0]).length, 2);
  const n = await lies(r.id);
  assert.deepEqual([n.title, n.watchStatus, n.watchPlan.renntag], [NAME, "pushed", "einlaufen"], "die falschen alten Schritte sind ersetzt");
});

test("der Sammel-Push geht denselben Weg, und ein zweiter Lauf legt nichts Neues an", async (t) => {
  const { userId } = await konto(t, { uhr: "zielpace", zielPace: PACE });
  const g = garmin(t);
  const r = await zeile(userId);
  await gw.pushEligibleWorkoutsToWatch(userId);
  assert.deepEqual(aufDerUhr(g), [`Rennen: ${NAME}`]);
  assert.equal(schritte([...g.trainings.values()][0])[0].durationType, "OPEN");
  await gw.pushEligibleWorkoutsToWatch(userId);
  assert.equal(g.trainings.size, 1);
  assert.equal((await lies(r.id)).watchPlan.renntag, "zielpace");
});

test("«nichts auf die Uhr»: was schon dort liegt, faellt weg, und es gilt nicht als Fehlschlag", async (t) => {
  const { userId, rennen: rennzeile } = await konto(t);
  const g = garmin(t);
  const r = await zeile(userId);
  await gw.pushEligibleWorkoutsToWatch(userId);
  assert.equal(g.termine.size, 1);

  await db.update(races).set({ wettkampfDaten: { renntag: { uhr: "nichts" } } }).where(eq(races.id, rennzeile.id));
  await db.update(plannedWorkouts).set({ watchStatus: "pending_approval" }).where(eq(plannedWorkouts.id, r.id));
  await gw.pushEligibleWorkoutsToWatch(userId);
  assert.deepEqual([g.termine.size, g.trainings.size], [0, 0]);
  const einzeln = await gw.pushWorkoutToWatch(userId, await lies(r.id));
  assert.equal(einzeln.ok, false);
  assert.match(einzeln.error, /so hast du es mit dem Coach abgemacht/);
  const n = await lies(r.id);
  assert.deepEqual([n.watchStatus, n.watchPushError, n.garminWorkoutId], ["pending_approval", null, null]);
});

test("ein abgesagtes Rennen und ein Match bringen nichts auf die Uhr", async (t) => {
  const ab = await konto(t, null, { cancelledAt: new Date() });
  const r1 = await beschaffeStruktur(ab.userId, await zeile(ab.userId));
  assert.deepEqual([r1.ok, r1.nichtsFuerDieUhr], [false, true]);
  assert.match(r1.error, /abgesagt/);
  const match = await konto(t, null, { name: "Match gegen Aarau", sport: "fussball" }, { sport: "fussball" });
  const r2 = await beschaffeStruktur(match.userId, await zeile(match.userId, { title: "Match gegen Aarau", detail: "Anpfiff 15 Uhr.", durationMin: 90 }));
  assert.deepEqual([r2.ok, r2.nichtsFuerDieUhr], [false, true]);
});

test("ein Training am selben Tag, das kein Rennen ist, geht den gewoehnlichen Weg", async (t) => {
  const { userId } = await konto(t);
  const r = await zeile(userId, { title: "Lockerer Lauf", detail: "30 Min locker laufen.", sessionTyp: "z1z2", durationMin: 30, watchPlan: EINLAUFEN });
  const s = await beschaffeStruktur(userId, r);
  assert.equal(s.ok, true, s.error);
  assert.equal(s.watchPlan.renntag, undefined, "das Einlaufen eines Rennens bleibt nicht an einer anderen Einheit haengen");
  assert.equal(s.erzeugt, true);
});

test("die Datenbank ordnet die Felder um: unveraenderte Schritte gelten trotzdem nicht als neu", async (t) => {
  const { userId } = await konto(t);
  const r = await zeile(userId);
  assert.equal((await beschaffeStruktur(userId, r)).erzeugt, true);
  assert.equal((await beschaffeStruktur(userId, await lies(r.id))).erzeugt, false);
});

test("andere Uhren: der Name sagt auch dort, was auf der Uhr ist", async (t) => {
  const { userId } = await konto(t);
  const r = await zeile(userId);
  const log = [];
  const uhr = {
    kennung: "intervals",
    faehigkeiten: { ...COROS, kennung: "intervals", label: "Testziel" },
    fensterTage: 14,
    async zugang() {
      return { ok: true, zugang: {} };
    },
    async schreibe(_zugang, auftrag) {
      log.push([auftrag.zeile.title, auftrag.plan.steps.length]);
      return { ok: true, kennungen: { eventId: "e1" } };
    },
    async entferne() {
      log.push("weg");
      return { ok: true };
    },
  };
  const erg = await pushEinheit(uhr, userId, r);
  assert.equal(erg.ok, true, JSON.stringify(erg));
  assert.deepEqual(log, [[`Einlaufen: ${NAME}`, 2]]);

  // Danach will er nichts mehr auf der Uhr: kein Fehlschlag, und das Einlaufen von vorhin faellt weg.
  await db.update(races).set({ wettkampfDaten: { renntag: { uhr: "nichts" } } }).where(eq(races.userId, userId));
  const nichts = await pushEinheit(uhr, userId, r);
  assert.deepEqual([nichts.ok, nichts.nichtsFuerDieUhr], [false, true]);
  assert.deepEqual(await raeumeZielWaisen(uhr, userId, heute), { abgeraeumt: 1, offen: 0 });
  assert.deepEqual([log.at(-1), log.length], ["weg", 2]);
  // Lag dort nie etwas, bleibt auch keine Zeile zurueck.
  assert.equal((await pushEinheit(uhr, userId, r)).nichtsFuerDieUhr, true);
  assert.equal((await db.select().from(watchZiele).where(eq(watchZiele.userId, userId))).length, 0);
});

test("ab morgen: liegt das falsche Training schon auf der Uhr, tauscht der Sammel-Push es aus", async (t) => {
  const morgen = shiftIsoDate(heute, 1);
  const { userId } = await konto(t, null, { date: morgen });
  const g = garmin(t);
  await zeile(userId, { date: morgen, watchStatus: "pushed" });
  await gw.pushEligibleWorkoutsToWatch(userId);
  // Endet der genaue Teil des Plans heute (Sonntag), kommt die naechste Woche erst mit der Wochenplanung.
  const { genauBisAm } = await import("../lib/planFenster.ts");
  assert.deepEqual(aufDerUhr(g), genauBisAm(heute, new Date()) >= morgen ? [`Einlaufen: ${NAME}`] : []);
});
