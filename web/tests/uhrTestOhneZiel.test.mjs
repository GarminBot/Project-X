// Ein Leistungstest hat auch auf der Uhr keinen Zielwert (lib/uhr/testZiel.ts), seit dem
// 16.11.2026. Den Text bereinigt das Netz; die Schritte fuer die Uhr baut ein Modell, das Ziele
// aus den Schwellen ableiten darf, und so lagen zwei Tests mit Ziel im Hauptteil auf der Uhr.
//   1. die Regel selbst (rein);
//   2. JEDER Weg zur Uhr geht durch sie (ensureWatchPlan → fertig), gespeichert wie erzeugt;
//   3. was schon auf der Uhr liegt, schreibt der Sammel-Push ab morgen neu, und danach ist Ruhe.
//
// Kein Modellaufruf. Teil 3 legt Zeilen in der LOKALEN Datenbank an.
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
const { uhrTestOhneZiel, TEST_ZIEL_ENTFERNT } = await import("../lib/uhr/testZiel.ts");
const { ohneZielteile } = await import("../lib/testOhneZiel.ts");
const { uhrNachbesserungNoetig } = await import("../lib/uhr/strukturPruefung.ts");
const { ensureWatchPlan } = await import("../lib/watchStepGen.ts");
const gw = await import("../lib/garminWorkouts.ts");
const { pushAufgegebenText, strukturZeilen } = await import("../lib/uhr/pushAufgegeben.ts");
const { sonntagDerWoche, wochenplanungAb } = await import("../lib/planFenster.ts");

const SCHWELLEN = { lthrRun: 175, ftpWatts: 250, lthrRide: 165, strydCpWatts: 300, thresholdPaceMinPerKm: 4.5 };
const TITEL = "20-Minuten-Feldtest Lauf (Ankereinheit)";
const DETAIL =
  "15 Min locker einlaufen mit vier kurzen Steigerungen, dann 20 Minuten Testblock, danach 10 Min auslaufen. " +
  "Kein Zielwert: so schnell, wie du es gleichmässig durchhältst, und nicht zu schnell starten — das Ergebnis setzt deine neuen Zonen.";

// So lag der Test vom 16.11. auf der Uhr: ein festes Watt-Ziel ueber den ganzen Testblock.
const testblock = () => ({
  kind: "single",
  stepType: "interval",
  durationMinutes: 20,
  description: "20 Min Zeitfahren alles was geht, gleichmässig eingeteilt",
  target: { type: "power", min: 300, max: 300 },
});
const lauftest = () => ({
  sport: "running",
  steps: [
    { kind: "single", stepType: "warmup", durationMinutes: 15, description: "Einlaufen locker", target: { type: "heart_rate", min: 120, max: 145 } },
    {
      kind: "repeat",
      iterations: 4,
      description: "Steigerungen",
      steps: [
        { kind: "single", stepType: "interval", durationMinutes: 0.5, description: "Steigerung", target: { type: "pace", min: 3.8, max: 4.0 } },
        { kind: "single", stepType: "recovery", durationMinutes: 1 },
      ],
    },
    testblock(),
    { kind: "single", stepType: "cooldown", durationMinutes: 10, description: "Auslaufen", target: { type: "heart_rate", min: 110, max: 140 } },
  ],
});

/** Alle Einzelschritte, auch in Bloecken. */
const flach = (steps) => steps.flatMap((s) => (Array.isArray(s.steps) ? flach(s.steps) : [s]));

// ── 1. DIE REGEL ────────────────────────────────────────────────────────────

test("der Testblock verliert sein Ziel — Einlaufen, Steigerungen und Auslaufen behalten ihres", () => {
  const plan = lauftest();
  const r = uhrTestOhneZiel(plan, TITEL);
  assert.equal(r.plan.steps[2].target, undefined, "kein Watt-Ziel im Testblock");
  assert.equal(r.plan.steps[2].description, "20 Min Zeitfahren alles was geht, gleichmässig eingeteilt", "der Name ohne Wert bleibt");
  assert.deepEqual(r.plan.steps[0].target, { type: "heart_rate", min: 120, max: 145 });
  assert.equal(r.plan.steps[1], plan.steps[1], "der Block der Steigerungen bleibt, wie er war");
  assert.deepEqual(r.plan.steps[3].target, { type: "heart_rate", min: 110, max: 140 });
  assert.deepEqual(r.verluste, [{ art: "ziel-entfaellt", text: TEST_ZIEL_ENTFERNT }]);
  assert.deepEqual(plan.steps[2].target, { type: "power", min: 300, max: 300 }, "die Eingabe bleibt unberuehrt");
});

test("Einlaufen, Pause und Auslaufen behalten ihr Ziel auch ohne Namen — es zaehlt die Art des Schritts", () => {
  const hf = (min, max) => ({ type: "heart_rate", min, max });
  const plan = {
    sport: "running",
    steps: [
      { kind: "single", stepType: "warmup", durationMinutes: 15, target: hf(120, 145) },
      { ...testblock(), durationMinutes: 10 },
      { kind: "single", stepType: "recovery", durationMinutes: 3, target: hf(100, 130) },
      { ...testblock(), durationMinutes: 10 },
      { kind: "single", stepType: "cooldown", durationMinutes: 10, target: hf(110, 140) },
    ],
  };
  const r = uhrTestOhneZiel(plan, TITEL);
  for (const i of [0, 2, 4]) assert.equal(r.plan.steps[i], plan.steps[i], `Schritt ${i} (${plan.steps[i].stepType}) bleibt`);
  assert.equal(r.plan.steps[1].target, undefined);
  assert.equal(r.plan.steps[3].target, undefined);
});

test("ein Pulsband ueber den ganzen Test faellt ebenso, auch ohne Schrittnamen", () => {
  const plan = { sport: "running", steps: [{ kind: "single", stepType: "interval", durationMinutes: 20, target: { type: "heart_rate", min: 168, max: 180 } }] };
  const r = uhrTestOhneZiel(plan, "Feldtest 20 Min All-Out (Ankereinheit)");
  assert.equal(r.plan.steps[0].target, undefined);
  assert.equal(r.verluste.length, 1);
});

test("ein Zielwert im Schrittnamen faellt wie im Text — der Rest des Namens bleibt", () => {
  const plan = {
    sport: "running",
    steps: [
      { kind: "single", stepType: "warmup", durationMinutes: 15 },
      { kind: "single", stepType: "interval", durationMinutes: 20, description: "Testblock 20 Min, Ziel 4:05/km" },
      { kind: "single", stepType: "interval", durationMinutes: 10, description: "10 Min @ 290 W" },
      { kind: "single", stepType: "cooldown", durationMinutes: 10 },
    ],
  };
  const r = uhrTestOhneZiel(plan, "Feldtest Lauf");
  assert.equal(r.plan.steps[1].description, "Testblock 20 Min");
  assert.equal(r.plan.steps[2].description, undefined, "nur der Wert stand im Namen — dann kein Name");
  assert.equal(r.verluste.length, 1);
  assert.equal(ohneZielteile("Testblock 20 Min", "Feldtest Lauf"), null, "ohne Wert nichts zu streichen");
});

test("auch das Feld «uebung» traegt im Test keinen Zielwert, und es zaehlt als Name des Schritts", () => {
  // Seit dem 24.12.2026 steht `uebung` in der Notiz auf der Uhr (lib/uhr/schrittText.ts).
  const schritt = (mehr) => uhrTestOhneZiel({ sport: "cycling", steps: [{ kind: "single", stepType: "interval", durationMinutes: 20, target: { type: "power", min: 250, max: 260 }, ...mehr }] }, "FTP-Test Rad").plan.steps[0];
  const block = schritt({ uebung: "Zeitfahren, 250-260 W", description: "locker bleiben im Oberkörper" });
  assert.equal(block.target, undefined, "das Zeitfahren ist der Hauptteil, auch wenn die Ausführung «locker» sagt");
  assert.equal(block.uebung, "Zeitfahren");
  assert.equal(schritt({ uebung: "250-260 W" }).uebung, undefined);
  assert.ok(schritt({ uebung: "Antritt", description: "zügig hochziehen" }).target, "ein Antritt gehoert drumherum");
});

test("im Rampen- und Stufentest sind die Stufen das Protokoll — ihre Ziele bleiben", () => {
  const plan = {
    sport: "cycling",
    steps: [
      { kind: "single", stepType: "warmup", durationMinutes: 10 },
      { kind: "single", stepType: "interval", durationMinutes: 1, description: "Stufe 1", target: { type: "power", min: 150, max: 150 } },
      { kind: "single", stepType: "interval", durationMinutes: 1, description: "Stufe 2", target: { type: "power", min: 170, max: 170 } },
      { kind: "single", stepType: "cooldown", durationMinutes: 10 },
    ],
  };
  const r = uhrTestOhneZiel(plan, "Rampentest (FTP-Test, morgens)");
  assert.equal(r.plan, plan);
  assert.deepEqual(r.verluste, []);
  // Ein Bezug auf den letzten Wert ist auch dort ein Anker.
  const mitBezug = { ...plan, steps: [plan.steps[0], { ...plan.steps[1], description: "Stufe 1, aktuell 219 W" }, plan.steps[3]] };
  const b = uhrTestOhneZiel(mitBezug, "Rampentest (FTP-Test, morgens)");
  assert.equal(b.plan.steps[1].description, "Stufe 1");
  assert.deepEqual(b.plan.steps[1].target, { type: "power", min: 150, max: 150 });
});

test("kein Test, keine Aenderung — auch nicht, wo der Test nur Bezug ist", () => {
  for (const titel of ["Schwelle 3x10 Min", "Grundlauf nach dem Feldtest", "Long Run mit Gel-Test", "Zwischen Feldtest und Wochenende: locker"]) {
    const plan = lauftest();
    const r = uhrTestOhneZiel(plan, titel);
    assert.equal(r.plan, plan, titel);
    assert.deepEqual(r.verluste, [], titel);
  }
});

test("ein Block der Steigerungen schuetzt auch Schritte ohne eigenen Namen", () => {
  const plan = {
    sport: "running",
    steps: [
      {
        kind: "repeat",
        iterations: 4,
        description: "Steigerungen",
        steps: [
          { kind: "single", stepType: "interval", durationMinutes: 0.5, target: { type: "pace", min: 3.8, max: 4.0 } },
          { kind: "single", stepType: "recovery", durationMinutes: 1 },
        ],
      },
      testblock(),
    ],
  };
  const r = uhrTestOhneZiel(plan, TITEL);
  assert.equal(r.plan.steps[0], plan.steps[0], "die Steigerungen behalten ihr Tempo");
  assert.equal(r.plan.steps[1].target, undefined);
  // Ein Block ohne solchen Namen ist Hauptteil: 2 x 10 Min verlieren ihr Ziel.
  const zweimal = { sport: "running", steps: [{ kind: "repeat", iterations: 2, steps: [{ ...testblock(), durationMinutes: 10 }, { kind: "single", stepType: "recovery", durationMinutes: 2 }] }] };
  const z = uhrTestOhneZiel(zweimal, TITEL);
  assert.equal(z.plan.steps[0].steps[0].target, undefined);
  assert.equal(z.plan.steps[0].steps[1], zweimal.steps[0].steps[1], "die Pause bleibt");
});

test("ein Schritt, den sein Name als Teil drumherum ausweist, behaelt sein Ziel", () => {
  const plan = {
    sport: "running",
    steps: [
      { kind: "single", stepType: "interval", durationMinutes: 12, description: "Einlaufen locker", target: { type: "heart_rate", min: 120, max: 145 } },
      { kind: "single", stepType: "interval", durationMinutes: 0.5, description: "Steigerung", target: { type: "pace", min: 3.8, max: 4.0 } },
      testblock(),
    ],
  };
  const r = uhrTestOhneZiel(plan, TITEL);
  assert.equal(r.plan.steps[0], plan.steps[0]);
  assert.equal(r.plan.steps[1], plan.steps[1]);
  assert.equal(r.plan.steps[2].target, undefined);
});

test("der Hauptteil behaelt kein Ziel, nur weil daneben «locker» oder «Pause» steht", () => {
  const watt = { type: "power", min: 300, max: 300 };
  const plan = {
    sport: "cycling",
    steps: [
      { kind: "single", stepType: "warmup", durationMinutes: 15, description: "Einrollen locker", target: { type: "heart_rate", min: 110, max: 140 } },
      { kind: "single", stepType: "interval", durationMinutes: 20, description: "Testblock 20 Min, Ziel 300 W, nicht zu locker starten", target: watt },
      { kind: "single", stepType: "interval", durationMinutes: 20, description: "20 Min Zeitfahren ohne Pause", target: watt },
      {
        kind: "repeat",
        iterations: 2,
        description: "2x10 Min mit 2 Min Pause",
        steps: [
          { kind: "single", stepType: "interval", durationMinutes: 10, target: watt },
          { kind: "single", stepType: "recovery", durationMinutes: 2, target: { type: "heart_rate", min: 100, max: 130 } },
        ],
      },
      { kind: "repeat", iterations: 2, description: "2x10 Min Test, Ziel 300 W", steps: [{ kind: "single", stepType: "interval", durationMinutes: 10, target: watt }] },
    ],
  };
  const r = uhrTestOhneZiel(plan, "Feldtest Rad 20 Min");
  assert.equal(r.plan.steps[0], plan.steps[0], "das Einrollen bleibt");
  assert.equal(r.plan.steps[1].target, undefined);
  assert.equal(r.plan.steps[1].description, "Testblock 20 Min", "der Zielwert und seine Fortsetzung fallen aus dem Namen");
  assert.equal(r.plan.steps[2].target, undefined, "«ohne Pause» macht den Zeitfahr-Block nicht zum Teil drumherum");
  assert.equal(r.plan.steps[3].steps[0].target, undefined, "2x10 Min mit Pause ist der Hauptteil — die Pause allein schuetzt nicht");
  assert.equal(r.plan.steps[3].steps[1], plan.steps[3].steps[1], "die Pause behaelt ihr Band");
  assert.equal(r.plan.steps[4].description, "2x10 Min Test", "auch der Blockname verliert den Zielwert");
  assert.equal(r.plan.steps[4].steps[0].target, undefined);
});

// ── 2. JEDER WEG ZUR UHR ────────────────────────────────────────────────────

const ZEILE = { title: TITEL, detail: DETAIL, watchEligible: true, durationMin: 51 };

test("eine GESPEICHERTE Struktur geht ohne das Ziel auf die Uhr", async () => {
  const r = await ensureWatchPlan({ ...ZEILE, watchPlan: lauftest() }, "", undefined, { schwellen: SCHWELLEN });
  assert.ok(r.ok, r.error);
  const block = r.watchPlan.steps.find((s) => s.kind === "single" && s.durationMinutes === 20);
  assert.ok(block, "der Testblock ist da");
  assert.equal(block.target, undefined);
  assert.ok((r.verluste ?? []).some((v) => v.text === TEST_ZIEL_ENTFERNT), "und es steht als Verlust da");
});

test("eine ERZEUGTE Struktur ebenso — das Modell darf Ziele aus den Schwellen ableiten", async () => {
  const r = await ensureWatchPlan({ ...ZEILE, watchPlan: { sport: "running", steps: [] } }, "Lauf-Schwelle: 300 W", "nutzer-1", {
    schwellen: SCHWELLEN,
    erzeugen: async () => ({ ok: true, steps: lauftest().steps }),
  });
  assert.ok(r.ok, r.error);
  assert.equal(r.erzeugt, true);
  const block = r.watchPlan.steps.find((s) => s.kind === "single" && s.durationMinutes === 20);
  assert.equal(block.target, undefined);
  const einlaufen = r.watchPlan.steps[0];
  assert.equal(einlaufen.stepType, "warmup");
  assert.deepEqual(einlaufen.target, { type: "heart_rate", min: 120, max: 145 }, "das Einlaufen behaelt sein Band");
});

/**
 * Gespeichert wird, was ensureWatchPlan auf die Uhr gibt (die ganze fertig-Kette), und die
 * Nachbesserung normalisiert es beim naechsten Lesen noch einmal. Genau so wird hier gerechnet,
 * zweimal hintereinander: die Konvergenz an der Form, die wirklich in der Datenbank steht.
 */
async function nachbessernBisRuhe(zeile, plan) {
  const runden = [];
  let gespeichert = plan;
  for (let i = 0; i < 3; i++) {
    const noetig = uhrNachbesserungNoetig({ ...zeile, watchPlan: gespeichert }, SCHWELLEN);
    runden.push(noetig);
    if (!noetig) break;
    const r = await ensureWatchPlan({ ...zeile, watchEligible: true, watchPlan: gespeichert }, "", undefined, { schwellen: SCHWELLEN, neuBeiUnvollstaendig: "einmal" });
    assert.ok(r.ok, r.error);
    gespeichert = r.watchPlan;
  }
  return { runden, gespeichert };
}

test("die Nachbesserung erkennt einen Test mit Ziel auf der Uhr — und kommt nach einem Austausch zur Ruhe", async () => {
  const { runden, gespeichert } = await nachbessernBisRuhe({ title: TITEL, detail: DETAIL, durationMin: 51 }, lauftest());
  assert.deepEqual(runden, [true, false], "einmal neu auf die Uhr, danach nichts mehr");
  assert.equal(flach(gespeichert.steps).find((s) => s.durationMinutes === 20).target, undefined);
  // Dieselbe Struktur in einer Schwelleneinheit ist kein Befund.
  assert.equal(uhrNachbesserungNoetig({ title: "Schwelle 20 Min", detail: DETAIL, durationMin: 51, watchPlan: lauftest() }, SCHWELLEN), false);
});

test("ein Zielwert im Feld «hinweis» kommt nicht zurueck — sonst ginge der Test bei jedem Lauf neu auf die Uhr", async () => {
  const rad = { title: "Feldtest Rad 20 Min", detail: "15 Min einrollen, dann 20 Minuten Testblock, danach 10 Min ausrollen.", durationMin: 45 };
  const hinweise = ["20 Min Testblock bei ~240 W", "Ziel 240 W halten"];
  for (const hinweis of hinweise) {
    const plan = {
      sport: "cycling",
      steps: [
        { kind: "single", stepType: "warmup", durationMinutes: 15 },
        { kind: "single", stepType: "interval", durationMinutes: 20, hinweis, target: { type: "power", min: 240, max: 240 } },
        { kind: "single", stepType: "cooldown", durationMinutes: 10 },
      ],
    };
    const { runden, gespeichert } = await nachbessernBisRuhe(rad, plan);
    assert.deepEqual(runden, [true, false], `«${hinweis}»: einmal neu, dann Ruhe`);
    const block = gespeichert.steps[1];
    assert.equal(block.target, undefined);
    assert.ok(!/240/.test(`${block.description ?? ""} ${block.hinweis ?? ""}`), `«${hinweis}»: kein Wert mehr im Namen`);
  }
});

test("die Meldung «kommt nicht auf deine Uhr» nennt die Schritte so, wie sie auf die Uhr sollten — ohne Zielwert im Test", () => {
  const text = pushAufgegebenText({ title: TITEL, date: "2026-11-21", slot: "ganztags", detail: DETAIL, durationMin: 51, watchPlan: lauftest() }, 5, "https://x/plan");
  assert.match(text, /20 Min Zeitfahren alles was geht/, "der Testblock steht in der Meldung");
  assert.doesNotMatch(text, /300[–-]300 W/, "aber ohne sein Watt-Ziel");
  assert.match(text, /120[–-]145 bpm/, "das Einlaufen behaelt sein Band");
  // Die Zeilen selbst bleiben eine reine Darstellung: ohne Test kein Eingriff.
  assert.ok(strukturZeilen(lauftest()).some((z) => /300[–-]300 W/.test(z)));
});

test("die Nachbesserung schaut so weit wie der Sammel-Push — nie in die Vorschau-Woche", () => {
  // Donnerstag, geplant bis Sonntag: nur Fr bis So.
  assert.deepEqual(gw.nachbesserungsFenster("2026-11-19", "2026-11-22"), { von: "2026-11-20", bis: "2026-11-22" });
  // Montag: die ganze Woche, sechs Tage.
  assert.deepEqual(gw.nachbesserungsFenster("2026-11-16", "2026-11-22"), { von: "2026-11-17", bis: "2026-11-22" });
  // Sonntagabend, die naechste Woche ist geplant: sechs Tage, nicht bis zum Sonntag danach.
  assert.deepEqual(gw.nachbesserungsFenster("2026-11-22", "2026-11-29"), { von: "2026-11-23", bis: "2026-11-28" });
  // Sonntag, die naechste Woche ist noch nicht geplant: kein Tag.
  assert.equal(gw.nachbesserungsFenster("2026-11-22", "2026-11-22"), null);
});

// ── 3. WAS SCHON AUF DER UHR LIEGT ──────────────────────────────────────────

function attrappe() {
  const log = [];
  let naechsteId = 800;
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

test("der Sammel-Push schreibt einen gepushten Test ab morgen ohne Ziel neu — und danach ist Ruhe", async (t) => {
  const [u] = await db
    .insert(users)
    .values({ email: `testziel-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.invalid`, name: "Test ohne Ziel" })
    .returning({ id: users.id });
  const userId = u.id;
  // Der genaue Teil endet am Sonntag (lib/planFenster.ts): der Anker sagt, die naechste Woche
  // sei geplant, damit "in drei Tagen" an jedem Wochentag im Fenster liegt.
  const geplant = wochenplanungAb(shiftIsoDate(sonntagDerWoche(todayIsoZurich()), 1));
  await db.insert(athleteProfiles).values({ userId, performanceSettings: SCHWELLEN, planLastRegeneratedAt: geplant });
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
      title: TITEL,
      detail: DETAIL,
      durationMin: 51,
      watchPlan: lauftest(),
      garminWorkoutId: "801",
      garminScheduleId: "9801",
    })
    .returning();

  assert.equal(await gw.hatNachzubesserndeUhrEinheiten(userId, heute), true, "das Aufhol-Netz muss den Lauf anstossen (Titel in der Abfrage)");
  const sdk = attrappe();
  globalThis.__garminSitzung = async () => ({ sdk });
  await gw.pushEligibleWorkoutsToWatch(userId);
  const [angelegt] = sdk.log.filter((e) => e[0] === "create").map((e) => e[1]);
  assert.ok(angelegt, "der Test muss neu hin");
  assert.deepEqual(
    sdk.log.filter((e) => e[0] === "unschedule" || e[0] === "delete").map((e) => e.join(":")),
    ["unschedule:9801", "delete:801"],
    "der alte Eintrag wird zuerst entfernt",
  );
  const block = flach(angelegt.steps).find((s) => s.durationSeconds === 20 * 60);
  assert.ok(block, "der Testblock ist auf der Uhr");
  assert.equal(block.target.type, "no_target", "ohne Ziel");

  const nachher = (await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.id, z.id)))[0];
  const gespeichert = flach(nachher.watchPlan.steps).find((s) => s.durationMinutes === 20);
  assert.equal(gespeichert.target, undefined, "gespeichert ist, was auf der Uhr liegt");

  assert.equal(await gw.hatNachzubesserndeUhrEinheiten(userId, heute), false);
  const zweiter = attrappe();
  globalThis.__garminSitzung = async () => ({ sdk: zweiter });
  await gw.pushEligibleWorkoutsToWatch(userId);
  assert.equal(zweiter.log.filter((e) => e[0] === "create").length, 0, "kein zweiter Austausch");
});
