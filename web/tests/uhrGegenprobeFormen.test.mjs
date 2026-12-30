// Merkt die Kontrolle, wenn auf der Uhr etwas anderes stünde als im Plan (lib/uhr/gegenprobe*.ts, R-135, 30.12.2026)?
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// Eine Kontrolle, die nie anschlaegt, sieht aus wie eine, die nichts zu beanstanden hat. Darum wird sie hier selbst
// geprueft, auf zwei Wegen:
//
//  1. Beispiele: je Text die richtigen und die falschen Ablaeufe (tests/uhrGegenprobeFaelle.mjs). Die richtigen gehen
//     durch, jeder falsche faellt auf.
//  2. Verfaelschungen: jede richtig gebaute Einheit aus tests/uhrFormenFaelle.mjs wird absichtlich kaputt gemacht (eine
//     Wiederholung zu viel, die Pause als Belastung, der Block am Anfang …) und laeuft durch denselben Pruefweg wie der
//     Entwurf eines Modells. Was ohne Befund durchginge, stuende falsch auf der Uhr.
//
// Beide Richtungen zaehlen gleich viel: ein Fehlalarm verwirft auch die richtige Schrittfolge, und auf der Uhr steht
// dann nur noch ein Block ueber die ganze Dauer. Rein, ohne Datenbank und ohne Modell.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gegenprobe } from "../lib/uhr/gegenprobe.ts";
import { geschaetzteMinuten } from "../lib/uhr/strukturPruefung.ts";
import { bewerteEntwurf } from "../lib/watchStepGen.ts";
import { ausKurzform, kurzform } from "./uhrBauplanHilfe.mjs";
import { GEBAUT } from "./uhrFormenFaelle.mjs";
import { FAELLE } from "./uhrGegenprobeFaelle.mjs";

const SCHWELLEN = { ftpWatts: 240, lthrRide: 160, lthrRun: 170, strydCpWatts: 300, thresholdPaceMinPerKm: 4.75 };
function befunde(sport, text, geplant, steps) {
  const p = gegenprobe(text, steps, { durationMin: geplant, gesamtMin: geschaetzteMinuten({ sport, steps }), sport });
  return ["fehlt", "offen", "erfunden", "verschoben"].flatMap((art) => p[art].map((x) => `${art}: ${x}`));
}

for (const [sport, text, fassungen] of FAELLE) {
  test(`Richtig geht durch, falsch fällt auf: ${text.slice(0, 120)}`, () => {
    for (const [urteil, geplant, ablauf] of fassungen) {
      const steps = ausKurzform(ablauf);
      assert.equal(kurzform(steps), ablauf, "Die Kurzform liest sich nicht zurück");
      const gefunden = befunde(sport, text, geplant, steps);
      if (urteil === "richtig") assert.deepEqual(gefunden, [], `Fehlalarm bei [${geplant}] ${ablauf}`);
      else assert.ok(gefunden.length > 0, `Nicht bemerkt: [${geplant}] ${ablauf}`);
    }
  });
}

// ── Verfaelschungen ─────────────────────────────────────────────────────────

const mitStep = (s, i, neu) => s.map((y, j) => (j === i ? neu : y));
const mitKind = (s, i, n, neu) => mitStep(s, i, { ...s[i], steps: s[i].steps.map((z, m) => (m === n ? neu(z) : z)) });
const jeBlock = (f) => (s) => s.flatMap((x, i) => (x.kind === "repeat" ? f(s, x, i) : []));
const jeKind = (gilt, neu) => jeBlock((s, x, i) => x.steps.flatMap((k, n) => (gilt(k) ? [mitKind(s, i, n, neu)] : [])));
const vorDemAuslaufen = (s, dazu) => {
  const i = s.findIndex((x) => x.kind !== "repeat" && x.stepType === "cooldown");
  const n = i < 0 ? s.length : i;
  return [...s.slice(0, n), dazu, ...s.slice(n)];
};
const erholung = (k) => k.stepType !== "interval";
/** «30 Min locker, darin 4×2 Min zügig»: davor und dahinter dasselbe. Wo darin die Blöcke liegen, sagt der Text nicht. */
const mittendrin = (s, i) => s[i].kind === "repeat" && [s[i - 1], s[i + 1]].every((x) => x && x.kind !== "repeat" && x.stepType === "interval") && s[i - 1].description === s[i + 1].description;
const einzeln = (stepType, durationMinutes, description) => ({ kind: "single", stepType, durationMinutes, ...(description ? { description } : {}) });

/**
 * Je Art: wie man eine Einheit so verfaelscht, und welcher Anteil davon hoechstens durchgehen darf. Die Grenzen sind am
 * 30.12.2026 gemessen (650 Einheiten) und leicht aufgerundet; sie duerfen nur strenger werden. Was bleibt, kann der Text selbst nicht sagen: bei «mit 3
 * Steigerungen» nennt er keine Pause, also ist auch die doppelte nicht falsch.
 */
const ARTEN = {
  "eine Wiederholung mehr": [0.01, jeBlock((s, x, i) => [mitStep(s, i, { ...x, iterations: x.iterations + 1 })])],
  "eine Wiederholung weniger": [0.01, jeBlock((s, x, i) => (x.iterations > 2 ? [mitStep(s, i, { ...x, iterations: x.iterations - 1 })] : []))],
  "ein Block fehlt": [0, jeBlock((s, x, i) => [s.filter((_, j) => j !== i)])],
  "ein einzelner Teil fehlt": [0.02, (s) => s.flatMap((x, i) => (x.kind !== "repeat" && x.stepType === "interval" ? [s.filter((_, j) => j !== i)] : []))],
  "alles als ein Block": [0, (s, dauer) => (s.some((x) => x.kind === "repeat") ? [[einzeln("interval", dauer ?? 50)]] : [])],
  "die Belastung anderthalbmal so lang": [0.02, jeKind((k) => !erholung(k), (z) => (z.distanceMeters ? { ...z, distanceMeters: z.distanceMeters * 1.5 } : { ...z, durationMinutes: z.durationMinutes * 1.5 }))],
  "die Pause doppelt so lang": [0.15, jeKind((k) => erholung(k) && k.durationMinutes, (z) => ({ ...z, durationMinutes: z.durationMinutes * 2 }))],
  "die Pause fehlt": [0.01, jeBlock((s, x, i) => (x.steps.some(erholung) && x.steps.some((k) => !erholung(k)) ? [mitStep(s, i, { ...x, steps: x.steps.filter((k) => !erholung(k)) })] : []))],
  "die Pause als Belastung": [0.07, jeKind(erholung, (z) => ({ ...z, stepType: "interval", description: "Zügig" }))],
  "die Belastung als Pause": [0.04, jeKind((k) => !erholung(k) && !/locker/i.test(k.description ?? ""), (z) => ({ ...z, stepType: "recovery", description: "Locker" }))],
  "ein Block, den niemand nennt": [0.01, (s) => (s.some((x) => x.kind === "repeat") ? [vorDemAuslaufen(s, { kind: "repeat", iterations: 4, steps: [einzeln("interval", 1.25, "Hart"), einzeln("recovery", 1.25)] })] : [])],
  "derselbe Block zweimal": [0.01, jeBlock((s, x, i) => [[...s.slice(0, i + 1), x, ...s.slice(i + 1)]])],
  // Ab fünf Minuten: wer «Zügig» liest, läuft den ganzen Teil zügig. Bemerkt wird es, wo der Text diesen Teil mit seiner
  // Zahl nennt. Was nur als Rest übrig bleibt, benennt allein der Erbauer; seine Namen hält uhrBauplanFormen.test.mjs fest.
  "ein lockerer Teil heisst «Zügig»": [0.45, (s) => s.flatMap((x, i) => (x.kind !== "repeat" && x.stepType === "interval" && x.durationMinutes >= 5 && /^Locker$/.test(x.description ?? "") ? [mitStep(s, i, { ...x, description: "Zügig" })] : []))],
  "ein harter Teil, den niemand nennt": [0.05, (s) => [vorDemAuslaufen(s, einzeln("interval", 11, "Zügig"))]],
  "zwei Nachbarn vertauscht": [0.12, (s) => s.flatMap((x, i) => (i > 0 && !mittendrin(s, i) && !mittendrin(s, i - 1) && (x.kind === "repeat" || s[i - 1].kind === "repeat") && x.stepType !== "cooldown" && s[i - 1].stepType !== "warmup" ? [[...s.slice(0, i - 1), x, s[i - 1], ...s.slice(i + 1)]] : []))],
  "der Block vor dem Einlaufen": [0.02, jeBlock((s, x, i) => (i > 0 && x.iterations * x.steps.reduce((a, k) => a + (k.durationMinutes ?? 2), 0) >= 6 ? [[x, ...s.filter((_, j) => j !== i)]] : []))],
};

const EINHEITEN = Object.values(GEBAUT).flat().map(([, detail, sport, dauer, ablauf]) => ({ detail, sport, dauer, steps: ausKurzform(ablauf) }));
const bewerte = ({ detail, sport, dauer }, steps) => bewerteEntwurf({ detail, sport, durationMin: dauer, schwellen: SCHWELLEN }, steps);

test("Ein Modell, das alles richtig macht, bekommt nie einen Fehler gemeldet", () => {
  const alarm = EINHEITEN.flatMap((e) => bewerte(e, e.steps).fehler.map((f) => `[${e.dauer}] ${e.detail}\n${kurzform(e.steps)}\n${f}`));
  assert.deepEqual(alarm, []);
});

for (const [art, [grenze, faelsche]] of Object.entries(ARTEN)) {
  test(`Absichtlich falsch, fällt auf: ${art}`, () => {
    let zahl = 0;
    const durch = [];
    for (const e of EINHEITEN) {
      for (const steps of faelsche(e.steps, e.dauer)) {
        zahl++;
        const b = bewerte(e, steps);
        if (b.form && !b.fehler.length && !b.vermutungen.length) durch.push(`[${e.dauer}] ${e.detail}\n    ${kurzform(steps)}`);
      }
    }
    assert.ok(zahl > 100, `Nur ${zahl} Fälle: dann sagt der Anteil nichts`);
    assert.ok(durch.length <= Math.ceil(zahl * grenze), `${durch.length} von ${zahl} gingen durch, erlaubt sind ${Math.ceil(zahl * grenze)}:\n${durch.slice(0, 12).join("\n")}`);
  });
}
