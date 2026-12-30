// Der Weg einer falschen Uhr-Struktur, seit dem 07.11.2026:
//   1. die Erzeugung bessert nach — jeder weitere Entwurf sieht die Befunde
//      des vorigen (mitNachbesserung);
//   2. ensureWatchPlan laesst keine Struktur mit FEHLER auf die Uhr, sondern
//      nimmt den ehrlichen Ersatz (ein Block ueber die geplante Dauer);
//   3. der Sammel-Push schreibt eine schon gepushte falsche Struktur ab morgen
//      neu, und danach ist Ruhe.
//
// Kein Modellaufruf: die Entwuerfe kommen von einer Attrappe, und fuer den
// Rest sind die Schluessel unten ausdruecklich entfernt — ein Versuch, ein
// Modell zu fragen, scheitert sofort an "Kein Schluessel" (das ist der
// Fehlschlag-Weg, den Teil 2 und 3 pruefen).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

delete process.env.OPENROUTER_API_KEY;
delete process.env.ANTHROPIC_API_KEY;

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
const { athleteProfiles, connections, plannedWorkouts, users } = await import("../db/schema.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
const { resetGarminSportTypeCache } = await import("../lib/garminSportTypes.ts");
const { bewerteEntwurf, ensureWatchPlan, mitNachbesserung } = await import("../lib/watchStepGen.ts");
const { normalisiereSchritte } = await import("../lib/uhr/strukturPruefung.ts");
const gw = await import("../lib/garminWorkouts.ts");
const { ERICH_GRUNDLAUF, FYNN_RADWATT, OK_ERICH_SUBSCHWELLE } = await import("./uhrStrukturFaelle.mjs");

// Der Sammel-Push schreibt nur den genauen Teil des Plans auf die Uhr, und der endet am
// Sonntag (lib/planFenster.ts). "Morgen" und "in drei Tagen" lagen damit am Wochenende
// ausserhalb: die zwei Durchlauf-Tests unten waren von Freitag bis Sonntag rot. Der
// Anker sagt, die naechste Woche sei geplant — der Zustand jedes Kontos ab Sonntagabend —,
// dann reicht das Fenster an jedem Wochentag ueber die Tage des Tests.
const { sonntagDerWoche, wochenplanungAb } = await import("../lib/planFenster.ts");
const NAECHSTE_WOCHE_GEPLANT = wochenplanungAb(shiftIsoDate(sonntagDerWoche(todayIsoZurich()), 1));

const SCHWELLEN_ERICH = { lthrRun: 160, ftpWatts: 180, lthrRide: 153, strydCpWatts: 373, thresholdPaceMinPerKm: 4.533 };
const SCHWELLEN_FYNN = { lthrRun: 183, ftpWatts: 200, lthrRide: 149, strydCpWatts: 416, thresholdPaceMinPerKm: 4.117 };

// ── 1. DIE ERZEUGUNG BESSERT NACH ───────────────────────────────────────────

const ERICH_PARAMS = { detail: ERICH_GRUNDLAUF.detail, sport: "running", durationMin: 88, schwellen: SCHWELLEN_ERICH };
const bewerte = (steps) => bewerteEntwurf(ERICH_PARAMS, steps);
// Was das Modell am 12.11. tatsaechlich lieferte: nur die Bloecke.
const NUR_BLOECKE = ERICH_GRUNDLAUF.plan.steps;
// Mit Ein- und Auslaufen, aber ohne den Rest dazwischen: noch 49 statt 88 Min.
const MIT_EINLAUFEN = [{ kind: "single", stepType: "warmup", durationMinutes: 12 }, ...NUR_BLOECKE, { kind: "single", stepType: "cooldown", durationMinutes: 5 }];
// So haette er auf die Uhr gehoert: 12 + 4x(5+3) + 51 + 5 = 100 Min ... zu lang;
// mit dem Rest bis zum Ende: 12 + 32 + 39 + 5 = 88 Min.
const RICHTIG = [
  { kind: "single", stepType: "warmup", durationMinutes: 12, description: "Einschwingen locker, 170-180 Schritte/min" },
  ...NUR_BLOECKE,
  { kind: "single", stepType: "interval", durationMinutes: 39, description: "Rest gleichmässig Z2, 170-180 Schritte/min" },
  { kind: "single", stepType: "cooldown", durationMinutes: 5, description: "Auslaufen" },
];

function attrappeModell(antworten) {
  const aufrufe = [];
  const aufruf = async (model, korrektur) => {
    aufrufe.push({ model, korrektur });
    const a = antworten[aufrufe.length - 1];
    if (a instanceof Error) throw a;
    return a;
  };
  return { aufrufe, aufruf };
}
const MODELLE = { guenstig: "z-ai/glm-5.3-flash", stark: "deepseek/deepseek-v4.1-flash-1017" };
const immerZeit = { zeitReicht: () => true, kontext: "test" };

test("die Bewertung kennt Erichs Fehler — und haelt die richtige Struktur fuer fehlerfrei", () => {
  const schlecht = bewerte(NUR_BLOECKE);
  assert.equal(schlecht.form, true);
  assert.equal(schlecht.fehler.length, 2, schlecht.fehler.join(" | "));
  assert.deepEqual(bewerte(RICHTIG), { form: true, fehler: [], vermutungen: [] });
  assert.deepEqual(bewerte([{ kind: "single", stepType: "interval" }]).form, false, "ohne Massangabe nimmt Garmin den Schritt nicht");
});

test("der zweite Entwurf sieht, was am ersten falsch war — und wird genommen", async () => {
  const m = attrappeModell([{ ok: true, steps: NUR_BLOECKE }, { ok: true, steps: RICHTIG }]);
  const r = await mitNachbesserung(MODELLE, m.aufruf, bewerte, immerZeit);
  assert.equal(r.ok, true);
  assert.equal(r.steps, RICHTIG);
  assert.deepEqual(m.aufrufe.map((a) => a.model), [MODELLE.guenstig, MODELLE.stark]);
  assert.deepEqual(m.aufrufe[0].korrektur, [], "der erste Entwurf bekommt keine Vorgabe");
  assert.ok(m.aufrufe[1].korrektur.some((k) => /nur 32 Min, geplant sind 88 Min/.test(k)), m.aufrufe[1].korrektur.join(" | "));
  assert.ok(m.aufrufe[1].korrektur.some((k) => /beginnt direkt mit der Belastung/.test(k)));
});

test("bleibt ein Fehler, kommt ein dritter Entwurf mit den Befunden des zweiten — zurueck kommt der beste", async () => {
  const m = attrappeModell([{ ok: true, steps: NUR_BLOECKE }, { ok: true, steps: MIT_EINLAUFEN }, { ok: true, steps: NUR_BLOECKE }]);
  const r = await mitNachbesserung(MODELLE, m.aufruf, bewerte, immerZeit);
  assert.equal(m.aufrufe.length, 3);
  assert.deepEqual(m.aufrufe.map((a) => a.model), [MODELLE.guenstig, MODELLE.stark, MODELLE.stark]);
  assert.ok(!m.aufrufe[2].korrektur.some((k) => /beginnt direkt/.test(k)), "der dritte bekommt die Befunde des ZWEITEN");
  assert.ok(m.aufrufe[2].korrektur.some((k) => /nur 49 Min, geplant sind 88 Min/.test(k)), m.aufrufe[2].korrektur.join(" | "));
  assert.equal(r.steps, MIT_EINLAUFEN, "ein Fehler ist besser als zwei");
});

test("eine Vermutung allein kostet keinen dritten Aufruf", async () => {
  // Kraft ohne Uebungsnamen: das ist eine Vermutung (lib/uhrStrukturTreue.ts), kein Fehler.
  const kraft = { detail: "3x Kniebeuge, 3x Rudern", sport: "strength", durationMin: 20 };
  const ohneNamen = [{ kind: "repeat", iterations: 3, steps: [{ kind: "single", stepType: "interval", durationMinutes: 1 }, { kind: "single", stepType: "rest", durationMinutes: 2 }] }, { kind: "repeat", iterations: 3, steps: [{ kind: "single", stepType: "interval", durationMinutes: 1 }, { kind: "single", stepType: "rest", durationMinutes: 2 }] }];
  const m = attrappeModell([{ ok: true, steps: ohneNamen }, { ok: true, steps: ohneNamen }, { ok: true, steps: ohneNamen }]);
  const r = await mitNachbesserung(MODELLE, m.aufruf, (s) => bewerteEntwurf(kraft, s), immerZeit);
  assert.equal(r.ok, true);
  assert.equal(m.aufrufe.length, 2);
  assert.match(m.aufrufe[1].korrektur.join(" "), /Übungsnamen/);
});

test("ohne Zeit kein weiterer Entwurf, ein Wurf ist kein Entwurf, und nur Fehlschlaege bleiben ein Fehlschlag", async () => {
  const knapp = attrappeModell([{ ok: true, steps: NUR_BLOECKE }, { ok: true, steps: RICHTIG }]);
  const r1 = await mitNachbesserung(MODELLE, knapp.aufruf, bewerte, { zeitReicht: () => false, kontext: "test" });
  assert.equal(knapp.aufrufe.length, 1);
  assert.equal(r1.steps, NUR_BLOECKE, "der einzige Entwurf kommt zurueck — ob er auf die Uhr darf, entscheidet ensureWatchPlan");

  const wurf = attrappeModell([new Error("Netz weg"), { ok: true, steps: RICHTIG }]);
  const r2 = await mitNachbesserung(MODELLE, wurf.aufruf, bewerte, immerZeit);
  assert.equal(r2.steps, RICHTIG);

  const nichts = attrappeModell([{ ok: false, error: "eins" }, { ok: false, error: "zwei" }, { ok: false, error: "drei" }]);
  const r3 = await mitNachbesserung(MODELLE, nichts.aufruf, bewerte, immerZeit);
  assert.deepEqual(r3, { ok: false, error: "zwei" }, "ohne Entwurf mit Befund kein dritter Versuch; der letzte Fehler zaehlt");
});

test("mit nur einem Modell (Not-Schalter) hoechstens zwei Entwuerfe", async () => {
  const m = attrappeModell([{ ok: true, steps: NUR_BLOECKE }, { ok: true, steps: NUR_BLOECKE }, { ok: true, steps: NUR_BLOECKE }]);
  await mitNachbesserung({ guenstig: "claude-sonnet", stark: "claude-sonnet" }, m.aufruf, bewerte, immerZeit);
  assert.equal(m.aufrufe.length, 2);
});

// ── 2. ENSUREWATCHPLAN: KEIN FEHLER AUF DIE UHR ─────────────────────────────

const ERICH_ZEILE = {
  title: ERICH_GRUNDLAUF.titel,
  detail: ERICH_GRUNDLAUF.detail,
  durationMin: 88,
  watchEligible: true,
  watchPlan: ERICH_GRUNDLAUF.plan,
};

/** Eine Zahl, die der Code nicht versteht: dann baut das Modell, und hier gibt es keines. */
const NUR_MIT_MODELL = { ...ERICH_ZEILE, detail: `${ERICH_ZEILE.detail} Nimm Karte 7.` };
const laengen = (steps) => steps.map((s) => (s.kind === "repeat" ? [s.iterations, ...s.steps.map((k) => k.durationMinutes)] : s.durationMinutes));

test("eine gespeicherte falsche Struktur baut der Code aus dem Text neu — auf jedem Weg, ohne Modellaufruf", async () => {
  // Bis zum 29.12.2026 kam hier der Ersatz, wenn der Aufrufer keinen Neubau erlaubt hatte. Aus dem Text kostet er nichts (R-135).
  const r = await ensureWatchPlan(ERICH_ZEILE, "", undefined, { schwellen: SCHWELLEN_ERICH });
  assert.equal(r.ok, true);
  assert.equal(r.erzeugt, true, "der neue Ablauf muss gespeichert werden");
  assert.equal(r.watchPlan.vereinfacht, undefined);
  assert.deepEqual(laengen(r.watchPlan.steps), [12, [4, 5, 3], 39, 5]);
});

test("kann der Code den Text nicht lesen, geht sie als ehrlicher Ersatz auf die Uhr — ohne Modellaufruf", async () => {
  const r = await ensureWatchPlan(NUR_MIT_MODELL, "", undefined, { schwellen: SCHWELLEN_ERICH });
  assert.equal(r.ok, true);
  assert.equal(r.erzeugt, true, "der Ersatz muss gespeichert werden");
  assert.deepEqual(r.watchPlan.steps, [{ kind: "single", stepType: "interval", durationMinutes: 88, description: ERICH_GRUNDLAUF.titel.slice(0, 60) }]);
  assert.match(r.watchPlan.vereinfacht, /nur 32 Min, geplant sind 88 Min/);
  assert.match(r.strukturHinweis, /vereinfacht als ein Block über 88 Min/);
});

test("der Sammel-Weg (einmal) baut neu — aus dem Text, ohne Modell: die ganzen 88 Min", async () => {
  // Bis zum 25.12.2026 stand hier der Ersatz: ein Block ueber 88 Min. Der Code liest diesen Text jetzt selbst (R-135).
  const r = await ensureWatchPlan(ERICH_ZEILE, "", undefined, { schwellen: SCHWELLEN_ERICH, neuBeiUnvollstaendig: "einmal" });
  assert.equal(r.ok, true);
  assert.equal(r.erzeugt, true);
  assert.equal(r.watchPlan.quelle, "code");
  assert.equal(r.watchPlan.vereinfacht, undefined);
  assert.equal(r.strukturHinweis, undefined);
  assert.match(r.watchPlan.nachgebaut, /^\d{4}-\d{2}-\d{2}$/, "ersetzt eine gespeicherte Struktur");
  assert.deepEqual(laengen(r.watchPlan.steps), [12, [4, 5, 3], 39, 5]);
});

test("der Sammel-Weg (einmal) baut neu — reicht der Text nicht und scheitert das Modell, kommt der Ersatz mit Neubau-Marke", async () => {
  const r = await ensureWatchPlan(NUR_MIT_MODELL, "", undefined, { schwellen: SCHWELLEN_ERICH, neuBeiUnvollstaendig: "einmal" });
  assert.equal(r.ok, true);
  assert.equal(r.watchPlan.steps.length, 1);
  assert.ok(r.watchPlan.vereinfacht);
  assert.match(r.watchPlan.nachgebaut, /^\d{4}-\d{2}-\d{2}$/, "der eine Versuch ist verbraucht");
});

// Fuer den Weg ueber das Modell: eine Attrappe statt generateWatchSteps, die
// festhaelt, was sie bekommt.
function attrappeErzeugung(antwort) {
  const aufrufe = [];
  return {
    aufrufe,
    erzeugen: async (params) => {
      aufrufe.push(params);
      return antwort;
    },
  };
}
const NEUE_ZEILE = { ...ERICH_ZEILE, watchPlan: { sport: "running", steps: [] } };

test("liefert das Modell eine falsche Struktur, geht der Ersatz auf die Uhr — nicht die falsche", async () => {
  const e = attrappeErzeugung({ ok: true, steps: NUR_BLOECKE, kurz: "Langer Grundlauf" });
  const r = await ensureWatchPlan(NEUE_ZEILE, "", undefined, { schwellen: SCHWELLEN_ERICH, erzeugen: e.erzeugen });
  assert.equal(r.ok, true);
  assert.equal(r.erzeugt, true);
  assert.equal(r.watchPlan.steps.length, 1);
  assert.equal(r.watchPlan.steps[0].durationMinutes, 88);
  assert.equal(r.watchPlan.kurz, "Langer Grundlauf", "der Satz fuer /plan bleibt");
  assert.equal(r.watchPlan.nachgebaut, undefined, "nichts ersetzt — es gab keine gespeicherte Struktur");
  assert.match(r.strukturHinweis, /vereinfacht/);
});

test("liefert es eine richtige, geht genau die auf die Uhr — und Dauer, Frist und Schwellen kamen beim Modell an", async () => {
  const e = attrappeErzeugung({ ok: true, steps: RICHTIG });
  const bis = Date.now() + 60_000;
  const r = await ensureWatchPlan(NEUE_ZEILE, "FTP Rad: 180 W", "nutzer-1", { schwellen: SCHWELLEN_ERICH, erzeugen: e.erzeugen, bisMs: bis });
  assert.equal(r.ok, true);
  assert.equal(r.watchPlan.vereinfacht, undefined);
  // Normalisiert: die Bloecke trugen ihren Text im Kraft-Feld `hinweis` —
  // auf der Uhr steht er jetzt als Schrittname statt "Interval 5:00".
  assert.deepEqual(r.watchPlan.steps, normalisiereSchritte({ sport: "running", steps: RICHTIG }).steps);
  assert.equal(r.watchPlan.steps[1].steps[0].description, "170-180 Schritte/min, Deckel 5:40/km und 320 W hart einhalten");
  assert.equal(r.strukturHinweis, undefined);
  const [p] = e.aufrufe;
  assert.equal(p.durationMin, 88);
  assert.equal(p.bisMs, bis);
  assert.equal(p.schwellen, SCHWELLEN_ERICH);
  assert.equal(p.thresholds, "FTP Rad: 180 W");
  assert.equal(p.userId, "nutzer-1");
});

test("ohne geplante Dauer gibt es keinen Ersatz: die Struktur geht mit ihrem Hinweis", async () => {
  const e = attrappeErzeugung({ ok: true, steps: NUR_BLOECKE });
  const r = await ensureWatchPlan({ ...NEUE_ZEILE, durationMin: null }, "", undefined, { schwellen: SCHWELLEN_ERICH, erzeugen: e.erzeugen });
  assert.equal(r.ok, true);
  assert.equal(r.watchPlan.vereinfacht, undefined);
  assert.match(r.strukturHinweis, /beginnt direkt mit der Belastung/);
});

test("eine richtige gespeicherte Struktur bleibt — nur normalisiert, ohne Hinweis", async () => {
  const r = await ensureWatchPlan(
    { title: OK_ERICH_SUBSCHWELLE.titel, detail: OK_ERICH_SUBSCHWELLE.detail, durationMin: OK_ERICH_SUBSCHWELLE.durationMin, watchEligible: true, watchPlan: OK_ERICH_SUBSCHWELLE.plan },
    "",
    undefined,
    { schwellen: SCHWELLEN_ERICH, neuBeiUnvollstaendig: "einmal" },
  );
  assert.equal(r.ok, true);
  assert.equal(r.erzeugt, false);
  assert.equal(r.strukturHinweis, undefined);
  assert.deepEqual(r.watchPlan.steps, OK_ERICH_SUBSCHWELLE.plan.steps);
});

test("Fynns Lauf vom 13.11. verliert die Rad-Watt, behaelt aber seinen Aufbau", async () => {
  const r = await ensureWatchPlan(
    { title: FYNN_RADWATT.titel, detail: FYNN_RADWATT.detail, durationMin: 42, watchEligible: true, watchPlan: FYNN_RADWATT.plan },
    "",
    undefined,
    { schwellen: SCHWELLEN_FYNN },
  );
  assert.equal(r.ok, true);
  assert.equal(r.erzeugt, false);
  assert.ok(!r.watchPlan.vereinfacht);
  assert.equal(r.verluste.filter((v) => v.art === "ziel-entfaellt").length, 2);
  const [einlaufen, hauptteil] = r.watchPlan.steps;
  assert.equal(einlaufen.stepType, "warmup");
  assert.equal(einlaufen.target, undefined);
  assert.equal(hauptteil.durationMinutes, 25);
  assert.equal(hauptteil.target, undefined);
  assert.ok(r.watchPlan.steps.every((s) => s.kind !== "repeat" || s.iterations > 1), "auch die 1x-Bloecke sind weg");
});

// ── 3. DER SAMMEL-PUSH BESSERT NACH, WAS SCHON AUF DER UHR LIEGT ────────────

function attrappe() {
  const log = [];
  let naechsteId = 700;
  return {
    log,
    workouts: {
      async getTypes() {
        return { workoutSportTypes: [{ sportTypeId: 1, sportTypeKey: "running" }] };
      },
      async create(input) {
        log.push(["create", input]);
        naechsteId++;
        return { workoutId: naechsteId };
      },
      async schedule(o) {
        log.push(["schedule", o]);
        return { workoutScheduleId: 9000 + Number(o.workoutId) };
      },
      async unschedule(id) {
        log.push(["unschedule", String(id)]);
      },
      async delete(id) {
        log.push(["delete", String(id)]);
      },
    },
  };
}

async function testkonto() {
  const [u] = await db
    .insert(users)
    .values({ email: `nachbessern-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.invalid`, name: "Nachbessern" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, performanceSettings: SCHWELLEN_ERICH, planLastRegeneratedAt: NAECHSTE_WOCHE_GEPLANT });
  await db.insert(connections).values({ userId: u.id, provider: "garmin", accessTokenEnc: "test-zugang" });
  return u.id;
}
const lies = async (id) => (await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.id, id)))[0];

test("der Sammel-Push schreibt ab morgen eine falsche Struktur neu — heute und richtige bleiben, und danach ist Ruhe", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    delete globalThis.__garminSitzung;
    await db.delete(users).where(eq(users.id, userId));
  });
  resetGarminSportTypeCache();
  const heute = todayIsoZurich();
  const gepusht = { watchEligible: true, watchStatus: "pushed", title: ERICH_GRUNDLAUF.titel, detail: ERICH_GRUNDLAUF.detail, durationMin: 88 };
  const [morgen] = await db
    .insert(plannedWorkouts)
    .values({ userId, day: "x", date: shiftIsoDate(heute, 1), ...gepusht, watchPlan: ERICH_GRUNDLAUF.plan, garminWorkoutId: "501", garminScheduleId: "9501" })
    .returning();
  const [heuteZeile] = await db
    .insert(plannedWorkouts)
    .values({ userId, day: "x", date: heute, ...gepusht, watchPlan: ERICH_GRUNDLAUF.plan, garminWorkoutId: "502", garminScheduleId: "9502" })
    .returning();
  const [richtig] = await db
    .insert(plannedWorkouts)
    .values({
      userId,
      day: "x",
      date: shiftIsoDate(heute, 2),
      watchEligible: true,
      watchStatus: "pushed",
      title: OK_ERICH_SUBSCHWELLE.titel,
      detail: OK_ERICH_SUBSCHWELLE.detail,
      durationMin: OK_ERICH_SUBSCHWELLE.durationMin,
      watchPlan: OK_ERICH_SUBSCHWELLE.plan,
      garminWorkoutId: "503",
      garminScheduleId: "9503",
    })
    .returning();
  // Diesen Text versteht der Code nicht ganz, und ein Modell gibt es hier nicht: es bleibt der ehrliche Ersatz.
  const [ohneModell] = await db
    .insert(plannedWorkouts)
    .values({ userId, day: "x", date: shiftIsoDate(heute, 3), ...gepusht, detail: NUR_MIT_MODELL.detail, watchPlan: ERICH_GRUNDLAUF.plan, garminWorkoutId: "504", garminScheduleId: "9504" })
    .returning();

  assert.equal(await gw.hatNachzubesserndeUhrEinheiten(userId, heute), true, "das Aufhol-Netz muss den Lauf anstossen");

  const sdk = attrappe();
  globalThis.__garminSitzung = async () => ({ sdk });
  await gw.pushEligibleWorkoutsToWatch(userId);

  const angelegt = sdk.log.filter((e) => e[0] === "create").map((e) => e[1]);
  assert.equal(angelegt.length, 2, "genau die zwei falschen gehen neu hin");
  assert.deepEqual(
    sdk.log.filter((e) => e[0] === "unschedule" || e[0] === "delete").map((e) => e.join(":")),
    ["unschedule:9501", "delete:501", "unschedule:9504", "delete:504"],
    "der alte Eintrag wird jeweils zuerst entfernt — heute und der richtige bleiben",
  );
  const sekunden = (s) => s.durationSeconds ?? s.iterations * s.steps.reduce((summe, k) => summe + sekunden(k), 0);
  assert.equal(angelegt[0].steps.length, 4, "Einlaufen, Bloecke, Rest, Auslaufen");
  assert.equal(angelegt[0].steps.reduce((summe, s) => summe + sekunden(s), 0), 88 * 60, "auf der Uhr steht die ganze Einheit, nicht 32 Min");
  assert.deepEqual(angelegt[1].steps.map(sekunden), [88 * 60], "der Ersatz: ein Block ueber dieselbe Dauer");

  const nachher = await lies(morgen.id);
  assert.equal(nachher.watchStatus, "pushed");
  assert.equal(nachher.garminWorkoutId, "701");
  assert.equal(nachher.watchPlan.quelle, "code", "gespeichert ist, was auf der Uhr liegt");
  assert.equal(nachher.watchPlan.vereinfacht, undefined);
  assert.ok((await lies(ohneModell.id)).watchPlan.vereinfacht, "auch der Ersatz ist gespeichert");
  assert.equal((await lies(heuteZeile.id)).garminWorkoutId, "502", "heute wird nichts ausgetauscht");
  assert.equal((await lies(richtig.id)).garminWorkoutId, "503");

  // Konvergenz: der naechste Lauf findet nichts mehr und schreibt nichts.
  assert.equal(await gw.hatNachzubesserndeUhrEinheiten(userId, heute), false);
  const zweiter = attrappe();
  globalThis.__garminSitzung = async () => ({ sdk: zweiter });
  await gw.pushEligibleWorkoutsToWatch(userId);
  assert.equal(zweiter.log.filter((e) => e[0] === "create").length, 0, "kein zweiter Austausch");
});

test("Was dem Text widerspricht, ohne dass eine Pruefung anschlaegt, geht einmal neu hin: Watt statt Tempo, der eine Block", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    delete globalThis.__garminSitzung;
    await db.delete(users).where(eq(users.id, userId));
  });
  resetGarminSportTypeCache();
  const heute = todayIsoZurich();
  const block = (durationMinutes, mehr = {}) => [{ kind: "single", stepType: "interval", durationMinutes, ...mehr }];
  const kontrolle = { title: "Lockerer Lauf", detail: "40 Min locker bei 5:50–6:10/km. Watt 230–250 zur Kontrolle.", durationMin: 40 };
  const intervalle = { title: "Schwelle", detail: "15 Min einlaufen, 4×5 Min an der Schwelle, 2 Min Trab, 10 Min auslaufen. Ca. 30 Min.", durationMin: 30 };
  const zeile = async (tage, nr, z, steps, mehr = {}) => {
    const [r] = await db
      .insert(plannedWorkouts)
      .values({ userId, day: "x", date: shiftIsoDate(heute, tage), ...z, watchEligible: true, watchStatus: "pushed", watchPlan: { sport: "running", steps, ...mehr }, garminWorkoutId: String(nr), garminScheduleId: `9${nr}` })
      .returning();
    return r.id;
  };
  const richtig = await zeile(1, 501, kontrolle, block(40, { target: { type: "pace", min: 5 + 50 / 60, max: 6 + 10 / 60 } }));
  // Ohne die falschen beiden bleibt alles ruhig.
  assert.equal(await gw.hatNachzubesserndeUhrEinheiten(userId, heute), false);
  const nachWatt = await zeile(2, 502, kontrolle, block(40, { target: { type: "power", min: 230, max: 250 } }));
  assert.equal(await gw.hatNachzubesserndeUhrEinheiten(userId, heute), true, "das Aufhol-Netz muss den Lauf anstossen");
  const einBlock = await zeile(3, 503, intervalle, block(30), { vereinfacht: "passte nicht" });

  const sdk = attrappe();
  globalThis.__garminSitzung = async () => ({ sdk });
  await gw.pushEligibleWorkoutsToWatch(userId);
  assert.deepEqual(sdk.log.filter((e) => e[0] === "delete").map((e) => e[1]), ["502", "503"], "die richtige bleibt liegen");
  assert.equal((await lies(richtig)).garminWorkoutId, "501");
  assert.deepEqual((await lies(nachWatt)).watchPlan.steps.map((s) => [s.durationMinutes, s.target?.type]), [[40, "pace"]]);
  assert.deepEqual(laengen((await lies(einBlock)).watchPlan.steps), [15, [4, 5, 2], 10], "der Ablauf aus dem Text, obwohl 30 Minuten geplant sind");

  assert.equal(await gw.hatNachzubesserndeUhrEinheiten(userId, heute), false);
  const zweiter = attrappe();
  globalThis.__garminSitzung = async () => ({ sdk: zweiter });
  await gw.pushEligibleWorkoutsToWatch(userId);
  assert.deepEqual(zweiter.log.filter((e) => e[0] !== "getTypes"), [], "danach ist Ruhe");
});

test("nur falsche Zielwerte (Fynns Rad-Watt): einmal neu auf die Uhr, gespeichert wird die bereinigte Struktur", async (t) => {
  const [u] = await db
    .insert(users)
    .values({ email: `nachbessern-ziel-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.invalid`, name: "Nachbessern Ziel" })
    .returning({ id: users.id });
  const userId = u.id;
  await db.insert(athleteProfiles).values({ userId, performanceSettings: SCHWELLEN_FYNN, planLastRegeneratedAt: NAECHSTE_WOCHE_GEPLANT });
  await db.insert(connections).values({ userId, provider: "garmin", accessTokenEnc: "test-zugang" });
  t.after(async () => {
    delete globalThis.__garminSitzung;
    await db.delete(users).where(eq(users.id, userId));
  });
  resetGarminSportTypeCache();
  const heute = todayIsoZurich();
  const [z] = await db
    .insert(plannedWorkouts)
    .values({
      userId,
      day: "x",
      date: shiftIsoDate(heute, 3),
      watchEligible: true,
      watchStatus: "pushed",
      title: FYNN_RADWATT.titel,
      detail: FYNN_RADWATT.detail,
      durationMin: 42,
      watchPlan: FYNN_RADWATT.plan,
      garminWorkoutId: "601",
      garminScheduleId: "9601",
    })
    .returning();

  assert.equal(await gw.hatNachzubesserndeUhrEinheiten(userId, heute), true);
  const sdk = attrappe();
  globalThis.__garminSitzung = async () => ({ sdk });
  await gw.pushEligibleWorkoutsToWatch(userId);
  const [angelegt] = sdk.log.filter((e) => e[0] === "create").map((e) => e[1]);
  assert.ok(angelegt, "die Einheit muss neu hin");
  assert.equal(angelegt.steps[0].target.type, "no_target", "ohne die Rad-Watt");
  assert.equal(angelegt.steps[1].target.type, "no_target");

  const nachher = await lies(z.id);
  assert.equal(nachher.watchPlan.vereinfacht, undefined, "der Aufbau bleibt, nur die Ziele fehlen");
  assert.equal(nachher.watchPlan.steps[0].target, undefined, "gespeichert ist, was auf der Uhr liegt");

  // Ohne das Speichern faende der naechste Lauf dieselben Rad-Watt wieder.
  assert.equal(await gw.hatNachzubesserndeUhrEinheiten(userId, heute), false);
  const zweiter = attrappe();
  globalThis.__garminSitzung = async () => ({ sdk: zweiter });
  await gw.pushEligibleWorkoutsToWatch(userId);
  assert.equal(zweiter.log.filter((e) => e[0] === "create").length, 0);
});

test("das Aufhol-Netz im proaktiven Lauf fragt auch nach falschen Strukturen auf der Uhr", () => {
  const quelle = readFileSync(new URL("../lib/proactive.ts", import.meta.url), "utf8");
  const stelle = quelle.indexOf("const garminFaellig =");
  assert.ok(stelle > 0);
  const ausdruck = quelle.slice(stelle, quelle.indexOf(";", stelle));
  assert.match(ausdruck, /hasPendingWatchWorkouts\(userId, todayIso\)\) \|\| \(await hatNachzubesserndeUhrEinheiten\(userId, todayIso\)\)/);
  assert.match(ausdruck, /getGarminAutoPush\(userId\)/, "nur mit Auto-Push — wie jeder Sammel-Push");
});
