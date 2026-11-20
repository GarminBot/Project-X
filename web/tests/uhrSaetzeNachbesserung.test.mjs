// Saetze × Wiederholungen auf dem Weg zur Uhr: Bewertung, Nachbesserung, Ersatz.
//
// DER ANLASS (Produktion, nur lesend, 20.11.2026): Noes „HIT — VO2max-
// Kurzintervalle“ vom 19.11. („3 Saetze x 8x 40 s @ 300-320 W mit je 20 s
// locker, 4 Min zwischen den Saetzen“) lag als 3x [EIN Schritt „8x 40 s“ ueber
// 6.4 Min] auf der Uhr; seine Garmin-Runden zeigen dreimal 6:24 am Stueck. Die
// Pruefung selbst steht in tests/uhrStrukturPruefung.test.mjs. Hier geht es um
// das, was sie bewirkt: der Entwurf bekommt den Befund als Korrektur, ein
// richtiger zweiter Entwurf geht auf die Uhr, und bleibt es gefaltet, geht der
// Ersatz statt der falschen Struktur.
//
// Ohne Datenbank und ohne Modell: die Modelle sind Attrappen (dasselbe Muster
// wie tests/uhrNachbesserung.test.mjs, das die lokale Datenbank braucht).

import { test } from "node:test";
import assert from "node:assert/strict";
import { bewerteEntwurf, ensureWatchPlan, mitNachbesserung } from "../lib/watchStepGen.ts";
import { NOE_KURZINTERVALLE_GEFALTET } from "./uhrStrukturFaelle.mjs";

const SCHWELLEN_NOE = { lthrRun: 192, ftpWatts: 223, lthrRide: 187, strydCpWatts: 212 };
const FALL = NOE_KURZINTERVALLE_GEFALTET;
const GEFALTET = FALL.plan.steps;

/** Dieselbe Einheit, richtig: je Satz ein Block mit acht Durchgaengen, dazwischen die Satzpause. */
const RICHTIG = [
  { kind: "single", stepType: "warmup", durationMinutes: 15, description: "Einrollen, locker — 85-95 U/min" },
  ...[1, 2, 3].flatMap((satz) => [
    {
      kind: "repeat",
      iterations: 8,
      description: `Satz ${satz}`,
      steps: [
        { kind: "single", stepType: "interval", durationMinutes: 0.67, description: "40 s @ 300-320 W", target: { type: "power", min: 300, max: 320 } },
        { kind: "single", stepType: "recovery", durationMinutes: 0.33, description: "20 s locker" },
      ],
    },
    ...(satz < 3 ? [{ kind: "single", stepType: "recovery", durationMinutes: 4, description: "4 Min locker zwischen den Sätzen" }] : []),
  ]),
  { kind: "single", stepType: "cooldown", durationMinutes: 10, description: "Ausrollen, locker — 85-95 U/min" },
];

const bewerte = (steps) => bewerteEntwurf({ detail: FALL.detail, sport: "cycling", durationMin: FALL.durationMin, schwellen: SCHWELLEN_NOE }, steps);

function attrappeModell(antworten) {
  const aufrufe = [];
  const aufruf = async (model, korrektur) => {
    aufrufe.push({ model, korrektur });
    return antworten[aufrufe.length - 1];
  };
  return { aufrufe, aufruf };
}
const MODELLE = { guenstig: "z-ai/glm-5.3-flash", stark: "deepseek/deepseek-v4.1-flash-1017" };
const immerZeit = { zeitReicht: () => true, kontext: "test" };

/** Eine Erzeugung, die die Antworten der Reihe nach liefert und mitschreibt, was sie bekam. */
function attrappeErzeugung(antworten) {
  const aufrufe = [];
  const erzeugen = async (params) => {
    aufrufe.push(params);
    return antworten[aufrufe.length - 1];
  };
  return { aufrufe, erzeugen };
}
const ZEILE = { title: FALL.titel, detail: FALL.detail, durationMin: FALL.durationMin, watchEligible: true, watchPlan: FALL.plan };
const bloecke = (plan) => plan.steps.filter((s) => s.kind === "repeat").map((s) => s.iterations);

test("die Bewertung zaehlt die gefalteten Wiederholungen als FEHLER — die richtige Form hoechstens als Vermutung", () => {
  const falsch = bewerte(GEFALTET);
  assert.equal(falsch.form, true);
  assert.ok(falsch.fehler.some((f) => /3 Sätze × 8 Wiederholungen/.test(f)), falsch.fehler.join(" | "));
  const richtig = bewerte(RICHTIG);
  assert.deepEqual(richtig.fehler, [], richtig.fehler.join(" | "));
  // 15 + 3x8 + 2x4 + 10 = 57 von 80 Min: der Text zaehlt weniger auf als die Planzeile.
  assert.ok(richtig.vermutungen.every((v) => /57 Min, geplant sind 80 Min/.test(v)), richtig.vermutungen.join(" | "));
});

test("der zweite Entwurf bekommt den Befund als Korrektur — der richtige wird genommen, ohne dritten Aufruf", async () => {
  const m = attrappeModell([{ ok: true, steps: GEFALTET }, { ok: true, steps: RICHTIG }, { ok: true, steps: GEFALTET }]);
  const r = await mitNachbesserung(MODELLE, m.aufruf, bewerte, immerZeit);
  assert.equal(r.ok, true);
  assert.equal(r.steps, RICHTIG);
  assert.equal(m.aufrufe.length, 2, "die Dauer-Vermutung allein ist keinen dritten Aufruf wert");
  assert.deepEqual(m.aufrufe[0].korrektur, []);
  assert.ok(
    m.aufrufe[1].korrektur.some((k) => /je Satz ein Wiederholungsblock mit 8 Durchgängen/.test(k)),
    m.aufrufe[1].korrektur.join(" | "),
  );
});

test("bleibt es gefaltet, kommt ein dritter Entwurf — und der beste, nicht der letzte, kommt zurueck", async () => {
  const m = attrappeModell([{ ok: true, steps: GEFALTET }, { ok: true, steps: GEFALTET }, { ok: true, steps: RICHTIG }]);
  const r = await mitNachbesserung(MODELLE, m.aufruf, bewerte, immerZeit);
  assert.equal(m.aufrufe.length, 3);
  assert.equal(r.steps, RICHTIG);
});

test("ensureWatchPlan: die gespeicherte gefaltete Struktur wird beim bewussten Push neu gebaut — die richtige geht auf die Uhr", async () => {
  const e = attrappeErzeugung([{ ok: true, steps: RICHTIG }]);
  const r = await ensureWatchPlan(ZEILE, "", undefined, { neuBeiUnvollstaendig: true, schwellen: SCHWELLEN_NOE, erzeugen: e.erzeugen });
  assert.equal(r.ok, true);
  assert.equal(e.aufrufe.length, 1);
  assert.equal(e.aufrufe[0].durationMin, 80, "die geplante Dauer kommt beim Modell an");
  assert.equal(r.erzeugt, true);
  assert.equal(r.watchPlan.vereinfacht, undefined);
  assert.deepEqual(bloecke(r.watchPlan), [8, 8, 8], "je Satz ein Block mit acht Durchgaengen");
});

test("ensureWatchPlan: liefert das Modell wieder die gefaltete Struktur, geht der Ersatz auf die Uhr — nie 6:24 am Stueck", async () => {
  const e = attrappeErzeugung([{ ok: true, steps: GEFALTET }]);
  const r = await ensureWatchPlan(ZEILE, "", undefined, { neuBeiUnvollstaendig: true, schwellen: SCHWELLEN_NOE, erzeugen: e.erzeugen });
  assert.equal(r.ok, true);
  assert.deepEqual(r.watchPlan.steps, [{ kind: "single", stepType: "interval", durationMinutes: 80, description: FALL.titel.slice(0, 60) }]);
  assert.match(r.watchPlan.vereinfacht, /3 Sätze × 8 Wiederholungen/);
  assert.match(r.strukturHinweis, /vereinfacht als ein Block über 80 Min/);
});

test("ensureWatchPlan ohne Neubau-Erlaubnis: der Ersatz statt der gefalteten Struktur, ohne Modellaufruf", async () => {
  const e = attrappeErzeugung([]);
  const r = await ensureWatchPlan(ZEILE, "", undefined, { schwellen: SCHWELLEN_NOE, erzeugen: e.erzeugen });
  assert.equal(e.aufrufe.length, 0);
  assert.ok(r.ok && r.watchPlan.vereinfacht, "die gefaltete Struktur geht nicht mehr auf die Uhr");
  // Der Sammel-Push hat seinen einen Neubau schon gehabt: ebenfalls der Ersatz, ohne Aufruf.
  const schonNachgebaut = { ...ZEILE, watchPlan: { ...FALL.plan, nachgebaut: "2026-11-19" } };
  const r2 = await ensureWatchPlan(schonNachgebaut, "", undefined, { neuBeiUnvollstaendig: "einmal", schwellen: SCHWELLEN_NOE, erzeugen: e.erzeugen });
  assert.equal(e.aufrufe.length, 0);
  assert.ok(r2.ok && r2.watchPlan.vereinfacht);
});
