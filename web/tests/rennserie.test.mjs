// MX-/SX-Rennserie (R-85, Fynns Trainingsdokument vom 11.11.2026, 16.4.11): zwischen
// dem ersten und dem letzten Serienrennen ist der 3:1-Zyklus ausgesetzt, die Woche folgt
// einer Schablone, gefahren wird frisch, und nach dem letzten Rennen folgt die
// Bike-Pause. Der Zeitraum ist ein Kalendermarker (races.kind "rennserie").
//
// Rein gerechnet (lib/rennserie.ts) und gegen die lokale Datenbank (getRaces,
// getRennserien, das Werkzeug manage_races).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

import {
  BIKE_PAUSE_MIN_TAGE,
  bikePauseVerstoesse,
  frischeVerstoesse,
  istFahrtagTitel,
  rennserieAuftrag,
  rennserieBefunde,
  rennserieBlock,
  rennserieFehler,
  rennserieLage,
  rennserienAusZeilen,
  renntageDerSerie,
  serieDerWoche,
  serieDesRennens,
  serienTag,
  wirksameRennserien,
} from "../lib/rennserie.ts";
import { taperAnkerRennen } from "../lib/framework.ts";
import { ausnahmenAus, baueWochenKontext } from "../lib/planPruefKontext.ts";
import { pruefePlan } from "../lib/planSanity.ts";
import { zyklusLage } from "../lib/zyklus.ts";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// So 15.03.2026 bis So 31.05.2026, jeden Sonntag ein Rennen. Mo 23.03. ist bei einem
// Amateur mit Beitritt am 05.01.2026 die Entlastungswoche (tests/planPruefKontext).
const SERIE = { id: "serie-1", name: "SM MX", von: "2026-03-15", bis: "2026-05-31" };
const SONNTAGE = ["2026-03-15", "2026-03-22", "2026-03-29", "2026-04-05", "2026-04-12", "2026-04-19", "2026-04-26", "2026-05-03", "2026-05-10", "2026-05-17", "2026-05-24", "2026-05-31"];
const RENNEN = SONNTAGE.map((d, i) => ({ id: `r${i}`, name: `Lauf ${i + 1}`, date: d, priority: "B", sport: "mx", kind: "wettkampf" }));
const MEMBER = new Date("2026-01-05T00:00:00Z");
const PROFIL = (o = {}) => ({ sport: "mx", level: "amateur", memberSince: MEMBER, birthYear: 1998, weeklyGoalHours: 9, trainingSkeleton: null, ...o });
const OHNE_HISTORIE = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };

const zeile = (date, title, sessionTyp, o = {}) => ({ date, title, detail: o.detail ?? "", sessionTyp, ...o });

// ── Lage ─────────────────────────────────────────────────────────────────────

test("Lage: vor der Serie nichts, in der Serie die Woche, danach der Uebergang bis sechs Wochen", () => {
  assert.equal(rennserieLage([SERIE], "2026-03-14"), null, "am Vortag des ersten Rennens laeuft noch der 3:1-Zyklus");
  const erster = rennserieLage([SERIE], "2026-03-15");
  assert.equal(erster.art, "aktiv");
  assert.deepEqual({ woche: erster.woche, wochen: erster.wochen }, { woche: 1, wochen: 12 });
  assert.equal(rennserieLage([SERIE], "2026-03-22").woche, 2);
  assert.equal(rennserieLage([SERIE], "2026-05-31").art, "aktiv", "der letzte Renntag gehoert zur Serie");

  const danach = rennserieLage([SERIE], "2026-06-01");
  assert.equal(danach.art, "uebergang");
  assert.equal(danach.tagNachEnde, 1);
  assert.equal(danach.pauseBis, "2026-06-14", "mindestens 14 Tage ohne Motos — das untere Ende von 2-6 Wochen");
  assert.equal(danach.uebergangBis, "2026-07-12", "hoechstens sechs Wochen");
  assert.equal(rennserieLage([SERIE], "2026-07-12").art, "uebergang");
  assert.equal(rennserieLage([SERIE], "2026-07-13"), null, "danach gilt wieder nur der 3:1-Zyklus");
  assert.equal(BIKE_PAUSE_MIN_TAGE, 14);
});

test("nur bei Hauptsportart MX wirksam — ein Marker nach dem Sportwechsel setzt nichts aus", () => {
  assert.deepEqual(wirksameRennserien("mx", [SERIE]), [SERIE]);
  assert.deepEqual(wirksameRennserien("laufsport", [SERIE]), []);
  assert.deepEqual(wirksameRennserien(null, [SERIE]), []);
  assert.deepEqual(wirksameRennserien("mx", null), []);
});

// ── Schablone und Auftrag ────────────────────────────────────────────────────

test("Schablone: rueckwaerts vom Rennen dieselbe Folge wie die Tabelle in 16.4.11", () => {
  const renntage = renntageDerSerie(SERIE, RENNEN);
  assert.equal(renntage.length, 12);
  // Rennen am So 29.03.: die Tabelle nennt fuer ein Rennen am Samstag So Erholung, Mo
  // Haupt-Fahrtag, Di 2. Fahrtag + Kraft, Mi Rad, Do kurz und scharf, Fr Reise — relativ
  // zum Renntag dieselbe Folge, mit EINER Abweichung (Fynn, 22.12.2026: nie Kraft am Fahrtag):
  // die Kraft-Erhaltungseinheit steht am Rad-Tag statt am 2. Fahrtag.
  assert.match(serienTag("2026-03-29", renntage), /^RENNEN/);
  assert.match(serienTag("2026-03-28", renntage), /^Reise, Ruhe/);
  assert.match(serienTag("2026-03-27", renntage), /^kurz und scharf/);
  assert.match(serienTag("2026-03-26", renntage), /^Rad Z1\/Z2.*Kraft-Erhaltungseinheit/);
  assert.match(serienTag("2026-03-25", renntage), /^2\. Fahrtag.*keine Kraft/);
  assert.doesNotMatch(serienTag("2026-03-25", renntage), /Kraft-Erhaltungseinheit/);
  assert.match(serienTag("2026-03-24", renntage), /^Haupt-Fahrtag/);
  assert.match(serienTag("2026-03-23", renntage), /^Reise oder komplette Erholung/);
  // Nach dem letzten Rennen: der Tag danach ist Erholung, dann keine Rolle mehr. Im Auftrag
  // steht dort ohnehin die Bike-Pause (der Tag liegt ausserhalb der Serie, Test unten).
  assert.match(serienTag("2026-06-01", renntage), /^Reise oder komplette Erholung/);
  assert.equal(serienTag("2026-06-02", renntage), null, "danach keine Schablone");
});

test("Schablone bei zwei Wochen zwischen den Rennen: Erholung bleibt beim Rennen, dazwischen keine feste Rolle", () => {
  // In der Schweiz liegen oft zwei bis vier Wochen zwischen zwei Laeufen.
  const renntage = ["2026-03-15", "2026-03-29"];
  assert.match(serienTag("2026-03-16", renntage), /^Reise oder komplette Erholung/, "der Tag NACH dem Rennen, nicht acht Tage danach");
  for (const d of ["2026-03-17", "2026-03-20", "2026-03-23"]) assert.equal(serienTag(d, renntage), null, d);
  assert.match(serienTag("2026-03-24", renntage), /^Haupt-Fahrtag/, "fuenf Tage vorher beginnt die Schablone");
  assert.match(serienTag("2026-03-27", renntage), /^kurz und scharf/);
  assert.match(serienTag("2026-03-29", renntage), /^RENNEN/);
  const a = rennserieAuftrag({ sport: "mx", serien: [{ name: "Swiss MX", von: "2026-03-15", bis: "2026-03-29" }], races: renntage.map((date) => ({ date, sport: "mx" })), tage: ["2026-03-16", "2026-03-20"] });
  assert.match(a, /Mo 16\.03\.: Reise oder komplette Erholung/);
  assert.match(a, /Fr 20\.03\.: zwischen zwei Serienrennen ohne feste Rolle/);
});

test("Auftrag: Serientage mit ihrer Rolle, Pausentage mit 'keine Motos', die Frische fuer jeden MX-Athleten", () => {
  const tage = ["2026-05-29", "2026-05-30", "2026-05-31", "2026-06-01", "2026-06-14", "2026-06-15"];
  const a = rennserieAuftrag({ sport: "mx", serien: [SERIE], races: RENNEN, tage });
  assert.match(a, /## MX-RENNSERIE/);
  assert.match(a, /3:1-Zyklus AUSGESETZT/);
  assert.match(a, /FRISCHE-HIERARCHIE/);
  assert.match(a, /Fr 29\.05\.: kurz und scharf/);
  assert.match(a, /So 31\.05\.: RENNEN/);
  assert.match(a, /Mo 01\.06\.: Dirt-Bike-Pause.*KEINE Motos/);
  assert.match(a, /So 14\.06\.: Dirt-Bike-Pause/, "Tag 14 gehoert noch zur Pause");
  assert.doesNotMatch(a, /15\.06\./, "Tag 15: wieder der normale Zyklus");
  // Ohne betroffenen Tag steht fuer einen MX-Athleten trotzdem die Frische da: die Pruefung
  // gilt fuer jeden Fahrtag, und ein Modell, das sie erst im Befund liest, kostet einen
  // zweiten Aufruf.
  const ohneSerie = rennserieAuftrag({ sport: "mx", serien: [SERIE], races: RENNEN, tage: ["2026-03-10", "2026-07-20"] });
  assert.match(ohneSerie, /## MX: FRISCHE VOR DEM FAHREN/);
  assert.match(ohneSerie, /MX10/);
  assert.doesNotMatch(ohneSerie, /MX-RENNSERIE|AUSGESETZT/);
  assert.match(rennserieAuftrag({ sport: "mx", serien: [], races: [], tage: ["2026-03-10"] }), /FRISCHE VOR DEM FAHREN/);
  // Ein Laeufer bekommt nichts, auch mit Marker.
  assert.equal(rennserieAuftrag({ sport: "laufsport", serien: [SERIE], races: RENNEN, tage }), "");
  // Nur Pausentage: kein Satz ueber den ausgesetzten Zyklus — der gilt dort wieder.
  const pause = rennserieAuftrag({ sport: "mx", serien: [SERIE], races: RENNEN, tage: ["2026-06-02"] });
  assert.doesNotMatch(pause, /AUSGESETZT/);
  assert.match(pause, /FRISCHE-HIERARCHIE/);
});

test("zwei Serien kurz hintereinander: die zweite ist keine Bike-Pause der ersten", () => {
  const zweite = { name: "Herbst", von: "2026-06-07", bis: "2026-07-26" };
  const motos = ["2026-06-03", "2026-06-07", "2026-06-10"].map((d) => zeile(d, "MX: Motos", "hit"));
  assert.deepEqual(bikePauseVerstoesse(motos, [SERIE, zweite], "2026-06-01").map((v) => v.datum), ["2026-06-03"], "nur der Tag vor der zweiten Serie");
  const a = rennserieAuftrag({ sport: "mx", serien: [SERIE, zweite], races: [], tage: ["2026-06-06", "2026-06-07", "2026-06-08"] });
  assert.match(a, /Sa 06\.06\.: Dirt-Bike-Pause/);
  assert.doesNotMatch(a, /0[78]\.06\.: Dirt-Bike-Pause/);
});

test("Kontextblock: aktiv mit id und Schablone, Uebergang mit Pause, kommende Serie mit Preseason", () => {
  const aktiv = rennserieBlock([SERIE], RENNEN, "2026-04-01");
  assert.match(aktiv, /## MX-Rennserie/);
  assert.match(aktiv, /AKTIV: Rennserie "SM MX" \(id serie-1, manage_races\), Woche 3 von 12/);
  assert.match(aktiv, /Naechstes Serienrennen: So 05\.04\./);
  assert.match(aktiv, /AUSGESETZT.*keine Deload- oder Testwoche, kein Taper und kein Sharpening je Rennen/);

  const pause = rennserieBlock([SERIE], RENNEN, "2026-06-05");
  assert.match(pause, /UEBERGANG/);
  assert.match(pause, /Bis und mit So 14\.06\. echte Dirt-Bike-Pause — KEINE Motos/);
  assert.match(rennserieBlock([SERIE], RENNEN, "2026-06-20"), /Mindestpause ist vorbei/);

  const kommend = rennserieBlock([SERIE], RENNEN, "2026-02-01");
  assert.match(kommend, /KOMMEND: Rennserie "SM MX" \(id serie-1/);
  assert.match(kommend, /Bis zum Auftakt gilt der 3:1-Zyklus/);
  assert.equal(rennserieBlock([SERIE], RENNEN, "2026-08-01"), "", "lange danach: kein Block");
  assert.equal(rennserieBlock([], RENNEN, "2026-04-01"), "");
});

// ── Auftakt, Taper, Saison ───────────────────────────────────────────────────

test("Auftakt: das erste Rennen bleibt gewoehnlich (Preseason-Taper), erst die Rennen danach gehoeren zur Serie", () => {
  const zeilen = [
    { kind: "rennserie", date: SERIE.von, endDate: SERIE.bis, name: "SM MX", cancelledAt: null },
    { kind: "wettkampf", date: "2026-03-15", name: "Lauf 1", sport: "mx", cancelledAt: null },
    { kind: "wettkampf", date: "2026-03-22", name: "Lauf 2", sport: "mx", cancelledAt: null },
    { kind: "wettkampf", date: "2026-04-05", name: "Stadtlauf", sport: "laufsport", cancelledAt: null },
    { kind: "trainingslager", date: "2026-04-12", endDate: "2026-04-18", name: "Lager", sport: "mx", cancelledAt: null },
    { kind: "wettkampf", date: "2026-06-07", name: "Nach der Serie", sport: "mx", cancelledAt: null },
  ];
  const serien = rennserienAusZeilen(zeilen);
  assert.equal(serien.length, 1);
  assert.equal(serien[0].auftakt, "2026-03-15");
  assert.equal(serieDesRennens(serien, zeilen[1]), null, "der Auftakt traegt keinen Serien-Namen");
  assert.equal(serieDesRennens(serien, zeilen[2]), "SM MX");
  assert.equal(serieDesRennens(serien, zeilen[3]), null, "kein MX-Rennen");
  assert.equal(serieDesRennens(serien, zeilen[4]), null, "ein Lager ist kein Rennen");
  assert.equal(serieDesRennens(serien, zeilen[5]), null, "nach dem letzten Rennen");

  // Faellt der Auftakt aus, ist das naechste Rennen der Auftakt.
  const abgesagt = rennserienAusZeilen([zeilen[0], { ...zeilen[1], cancelledAt: new Date() }, zeilen[2]]);
  assert.equal(abgesagt[0].auftakt, "2026-03-22");
  assert.equal(serieDesRennens(abgesagt, zeilen[2]), null);
  // Ein abgesagter Marker gilt nicht.
  assert.deepEqual(rennserienAusZeilen([{ ...zeilen[0], cancelledAt: new Date() }, zeilen[1]]), []);
});

test("Zeitraum, der gilt: vom ersten bis zum letzten eingetragenen Rennen, nicht die eingetragenen Daten", () => {
  // "April bis September" eingetragen, gefahren wird vom 14.04. bis zum 13.09.
  const marker = { id: "m", kind: "rennserie", date: "2026-04-01", endDate: "2026-09-30", name: "Saison", cancelledAt: null, createdAt: new Date("2026-02-01T10:00:00Z"), updatedAt: new Date("2026-02-03T10:00:00Z") };
  const rennen = ["2026-04-14", "2026-06-07", "2026-09-13"].map((date, i) => ({ kind: "wettkampf", date, name: `Lauf ${i + 1}`, sport: "mx", cancelledAt: null }));
  const [s] = rennserienAusZeilen([marker, ...rennen, { kind: "wettkampf", date: "2026-10-04", name: "Danach", sport: "mx", cancelledAt: null }]);
  assert.deepEqual({ id: s.id, von: s.von, bis: s.bis, auftakt: s.auftakt }, { id: "m", von: "2026-04-14", bis: "2026-09-13", auftakt: "2026-04-14" });
  assert.equal(s.geaendertAm.toISOString(), "2026-02-03T10:00:00.000Z", "fuer den Ausloeser der Planpflege");
  // Bis zum ersten Rennen laeuft der 3:1-Zyklus, die Bike-Pause beginnt nach dem letzten.
  assert.equal(rennserieLage([s], "2026-04-10"), null);
  assert.equal(rennserieLage([s], "2026-09-20").art, "uebergang");
  // Ohne eingetragenes Rennen gilt der eingetragene Zeitraum.
  const [leer] = rennserienAusZeilen([marker]);
  assert.deepEqual({ von: leer.von, bis: leer.bis, auftakt: leer.auftakt }, { von: "2026-04-01", bis: "2026-09-30", auftakt: null });
  // Faellt das letzte Rennen aus, endet die Serie mit dem vorletzten.
  const [kuerzer] = rennserienAusZeilen([marker, rennen[0], rennen[1], { ...rennen[2], cancelledAt: new Date() }]);
  assert.equal(kuerzer.bis, "2026-06-07");
});

test("taperAnkerRennen: ein Wochenrennen der Serie ist nie Anker, der Auftakt schon", () => {
  const auftakt = { name: "Lauf 1", date: "2026-03-15", priority: "A", sport: "mx", kind: "wettkampf" };
  const lauf2 = { name: "Lauf 2", date: "2026-03-22", priority: "A", sport: "mx", kind: "wettkampf", rennserie: "SM MX" };
  const lauf3 = { name: "Lauf 3", date: "2026-03-29", priority: "A", sport: "mx", kind: "wettkampf", rennserie: "SM MX" };
  assert.equal(taperAnkerRennen([auftakt, lauf2, lauf3], "amateur", "2026-03-05")?.name, "Lauf 1", "auf den Auftakt laeuft die Preseason mit Taper zu");
  assert.equal(taperAnkerRennen([auftakt, lauf2, lauf3], "amateur", "2026-03-16"), undefined, "in der Serie: kein Taper je Rennen");
  assert.equal(taperAnkerRennen([{ name: "Serie", date: "2026-04-01", priority: "A", kind: "rennserie" }], "amateur", "2026-03-20"), undefined, "der Marker selbst nie");
});

test("Ausnahmen: in einer Serienwoche keine Entlastungswoche, dafuer 'rennserie' — und nur bei MX", () => {
  // Ohne Serie: Mo 23.03.2026 ist die Entlastungswoche (Amateur, Beitritt 05.01.2026).
  assert.equal(zyklusLage(MEMBER, "2026-03-23", "amateur").testwoche, true);
  const ohne = ausnahmenAus({ memberSince: MEMBER, level: "amateur", races: [], heute: "2026-03-23" });
  assert.ok(ohne.some((x) => x.art === "deload" && x.von === "2026-03-23"));

  const mit = ausnahmenAus({ memberSince: MEMBER, level: "amateur", races: [], heute: "2026-03-23", rennserien: [SERIE] });
  assert.equal(mit.some((x) => x.art === "deload" && x.von === "2026-03-23"), false, "3:1 ausgesetzt — keine Entlastungswoche");
  const serie = mit.find((x) => x.art === "rennserie" && x.von === "2026-03-23");
  assert.ok(serie);
  assert.deepEqual(serie.gilt, ["qualitaet"], "die Kraft bleibt (Erhalt, eine je Woche)");

  // Ueber den Wochenkontext: dieselbe Regel, und ein Laeufer mit Marker bekommt nichts.
  const mx = baueWochenKontext({ profile: PROFIL(), races: [], heute: "2026-03-23", aktivitaeten: [], krank: false, terminTage: [], rennserien: [SERIE] });
  assert.ok(mx.ausnahmen.some((x) => x.art === "rennserie"));
  assert.equal(mx.ausnahmen.some((x) => x.art === "deload" && x.von === "2026-03-23"), false);
  assert.ok(mx.wenigerBegruendetAm("2026-03-24"), "ein fehlendes Paar ist in der Serie Absicht (Frische)");
  assert.deepEqual(mx.kontext.rennserien, [SERIE]);
  const laeufer = baueWochenKontext({ profile: PROFIL({ sport: "laufsport" }), races: [], heute: "2026-03-23", aktivitaeten: [], krank: false, terminTage: [], rennserien: [SERIE] });
  assert.equal(laeufer.ausnahmen.some((x) => x.art === "rennserie"), false);
  assert.ok(laeufer.ausnahmen.some((x) => x.art === "deload" && x.von === "2026-03-23"));
  assert.deepEqual(laeufer.kontext.rennserien, []);
});

test("Serienwoche heisst: mindestens vier Tage in der Serie — die Woche vor einem Auftakt am Sonntag bleibt Preseason", () => {
  const ab = (von) => ({ name: "Serie", von, bis: "2026-06-28" });
  // Auftakt So 29.03.: die Woche ab Mo 23.03. hat einen Serientag — dort gilt der 3:1-Zyklus samt Entlastung.
  assert.equal(serieDerWoche([ab("2026-03-29")], "2026-03-23", "2026-03-29"), null);
  const preseason = ausnahmenAus({ memberSince: MEMBER, level: "amateur", races: [], heute: "2026-03-23", rennserien: [ab("2026-03-29")] });
  assert.ok(preseason.some((x) => x.art === "deload" && x.von === "2026-03-23"), "die Entlastung vor dem Saisonstart bleibt");
  assert.equal(preseason.some((x) => x.art === "rennserie" && x.von === "2026-03-23"), false);
  assert.ok(preseason.some((x) => x.art === "rennserie" && x.von === "2026-03-30"), "ab der ersten vollen Woche gilt die Serie");
  // Auftakt Do 26.03.: vier Tage (Do bis So) — die Woche gehoert zur Serie.
  assert.equal(serieDerWoche([ab("2026-03-26")], "2026-03-23", "2026-03-29")?.von, "2026-03-26");
  const mitte = ausnahmenAus({ memberSince: MEMBER, level: "amateur", races: [], heute: "2026-03-23", rennserien: [ab("2026-03-26")] });
  assert.equal(mitte.some((x) => x.art === "deload" && x.von === "2026-03-23"), false);
  // Letztes Rennen Mo 01.06.: die Woche danach (ein Serientag) ist Uebergang.
  assert.equal(serieDerWoche([{ name: "S", von: "2026-03-15", bis: "2026-06-01" }], "2026-06-01", "2026-06-07"), null);
});

// ── Frische-Hierarchie und Bike-Pause ────────────────────────────────────────

test("Frische: Fahrtag direkt nach harter Off-Bike-Einheit — nicht nach Kraft, Grundlage oder einem Fahrtag", () => {
  const mx = zeile("2026-04-08", "MX-Training: Motos 3x20 Min", "hit");
  assert.deepEqual(
    frischeVerstoesse([zeile("2026-04-07", "Rad: 4x8 Min Schwelle", "schwelle"), mx], "2026-04-01").map((v) => [v.datum, v.vortag]),
    [["2026-04-08", "2026-04-07"]],
  );
  assert.equal(frischeVerstoesse([zeile("2026-04-07", "Lauf: 6x3 Min VO2max", "hit"), mx], "2026-04-01").length, 1);
  assert.equal(frischeVerstoesse([zeile("2026-04-07", "Kraft: Kniebeugen schwer", "kraft"), mx], "2026-04-01").length, 0, "nach Kraft ist lockeres Fahren laut Dokument vertretbar");
  assert.equal(frischeVerstoesse([zeile("2026-04-07", "Lockere Ausfahrt Rad", "z1z2"), mx], "2026-04-01").length, 0);
  assert.equal(frischeVerstoesse([zeile("2026-04-07", "MX: Starts und Sprints", "hit"), mx], "2026-04-01").length, 0, "Fahrtag nach Fahrtag ist kein Off-Bike-Fall");
  assert.equal(frischeVerstoesse([zeile("2026-04-07", "Rad: 4x8 Min Schwelle", "schwelle"), { ...mx, sessionTyp: "ruhe" }], "2026-04-01").length, 0);
  // MX10 (Fatigue Technique) ist die kontrollierte Ausnahme, dosiert und geplant.
  for (const titel of ["MX10 Fatigue Technique: 3 Runden, Race Moto, 3 Runden", "MX: Technik unter Ermüdung", "Motos — Fatigue-Technique-Block"]) {
    assert.equal(frischeVerstoesse([zeile("2026-04-07", "Rad: 4x8 Min Schwelle", "schwelle"), zeile("2026-04-08", titel, "hit")], "2026-04-01").length, 0, titel);
  }
  assert.equal(frischeVerstoesse([zeile("2026-04-07", "Rad: 4x8 Min Schwelle", "schwelle"), mx], "2026-04-09").length, 0, "vor `ab` nichts");
});

test("Fahrtag am Titel: die Zeilen des MX-Kontos der Produktion (11.11.2026), ohne Fehlalarm", () => {
  // Echte Titel (keine Inhalte): die Fahrtage …
  for (const t of ["Motocross Fahrwerkstest (Tag 1)", "Motocross Moto-Serie", "MX-Training: Motos 3x20 Min", "Haupt-Fahrtag: lange Motos", "MX + Rad-Grundlage"]) {
    assert.equal(istFahrtagTitel(t), true, t);
  }
  // … und was dort nur ueber den Text oder verneint MX hiess.
  for (const t of ["Lockerer Lauf (Ersatz für MX)", "Grundlagenlauf mit Steigerungslaeufen", "Krafttraining (Athletik + Arm-Pump)", "Stretching", "Leistungstest Grenchen (6-Min-Lauf + 6-Min-Plank)", "Ruhetag", "Rad: Erholung nach den Motos", "Lauf statt MX", "Rad-Grundlage (MX-Woche)"]) {
    assert.equal(istFahrtagTitel(t), false, t);
  }
  // Nur die Verneinung traegt: vor dem MX-Wort steht keine andere Sportart.
  for (const t of ["Erholung nach dem MX-Wochenende", "Kein MX diese Woche — Mobility", "Ersatz für MX: Ski-Erg 40 Min", "Ohne Motos: Spaziergang"]) {
    assert.equal(istFahrtagTitel(t), false, t);
  }
  // Der Fall aus der Produktion: Kraft und Lauf am Tag nach der Rad-Schwelle, beide mit
  // "Motos" im Text — kein Fahrtag, also kein Befund.
  const plan = [
    zeile("2026-11-17", "Sub-Schwellen-Intervalle (Rad)", "schwelle"),
    zeile("2026-11-18", "Grundlagenlauf mit Steigerungslaeufen", "z1z2", { detail: "locker, damit du am Samstag frisch für die Motos bist" }),
    zeile("2026-11-18", "Krafttraining (Athletik)", "kraft", { detail: "Arm-Pump-Protokoll für die Motos" }),
  ];
  assert.deepEqual(frischeVerstoesse(plan, "2026-11-11"), []);
  // Eine harte Einheit, deren Text MX nennt und deren Titel keine andere Sportart, gilt
  // als Fahren — im Zweifel keine Warnung.
  const scharf = zeile("2026-11-19", "Kurz und scharf: Sprints + Starts", "hit", { detail: "auf der MX-Strecke, wenige Runden" });
  assert.deepEqual(frischeVerstoesse([scharf, zeile("2026-11-20", "MX: Motos", "hit")], "2026-11-11"), []);
  // Eine Rad-Schwelle, deren Text die Motos erwaehnt, bleibt eine Einheit ohne Bike.
  const rad = zeile("2026-11-19", "Rad: 4x8 Min Schwelle", "schwelle", { detail: "Ergänzung zu den Motos" });
  assert.equal(frischeVerstoesse([rad, zeile("2026-11-20", "MX: Motos", "hit")], "2026-11-11").length, 1);
});

test("behebbar nur, wo der Aufrufer eine betroffene Zeile aendern darf", () => {
  const hart = zeile("2026-04-07", "Rad: 4x8 Min Schwelle", "schwelle");
  const mx = zeile("2026-04-08", "MX-Training: Motos 3x20 Min", "hit");
  const b = (p) => frischeVerstoesse(p, "2026-04-01")[0].behebbar;
  assert.equal(b([{ ...hart, fest: true }, { ...mx, fest: true }]), false, "beide fest: ein zweiter Versuch waere ein Aufruf ohne Wirkung");
  assert.equal(b([{ ...hart, fest: true }, mx]), true, "der Fahrtag laesst sich tauschen");
  assert.equal(b([hart, { ...mx, fest: true }]), true, "der Vortag laesst sich lockern");
  // Eine lockere Zeile am Vortag macht die feste harte Einheit nicht aenderbar.
  assert.equal(b([{ ...hart, fest: true }, zeile("2026-04-07", "Mobility", "z1z2"), { ...mx, fest: true }]), false);
  const pause = (fest) => bikePauseVerstoesse([{ ...zeile("2026-06-10", "MX: Motos", "hit"), fest }], [SERIE], "2026-06-01")[0].behebbar;
  assert.equal(pause(true), false);
  assert.equal(pause(false), true);
});

test("Bike-Pause: Motos in den 14 Tagen nach dem letzten Rennen", () => {
  const plan = ["2026-06-01", "2026-06-10", "2026-06-14", "2026-06-15"].map((d) => zeile(d, "MX: Motos", "hit"));
  assert.deepEqual(bikePauseVerstoesse(plan, [SERIE], "2026-05-01").map((v) => v.datum), ["2026-06-01", "2026-06-10", "2026-06-14"]);
  assert.deepEqual(bikePauseVerstoesse([zeile("2026-06-10", "Rad Z2", "z1z2")], [SERIE], "2026-05-01"), [], "Fitness off-bike ist erwuenscht");
});

test("Befunde: eine Fassung fuer alle Wege — Modelltext mit Regel, Athletentext ohne", () => {
  const plan = [zeile("2026-04-07", "Rad: 4x8 Min Schwelle", "schwelle"), zeile("2026-04-08", "MX-Training: Motos 3x20 Min", "hit"), zeile("2026-06-03", "MX: Motos", "hit")];
  const b = rennserieBefunde(plan, { sport: "mx", serien: [SERIE], ab: "2026-04-01" });
  assert.deepEqual(b.map((x) => [x.art, x.datum]), [["frische", "2026-04-08"], ["bikepause", "2026-06-03"]]);
  assert.match(b[0].text, /R-85/);
  for (const x of b) {
    assert.doesNotMatch(x.athletenText, /R-\d|16\.4|\bMX10\b/, "keine Regelnummern fuer den Athleten");
    assert.doesNotMatch(x.athletenText, /faehr|fuer|ueber|naechst|waehrend|moeglich|ß/i, "Umlaute statt Umschrift, ss statt ß");
  }
  assert.match(b[0].athletenText, /^Am Mi 08\.04\. fährst du direkt nach einer harten Einheit/);
  assert.match(b[1].athletenText, /bis So 14\.06\. Bike-Pause/);
  assert.deepEqual(rennserieBefunde(plan, { sport: "laufsport", serien: [SERIE], ab: "2026-04-01" }), [], "nur MX");
});

test("pruefePlan: R-85-Befunde als Struktur-Warnung mit Kennung — /plan und Chat sehen sie", () => {
  const plan = [
    { date: "2026-04-07", title: "Rad: 4x8 Min Schwelle", detail: "", sessionTyp: "schwelle", arbeitMin: 32 },
    { date: "2026-04-08", title: "MX-Training: Motos 3x20 Min", detail: "", sessionTyp: "hit" },
  ];
  const k = baueWochenKontext({ profile: PROFIL(), races: RENNEN, heute: "2026-04-06", aktivitaeten: [], krank: false, terminTage: [], rennserien: [SERIE] });
  const r85 = pruefePlan(plan, OHNE_HISTORIE, k.kontext).filter((x) => x.rennserie);
  assert.equal(r85.length, 1);
  assert.deepEqual({ art: r85[0].art, stufe: r85[0].stufe, rennserie: r85[0].rennserie, datum: r85[0].datum, vortag: r85[0].vortag }, {
    art: "struktur",
    stufe: "warnung",
    rennserie: "frische",
    datum: "2026-04-08",
    vortag: "2026-04-07",
  });
  const laeufer = baueWochenKontext({ profile: PROFIL({ sport: "laufsport" }), races: [], heute: "2026-04-06", aktivitaeten: [], krank: false, terminTage: [], rennserien: [SERIE] });
  assert.equal(pruefePlan(plan, OHNE_HISTORIE, laeufer.kontext).filter((x) => x.rennserie).length, 0);
});

// ── Coach-Kontext, Planpflege, RED-S — ausgefuehrt, nicht nur gelesen ──────

const PROFIL_KONTEXT = {
  userId: "t",
  name: "Testathlet",
  level: "amateur",
  city: "Zürich",
  goal: "Schweizer Meisterschaft",
  weeklyGoalHours: 9,
  secondarySports: [],
  constraints: null,
  preferences: null,
  coachIntroCompleted: true,
  trainingAgeYears: 6,
  methodologyPreference: null,
  timezone: "Europe/Zurich",
  coachStyle: "partner",
  replyLength: "mittel",
  trainingApproach: "balanced",
};

test("Coach-Kontext in der Serie: die Serie statt Entlastung, Test, Saisonphase und Taper je Rennen — beim Laeufer bleibt alles", async () => {
  const { buildAthleteContext } = await import("../lib/coach.ts");
  const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
  const heute = todayIsoZurich();
  // Ein Beitritt, mit dem HEUTE die Entlastungswoche laeuft — sonst stuende "DELOADWOCHE" ohnehin nicht da.
  let member = null;
  for (let k = 7; k < 400 && !member; k++) {
    const m = new Date(`${shiftIsoDate(heute, -k)}T00:00:00Z`);
    if (zyklusLage(m, heute, "amateur").testwoche) member = m;
  }
  assert.ok(member, "kein Beitrittsdatum mit Entlastungswoche gefunden");
  const von = shiftIsoDate(heute, -10);
  const serie = { id: "serie-k", name: "Swiss MX", von, bis: shiftIsoDate(heute, 60) };
  const kontext = (sport, mitSerie) =>
    buildAthleteContext({
      profile: { ...PROFIL_KONTEXT, sport, memberSince: member },
      memory: [],
      activities: [],
      healthDays: [],
      zyklusTage: [],
      // Wie getRaces: das Feld nur bei Hauptsportart MX mit Marker, und nie am Auftakt.
      races: [0, 7, 14, 21].map((k, i) => ({
        id: `r${i}`,
        name: `Lauf ${i + 1}`,
        date: shiftIsoDate(von, k),
        priority: "A",
        sport: "mx",
        kind: "wettkampf",
        ...(mitSerie && sport === "mx" && i > 0 ? { rennserie: "Swiss MX" } : {}),
      })),
      rennserien: mitSerie ? [serie] : [],
      plan: [],
      compact: true,
      tiefe: "knapp",
      mahlzeitenFenster: [],
    });
  const mx = kontext("mx", true);
  assert.match(mx, /## MX-Rennserie/);
  assert.match(mx, /AKTIV: Rennserie "Swiss MX" \(id serie-k, manage_races\), Woche 2 von 11/);
  assert.match(mx, /Phase: MX-Rennserie "Swiss MX", Woche 2 von 11/, "die Phase ist die Serie");
  assert.doesNotMatch(mx, /DELOADWOCHE|TEST FAELLIG|Naechste Woche ist Deloadwoche/);
  assert.doesNotMatch(mx, /## Saisonphase/);
  assert.doesNotMatch(mx, /Wettkampf: Lauf \d/, "kein Taper und kein Sharpening je Serienrennen");
  // Ohne Marker spricht der Zyklus wieder, und das naechste A-Rennen ist Taper-Anker.
  const ohne = kontext("mx", false);
  assert.match(ohne, /DELOADWOCHE/);
  assert.match(ohne, /Wettkampf: Lauf 3/);
  assert.doesNotMatch(ohne, /## MX-Rennserie/);
  // Ein Laeufer mit Marker (Sportwechsel): von der Serie nichts.
  const laeufer = kontext("laufsport", true);
  assert.doesNotMatch(laeufer, /## MX-Rennserie/);
  assert.match(laeufer, /DELOADWOCHE/);
});

test("Planpflege: eine neue oder geaenderte Serie, die noch laeuft oder kommt, loest eine Neuplanung aus", async () => {
  const { planRefreshNeed } = await import("../lib/plan.ts");
  const profil = { coachIntroCompleted: true, planLastRegeneratedAt: new Date("2026-03-30T03:00:00Z"), planLastAttemptAt: new Date("2026-03-30T03:00:00Z"), trainingSkeleton: null, settingsChangedAt: null };
  const need = (serien) => planRefreshNeed(profil, "2026-04-12", "2026-04-01", "ok", [], [], false, [], 0, [], null, serien);
  const neu = need([{ name: "SM MX", bis: "2026-05-31", geaendertAm: new Date("2026-03-31T10:00:00Z") }]);
  assert.equal(neu.needed, true);
  assert.match(neu.reason, /^Rennserie "SM MX" ist neu oder wurde geändert/);
  assert.doesNotMatch(need([{ name: "SM MX", bis: "2026-05-31", geaendertAm: new Date("2026-03-29T10:00:00Z") }]).reason, /Rennserie/, "schon eingeplant");
  assert.doesNotMatch(need([{ name: "Alt", bis: "2026-03-20", geaendertAm: new Date("2026-03-31T10:00:00Z") }]).reason, /Rennserie/, "eine vorbei Serie plant nichts neu");
  assert.doesNotMatch(need(undefined).reason, /Rennserie/);
});

test("RED-S: in der Serie ist eine Testwoche keine geplante Entlastung", async () => {
  const { bewerteEnergieverfuegbarkeit } = await import("../lib/redsLage.ts");
  const eingabe = (o = {}) => ({
    einheiten: [],
    healthDays: [],
    races: [],
    profile: { birthYear: 1998, heightCm: 178, sex: "m", memberSince: MEMBER, level: "amateur", sport: "mx", ...o.profile },
    today: "2026-03-23",
    tsbSeries: [],
    ...(o.rennserien ? { rennserien: o.rennserien } : {}),
  });
  const form = (e) => bewerteEnergieverfuegbarkeit(e).reds.signals.find((s) => s.key === "tsb-nicht-erholt").detail ?? "";
  assert.match(form(eingabe()), /^Deloadwoche/, "ohne Serie: die Entlastungswoche des Zyklus");
  assert.doesNotMatch(form(eingabe({ rennserien: [SERIE] })), /Deloadwoche/, "in der Serie gibt es keine");
  assert.match(form(eingabe({ rennserien: [SERIE], profile: { sport: "laufsport" } })), /^Deloadwoche/, "fuer einen Laeufer gilt die Serie nicht");
});

test("neuer Marker: nur MX, mit letztem Rennen danach, hoechstens rund neun Monate, nicht ueberlappend", () => {
  const ok = { sport: "mx", von: "2026-03-15", bis: "2026-05-31", bestehende: [] };
  assert.equal(rennserieFehler(ok), null);
  assert.match(rennserieFehler({ ...ok, sport: "laufsport" }), /nur für Motocross/);
  assert.match(rennserieFehler({ ...ok, bis: "" }), /letzten Rennens/);
  assert.match(rennserieFehler({ ...ok, bis: null }), /letzten Rennens/);
  assert.match(rennserieFehler({ ...ok, bis: "2026-03-15" }), /nach dem ersten/);
  assert.match(rennserieFehler({ ...ok, bis: "2027-01-31" }), /neun Monate/);
  assert.match(rennserieFehler({ ...ok, bestehende: [{ ...SERIE, von: "2026-05-01", bis: "2026-08-30" }] }), /schon die Rennserie «SM MX»/);
  assert.equal(rennserieFehler({ ...ok, bestehende: [{ ...SERIE, von: "2026-06-01", bis: "2026-08-30" }] }), null, "danach anschliessend ist erlaubt");
});

// ── Verdrahtung ──────────────────────────────────────────────────────────────

test("Verdrahtung: Neuaufbau (auch als Wochenplanung) und Werkzeug zaehlen nur, was behebbar ist; der Kontext setzt 3:1, Test und Saison aus", () => {
  // Den Nachtlauf (lib/planRoll.ts) mit seiner eigenen Zaehlung gibt es seit dem 12.11.2026 nicht mehr.
  const plan = lies("lib/plan.ts");
  assert.match(plan, /rennserieAuftrag\(\{ sport: profile\.sport, serien: rennserien, races, tage: planDaten \}\)/);
  assert.match(plan, /\.\.\.rennserieBefunde\([\s\S]{0,900}\.filter\(\(b\) => b\.behebbar\)/);
  assert.match(lies("lib/planEditTool.ts"), /const fahrtage = planGeaendert \? await rennserieVerletzt\(userId, operations\) : ""/);

  const coach = lies("lib/coach.ts");
  assert.match(coach, /zyklus: serieAktiv \? null : zyklusLage/);
  assert.match(coach, /test: serieAktiv (?:\|\| testSperreAusRegel\([^\n]*\)\s*)?\? null/);
  assert.match(coach, /const saison = serieAktiv \? null : saisonLage/);
  assert.match(coach, /const blockwoche = !serieAktiv && istBlockwoche/);
  assert.match(coach, /serieAktiv \? "" : compact \? "" : schwellenFormatText/);
  assert.match(coach, /serieAktiv \? "" : compact \? "" : sessionVariantenBlock/);
  assert.match(coach, /serienPhase \?\?\s*\(profile\.planPhaseLabel && currentPhase/, "in der Serie ist die Phase die Serie");
  assert.match(coach, /\.filter\(\(r\) => !nachDerSerie\(r\)\)/);
  // Seit dem 16.11.2026 nur am ersten Tag der Testwoche und nicht bei einer Beschwerde (lib/zustandstexte.ts).
  assert.match(coach, /testFaellig: !serieAktiv && testHeuteAnkuendigen\(test, testGestern, testGesperrt, testGesperrtGestern\)/);
  assert.match(coach, /rennserie: r\.rennserie \?\? null/, "der Framework-Block reicht das Feld an taperAnkerRennen");
  const seite = lies("app/plan/page.tsx");
  assert.match(seite, /const saison = serienLage\?\.art === "aktiv" \? null : saisonLage/);
  // Die R-85-Hinweise stehen offen (Sturzrisiko), nicht eingeklappt unter "Werte, die nicht passen".
  assert.match(seite, /const uebrigeBefunde = befunde\.filter\(\(b\) => !wochenBefunde\.includes\(b\) && b\.rennserie == null\);/);
  // Seit dem 16.11.2026 steht die Bedingung auf mehreren Zeilen (dazu die gemeldeten Beschwerden).
  assert.match(seite, /const dringend =[^;]*\|\|\s*fahrGruppen\.length > 0\b[^;]*;/);
  assert.match(seite, /\{fahrGruppen\.map\(\(g, i\) => \(/);

  // getRaces liefert den Marker nie; gerechnet wird mit getRennserien. Das Serien-Feld nur bei MX.
  const repo = lies("lib/repo.ts");
  assert.match(repo, /\.filter\(\(r\) => r\.kind !== "rennserie"\)/);
  assert.match(repo, /profil\[0\]\?\.sport === "mx" \? rennserienAusZeilen\(rows\) : \[\]/);
  // Die Planpflege holt eine neue Serie nach (dieselben Marker, durch wirksameRennserien).
  const cron = lies("app/api/cron/plan-review/route.ts");
  assert.match(cron, /const rennserien = wirksameRennserien\(profile\.sport, await getRennserien\(userId\)\);/);
  // Seit dem 15.11.2026 folgt den Serien der Stand der gemeldeten Beschwerden, seit dem 23.12.2026 die Krankheit.
  assert.match(cron, /pauseBis == null \? null : new Date\(pauseBis\),\s*rennserien,\s*(\/\/[^\n]*\n\s*)*beschwerdenGeaendertAm\(planProfil\.beschwerden\),\s*(\/\/[^\n]*\n\s*)*krankheit\?\.freigegebenAm \? new Date\(krankheit\.freigegebenAm\) : null,\s*\);/);
  // RED-S liest dieselben Marker in Kontext und Zustand.
  assert.match(lies("lib/coach.ts"), /taperPhase,\s*\/\/ R-85[^\n]*\n\s*rennserien: serien,/);
  assert.match(lies("lib/engines/state.ts"), /tsbSeries: series\.map\(\(d\) => d\.tsb\),\s*\/\/ R-85[^\n]*\n\s*rennserien,/);
  // Werkzeug und Formular pruefen mit derselben Funktion.
  assert.match(lies("lib/raceTool.ts"), /rennserieFehler\(\{ sport: profil\.sport, von: input\.date, bis: input\.endDate/);
  assert.match(lies("lib/actions.ts"), /rennserieFehler\(\{ sport: profil\.sport, von: date, bis: endDate, bestehende \}\)/);
});

test("Verdrahtung: jeder Weg, der den Athletenkontext baut, reicht die geladenen Marker durch", () => {
  // Pflicht im Typ (buildAthleteContext); hier zusaetzlich: jeder Aufruf nennt sie, und
  // keiner setzt sie leer — ein `rennserien: []` haette den Typ erfuellt und die Serie verschwiegen.
  const dateien = ["lib/chatbot.ts", "app/api/coach/route.ts", "lib/briefing.ts", "lib/sync.ts", "lib/healthAlert.ts", "lib/meal.ts", "lib/nutrition.ts", "lib/nutritionStore.ts", "lib/plan.ts", "app/api/internal/measure/route.ts"];
  let aufrufe = 0;
  for (const p of dateien) {
    const s = lies(p);
    assert.match(s, /getRennserien\(|rennserien(, |: s\.rennserien| \} = engineState)/, `${p}: laedt die Marker`);
    for (let i = s.indexOf("buildAthleteContext({"); i >= 0; i = s.indexOf("buildAthleteContext({", i + 1)) {
      aufrufe++;
      const rumpf = s.slice(i, i + 2600);
      assert.match(rumpf, /\brennserien\b/, `${p}: Aufruf an Stelle ${i} ohne rennserien`);
      assert.doesNotMatch(rumpf, /rennserien: \[\]/, p);
    }
  }
  assert.equal(aufrufe, 11, "alle elf Aufrufe von buildAthleteContext (bis zum 12.11.2026 zwoelf, mit dem Nachtlauf)");
  // Und kein Aufrufer ausserhalb der Liste: ein neuer Kanal gehoert hierher.
  const alle = ["lib", "app"].flatMap((wurzel) =>
    readdirSync(new URL(`../${wurzel}/`, import.meta.url), { recursive: true })
      .map((f) => `${wurzel}/${String(f).replace(/\\/g, "/")}`)
      .filter((f) => /\.tsx?$/.test(f) && lies(f).includes("buildAthleteContext({")),
  );
  assert.deepEqual(alle.sort(), [...dateien].sort());
});

// ── Gegen die lokale Datenbank ───────────────────────────────────────────────

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const z of ENV.split(String.fromCharCode(10))) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.SESSION_SECRET ??= "x".repeat(40);
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

const konten = [];
let db, users, athleteProfiles, races, eq, getRaces, getRennserien, addRace, executeRaceTool;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles, races } = await import("../db/schema.ts"));
  ({ eq } = await import("drizzle-orm"));
  ({ getRaces, getRennserien, addRace } = await import("../lib/repo.ts"));
  ({ executeRaceTool } = await import("../lib/raceTool.ts"));
}
after(async () => {
  if (!LOKAL) return;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

async function konto(sport = "mx") {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `rennserie-${id}@test.invalid`, name: "Serie" });
  await db.insert(athleteProfiles).values({ userId: id, sport, level: "amateur", coachIntroCompleted: true });
  return id;
}

test("getRaces: der Marker nie, die Rennen nach dem Auftakt tragen den Serien-Namen — nur bei MX", { skip: !LOKAL && "keine lokale Datenbank" }, async () => {
  const id = await konto();
  // Eingetragen "01.03. bis 30.06.", gefahren vom 15.03. bis zum 31.05.
  await addRace(id, { name: "SM MX", date: "2026-03-01", priority: "C", sport: "mx", kind: "rennserie", endDate: "2026-06-30" });
  await addRace(id, { name: "Lauf 1", date: "2026-03-15", priority: "A", sport: "mx" });
  await addRace(id, { name: "Lauf 2", date: "2026-03-22", priority: "A", sport: "mx" });
  await addRace(id, { name: "Lauf 3", date: "2026-05-31", priority: "B", sport: "mx" });
  await addRace(id, { name: "Stadtlauf", date: "2026-04-05", priority: "B", sport: "laufsport" });

  const standard = await getRaces(id, { mitAbgesagten: true });
  assert.deepEqual(standard.map((r) => r.name), ["Lauf 1", "Lauf 2", "Stadtlauf", "Lauf 3"], "rund 40 Stellen werten alles ausser dem Lager als Rennen");
  assert.equal(standard.find((r) => r.name === "Lauf 1").rennserie, null, "der Auftakt");
  assert.equal(standard.find((r) => r.name === "Lauf 2").rennserie, "SM MX");
  assert.equal(standard.find((r) => r.name === "Stadtlauf").rennserie, null);

  const serien = await getRennserien(id);
  assert.deepEqual(serien.map(({ name, von, bis }) => ({ name, von, bis })), [{ name: "SM MX", von: "2026-03-15", bis: "2026-05-31" }], "der Zeitraum, der gilt");
  assert.ok(serien[0].id);
  assert.ok(serien[0].geaendertAm instanceof Date, "fuer den Ausloeser der Planpflege");

  // Nach einem Sportwechsel gilt die Serie nicht mehr — die Rennen behalten ihren Taper.
  await db.update(athleteProfiles).set({ sport: "radsport" }).where(eq(athleteProfiles.userId, id));
  assert.equal((await getRaces(id)).find((r) => r.name === "Lauf 2").rennserie, null);
});

test("manage_races: anlegen nur fuer MX, nicht absagen, nicht aendern, loeschen schon", { skip: !LOKAL && "keine lokale Datenbank" }, async () => {
  const laeufer = await konto("laufsport");
  assert.match(await executeRaceTool(laeufer, { action: "add", name: "Serie", date: "2026-03-15", endDate: "2026-05-31", kind: "rennserie" }), /nur für Motocross.*Nichts eingetragen/);
  assert.deepEqual(await getRennserien(laeufer), []);

  const id = await konto();
  assert.match(await executeRaceTool(id, { action: "add", name: "SM MX", date: "2026-03-15", kind: "rennserie" }), /letzten Rennens.*Nichts eingetragen/);
  const ok = await executeRaceTool(id, { action: "add", name: "SM MX", date: "2026-03-15", endDate: "2026-05-31", kind: "rennserie", priority: "A" });
  assert.match(ok, /Rennserie "SM MX" vom 2026-03-15 bis 2026-05-31 eingetragen/);
  assert.match(ok, /noch kein MX-Rennen im Kalender/);
  const [serie] = await getRennserien(id);
  const [zeile] = await db.select().from(races).where(eq(races.id, serie.id));
  assert.deepEqual({ kind: zeile.kind, priority: zeile.priority, sport: zeile.sport, endDate: zeile.endDate }, { kind: "rennserie", priority: "C", sport: "mx", endDate: "2026-05-31" });

  assert.match(await executeRaceTool(id, { action: "add", name: "Zweite", date: "2026-05-01", endDate: "2026-07-01", kind: "rennserie" }), /schon die Rennserie «SM MX»/);
  assert.match(await executeRaceTool(id, { action: "cancel", id: serie.id }), /sagt man nicht ab/);
  assert.match(await executeRaceTool(id, { action: "update", id: serie.id, endDate: "2026-06-30" }), /ändere ich nicht direkt/);
  const lauf = await addRace(id, { name: "Lauf 1", date: "2026-03-15", priority: "A", sport: "mx" });
  assert.match(await executeRaceTool(id, { action: "update", id: lauf, kind: "rennserie" }), /wandle ich nicht in eine Serie um/);
  assert.equal((await getRaces(id)).find((r) => r.id === lauf).kind, "wettkampf");

  assert.match(await executeRaceTool(id, { action: "delete", id: serie.id }), /^Rennserie gelöscht/);
  assert.deepEqual(await getRennserien(id), []);
  assert.equal((await getRaces(id)).length, 1, "das Rennen selbst bleibt");
});
