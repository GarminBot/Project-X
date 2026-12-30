// "Manchmal vergisst die KI, dass das Training schon gemacht wurde."
// (Bewertung aus der App, 09.12.2026)
//
// Der Coach las zwei getrennte Aussagen — "PLAN HEUTE: Lockerer Dauerlauf"
// und "Heute BEREITS aufgezeichnet: Morning Run" — und musste selbst
// schliessen, dass das dieselbe Einheit ist. Eine Rueckmeldung des Athleten
// ('mark' erledigt, ohne Uhr) stand gar nirgends im Kontext. Jetzt steht der
// Stand gerechnet an jeder heutigen Einheit (lib/tagesStand.ts), mit
// derselben Zuordnung wie /plan (comparePlanToActual).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const { tagesStand, standAnhang, ohneZuordnungSatz, standHeuteZeile, nochTraining } = await import("../lib/tagesStand.ts");
const { heuteUndMorgenGeplant } = await import("../lib/coach.ts");
const { todayIsoIn, shiftIsoDate } = await import("../lib/time.ts");

const ZONE = "Europe/Zurich";
const HEUTE = todayIsoIn(ZONE);
const MORGEN = shiftIsoDate(HEUTE, 1);

let n = 0;
function akt(teil) {
  n++;
  return {
    id: `a${n}`,
    date: HEUTE,
    title: "Morning Run",
    type: "running",
    distanceKm: 9.8,
    durationMin: 52,
    avgHr: 142,
    avgPaceMinPerKm: 5.3,
    source: "Garmin",
    startedAt: null,
    ...teil,
  };
}

const lauf = (teil = {}) => ({ date: HEUTE, day: "Mi", title: "Lockerer Dauerlauf", durationMin: 50, watchSport: "running", sessionTyp: "grundlage", slot: null, startTime: null, ...teil });
const kraft = (teil = {}) => ({ date: HEUTE, day: "Mi", title: "Kraft Ganzkörper", durationMin: 30, watchSport: "strength", sessionTyp: "kraft", slot: null, startTime: null, ...teil });

// ── DER STAND ──────────────────────────────────────────────────────────────

test("der gemeldete Fall: anderer Titel, dieselbe Einheit — ERLEDIGT an der Planzeile", () => {
  const text = heuteUndMorgenGeplant([lauf()], [], ZONE, [akt()]);
  assert.match(text, /HEUTE .*Lockerer Dauerlauf — 50 Min, grundlage → ERLEDIGT \(aufgezeichnet: Morning Run 9\.8 km, 52 Min\)/);
  assert.doesNotMatch(text, /noch keine Aufzeichnung/);
});

test("Renntag: das Einlaufen ist nicht das Rennen, ersetzt es aber auch nicht", () => {
  const rennen = lauf({ title: "Gippingen Stauseelauf 7.53 km", sessionTyp: "wettkampf" });
  const ein = akt({ title: "Einlaufen: Gippingen Stauseelauf", distanceKm: 2.4, durationMin: 14 });
  const vorher = heuteUndMorgenGeplant([rennen], [], ZONE, [ein]);
  assert.match(vorher, /→ noch keine Aufzeichnung davon, erst vom Aufwärmen: Einlaufen: Gippingen Stauseelauf 2\.4 km, 14 Min/);
  assert.doesNotMatch(vorher, /ersetzt|keiner geplanten Einheit/, "sonst fragt er vor dem Start, ob das Rennen ausfaellt");
  const nachher = heuteUndMorgenGeplant([rennen], [], ZONE, [ein, akt({ distanceKm: 7.58, durationMin: 30 })]);
  assert.match(nachher, /→ ERLEDIGT \(aufgezeichnet: .*Morning Run 7\.58 km, 30 Min/);
  assert.doesNotMatch(nachher, /keiner geplanten Einheit/);
  assert.equal(standHeuteZeile({ datum: HEUTE, plan: [rennen], aktivitaeten: [ein] }), null, "gemacht ist noch nichts");
});

test("ohne Uhr, aber als erledigt gemeldet ('mark') — steht als ERLEDIGT da", () => {
  const text = heuteUndMorgenGeplant([lauf({ outcome: "erledigt", outcomeNote: "ohne Uhr gelaufen" })], [], ZONE, []);
  assert.match(text, /Lockerer Dauerlauf .*→ ERLEDIGT laut seiner Rueckmeldung \(ohne Uhr gelaufen\)/);
});

test("als ausgefallen gemeldet — AUSGEFALLEN, nie 'noch keine Aufzeichnung'", () => {
  const text = heuteUndMorgenGeplant([lauf({ outcome: "ausgefallen", outcomeNote: "krank" })], [], ZONE, []);
  assert.match(text, /→ AUSGEFALLEN laut seiner Rueckmeldung \(krank\)/);
  assert.doesNotMatch(text, /noch keine Aufzeichnung/);
});

test("teilweise gemeldet — mit der Aufzeichnung dazu", () => {
  const text = heuteUndMorgenGeplant([lauf({ outcome: "teilweise", outcomeNote: "nach 20 Min abgebrochen" })], [], ZONE, [akt({ durationMin: 21, distanceKm: 3.9 })]);
  assert.match(text, /→ TEILWEISE gemacht laut seiner Rueckmeldung \(nach 20 Min abgebrochen\), aufgezeichnet: Morning Run 3\.9 km, 21 Min/);
});

test("Doppeltag: der Lauf am Morgen ist erledigt, die Kraft am Abend noch nicht", () => {
  const text = heuteUndMorgenGeplant(
    [lauf({ slot: "am" }), kraft({ slot: "pm" })],
    [],
    ZONE,
    [akt({ startedAt: `${HEUTE}T07:10:00.0` })],
  );
  assert.match(text, /Lockerer Dauerlauf[^\n]*→ ERLEDIGT[^\n]* UND Kraft Ganzkörper[^\n]*→ noch keine Aufzeichnung/);
});

test("Doppeltag umgekehrt: die Kraft vom Morgen ist erledigt, der Lauf kommt noch", () => {
  const text = heuteUndMorgenGeplant(
    [lauf({ slot: "pm" }), kraft({ slot: "am" })],
    [],
    ZONE,
    [akt({ title: "Krafttraining", type: "strength_training", distanceKm: 0, durationMin: 32, startedAt: `${HEUTE}T06:40:00.0` })],
  );
  assert.match(text, /Lockerer Dauerlauf[^\n]*→ noch keine Aufzeichnung/);
  assert.match(text, /Kraft Ganzkörper[^\n]*→ ERLEDIGT \(aufgezeichnet: Krafttraining, 32 Min\)/);
});

test("andere Sportart: der Lauf bleibt offen, die Radfahrt steht daneben — mit der Bitte zu fragen", () => {
  const text = heuteUndMorgenGeplant([lauf()], [], ZONE, [akt({ title: "Feierabendrunde", type: "cycling", distanceKm: 31, durationMin: 64 })]);
  assert.match(text, /Lockerer Dauerlauf[^\n]*→ noch keine Aufzeichnung/);
  assert.match(text, /Ausserdem heute aufgezeichnet, keiner geplanten Einheit zugeordnet[^\n]*Feierabendrunde 31 km, 64 Min\./);
  assert.match(text, /frag, statt sie als noch anstehend anzukuendigen/);
});

test("Garmin und Strava derselben Einheit sind EINE Aufzeichnung", () => {
  const text = heuteUndMorgenGeplant([lauf()], [], ZONE, [
    akt({ source: "Garmin", startedAt: `${HEUTE}T07:10:00.0` }),
    akt({ source: "Strava", title: "Morgenlauf", startedAt: `${HEUTE}T07:10:00Z` }),
  ]);
  assert.match(text, /→ ERLEDIGT \(aufgezeichnet: [^)+]*\)/, "keine zweite Aufzeichnung mit '+'");
  assert.doesNotMatch(text, /Ausserdem/);
});

test("morgens, noch nichts gelaufen: 'noch keine Aufzeichnung', kein Zusatzsatz", () => {
  const text = heuteUndMorgenGeplant([lauf()], [], ZONE, []);
  assert.match(text, /Lockerer Dauerlauf[^\n]*→ noch keine Aufzeichnung/);
  assert.doesNotMatch(text, /Ausserdem/);
});

test("ein Stummel unter drei Minuten erfuellt nichts", () => {
  const text = heuteUndMorgenGeplant([lauf()], [], ZONE, [akt({ durationMin: 2, distanceKm: 0.2 })]);
  assert.match(text, /→ noch keine Aufzeichnung/);
  assert.doesNotMatch(text, /ERLEDIGT|Ausserdem/);
});

test("Ruhetag: kein Stand; Training an einem Ruhetag ohne Plan-Einheit gibt keinen Ersatz-Satz", () => {
  const text = heuteUndMorgenGeplant(
    [{ date: HEUTE, day: "Mi", title: "Ruhetag", durationMin: 0, sessionTyp: "ruhe", slot: null, startTime: null }],
    [],
    ZONE,
    [akt()],
  );
  assert.match(text, /HEUTE \(Mi [^)]*\): Ruhetag — 0 Min, ruhe\n/);
  assert.doesNotMatch(text, /→|Ausserdem/);
});

test("MORGEN bekommt nie einen Stand — auch nicht, wenn heute etwas aufgezeichnet ist", () => {
  const text = heuteUndMorgenGeplant([lauf(), { ...lauf(), date: MORGEN, day: "Do", title: "Longrun" }], [], ZONE, [akt()]);
  const morgenZeile = text.split("\n").find((z) => z.startsWith("MORGEN"));
  assert.match(morgenZeile, /Longrun — 50 Min, grundlage$/);
});

test("ohne Aktivitaeten bleibt die Zeile, wie sie war — wer nichts geladen hat, behauptet keinen Stand", () => {
  const text = heuteUndMorgenGeplant([lauf()], [], ZONE);
  assert.match(text, /HEUTE \([^)]*\): Lockerer Dauerlauf — 50 Min, grundlage\n/);
  assert.doesNotMatch(text, /→/);
});

test("tagesStand: unklar bei zwei gleichartigen Einheiten und einer Aufzeichnung ohne Startzeit", () => {
  const stand = tagesStand({
    datum: HEUTE,
    plan: [lauf({ slot: "am", title: "Lauf locker" }), lauf({ slot: "pm", title: "Lauf Intervalle" })],
    aktivitaeten: [akt()],
  });
  assert.deepEqual(stand.einheiten.map((s) => s.status), ["unklar", "unklar"]);
  assert.match(standAnhang(stand.einheiten[0]), /UNKLAR, ob erledigt: Morning Run 9\.8 km, 52 Min — an dem Tag waren 2 Einheiten geplant/);
  assert.equal(ohneZuordnungSatz(stand), "", "die Aufzeichnung ist zugeordnet, nur nicht eindeutig");
});

test("nochTraining: gemacht, gemeldet oder nur noch Dehnen heisst nein; ohne Plan laesst es sich nicht sagen", () => {
  const dehnen = { date: HEUTE, day: "Mi", title: "Stretching", durationMin: 30, watchSport: null, sessionTyp: "z1z2", slot: "pm" };
  const ruhetag = { date: HEUTE, day: "Mi", title: "Ruhetag", durationMin: 0, watchSport: null, sessionTyp: "ruhe", slot: null };
  const noch = (plan, aktivitaeten = []) => nochTraining({ datum: HEUTE, plan, aktivitaeten });
  assert.equal(noch([lauf()]), true);
  assert.equal(noch([lauf()], [akt()]), false);
  assert.equal(noch([lauf(), dehnen], [akt()]), false, "das Dehnen am Abend ist kein Training");
  assert.equal(noch([lauf({ slot: "am" }), kraft({ slot: "pm" })], [akt()]), true, "die Kraft kommt noch");
  assert.equal(noch([lauf({ outcome: "ausgefallen" })]), false);
  assert.equal(noch([ruhetag]), false);
  assert.equal(noch([lauf({ date: MORGEN })], [akt()]), null);
});

test("tagesStand: eine als erledigt gemeldete Einheit beansprucht keine fremde Sportart", () => {
  const stand = tagesStand({
    datum: HEUTE,
    plan: [lauf({ outcome: "erledigt" })],
    aktivitaeten: [akt({ title: "Velo", type: "cycling", distanceKm: 20, durationMin: 45 })],
  });
  assert.equal(stand.einheiten[0].status, "erledigt");
  assert.equal(stand.ohneZuordnung.length, 1);
  assert.match(ohneZuordnungSatz(stand), /Velo 20 km, 45 Min\.$/, "ohne offene Einheit keine Bitte zu fragen");
});

// ── VERDRAHTUNG ────────────────────────────────────────────────────────────

const lies = (pfad) => readFileSync(new URL(pfad, import.meta.url), "utf8");

test("der Coach-Kontext gibt die Einheiten mit (sonst stuende nie ein Stand da)", () => {
  assert.match(lies("../lib/coach.ts"), /heuteUndMorgenGeplant\(plan, roughPlan, profile\.timezone, einheiten\)/);
});

test("der Morgengruss nennt, was heute schon gemacht ist", () => {
  const s = lies("../lib/briefing.ts");
  assert.match(
    s,
    /const standHeute = standHeuteZeile\(\{ datum: engineState\.today, plan: engineState\.plan, aktivitaeten: engineState\.activities \}\);\n\s*if \(standHeute\) zeilen\.push\(standHeute\);/,
  );
});

test("Morgengruss-Zeile: erledigt, gemeldet und ausgefallen stehen da — was noch ansteht und Ruhetage nicht", () => {
  const zeile = standHeuteZeile({
    datum: HEUTE,
    plan: [lauf({ slot: "am" }), kraft({ slot: "pm" }), lauf({ title: "Ruhetag", sessionTyp: "ruhe", watchSport: null, durationMin: 0 }), lauf({ date: MORGEN, title: "Intervalle" })],
    aktivitaeten: [akt({ startedAt: `${HEUTE}T07:10:00.0` })],
  });
  assert.equal(zeile, "Stand heute: Lockerer Dauerlauf → ERLEDIGT (aufgezeichnet: Morning Run 9.8 km, 52 Min) — nicht als noch anstehend ankuendigen");
  assert.equal(
    standHeuteZeile({ datum: HEUTE, plan: [lauf({ outcome: "ausgefallen", outcomeNote: "krank" }), kraft({ outcome: "erledigt" })], aktivitaeten: [] }),
    "Stand heute: Lockerer Dauerlauf → AUSGEFALLEN laut seiner Rueckmeldung (krank) | Kraft Ganzkörper → ERLEDIGT laut seiner Rueckmeldung — nicht als noch anstehend ankuendigen",
  );
  assert.equal(standHeuteZeile({ datum: HEUTE, plan: [lauf()], aktivitaeten: [] }), null, "noch nichts gemacht: keine Zeile");
  assert.equal(standHeuteZeile({ datum: HEUTE, plan: [], aktivitaeten: [akt()] }), null, "ohne Plan sagt die Zeile 'Zuletzt' genug");
});

test("der System-Prompt sagt, wo der Stand steht und was mit einer Meldung ohne Uhr passiert", () => {
  const s = lies("../lib/coach.ts");
  assert.match(s, /steht AUSDRUECKLICH an der Einheit in "PLAN HEUTE UND MORGEN"/);
  assert.match(s, /SAGT ER, ER HABE EINE EINHEIT GEMACHT, die nicht aufgezeichnet ist/);
});

// ── DER IMPORTKREIS coach -> tagesStand -> plan -> coach ──────────────────
//
// plan.ts importiert coach.ts, und coach.ts zieht ueber tagesStand.ts plan.ts
// nach. Harmlos, solange keine Seite die Exporte der anderen beim Laden
// benutzt — in frischen Prozessen beide Reihenfolgen geprueft, dazu die
// Einstiege der Chat- und Hintergrundwege.
const WEB = fileURLToPath(new URL("..", import.meta.url));
for (const modul of ["coach", "plan", "tagesStand", "chatbot", "briefing", "sync"]) {
  test(`laedt in einem frischen Prozess zuerst: lib/${modul}.ts`, () => {
    const r = spawnSync(
      process.execPath,
      ["--experimental-strip-types", "--no-warnings", "--import", "./tests/register.mjs", "-e", `await import("./lib/${modul}.ts"); console.log("geladen")`],
      { cwd: WEB, encoding: "utf8", timeout: 60_000 },
    );
    assert.equal(r.status, 0, r.stderr.slice(0, 2000));
    assert.match(r.stdout, /geladen/);
  });
}
