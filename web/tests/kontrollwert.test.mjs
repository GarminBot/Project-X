// Eine fuehrende Vorgabe, jede zweite Zahl als Kontrolle, und beide passen zusammen (R-149,
// lib/kontrollwert.ts und lib/fuehrendeVorgabe.ts mitKontrolle).
//
// Der gemeldete Fall (F-20): Tempo und Pulsgrenze zugleich. Das Tempo war gehalten, der Puls lag
// darueber, der Coach schrieb «zu hart». Die Auswertung dazu prueft tests/fuehrendeVorgabe.test.mjs,
// hier steht, dass ein solcher Plan nicht mehr durchkommt. Alle Zahlen sind erfunden.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const { kontrollLage, erwarteterPuls, kontrollwertBefunde, ohneUnpassendes } = await import("../lib/kontrollwert.ts");
const { mitKontrolle, ohneZielwerte, zielAngaben, fuehrung, fuehrtLautText } = await import("../lib/fuehrendeVorgabe.ts");
const { nurAusfuehrung, DETAIL_REGEL } = await import("../lib/nurAusfuehrung.ts");
const { todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");

const HEUTE = "2026-12-20";
const vor = (n) => shiftIsoDate(HEUTE, -n);
/** Ein flacher Lauf: Tempo in Sekunden je km. */
const lauf = (n, sek, puls, mehr = {}) => ({ date: vor(n), type: "running", title: "Lockerer Lauf", durationMin: 50, distanceKm: 3000 / sek, avgHr: puls, avgPaceMinPerKm: sek / 60, elevationGainM: 40, ...mehr });
const fahrt = (n, watt, puls, mehr = {}) => ({ date: vor(n), type: "cycling", title: "Ausfahrt", durationMin: 80, distanceKm: 40, avgHr: puls, avgWatts: watt, deviceWatts: true, ...mehr });
const z = (detail, mehr = {}) => ({ date: "2026-12-22", title: "Lockerer Dauerlauf", detail, sessionTyp: "z1z2", ...mehr });
const befunde = (zeile, lage, haupt = "lauf") => kontrollwertBefunde([zeile], lage, { ab: HEUTE, hauptFamilie: haupt });

const SCHWELLEN = { lthrRun: 170, thresholdPaceMinPerKm: 4.5, lthrRide: 165, ftpWatts: 250 };
/** Bei rund 5:35/km liegt sein Puls um 148. */
const EIGENE = kontrollLage(SCHWELLEN, [lauf(3, 332, 147), lauf(9, 338, 148), lauf(15, 330, 151), lauf(20, 336, 146)], {}, HEUTE);
const NUR_TABELLE = kontrollLage(SCHWELLEN, [], {}, HEUTE);

// ── F-20: DER VALIDATOR LEHNT AB ────────────────────────────────────────────

test("F-20: Tempo und Pulsgrenze, die nicht zusammenpassen, lehnt der Validator ab — mit seinem eigenen Puls als Beleg", () => {
  const b = befunde(z("50 Min bei 5:20-5:50/km, Puls unter 135 bpm."), EIGENE);
  assert.equal(b.length, 1);
  assert.match(b[0].text, /5:20-5:50\/km und unter 135 bpm passen nicht zusammen\. In seinen letzten 4 ähnlichen Einheiten lag der Puls bei 5:35\/km im Mittel bei 148\./);
  assert.match(b[0].text, /nach EINER Grösse.*ärztliche Pulsgrenze bleibt immer/);
  assert.equal(b[0].athletenText, "Am 22.12. passen Tempo und Pulsgrenze nicht zusammen. Richte dich nach dem Tempo, die andere Zahl ist nur Kontrolle. Der Coach passt sie noch an.");
  // Dieselbe Einheit mit einer Grenze, unter der er bei diesem Tempo sonst auch bleibt.
  assert.deepEqual(befunde(z("50 Min bei 5:20-5:50/km, Puls unter 150 bpm."), EIGENE), []);
  assert.deepEqual(befunde(z("50 Min bei 5:20-5:50/km, Puls unter 146 bpm."), EIGENE), [], "148 gegen 146 liegt im Spielraum von 2 %");
  // Und jede Zahl fuer sich ist nie ein Widerspruch.
  assert.deepEqual(befunde(z("50 Min bei 5:20-5:50/km."), EIGENE), []);
  assert.deepEqual(befunde(z("50 Min, Puls unter 135 bpm."), EIGENE), []);
});

test("Der erwartete Puls: zuerst seine eigenen Einheiten, sonst die Zonen mit viel Spielraum, sonst nichts", () => {
  assert.deepEqual(erwarteterPuls(EIGENE, "lauf", 335, true), { puls: 148, einheiten: 4, spielraumProzent: 2 });
  // Zu diesem Tempo hat er keine eigenen Einheiten: die Tabelle, 1.14-fache Schwelle = 89 %.
  assert.deepEqual(erwarteterPuls(NUR_TABELLE, "lauf", 270 * 1.14, true), { puls: 151, einheiten: 0, spielraumProzent: 6 });
  assert.deepEqual(erwarteterPuls(NUR_TABELLE, "rad", 250 * 0.75, true), { puls: 147, einheiten: 0, spielraumProzent: 6 });
  assert.equal(erwarteterPuls(NUR_TABELLE, "lauf", 200, false).puls, 168, "ueber der Schwelle steigt die Vorhersage nicht weiter");
  // Mit der Tabelle zaehlt erst ein klarer Widerspruch: 6 % ueber 142 sind 150.
  assert.deepEqual(befunde(z("50 Min bei 5:05-5:11/km, Puls unter 144."), NUR_TABELLE), []);
  assert.equal(befunde(z("50 Min bei 5:05-5:11/km, Puls unter 135."), NUR_TABELLE).length, 1);
  // Eine zweifelhafte Schwelle ergibt keine Tabelle (R-113), eigene Einheiten gelten weiter.
  const zweifel = { lauf: "Schwelle und Bestzeit passen nicht zusammen" };
  assert.equal(erwarteterPuls(kontrollLage(SCHWELLEN, [], zweifel, HEUTE), "lauf", 300, true), null);
  assert.equal(erwarteterPuls(kontrollLage(SCHWELLEN, [lauf(2, 300, 150), lauf(4, 302, 152), lauf(6, 298, 151)], zweifel, HEUTE), "lauf", 300, true).puls, 151);
  assert.equal(erwarteterPuls(kontrollLage(null, [], {}, HEUTE), "lauf", 300, true), null);
});

test("Welche eigenen Einheiten zaehlen: flach, lang genug, frisch, locker, mit gemessenen Watt", () => {
  const n = (...e) => kontrollLage(SCHWELLEN, e, {}, HEUTE).einheiten.length;
  assert.equal(n(lauf(3, 330, 148), fahrt(4, 180, 135)), 2);
  assert.equal(n(lauf(3, 330, 148, { elevationGainM: 300 })), 0, "huegelig");
  assert.equal(n(lauf(3, 330, 148, { durationMin: 15 })), 0, "zu kurz");
  assert.equal(n(lauf(61, 330, 148)), 0, "zu alt");
  assert.equal(n(lauf(-1, 330, 148)), 0, "in der Zukunft");
  assert.equal(n(lauf(3, 330, null)), 0, "ohne Puls");
  assert.equal(n(lauf(3, 330, 160, { title: "Intervalle 6x800" })), 0, "im Schnitt stecken Einlaufen und Pausen");
  assert.equal(n(fahrt(4, 180, 135, { deviceWatts: null })), 0, "geschaetzte Watt");
  // Zwei aehnliche Einheiten sind zu wenig, und zu weit weg vom Tempo zaehlt nicht.
  assert.equal(erwarteterPuls(kontrollLage(null, [lauf(3, 330, 148), lauf(4, 330, 148)], {}, HEUTE), "lauf", 330, true), null);
  assert.equal(erwarteterPuls(kontrollLage(null, [lauf(3, 380, 130), lauf(4, 380, 130), lauf(5, 380, 130)], {}, HEUTE), "lauf", 330, true), null);
});

test("Gepaart wird mit der Zahl daneben: Einrollen, Pause und Notbremse sind keine Vorgabe", () => {
  const rad = (detail, mehr = {}) => z(detail, { title: "Grundlage Rad", ...mehr });
  // Der Puls gehoert zum lockeren Teil dazwischen, nicht zu den Bloecken.
  assert.deepEqual(befunde(rad("2×20 Min bei 220–235 W, dazwischen und danach bei 120–150 W, Puls bis 140.", { sessionTyp: "schwelle" }), NUR_TABELLE, "rad"), []);
  assert.equal(befunde(rad("2×20 Min bei 220–235 W, Puls unter 140.", { sessionTyp: "schwelle" }), NUR_TABELLE, "rad").length, 1);
  assert.equal(befunde(rad("90 Min bei 75 % FTP, Puls unter 130."), NUR_TABELLE, "rad").length, 1, "Prozent der FTP rechnet er um");
  assert.deepEqual(befunde(rad("90 Min bei 150–170 W, Notbremse 120 bpm."), NUR_TABELLE, "rad"), [], "eine Abbruchgrenze ist keine Vorgabe");
  // Das Tempo gehoert zum Einlaufen, die Pulsgrenze zum Hauptteil: zwei Teile, kein Widerspruch.
  assert.deepEqual(befunde(z("10 Min einlaufen bei 5:30/km, dann 40 Min mit Puls unter 135 bpm."), EIGENE), []);
  assert.equal(befunde(z("10 Min einlaufen, dann 40 Min bei 5:30/km mit Puls unter 135 bpm."), EIGENE).length, 1);
  // Negative Split: jede Haelfte mit ihrem Tempo.
  assert.deepEqual(befunde(z("Erste Hälfte (Puls bis 142, 6:20/km), zweite Hälfte (Puls bis 153, 5:35/km)."), EIGENE), []);
  // Laufwatt sind keine Radwatt, und wo es nichts zu vergleichen gibt, steht kein Befund.
  assert.deepEqual(befunde(z("50 Min bei 300 W, Puls unter 130."), EIGENE), []);
  for (const mehr of [{ sessionTyp: "hit" }, { sessionTyp: "kraft" }, { title: "Feldtest 20 Min" }, { title: "Schwimmen locker" }, { date: "2026-12-19" }]) {
    assert.deepEqual(befunde(z("50 Min bei 5:20-5:50/km, Puls unter 120.", mehr), EIGENE), [], JSON.stringify(mehr));
  }
});

test("Bleibt es nach dem zweiten Versuch dabei, faellt eine Zahl weg: locker bleibt der Puls, an der Schwelle die Vorgabe", () => {
  const ohne = (detail, mehr, lage = EIGENE) => ohneUnpassendes(z(detail, mehr), lage, "lauf");
  assert.equal(ohne("50 Min gleichmässig locker, 5:20-5:50/km, Puls unter 135 bpm."), "50 Min gleichmässig locker, Puls unter 135 bpm.");
  assert.equal(ohne("50 Min gleichmässig locker, 5:20-5:50/km, Puls unter 135 bpm zur Kontrolle."), "50 Min gleichmässig locker, Puls unter 135 bpm.", "was allein bleibt, ist keine Kontrolle mehr");
  assert.equal(ohne("10 Min einlaufen, 3x10 Min bei 4:28-4:34/km, Puls unter 140, 10 Min auslaufen.", { title: "Schwelle 3x10", sessionTyp: "schwelle" }), "10 Min einlaufen, 3x10 Min bei 4:28-4:34/km, 10 Min auslaufen.");
  // Mit einer Abbruchgrenze im Text faellt nie der Puls weg: sie kann eine aerztliche sein.
  assert.match(ohne("3x10 Min bei 4:28-4:34/km, Puls unter 140, Notbremse 150 bpm.", { title: "Schwelle 3x10", sessionTyp: "schwelle" }), /Puls unter 140.*Notbremse 150 bpm/);
  assert.equal(ohne("50 Min bei 5:20-5:50/km, Puls unter 150 bpm."), null, "passt beides, bleibt der Text");
});

// ── DIE KENNZEICHNUNG IM TEXT ───────────────────────────────────────────────

test("Genau eine Zahl fuehrt, jede weitere traegt «zur Kontrolle» — auch nach dem Schreibfilter und beim zweiten Mal", () => {
  const paare = [
    ["50 Min bei 5:20-5:50/km, Puls unter 135 bpm.", "50 Min bei 5:20-5:50/km, Puls unter 135 bpm zur Kontrolle.", "tempo"],
    ["Steady in Z2 (5:10–5:51/km, ~285–305 W Stryd, Puls unter ~138).", "Steady in Z2 (5:10–5:51/km, ~285–305 W Stryd zur Kontrolle, Puls unter ~138 zur Kontrolle).", "tempo"],
    ["40 Min @ 142–155 W mit HF-Deckel 128 bpm (Notbremse 133 bpm).", "40 Min @ 142–155 W mit HF-Deckel 128 bpm zur Kontrolle (Notbremse 133 bpm).", "watt"],
    // Geht der Satz weiter, steht die Kennzeichnung in Klammern.
    ["60 Min bei 105–135 W, der Puls-Deckel 130 bpm bleibt.", "60 Min bei 105–135 W, der Puls-Deckel 130 bpm (zur Kontrolle) bleibt.", "watt"],
    // Der Text sagt selbst, was fuehrt.
    ["45 Min nur nach Puls: 125–135 bpm, das sind etwa 6:00/km.", "45 Min nur nach Puls: 125–135 bpm, das sind etwa 6:00/km zur Kontrolle.", "puls"],
  ];
  for (const [roh, soll, groesse] of paare) {
    const neu = mitKontrolle({ title: "x", detail: roh });
    assert.equal(neu, soll);
    assert.equal(mitKontrolle({ title: "x", detail: neu }), neu, "zweimal schreiben aendert nichts mehr");
    assert.equal(nurAusfuehrung(neu), neu, "der Schreibfilter laesst sie stehen");
    assert.equal(fuehrung({ title: "x", detail: neu }).groesse, groesse);
  }
  assert.equal(fuehrtLautText("50 Min bei 5:20-5:50/km, Puls unter 135 bpm zur Kontrolle."), "tempo");
  assert.equal(fuehrtLautText("50 Min bei 5:20-5:50/km."), null);
  // Steht nur eine Groesse da, oder gehoert die zweite zu einem eigenen Block, bleibt der Text.
  for (const t of ["50 Min bei 5:20-5:50/km.", "Erste Hälfte 6:00/km, zweite Hälfte 5:30/km.", "15 Min einrollen bei 100-130 W, dann 60 Min Puls unter 135.", "45 Min Puls unter 140, danach 4×5 Min bei 4:20/km.", "Kraft: 3x8 Kniebeugen."]) {
    assert.equal(mitKontrolle({ title: "x", detail: t }), t, t);
  }
});

test("Die Kennzeichnung gehoert zu EINEM Wert und geht mit ihm", () => {
  const a = zielAngaben("50 Min bei 5:20-5:50/km und Puls unter 135 bpm zur Kontrolle, Notbremse 160 bpm");
  assert.deepEqual(a.map((x) => [x.groesse, x.kontrolle, x.abbruch]), [["tempo", false, false], ["puls", true, false], ["puls", true, true]]);
  assert.equal(ohneZielwerte("50 Min bei 5:20-5:50/km, Puls unter 135 bpm zur Kontrolle.", ["puls"]), "50 Min bei 5:20-5:50/km.");
  assert.equal(ohneZielwerte("60 Min bei 105–135 W, der Puls-Deckel 130 bpm (zur Kontrolle) bleibt.", ["watt"]), "60 Min, der Puls-Deckel 130 bpm bleibt.");
});

test("Auch die Uhr folgt der Kennzeichnung: im Hauptteil nur die fuehrende Groesse, ausser keiner der Schritte traegt sie", async () => {
  const { vorgabeFuer } = await import("../lib/uhr/struktur.ts");
  const { ensureWatchPlan } = await import("../lib/watchStepGen.ts");
  const lage = { schwellen: SCHWELLEN, text: "ALLES", regeln: [] };
  const row = { date: "2026-12-28", title: "Lockerer Lauf", detail: "40 Min bei 5:20-5:50/km, Puls unter 150 zur Kontrolle.", sessionTyp: "z1z2", watchSport: "running", watchPlan: null };
  assert.match(vorgabeFuer(lage, row).text, /^ALLES\nIn dieser Einheit führt Tempo: im Hauptteil setzt du target nur in dieser Grösse/);
  assert.equal(vorgabeFuer(lage, { ...row, detail: "40 Min bei 5:20-5:50/km." }).text, "ALLES");
  const schritt = (stepType, target, durationMinutes) => ({ kind: "single", stepType, durationMinutes, target });
  const HF = { type: "heart_rate", min: 130, max: 150 }, PACE = { type: "pace", min: 5.33, max: 5.83 };
  const ziele = async (steps) => {
    const r = await ensureWatchPlan({ ...row, durationMin: 40, watchPlan: { sport: "running", name: "x", steps } }, "", undefined, {});
    assert.equal(r.ok, true);
    return r.watchPlan.steps.map((s) => s.target?.type ?? null);
  };
  assert.deepEqual(await ziele([schritt("warmup", HF, 10), schritt("interval", PACE, 15), schritt("interval", HF, 15)]), ["heart_rate", "pace", null]);
  assert.deepEqual(await ziele([schritt("interval", HF, 40)]), ["heart_rate"], "lieber der Puls als gar kein Ziel");
});

test("Der Planungs-Prompt verlangt eine fuehrende Groesse und kennt die Kennzeichnung", () => {
  assert.match(DETAIL_REGEL, /genau EINE Groesse fuehrt/);
  const beispiel = /\("(5:20[^"]+)"\)/.exec(DETAIL_REGEL)[1];
  assert.equal(mitKontrolle({ title: "x", detail: beispiel }), beispiel, "das Beispiel im Prompt ist schon so, wie der Code es schreibt");
});

// ── UEBER DIE DATENBANK ─────────────────────────────────────────────────────

const konten = [];
let db, schema, eq, repo, edit, netz;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  schema = await import("../db/schema.ts");
  ({ eq } = await import("drizzle-orm"));
  repo = await import("../lib/repo.ts");
  edit = await import("../lib/planEditTool.ts");
  netz = await import("../lib/wochenvertragNetz.ts");
}
after(async () => {
  for (const id of konten) await db.delete(schema.users).where(eq(schema.users.id, id));
});
const JETZT = todayIsoZurich();
const T = (n) => shiftIsoDate(JETZT, n);

async function konto(puls = 148) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(schema.users).values({ id, email: `kontrolle-${id}@test.invalid`, name: "Kontrolle", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(schema.athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", birthYear: 1990, weeklyGoalHours: 6, coachIntroCompleted: true });
  await db.insert(schema.activities).values(
    [3, 8, 14, 20].map((n) => ({ userId: id, date: T(-n), startedAt: new Date(`${T(-n)}T08:00:00Z`), title: "Lockerer Lauf", type: "running", distanceKm: 9, durationMin: 50, avgHr: puls, avgPaceMinPerKm: 5.58, elevationGainM: 30, source: "Garmin" })),
  );
  return id;
}

test("F-20 ueber den Neuaufbau: das Netz schreibt keine Einheit, deren Zahlen sich widersprechen", { skip: !LOKAL }, async () => {
  const id = await konto();
  const tag = (n, detail, extra = {}) => ({ date: T(n), day: weekdayShortZurich(T(n)), title: "Lockerer Dauerlauf", detail, watchEligible: true, watchSport: "running", slot: "ganztags", sessionTyp: "z1z2", durationMin: 50, ...extra });
  const FALSCH = "50 Min locker, 5:20-5:50/km, Puls unter 135 bpm.";
  const r = await netz.netzFuerNeuaufbau(id, [tag(1, FALSCH), tag(2, "50 Min locker, 5:20-5:50/km, Puls unter 152 bpm."), tag(3, FALSCH, { id: "vereinbart-1" })], JETZT, []);
  const am = (n) => r.zeilen.find((w) => w.date === T(n)).detail;
  assert.deepEqual(r.kontrolle, [`${T(1)} ("Lockerer Dauerlauf")`]);
  assert.equal(am(1), "50 Min locker, Puls unter 135 bpm.");
  assert.equal(am(2), "50 Min locker, 5:20-5:50/km, Puls unter 152 bpm.");
  assert.equal(am(3), FALSCH, "Vereinbartes bleibt, wie es ist");
});

test("F-20 ueber das Werkzeug: ein Widerspruch wird nicht gespeichert, eine zweite Zahl steht als Kontrolle da", { skip: !LOKAL }, async () => {
  const id = await konto();
  const setze = (n, detail) => edit.executePlanEditTool(id, { operations: [{ action: "set", date: T(n), title: "Lockerer Dauerlauf", detail, sessionTyp: "z1z2", durationMin: 50 }] }, "Trag mir bitte einen lockeren Lauf ein");
  const falsch = await setze(1, "50 Min locker, 5:20-5:50/km, Puls unter 135 bpm.");
  assert.match(falsch, /^Nichts geändert — so gespeichert würde der Plan eine Grenze brechen[\s\S]*passen nicht zusammen\. In seinen letzten 4 ähnlichen Einheiten lag der Puls bei 5:35\/km im Mittel bei 148/);
  assert.deepEqual(await repo.getPlannedWorkoutsByDate(id, T(1)), []);
  const richtig = await setze(2, "50 Min locker, 5:20-5:50/km, Puls unter 152 bpm.");
  assert.match(richtig, /^Direkt im Trainingsplan geändert/);
  assert.doesNotMatch(richtig, /ACHTUNG, eine Watt- oder Pace-Vorgabe/);
  assert.equal((await repo.getPlannedWorkoutsByDate(id, T(2)))[0].detail, "50 Min locker, 5:20-5:50/km, Puls unter 152 bpm zur Kontrolle.");
  // Steht ein Widerspruch schon im Plan (vor dem 24.12.2026 geschrieben), meldet ihn die Pruefung.
  await db.insert(schema.plannedWorkouts).values({ userId: id, date: T(3), day: weekdayShortZurich(T(3)), slot: "ganztags", title: "Lockerer Dauerlauf", detail: "50 Min locker, 5:20-5:50/km, Puls unter 135 bpm.", sessionTyp: "z1z2", durationMin: 50, herkunft: "coach", pinned: false, watchEligible: true });
  assert.equal((await netz.zielwertVerstoesseAn(id, JETZT, [T(2), T(3)])).length, 1);
});
