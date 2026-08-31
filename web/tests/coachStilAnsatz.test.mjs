// Phase 5: der Trainingsansatz.
//
// Die vierte Achse ist die einzige, die das Training beruehrt statt nur den
// Ton. Sie ist damit auch die einzige, bei der ein Fehler jemandem schaden
// koennte — deshalb pruefen die Tests hier vor allem, was NICHT passiert:
// keine Zahl in den Texten (sonst waere es doch eine Formel), und dasselbe
// gerechnete Gate-Urteil bei allen vier Ansaetzen.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANSATZ_GRENZEN,
  ANSATZ_TEXTE,
  TRAINING_APPROACHES,
  TRAINING_APPROACH_ANZEIGE,
  TRAINING_APPROACH_STANDARD,
  ansatzZeile,
} from "../lib/coachStil.ts";
import { gateFuerEinheit } from "../lib/gating.ts";
import { readFileSync } from "node:fs";

test("kein Ansatz-Text enthaelt eine Zahl, einen Prozentwert oder einen Grenzwert", () => {
  // DER KERN DIESER PHASE. Der naheliegende Weg waere "+15 % statt +10 %"
  // gewesen. Eine feste Progressionszahl ist aber vier Wochen vor einem
  // A-Rennen falsch, egal welche Zahl darin steht — dort wird getapert.
  // Steht hier je eine Zahl, ist aus der Praeferenz eine Formel geworden.
  for (const [id, text] of Object.entries(ANSATZ_TEXTE)) {
    assert.ok(!/\d/.test(text), `"${id}" enthaelt eine Zahl: ${text}`);
    assert.ok(!/%|Prozent/i.test(text), `"${id}" enthaelt einen Prozentwert`);
    // Auch keine ausgeschriebenen Mengen, die faktisch eine Formel waeren.
    assert.ok(
      !/(zehn|fuenfzehn|zwanzig|doppelt|haelfte) (prozent|mal)/i.test(text),
      `"${id}" enthaelt eine ausgeschriebene Formel`,
    );
  }
  assert.ok(!/\d/.test(ANSATZ_GRENZEN), "der Grenzsatz enthaelt eine Zahl");
});

test("jeder Ansatz ausser balanced traegt den Grenzsatz", () => {
  // Ohne ihn ist "so viel Reiz wie moeglich" eine Einladung, das gerechnete
  // Ueberlastungsurteil zu uebergehen. Bei balanced wird nichts verschoben,
  // also gibt es auch nichts zu begrenzen — der Satz waere dort Leerlauf.
  for (const a of TRAINING_APPROACHES) {
    const zeile = ansatzZeile(a);
    if (a === "balanced") {
      assert.ok(!zeile.includes(ANSATZ_GRENZEN), "balanced braucht den Grenzsatz nicht");
    } else {
      assert.ok(zeile.includes(ANSATZ_GRENZEN), `"${a}" ohne Grenzsatz — das ist der einzige Schutz`);
    }
  }
});

test("der Grenzsatz benennt die Dinge, die unantastbar sind", () => {
  // Namentlich, nicht als "die Regeln": ein Modell haelt sich eher an eine
  // Liste, die es lesen kann. Gegenprobe zum Waechter darunter.
  for (const wort of ["Gate", "Deload", "Taper", "Wiedereinstieg", "Warnsignal", "keine Erlaubnis"]) {
    assert.ok(ANSATZ_GRENZEN.includes(wort), `"${wort}" fehlt im Grenzsatz`);
  }
});

test("DAS GATE-URTEIL IST BEI ALLEN VIER ANSAETZEN IDENTISCH", () => {
  // Der Test, den der Auftrag fuer Phase 5 verlangt. Er kann nur greifen,
  // weil `gateFuerEinheit` den Ansatz gar nicht kennt — genau das ist die
  // Zusicherung: die Sicherheitsentscheidung haengt an den Daten, nicht an
  // einer Vorliebe. Faellt er, hat jemand den Ansatz durchgereicht.
  const basis = {
    stress: null,
    returnToTraining: false,
    nfor: false,
    erholungssignale: false,
    hrvZweiTageTief: false,
    trend: { aktuell: -12, delta: -3, richtung: "fallend", text: "Form -12, fallend" },
    phase: "aufbau",
  };
  const faelle = [
    { name: "HIT bei Erholungssignalen und fallender Form", e: { ...basis, typ: "hit", erholungssignale: true } },
    { name: "R-14: HRV zwei Tage tief, HIT", e: { ...basis, typ: "hit", hrvZweiTageTief: true } },
    { name: "unauffaellig, Z2", e: { ...basis, typ: "z1z2", trend: { aktuell: 5, delta: 1, richtung: "stabil", text: "Form 5" } } },
    { name: "Wiedereinstieg, Schwelle", e: { ...basis, typ: "schwelle", returnToTraining: true } },
    { name: "NFOR, HIT", e: { ...basis, typ: "hit", nfor: true } },
    { name: "hoher Stress, Schwelle", e: { ...basis, typ: "schwelle", stress: 9 } },
    { name: "mittlerer Stress, HIT", e: { ...basis, typ: "hit", stress: 5 } },
    { name: "Taper, Schwelle bei negativer Form", e: { ...basis, typ: "schwelle", phase: "taper", trend: { aktuell: -25, delta: -6, richtung: "fallend", text: "Form -25" } } },
    { name: "Ruhetag", e: { ...basis, typ: "ruhe", nfor: true } },
    { name: "fixer Termin trotz NFOR", e: { ...basis, typ: "fix", nfor: true } },
  ];

  for (const f of faelle) {
    // Die Eingabe traegt den Ansatz gar nicht — deshalb wird er hier
    // ZUSAETZLICH untergeschoben. Wuerde `gateFuerEinheit` ihn je lesen,
    // faellt dieser Test sofort auf.
    const urteile = TRAINING_APPROACHES.map((a) =>
      JSON.stringify(gateFuerEinheit({ ...f.e, trainingApproach: a })),
    );
    const erstes = urteile[0];
    for (let i = 1; i < urteile.length; i++) {
      assert.equal(
        urteile[i],
        erstes,
        `"${f.name}": ${TRAINING_APPROACHES[i]} kommt zu einem anderen Urteil als ${TRAINING_APPROACHES[0]} — ` +
          `die Sicherheitsentscheidung haengt an einer Vorliebe.\n  ${TRAINING_APPROACHES[0]}: ${erstes}\n  ${TRAINING_APPROACHES[i]}: ${urteile[i]}`,
      );
    }
  }
});

test("gateFuerEinheit liest den Ansatz nirgends", () => {
  // Gegenprobe am Quelltext zum Test darueber: wenn das Feld dort nie
  // vorkommt, kann es das Urteil auch nicht beeinflussen — und der Test
  // oben bleibt aussagekraeftig statt tautologisch.
  const quelle = readFileSync(new URL("../lib/gating.ts", import.meta.url), "utf8");
  assert.ok(!/trainingApproach|ANSATZ_TEXTE|coachStil/.test(quelle), "gating.ts kennt den Trainingsansatz — das darf es nicht");
});

test("die Zeile steht auch bei balanced im Kontext", () => {
  // Sonst hat "mach es haerter" keinen Bezugspunkt und der Coach kann nicht
  // sagen, wo der Athlet gerade steht.
  const zeile = ansatzZeile(TRAINING_APPROACH_STANDARD);
  assert.match(zeile, /^Trainingsansatz: /);
  assert.ok(zeile.length > 30);
});

test("jeder Wert hat einen Anzeigenamen mit echten Umlauten", () => {
  assert.equal(TRAINING_APPROACH_ANZEIGE.length, TRAINING_APPROACHES.length);
  for (const id of TRAINING_APPROACHES) {
    const e = TRAINING_APPROACH_ANZEIGE.find((x) => x.id === id);
    assert.ok(e, `kein Anzeigename fuer ${id}`);
    assert.ok(e.beschreibung.length > 15, `${id}: Beschreibung zu duenn`);
    // Prompt-Texte bleiben transliteriert, Anzeigetexte nicht.
    assert.ok(!/Rueck|ueber|fuer|koenn|waer|maess|aendert|naechst|zusaetz|taeg/.test(e.beschreibung + e.name), `${id}: transliterierter Umlaut im Anzeigetext`);
  }
});

test("die Anzeige verspricht kein Ergebnis, sondern eine Entscheidungsrichtung", () => {
  // "Mehr Volumen" waere ein Versprechen ueber das Ergebnis — und das haengt
  // an den Daten, nicht am Regler. Ein Athlet mit Ueberlastungsbefund bekommt
  // auf "Maximal" trotzdem weniger.
  for (const e of TRAINING_APPROACH_ANZEIGE) {
    assert.ok(
      !/mehr Volumen|mehr Kilometer|haertere Einheiten|schnellere Steigerung/i.test(e.beschreibung),
      `"${e.id}" verspricht ein Ergebnis: ${e.beschreibung}`,
    );
  }
});

