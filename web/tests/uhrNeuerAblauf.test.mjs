// Was geschieht, wenn Plantext, geplante Dauer und gespeicherte Schritte sich widersprechen? (R-135, 29.12.2026)
//
// Der Anlass: eine Intervalleinheit, deren Text 46 Minuten beschreibt, stand mit 28 Minuten im Plan. Jede richtige
// Schrittfolge galt als zu lang, und auf der Uhr lag nur ein Block ueber die 28 Minuten. Und vier Laeufe steuerten
// nach Watt, obwohl der Text das Tempo vorgibt: gespeichert galt als richtig, solange keine Pruefung anschlug.
//
// ALLE EINHEITEN SIND ERFUNDEN. Kein Modellaufruf: die Schluessel sind entfernt, «das Modell» ist eine Attrappe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

delete process.env.OPENROUTER_API_KEY;
delete process.env.ANTHROPIC_API_KEY;
for (const zeile of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("Dieser Test laeuft nur gegen eine lokale Datenbank.");

const { bewerteEntwurf, ensureWatchPlan, entscheide, generateWatchSteps, gleicherAblauf, neuerAblauf, schritteAusText } = await import("../lib/watchStepGen.ts");
const { vereinfachterPlan } = await import("../lib/uhr/strukturPruefung.ts");
const { stehtFalschAufDerUhr } = await import("../lib/garminWorkouts.ts");
const { kurzform } = await import("./uhrBauplanHilfe.mjs");

const SCHWELLEN = { ftpWatts: 240, lthrRide: 160, lthrRun: 170, strydCpWatts: 300, thresholdPaceMinPerKm: 4.75 };
const LAGE = { schwellen: SCHWELLEN, text: "", regeln: [] };
const still = (t) => ["info", "warn"].forEach((k) => t.mock.method(console, k, () => {}));

const auf = (min, mehr = {}) => ({ kind: "single", stepType: "warmup", durationMinutes: min, ...mehr });
const aus = (min) => ({ kind: "single", stepType: "cooldown", durationMinutes: min });
const last = (min, mehr = {}) => ({ kind: "single", stepType: "interval", durationMinutes: min, ...mehr });
const pause = (min) => ({ kind: "single", stepType: "recovery", durationMinutes: min });
const mal = (iterations, ...steps) => ({ kind: "repeat", iterations, steps });

// ── 1. DER GEMELDETE FALL ───────────────────────────────────────────────────

/** Der Text beschreibt 12 + 10 + 4 + 10 + 10 = 46 Minuten, daneben steht zweimal die falsche 28. */
const VO2 = {
  title: "VO2max auf dem Rad",
  detail: "12 Min einrollen, 2 Serien à 10×40/20 s: die 40 s deutlich über der Schwelle, die 20 s ganz locker, zwischen den Serien 4 Min locker. 10 Min ausrollen. Ca. 28 Min.",
  durationMin: 28,
  watchSport: "cycling",
  watchEligible: true,
};
const ABLAUF = "auf 12 | 10x(40s «Über der Schwelle», P 20s «Locker») | P 4 «Serienpause» | 10x(40s «Über der Schwelle», P 20s «Locker») | aus 10";
const eingabe = ({ watchSport, ...z }) => ({ ...z, sport: watchSport, schwellen: SCHWELLEN });

test("Text und Dauer widersprechen sich: der Ablauf aus dem Text geht auf die Uhr, nie der eine Block", async (t) => {
  still(t);
  const r = await generateWatchSteps({ ...eingabe(VO2), thresholds: "" });
  assert.equal(r.ok && kurzform(r.steps), ABLAUF);
  const neu = await ensureWatchPlan({ ...VO2, watchPlan: null }, "", undefined, { schwellen: SCHWELLEN });
  assert.equal(neu.ok && kurzform(neu.watchPlan.steps), ABLAUF);
  assert.equal(neu.watchPlan.vereinfacht, undefined);
  assert.equal(neu.strukturHinweis, "Der beschriebene Ablauf dauert 46 Min, geplant sind 28 Min. Auf der Uhr steht der Ablauf.");
  // Mit jeder geplanten Dauer derselbe Ablauf: die Zahlen stehen im Text, nicht in der Planzeile.
  for (const durationMin of [20, 28, 46, 60, null]) {
    const b = schritteAusText(eingabe({ ...VO2, durationMin }));
    assert.equal(kurzform((b.ok ? b : b.textTreu).steps), ABLAUF, String(durationMin));
  }
});

test("Liegt der eine Block schon auf der Uhr, kommt der Ablauf auf jedem Weg nach, und danach ist Ruhe", async (t) => {
  still(t);
  const ersatz = vereinfachterPlan({ sport: "cycling" }, VO2.title, VO2.durationMin, "Auf der Uhr stünden 46 Min, geplant sind 28 Min.");
  assert.equal(ersatz.steps.length, 1);
  assert.equal(stehtFalschAufDerUhr({ ...VO2, watchPlan: ersatz }, LAGE), true);
  for (const neuBeiUnvollstaendig of [undefined, true, "einmal"]) {
    for (const da of [ersatz, { ...ersatz, nachgebaut: "2026-12-20" }]) {
      const r = await ensureWatchPlan({ ...VO2, watchPlan: da }, "", undefined, { schwellen: SCHWELLEN, neuBeiUnvollstaendig });
      assert.equal(r.ok && kurzform(r.watchPlan.steps), ABLAUF);
      assert.equal(r.erzeugt, true);
      // Nochmals mit dem, was jetzt gespeichert ist: nichts mehr zu tun, auf keinem Weg.
      const zeile = { ...VO2, watchPlan: r.watchPlan };
      assert.equal(stehtFalschAufDerUhr(zeile, LAGE), false);
      const wieder = await ensureWatchPlan(zeile, "", undefined, { schwellen: SCHWELLEN, neuBeiUnvollstaendig, erzeugen: () => assert.fail("fragt nochmals") });
      assert.equal(wieder.erzeugt, false);
      assert.deepEqual(wieder.watchPlan.steps, r.watchPlan.steps);
    }
  }
});

test("Bei Widerspruch liest das Modell als Zweites: es gewinnt nur mit einem Ablauf ohne jeden Befund", () => {
  const { textTreu } = schritteAusText(eingabe(VO2));
  const wahl = (vomModell) => entscheide(textTreu, vomModell, (steps) => bewerteEntwurf(eingabe(VO2), steps));
  assert.equal(wahl({ ok: false, error: "keine Antwort" }), textTreu);
  // Auf die 28 Minuten gekuerzt, damit die Summe stimmt: dann fehlt, was im Text steht.
  assert.equal(wahl({ ok: true, steps: [auf(5), mal(10, last(2 / 3), pause(1 / 3)), pause(3), last(5), aus(5)] }), textTreu);
  assert.equal(wahl({ ok: true, steps: [last(28)] }), textTreu);
  const sauber = { ok: true, steps: textTreu.steps };
  assert.equal(entscheide(textTreu, sauber, (steps) => bewerteEntwurf(eingabe({ ...VO2, durationMin: 46 }), steps)), sauber);
  // Ohne Widerspruch entscheidet wie immer das Modell, wenn der Code nicht lesen konnte.
  const allein = { ok: true, steps: [last(28)] };
  assert.equal(entscheide(undefined, allein, () => assert.fail("nichts zu bewerten")), allein);
});

// ── 2. WANN EINE GESPEICHERTE SCHRITTFOLGE ERSETZT WIRD ─────────────────────

const LAUF = { title: "Schwelle", detail: "15 Min einlaufen, 4×5 Min bei 4:40–4:50/km, dazwischen 2 Min Trab. 10 Min auslaufen.", durationMin: 53, watchSport: "running", watchEligible: true };
const PACE = { type: "pace", min: 4 + 40 / 60, max: 4 + 50 / 60 };
const plan = (steps, mehr = {}) => ({ sport: "running", steps, ...mehr });
const ersetzt = (row, steps, mehr) => {
  const r = neuerAblauf({ ...row, watchPlan: plan(steps, mehr) }, { schwellen: SCHWELLEN });
  return r && kurzform(r.steps);
};
const LAUF_SOLL = "auf 15 | 4x(5 [4:40-4:50] «An der Schwelle», P 2 «Traben») | aus 10";
const lauf = (ziel, n = 4) => [auf(15), mal(n, last(5, ziel ? { target: ziel } : {}), pause(2)), aus(10)];

test("Ersetzt wird, was dem Text nachweislich widerspricht", () => {
  const soll = kurzform(schritteAusText(eingabe(LAUF)).steps);
  assert.equal(soll, LAUF_SOLL);
  assert.equal(ersetzt(LAUF, lauf(PACE, 3)), soll, "eine Wiederholung zu wenig");
  assert.equal(ersetzt(LAUF, lauf({ type: "pace", min: 5, max: 5.25 })), soll, "falsches Tempo");
  assert.equal(ersetzt(LAUF, [last(53)], { vereinfacht: "passte nicht" }), soll, "der eine Block");
  assert.equal(ersetzt(LAUF, [auf(3), mal(4, last(5, { target: PACE }), pause(2)), aus(3)]), soll, "viel zu kurz");
  // Kein Befund, aber viel laenger als geplant und als der Text: geratene Pausen von 3 statt 1 Minute.
  const antritte = { ...LAUF, title: "Lockerer Lauf", detail: "10 Min einlaufen, 20 Min locker, dann 6 Steigerungen à 20 s. 5 Min auslaufen.", durationMin: 43 };
  assert.equal(ersetzt(antritte, [auf(10), last(20), mal(6, last(1 / 3), pause(3)), aus(5)]), "auf 10 | 20 «Locker» | 6x(20s «Steigerung», P 1) | aus 5");
  // Der gemeldete Kontrollwert: der Text fuehrt nach Tempo, gespeichert war Watt.
  const kontrolle = { ...LAUF, title: "Lockerer Lauf", detail: "40 Min locker bei 5:50–6:10/km. Watt 230–250 zur Kontrolle.", durationMin: 40 };
  assert.equal(ersetzt(kontrolle, [last(40, { target: { type: "power", min: 230, max: 250 } })]), "40 [5:50-6:10] «Locker»");
  // Das Einlaufen im Tempo des Hauptteils: der Text gibt ihm ein eigenes, auch wenn der Schritt anders heisst.
  const eigenes = { ...LAUF, title: "Tempolauf", detail: "10 Min einlaufen bei 6:00–6:20/km, dann 30 Min bei 5:00–5:10/km.", durationMin: 40 };
  const tempo = { type: "pace", min: 5, max: 5 + 10 / 60 };
  assert.equal(ersetzt(eigenes, [last(10, { target: tempo }), last(30, { target: tempo })]), "auf 10 [6:00-6:20] | 30 [5:00-5:10] «Tempo»");
});

test("Anders gebaut ist nicht falsch: dann bleibt, was auf der Uhr liegt", () => {
  assert.equal(ersetzt(LAUF, lauf(PACE)), null, "derselbe Ablauf");
  assert.equal(ersetzt(LAUF, lauf(null)), null, "ein fehlendes Ziel ist kein falsches");
  const ohneDauer = { ...LAUF, detail: "Locker einlaufen, 4×5 Min an der Schwelle, 2 Min Trab, 10 Min auslaufen.", durationMin: null };
  assert.equal(ersetzt(ohneDauer, [auf(25), mal(4, last(5), pause(2)), aus(10)]), null, "wie lang das Einlaufen ist, weiss hier niemand");
  const einBlock = { ...LAUF, title: "Lockerer Lauf", detail: "60 Min locker.", durationMin: 60 };
  assert.equal(ersetzt(einBlock, [last(60)], { vereinfacht: "passte nicht" }), null, "der Ersatz ist hier schon der ganze Ablauf");
  const strides = { title: "Lockerer Lauf", detail: "40 Min locker, danach 4 Steigerungen.", durationMin: 46, watchSport: "running", watchEligible: true };
  assert.equal(ersetzt(strides, [last(40), mal(4, { kind: "single", stepType: "interval", distanceMeters: 100 }, pause(1))]), null, "Steigerungen ohne Laenge im Text");
  // Der Code nimmt vier Steigerungen à 15 s und kommt auf 42 Minuten, gespeichert sind fuenf mit laengeren Pausen: 46.
  const spanne = { ...LAUF, title: "Lockerer Lauf", detail: "10 Min einlaufen, 22 Min locker, danach 4–5 Steigerungen à 15–20 s, dazwischen ganz erholen. 5 Min auslaufen.", durationMin: 40 };
  assert.equal(ersetzt(spanne, [auf(10), last(22), mal(5, last(1 / 3), pause(1.5)), aus(5)]), null, "beide Zahlen liegen in der Spanne des Texts");
});

test("Ohne geplante Dauer verliert eine Einheit nie das Einlaufen, das der Text nicht nennt", () => {
  // Der Code baut aus diesem Text nur die Bloecke: 28 Minuten. Die 53 auf der Uhr widersprechen ihm nicht.
  const row = { ...LAUF, detail: "4×5 Min bei 4:40–4:50/km, dazwischen 2 Min Trab. Danach kurz austraben.", durationMin: null };
  assert.equal(ersetzt(row, lauf(PACE)), null);
  // Steht jede Zahl im Text, gilt sie auch ohne geplante Dauer.
  assert.equal(ersetzt({ ...LAUF, durationMin: null }, [auf(5), ...lauf(PACE).slice(1)]), LAUF_SOLL);
});

test("Kraft, Renntag, Ruhetag und ein Text, den der Code nicht lesen kann, bleiben unberuehrt", () => {
  const kraft = { title: "Kraft", detail: "Kniebeuge 3×8, Rudern 3×10, 90 s Pause.", durationMin: 20, watchSport: "strength", watchEligible: true };
  assert.equal(schritteAusText(eingabe(kraft)).ok, true, "lesen koennte er sie");
  assert.equal(neuerAblauf({ ...kraft, watchPlan: { sport: "strength", steps: [last(20)], vereinfacht: "passte nicht" } }, { schwellen: SCHWELLEN }), null);
  assert.equal(ersetzt(LAUF, [auf(15)], { renntag: true }), null);
  assert.equal(ersetzt({ ...LAUF, watchEligible: false }, lauf(PACE, 3)), null);
  assert.equal(ersetzt({ ...LAUF, detail: `${LAUF.detail} Nimm Karte 7.` }, lauf(PACE, 3)), null);
  assert.equal(neuerAblauf({ ...LAUF, watchPlan: null }), null);
});

test("Eine wieder gepushte Zeile landet genau dann im Sammel-Push, wenn sie dem Text widerspricht", () => {
  assert.equal(stehtFalschAufDerUhr({ ...LAUF, watchPlan: plan(lauf(PACE)) }, LAGE), false);
  assert.equal(stehtFalschAufDerUhr({ ...LAUF, watchPlan: plan(lauf({ type: "pace", min: 5, max: 5.25 })) }, LAGE), true);
});

test("Derselbe Ablauf: Beschriftung und Pausenart zaehlen nicht, Dauer, Anzahl und Ziel schon", () => {
  const a = plan(lauf(PACE));
  assert.equal(gleicherAblauf(a, plan([auf(15, { description: "Locker" }), mal(4, last(5, { target: PACE }), { ...pause(2), stepType: "rest" }), aus(10)])), true);
  assert.equal(gleicherAblauf(a, plan(lauf(PACE, 5))), false);
  assert.equal(gleicherAblauf(a, plan([auf(14), ...lauf(PACE).slice(1)])), false);
  assert.equal(gleicherAblauf(a, plan(lauf({ ...PACE, max: 5 }))), false);
  assert.equal(gleicherAblauf(a, plan(lauf(null)), { ohneZiele: true }), true);
  assert.equal(gleicherAblauf(a, plan(lauf(PACE).slice(0, 2))), false);
});
