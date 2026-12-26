// Gemeldete Beschwerden (lib/beschwerden.ts, lib/beschwerdenAblauf.ts,
// lib/injuryTool.ts): Schmerz, Verletzung oder ein Warnzeichen als Struktur, der
// der Plan folgt.
//
// Anlass (15.11.2026): ein Athlet meldete am 12.11. einen Stich in der Wade. Der
// Coach sagte "Laufen bleibt gestrichen", und im Plan standen fuenf Tage spaeter
// Intervalle, zwei Laeufe, ein Long Run und ein Feldtest — die Verletzung stand nur
// als Notiz im Gedaechtnis, und die aendert keinen Plan.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const {
  wendeMeldungAn,
  sperreAus,
  wendeSperreAn,
  sperrVerstoss,
  familienDerZeile,
  istTestZeile,
  beschwerdenBlock,
  beschwerdenAuftrag,
  beschwerdenHinweise,
  beschwerdenGeaendertAm,
  abklaerungFaellig,
  abklaerungText,
  normalisiereBeschwerden,
  sperrVerstoesseImVorschlag,
  istBeinOrt,
  familieDerHauptsportart,
  LOCKER_MINDESTENS_TAGE,
  LOCKER_ERSTE_WOCHE_MAX_MIN,
  TEST_NACH_ABSCHLUSS_TAGE,
  ABKLAERUNG_NACH_TAGEN,
  OFFENE_MAX,
} = await import("../lib/beschwerden.ts");
const { shiftIsoDate, todayIsoZurich, weekdayShortZurich } = await import("../lib/time.ts");

const HEUTE = "2026-11-15";
const JETZT = new Date("2026-11-15T16:00:00Z");
const melde = (liste, e, heute = HEUTE, jetzt = JETZT) => wendeMeldungAn(liste, e, heute, jetzt, () => 0.42);
const ok = (r) => {
  assert.equal(r.ok, true, r.ok ? "" : r.grund);
  return r;
};
const abgelehnt = (r, muster) => {
  assert.equal(r.ok, false, "haette abgelehnt werden muessen");
  assert.match(r.grund, /NICHT gespeichert/);
  if (muster) assert.match(r.grund, muster);
  return r;
};
const PAUSE = () => ok(melde(null, { action: "report", ort: "linke Wade", sportarten: ["lauf"], alltagSchmerzfrei: false, seit: "2026-11-12" }));

// Eine Woche, wie sie nach einer Planung dasteht — Lauf, Rad, Kraft, Test, fester Termin.
const zeile = (date, slot, sessionTyp, durationMin, title, detail = "Text.", mehr = {}) => ({ date, slot, sessionTyp, durationMin, title, detail, ...mehr });
const WOCHE = () => [
  zeile("2026-11-14", "ganztags", "z1z2", 50, "Lockerer Lauf", "Gestern.", { outcome: "erledigt" }),
  zeile("2026-11-16", "ganztags", "ruhe", 0, "Ruhetag"),
  zeile("2026-11-17", "am", "hit", 63, "VO2max — Kurzintervalle (morgens)", "15 Min einlaufen, 3 Serien 13×30 s bei 3:50/km, dazwischen locker traben.", { arbeitMin: 20 }),
  zeile("2026-11-17", "pm", "kraft", 40, "Kraft — präventiv (abends)", "Ausfallschritte, Liegestütze, Unterarmstütz."),
  zeile("2026-11-18", "ganztags", "z1z2", 60, "Lockerer Grundlagenlauf — Antritte am Ende"),
  zeile("2026-11-19", "ganztags", "z1z2", 88, "Grundlauf Z2 morgens — Fahrtspiel", "Langer Grundlauf.", { pinned: true }),
  zeile("2026-11-20", "ganztags", "z1z2", 60, "Lockeres Rad Z2 — Tag vor dem Long Run", "60 Min, Trittfrequenz 85–95."),
  zeile("2026-11-21", "ganztags", "z1z2", 108, "Long Run Z2 — gleichmässig"),
  zeile("2026-11-22", "ganztags", "fix", 90, "Fussballtraining (fix)", "Vereinstermin 19:30."),
  zeile("2026-11-23", "ganztags", "z1z2", 30, "Stretching", "30 Min Stretching nach dem Lauf vom Wochenende."),
  zeile("2026-11-24", "am", "schwelle", 65, "Feldtest — 20-Min-Zeitfahren", "20 Minuten gleichmässig maximal.", { arbeitMin: 20 }),
];
const OPTS = { heute: HEUTE, hauptsport: "laufsport", ersatz: "rad" };

// ── Melden: die Stufe folgt aus den Angaben ──────────────────────────────────

test("schmerzt schon das Gehen, pausiert die Sportart — auch ohne Zahl", () => {
  const r = PAUSE();
  assert.equal(r.eintrag.stufe, "pause");
  assert.deepEqual(r.eintrag.sportarten, ["lauf"]);
  assert.equal(r.eintrag.seit, "2026-11-12");
  assert.equal(r.sperreGeaendert, true);
  assert.equal(r.eintrag.verlauf.length, 1);
});

test("Schmerz ueber 3 von 10 oder am Morgen danach schlechter: Pause", () => {
  assert.equal(ok(melde(null, { action: "report", ort: "Knie rechts", sportarten: ["lauf"], schmerzBelastung: 4, alltagSchmerzfrei: true })).eintrag.stufe, "pause");
  assert.equal(ok(melde(null, { action: "report", ort: "Knie rechts", sportarten: ["lauf"], schmerzBelastung: 2, morgenDanach: "schlechter", alltagSchmerzfrei: true })).eintrag.stufe, "pause");
});

test("der Ort steht in seinen Worten im Plan, ohne den Vermerk des Modells, was noch fehlt", () => {
  const ort = (roh) => ok(melde(null, { action: "report", ort: roh, sportarten: ["lauf"], stufe: "pause" })).eintrag.ort;
  // Probe vom 26.12.2026: «Ersatz ohne Laufen — Knie aussen (Seite noch nicht genannt)» stand als Titel im Plan.
  for (const roh of ["Knie aussen (Seite noch nicht genannt)", "Knie aussen (Seite unklar)", "Knie aussen (links/rechts offen)", "Knie aussen, Seite unbekannt", "Knie aussen – welche Seite noch offen", "Knie aussen (Seite?)"])
    assert.equal(ort(roh), "Knie aussen", roh);
  // Was er gesagt hat, bleibt stehen, auch in Klammern.
  for (const roh of ["Knie (links)", "Knie, linke Seite", "Hüfte aussen (nicht die Leiste)", "linke Seite, Rippen", "Knie rechts, aussen", "Wade (seit dem Rennen, offene Blase)"]) assert.equal(ort(roh), roh);
});

test("bis 3 von 10 und der Alltag schmerzfrei: beobachten, nichts gesperrt", () => {
  const r = ok(melde(null, { action: "report", ort: "Achillessehne links", sportarten: ["lauf"], schmerzBelastung: 3, alltagSchmerzfrei: true, morgenDanach: "gleich" }));
  assert.equal(r.eintrag.stufe, "beobachten");
  assert.equal(r.sperreGeaendert, false, "beobachten sperrt nichts — kein Neuaufbau deswegen");
  assert.equal(sperreAus(r.liste, HEUTE).leer, true);
});

test("ohne Angaben wird nichts gespeichert — der Coach fragt zuerst", () => {
  abgelehnt(melde(null, { action: "report", ort: "Knie", sportarten: ["lauf"] }), /Schmerz bei Belastung von 0 bis 10/);
  // …ausser er setzt die Pause ausdruecklich: strenger geht immer.
  assert.equal(ok(melde(null, { action: "report", ort: "Knie", sportarten: ["lauf"], stufe: "pause" })).eintrag.stufe, "pause");
});

test("R-140: fehlt etwas, fragt er eines aufs Mal, die Staerke zuerst", () => {
  const grund = (angaben) => melde(null, { action: "report", ort: "Knie", sportarten: ["lauf"], ...angaben }).grund;
  const fragen = (t) => t.match(/[^.:!?]*\?/g).map((x) => x.trim());
  assert.deepEqual(fragen(grund({})), ["Wie stark ist der Schmerz bei Belastung von 0 bis 10?"]);
  assert.deepEqual(fragen(grund({ alltagSchmerzfrei: true })), ["Wie stark ist der Schmerz bei Belastung von 0 bis 10?"]);
  assert.deepEqual(fragen(grund({ schmerzBelastung: 2 })), ["Ist Gehen im Alltag schmerzfrei?"]);
  assert.deepEqual(fragen(grund({ stufe: "beobachten", schmerzBelastung: 2 })), ["Ist Gehen im Alltag schmerzfrei?"]);
});

test("lockerer als die Angaben geht nie", () => {
  abgelehnt(melde(null, { action: "report", ort: "Knie", sportarten: ["lauf"], stufe: "beobachten", schmerzBelastung: 5, alltagSchmerzfrei: true }), /mindestens "pause"/);
  abgelehnt(melde(null, { action: "report", ort: "Knie", sportarten: ["lauf"], stufe: "beobachten", schmerzBelastung: 2 }), /schmerzfreier Alltag/);
  abgelehnt(melde(null, { action: "report", ort: "Knie", sportarten: ["lauf"], stufe: "locker", alltagSchmerzfrei: false }), /mindestens "pause"/);
});

test("eine Pause braucht die betroffenen Sportarten; Kraft sperrt das Werkzeug nicht", () => {
  abgelehnt(melde(null, { action: "report", ort: "Knie", stufe: "pause" }), /sportarten/);
  abgelehnt(melde(null, { action: "report", ort: "Rücken", sportarten: ["kraft"], stufe: "pause" }), /Wochenzahl Kraft auf 0/);
  abgelehnt(melde(null, { action: "report", sportarten: ["lauf"], stufe: "pause" }), /ort/);
});

test("dieselbe Stelle ein zweites Mal gemeldet ergaenzt den Eintrag, statt einen zweiten anzulegen", () => {
  const a = PAUSE();
  const b = ok(melde(a.liste, { action: "report", ort: "Linke Wade", sportarten: ["lauf"], alltagSchmerzfrei: false, notiz: "zieht beim Gehen" }, "2026-11-16"));
  assert.equal(b.liste.filter((x) => !x.ende).length, 1);
  assert.equal(b.eintrag.id, a.eintrag.id);
  assert.equal(b.eintrag.verlauf.length, 2);
  assert.equal(b.sperreGeaendert, false);
  assert.equal(b.eintrag.geaendertAm, a.eintrag.geaendertAm, "ein Zwischenstand ohne neue Stufe stoesst keinen Neuaufbau an");
});

test(`mehr als ${OFFENE_MAX} offene Beschwerden nimmt das Werkzeug nicht an`, () => {
  let liste = null;
  for (const ort of ["Knie", "Wade", "Hüfte", "Schulter"]) liste = ok(melde(liste, { action: "report", ort, sportarten: ["lauf"], stufe: "pause" })).liste;
  abgelehnt(melde(liste, { action: "report", ort: "Fuss", sportarten: ["lauf"], stufe: "pause" }), /offen/);
});

// ── Der Weg zurueck ──────────────────────────────────────────────────────────

test("aus der Pause geht es nur ueber «locker» — mit schmerzfreiem Alltag UND Belastungstest", () => {
  const a = PAUSE();
  abgelehnt(melde(a.liste, { action: "update", stufe: "locker" }, "2026-11-18"), /Belastungstest/);
  abgelehnt(melde(a.liste, { action: "update", stufe: "locker", alltagSchmerzfrei: true }, "2026-11-18"), /Belastungstest/);
  abgelehnt(melde(a.liste, { action: "update", stufe: "beobachten", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, "2026-11-18"), /zuerst «locker»/);
  abgelehnt(melde(a.liste, { action: "close" }, "2026-11-18"), /nicht direkt/);
  // Nur der Alltag schmerzfrei: es bleibt bei der Pause, die Meldung steht im Verlauf.
  // Die Sperre aendert sich trotzdem: an der Wade sind harte Einheiten in der
  // Ersatzsportart nur gesperrt, solange schon das Gehen schmerzt (Sperre.beine).
  const mitte = ok(melde(a.liste, { action: "update", alltagSchmerzfrei: true }, "2026-11-17"));
  assert.equal(mitte.eintrag.stufe, "pause");
  assert.equal(mitte.sperreGeaendert, true);
  // Ohne Angabe zum Alltag aendert ein Nachtrag in der Pause nichts an der Sperre.
  assert.equal(ok(melde(a.liste, { action: "update", notiz: "etwas besser" }, "2026-11-17")).sperreGeaendert, false);
  const b = ok(melde(a.liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, "2026-11-19", new Date("2026-11-19T07:00:00Z")));
  assert.equal(b.eintrag.stufe, "locker");
  assert.equal(b.eintrag.stufeSeit, "2026-11-19");
  assert.equal(b.sperreGeaendert, true);
  assert.notEqual(b.eintrag.geaendertAm, a.eintrag.geaendertAm);
});

test(`«locker» schliesst fruehestens nach ${LOCKER_MINDESTENS_TAGE} Tagen, ein Test kommt ${TEST_NACH_ABSCHLUSS_TAGE} Tage spaeter`, () => {
  const a = PAUSE();
  const b = ok(melde(a.liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, "2026-11-19"));
  abgelehnt(melde(b.liste, { action: "close" }, shiftIsoDate("2026-11-19", LOCKER_MINDESTENS_TAGE - 1)), /frühestens ab/);
  const amTag = shiftIsoDate("2026-11-19", LOCKER_MINDESTENS_TAGE);
  abgelehnt(melde(b.liste, { action: "close", schmerzBelastung: 3 }, amTag), /schmerzfrei/);
  const c = ok(melde(b.liste, { action: "close", grund: "eine Woche schmerzfrei gelaufen" }, amTag));
  assert.equal(c.abgeschlossen, true);
  assert.equal(c.eintrag.ende, amTag);
  assert.equal(c.eintrag.testAb, shiftIsoDate(amTag, TEST_NACH_ABSCHLUSS_TAGE));
  assert.equal(c.sperreGeaendert, true);
});

test("der Schmerz kommt zurueck: aus «locker» wird wieder Pause", () => {
  const b = ok(melde(PAUSE().liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, "2026-11-19"));
  const c = ok(melde(b.liste, { action: "update", schmerzBelastung: 5 }, "2026-11-21"));
  assert.equal(c.eintrag.stufe, "pause");
  assert.equal(c.eintrag.stufeSeit, "2026-11-21");
  assert.equal(c.sperreGeaendert, true);
});

test("«beobachten» schliesst jederzeit und laesst keine Test-Sperre zurueck", () => {
  const a = ok(melde(null, { action: "report", ort: "Achillessehne", sportarten: ["lauf"], schmerzBelastung: 2, alltagSchmerzfrei: true }));
  const c = ok(melde(a.liste, { action: "close" }, "2026-11-16"));
  assert.equal(c.eintrag.testAb, undefined);
  assert.equal(sperreAus(c.liste, "2026-11-16").leer, true);
});

test("ein Warnzeichen wird nie nur beobachtet und schliesst nur mit Grund", () => {
  abgelehnt(melde(null, { action: "report", art: "warnzeichen", ort: "Atemnot beim Treppensteigen", stufe: "beobachten" }), /nicht nur beobachtet/);
  const a = ok(melde(null, { action: "report", art: "warnzeichen", ort: "Atemnot beim Treppensteigen" }));
  assert.equal(a.eintrag.stufe, "locker");
  assert.deepEqual(a.eintrag.sportarten, []);
  abgelehnt(melde(a.liste, { action: "close" }, "2026-11-16"), /grund/);
  abgelehnt(melde(a.liste, { action: "update", stufe: "beobachten" }, "2026-11-16"), /nicht nur beobachtet/);
  const c = ok(melde(a.liste, { action: "close", grund: "ärztlich abgeklärt, Lunge ohne Befund" }, "2026-11-20"));
  assert.equal(c.abgeschlossen, true);
  assert.equal(c.eintrag.testAb, undefined);
});

test("mehrere offene Beschwerden: ohne id oder Ort ist nicht klar, welche gemeint ist", () => {
  const a = PAUSE();
  const b = ok(melde(a.liste, { action: "report", ort: "rechtes Knie", sportarten: ["rad"], stufe: "pause" }));
  abgelehnt(melde(b.liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }), /nenn die id/);
  assert.equal(ok(melde(b.liste, { action: "update", id: a.eintrag.id, alltagSchmerzfrei: true, belastungstestSchmerzfrei: true })).eintrag.stufe, "locker");
  assert.equal(ok(melde(b.liste, { action: "update", ort: "Knie", notiz: "unverändert" })).eintrag.ort, "rechtes Knie");
});

test("unlesbare Eintraege aus der Datenbank fallen weg, statt die Sperre zu werfen", () => {
  const liste = normalisiereBeschwerden([null, 7, { id: "x" }, { id: "b1", ort: "Wade", stufe: "pause", seit: "2026-11-12", sportarten: ["lauf", "kochen"], verlauf: "kaputt" }, { id: "b2", ort: "Knie", stufe: "wild", seit: "2026-11-12" }]);
  assert.equal(liste.length, 1);
  assert.deepEqual(liste[0].sportarten, ["lauf"]);
  assert.deepEqual(liste[0].verlauf, []);
  assert.deepEqual(normalisiereBeschwerden("unsinn"), []);
  assert.equal(beschwerdenGeaendertAm(null), null);
});

// ── Die Sperre auf Planzeilen ────────────────────────────────────────────────

test("Pause fuers Laufen: jede Laufeinheit wird zur lockeren Radfahrt, der Rest bleibt", () => {
  const sperre = sperreAus(PAUSE().liste, HEUTE);
  const r = wendeSperreAn(WOCHE(), sperre, OPTS);
  const nach = Object.fromEntries(r.zeilen.map((z) => [`${z.date} ${z.slot}`, z]));
  // Ersetzt: Intervalle, lockerer Lauf, vereinbarter Grundlauf, Long Run, Feldtest.
  for (const k of ["2026-11-17 am", "2026-11-18 ganztags", "2026-11-19 ganztags", "2026-11-21 ganztags", "2026-11-24 am"]) {
    assert.match(nach[k].title, /^Locker aufs Rad statt Laufen — linke Wade$/, k);
    assert.equal(nach[k].sessionTyp, "z1z2", k);
    assert.equal(nach[k].arbeitMin, null, k);
  }
  // Dazu die Krafteinheit mit Ausfallschritten: an der Wade nur Oberkoerper und Rumpf (seit 17.11.2026).
  assert.equal(r.geaendert.length, 6);
  // Gleiche Dauer wie die ersetzte Einheit (Ersatz bei gleicher Dauer).
  assert.equal(nach["2026-11-21 ganztags"].durationMin, 108);
  assert.equal(nach["2026-11-17 am"].durationMin, 63);
  // Die Kraft bleibt Kraft, gleiche Dauer, aber ohne Beine.
  assert.equal(nach["2026-11-17 pm"].title, "Kraft Oberkörper und Rumpf — linke Wade");
  assert.equal(nach["2026-11-17 pm"].sessionTyp, "kraft");
  assert.equal(nach["2026-11-17 pm"].durationMin, 40);
  // Unveraendert: Ruhetag, die Radfahrt, Stretching, der vergangene Tag.
  assert.equal(nach["2026-11-16 ganztags"].title, "Ruhetag");
  assert.equal(nach["2026-11-20 ganztags"].title, "Lockeres Rad Z2 — Tag vor dem Long Run", "eine Radfahrt, die den Long Run nur im Titel nennt");
  assert.equal(nach["2026-11-23 ganztags"].title, "Stretching", "Dehnen ist keine Laufeinheit, auch wenn die Beschreibung den Lauf nennt");
  assert.equal(nach["2026-11-14 ganztags"].title, "Lockerer Lauf", "ein erledigter Tag bleibt die Aufzeichnung des Solls");
  // Der feste Vereinstermin wird gemeldet, nicht angefasst (Laufen zieht Fussball mit).
  assert.equal(nach["2026-11-22 ganztags"].title, "Fussballtraining (fix)");
  assert.deepEqual(r.fest.map((f) => f.date), ["2026-11-22"]);
});

test("die Sperre ist idempotent: ein zweiter Lauf aendert nichts mehr", () => {
  const sperre = sperreAus(PAUSE().liste, HEUTE);
  const eins = wendeSperreAn(WOCHE(), sperre, OPTS);
  const zwei = wendeSperreAn(eins.zeilen, sperre, OPTS);
  assert.equal(zwei.geaendert.length, 0);
});

test("ohne Rad im Profil bleibt der Ersatz offen, statt eine Radfahrt zu behaupten", () => {
  const sperre = sperreAus(PAUSE().liste, HEUTE);
  const r = wendeSperreAn(WOCHE(), sperre, { ...OPTS, ersatz: "offen" });
  const lauf = r.zeilen.find((z) => z.date === "2026-11-18");
  assert.match(lauf.title, /^Ersatz ohne Laufen — linke Wade$/);
  assert.match(lauf.detail, /was du hast/);
  assert.equal(lauf.watchSport, null);
});

test("«nur locker»: harte Einheiten, Antritte, Fahrtspiel, der Test und in der ersten Woche zu Langes werden locker", () => {
  // Seit dem Pruefer vom 15.11.2026: Antritte und Fahrtspiel im Titel zaehlen als hart,
  // und in der ersten Woche ist keine Einheit der Sportart laenger als 45 Minuten. Im Laufen
  // gelten seit dem 23.12.2026 die Stufen des Wiederaufbaus (R-124): 30, 40, 50, 60 Minuten.
  const b = ok(melde(PAUSE().liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, HEUTE));
  const r = wendeSperreAn(WOCHE(), sperreAus(b.liste, HEUTE), OPTS);
  assert.deepEqual(r.geaendert.map((g) => g.zeile.date).sort(), ["2026-11-17", "2026-11-18", "2026-11-19", "2026-11-21", "2026-11-24"]);
  const hit = r.zeilen.find((z) => z.date === "2026-11-17" && z.slot === "am");
  assert.match(hit.title, /^Locker statt «VO2max/);
  assert.equal(hit.sessionTyp, "z1z2");
  assert.equal(hit.durationMin, 30, "erste Woche: gekuerzt");
  // Nur die Ausfuehrung (lib/nurAusfuehrung.ts): ab wann es wieder hart wird, steht auf /plan bei der Beschwerde.
  assert.match(hit.detail, /locker im Grundlagenbereich, ohne Antritte und ohne Steigerungen\. Meldet sich «linke Wade», hör auf/);
  assert.doesNotMatch(hit.detail, /frühestens|\d\d\.\d\d\./);
  assert.equal(r.zeilen.find((z) => z.date === "2026-11-21").durationMin, 30, "der Long Run von 108 Min in der ersten Woche");
  assert.equal(r.zeilen.find((z) => z.date === "2026-11-24").durationMin, 40, "in der zweiten Woche die naechste Stufe");
  assert.equal(r.zeilen.find((z) => z.date === "2026-11-20").title, "Lockeres Rad Z2 — Tag vor dem Long Run", "Rad bleibt");
  // Ein lockerer Lauf bis zur Stufe bleibt, auch "im ruhigen Tempo".
  const ruhig = [zeile("2026-11-16", "ganztags", "z1z2", 30, "Dauerlauf im ruhigen Tempo")];
  assert.equal(wendeSperreAn(ruhig, sperreAus(b.liste, HEUTE), OPTS).geaendert.length, 0);
  // Steigerungen im Titel sind hart, auch kurz: das haelt nicht erst die Laenge fest
  // (die zwei Zeilen oben mit Antritten und Fahrtspiel sind ohnehin zu lang).
  const kurz = [zeile("2026-11-16", "ganztags", "z1z2", 25, "Lockerer Lauf — 6 Steigerungen am Ende")];
  assert.match(wendeSperreAn(kurz, sperreAus(b.liste, HEUTE), OPTS).zeilen[0].title, /^Locker statt «Lockerer Lauf — 6 Steigerungen am Ende»$/);
  // Idempotent: ein zweiter Lauf findet nichts mehr.
  assert.equal(wendeSperreAn(r.zeilen, sperreAus(b.liste, HEUTE), OPTS).geaendert.length, 0);
});

test("«nur locker» ohne Stossbelastung: in der ersten Woche hoechstens 45 Minuten, danach nur locker", () => {
  // Auf dem Rad gelten die Stufen des Wiederaufbaus nicht, die alte Grenze schon.
  const pause = ok(melde(null, { action: "report", ort: "rechtes Handgelenk", sportarten: ["rad"], alltagSchmerzfrei: false }));
  const b = ok(melde(pause.liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, HEUTE));
  const opts = { heute: HEUTE, hauptsport: "radsport", ersatz: "lauf" };
  const woche = [zeile("2026-11-18", "ganztags", "z1z2", 120, "Lange Ausfahrt"), zeile("2026-11-24", "ganztags", "schwelle", 65, "Schwelle auf dem Rad — 2×15")];
  const r = wendeSperreAn(woche, sperreAus(b.liste, HEUTE), opts);
  assert.equal(r.zeilen[0].durationMin, LOCKER_ERSTE_WOCHE_MAX_MIN, "erste Woche: gekuerzt");
  assert.equal(r.zeilen[1].durationMin, 65, "nach der ersten Woche nicht gekuerzt, nur locker");
  assert.equal(r.zeilen[1].sessionTyp, "z1z2");
});

test("wird es wieder schlechter, weichen auch die Ersatzzeilen von vorher", () => {
  // Pruefer, 15.11.2026: «Locker statt «Long Run»» galt als "schon ersetzt" und blieb
  // in der neuen Pause stehen — ein Lauf in einer Laufpause.
  const locker = ok(melde(PAUSE().liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, HEUTE));
  const nachLocker = wendeSperreAn(WOCHE(), sperreAus(locker.liste, HEUTE), OPTS).zeilen;
  const wieder = ok(melde(locker.liste, { action: "update", alltagSchmerzfrei: false }, HEUTE));
  assert.equal(wieder.eintrag.stufe, "pause");
  const r = wendeSperreAn(nachLocker, sperreAus(wieder.liste, HEUTE), OPTS);
  const ab = r.zeilen.filter((z) => z.date >= HEUTE && z.sessionTyp !== "ruhe" && z.sessionTyp !== "fix" && z.sessionTyp !== "kraft");
  for (const z of ab) assert.doesNotMatch(z.title, /^Locker statt «/, `${z.date}: der Lauf von «nur locker» steht noch`);
  const ersetzt = r.zeilen.find((z) => z.date === "2026-11-21");
  assert.equal(ersetzt.title, "Locker aufs Rad statt Laufen — linke Wade");
  assert.match(ersetzt.detail, /^30 Min locker auf dem Rad, /);
  assert.doesNotMatch(ersetzt.detail, /statt «/, "die Beschreibung nennt die ersetzte Einheit nicht (lib/nurAusfuehrung.ts)");

  // Ein Warnzeichen, das von «locker» auf «pause» geht: auch die lockeren Ersatzzeilen werden Pause.
  const w1 = ok(melde(null, { action: "report", art: "warnzeichen", ort: "Atemnot bei Belastung" }));
  const nachW1 = wendeSperreAn(WOCHE(), sperreAus(w1.liste, HEUTE), OPTS).zeilen;
  const w2 = ok(melde(w1.liste, { action: "update", stufe: "pause" }));
  const rw = wendeSperreAn(nachW1, sperreAus(w2.liste, HEUTE), OPTS);
  assert.equal(rw.zeilen.find((z) => z.date === "2026-11-17" && z.slot === "am").title, "Pause — Atemnot bei Belastung");

  // Ist auch das Rad gesperrt, wird die Ersatzfahrt ein Ersatz ohne Rad — und nennt das Rad nicht als Beispiel.
  const beide = ok(melde(PAUSE().liste, { action: "update", sportarten: ["rad"], schmerzBelastung: 5 }));
  assert.deepEqual([...beide.eintrag.sportarten].sort(), ["lauf", "rad"], "dazu, nicht statt");
  const rad = wendeSperreAn(wendeSperreAn(WOCHE(), sperreAus(PAUSE().liste, HEUTE), OPTS).zeilen, sperreAus(beide.liste, HEUTE), OPTS);
  const z = rad.zeilen.find((x) => x.date === "2026-11-21");
  assert.equal(z.title, "Ersatz ohne Radfahren — linke Wade");
  assert.doesNotMatch(z.detail, /zum Beispiel Rad/);
  assert.doesNotMatch(z.detail, /«Locker aufs Rad/);
});

test("Schonendes nur ohne Sportart im Titel; Ausweichsportarten und Woerter auf -lauf bleiben", () => {
  const sperre = sperreAus(PAUSE().liste, HEUTE);
  const tag = (t, typ = "z1z2", dauer = 60) => zeile("2026-11-18", "ganztags", typ, dauer, t);
  const ersetzt = (t, typ) => wendeSperreAn([tag(t, typ)], sperre, OPTS).geaendert.length === 1;
  // Pruefer: diese fuenf liefen an der Laufpause vorbei.
  for (const t of ["Grundlauf Z2 mit Mobility-Block", "Long Run 100 Min + Dehnen", "Lauf-ABC + Stretching"]) assert.equal(ersetzt(t), true, t);
  assert.equal(ersetzt("Tempolauf Z3 + Yoga", "hit"), true);
  assert.equal(ersetzt("Intervalle 6x800 m, danach Faszienrolle", "hit"), true);
  // Schonend bleibt schonend.
  for (const t of ["Stretching", "Mobility und Faszienrolle", "Stretching nach dem Lauf", "Yoga"]) assert.equal(ersetzt(t), false, t);
  // Ausweichsportarten, die der Auftrag selbst empfiehlt.
  for (const t of ["Crosstrainer Z2 60 Min", "Aquajogging 45 Min", "Rudern Z2", "Ellipsentrainer locker"]) assert.equal(ersetzt(t), false, t);
  // Mit Umlaut wie in der Umschreibung (lib/umlaute.ts): «Rudergerät» war eine Ausdauereinheit ohne Sportart und wich.
  for (const t of ["Rudergerät Z2 30 Min", "Rudergeraet Z2 30 Min", "Aquaübungen 30 Min"]) assert.equal(ersetzt(t), false, t);
  // Rennvelo ist Rad, Verlauf und Ablauf sind kein Lauf.
  for (const t of ["Rennvelo Grundlage", "Lockeres Rad Z2 — Verlauf nach Gefühl", "Rad Z2 — Ablauf locker"]) assert.equal(ersetzt(t), false, t);
  // Kreislauf ist kein Lauf; als Krafteinheit ohne Beine bleibt sie auch an der Wade stehen.
  assert.equal(ersetzt("Kreislauf-Training: Liegestütze, Rudern, Plank", "kraft"), false);
  // Ein Warnzeichen in der Pause sperrt auch die Ausweichsportart.
  const w = ok(melde(null, { action: "report", art: "warnzeichen", ort: "Brustschmerz", stufe: "pause" }));
  assert.equal(wendeSperreAn([tag("Crosstrainer Z2 60 Min")], sperreAus(w.liste, HEUTE), OPTS).zeilen[0].title, "Pause — Brustschmerz");
});

test("heute schon Gemachtes bleibt — je Sportart so viele Zeilen, wie aufgezeichnet sind", () => {
  const sperre = sperreAus(PAUSE().liste, HEUTE);
  const tag = [
    zeile(HEUTE, "pm", "hit", 50, "Intervalle im Lauf"),
    zeile(HEUTE, "am", "z1z2", 45, "Lockerer Lauf"),
    zeile(shiftIsoDate(HEUTE, 1), "ganztags", "z1z2", 50, "Lockerer Lauf"),
  ];
  const r = wendeSperreAn(tag, sperre, { ...OPTS, heuteGemacht: new Map([["lauf", 1]]) });
  assert.deepEqual(r.heuteGemacht.map((h) => h.title), ["Lockerer Lauf"], "der Morgen ist der gemachte Lauf");
  assert.deepEqual(r.geaendert.map((g) => `${g.zeile.date}|${g.zeile.slot}`), [`${HEUTE}|pm`, `${shiftIsoDate(HEUTE, 1)}|ganztags`]);
  // Ohne Aufzeichnung heute weicht auch der heutige Lauf.
  assert.equal(wendeSperreAn(tag, sperre, OPTS).geaendert.length, 3);
});

test("nach dem Abschluss wartet ohne Stossbelastung nur noch der Test", () => {
  const a = ok(melde(null, { action: "report", ort: "rechtes Handgelenk", sportarten: ["rad"], alltagSchmerzfrei: false, seit: "2026-11-08" }, "2026-11-08"));
  const b = ok(melde(a.liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, "2026-11-10"));
  const c = ok(melde(b.liste, { action: "close" }, "2026-11-18"));
  assert.equal(c.eintrag.testAb, "2026-11-25");
  const sperre = sperreAus(c.liste, "2026-11-18");
  const opts = { heute: "2026-11-18", hauptsport: "radsport", ersatz: "lauf" };
  const woche = [zeile("2026-11-19", "ganztags", "hit", 70, "VO2max auf dem Rad — 5×4 Min"), zeile("2026-11-24", "ganztags", "schwelle", 65, "Feldtest — 20-Min-Zeitfahren", "20 Minuten gleichmässig maximal.", { arbeitMin: 20 })];
  const r = wendeSperreAn(woche, sperre, opts);
  assert.deepEqual(r.geaendert.map((g) => g.zeile.date), ["2026-11-24"], "Einheiten sind wieder frei, der Test am Tag vor der Freigabe noch nicht");
  assert.equal(r.zeilen[1].detail, "65 Min locker im Grundlagenbereich.");
  // Ein Test AM Tag der Freigabe ist erlaubt.
  const amTag = [zeile("2026-11-25", "ganztags", "schwelle", 65, "Feldtest — 20-Min-Zeitfahren", "Text.", { arbeitMin: 20 })];
  assert.equal(wendeSperreAn(amTag, sperre, opts).geaendert.length, 0);
});

test("im Laufen laeuft der Wiederaufbau nach dem Abschluss weiter, und der Test wartet eine Woche laenger", () => {
  // Auftrag vom 22.12.2026 (R-124): der Abschluss beendet die Beschwerde, nicht den Aufbau.
  const b = ok(melde(PAUSE().liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, "2026-11-10"));
  const c = ok(melde(b.liste, { action: "close" }, "2026-11-18"));
  const sperre = sperreAus(c.liste, "2026-11-18");
  const opts = { ...OPTS, heute: "2026-11-18" };
  const r = wendeSperreAn(WOCHE(), sperre, opts);
  assert.deepEqual(r.geaendert.map((g) => g.zeile.date).sort(), ["2026-11-18", "2026-11-19", "2026-11-21", "2026-11-24"]);
  assert.equal(r.zeilen.find((z) => z.date === "2026-11-21").durationMin, 40, "Tag 11: zweite Stufe");
  assert.equal(r.zeilen.find((z) => z.date === "2026-11-24").durationMin, 50, "Tag 14: dritte Stufe");
  // Vier Wochen nach der Freigabe (08.12.) ist Intensitaet wieder moeglich, ein Test eine Woche spaeter.
  const hart = (tag) => wendeSperreAn([zeile(tag, "ganztags", "hit", 60, "Intervalle im Lauf", "6×800 m.")], sperre, opts).geaendert.length;
  assert.deepEqual([hart("2026-12-07"), hart("2026-12-08")], [1, 0]);
  const feldtest = (tag) => wendeSperreAn([zeile(tag, "ganztags", "schwelle", 40, "Feldtest — 5 km im Lauf", "Text.", { arbeitMin: 20 })], sperre, opts).geaendert.length;
  assert.deepEqual([feldtest("2026-12-14"), feldtest("2026-12-15")], [1, 0]);
});

test("ein Warnzeichen nimmt die harten Einheiten in JEDER Sportart heraus, Grundlage bleibt, Kraft nur ohne Beine", () => {
  const a = ok(melde(null, { action: "report", art: "warnzeichen", ort: "Atemnot bei Belastung" }));
  const rad = [zeile("2026-11-17", "ganztags", "schwelle", 80, "Schwelle auf dem Rad — 2×15", "2×15 Min bei 95 % FTP."), zeile("2026-11-18", "ganztags", "z1z2", 60, "Lockere Ausfahrt"), zeile("2026-11-19", "ganztags", "kraft", 45, "Maximalkraft")];
  const r = wendeSperreAn(rad, sperreAus(a.liste, HEUTE), { heute: HEUTE, hauptsport: "radsport", ersatz: "rad" });
  assert.deepEqual(r.geaendert.map((g) => g.zeile.date), ["2026-11-17", "2026-11-19"]);
  assert.match(r.zeilen[0].detail, /Kommt «Atemnot bei Belastung» unterwegs wieder, hör sofort auf/);
  // Seit 17.11.2026: bei einem Warnzeichen nur Oberkoerper und Rumpf, moderat.
  assert.equal(r.zeilen[2].title, "Kraft Oberkörper und Rumpf — Atemnot bei Belastung");
  assert.equal(r.zeilen[2].sessionTyp, "kraft");
  assert.match(r.zeilen[2].detail, /ohne Pressen/);
  // Stufe pause: gar kein Training.
  const p = ok(melde(null, { action: "report", art: "warnzeichen", ort: "Brustschmerz", stufe: "pause" }));
  const rp = wendeSperreAn(rad, sperreAus(p.liste, HEUTE), { heute: HEUTE, hauptsport: "radsport", ersatz: "rad" });
  // Kein Training heisst auch keine Kraft (seit 17.11.2026).
  assert.deepEqual(rp.zeilen.filter((z) => z.sessionTyp === "ruhe").map((z) => z.date), ["2026-11-17", "2026-11-18", "2026-11-19"]);
});

// ── Schmerzt an den Beinen schon der Alltag: auch die Ersatzsportart nur locker ──

// Anlass (16.11.2026): der Neuaufbau nach der Meldung plante fuer den naechsten Tag
// VO2max-Intervalle auf dem Rad, mit einem Huepftest vorab — vier Tage nach dem Stich
// in der Wade, und das Gehen schmerzte noch. Der Auftrag am Kontextende verbot genau
// das; das Modell schrieb es trotzdem.
const ERICH_WOCHE = () => [
  zeile(
    "2026-11-17",
    "am",
    "hit",
    50,
    "VO2max — Rønnestad-Kurzintervalle (Peloton, Wade getestet)",
    "2 Serien à 13×30 s hart / 15 s locker, 240–270 W. Wadentest vorab: zehnmal einbeinig hüpfen.",
    { arbeitMin: 13, watchSport: "cycling" },
  ),
  zeile("2026-11-17", "pm", "kraft", 40, "Kraft — präventiv", "Ausfallschritte, RDL, Liegestütze."),
  zeile("2026-11-18", "am", "z1z2", 60, "Lockeres Rad Z2 — gleichmässig", "60 Min Rad, Trittfrequenz 85–95."),
  zeile("2026-11-18", "pm", "kraft", 42, "Kraft — Maximalkraft und Sprints", "Squat 4×5, RDL, 4 kurze Sprints."),
  zeile("2026-11-19", "ganztags", "schwelle", 60, "Crosstrainer — 3×10 Min Schwelle", "3×10 Min an der Schwelle."),
  zeile("2026-11-20", "ganztags", "z1z2", 40, "Lockerer Lauf", "40 Min locker."),
  zeile("2026-11-21", "ganztags", "fix", 90, "Vereinstraining Rad — Intervalle (fix)", "Treffpunkt 9 Uhr."),
  // So schrieb das Modell am 16.11.: "geht aufs Rad statt in den Lauf". Der Ersatz
  // zitiert den Titel; im zweiten Lauf der Sperre darf das zitierte "Lauf" ihn nicht
  // zur Laufeinheit machen (familienDerZeile liest den inneren Titel).
  zeile("2026-11-22", "ganztags", "schwelle", 60, "Schwelle auf dem Rad statt Lauf — 3×10 Min", "3×10 Min an der Schwelle, Peloton."),
];

test("schmerzt an den Beinen schon das Gehen, wird auch die harte Einheit auf dem Rad locker — der Huepftest faellt mit", () => {
  const a = PAUSE();
  const sperre = sperreAus(a.liste, HEUTE);
  assert.ok(sperre.beine, "Wade, Gehen schmerzt: harte Einheiten sind in jeder Sportart gesperrt");
  const r = wendeSperreAn(ERICH_WOCHE(), sperre, OPTS);
  const nach = Object.fromEntries(r.zeilen.map((z) => [`${z.date} ${z.slot}`, z]));
  const vo2 = nach["2026-11-17 am"];
  assert.match(vo2.title, /^Locker statt «VO2max — Rønnestad-Kurzintervalle/);
  assert.equal(vo2.sessionTyp, "z1z2");
  assert.equal(vo2.durationMin, 50, "gleiche Dauer, nur die Intensitaet weicht");
  assert.equal(vo2.arbeitMin, null);
  assert.equal(vo2.watchSport, "cycling", "die Sportart bleibt");
  assert.match(vo2.detail, /locker auf dem Rad im Grundlagenbereich, ohne Antritte und ohne Steigerungen\. Meldet sich «linke Wade» unterwegs, hör auf\.$/);
  assert.doesNotMatch(vo2.detail, /sobald|Alltag/, "warum und bis wann steht auf /plan bei der Beschwerde");
  assert.doesNotMatch(vo2.detail, /hüpf/i, "kein Huepftest, solange das Gehen schmerzt");
  // Die Ausweich-Einheit mit Schwelle wird ebenso locker; ohne Sportart heisst es Ersatztraining.
  assert.match(nach["2026-11-19 ganztags"].title, /^Locker statt «Crosstrainer — 3×10 Min Schwelle»$/);
  assert.match(nach["2026-11-19 ganztags"].detail, /locker im Ersatztraining im Grundlagenbereich/);
  // Der Lauf bleibt in der Pause: er wird zur Radfahrt, nicht zum lockeren Lauf.
  assert.equal(nach["2026-11-20 ganztags"].title, "Locker aufs Rad statt Laufen — linke Wade");
  // Kraft mit Beinen (Ausfallschritte, Squat, Sprints) wird Kraft fuer Oberkoerper und Rumpf,
  // gleiche Dauer (seit 17.11.2026). Die lockere Radfahrt bleibt.
  assert.equal(nach["2026-11-17 pm"].title, "Kraft Oberkörper und Rumpf — linke Wade");
  assert.equal(nach["2026-11-18 pm"].title, "Kraft Oberkörper und Rumpf — linke Wade");
  assert.equal(nach["2026-11-18 pm"].durationMin, 42);
  assert.equal(nach["2026-11-18 pm"].sessionTyp, "kraft");
  assert.doesNotMatch(nach["2026-11-18 pm"].detail, /Squat|RDL|Sprint/);
  assert.equal(nach["2026-11-18 am"].title, "Lockeres Rad Z2 — gleichmässig");
  assert.equal(nach["2026-11-22 ganztags"].title, "Locker statt «Schwelle auf dem Rad statt Lauf — 3×10 Min»");
  assert.match(nach["2026-11-22 ganztags"].detail, /locker auf dem Rad im Grundlagenbereich/);
  assert.equal(r.geaendert.length, 6);
  // Einen festen Termin fasst der Code nicht an, er nennt ihn — als «nur locker», nicht als Pause.
  assert.deepEqual(r.fest, [{ date: "2026-11-21", title: "Vereinstraining Rad — Intervalle (fix)", grund: "nur locker wegen «linke Wade»" }]);
  // Ein zweiter Lauf aendert nichts mehr.
  assert.equal(wendeSperreAn(r.zeilen, sperre, OPTS).geaendert.length, 0);
  // Edit-Werkzeug und zweiter Versuch des Neuaufbaus sehen dasselbe.
  const v = sperrVerstoss(ERICH_WOCHE()[0], sperre, OPTS);
  assert.match(v, /solange «linke Wade» schon im Alltag schmerzt, ist auch auf dem Rad keine harte Einheit erlaubt/);
  assert.match(v, new RegExp(a.eintrag.id));
  assert.equal(sperrVerstoss(ERICH_WOCHE()[2], sperre, OPTS), null, "lockeres Rad ist erlaubt");
  assert.equal(sperrVerstoesseImVorschlag(ERICH_WOCHE(), a.liste, OPTS).length, 6);
  // Eine Krafteinheit nur fuer Oberkoerper und Rumpf bleibt.
  const oben = [zeile("2026-11-19", "pm", "kraft", 35, "Kraft — Oberkörper", "Liegestütze, Klimmzüge, Unterarmstütz.")];
  assert.equal(wendeSperreAn(oben, sperre, OPTS).geaendert.length, 0);
});

test("ohne neue Angabe zum Alltag gilt die letzte; schmerzfreies Gehen hebt die Sperre auf und stoesst den Neuaufbau an", () => {
  const a = PAUSE();
  // Ein Nachtrag nur mit Schmerzzahl: das Gehen schmerzt weiter, so lange nichts anderes gesagt ist.
  const b = ok(melde(a.liste, { action: "update", schmerzBelastung: 5 }, "2026-11-16", new Date("2026-11-16T08:00:00Z")));
  assert.ok(sperreAus(b.liste, "2026-11-16").beine);
  assert.equal(b.sperreGeaendert, false, "ein Zwischenstand stoesst nichts an");
  assert.match(beschwerdenAuftrag(b.liste, "2026-11-16"), /Alltag ist noch NICHT schmerzfrei/);
  // Gehen schmerzfrei, der Belastungstest noch nicht: die Laufpause bleibt, die Beine sind frei.
  const c = ok(melde(b.liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: false }, "2026-11-17", new Date("2026-11-17T08:00:00Z")));
  assert.equal(c.eintrag.stufe, "pause", "Laufen pausiert bis zum Belastungstest");
  assert.equal(c.sperreGeaendert, true, "die harten Einheiten in der Ersatzsportart kommen zurueck: ein Anlass fuer die Planpflege");
  assert.equal(beschwerdenGeaendertAm(c.liste)?.toISOString(), "2026-11-17T08:00:00.000Z");
  const sperre = sperreAus(c.liste, "2026-11-17");
  assert.equal(sperre.beine, null);
  const r = wendeSperreAn(ERICH_WOCHE().slice(1), sperre, { ...OPTS, heute: "2026-11-17" });
  // Der Lauf weicht, die Schwelle auf dem Crosstrainer bleibt. Die Kraft bleibt ohne Beine,
  // bis «nur locker» gilt: der Belastungstest fehlt noch (seit 17.11.2026).
  assert.deepEqual(
    r.geaendert.map((g) => g.zeile.date),
    ["2026-11-17", "2026-11-18", "2026-11-20"],
  );
  assert.ok(r.geaendert.filter((g) => g.zeile.sessionTyp === "kraft").every((g) => g.ersatz.title === "Kraft Oberkörper und Rumpf — linke Wade"));
  assert.doesNotMatch(beschwerdenAuftrag(c.liste, "2026-11-17"), /Alltag ist noch NICHT schmerzfrei/);
});

test("nur Stellen an den Beinen sperren die Ersatzsportart — eine Schulter weiss das Modell", () => {
  const s = ok(melde(null, { action: "report", ort: "rechte Schulter", sportarten: ["schwimmen"], alltagSchmerzfrei: false }));
  const sperre = sperreAus(s.liste, HEUTE);
  assert.equal(sperre.beine, null);
  const r = wendeSperreAn([zeile("2026-11-17", "am", "hit", 50, "VO2max auf dem Rad — 30/15", "3 Serien 13×30 s.")], sperre, { heute: HEUTE, hauptsport: "triathlon", ersatz: "rad" });
  assert.equal(r.geaendert.length, 0);
  for (const ort of [
    "linke Wade",
    "Achillessehne rechts",
    "rechtes Knie",
    "Hüftbeuger links",
    "Oberschenkel hinten",
    "Fusssohle",
    "Fußgewölbe",
    "Sprunggelenk",
    "linkes Bein",
    "Schienbein",
    "Leiste",
    "Gesäss",
    "Großzeh",
    "Zehe",
    "Knöchel links",
    "IT-Band",
    "Plantarfaszie",
    "Adduktoren",
    "Po links",
    // Pruefer 16.11.2026: der Fussballen fiel unter das «nicht Fussball», die Muskeln,
    // Sehnen und Baender fehlten.
    "rechter Fussballen",
    "Fußballen",
    "Quadrizeps links",
    "Quadriceps",
    "Psoas rechts",
    "Iliopsoas",
    "Kreuzband rechts",
    "Innenband",
    "Aussenband",
    "Tibialis anterior",
    "Soleus",
    "Peronealsehne",
    "Sitzbeinhöcker",
    "Schambein",
    "Aussenband links",
    "Innenband rechtes Knie",
  ]) {
    assert.equal(istBeinOrt(ort), true, ort);
  }
  for (const ort of [
    "rechte Schulter",
    "Schlüsselbein",
    "Steißbein",
    "Steissbein",
    "Brustbein",
    "unterer Rücken",
    "Nacken",
    "Fingerknöchel",
    "Handknöchel",
    "Handgelenk",
    "Ellbogen",
    "Atemnot bei Belastung",
    "Seitenstechen",
    "Prellung vom Fussball",
    "Ischias",
    "Kahnbein",
    // Pruefer 16.11.2026: Baender am Arm (Skidaumen, Tennisellbogen) sind keine Beine.
    "Innenband rechter Ellbogen",
    "Aussenband Ellenbogen",
    "Daumen Innenband",
    "Unterarm",
  ]) {
    assert.equal(istBeinOrt(ort), false, ort);
  }
});

test("zwanzig Nachtraege ohne Angabe zum Alltag lassen die Bein-Sperre stehen", () => {
  // Pruefer 16.11.2026: der Verlauf wird auf 20 gekuerzt; fiel die letzte Meldung mit
  // «Alltag schmerzt» heraus, galt das Gehen als schmerzfrei, ohne dass es jemand sagte.
  let liste = PAUSE().liste;
  for (let i = 0; i < 25; i++) {
    const r = ok(melde(liste, { action: "update", notiz: `Tag ${i}: etwa gleich` }, shiftIsoDate(HEUTE, Math.floor(i / 5))));
    assert.equal(r.sperreGeaendert, false, `Nachtrag ${i}`);
    liste = r.liste;
  }
  const b = liste[0];
  assert.equal(b.verlauf.length, 20, "der Verlauf bleibt gekuerzt");
  assert.equal(b.verlauf[0].alltagSchmerzfrei, false, "die Meldung zum Alltag bleibt vorne stehen");
  assert.ok(sperreAus(liste, HEUTE).beine, "das Gehen schmerzt weiter");
  assert.match(beschwerdenAuftrag(liste, HEUTE), /Alltag ist noch NICHT schmerzfrei/);
});

test("«nur locker» der eigenen Sportart geht vor der Bein-Sperre: gekuerzt, und ein zweiter Lauf aendert nichts", () => {
  // Pruefer 16.11.2026: Rad nur locker wegen des Knies (erste Woche), dazu eine Pause fuers
  // Laufen mit schmerzendem Gehen. Die harte Radeinheit von 60 Min nahm der Bein-Zweig mit
  // voller Dauer, und der zweite Lauf kuerzte sie dann auf 45.
  const knie = ok(melde(null, { action: "report", ort: "rechtes Knie", sportarten: ["rad"], alltagSchmerzfrei: false, seit: "2026-11-08" }, "2026-11-08"));
  const knieLocker = ok(melde(knie.liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, "2026-11-14"));
  const beide = ok(melde(knieLocker.liste, { action: "report", ort: "linke Wade", sportarten: ["lauf"], alltagSchmerzfrei: false }));
  const sperre = sperreAus(beide.liste, HEUTE);
  assert.ok(sperre.beine);
  assert.equal(sperre.familien.get("rad")?.stufe, "locker");
  const rad = [zeile("2026-11-17", "am", "hit", 60, "Intervalle auf dem Rad — 5×4 Min", "5×4 Min hart.", { watchSport: "cycling" })];
  const r = wendeSperreAn(rad, sperre, OPTS);
  assert.equal(r.zeilen[0].durationMin, LOCKER_ERSTE_WOCHE_MAX_MIN, "der locker-Ersatz der eigenen Sportart, gekuerzt");
  assert.equal(wendeSperreAn(r.zeilen, sperre, OPTS).geaendert.length, 0);
});

test("steht die Sportart nur in der Beschreibung, nennt der Ersatz sie, und der zweite Lauf aendert nichts", () => {
  // Pruefer 16.11.2026: ohne Sportart im neuen Text las der zweite Lauf den Ersatz ueber
  // die Hauptsportart als Lauf und ersetzte ihn in der Laufpause noch einmal.
  const sperre = sperreAus(PAUSE().liste, HEUTE);
  const zeilen = [zeile("2026-11-17", "am", "hit", 60, "VO2max-Intervalle 5×4 Min", "Auf dem Rad: 5×4 Min hart, 3 Min locker dazwischen.")];
  const eins = wendeSperreAn(zeilen, sperre, OPTS);
  assert.match(eins.zeilen[0].title, /^Locker statt «VO2max-Intervalle 5×4 Min»$/);
  assert.match(eins.zeilen[0].detail, /locker auf dem Rad im Grundlagenbereich/);
  assert.equal(wendeSperreAn(eins.zeilen, sperre, OPTS).geaendert.length, 0);
});

test("/plan sagt, warum auch die Radeinheiten locker sind, und Tests kommen erst eine Woche nach dem Abschluss", () => {
  const pause = beschwerdenHinweise(PAUSE().liste, HEUTE).join(" ");
  assert.match(pause, /Solange schon das Gehen schmerzt, sind auch die anderen Einheiten locker\./);
  const ohneBeine = beschwerdenHinweise(ok(melde(null, { action: "report", ort: "rechte Schulter", sportarten: ["schwimmen"], alltagSchmerzfrei: false })).liste, HEUTE).join(" ");
  assert.doesNotMatch(ohneBeine, /anderen Einheiten locker/, "eine Schulter sperrt die anderen Sportarten nicht");
  // Womit die Bremse endet UND wann das naechste Mal geprueft wird (Auftrag 22.12.2026, Abschnitt 9):
  // derselbe Tag, an dem der Coach die Abklaerung von sich aus empfiehlt.
  const grenze = shiftIsoDate("2026-11-12", ABKLAERUNG_NACH_TAGEN);
  assert.ok(pause.includes(`sobald Gehen und Hüpfen wieder schmerzfrei sind. Ist es bis ${grenze.slice(8)}.${grenze.slice(5, 7)}. nicht besser, lass die Stelle von einer Fachperson ansehen.`), pause);
  const danach = beschwerdenHinweise(PAUSE().liste, grenze).join(" ");
  assert.match(danach, /Das dauert jetzt über zwei Wochen: Lass die Stelle von einer Fachperson ansehen\./);
  assert.doesNotMatch(danach, /Ist es bis/, "kein Tag, der schon vorbei ist");
  // Pruefer 16.11.2026: «harte Einheiten und Tests frühestens ab» nannte fuer Tests einen
  // Tag, den die Sperre nicht einhaelt (Abschluss fruehestens dann, Test eine Woche spaeter).
  const locker = ok(melde(PAUSE().liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, HEUTE));
  const tag = (iso) => `${iso.slice(8)}.${iso.slice(5, 7)}.`.replace(/\./g, "\\.");
  const saetze = (ab) => new RegExp(`harte Einheiten frühestens ab ${tag(ab)}, Tests ab ${tag(shiftIsoDate(ab, TEST_NACH_ABSCHLUSS_TAGE))}`, "i");
  // Im Laufen seit dem 23.12.2026 erst nach dem Wiederaufbau (vier Stufen), sonst nach der schmerzfreien Woche.
  assert.match(beschwerdenHinweise(locker.liste, HEUTE).join(" "), saetze(shiftIsoDate(HEUTE, 4 * 7)));
  const schulter = ok(melde(null, { action: "report", ort: "rechte Schulter", sportarten: ["schwimmen"], alltagSchmerzfrei: false }));
  const schulterLocker = ok(melde(schulter.liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, HEUTE));
  assert.match(beschwerdenHinweise(schulterLocker.liste, HEUTE).join(" "), saetze(shiftIsoDate(HEUTE, LOCKER_MINDESTENS_TAGE)));
  const ersatz = wendeSperreAn([zeile("2026-11-18", "am", "hit", 40, "Intervalle im Lauf", "6×800 m.")], sperreAus(locker.liste, HEUTE), OPTS).zeilen[0];
  // Der Ersatz selbst nennt kein Datum mehr (lib/nurAusfuehrung.ts) — das sagt der Hinweis oben.
  assert.doesNotMatch(ersatz.detail, /Tests ab|frühestens/);
});

test("ein harter Lauf, wenn nur Langlauf pausiert: der Ersatz nennt das Laufen, und der zweite Lauf aendert nichts", () => {
  // Pruefer 16.11.2026: ohne «beim Laufen» im Text las der zweite Lauf den Ersatz ueber die
  // Hauptsportart (Langlauf, pausiert) und ersetzte ihn noch einmal.
  const ski = ok(melde(null, { action: "report", ort: "linke Wade", sportarten: ["ski"], alltagSchmerzfrei: false }));
  const sperre = sperreAus(ski.liste, HEUTE);
  assert.ok(sperre.beine);
  const opts = { heute: HEUTE, hauptsport: "ski", ersatz: "rad" };
  const eins = wendeSperreAn([zeile("2026-11-17", "am", "hit", 50, "Intervalle 6×800 m", "Laufen: 6×800 m im 10-km-Tempo, 2 Min Trabpause.")], sperre, opts);
  assert.match(eins.zeilen[0].title, /^Locker statt «Intervalle 6×800 m»$/);
  assert.match(eins.zeilen[0].detail, /locker beim Laufen im Grundlagenbereich/);
  assert.equal(wendeSperreAn(eins.zeilen, sperre, opts).geaendert.length, 0);
});

test("im «nur locker» nennen Auftrag und Ablehnung fuer Tests den Tag eine Woche nach dem Abschluss", () => {
  // Pruefer 16.11.2026: Auftrag und sperrVerstoss nannten fuer Tests den Tag `ab`, den die Sperre nicht einhaelt.
  // Im Laufen beginnt die Zeit mit Intensitaet seit dem 23.12.2026 nach dem Wiederaufbau (vier Stufen).
  const schwimmen = ok(melde(null, { action: "report", ort: "rechte Schulter", sportarten: ["schwimmen"], alltagSchmerzfrei: false }));
  const faelle = [
    { liste: PAUSE().liste, tage: 4 * 7, opts: OPTS, test: "Feldtest — 5 km", hart: ["Intervalle im Lauf", "6×800 m."] },
    { liste: schwimmen.liste, tage: LOCKER_MINDESTENS_TAGE, opts: { heute: HEUTE, hauptsport: "schwimmen", ersatz: "rad" }, test: "CSS-Test Schwimmen", hart: ["Schwimmen — 10×100 m hart", "10×100 m."] },
  ];
  for (const f of faelle) {
    const locker = ok(melde(f.liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, HEUTE));
    const ab = shiftIsoDate(HEUTE, f.tage);
    const testAb = shiftIsoDate(ab, TEST_NACH_ABSCHLUSS_TAGE);
    const auftrag = beschwerdenAuftrag(locker.liste, HEUTE);
    assert.ok(auftrag.includes(`kein Test (nicht vor dem ${testAb})`), auftrag);
    const sperre = sperreAus(locker.liste, HEUTE);
    const test = sperrVerstoss({ date: "2026-11-19", title: f.test, detail: "", sessionTyp: "schwelle", durationMin: 40 }, sperre, f.opts);
    assert.match(test, new RegExp(`ein Test frühestens eine Woche nach dem Abschluss, also nicht vor dem ${testAb}`));
    const hart = sperrVerstoss({ date: "2026-11-19", title: f.hart[0], detail: f.hart[1], sessionTyp: "hit", durationMin: 40 }, sperre, f.opts);
    assert.match(hart, new RegExp(`keine harten Einheiten, Antritte oder Steigerungen vor dem ${ab}, Tests eine Woche nach dem Abschluss`));
  }
});

test("die Familie der Hauptsportart steht an einer Stelle", () => {
  assert.equal(familieDerHauptsportart("laufsport"), "lauf");
  assert.equal(familieDerHauptsportart("hyrox"), "lauf");
  assert.equal(familieDerHauptsportart("mtb"), "rad");
  assert.equal(familieDerHauptsportart("ski"), "ski");
  assert.equal(familieDerHauptsportart("triathlon"), null);
  assert.equal(familieDerHauptsportart(undefined), null);
  assert.equal(familieDerHauptsportart("unbekannt"), null);
});

// ── Kraft bei einer Beschwerde an den Beinen (17.11.2026, Entscheid Fynn ueber die Koordination) ──
//
// Anlass: Erichs Plan hatte am 17. und 18.11. Ausfallschritte und Kniebeugen mit 55 kg,
// waehrend das Gehen mit der Wade noch schmerzte. In der Pause (oder bei einem Warnzeichen)
// nur Oberkoerper und Rumpf, in «nur locker» leichte Beinkraft, schwere erst nach dem Abschluss.

const KRAFT_WOCHE = () => [
  zeile("2026-11-17", "pm", "kraft", 40, "Kraft — präventiv", "Ausfallschritte 3×8/Bein, RDL 2×8, Liegestütze 3×10, Unterarmstütz."),
  zeile("2026-11-18", "pm", "kraft", 42, "Kraft — Maximalkraft abends", "Squat 55 kg 4×5, RDL moderat 3×8, Liegestütze 3×10."),
  zeile("2026-11-19", "pm", "kraft", 30, "Kraft — Oberkörper", "Liegestütze, Klimmzüge, Rudern mit Band, Unterarmstütz."),
  zeile("2026-11-20", "pm", "kraft", 35, "Kraft — präventiv, Eigengewicht", "Kniebeuge zum Stuhl 2×12, Brücke 2×15, Plank."),
];

test("Pause an der Wade: Kraft nur fuer Oberkoerper und Rumpf, gleiche Dauer, und ein zweiter Lauf aendert nichts", () => {
  const sperre = sperreAus(PAUSE().liste, HEUTE);
  assert.equal(sperre.kraft?.stufe, "ohneBeine");
  const r = wendeSperreAn(KRAFT_WOCHE(), sperre, OPTS);
  const nach = Object.fromEntries(r.zeilen.map((z) => [z.date, z]));
  for (const d of ["2026-11-17", "2026-11-18", "2026-11-20"]) {
    assert.equal(nach[d].title, "Kraft Oberkörper und Rumpf — linke Wade", d);
    assert.equal(nach[d].sessionTyp, "kraft", d);
    assert.match(nach[d].detail, /ohne Beinübungen/, d);
  }
  assert.equal(nach["2026-11-18"].durationMin, 42);
  assert.equal(nach["2026-11-19"].title, "Kraft — Oberkörper", "nur Oberkoerper bleibt stehen");
  assert.equal(wendeSperreAn(r.zeilen, sperre, OPTS).geaendert.length, 0);
});

test("«nur locker» an der Wade: schwere Beinkraft wird leicht, leichte bleibt, und die Kraft ohne Beine von vorher auch", () => {
  const locker = ok(melde(PAUSE().liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, HEUTE));
  const sperre = sperreAus(locker.liste, HEUTE);
  assert.equal(sperre.kraft?.stufe, "leicht");
  const zeilen = [
    zeile("2026-11-18", "pm", "kraft", 42, "Kraft — Maximalkraft abends", "Kniebeuge 4×5 bei 85 %, Kreuzheben 3×5."),
    zeile("2026-11-19", "pm", "kraft", 35, "Kraft — präventiv, Eigengewicht", "Kniebeuge zum Stuhl 2×12, Brücke 2×15, Plank."),
    zeile("2026-11-20", "pm", "kraft", 30, "Kraft Oberkörper und Rumpf — linke Wade", "Liegestütze, Rudern."),
  ];
  const r = wendeSperreAn(zeilen, sperre, OPTS);
  assert.deepEqual(r.geaendert.map((g) => g.zeile.date), ["2026-11-18"]);
  assert.equal(r.zeilen[0].title, "Kraft leicht — linke Wade");
  assert.match(r.zeilen[0].detail, /über 3 von 10/);
  assert.equal(wendeSperreAn(r.zeilen, sperre, OPTS).geaendert.length, 0);
  // Wird es wieder schlechter, weicht auch die leichte Kraft.
  const wieder = sperreAus(PAUSE().liste, HEUTE);
  assert.equal(wendeSperreAn(r.zeilen, wieder, OPTS).zeilen[0].title, "Kraft Oberkörper und Rumpf — linke Wade");
});

test("Kraft an einer Stelle ausserhalb der Beine und nach dem Abschluss: der Code fasst sie nicht an", () => {
  const schulter = ok(melde(null, { action: "report", ort: "rechte Schulter", sportarten: ["schwimmen"], alltagSchmerzfrei: false }));
  const s = sperreAus(schulter.liste, HEUTE);
  assert.equal(s.kraft, null);
  assert.equal(wendeSperreAn(KRAFT_WOCHE(), s, OPTS).geaendert.length, 0);
  // Abgeschlossen (aus «nur locker», eine Woche spaeter): schwere Beinkraft ist wieder erlaubt.
  const p = ok(melde(null, { action: "report", ort: "rechtes Knie", sportarten: ["lauf"], alltagSchmerzfrei: false, seit: "2026-11-01" }, "2026-11-01"));
  const l = ok(melde(p.liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, "2026-11-03"));
  const zu = ok(melde(l.liste, { action: "close" }, "2026-11-10"));
  assert.equal(sperreAus(zu.liste, HEUTE).kraft, null);
});

test("die Kraft der Sperre zaehlt weiter als Kraft der Woche und nie als schwere Beinkraft", async () => {
  const { istKraftZeile } = await import("../lib/wochenvertrag.ts");
  const { istSchwereBeinkraft } = await import("../lib/kraftAbstand.ts");
  const ohne = wendeSperreAn(KRAFT_WOCHE().slice(1, 2), sperreAus(PAUSE().liste, HEUTE), OPTS).zeilen[0];
  const locker = ok(melde(PAUSE().liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, HEUTE));
  const leicht = wendeSperreAn([zeile("2026-11-18", "pm", "kraft", 42, "Maximalkraft Beine", "Kniebeuge 4×5 bei 85 %.")], sperreAus(locker.liste, HEUTE), OPTS).zeilen[0];
  assert.equal(leicht.title, "Kraft leicht — linke Wade");
  for (const z of [ohne, leicht]) {
    assert.equal(istKraftZeile(z), true, z.title);
    assert.equal(istSchwereBeinkraft(z), false, z.title);
  }
});

test("Coach, Planung und /plan sagen zur Kraft dasselbe, was der Code durchsetzt", () => {
  const pause = PAUSE();
  assert.match(beschwerdenAuftrag(pause.liste, HEUTE), /Kraft nur für Oberkörper und Rumpf, keine Beinübungen/);
  assert.match(beschwerdenBlock(pause.liste, HEUTE), /Kraft nur für Oberkörper und Rumpf, keine Beinübungen/);
  assert.match(beschwerdenHinweise(pause.liste, HEUTE).join(" "), /Kraft nur für Oberkörper und Rumpf\./);
  const locker = ok(melde(pause.liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, HEUTE));
  assert.match(beschwerdenAuftrag(locker.liste, HEUTE), /Beinkraft nur leicht/);
  assert.match(beschwerdenHinweise(locker.liste, HEUTE).join(" "), /Beinkraft vorerst nur leicht\./);
  const schulter = ok(melde(null, { action: "report", ort: "rechte Schulter", sportarten: ["schwimmen"], schmerzBelastung: 5 }));
  assert.match(beschwerdenAuftrag(schulter.liste, HEUTE), /Kraft bleibt, aber ohne Übungen, die die Stelle belasten/);
  const warn = ok(melde(null, { action: "report", art: "warnzeichen", ort: "Brustschmerz", stufe: "pause" }));
  assert.match(beschwerdenAuftrag(warn.liste, HEUTE), /KEIN TRAINING an jedem Tag dieses Plans, auch keine Kraft/);
});

test("was der Code in den Plan schreibt, liest ein Athlet: Umlaute, keine internen Woerter, keine Diagnose", () => {
  const sperre = sperreAus(PAUSE().liste, HEUTE);
  const texte = [
    ...wendeSperreAn(WOCHE(), sperre, OPTS).geaendert.flatMap((g) => [g.ersatz.title, g.ersatz.detail]),
    ...wendeSperreAn(WOCHE(), sperre, { ...OPTS, ersatz: "offen" }).geaendert.flatMap((g) => [g.ersatz.title, g.ersatz.detail]),
    ...wendeSperreAn(ERICH_WOCHE(), sperre, OPTS).geaendert.flatMap((g) => [g.ersatz.title, g.ersatz.detail]),
    ...wendeSperreAn(KRAFT_WOCHE(), sperre, OPTS).geaendert.flatMap((g) => [g.ersatz.title, g.ersatz.detail]),
    ...wendeSperreAn(
      [zeile("2026-11-18", "pm", "kraft", 42, "Maximalkraft Beine", "Kniebeuge 4×5 bei 85 %.")],
      sperreAus(ok(melde(PAUSE().liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true })).liste, HEUTE),
      OPTS,
    ).geaendert.flatMap((g) => [g.ersatz.title, g.ersatz.detail]),
    ...beschwerdenHinweise(PAUSE().liste, HEUTE),
    abklaerungText(PAUSE().eintrag),
  ];
  for (const t of texte) {
    assert.doesNotMatch(t, /manage_injury|update_athlete|Beschwerde b[0-9a-f]{5}|R-\d|Abschnitt|Framework|z1z2|\bstufe\b/i, t);
    assert.doesNotMatch(t, /\b(?:fuer|waehrend|koennen|aerztlich|spuerst|hoer)\b/, `Umschrift statt Umlaut: ${t}`);
    assert.doesNotMatch(t, /ß/, t);
    assert.doesNotMatch(t, /Zerrung|Faserriss|Entzündung/i, t);
  }
});

// ── Welche Sportart ist eine Planzeile? ──────────────────────────────────────

test("die Sportart einer Planzeile: Titelkopf vor Zusammenhang, Zeichen im Text, sonst die Hauptsportart", () => {
  const f = (title, detail = "", sessionTyp = "z1z2", haupt = "laufsport", watchSport = null) => [...familienDerZeile({ date: HEUTE, title, detail, sessionTyp, watchSport }, haupt).familien].sort().join("+");
  assert.equal(f("Lockerer Grundlagenlauf — Antritte am Ende"), "lauf");
  assert.equal(f("Lockeres Rad Z2 — Tag vor dem Long Run"), "rad");
  assert.equal(f("Lockerer Lauf (Ersatz für MX)"), "lauf");
  assert.equal(f("Lockeren Lauf statt Fussballtraining"), "lauf");
  assert.equal(f("VO2max — Kurzintervalle", "3 Serien bei 3:50/km, dazwischen traben.", "hit"), "lauf", "die Pace je Kilometer verraet den Lauf");
  assert.equal(f("VO2max — Kurzintervalle", "3 Sätze 8×40 s, Trittfrequenz 95–105.", "hit", "radsport"), "rad");
  assert.equal(f("Schwelleneinheit", "", "schwelle", "radsport"), "rad", "ohne Hinweis zaehlt die Hauptsportart");
  assert.equal(f("Schwelleneinheit", "", "schwelle", "triathlon"), "", "bei Triathlon ist das kein Rueckschluss");
  assert.equal(f("Kraft — Maximalkraft abends", "Kniebeuge, RDL.", "kraft"), "kraft");
  assert.equal(f("Krafttraining + Lockere Ausfahrt", "", "kraft", "radsport"), "kraft+rad");
  assert.equal(f("Grundlage morgens — Negative Split + Maximalkraft abends", "", "z1z2", "laufsport"), "lauf", "eine Ausdauerzeile ohne Sportart im Titel: die Hauptsportart");
  assert.equal(f("Lockere Ausfahrt"), "rad", "eine Ausfahrt ist auch bei einem Laeufer eine Radfahrt");
  assert.equal(f("Einheit", "", "z1z2", "laufsport", "cycling"), "rad", "die Sportart der Uhr zaehlt");
  assert.equal(f("Wettkampf: Stadtlauf Halbmarathon", "", "wettkampf"), "lauf");
});

test("ein Test wird am Titel erkannt, nie an der Beschreibung", () => {
  assert.equal(istTestZeile({ title: "Feldtest — 20-Min-Zeitfahren" }), true);
  assert.equal(istTestZeile({ title: "Rampentest" }), true);
  assert.equal(istTestZeile({ title: "Stretching nach dem Test" }), true, "steht «Test» im Titel, zaehlt er — Stretching faellt vorher als schonend heraus");
  assert.equal(istTestZeile({ title: "Lockerer Lauf" }), false);
  assert.equal(istTestZeile({ title: "Locker statt «Feldtest»" }), false, "der eigene Ersatz ist kein Test mehr");
  // …und die Sperre fasst eine Dehn-Einheit nie an, auch wenn «Test» im Titel steht.
  const sperre = sperreAus(PAUSE().liste, HEUTE);
  assert.equal(sperrVerstoss({ date: "2026-11-18", title: "Stretching nach dem Test", detail: "Nach dem 6-Minuten-Lauf.", sessionTyp: "z1z2" }, sperre, OPTS), null);
});

test("unbekannte Sportart bei einer Ausdauereinheit: im Zweifel gesperrt", () => {
  const sperre = sperreAus(PAUSE().liste, HEUTE);
  const r = wendeSperreAn([zeile("2026-11-18", "ganztags", "hit", 50, "Schlüsseleinheit der Woche", "4×4 Min hart.", { arbeitMin: 16 })], sperre, { heute: HEUTE, hauptsport: "triathlon", ersatz: "rad" });
  assert.equal(r.geaendert.length, 1, "ein Intervall mit unklarer Sportart bleibt nicht stehen, wenn Laufen pausiert");
});

// ── Fuer das Chat-Werkzeug und den Neuaufbau ─────────────────────────────────

test("sperrVerstoss nennt Grund und Kennung; was erlaubt ist, gibt null", () => {
  const a = PAUSE();
  const sperre = sperreAus(a.liste, HEUTE);
  const v = sperrVerstoss({ date: "2026-11-18", title: "Lockerer Dauerlauf", detail: "45 Min.", sessionTyp: "z1z2" }, sperre, OPTS);
  assert.match(v, /Laufen pausiert wegen «linke Wade»/);
  assert.match(v, new RegExp(a.eintrag.id));
  assert.equal(sperrVerstoss({ date: "2026-11-18", title: "Lockere Ausfahrt", detail: "60 Min Rad.", sessionTyp: "z1z2" }, sperre, OPTS), null);
  // Kraft an der Wade: nur Oberkoerper und Rumpf (seit 17.11.2026); ausdruecklich ohne Beine ist erlaubt.
  assert.match(sperrVerstoss({ date: "2026-11-18", title: "Kraft", detail: "", sessionTyp: "kraft" }, sperre, OPTS), /nur Kraft für Oberkörper und Rumpf, keine Beinübungen/);
  assert.equal(sperrVerstoss({ date: "2026-11-18", title: "Kraft — Oberkörper", detail: "Liegestütze, Rudern.", sessionTyp: "kraft" }, sperre, OPTS), null);
  assert.equal(sperrVerstoss({ date: "2026-11-18", title: "Ruhetag", detail: "", sessionTyp: "ruhe" }, sperre, OPTS), null);
  assert.equal(sperrVerstoss({ date: "2026-11-10", title: "Lockerer Dauerlauf", detail: "", sessionTyp: "z1z2" }, sperre, OPTS), null, "ein vergangener Tag");
  // Fuenf Laeufe und seit dem 17.11.2026 die Kraft mit Ausfallschritten am 17.11.
  assert.equal(sperrVerstoesseImVorschlag(WOCHE(), a.liste, OPTS).length, 6);
  assert.deepEqual(sperrVerstoesseImVorschlag(WOCHE(), null, OPTS), []);
});

// ── Kontext, Auftrag, Hinweise ───────────────────────────────────────────────

test("ohne offene Beschwerde gibt es keinen Block und keinen Auftrag", () => {
  assert.equal(beschwerdenBlock(null, HEUTE), "");
  assert.equal(beschwerdenAuftrag(null, HEUTE), "");
  assert.deepEqual(beschwerdenHinweise(null, HEUTE), []);
  const nurBeobachten = ok(melde(null, { action: "report", ort: "Achillessehne", sportarten: ["lauf"], schmerzBelastung: 2, alltagSchmerzfrei: true }));
  assert.match(beschwerdenBlock(nurBeobachten.liste, HEUTE), /BEOBACHTEN/);
  assert.equal(beschwerdenAuftrag(nurBeobachten.liste, HEUTE), "", "beobachten sperrt nichts — die Planung braucht keinen Auftrag");
});

test("der Block nennt Kennung, Stufe, naechsten Schritt und die Grenze «keine Diagnose»", () => {
  const a = PAUSE();
  const block = beschwerdenBlock(a.liste, HEUTE);
  assert.match(block, new RegExp(`\\[${a.eintrag.id}\\] «linke Wade»`));
  assert.match(block, /PAUSE für Laufen —/);
  assert.doesNotMatch(block, /Fussball/, "ein Laeufer liest nicht von Fussball, auch wenn er mitgesperrt ist");
  assert.match(block, /alltagSchmerzfrei und belastungstestSchmerzfrei/);
  assert.match(block, /keine Diagnose/);
  const auftrag = beschwerdenAuftrag(a.liste, HEUTE);
  assert.match(auftrag, /Laufen PAUSIERT/);
  assert.match(auftrag, /an KEINEM Tag/);
  assert.match(auftrag, /Der Code ersetzt jede Zeile/);
});

test("nach drei Tagen ohne Meldung fragt der Coach nach; nach zwei Wochen empfiehlt er die Abklaerung", () => {
  const a = PAUSE();
  assert.doesNotMatch(beschwerdenBlock(a.liste, "2026-11-16"), /frag nach dem Stand/);
  // Seit R-141/R-151 nur, solange nicht schon eine Frage offen ist: sonst fragt jede Nachricht dasselbe.
  assert.match(beschwerdenBlock(a.liste, "2026-11-18"), /frag nach dem Stand, ausser <gespraechsfaden> nennt die Stelle als schon gefragt/);
  const spaet = shiftIsoDate("2026-11-12", ABKLAERUNG_NACH_TAGEN);
  assert.equal(abklaerungFaellig(a.liste, shiftIsoDate(spaet, -1)).length, 0);
  assert.equal(abklaerungFaellig(a.liste, spaet).length, 1);
  assert.match(beschwerdenBlock(a.liste, spaet), /Abklärung bei einer Fachperson/);
  const empfohlen = a.liste.map((b) => ({ ...b, abklaerungEmpfohlenAm: spaet }));
  assert.equal(abklaerungFaellig(empfohlen, shiftIsoDate(spaet, 3)).length, 0, "einmal je Beschwerde");
  assert.match(abklaerungText(a.eintrag), /Fachperson/);
});

// ── Verdrahtung: jeder Schreibweg kennt die Sperre ───────────────────────────

const quelle = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("jeder Weg, der Planzeilen schreibt, kennt die Sperre", () => {
  const plan = quelle("lib/plan.ts");
  // Neuaufbau: Auftrag am Kontextende, Verstoesse im Zweitversuch, Sperre vor dem Schreiben, Netz danach.
  assert.match(plan, /beschwerdenAuftrag\(profile\.beschwerden, today\)/);
  assert.match(plan, /sperrVerstoesseImVorschlag\(/);
  const vorSchreiben = plan.indexOf("wendeSperreAn(frei, beschwerdenSperre");
  const schreiben = plan.indexOf("await replacePlannedWorkouts(", vorSchreiben);
  const danach = plan.indexOf("await setzeSperreDurch(userId, { heute: today })", schreiben);
  assert.ok(vorSchreiben > 0 && schreiben > vorSchreiben && danach > schreiben, "die Sperre steht nicht um das Schreiben des Plans");
  // Chat-Werkzeug: lehnt ab.
  assert.match(quelle("lib/planEditTool.ts"), /sperrVerstoss\(/);
  // Planpflege: Netz und Ausloeser.
  const review = quelle("app/api/cron/plan-review/route.ts");
  assert.match(review, /pflegeBeschwerden\(userId/);
  assert.match(review, /beschwerdenGeaendertAm\(planProfil\.beschwerden\)/);
  // Proaktiver Lauf: das Netz zwischen den Planlaeufen, VOR dem Uhr-Aufhol-Netz (was ersetzt
  // wird, soll von der Uhr, bevor fuer denselben Tag etwas Neues hinaufgeht).
  const proaktiv = quelle("lib/proactive.ts");
  const sperre = proaktiv.indexOf("if (hatSperre(profile, todayIso)) await setzeSperreDurch(userId, { profil: profile });");
  const uhr = proaktiv.indexOf("await dispatchWatchSync(userId);");
  assert.ok(sperre > 0 && uhr > sperre, "der proaktive Lauf setzt die Sperre nicht vor dem Uhr-Netz durch");
  // /plan sagt dem Athleten, warum aus dem Lauf eine Radfahrt wurde.
  assert.match(quelle("app/plan/page.tsx"), /beschwerdenHinweise\(profile\.beschwerden, today\)/);
});

test("der Coach hat das Werkzeug, die Regel und den Block — und merkt eine Beschwerde nicht mehr nur im Gedaechtnis", () => {
  const coach = quelle("lib/coach.ts");
  assert.match(coach, /SCHMERZ UND VERLETZUNG:[^\n]*manage_injury 'report'/);
  assert.match(coach, /KEINE DIAGNOSE, auch nicht auf direkte Frage/);
  assert.match(coach, /beschwerdenBlock\(profile\.beschwerden, today\)/);
  assert.doesNotMatch(coach, /Dazu gehoeren Beschwerden und Verletzungen samt Verlauf/, "die alte Anweisung schickte Verletzungen ins Gedaechtnis");
  assert.match(coach, /NICHT hinein gehoeren: eine AKTUELLE Beschwerde oder Verletzung/);
  const werkzeuge = quelle("lib/coachTools.ts");
  assert.match(werkzeuge, /INJURY_TOOL,/);
  assert.match(werkzeuge, /executeInjuryTool\(userId/);
  assert.match(quelle("lib/engines/speicherBehauptung.ts"), /"manage_injury",/, "eine Ablehnung des Werkzeugs muss das Nachfassen sehen");
  for (const p of ["lib/chatbot.ts", "app/api/coach/route.ts"]) assert.match(quelle(p), /pruefeBeschwerdeBehauptung\(rundenText/, p);
});

// ── Gegen die lokale Datenbank ───────────────────────────────────────────────

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const z of ENV.split(String.fromCharCode(10))) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const konten = [];
let db, users, athleteProfiles, plannedWorkouts, eq, repo;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles, plannedWorkouts } = await import("../db/schema.ts"));
  ({ eq } = await import("drizzle-orm"));
  repo = await import("../lib/repo.ts");
}
after(async () => {
  if (!LOKAL) return;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

async function konto({ sport = "laufsport", secondarySports = ["radsport"] } = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `beschwerde-${id}@test.invalid`, name: "Beschwerde", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(athleteProfiles).values({ userId: id, sport, secondarySports, level: "amateur", weeklyGoalHours: 8, coachIntroCompleted: true, planPhaseLabel: "Aufbau" });
  return id;
}
/** Eine Woche ab morgen: Intervalle (am) + Kraft (pm), Lauf, vereinbarter Lauf, Rad. */
async function schreibePlan(id) {
  const heute = todayIsoZurich();
  const t = (n) => shiftIsoDate(heute, n);
  const setze = (date, slot, sessionTyp, durationMin, title, mehr = {}) =>
    repo.setPlannedWorkout(id, date, { day: weekdayShortZurich(date), title, detail: `${title} — Text.`, slot, sessionTyp, durationMin, note: "Test", ...mehr });
  await setze(t(1), "am", "hit", 60, "Intervalle im Lauf", { arbeitMin: 20 });
  await setze(t(1), "pm", "kraft", 40, "Kraft abends");
  await setze(t(2), "ganztags", "z1z2", 50, "Lockerer Lauf");
  await setze(t(3), "ganztags", "z1z2", 85, "Langer Grundlauf", { vereinbart: true });
  await setze(t(4), "ganztags", "z1z2", 60, "Lockere Ausfahrt");
  return { heute, t };
}
const zeilenVon = async (id) => (await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, id))).sort((a, b) => `${a.date}${a.slot}`.localeCompare(`${b.date}${b.slot}`));

test("das Werkzeug meldet die Pause, ersetzt die Laeufe sofort und loest den Pin des vereinbarten Laufs", { skip: !LOKAL }, async () => {
  const { executeInjuryTool } = await import("../lib/injuryTool.ts");
  const id = await konto();
  const { t } = await schreibePlan(id);
  const antwort = await executeInjuryTool(id, { action: "report", ort: "linke Wade", sportarten: ["lauf"], alltagSchmerzfrei: false, notiz: "Stich beim Lauf" });
  assert.match(antwort, /Beschwerde gespeichert: «linke Wade»/);
  assert.match(antwort, /PAUSE für lauf/);
  assert.match(antwort, /auch auf dem Rad und im Ersatztraining keine harte Einheit: der Code ersetzt sie durch lockere/, "das Gehen schmerzt: das Werkzeug sagt es dem Coach");
  assert.match(antwort, /keinen Hüpftest und keine Sprünge in einen Plantext/, "was der Code nicht ersetzt, ist ein Auftrag an den Coach");
  // Drei Laeufe und die Krafteinheit am Abend (an der Wade nur Oberkoerper und Rumpf, seit 17.11.2026).
  assert.match(antwort, /Im Plan sofort ersetzt \(4\)/);
  assert.match(antwort, /Kraft nur für Oberkörper und Rumpf, keine Beinübungen/);
  const zeilen = await zeilenVon(id);
  const am = (d, slot) => zeilen.find((z) => z.date === d && z.slot === slot);
  assert.match(am(t(1), "am").title, /^Locker aufs Rad statt Laufen/);
  assert.equal(am(t(1), "am").sessionTyp, "z1z2");
  assert.equal(am(t(1), "am").arbeitMin, null);
  assert.equal(am(t(1), "pm").title, "Kraft Oberkörper und Rumpf — linke Wade", "die Abendeinheit des Doppeltags bleibt Kraft, ohne Beine");
  assert.equal(am(t(1), "pm").sessionTyp, "kraft");
  assert.match(am(t(2), "ganztags").title, /^Locker aufs Rad statt Laufen/);
  assert.match(am(t(3), "ganztags").title, /^Locker aufs Rad statt Laufen/);
  assert.equal(am(t(3), "ganztags").pinned, false, "der Ersatz ist keine Abmachung");
  assert.equal(am(t(3), "ganztags").durationMin, 85);
  assert.equal(am(t(4), "ganztags").title, "Lockere Ausfahrt");
  assert.equal(zeilen.length, 5, "es kommt keine Zeile dazu");
  const profil = await repo.getAthleteProfile(id);
  assert.equal(profil.beschwerden.length, 1);
  assert.equal(profil.beschwerden[0].stufe, "pause");

  // Das Chat-Werkzeug setzt jetzt keinen Lauf mehr — und sagt, warum.
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const edit = await executePlanEditTool(id, { operations: [{ action: "set", date: t(5), title: "Lockerer Dauerlauf", detail: "40 Min locker laufen.", sessionTyp: "z1z2", durationMin: 40 }] });
  assert.match(edit, /^Nichts geändert/);
  assert.match(edit, /Laufen pausiert wegen «linke Wade»/);
  assert.equal((await zeilenVon(id)).some((z) => z.date === t(5)), false);
  // Eine Radfahrt geht.
  const rad = await executePlanEditTool(id, { operations: [{ action: "set", date: t(5), title: "Lockere Ausfahrt", detail: "50 Min locker auf dem Rad.", sessionTyp: "z1z2", durationMin: 50 }] });
  assert.doesNotMatch(rad, /^Nichts geändert/);

  // Zu frueh abschliessen lehnt das Werkzeug ab, und das Nachfassen erkennt die Ablehnung.
  const zu = await executeInjuryTool(id, { action: "close" });
  assert.match(zu, /NICHT gespeichert/);
  const { istAblehnung } = await import("../lib/engines/speicherBehauptung.ts");
  assert.equal(istAblehnung(zu), true);
  assert.equal(istAblehnung(antwort), false);

  // Gehen schmerzfrei, der Belastungstest fehlt noch: die Laufpause bleibt, harte
  // Einheiten in den anderen Sportarten sind wieder planbar.
  const frei = await executeInjuryTool(id, { action: "update", alltagSchmerzfrei: true });
  assert.match(frei, /PAUSE für lauf/);
  assert.match(frei, /Gehen ist jetzt als schmerzfrei gemeldet/);
  assert.doesNotMatch(frei, /keine harte Einheit: der Code ersetzt/);
});

test("zwei Beschwerden an den Beinen: wird das Gehen nur bei einer schmerzfrei, bleibt die Bein-Sperre", { skip: !LOKAL }, async () => {
  // Pruefer 16.11.2026: das Werkzeug meldete «Intensität wieder planbar», obwohl die zweite Stelle die Sperre hielt.
  const { executeInjuryTool } = await import("../lib/injuryTool.ts");
  const id = await konto();
  await executeInjuryTool(id, { action: "report", ort: "linke Wade", sportarten: ["lauf"], alltagSchmerzfrei: false, notiz: "Stich" });
  await executeInjuryTool(id, { action: "report", ort: "rechtes Knie", sportarten: ["lauf"], alltagSchmerzfrei: false, notiz: "zieht auf der Treppe" });
  const frei = await executeInjuryTool(id, { action: "update", ort: "linke Wade", alltagSchmerzfrei: true });
  assert.match(frei, /Gehen ist für «linke Wade» als schmerzfrei gemeldet. Wegen «rechtes Knie» schmerzt das Gehen aber noch/);
  assert.doesNotMatch(frei, /Intensität wieder planbar/);
});

test("der Neuaufbau schreibt keinen Lauf in eine Laufpause — auch wenn das Modell ihn liefert", { skip: !LOKAL }, async () => {
  const { wendePlanAn } = await import("../lib/plan.ts");
  const { planFenster } = await import("../lib/planFenster.ts");
  const id = await konto();
  const heute = todayIsoZurich();
  const fenster = planFenster(new Date(), "neuaufbau");
  // Ein vereinbarter Lauf, der schon dasteht — der Neuaufbau laesst vereinbarte Zeilen sonst stehen.
  const pinTag = fenster.bis;
  await repo.setPlannedWorkout(id, pinTag, { day: weekdayShortZurich(pinTag), title: "Vereinbarter Long Run", detail: "100 Min.", sessionTyp: "z1z2", durationMin: 100, vereinbart: true });
  const r0 = wendeMeldungAn(null, { action: "report", ort: "linke Wade", sportarten: ["lauf"], stufe: "pause" }, heute);
  await repo.aendereBeschwerden(id, () => ({ liste: r0.liste, ergebnis: null }));
  const tage = [];
  for (let d = fenster.von; d < pinTag; d = shiftIsoDate(d, 1)) tage.push(d);
  const einheit = (date, i) => ({
    date,
    title: i % 2 === 0 ? "Lockerer Dauerlauf" : "Schwellenlauf 3×8 Min",
    detail: i % 2 === 0 ? "45 Min locker laufen." : "3×8 Min an der Schwelle, 4:30/km.",
    durationMin: i % 2 === 0 ? 45 : 60,
    sessionTyp: i % 2 === 0 ? "z1z2" : "schwelle",
    watchEligible: true,
    watchSport: "running",
    slot: null,
    startTime: null,
    arbeitMin: i % 2 === 0 ? null : 24,
  });
  const r = await wendePlanAn(id, { ok: true, workouts: tage.map(einheit), currentPhase: { label: "Aufbau", focus: "Grundlage" }, macroOutlook: [] }, false, [], fenster, "Test", new Date());
  assert.equal(r.ok, true, JSON.stringify(r));
  const zeilen = (await zeilenVon(id)).filter((z) => z.date >= fenster.von);
  assert.ok(zeilen.length >= tage.length);
  for (const z of zeilen) {
    if (z.sessionTyp === "ruhe" || z.sessionTyp === "kraft") continue;
    assert.match(z.title, /^Locker aufs Rad statt Laufen — linke Wade$/, `${z.date}: «${z.title}»`);
    assert.equal(z.sessionTyp, "z1z2");
    assert.equal(z.watchStatus, "none", "eine lockere Ersatzfahrt geht nicht als Lauf auf die Uhr");
  }
  const pin = zeilen.find((z) => z.date === pinTag && z.sessionTyp !== "kraft" && z.sessionTyp !== "ruhe");
  assert.ok(pin, "der vereinbarte Tag fehlt");
  assert.equal(pin.pinned, false);
});

test("setzeSperreDurch tut ohne Beschwerde nichts und ist nach einem Lauf fertig", { skip: !LOKAL }, async () => {
  const { setzeSperreDurch, pflegeBeschwerden, ersatzFuerAthlet } = await import("../lib/beschwerdenAblauf.ts");
  const id = await konto({ sport: "laufsport", secondarySports: [] });
  await schreibePlan(id);
  assert.deepEqual(await setzeSperreDurch(id), { ersetzt: [], fest: [], heuteGemacht: [] });
  const profil = await repo.getAthleteProfile(id);
  assert.equal(await ersatzFuerAthlet(id, profil, todayIsoZurich()), "offen", "ohne Rad im Profil und ohne Fahrt bleibt der Ersatz offen");
  const r0 = wendeMeldungAn(null, { action: "report", ort: "rechtes Knie", sportarten: ["lauf"], stufe: "pause" }, todayIsoZurich());
  await repo.aendereBeschwerden(id, () => ({ liste: r0.liste, ergebnis: null }));
  const eins = await setzeSperreDurch(id, { ohneUhr: true });
  // Drei Laeufe und die Krafteinheit (am Knie in der Pause ohne Beine, seit 17.11.2026).
  assert.equal(eins.ersetzt.length, 4);
  assert.ok((await zeilenVon(id)).some((z) => /^Ersatz ohne Laufen — rechtes Knie$/.test(z.title)));
  assert.deepEqual((await setzeSperreDurch(id, { ohneUhr: true })).ersetzt, [], "ein zweiter Lauf findet nichts mehr");
  // Die Pflege ruft dasselbe Netz und meldet vor Ablauf der zwei Wochen nichts.
  assert.deepEqual(await pflegeBeschwerden(id, { darfMelden: async () => true }), []);
});

test("im Protokoll steht der wahre Grund: offen «gemeldet», nach dem Abschluss die Rueckfaelle", { skip: !LOKAL }, async () => {
  const { setzeSperreDurch } = await import("../lib/beschwerdenAblauf.ts");
  const { ungemeldeteAenderungen } = await import("../lib/planProtokoll.ts");
  const heute = todayIsoZurich();
  const vor = (n) => shiftIsoDate(heute, -n);
  const lauf = { action: "report", ort: "linke Wade", sportarten: ["lauf"], alltagSchmerzfrei: false };
  const wiederFrei = { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true };
  const nach = (schritte) => schritte.reduce((liste, [e, tag]) => { const r = wendeMeldungAn(liste, e, tag); assert.equal(r.ok, true, r.grund); return r.liste; }, null);
  const zu = { action: "close", grund: "schmerzfrei" };
  const gruendeNach = async (liste) => {
    const id = await konto();
    const tag = shiftIsoDate(heute, 1);
    await repo.setPlannedWorkout(id, tag, { day: weekdayShortZurich(tag), title: "Intervalle im Lauf", detail: "6×800 m.", sessionTyp: "hit", durationMin: 40 });
    await repo.aendereBeschwerden(id, () => ({ liste, ergebnis: null }));
    assert.equal((await setzeSperreDurch(id, { ohneUhr: true })).ersetzt.length, 1);
    return (await ungemeldeteAenderungen(id)).filter((a) => a.quelle === "beschwerde").map((a) => a.grund);
  };
  assert.deepEqual(await gruendeNach(nach([[lauf, heute]])), ["Du hast «linke Wade» gemeldet. Was das belastet, fällt vorerst weg."]);
  const erledigt = nach([[lauf, vor(40)], [wiederFrei, vor(36)], [zu, vor(29)], [lauf, vor(26)], [wiederFrei, vor(22)], [zu, vor(15)], [lauf, vor(13)], [wiederFrei, vor(10)], [zu, vor(3)]]);
  const [grund, ...mehr] = await gruendeNach(erledigt);
  assert.equal(mehr.length, 0);
  assert.match(grund, /^«linke Wade» kam innert acht Wochen zum zweiten Mal zurück \(am \d\d\.\d\d\. und am \d\d\.\d\d\.\)\. Harte Einheiten im Laufen/);
  assert.doesNotMatch(grund, /gemeldet/);
});

test("planRefreshNeed: eine neue Beschwerde ist ein Ausloeser, eine schon eingeplante nicht", async () => {
  const { planRefreshNeed } = await import("../lib/plan.ts");
  const geplant = new Date("2026-11-14T10:00:00Z");
  const profil = { coachIntroCompleted: true, planLastRegeneratedAt: geplant, planLastAttemptAt: geplant, trainingSkeleton: null, settingsChangedAt: null };
  const args = (b) => [profil, "2026-11-29", "2026-11-15", [], [], false, [{ date: "2026-11-14" }], 5, [], null, [], b];
  assert.equal(planRefreshNeed(...args(null)).needed, false);
  assert.equal(planRefreshNeed(...args(new Date("2026-11-13T10:00:00Z"))).needed, false, "vor der letzten Planung gemeldet: schon eingeplant");
  const neu = planRefreshNeed(...args(new Date("2026-11-15T08:00:00Z")));
  assert.equal(neu.needed, true);
  assert.match(neu.reason, /Beschwerde/);
  // Seit der Aenderung schon versucht und gescheitert: nicht bei jedem Lauf neu bezahlen.
  const versucht = { ...profil, planLastAttemptAt: new Date("2026-11-15T09:00:00Z") };
  assert.equal(planRefreshNeed(versucht, "2026-11-29", "2026-11-15", [], [], false, [{ date: "2026-11-14" }], 5, [], null, [], new Date("2026-11-15T08:00:00Z")).needed, false);
});

test("planRefreshNeed: eine Einheit ohne Aufzeichnung ist kein Ausfall, ein gemeldeter schon", async () => {
  // Pruefer, 15.11.2026: Kontext und Tageslage sagten seit dem Umbau "keine Aufzeichnung",
  // der Planlauf baute wegen derselben Einheit trotzdem neu auf.
  const { planRefreshNeed } = await import("../lib/plan.ts");
  const geplant = new Date("2026-11-13T05:00:00Z");
  const profil = { coachIntroCompleted: true, planLastRegeneratedAt: geplant, planLastAttemptAt: geplant, trainingSkeleton: null, settingsChangedAt: null };
  const tag = (ohneAufzeichnung) => [{ date: "2026-11-14", title: "Lockerer Lauf", outcome: "ausgefallen", ...(ohneAufzeichnung ? { ohneAufzeichnung: true } : {}) }];
  const need = (adherence) => planRefreshNeed(profil, "2026-11-29", "2026-11-15", adherence, [], false, [{ date: "2026-11-14" }], 3, [], null, []);
  assert.equal(need(tag(true)).needed, false, "nur nicht aufgezeichnet");
  const gemeldet = need(tag(false));
  assert.equal(gemeldet.needed, true, "gemeldet ausgefallen");
});

test("Nachtraege und Abschluesse: Sportarten kommen dazu, ein fremder Ort trifft nichts, Beobachtung stoesst nichts an", () => {
  const p = PAUSE();
  // sportartenFrei nur mit Grund.
  abgelehnt(melde(p.liste, { action: "update", sportarten: ["rad"], sportartenFrei: ["rad"] }), /grund/);
  const beide = ok(melde(p.liste, { action: "update", sportarten: ["rad"] }));
  assert.deepEqual([...beide.eintrag.sportarten].sort(), ["lauf", "rad"]);
  const ohneRad = ok(melde(beide.liste, { action: "update", sportartenFrei: ["rad"], grund: "zweimal 45 Min schmerzfrei gefahren" }));
  assert.deepEqual(ohneRad.eintrag.sportarten, ["lauf"]);
  // Ein anderer Ort trifft nicht still die einzige offene (Pruefer: das Knie stellte die Wade auf locker).
  abgelehnt(melde(p.liste, { action: "update", ort: "Knie", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }), /Keine offene Beschwerde «Knie»/);
  abgelehnt(melde(p.liste, { action: "close", ort: "rechtes Knie" }), /Keine offene Beschwerde/);
  // Derselbe Ort, anders gesagt, trifft.
  assert.equal(ok(melde(p.liste, { action: "update", ort: "Wadenmuskel links", notiz: "etwas besser" })).eintrag.id, p.eintrag.id);
  // Eine Beobachtung sperrt nichts: weder Meldung noch Abschluss sind ein Anlass fuer die Planpflege.
  const beob = ok(melde(null, { action: "report", ort: "Achillessehne", sportarten: ["lauf"], schmerzBelastung: 2, alltagSchmerzfrei: true }));
  assert.equal(beob.eintrag.stufe, "beobachten");
  assert.equal(beschwerdenGeaendertAm(beob.liste), null);
  const zu = ok(melde(beob.liste, { action: "close" }, shiftIsoDate(HEUTE, 2), new Date("2026-11-17T10:00:00Z")));
  assert.equal(beschwerdenGeaendertAm(zu.liste), null);
  // Zahlen und Wahrheitswerte als Text (manche Anbieter halten das Schema nicht ein).
  const alsText = ok(melde(null, { action: "report", ort: "Schienbein", sportarten: '["lauf"]', schmerzBelastung: "6", alltagSchmerzfrei: "true" }));
  assert.equal(alsText.eintrag.stufe, "pause", "Schmerz 6 als Text zaehlt");
  assert.deepEqual(alsText.eintrag.sportarten, ["lauf"]);
  abgelehnt(melde(null, { action: "report", ort: "Knie", sportarten: ["lauf"], schmerzBelastung: "viel" }), /Zahl zwischen 0 und 10/);
});

test("ein Warnzeichen lockerst und schliesst du nur mit einem Grund", () => {
  const w = ok(melde(null, { action: "report", art: "warnzeichen", ort: "Brustdruck beim Intervall", stufe: "pause" }));
  abgelehnt(melde(w.liste, { action: "update", stufe: "locker" }), /grund/);
  abgelehnt(melde(w.liste, { action: "close", grund: "weg." }), /grund/);
  assert.equal(ok(melde(w.liste, { action: "update", stufe: "locker", grund: "seit drei Tagen keine Zeichen mehr, auch in Ruhe nicht" })).eintrag.stufe, "locker");
  assert.equal(ok(melde(w.liste, { action: "close", grund: "Kardiologin: Belastungs-EKG unauffällig" })).abgeschlossen, true);
});

test("die Abklaerung kommt nur ohne Besserung, nicht beim gewoehnlichen Verlauf", () => {
  const seit = shiftIsoDate(HEUTE, -14);
  const pause = ok(melde(null, { action: "report", ort: "linke Wade", sportarten: ["lauf"], stufe: "pause", seit }, shiftIsoDate(HEUTE, -14)));
  assert.equal(abklaerungFaellig(pause.liste, HEUTE).length, 1, "zwei Wochen in der Pause");
  // Eine Woche Pause, eine Woche locker: Besserung, keine Empfehlung.
  const locker = ok(melde(pause.liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, shiftIsoDate(HEUTE, -7)));
  assert.equal(abklaerungFaellig(locker.liste, HEUTE).length, 0);
  assert.doesNotMatch(beschwerdenBlock(locker.liste, HEUTE), /zwei Wochen ohne Rückkehr/);
  // Zwei Wochen in «locker», ohne abschliessen zu koennen: doch.
  assert.equal(abklaerungFaellig(locker.liste, shiftIsoDate(HEUTE, 7)).length, 1);
});

test("Ersatztitel werden an einer Wortgrenze gekuerzt", () => {
  const b = ok(melde(PAUSE().liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, HEUTE));
  const lang = [zeile("2026-11-18", "ganztags", "hit", 60, "Schwellenintervalle 4×8 Min am Hang mit lockerem Traben und anschliessendem Auslaufen")];
  const t = wendeSperreAn(lang, sperreAus(b.liste, HEUTE), OPTS).zeilen[0].title;
  assert.equal(t, "Locker statt «Schwellenintervalle 4×8 Min am Hang mit lockerem Traben…»", "ganze Woerter, dann …");
  assert.ok(t.length <= 80);
});
