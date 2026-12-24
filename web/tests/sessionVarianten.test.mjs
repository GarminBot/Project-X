// R-84 — Session-Varianten-Bibliothek Rad/Lauf (Abschnitt 4.2):
// lib/sessionVarianten.ts, Check 11 in lib/planSanity.ts, Verdrahtung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { frameworkSection } from "../lib/frameworkDoc.ts";
import { pruefePlan } from "../lib/planSanity.ts";
import {
  LIT_VARIANTEN,
  VO2MAX_VARIANTEN,
  tagNummer,
  litAuswahl,
  litVarianteAm,
  litVarianteAus,
  sessionVariantenBlock,
  vo2maxAuswahl,
  vo2maxVarianteAm,
  vo2maxVarianteAus,
} from "../lib/sessionVarianten.ts";

// Das Dokument setzt Gedankenstrich und Malzeichen, der Code Bindestrich und x.
const strich = (s) => s.replace(/[–—]/g, "-").replace(/×/g, "x");
const plus = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

// ── Bibliothek gegen das Dokument ──────────────────────────────────────────

test("die Bibliothek traegt die Zahlen der Tabelle aus 4.2", () => {
  const vier = strich(frameworkSection(4)?.inhalt ?? "");
  const tabelle = vier.slice(vier.indexOf("### 4.2"), vier.indexOf("### Radsport"));
  assert.ok(tabelle.length > 1000, "4.2 nicht gefunden — sonst prueft der Rest nichts");
  // Je Variante die Zahl, die sie ausmacht — steht sie im Code, aber nicht im
  // Dokument (oder umgekehrt), ist eins von beiden auseinandergelaufen.
  for (const [id, zahl] of [
    ["V2", "95-105 U/min"],
    ["V2", "170-180 Schritte"],
    ["V3", "4-6x15-20s"],
    ["V3", "4-6 Steigerungsl"],
    ["a", "4-5x4-5min"],
    ["b", "13x30s/15s"],
    ["c", "3x30s-Surges"],
    ["d", "6-10x2-3min"],
  ]) {
    const v = [...LIT_VARIANTEN, ...VO2MAX_VARIANTEN].find((x) => x.id === id);
    const code = strich(JSON.stringify(v)).replace(/\s+/g, "");
    assert.ok(tabelle.replace(/\s+/g, "").includes(zahl.replace(/\s+/g, "")), `${zahl} fehlt in 4.2`);
    // "170-180 Schritte/min" steht im Code dekliniert ("mit 170-180 Schritten/min").
    assert.ok(code.includes(zahl.replace(/\s+/g, "").replace("Schritte", "Schritten")), `${id}: ${zahl} fehlt im Code`);
  }
  assert.deepEqual(LIT_VARIANTEN.map((v) => v.id), ["V1", "V2", "V3", "V4", "V5"]);
  assert.deepEqual(VO2MAX_VARIANTEN.map((v) => v.id), ["a", "b", "c", "d"]);
});

test("Auswahl: Einsteiger V1-V3 und (a)/(d), Masters (b)/(c), sonst alle", () => {
  assert.deepEqual(litAuswahl("einsteiger").map((v) => v.id), ["V1", "V2", "V3"]);
  assert.deepEqual(litAuswahl("amateur").map((v) => v.id), ["V1", "V2", "V3", "V4", "V5"]);
  assert.deepEqual(vo2maxAuswahl("einsteiger", false).map((v) => v.id), ["a", "d"]);
  // Ein Einsteiger ab 45 bleibt bei (a)/(d) — die VO2max-Pflicht gilt fuer ihn nicht.
  assert.deepEqual(vo2maxAuswahl("einsteiger", true).map((v) => v.id), ["a", "d"]);
  assert.deepEqual(vo2maxAuswahl("elite", true).map((v) => v.id), ["b", "c"]);
  assert.deepEqual(vo2maxAuswahl("amateur", false).map((v) => v.id), ["a", "b", "c", "d"]);
});

// ── Rotation ───────────────────────────────────────────────────────────────

const FAELLE = [
  ["amateur", false],
  ["elite", true],
  ["einsteiger", false],
  ["einsteiger", true],
];

test("derselbe Slot (Wochentag) bekommt nie zweimal hintereinander dieselbe Variante", () => {
  for (const [level, masters] of FAELLE) {
    for (let i = 0; i < 7 * 60; i++) {
      const d = plus("2026-10-26", i);
      const n = plus(d, 7);
      assert.notEqual(litVarianteAm(d, level).id, litVarianteAm(n, level).id, `${level} LIT ${d}`);
      assert.notEqual(vo2maxVarianteAm(d, level, masters).id, vo2maxVarianteAm(n, level, masters).id, `${level}/${masters} VO2max ${d}`);
    }
  }
});

test("zwei Tage in Folge nie dieselbe Variante — auch nicht Sonntag auf Montag", () => {
  // Die erste Fassung rechnete Woche + Wochentag: bei fuenf LIT-Varianten
  // bekamen Sonntag und der folgende Montag so IMMER dieselbe.
  for (const [level, masters] of FAELLE) {
    for (let i = 0; i < 7 * 20; i++) {
      const d = plus("2026-10-26", i);
      const morgen = plus(d, 1);
      assert.notEqual(litVarianteAm(d, level).id, litVarianteAm(morgen, level).id, `${level} LIT ${d}`);
      assert.notEqual(vo2maxVarianteAm(d, level, masters).id, vo2maxVarianteAm(morgen, level, masters).id, `${level}/${masters} VO2max ${d}`);
    }
  }
});

test("die Rotation erreicht jede erlaubte Variante, in jedem Slot — und nur die erlaubten", () => {
  for (const [level, masters] of FAELLE) {
    for (let tag = 0; tag < 7; tag++) {
      const lit = new Set();
      const vo2 = new Set();
      for (let w = 0; w < 10; w++) {
        const d = plus("2026-10-26", w * 7 + tag);
        lit.add(litVarianteAm(d, level).id);
        vo2.add(vo2maxVarianteAm(d, level, masters).id);
      }
      assert.deepEqual([...lit].sort(), litAuswahl(level).map((v) => v.id).sort(), `${level} Tag ${tag}`);
      assert.deepEqual([...vo2].sort(), vo2maxAuswahl(level, masters).map((v) => v.id).sort(), `${level}/${masters} Tag ${tag}`);
    }
  }
});

test("die Tageszaehlung ist stetig, ueber Jahreswechsel, Zeitumstellung und vor dem Nullpunkt", () => {
  assert.equal(tagNummer("2027-01-01") - tagNummer("2026-12-31"), 1);
  // Zeitumstellung (25.10.2026): Mitternacht UTC verschiebt sich nicht.
  assert.equal(tagNummer("2026-10-26") - tagNummer("2026-10-25"), 1);
  assert.equal(tagNummer("2026-03-30") - tagNummer("2026-03-29"), 1);
  assert.equal(tagNummer("2026-01-04") - tagNummer("2026-01-03"), 1);
  assert.equal(tagNummer("2026-01-05"), 0);
});

// ── Block ──────────────────────────────────────────────────────────────────

test("der Block nennt je Datum die Variante, und was sie ist", () => {
  const block = sessionVariantenBlock({ heute: "2026-10-26", level: "amateur", masters: false });
  assert.match(block, /^## Session-Varianten Rad\/Lauf \(R-84, 4\.2\)/);
  for (let i = 0; i < 14; i++) {
    const d = plus("2026-10-26", i);
    const tag = `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
    assert.ok(block.includes(`${tag} ${litVarianteAm(d, "amateur").name}`), `LIT ${d} fehlt`);
    assert.ok(block.includes(`${tag} ${vo2maxVarianteAm(d, "amateur", false).name}`), `VO2max ${d} fehlt`);
  }
  for (const v of [...LIT_VARIANTEN, ...VO2MAX_VARIANTEN]) assert.ok(block.includes(`- ${v.name}:`), `${v.name} ohne Beschreibung`);
  assert.match(block, /Wochenskelett, Slot-Zweck und Zonenbudget bleiben/);
  assert.match(block, /warum diese Form heute dran ist — nie ein Kuerzel/);
  // Kein Kuerzel als Name: der Athlet liest den Namen.
  assert.doesNotMatch(block, /\bV[1-5]\b/);
});

test("Masters- und Einsteiger-Block nennen nur, was sie duerfen", () => {
  const masters = sessionVariantenBlock({ heute: "2026-10-26", level: "amateur", masters: true });
  assert.match(masters, /zaehlen als der Pflicht-VO2max-Reiz ab 45 \(R-83\)/);
  assert.doesNotMatch(masters, /- klassische VO2max-Intervalle:|- Huegelwiederholungen:/);
  const einsteiger = sessionVariantenBlock({ heute: "2026-10-26", level: "einsteiger", masters: false });
  assert.doesNotMatch(einsteiger, /Fahrtspiel|Negative Split|Ronnestad|Bossi/);
});

// ── Erkennung ──────────────────────────────────────────────────────────────

test("Erkennung im Plantext, mit und ohne Umlaute", () => {
  assert.equal(litVarianteAus("Kadenz-Blöcke: 5x5 min mit 100 U/min"), "V2");
  assert.equal(litVarianteAus("Kadenz-Bloecke: 4x5 min"), "V2");
  assert.equal(litVarianteAus("60 Min locker, am Schluss 5 Steigerungsläufe"), "V3");
  assert.equal(litVarianteAus("Fahrtspiel im Z2-Deckel, 75 Min"), "V4");
  assert.equal(litVarianteAus("Negative Split: erste Hälfte ruhig"), "V5");
  assert.equal(litVarianteAus("Gleichmässig 60 Min Z2"), "V1");
  assert.equal(litVarianteAus("60 Min Z2, Kadenz 85-95 U/min"), null, "die allgemeine Kadenz-Vorgabe (2.1) ist keine Variante");
  assert.equal(vo2maxVarianteAus("Rønnestad-Kurzintervalle 3x13x30/15"), "b");
  assert.equal(vo2maxVarianteAus("Bossi-Variation 5x5 min mit Surges"), "c");
  assert.equal(vo2maxVarianteAus("8x2 min Hügel"), "d");
  assert.equal(vo2maxVarianteAus("5x4 min @ VO2max, 3 min Pause"), "a");
});

// ── Check 11 ───────────────────────────────────────────────────────────────

const OHNE_HISTORIE = {
  tage: 0,
  einheiten: 0,
  minutenProWoche: 0,
  laengsteEinheitMin: 0,
  gruppen: [],
  hardware: { radPowermeter: false, laufLeistung: false },
};
const lauf = (date, detail, sessionTyp = "z1z2") => ({ date, title: "Lauf", detail, durationMin: 60, sessionTyp, watchSport: "running" });
const woche = (details) => details.map((d, i) => (d === null ? { date: plus("2030-01-07", i), title: "Ruhetag", detail: "", durationMin: 0, sessionTyp: "ruhe" } : lauf(plus("2030-01-07", i), d)));
const befunde = (plan, ctx) => pruefePlan(plan, OHNE_HISTORIE, ctx).filter((b) => /R-84/.test(b.text));

test("Check 11: drei lockere Einheiten ohne jede Variante sind monoton", () => {
  const gleich = woche(["60 Min Z2", "60 Min Z2", null, "60 Min Z2", null, "90 Min Z2", null]);
  const b = befunde(gleich, { varianten: { level: "amateur" } });
  assert.equal(b.length, 1);
  assert.equal(b[0].stufe, "hinweis");
  assert.match(b[0].text, /4 lockere Rad-\/Lauf-Einheiten, alle gleich gebaut/);
  // Eine einzige Variante reicht — die Rotation selbst ist gerechnet.
  const variiert = woche(["60 Min Z2", "Kadenz-Bloecke: 60 Min Z2", null, "60 Min Z2", null, "90 Min Z2", null]);
  assert.deepEqual(befunde(variiert, { varianten: { level: "amateur" } }), []);
  // Schwimmen zaehlt nicht: die Bibliothek ist Rad/Lauf.
  const schwimmen = gleich.map((t) => ({ ...t, title: "Schwimmen", watchSport: "swimming" }));
  assert.deepEqual(befunde(schwimmen, { varianten: { level: "amateur" } }), []);
  // Wechselgrund und fehlender Kontext schalten ab.
  assert.deepEqual(befunde(gleich, { varianten: { level: "amateur" }, wechselGrund: "Deloadwoche" }), []);
  assert.deepEqual(befunde(gleich, {}), []);
});

test("Check 11: Einsteiger bekommen nur V1-V3 und (a)/(d)", () => {
  const plan = [
    lauf("2030-01-07", "Fahrtspiel im Z2-Deckel"),
    lauf("2030-01-09", "Rønnestad-Kurzintervalle 3x13x30/15", "hit"),
    lauf("2030-01-11", "Kadenz-Bloecke"),
    lauf("2030-01-12", "8x2 min Huegel", "hit"),
  ];
  const b = befunde(plan, { varianten: { level: "einsteiger" } });
  assert.deepEqual(b.map((x) => x.datum).sort(), ["2030-01-07", "2030-01-09"]);
  assert.deepEqual(befunde(plan, { varianten: { level: "amateur" } }), []);
});

// ── Verdrahtung ────────────────────────────────────────────────────────────

test("Verdrahtung: Planungskontext, die drei Pruefer und die Planer-Regel", () => {
  const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const coach = lies("../lib/coach.ts");
  // Nur bei der Planung, wie die Schwellen-Rotation (R-52).
  // radZuerst: Rad und Lauf je Variante in der Folge des Athleten (25.10.2026).
  // Waehrend der Fundamentphase das Zyklus-Level (wie ein Einsteiger), im Wiedereinstieg ohne VO2max-Formate (R-86).
  // radZuerst steht zuletzt: tests/sportReihenfolge.test.mjs liest das Objekt bis dorthin.
  assert.match(coach, /compact \? "" : sessionVariantenBlock\(\{ heute: today, level: zyklusLevel, masters: mastersBlock != null, ohneVo2max: fundament\.steuerung\.ohneUeberSchwelle, kadenz, radZuerst \}\)/);
  // Check 11 steht EINMAL im gemeinsamen Pruef-Kontext; Chat, /plan und Neuaufbau lesen ihn.
  assert.match(lies("../lib/planPruefKontext.ts"), /varianten: \{ level \}/);
  for (const pfad of ["../lib/coach.ts", "../app/plan/page.tsx", "../lib/plan.ts"]) {
    assert.match(lies(pfad), /baueWochenKontext\(/, pfad + ": Check 11 laeuft nicht ueber den gemeinsamen Kontext");
  }
  assert.match(lies("../lib/phasePlan.ts"), /- SESSION-VARIANTEN \(R-84, 4\.2\): .*fuer IHR DATUM steht/);
});
