// R-150: eine Tritt- oder Schrittfrequenz steht nur als Zahl da, wenn sie beim Athleten ankommt.
//
// Bis zum 24.12.2026 nannten 173 von 453 geplanten Einheiten eine Kadenz, aufgezeichnet war sie in
// acht Wochen genau einmal. Regeln: lib/kadenz.ts (Text), lib/messbar.ts kadenzLage (kommt sie an?),
// lib/repo.ts mitSichtbarerKadenz (die drei Schreibwege). Das Urteil danach: tests/tadel.test.mjs.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

const K = await import("../lib/kadenz.ts");
const { kadenzLage, mitGeraet } = await import("../lib/messbar.ts");
const { sessionVariantenBlock, litVarianteAus } = await import("../lib/sessionVarianten.ts");
const { todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");

const KEINE = { rad: false, lauf: false };
const BEIDE = { rad: true, lauf: true };
const HEUTE = todayIsoZurich();
const T = (n) => shiftIsoDate(HEUTE, n);

const konten = [];
let db, schema, eq, repo, edit;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  schema = await import("../db/schema.ts");
  ({ eq } = await import("drizzle-orm"));
  repo = await import("../lib/repo.ts");
  edit = await import("../lib/planEditTool.ts");
}
after(async () => {
  for (const id of konten) await db.delete(schema.users).where(eq(schema.users.id, id));
});

// ── DER TEXT ────────────────────────────────────────────────────────────────

test("Aus der Zahl wird das Gefuehl, der Rest der Einheit bleibt Wort fuer Wort", () => {
  for (const [vorher, nachher] of [
    ["45 Min locker, Kadenz 170-180 Schritte/min, Puls unter 142 bpm.", "45 Min locker, kurze, schnelle Schritte, Puls unter 142 bpm."],
    ["60 Min Grundlage bei 150-180 W, Kadenz 85-95 U/min.", "60 Min Grundlage bei 150-180 W, lieber schnell als schwer treten."],
    ["4×5 Min mit 95–105 U/min, dazwischen 3 Min locker.", "4×5 Min mit schnellen Beinen, dazwischen 3 Min locker."],
    ["3x10 Min bei 55 rpm bergauf", "3x10 Min, langsam und kräftig treten bergauf"],
    ["Kadenz: 85–95 U/min", "Lieber schnell als schwer treten"],
    ["50 Min mit 175 Schritten pro Minute laufen", "50 Min mit kurzen, schnellen Schritten laufen"],
  ]) {
    assert.equal(K.kadenzAlsGefuehl(vorher, KEINE), nachher);
    assert.equal(K.kadenzAlsGefuehl(nachher, KEINE), nachher, "ein zweiter Durchgang aendert nichts");
    assert.equal(K.nenntKadenz(nachher), false);
  }
});

test("Keine Kadenz: Puls, Dauer, Wiederholungen und Schwimmzuege bleiben, ebenso die Eigenheit der Rolle", () => {
  for (const t of ["Herzfrequenz 130–140, 60 Min", "Antritt 20 s, Tritt rund", "Tritt 60 Min locker", "6x100 Schritte Lauf-ABC", "30 Züge/min", "Im ERG-Modus nie unter 50 rpm fallen."]) {
    assert.equal(K.kadenzAlsGefuehl(t, KEINE), t, t);
  }
  assert.doesNotMatch(K.kadenzAlsGefuehl("Kadenz nicht unter 80 U/min", KEINE), /\d/, "eine hoehere Grenze ist eine Vorgabe");
});

test("Wo die Zahl steht: die Uhr ordnet sie damit einem Schritt zu", () => {
  const text = "Rad 60 Min mit 85-95 U/min, danach 20 Min Lauf mit 170-180 Schritten/min. Nicht unter 80 U/min.";
  const stellen = K.kadenzStellen(text);
  assert.deepEqual(stellen.map((s) => [text.slice(s.von, s.bis).trim(), s.familie, s.band, s.grenze]), [
    ["mit 85-95 U/min", "rad", [85, 95], false],
    ["mit 170-180 Schritten/min", "lauf", [170, 180], false],
    ["Nicht unter 80 U/min", "rad", [80, 80], true],
  ]);
  assert.deepEqual(K.kadenzStellen("Kadenz 90", "lauf")[0].familie, "lauf", "sagt die Zahl allein es nicht, sagt es die Sportart");
  assert.deepEqual(K.kadenzStellen("Puls 130-140, 60 Min"), []);
});

test("Kommt sie nur in einer Sportart an, faellt nur die andere Zahl weg", () => {
  const koppel = "Rad 60 Min mit 85-95 U/min, danach 20 Min Lauf mit 170-180 Schritten/min.";
  assert.equal(K.kadenzAlsGefuehl(koppel, BEIDE), koppel);
  assert.equal(K.kadenzAlsGefuehl(koppel, { rad: true, lauf: false }), "Rad 60 Min mit 85-95 U/min, danach 20 Min Lauf mit kurzen, schnellen Schritten.");
  assert.match(K.kadenzAlsGefuehl(koppel, { rad: false, lauf: true }), /mit 170-180 Schritten\/min\.$/);
});

test("Auf der Uhr faellt die Zahl aus der Beschriftung; war sie alles, steht das Gefuehl da", () => {
  for (const [vorher, nachher] of [["Z2 locker, 85-95 U/min", "Z2 locker"], ["95-105 U/min", "Schnelle Beine"], ["Locker (85-95 U/min)", "Locker"], ["Schwelle", "Schwelle"]]) {
    assert.equal(K.ohneKadenzZahl(vorher), nachher);
  }
  const plan = { sport: "cycling", steps: [
    { kind: "single", stepType: "warmup", durationMinutes: 10, description: "Einrollen, 85-95 U/min" },
    { kind: "repeat", iterations: 4, steps: [{ kind: "single", stepType: "interval", durationMinutes: 5, description: "95-105 U/min", target: { type: "heart_rate", min: 120, max: 135 } }] },
  ] };
  assert.equal(K.uhrNenntKadenz(plan), true);
  assert.equal(K.uhrNenntKadenz({ sport: "cycling" }), false, "eine Struktur ohne Schritte haelt keinen Schreibweg auf");
  const ohne = K.schritteOhneKadenz(plan);
  assert.equal(K.uhrNenntKadenz(ohne), false);
  assert.equal(ohne.steps[0].description, "Einrollen");
  assert.deepEqual(ohne.steps[1].steps[0], { ...plan.steps[1].steps[0], description: "Schnelle Beine" }, "Dauer und Ziel bleiben");
});

// ── KOMMT SIE AN? ───────────────────────────────────────────────────────────

test("Was auf die Uhr geht, nennt eine Zahl nur, wenn der Text der Einheit sie nennt", async () => {
  const { ensureWatchPlan } = await import("../lib/watchStepGen.ts");
  const schritte = async (detail) => {
    const steps = [{ kind: "single", stepType: "warmup", durationMinutes: 10, description: "Einlaufen" }, { kind: "single", stepType: "interval", durationMinutes: 35, description: "Dauerlauf, 170-180 Schritte/min" }];
    const r = await ensureWatchPlan({ date: T(1), title: "Lockerer Lauf", detail, sessionTyp: "z1z2", durationMin: 45, watchPlan: { sport: "running", steps } }, "", undefined, {});
    assert.equal(r.ok, true);
    return r.watchPlan.steps.map((s) => s.description);
  };
  const ohne = await schritte("45 Min locker, kurze, schnelle Schritte.");
  assert.equal(ohne.some((d) => K.nenntKadenz(d)), false, ohne.join(" | "));
  assert.match(ohne[1], /^Dauerlauf/);
  assert.match((await schritte("45 Min locker, 170-180 Schritte/min."))[1], /170-180 Schritte\/min/);
});

test("Unbekannt heisst nein; eine Aufzeichnung oder seine eigene Angabe genuegt, je Sportart", () => {
  const lauf = (tage, trittfrequenz) => ({ date: T(-tage), type: "running", garminDetail: { trittfrequenz } });
  assert.deepEqual(kadenzLage(null, [], HEUTE), KEINE);
  assert.deepEqual(kadenzLage({}, [lauf(3, null), lauf(5, 0)], HEUTE), KEINE);
  assert.deepEqual(kadenzLage({}, [lauf(3, 172)], HEUTE), { rad: false, lauf: true });
  assert.deepEqual(kadenzLage({}, [lauf(200, 172)], HEUTE), KEINE, "zu lange her");
  assert.deepEqual(kadenzLage({ geraete: [{ sport: "rad", misst: ["kadenz"], seit: HEUTE }] }, [], HEUTE), { rad: true, lauf: false });
});

test("Die Kadenz ergaenzt, was sein Geraet sonst misst, statt es zu ersetzen", () => {
  const vorher = [{ sport: "rad", name: "KICKR", ort: "drinnen", misst: ["watt"], seit: T(-30) }];
  const nachher = mitGeraet(vorher, { sport: "rad", name: "KICKR", ort: "drinnen", misst: ["kadenz"] }, HEUTE);
  assert.deepEqual([...nachher.find((g) => g.name === "KICKR").misst].sort(), ["kadenz", "watt"]);
});

test("Der Variantenblock der Planung nennt die Zahl nur, wenn sie ankommt — und erkennt beide Formen", () => {
  const block = (kadenz) => sessionVariantenBlock({ heute: "2026-12-28", level: "amateur", masters: false, ohneVo2max: false, radZuerst: false, ...(kadenz ? { kadenz } : {}) });
  assert.equal(K.nenntKadenz(block(BEIDE)), true);
  assert.equal(K.nenntKadenz(block(KEINE)), false);
  const mitZahl = litVarianteAus("45 Min, 4×5 Min mit 95-105 U/min, dazwischen frei.");
  assert.equal(litVarianteAus(K.kadenzAlsGefuehl("45 Min, 4×5 Min mit 95-105 U/min, dazwischen frei.", KEINE)), mitZahl);
  assert.ok(mitZahl);
});

// ── DIE SCHREIBWEGE ─────────────────────────────────────────────────────────

async function konto(profil = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(schema.users).values({ id, email: `kadenz-${id}@test.invalid`, name: "Kadenz" });
  await db.insert(schema.athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", birthYear: 1990, coachIntroCompleted: true, ...profil });
  return id;
}
const mitAufzeichnung = (id, source = "Garmin", type = "running") =>
  db.insert(schema.activities).values({ userId: id, date: T(-4), startedAt: `${T(-4)} 07:00:00`, title: "Lauf", type, distanceKm: 8, durationMin: 45, avgHr: 140, source, externalId: randomUUID(), garminDetail: { trittfrequenz: 172 } });
const LAUF = "45 Min locker, Kadenz 170-180 Schritte/min.";
const lies = async (id, n) => (await repo.getPlannedWorkoutsByDate(id, T(n)))[0];
const setze = (id, n, mehr = {}, text) => edit.executePlanEditTool(id, { operations: [{ action: "set", date: T(n), title: "Lockerer Lauf", detail: LAUF, durationMin: 45, sessionTyp: "z1z2", ...mehr }] }, text);

test("Im Gespraech: ohne Aufzeichnung steht das Gefuehl im Plan, und der Coach erfaehrt es im selben Zug", { skip: !LOKAL }, async () => {
  const id = await konto();
  const antwort = await setze(id, 2, { watchEligible: true, watchSport: "running", watchSteps: [{ kind: "single", stepType: "interval", durationMinutes: 45, description: "Locker, 170-180 Schritte/min" }] }, "Trag mir übermorgen einen lockeren Lauf ein");
  const zeile = await lies(id, 2);
  assert.equal(zeile.detail, "45 Min locker, kurze, schnelle Schritte.");
  assert.equal(zeile.watchPlan.steps[0].description, "Locker", "auch die mitgeschickten Schritte");
  assert.match(antwort, /steht als Gefuehl da, ohne Zahl/);
  assert.match(antwort, /misst \['kadenz'\]/, "mit dem Weg, sie wieder einzuschalten");
});

test("Im Gespraech: kommt sie an, sagt er es selbst oder verlangt er die Zahl, bleibt sie", { skip: !LOKAL }, async () => {
  const gemessen = await konto();
  await mitAufzeichnung(gemessen);
  assert.doesNotMatch(await setze(gemessen, 2), /als Gefuehl/);
  assert.equal((await lies(gemessen, 2)).detail, LAUF);

  const gesagt = await konto({ performanceSettings: { geraete: [{ sport: "lauf", misst: ["kadenz"], seit: HEUTE }] } });
  await setze(gesagt, 2);
  assert.equal((await lies(gesagt, 2)).detail, LAUF);

  const verlangt = await konto();
  assert.doesNotMatch(await setze(verlangt, 2, {}, "Schreib mir 170 bis 180 Schritte/min dazu"), /als Gefuehl/);
  assert.equal((await lies(verlangt, 2)).detail, LAUF);
});

test("Eine Aufzeichnung von Strava zaehlt nicht, eine vom Rad nicht fuers Laufen", { skip: !LOKAL }, async () => {
  for (const [quelle, art] of [["Strava", "running"], ["Garmin", "cycling"]]) {
    const id = await konto();
    await mitAufzeichnung(id, quelle, art);
    await setze(id, 2);
    assert.equal((await lies(id, 2)).detail, "45 Min locker, kurze, schnelle Schritte.", `${quelle}/${art}`);
  }
});

test("Der Neuaufbau und der Standardplan schreiben durch dasselbe Sieb", { skip: !LOKAL }, async () => {
  const tag = (n) => ({ date: T(n), day: weekdayShortZurich(T(n)), slot: "ganztags", title: "Lockerer Lauf", detail: LAUF, sessionTyp: "z1z2", durationMin: 45, watchEligible: false });
  for (const [ankommt, soll] of [[false, "45 Min locker, kurze, schnelle Schritte."], [true, LAUF]]) {
    const id = await konto();
    if (ankommt) await mitAufzeichnung(id);
    await repo.replacePlannedWorkouts(id, [tag(1), tag(3)], HEUTE);
    assert.equal((await lies(id, 1)).detail, soll, "Neuaufbau");
    const saat = await konto();
    if (ankommt) await mitAufzeichnung(saat);
    await repo.saeeStandardZeilen(saat, [tag(1)]);
    assert.equal((await lies(saat, 1)).detail, soll, "Standardplan");
  }
});

test("Eine neue Dauer geht im Text mit (R-135), eine Beschreibung ohne Dauer bleibt stehen, wie sie ist (R-148)", { skip: !LOKAL }, async () => {
  // Bis zum 30.12.2026 blieb auch «45 Min locker» neben 35 geplanten Minuten stehen. Auf der Uhr gilt der Text: dort
  // waeren es 45 geblieben. Ein neu geschriebener Text geht durch das Sieb, ein unveraenderter nicht.
  const id = await konto();
  const ohneDauer = "Locker nach Gefühl, Kadenz 170-180 Schritte/min.";
  for (const [n, detail, danach] of [[2, LAUF, "35 Min locker, kurze, schnelle Schritte."], [3, ohneDauer, ohneDauer]]) {
    await db.insert(schema.plannedWorkouts).values({ userId: id, date: T(n), day: weekdayShortZurich(T(n)), slot: "ganztags", title: "Lockerer Lauf", detail, sessionTyp: "z1z2", durationMin: 45, herkunft: "coach", watchEligible: false });
    await edit.executePlanEditTool(id, { operations: [{ action: "edit", date: T(n), durationMin: 35 }] });
    const zeile = await lies(id, n);
    assert.deepEqual([zeile.durationMin, zeile.detail], [35, danach]);
  }
});
