/**
 * /analytics als Reiter, die Erklaerungen hinter dem "i" (06.11.2026).
 *
 * Der Auftrag (Fynn): „die analyse seite finde ich sehr sehr unübersichtlich
 * … ohne dass du werte oder diagramme entfernst? es gibt auch ganz viel
 * text/erklärungstext welchen du besser in "i" punkte verpacken kannst.“ Aus
 * drei Entwuerfen hat er die Reiter gewaehlt, die Schwellenwerte neben die
 * Zonen gestellt, die Prognose als ein Bild mit Umschalter und die Frage im
 * Kopf eines Kapitels nur fuer Einsteiger.
 *
 * Geprueft wird die ZUSAGE: kein Abschnitt und kein Bild faellt weg (jedes
 * Kapitel bleibt im DOM, jeder Abschnitt steht in genau einem Kapitel oder
 * oben), die Erklaerungen sind umgezogen und nicht geloescht, die Fragen gibt
 * es nur fuer Einsteiger.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ANALYSE_KAPITEL, kapitelAusAdresse, kapitelFrage, STANDARD_WOCHEN, zeitraumAusAdresse } from "../lib/analyseKapitel.ts";
import { ERKLAERUNG } from "../lib/erklaerungen.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const seite = lies("../app/analytics/page.tsx");
const reiter = lies("../components/analytics/klartext/KapitelReiter.tsx");
const prognose = lies("../components/analytics/klartext/PrognoseVerlauf.tsx");
const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

test("jeder Abschnitt der Seite steht genau einmal — oben oder in einem Kapitel", () => {
  const code = ohneKommentare(seite);
  // Alle Abschnitts-Konstanten der Seite (… = ( <Abschnitt …, <GarminPanel …, Teil-Gruppen).
  const namen = [...code.matchAll(/const (\w+(?:Abschnitt|Teil)) = \(/g)].map((m) => m[1]);
  assert.ok(namen.length >= 16, `nur ${namen.length} Abschnitte gefunden: ${namen.join(", ")}`);
  // Prognose und Rad-Leistung stehen in BEIDEN Zweigen der Sportart-Folge
  // (radZuerst ? Rad, Prognose : Prognose, Rad) — gezeigt wird je einer.
  const zweiZweige = new Set(["prognoseAbschnitt", "radLeistungAbschnitt"]);
  for (const n of namen) {
    const verwendet = (code.match(new RegExp(`\\{${n}\\}|: ${n},`, "g")) ?? []).length;
    const soll = zweiZweige.has(n) ? 2 : 1;
    assert.equal(verwendet, soll, `${n} wird ${verwendet}-mal angezeigt statt ${soll}-mal — ein Abschnitt fehlt oder steht doppelt`);
  }
  assert.match(code, /radZuerst \? \(\s*<>\s*\{radLeistungAbschnitt\}\s*\{prognoseAbschnitt\}\s*<\/>\s*\) : \(\s*<>\s*\{prognoseAbschnitt\}\s*\{radLeistungAbschnitt\}/, "die zwei Zweige zeigen beide Abschnitte");
});

test("die Kapitel: jedes einmal, jedes mit Inhalt, in der Reihenfolge der einen Liste", () => {
  const ids = ANALYSE_KAPITEL.map((k) => k.id);
  assert.equal(new Set(ids).size, ids.length, "eine Kapitel-ID doppelt");
  const block = seite.slice(seite.indexOf("const kapitelInhalt"), seite.indexOf("\n  };\n", seite.indexOf("const kapitelInhalt")));
  for (const id of ids) assert.match(block, new RegExp(`\\n    ${id}: `), `das Kapitel ${id} hat keinen Inhalt`);
  // Die Reiter bekommen die Liste aus lib/analyseKapitel.ts, nicht eine zweite.
  assert.match(seite, /kapitel=\{ANALYSE_KAPITEL\.map\(/);
});

test("nichts faellt weg: alle Kapitel bleiben im DOM, nur eines ist sichtbar", () => {
  const code = ohneKommentare(reiter);
  assert.match(code, /kapitel\.map\(\(k, i\) => \(\s*<div[^>]*role="tabpanel"[^>]*hidden=\{i !== aktiv\}/, "jedes Kapitel als tabpanel, versteckt statt entfernt");
  assert.doesNotMatch(code, /i === aktiv &&|aktiv === i &&|i !== aktiv \? null/, "kein Kapitel wird aus dem DOM genommen");
  // Dasselbe fuer die vier Distanzen der Prognose: ein Bild sichtbar, drei versteckt.
  const p = ohneKommentare(prognose);
  assert.match(p, /aria-label="Distanz"/, "die Prognose hat einen Umschalter fuer die Distanz");
  assert.match(p, /hidden=\{ri !== distanz\}/, "die anderen Distanzen bleiben im DOM");
  assert.doesNotMatch(p, /return null/, "keine Distanz wird weggelassen");
});

test("die Frage im Kopf eines Kapitels nur fuer Einsteiger", () => {
  for (const k of ANALYSE_KAPITEL) {
    assert.ok(kapitelFrage(k.id, "einsteiger")?.endsWith("?"), `${k.id}: keine Frage fuer Einsteiger`);
    for (const level of ["amateur", "elite", null, undefined, ""]) assert.equal(kapitelFrage(k.id, level), undefined, `${k.id}: Frage fuer ${level}`);
  }
  assert.match(seite, /frage: kapitelFrage\(k\.id, profile\.level\)/, "die Seite fragt mit dem Level des Athleten");
  assert.match(ohneKommentare(reiter), /\{k\.frage \? <p[^>]*>\{k\.frage\}<\/p> : null\}/, "ohne Frage keine Zeile");
});

test("die Adresse: unbekanntes Kapitel heisst erstes, unbekannter Zeitraum heisst 12 Wochen", () => {
  assert.equal(kapitelAusAdresse("leistung"), "leistung");
  assert.equal(kapitelAusAdresse("gibts-nicht"), null);
  assert.equal(kapitelAusAdresse(undefined), null);
  assert.equal(zeitraumAusAdresse("26"), 26);
  assert.equal(zeitraumAusAdresse("13"), STANDARD_WOCHEN);
  assert.equal(zeitraumAusAdresse(undefined), STANDARD_WOCHEN);
  assert.match(seite, /start=\{kapitelAusAdresse\(sp\.teil\)\}/);
  assert.match(seite, /const wochen = zeitraumAusAdresse\(sp\.wochen\)/);
});

test("die Erklaerungen stehen hinter dem i — umgezogen, nicht geloescht", async (t) => {
  await t.test("kein Abschnitt der Seite traegt mehr einen Satz darunter", () => {
    assert.doesNotMatch(ohneKommentare(seite), /\bsatz=/, "ein Abschnitt hat wieder einen sichtbaren Erklaersatz");
  });
  await t.test("jeder Abschnitt mit Bild hat sein i", () => {
    // Die zwei ohne eigenes i tragen es an jeder Zahl (Kennzahlen-Zellen).
    const ohne = new Set(["kennzahlen-titel", "ernaehrung-titel"]);
    const abschnitte = [...seite.matchAll(/<Abschnitt\s+id="([^"]+)"([^>]*)>/g)];
    assert.ok(abschnitte.length >= 14, `nur ${abschnitte.length} Abschnitte`);
    for (const [, id, attr] of abschnitte) {
      if (ohne.has(id)) continue;
      assert.match(attr, /info=\{ERKLAERUNG\./, `${id}: kein i`);
    }
  });
  await t.test("was frueher als Satz dastand, steht im i", () => {
    // Je Abschnitt die Aussage, die vorher sichtbar war — als Sache, nicht als Wortlaut.
    assert.match(ERKLAERUNG.schwellenZonen().text, /Garmin-Profil/, "woher die Schwellen kommen");
    assert.match(ERKLAERUNG.schwellenZonen().text, /Tagesform/, "dass die Zonen fest sind");
    assert.match(ERKLAERUNG.oekonomie().text, /links oben/, "wie man die Wolke liest");
    assert.match(ERKLAERUNG.tempoTrend().text, /fünf/, "die Linie ist ein Schnitt ueber fuenf");
    assert.match(ERKLAERUNG.bereitschaftVerlauf({ mitUhr: true }).text, /Zwei Skalen/, "warum Uhr und Norm getrennt");
    assert.match(ERKLAERUNG.uhrBlock().text, /anders skaliert/, "warum die Uhr einen eigenen Block hat");
    assert.match(ERKLAERUNG.radLeistung().text, /normalisierte Leistung/, "was NP heisst");
    assert.match(ERKLAERUNG.analyseHeute().text, /andere[nr]? Skala/, "warum die Uhr unter den Urteilen getrennt steht");
    assert.match(ERKLAERUNG.wettkampfprognose().text, /Richtung/, "die Frage ist die Richtung");
    const zeitraum = ERKLAERUNG.zeitraum().text;
    for (const was of ["Wettkampfprognose", "Ernährung", "90 Tage"]) assert.ok(zeitraum.includes(was), `der Zeitraum nennt die Ausnahme ${was} nicht`);
  });
});
