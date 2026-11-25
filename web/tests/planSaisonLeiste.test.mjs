// Die Saison als Leiste ueber dem Plan, die sie aufklappt (25.11.2026, Fynn
// waehlte Vorschlag B: "auf der Trainingsplan-Seite waere cool, wenn ich fuer
// den Plan nicht noch nach unten scrollen muss", dann "Baue alles": auf Handy,
// iPad und Laptop). Die Rechnung ist rein (baueSaisonLeiste); die Seite zeigt
// nur an.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { baueSaisonLeiste, baueSaisonstrahl, namensAusrichtung } from "../lib/planKlartext.ts";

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

test("Namen unter der Achse: das Ziel immer, dann heute, dann A vor Lager vor B vor C — keiner beruehrt einen anderen", () => {
  const genf = { id: "g", name: "Frühlingslauf Genf", date: "2027-03-21", priority: "A", kind: "wettkampf" };
  // Das Lager eine Woche vor Genf: ihre Namen koennen nicht beide stehen.
  const lagerVorGenf = { ...lager, date: "2027-03-08", endDate: "2027-03-13" };
  const l = leiste([A, B, C, lagerVorGenf, genf]);
  const name = Object.fromEntries(l.punkte.map((p) => [p.id, p.zeigeName]));
  assert.equal(name.a, true, "das Ziel steht immer mit Namen");
  assert.equal(l.heuteName, true);
  assert.equal(name.b, false, "der Chlauslauf liegt zu nah an heute");
  assert.equal(name.g, true, "ein A-Rennen vor dem Lager");
  assert.equal(name.l, false, "das Lager beruehrte Genf");
  // Ueberlappungsfrei in der Rechnung: dieselbe Breite je Zeichen wie dort.
  const spanne = (x, t) => {
    const b = t.length * 0.01;
    const a = namensAusrichtung(x);
    return a === "links" ? [x, x + b] : a === "rechts" ? [x - b, x] : [x - b / 2, x + b / 2];
  };
  const gesetzt = [...l.punkte.filter((p) => p.zeigeName).map((p) => spanne(p.x, p.kurz)), ...(l.heuteName ? [spanne(l.heuteX, "heute")] : [])];
  for (let i = 0; i < gesetzt.length; i++)
    for (let j = i + 1; j < gesetzt.length; j++)
      assert.ok(gesetzt[i][1] <= gesetzt[j][0] || gesetzt[j][1] <= gesetzt[i][0], `Namen ${i} und ${j} beruehren sich`);
});

test("heute ohne Namen, wenn das Ziel gleich daneben steht; am Rand buendig statt mittig", () => {
  const morgen = { ...B, id: "m", name: "Morgenlauf", date: "2026-11-26", priority: "A" };
  const l = leiste([morgen], null);
  assert.equal(l.punkte[0].zeigeName, true);
  assert.equal(l.heuteName, false);
  assert.equal(namensAusrichtung(0.03), "links");
  assert.equal(namensAusrichtung(0.5), "mitte");
  assert.equal(namensAusrichtung(0.97), "rechts");
});

// ── Die Seite: Kennzeile, Leiste, gleich der Plan — auf allen Groessen ──────
const seite = readFileSync(new URL("../app/plan/page.tsx", import.meta.url), "utf8");
const leisteQuelle = readFileSync(new URL("../components/plan/SaisonLeiste.tsx", import.meta.url), "utf8");
const rahmen = readFileSync(new URL("../components/analytics/klartext/Rahmen.tsx", import.meta.url), "utf8");

test("/plan: die Saison klappt in der Leiste auf, der Plan folgt gleich darauf", () => {
  // Die Leiste traegt Fokus und Saison; kein md:hidden mehr — B gilt auf jeder Groesse.
  assert.match(seite, /<SaisonLeiste leiste=\{leiste\}>\s*<p [^>]*>\{fokusSatz\}<\/p>\s*\{saisonInhalt\}\s*<\/SaisonLeiste>/);
  assert.doesNotMatch(seite, /md:hidden">\s*<SaisonLeiste/);
  assert.doesNotMatch(seite, /-order-/, "die Reihenfolge ist die des Quelltexts");
  // Die Schlagzeile nur fuer Vorleser, der Plan ohne sichtbaren Kopf.
  assert.match(seite, /<h1 className="sr-only">/);
  assert.match(seite, /<Abschnitt\s+id="wochen"\s+titel="Dein Plan"\s+kopfNurVorleser\s/);
  // Die Saison als eigener Abschnitt nur ohne Leiste (kein kommender Termin) — nie doppelt.
  assert.match(seite, /\{!leiste && \(alleRaces\.length > 0 \|\| saison\) \? \(\s*<div className="rise rise-3">\s*<Abschnitt\s+id="saison"/);
  assert.equal(seite.match(/\{saisonInhalt\}/g).length, 2, "derselbe Inhalt in Leiste und Ersatz-Abschnitt");
});

test("Die Leiste: <details> mit eigener Gruppe, damit innere Aufklapper nicht mitdrehen", () => {
  assert.match(leisteQuelle, /<details className="group\/leiste /);
  assert.doesNotMatch(leisteQuelle, /group-open:/, "nur group-open/leiste: — sonst dreht der Ausblick-Pfeil mit");
  // Achse: Handy ohne Namen, ab md mit Namen darunter, ab xl in der Zeile.
  assert.match(leisteQuelle, /<Achse leiste=\{leiste\} className="mt-2\.5 block md:hidden group-open\/leiste:hidden" \/>/);
  assert.match(leisteQuelle, /<Achse leiste=\{leiste\} mitNamen className="mt-3 hidden md:block xl:hidden md:group-open\/leiste:hidden" \/>/);
  assert.match(leisteQuelle, /<Achse leiste=\{leiste\} mitNamen className="hidden min-w-0 flex-1 xl:block xl:group-open\/leiste:hidden" \/>/);
});

test("Abschnitt mit kopfNurVorleser: Titel als sr-only, ohne Linie", () => {
  assert.match(rahmen, /if \(kopfNurVorleser\)\s*return \(\s*<section aria-labelledby=\{id\}>\s*<div className="sr-only">\s*<h2 id=\{id\}>/);
});
