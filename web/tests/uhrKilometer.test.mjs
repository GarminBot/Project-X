// Einheiten in Kilometern stehen in Kilometern auf der Uhr (lib/uhr/kilometer.ts, R-135, 30.12.2026).
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// Aufbau und Kontrolle rechneten in Minuten. «16 km locker, die letzten 4 km zügig» gab 20 km, wenn die geplante Dauer dazu
// passte, aus der zweiten Hälfte von 14 km wurden 35 Minuten, und keine Kontrolle merkte es. In den Tabellen fehlte die Form
// ganz: alle Beispiele nannten Minuten.
//
// ── WAS GEPRÜFT WIRD ─────────────────────────────────────────────────────────
//   1. Vorlagen mit wechselnden Zahlen, der Ablauf dazu ausgerechnet: auf der Uhr steht genau er, oder der Code baut nichts.
//      Und die Kontrolle bemerkt, wenn etwas anderes dasteht.
//   2. Jede bekannte Einheit aus tests/uhrFormenFaelle.mjs, die Minuten als Kilometer geschrieben: gleiche Folge, gleiche
//      Wiederholungen, und jede Strecke aus dem Text an derselben Stelle.
//
// Rein, ohne Datenbank und ohne Modell.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bauePlan } from "../lib/uhr/bauplan.ts";
import { strukturBefunde } from "../lib/uhr/strukturPruefung.ts";
import { kurzform, zweiteLesung } from "./uhrBauplanHilfe.mjs";
import { GEBAUT } from "./uhrFormenFaelle.mjs";

const SCHWELLEN = { ftpWatts: 240, lthrRide: 160, lthrRun: 170, strydCpWatts: 300, thresholdPaceMinPerKm: 4.75 };
/** Minuten je Kilometer, ungefähr: daraus wird die geplante Dauer. */
const JE_KM = { running: 5.5, cycling: 2.2, walking: 11, hiking: 14, rowing: 5, elliptical: 6 };
const deutsch = (n) => String(Math.round(n * 100) / 100).replace(".", ",");
const kinder = (steps) => steps.flatMap((s) => (s.kind === "repeat" ? s.steps.map((k) => [k, s.iterations]) : [[s, 1]]));
const summe = (steps, wert) => kinder(steps).reduce((a, [s, mal]) => a + mal * wert(s), 0);

// ── 1. Vorlagen mit wechselnden Zahlen ──────────────────────────────────────

const teil = (km, stepType = "interval") => ({ kind: "single", stepType, distanceMeters: Math.round(km * 1000) });
const block = (n, ...steps) => ({ kind: "repeat", iterations: n, steps });
const von = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
/** Alle Kombinationen, aber nur jede `takt`-te: so bleibt der Test kurz und trifft trotzdem jede Zahl. */
const alle = (listen, takt = 1) => listen.reduce((a, l) => a.flatMap((x) => l.map((y) => [...x, y])), [[]]).filter((_, i) => i % takt === 0);

/** [Name, Zahlen, Text, Ablauf, Sportart]. Der Ablauf ist aus den Zahlen gerechnet, nicht vom Code übernommen. */
const VORLAGEN = [
  ["die letzten Kilometer", alle([von(8, 24), von(2, 7)], 3).filter(([n, k]) => k < n / 2), ([n, k]) => `${n} km locker, die letzten ${k} km zügig.`, ([n, k]) => [teil(n - k), teil(k)]],
  ["ab Kilometer", alle([von(8, 24), von(5, 18)], 7).filter(([n, k]) => k < n), ([n, k]) => `${n} km locker, ab km ${k} zügig.`, ([n, k]) => [teil(k), teil(n - k)]],
  ["die zweite Hälfte", von(6, 24).map((n) => [n]), ([n]) => `${n} km locker, die zweite Hälfte zügiger.`, ([n]) => [teil(n / 2), teil(n / 2)]],
  ["Negative Split", von(6, 24).map((n) => [n]), ([n]) => `${n} km als Negative Split.`, ([n]) => [teil(n / 2), teil(n / 2)]],
  ["ein Teil nach dem anderen", alle([[1, 2, 3], von(3, 10), [1, 2, 3]], 5), ([a, b, c]) => `${a} km einlaufen, ${b} km an der Schwelle, ${c} km auslaufen.`, ([a, b, c]) => [teil(a, "warmup"), teil(b), teil(c, "cooldown")]],
  ["die Summe davor", alle([[1, 2, 3], von(3, 10), [1, 2, 3]], 5), ([a, b, c]) => `${a + b + c} km: ${a} km einlaufen, ${b} km an der Schwelle, ${c} km auslaufen.`, ([a, b, c]) => [teil(a, "warmup"), teil(b), teil(c, "cooldown")]],
  ["Blöcke mit Trab in Metern", alle([von(3, 8), [1, 1.5, 2, 3], [200, 400, 600, 800]], 5), ([n, k, p]) => `2 km einlaufen, ${n}×${deutsch(k)} km zügig, dazwischen ${p} m Trab, 2 km auslaufen.`, ([n, k, p]) => [teil(2, "warmup"), block(n, teil(k), teil(p / 1000, "recovery")), teil(2, "cooldown")]],
  ["progressiv", alle([von(3, 8), von(2, 6), von(1, 5)], 7), ([a, b, c]) => `${a + b + c} km progressiv: ${a} km locker, ${b} km moderat, ${c} km zügig.`, ([a, b, c]) => [teil(a), teil(b), teil(c)]],
  ["von Kilometer bis Kilometer", alle([von(3, 8), von(2, 6), von(2, 5)], 7), ([a, b, c]) => `${a + b + c} km: km 1–${a} locker, km ${a + 1}–${a + b} moderat, km ${a + b + 1}–${a + b + c} zügig.`, ([a, b, c]) => [teil(a), teil(b), teil(c)]],
  ["hart und locker im Wechsel", alle([von(3, 8), [1, 2], [1, 0.5]], 2), ([n, k, p]) => `${deutsch(n * (k + p))} km Fahrtspiel: ${n}×(${k} km zügig, ${deutsch(p)} km locker).`, ([n, k, p]) => [block(n, teil(k), teil(p, "recovery"))]],
];

const nurMetern = (steps) => steps.map((s) => (s.kind === "repeat" ? `${s.iterations}x(${s.steps.map((k) => `${k.stepType[0]}${k.distanceMeters ?? `${k.durationMinutes} Min`}`).join(" ")})` : `${s.stepType[0]}${s.distanceMeters ?? `${s.durationMinutes} Min`}`)).join(" | ");
/** Nach der letzten Wiederholung darf die Pause fehlen. */
const ohneLetztePause = (steps) => steps.flatMap((s) => (s.kind === "repeat" && s.steps.at(-1).stepType === "recovery" ? [{ ...s, iterations: s.iterations - 1 }, s.steps[0]] : [s]));

for (const [name, zahlen, text, soll, sport = "running"] of VORLAGEN) {
  test(`Kilometer, ${name}: genau so auf der Uhr, oder gar nicht`, () => {
    let gebaut = 0;
    for (const z of zahlen) {
      const [detail, ablauf] = [text(z), soll(z)];
      const durationMin = Math.round(summe(ablauf, (s) => (s.distanceMeters / 1000) * JE_KM[sport]));
      const b = bauePlan({ title: "Lauf", detail, sport, durationMin, schwellen: SCHWELLEN });
      if (!b.ok) continue;
      gebaut++;
      assert.ok([ablauf, ohneLetztePause(ablauf)].some((x) => nurMetern(x) === nurMetern(b.steps)), `[${durationMin}] ${detail}\n  soll ${nurMetern(ablauf)}\n  ist  ${kurzform(b.steps)}`);
      assert.deepEqual(zweiteLesung({ detail, sport, durationMin, steps: b.steps, schwellen: SCHWELLEN }), [], `Fehlalarm: ${detail}`);
      // Dieselbe Einheit, absichtlich falsch: ein Kilometer zu viel, Minuten statt Kilometer, der letzte Teil fehlt oder doppelt.
      const letzte = b.steps.length - 1;
      const tausche = (i, neu) => b.steps.flatMap((s, k) => (k === i ? neu(s) : [s]));
      const inMinuten = (s) => (s.kind === "repeat" ? { ...s, steps: s.steps.map(inMinuten) } : s.distanceMeters >= 1000 ? { ...s, distanceMeters: undefined, durationMinutes: s.distanceMeters / 1000 } : s);
      const laenger = (s) => (s.kind === "repeat" ? { ...s, steps: s.steps.map((k, i) => (i ? k : { ...k, distanceMeters: k.distanceMeters + 1000 })) } : { ...s, distanceMeters: s.distanceMeters + 1000 });
      for (const [was, falsch] of [
        ["ein Kilometer zu viel", tausche(letzte, (s) => [laenger(s)])],
        ["Minuten statt Kilometer", b.steps.map(inMinuten)],
        ["der letzte Teil fehlt", letzte ? tausche(letzte, () => []) : null],
        ["das Ganze davor", [teil(summe(ablauf, (s) => s.distanceMeters) / 1000), ...b.steps]],
      ]) {
        if (falsch) assert.notDeepEqual(strukturBefunde({ sport, steps: falsch, quelle: "code" }, { detail, durationMin, schwellen: SCHWELLEN }), [], `Nicht bemerkt, ${was}: [${durationMin}] ${detail}\n  ${kurzform(falsch)}`);
      }
    }
    // Ein Code, der nichts baut, macht auch nichts falsch: das zählt nicht als bestanden.
    assert.ok(gebaut >= zahlen.length * 0.9, `${gebaut} von ${zahlen.length} gebaut`);
  });
}

// ── 2. Jede bekannte Einheit, in Kilometern geschrieben ─────────────────────

const ZAHL = String.raw`\d+(?:[.,]\d+)?`;
const MIN = String.raw`Min(?:uten?|\.)?(?![a-zäöü])(?!\s*\/)`;
const alsKm = (min) => deutsch(Number(min.replace(",", ".")) / 10);
/** «15 Min einlaufen, 3×10 Min zügig» → «1,5 km einlaufen, 3×1 km zügig». */
const inKm = (t) =>
  t
    .replace(new RegExp(String.raw`(?<![\d.,:/])(${ZAHL})(\s*(?:–|-|bis)\s*)(${ZAHL})\s*${MIN}`, "g"), (_, a, bis, b) => `${alsKm(a)}${bis}${alsKm(b)} km`)
    .replace(new RegExp(String.raw`(?<![\d.,:/–-])(${ZAHL})\s*${MIN}`, "g"), (_, a) => `${alsKm(a)} km`)
    .replace(/(?<![a-zäöü])Minute\s+(\d+)/g, (_, a) => `km ${alsKm(a)}`);
/** Schritt für Schritt, ohne die Pause direkt vor dem Auslaufen: die darf fehlen. */
const entrollt = (steps) => {
  const l = steps.flatMap((s) => (s.kind === "repeat" ? Array.from({ length: s.iterations }, () => s.steps).flat() : [s]));
  return l.filter((s, i) => !(["recovery", "rest"].includes(s.stepType) && (i === l.length - 1 || l[i + 1].stepType === "cooldown")));
};
const meter = (s) => s.distanceMeters ?? Math.round(s.durationMinutes * 100);

test("Dieselbe Einheit, in Kilometern statt Minuten: derselbe Ablauf, oder keiner, oder die Kontrolle bemerkt es", (t) => {
  const zaehler = { gleich: 0, keiner: 0, bemerkt: 0 };
  const still = [];
  for (const [title, text, sport, dauer, , mehr] of Object.values(GEBAUT).flat()) {
    const detail = inKm(text);
    if (!JE_KM[sport] || detail === text) continue;
    const vorlage = bauePlan({ title, detail: text, sport, durationMin: dauer, schwellen: SCHWELLEN, ...mehr });
    if (!vorlage.ok) continue;
    const genannt = [...detail.matchAll(/(\d+(?:,\d+)?)(?:\s*(?:–|-|bis)\s*(\d+(?:,\d+)?))?\s*km(?![/a-zäöü])/g)].flatMap((m) => [m[1], m[2]].filter(Boolean).map((x) => Math.round(Number(x.replace(",", ".")) * 1000)));
    // Was der Text nicht als Strecke nennt (eine Pause von 90 s), bleibt eine Zeit.
    const minuten = (s) => (s.distanceMeters == null && !genannt.includes(meter(s)) ? s.durationMinutes : (meter(s) / 1000) * JE_KM[sport]);
    const durationMin = Math.round(summe(vorlage.steps, minuten));
    const b = bauePlan({ title: inKm(title), detail, sport, durationMin, schwellen: SCHWELLEN });
    if (!b.ok) {
      zaehler.keiner++;
      continue;
    }
    const [x, y] = [vorlage.steps, b.steps].map(entrollt);
    const gleich = x.length === y.length && x.every((s, i) => s.stepType === y[i].stepType && (y[i].distanceMeters == null || !genannt.includes(meter(s)) || !genannt.includes(y[i].distanceMeters) || meter(s) === y[i].distanceMeters));
    if (gleich) zaehler.gleich++;
    else if (strukturBefunde({ sport, steps: b.steps, quelle: "code" }, { detail, durationMin }).length) zaehler.bemerkt++;
    else still.push(`[${durationMin}] ${detail}\n     Min ${kurzform(vorlage.steps)}\n     km  ${kurzform(b.steps)}`);
  }
  t.diagnostic(`${JSON.stringify(zaehler)}, unbemerkt ${still.length}`);
  // Gemessen am 30.12.2026: 12, alle einzeln gelesen und richtig. Bei «8–10 Min» nimmt jede Fassung ein anderes Ende der
  // Spanne, und «die letzten 200 m» jeder Wiederholung werden ein eigener Schritt. Die Zahl darf nur kleiner werden.
  assert.ok(still.length <= 12, `${still.length} unbemerkt\n${still.join("\n")}`);
  assert.ok(zaehler.gleich > 500, JSON.stringify(zaehler));
});
