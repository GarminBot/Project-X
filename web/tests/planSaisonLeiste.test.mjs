// Die Saison als Leiste ueber dem Plan, nur auf dem Handy (25.11.2026, Fynn
// waehlte Vorschlag B: "auf der Trainingsplan-Seite waere cool, wenn ich fuer
// den Plan nicht noch nach unten scrollen muss"). Die Rechnung ist rein
// (baueSaisonLeiste); die Seite stellt nur um — und nur unter md.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { baueSaisonLeiste, baueSaisonstrahl } from "../lib/planKlartext.ts";

const heute = "2026-11-25";
const A = { id: "a", name: "Silvesterlauf", date: "2026-12-31", priority: "A", kind: "wettkampf" };
const B = { id: "b", name: "Chlauslauf", date: "2026-12-05", priority: "B", kind: "wettkampf" };
const C = { id: "c", name: "Hallenmeeting", date: "2027-01-17", priority: "C", kind: "wettkampf" };
const lager = { id: "l", name: "Lager Süd", date: "2027-02-10", endDate: "2027-02-17", priority: "B", kind: "trainingslager" };
const saison = (extra = {}) => ({
  label: "Spezifische Vorbereitung",
  anker: { id: "a", name: A.name, date: A.date },
  entlastungAb: "2026-12-21",
  naechstePhaseAb: "2026-12-14",
  ...extra,
});
const leiste = (rennen, s = saison(), h = heute) => baueSaisonLeiste({ saison: s, strahl: baueSaisonstrahl(rennen, h, 10), heute: h });

test("Der Titel bleibt beim Anker der Saison, auch wenn ein B-Rennen vorher kommt", () => {
  const l = leiste([A, B, C]);
  assert.equal(l.titel, "Silvesterlauf in 5 Wochen");
  assert.equal(l.marke, "A");
  assert.deepEqual(l.unter, ["Spezifische Vorbereitung", "Entlastung ab 21.12."]);
  assert.deepEqual(
    l.punkte.map((p) => [p.id, p.marke, p.ziel]),
    [["b", "B", false], ["a", "A", true], ["c", "C", false]],
    "die kommenden Termine nach Datum, nur der Anker ist das Ziel",
  );
  assert.ok(l.heuteX > 0 && l.heuteX < l.punkte[0].x, "heute liegt vor dem ersten Termin");
});

test("Ohne Entlastungsdatum die naechste Phase; ohne beides nur die Phase", () => {
  assert.deepEqual(leiste([A], saison({ entlastungAb: null })).unter, ["Spezifische Vorbereitung", "nächste Phase ab 14.12."]);
  assert.deepEqual(leiste([A], saison({ entlastungAb: null, naechstePhaseAb: null })).unter, ["Spezifische Vorbereitung"]);
});

test("Ohne Saison (laufende Rennserie) zeigt die Leiste den naechsten Termin und die Zahl der Termine", () => {
  const l = leiste([C, B], null);
  assert.equal(l.titel, "Chlauslauf in 10 Tagen");
  assert.equal(l.marke, "B");
  assert.deepEqual(l.unter, ["2 Termine vor dir"]);
  assert.deepEqual(leiste([B], null).unter, ["1 Termin vor dir"]);
});

test("Liegt der Anker hinter uns, gilt der naechste Termin — mit der Phase, ohne fremdes Entlastungsdatum", () => {
  const vorbei = { ...A, date: "2026-11-20" };
  const l = leiste([vorbei, C], saison({ label: "Transition", anker: { id: "a", name: A.name, date: vorbei.date }, entlastungAb: null, naechstePhaseAb: "2026-12-04" }));
  assert.equal(l.titel, "Hallenmeeting in 8 Wochen");
  assert.deepEqual(l.unter, ["Transition", "nächste Phase ab 04.12."]);
  assert.deepEqual(l.punkte.map((p) => p.id), ["c"], "Vergangenes steht nicht auf der kleinen Achse");
});

test("Abgesagtes zaehlt nicht; ein laufendes Lager kommt noch und 'laeuft'", () => {
  const abgesagt = { ...B, abgesagt: true };
  assert.deepEqual(leiste([abgesagt, A]).punkte.map((p) => p.id), ["a"]);
  const l = leiste([{ ...lager, date: "2026-11-22", endDate: "2026-11-28" }], null);
  assert.equal(l.titel, "Lager Süd läuft");
  assert.equal(l.marke, "lager");
});

test("Kein kommender Termin: keine Leiste", () => {
  assert.equal(leiste([], null), null);
  assert.equal(leiste([{ ...B, date: "2026-11-01" }], null), null);
  assert.equal(leiste([{ ...A, abgesagt: true }], saison()), null);
});

// ── Die Seite: unter md Kopf und Plan zuerst, ab md unveraendert ────────────
const seite = readFileSync(new URL("../app/plan/page.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("/plan: unter md Kopf und Plan vor der Saison, die Leiste nur dort", () => {
  // order wirkt nur in flex — space-y liesse die Reihenfolge des Quelltexts stehen.
  assert.match(seite, /<div className="flex min-w-0 flex-col gap-9">\s*\{\/\* ── KOPF/);
  assert.match(seite, /<header className="rise rise-1 max-md:-order-1">/);
  assert.match(seite, /<div className="rise rise-3 max-md:-order-1[^"]*">\s*<Abschnitt\s+id="wochen"\s+titel="Dein Plan"\s+kopfErstAbMd\s/);
  // Die Saison selbst bekommt kein order: ab md steht sie vor dem Plan, wie bisher.
  assert.match(seite, /<div className="rise rise-2">\s*<Abschnitt\s+id="saison"/);
  assert.match(seite, /<div className="mt-3 md:hidden">\s*<SaisonLeiste leiste=\{leiste\} \/>/);
  // Die Schlagzeile bleibt fuer Vorleser, nur nicht im Bild.
  assert.match(seite, /<h1 className="[^"]*max-md:sr-only/);
});

test("Die Linie ueber dem Plan faellt nur unter md weg", () => {
  assert.match(css, /@media \(width < 48rem\) \{\s*\.abschnitt-kopf-ab-md \{\s*border-top: 0;\s*padding-top: 0;/);
});
