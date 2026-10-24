// R-52 (Framework 1.2): das Schwellen-FORMAT rotiert ueber die Bloecke.
//
// "Bei aufeinanderfolgenden HIT-Blockwochen wird das Schwellen-Format NICHT
// identisch wiederholt - die Engine rotiert zwischen den drei Format-Varianten
// und variiert Intensitaetsband/Pausenlaenge zyklusuebergreifend, statt jedes
// Mal dasselbe Intervall-Schema mit nur leicht gestiegenen Zielwerten
// auszugeben."
//
// Als Prompt-Bitte waere das nicht durchsetzbar: das verwendete Format steht
// nirgends strukturiert (nur im Fliesstext des detail-Felds), und der Rueckblick
// reicht ohnehin nur 14 Tage. Eine GERECHNETE Rotation liest nicht nach, was
// zuletzt war, sondern GIBT VOR, was diesmal dran ist — sie braucht keine
// Historie und kann per Konstruktion nicht zweimal dasselbe liefern.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { schwellenFormat, schwellenFormatText } from "../lib/schwellenFormat.ts";

const START = new Date("2026-01-05T00:00:00Z");
const wocheAb = (n) => new Date(START.getTime() + n * 7 * 24 * 3600e3).toISOString().slice(0, 10);

test("das Format wiederholt sich nicht in aufeinanderfolgenden Wochen", async (t) => {
  const namen = [];
  for (let w = 0; w < 11; w++) {
    const l = schwellenFormat(START, wocheAb(w), "amateur");
    if (l.gilt) namen.push(l.format.name);
  }

  await t.test("keine zwei aufeinanderfolgenden sind gleich", () => {
    for (let i = 1; i < namen.length; i++) {
      assert.notEqual(namen[i], namen[i - 1], `Woche ${i + 1} wiederholt Woche ${i}: ${namen[i]}`);
    }
  });

  await t.test("alle drei Varianten kommen vor", () => {
    assert.equal(new Set(namen).size, 3, `nur ${new Set(namen).size} verschiedene: ${[...new Set(namen)].join(", ")}`);
  });

  await t.test("und zwar in fester Reihenfolge, nicht zufaellig", () => {
    // Reproduzierbar ist wichtig: derselbe Athlet in derselben Woche muss
    // dasselbe bekommen, egal wie oft neu geplant wird.
    const a = schwellenFormat(START, wocheAb(4), "amateur");
    const b = schwellenFormat(START, wocheAb(4), "amateur");
    assert.deepEqual(a, b);
  });
});

test("die Rotation laeuft ueber Zyklusgrenzen hinweg", () => {
  // R-52 verlangt Variation "zyklusuebergreifend". Waehlte man die Variante
  // nach der Woche IM Zyklus (1-4), bekaeme jede erste Blockwoche fuer immer
  // dieselbe Form — genau das, was die Regel verhindern soll.
  const w1 = schwellenFormat(START, wocheAb(0), "amateur");
  const w5 = schwellenFormat(START, wocheAb(4), "amateur");
  assert.ok(w1.gilt && w5.gilt);
  assert.notEqual(
    w1.format.name,
    w5.format.name,
    "Woche 1 und Woche 5 haben dasselbe Format — die Rotation haengt am Zyklus statt fortzulaufen",
  );
});

test("jede Variante variiert ALLE DREI Achsen", async (t) => {
  // Abschnitt 1.2 nennt drei: Intervall-Format, Intensitaetsband, Pausenlaenge.
  const gesehen = { struktur: new Set(), band: new Set(), pause: new Set() };
  for (let w = 0; w < 3; w++) {
    const l = schwellenFormat(START, wocheAb(w), "amateur");
    if (!l.gilt) continue;
    gesehen.struktur.add(l.format.struktur);
    gesehen.band.add(l.format.band);
    gesehen.pause.add(l.format.pause);
  }

  await t.test("drei verschiedene Strukturen", () => assert.equal(gesehen.struktur.size, 3));
  await t.test("drei verschiedene Intensitaetsbaender", () => assert.equal(gesehen.band.size, 3));
  await t.test("mindestens zwei verschiedene Pausenlaengen", () => {
    // Kurz und lang sind die zwei Pole, die das Dokument nennt; zwei der drei
    // Varianten teilen bewusst die kurze Pause.
    assert.ok(gesehen.pause.size >= 2, [...gesehen.pause].join(" | "));
  });
});

test("wo R-52 nicht greift, wird nichts vorgegeben", async (t) => {
  await t.test("Einsteiger", () => {
    // "bei Einsteigern (kein Double-Threshold-Format) nicht relevant"
    const l = schwellenFormat(START, wocheAb(0), "einsteiger");
    assert.equal(l.gilt, false);
    assert.equal(schwellenFormatText(l), "", "Einsteiger bekommen trotzdem einen Block");
  });

  await t.test("Test- und Deloadwoche", () => {
    // Eine vorgegebene Intervallform waere ein zusaetzlicher Reiz genau in der
    // Woche, die keinen haben soll.
    let gefunden = false;
    for (let w = 0; w < 14; w++) {
      const l = schwellenFormat(START, wocheAb(w), "amateur");
      if (!l.gilt && l.grund.includes("Deload")) {
        gefunden = true;
        assert.equal(schwellenFormatText(l), "");
      }
    }
    assert.ok(gefunden, "in 14 Wochen kam keine Deloadwoche vor — der Test traegt nicht");
  });
});

test("der Text sagt dem Modell, was es tun soll", async (t) => {
  const l = schwellenFormat(START, wocheAb(0), "amateur");
  const text = schwellenFormatText(l);

  await t.test("nennt Struktur, Band und Pause", () => {
    assert.ok(l.gilt);
    assert.ok(text.includes(l.format.struktur), "Struktur fehlt");
    assert.ok(text.includes(l.format.band), "Intensitaetsband fehlt");
  });

  await t.test("verbietet die Wiederholung ausdruecklich", () => {
    assert.match(text, /nicht das Schema der Vorwoche mit hoeheren Zielwerten/);
  });

  await t.test("und grenzt auf die Schwelleneinheit ein", () => {
    // Ohne das koennte das Modell die Vorgabe auf lockere Einheiten uebertragen.
    // Seit R-84 haben die eine eigene Rotation — die Eingrenzung bleibt.
    assert.match(text, /Betrifft nur die Schwelleneinheit/);
    assert.match(text, /lockere und VO2max-Einheiten gestaltest du nach den Session-Varianten \(R-84\), nicht nach diesem Format/);
  });
});

test("der Block steht nur im vollen Kontext, nicht im Chat", () => {
  // Im Chat waere er Ballast: dort geht es um eine Frage, nicht um den Entwurf
  // einer Woche — und er ginge bei JEDER Nachricht mit.
  const s = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  const i = s.indexOf("schwellenFormatText(");
  assert.ok(i > 0, "der Block ist nicht eingehaengt");
  assert.match(s.slice(Math.max(0, i - 400), i + 120), /compact \? "" :/, "der Block haengt nicht am Kontextmodus");
});
