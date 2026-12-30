// RF-01.3: HRV und Ruhepuls allein loesen bei Athletinnen kein Downgrade aus.
//
// ── WARUM DAS EIN KORREKTHEITSFEHLER IST ───────────────────────────────────
//
// Bei natuerlich menstruierenden Athletinnen sinkt die HRV in der Lutealphase
// systematisch um 3-9 %, der Ruhepuls steigt um rund 3 % (Living Systematic
// Review, Sports Medicine 2026). Auf die eigene Baseline normalisiert ist das
// fast eine ganze Standardabweichung — und lib/overload.ts loest bei 1.5 SD
// aus. Ohne diese Regel erzeugt die bestehende Downgrade-Logik in JEDER
// zweiten Zyklushaelfte Fehlalarme.
//
// ── DER FALLSTRICK, DEN DIESE TESTS ABSICHERN ──────────────────────────────
//
// Die naheliegende Lesart waere "HRV und Ruhepuls bestaetigen sich
// gegenseitig". Das waere gar keine Absicherung: HRV runter UND Ruhepuls hoch
// IST das Lutealmuster. Das Zweitsignal muss aus einer anderen Achse kommen —
// Schlaf, Stress oder RPE-Trend, so wie RF-01.3 sie aufzaehlt. Der Test
// "beide zusammen reichen NICHT" haelt genau das fest.
//
// Zweite Achse: fuer jeden Athleten OHNE gesetztes weibliches Geschlecht muss
// sich nichts aendern. Die Regressionstests unten pruefen das ausdruecklich,
// inklusive sex = null (RF-16 verbietet jede Ableitung).
import { test } from "node:test";
import assert from "node:assert/strict";

const { detectOverload } = await import("../lib/overload.ts");
const { gateFuerEinheit } = await import("../lib/gating.ts");
const { istAthletin, leseGeschlecht } = await import("../lib/geschlecht.ts");

// detectOverload liest days[0..1] als "aktuell" und days[2..] als Baseline.
function tage({ hrvTief = false, rhrHoch = false, schlafKurz = false } = {}) {
  const basis = [];
  for (let i = 0; i < 62; i++) {
    basis.push({
      date: `2026-06-${String((i % 28) + 1).padStart(2, "0")}`,
      hrv: 60 + (i % 3),
      restingHr: 48 + (i % 2),
      restingHrMethod: "RHR_DEVICE",
      sleepHours: 7.5,
      sleepStatus: null,
    });
  }
  for (let i = 0; i < 2; i++) {
    if (hrvTief) basis[i].hrv = 40;
    if (rhrHoch) basis[i].restingHr = 58;
    if (schlafKurz) basis[i].sleepHours = 4.5;
  }
  return basis;
}

const ruhig = { acwr: 1.0, tsbSeries: [-5, -4, -3], weeklyVolumeJumpPct: 2 };
const sig = (v, key) => v.signals.find((s) => s.key === key);

function gate(hrvZweiTageTief) {
  return gateFuerEinheit({
    typ: "hit",
    stress: null,
    returnToTraining: false,
    nfor: false,
    erholungssignale: false,
    hrvZweiTageTief,
    // Ruhige Form: das TSB-Gate soll hier nichts beitragen, gemessen wird
    // ausschliesslich die HRV-Wirkung.
    trend: { aktuell: -5, delta: 1, richtung: "stabil", text: "" },
    phase: "aufbau",
  });
}

// ── Achse A: Regression — ohne weibliches Geschlecht aendert sich nichts ───

test("Mann: HRV zwei Tage tief wirkt unveraendert", () => {
  const v = detectOverload({ days: tage({ hrvTief: true }), ...ruhig, zweitsignalPflicht: false });
  assert.equal(sig(v, "hrv").active, true);
  assert.equal(sig(v, "hrv").bestaetigt, true, "ohne die Pflicht ist bestaetigt gleich active");
  const w = gate(sig(v, "hrv").bestaetigt);
  assert.equal(w.art, "eine-stufe-runter");
  assert.equal(w.regel, "R-14");
});

test("Mann: HRV und Ruhepuls zusammen setzen das Flag wie bisher", () => {
  const v = detectOverload({ days: tage({ hrvTief: true, rhrHoch: true }), ...ruhig, zweitsignalPflicht: false });
  assert.equal(sig(v, "hrv").bestaetigt, true);
  assert.equal(sig(v, "rhr").bestaetigt, true);
  assert.notEqual(v.level, "ok", "das ist die bekannte Signalkombination aus 5.2");
});

test("sex = null verhaelt sich wie ein Mann — keine Ableitung", () => {
  assert.equal(istAthletin(null), false);
  assert.equal(istAthletin(undefined), false);
  assert.equal(istAthletin(""), false);
  assert.equal(leseGeschlecht(null), "unbekannt");
  assert.equal(istAthletin("w"), true);
  assert.equal(istAthletin("weiblich"), true);
  assert.equal(istAthletin("m"), false);
});

// ── Achse B: die eigentliche Regel ────────────────────────────────────────

test("Athletin: HRV allein wirkt NICHT — und erzeugt auch kein beobachten", () => {
  const v = detectOverload({ days: tage({ hrvTief: true }), ...ruhig, zweitsignalPflicht: true });
  // Der Messwert bleibt auffaellig und wird auch so angezeigt.
  assert.equal(sig(v, "hrv").active, true, "die Anzeige darf den Wert nicht verschweigen");
  // Aber er wirkt nicht.
  assert.equal(sig(v, "hrv").bestaetigt, false);
  // recoveryCriteria >= 1 haette sonst "beobachten" ergeben — genau der Fall,
  // in den eine Athletin sonst jede Lutealphase gelaufen waere.
  assert.equal(v.level, "ok");
  assert.equal(gate(sig(v, "hrv").bestaetigt).art, "unveraendert", "R-14 darf hier nicht greifen");
});

test("Athletin: HRV UND Ruhepuls zusammen reichen NICHT — das ist das Lutealmuster", () => {
  const v = detectOverload({ days: tage({ hrvTief: true, rhrHoch: true }), ...ruhig, zweitsignalPflicht: true });
  assert.equal(sig(v, "hrv").active, true);
  assert.equal(sig(v, "rhr").active, true);
  assert.equal(sig(v, "hrv").bestaetigt, false, "HRV und RHR duerfen sich nicht gegenseitig bestaetigen");
  assert.equal(sig(v, "rhr").bestaetigt, false);
  assert.equal(v.level, "ok");
});

test("Athletin: mit Schlaf als Zweitsignal wirkt beides wieder", () => {
  const v = detectOverload({
    days: tage({ hrvTief: true, rhrHoch: true, schlafKurz: true }),
    ...ruhig,
    zweitsignalPflicht: true,
  });
  assert.equal(sig(v, "sleep").active, true, "der Testaufbau muss das Zweitsignal wirklich ausloesen");
  assert.equal(sig(v, "hrv").bestaetigt, true);
  assert.equal(sig(v, "rhr").bestaetigt, true);
  assert.notEqual(v.level, "ok");
});

test("Athletin: Stress als Zweitsignal genuegt ebenfalls", () => {
  const v = detectOverload({
    days: tage({ hrvTief: true }),
    ...ruhig,
    stressWerte: [8, 8, 3],
    zweitsignalPflicht: true,
  });
  assert.equal(sig(v, "stress").active, true);
  assert.equal(sig(v, "hrv").bestaetigt, true);
});

test("Athletin: RPE-Trend als Zweitsignal genuegt ebenfalls", () => {
  const v = detectOverload({
    days: tage({ hrvTief: true }),
    ...ruhig,
    recentRpe: [5, 7, 8],
    zweitsignalPflicht: true,
  });
  assert.equal(sig(v, "rpe").active, true);
  assert.equal(sig(v, "hrv").bestaetigt, true);
});

test("der Vorbehalt steht im Signaltext, nicht nur in der Logik", () => {
  const v = detectOverload({ days: tage({ hrvTief: true }), ...ruhig, zweitsignalPflicht: true });
  assert.match(sig(v, "hrv").detail, /kein Downgrade-Grund/);
  // Und er verschwindet, sobald das Signal wirkt — sonst stuende er auch dann
  // da, wenn die Einheit tatsaechlich heruntergestuft wird.
  const w = detectOverload({
    days: tage({ hrvTief: true, schlafKurz: true }),
    ...ruhig,
    zweitsignalPflicht: true,
  });
  assert.doesNotMatch(sig(w, "hrv").detail, /kein Downgrade-Grund/);
});

test("die uebrigen Signale bleiben von der Regel unberuehrt", () => {
  const v = detectOverload({
    days: tage({ schlafKurz: true }),
    ...ruhig,
    stressWerte: [9, 9],
    recentRpe: [5, 7, 9],
    zweitsignalPflicht: true,
  });
  for (const key of ["sleep", "stress", "rpe", "acwr", "volume", "tsb"]) {
    const s = sig(v, key);
    assert.equal(s.bestaetigt, s.active, `${key}: bestaetigt muss gleich active bleiben`);
  }
});

// ── Sprachregeln ──────────────────────────────────────────────────────────

test("beide Sprachregeln stehen im Athletenkontext — in jedem Kanal, fuer Athletinnen und ohne Angabe", async () => {
  const { coachSystemBlocks } = await import("../lib/coach.ts");
  const { blockRegeln } = await import("../lib/blockRegeln.ts");
  const bloecke = coachSystemBlocks();
  assert.ok(bloecke[0].cache_control, "der erste Block traegt den Breakpoint");
  // Seit dem 22.12.2026 nicht mehr im gemeinsamen Block (lib/blockRegeln.ts): ein Mann las sie
  // bei jeder Nachricht mit. Der Kontext wird fuer jeden Kanal von buildAthleteContext gebaut.
  assert.doesNotMatch(bloecke[0].text, /zyklusbasierte Trainingsplanung/);
  assert.equal(blockRegeln("## Athlet", { geschlecht: "m" }), "");
  assert.equal(blockRegeln("## Athlet", { geschlecht: "unbekannt" }), blockRegeln("## Athlet", { geschlecht: "w" }), "ohne Angabe gilt es auch");
  const basis = blockRegeln("## Athlet", { geschlecht: "w" });
  assert.match(basis, /KEINE zyklusbasierte Trainingsplanung/, "das Cycle-Syncing-Verbot fehlt");
  assert.match(basis, /ERWARTBARES Muster/, "die RF-01.4-Sprachregel fehlt");
  assert.match(basis, /keine Eisendosierung/, "die Grenze zu Diagnose und Dosierung fehlt");
});

test("der Block bleibt fuer alle Athleten byte-identisch", async () => {
  const { coachSystemBlocks } = await import("../lib/coach.ts");
  // Ein Athlet mit Suffix und einer ohne muessen denselben Basis-Block
  // bekommen, sonst zerfaellt der geteilte Cache-Eintrag.
  assert.equal(coachSystemBlocks()[0].text, coachSystemBlocks("irgendein Suffix")[0].text);
});
