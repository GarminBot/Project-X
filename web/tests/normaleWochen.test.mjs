// Der Bezug fuer die Steigerung und der Aufbau nach einer Krankheit (lib/wochenumfang.ts,
// lib/krankheit.ts, lib/lastJeSportart.ts).
//
// Fynn, 28.12.2026: «Referenz für die 10% ist der Schnitt der letzten 3–5 normalen Wochen.
// Krankheitswochen werden ausgeklammert.» — «Nach einer Woche Krankheit: Woche 1 mit ca. 60–70% des
// durchschnittlichen Umfangs und nur Grundlage, Woche 2 mit ca. 90–100% und wieder Intensität, danach
// normale Progression bis zum wochenbudget.»
//
// Der Anlass: wer eine Woche nicht konnte, steigerte danach vom tiefsten Punkt aus.
// Alle Daten erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { krankheitAus } = await import("../lib/krankheit.ts");
const { krankheitsAuftrag, krankheitsHinweis } = await import("../lib/krankheitSperre.ts");
const { aufbauText, grenzeFuer, imAufbau, minutenImAufbau, schritteBis, schrittweise, umfangAuftrag, umfangsVerstoesse, wochenSchnitt } = await import("../lib/wochenumfang.ts");
const { alleUmfangsVerstoesse, grenzeInWorten, kuerzeImAufbau, lastJeSportart, sportGrenzeFuer, sportLastVerstoesse } = await import("../lib/lastJeSportart.ts");
const { standText, wochenStand } = await import("../lib/wochenStand.ts");
const { baueWochenKontext } = await import("../lib/planPruefKontext.ts");
const { umfangKontextAus } = await import("../lib/planSanity.ts");
const { arbeitszeitStand } = await import("../lib/arbeitszeit.ts");
const { ueberSeinemSchnitt } = await import("../lib/planVorgabe.ts");
const { shiftIsoDate, wochenMontag } = await import("../lib/time.ts");

// Montag, 1. Februar 2027.
const MO = "2027-02-01";
const vor = (wochen, tag = 0) => shiftIsoDate(MO, -7 * wochen + tag);
/** Die Minuten der Wochen vor MO, die neuste zuletzt; je Woche eine Einheit am Mittwoch. */
const proTag = (...min) => new Map(min.flatMap((m, i) => (m ? [[vor(min.length - i, 2), m]] : [])));
const krankIn = (...wochen) => (tag) => wochen.some((w) => tag >= vor(w) && tag <= vor(w, 6));
const schnitt = (min, opts) => wochenSchnitt(proTag(...min), MO, opts);
const zaehlt = (s) => s.wochen.filter((w) => w.zaehlt).map((w) => w.minuten);

// ── DER SCHNITT ─────────────────────────────────────────────────────────────

test("Eine Krankheitswoche drueckt den Schnitt nicht; wer trotz Schnupfen normal trainierte, bei dem zaehlt sie", () => {
  const s = schnitt([300, 320, 310, 60], { krank: krankIn(1) });
  assert.equal(s.minuten, 310);
  assert.deepEqual(s.wochen.at(-1), { montag: vor(1), minuten: 60, zaehlt: false, grund: "krank" });
  assert.equal(schnitt([300, 320, 310, 330], { krank: krankIn(1) }).minuten, 315);
  // Vier Fuenftel des Ueblichen: mit Krankheit ausgeklammert, ohne sie eine gewoehnliche Woche.
  assert.equal(schnitt([300, 320, 310, 250], { krank: krankIn(1) }).minuten, 310);
  assert.equal(schnitt([300, 320, 310, 250]).minuten, 295);
});

test("Eine Woche, die fast ganz ausfiel, zaehlt nicht, auch wenn niemand krank war", () => {
  const s = schnitt([300, 320, 310, 60]);
  assert.deepEqual([s.minuten, s.ausfall, s.wochen.at(-1).grund], [310, 1, "ausfall"]);
  // Eine Woche spaeter: der Schnitt bleibt ohne sie, und der Ausfall ist vorbei.
  const danach = schnitt([300, 320, 310, 60, 310]);
  assert.deepEqual([zaehlt(danach), danach.ausfall], [[320, 310, 310], undefined]);
  // Zwei Wochen hintereinander gehen auch, dann reicht der Schnitt weiter zurueck.
  const zwei = schnitt([300, 320, 310, 100, 110]);
  assert.deepEqual([zaehlt(zwei), zwei.ausfall], [[300, 320, 310], 2]);
});

test("Drei tiefe Wochen sind sein neuer Umfang, und ein staendiges Auf und Ab ist sein Alltag", () => {
  const tief = schnitt([300, 320, 310, 100, 110, 120]);
  assert.deepEqual([zaehlt(tief), tief.ausfall], [[310, 100, 110, 120], undefined]);
  // Jede zweite Woche fast nichts: in jeder Woche gleich beurteilt, nie nur die vollen.
  assert.equal(schnitt([300, 100, 300, 100, 300, 100, 300, 100]).minuten, 200);
  assert.equal(schnitt([100, 300, 100, 300, 100, 300, 100, 300]).minuten, 200);
  // Gesucht wird nur, bis vier ganze gefunden sind: was davor schwach war, macht die eine tiefe jetzt nicht normal.
  assert.deepEqual(zaehlt(schnitt([100, 100, 100, 300, 300, 300, 100, 300])), [300, 300, 300]);
});

test("Eine Entlastungswoche aendert nichts gegenueber frueher: die drei anderen der letzten vier zaehlen, keine aeltere", () => {
  const e = schnitt([200, 210, 220, 230, 310, 320, 205, 330], { ausserhalb: (m) => m === vor(2) });
  assert.deepEqual([zaehlt(e), e.ausfall], [[310, 320, 330], undefined]);
  // Fehlt dazu noch eine kranke, kommt die naechste normale davor herein.
  const zwei = schnitt([200, 210, 220, 230, 310, 320, 205, 90], { ausserhalb: (m) => m === vor(2), krank: krankIn(1) });
  assert.deepEqual(zaehlt(zwei), [230, 310, 320]);
  assert.deepEqual(zwei.wochen.map((w) => w.grund ?? "zaehlt"), ["zaehlt", "zaehlt", "zaehlt", "ausserhalb", "krank"]);
  // Auch eine tiefe Entlastungswoche war geplant und kein Ausfall: danach wird wieder gesteigert.
  assert.equal(schnitt([300, 320, 310, 150], { ausserhalb: (m) => m === vor(1) }).ausfall, undefined);
});

test("Mindestens drei Wochen: fehlen normale, kommen die staerksten der uebrigen dazu", () => {
  // Fuenf Wochen mit Krankheitstagen am Stueck, davor zwei normale: die staerkste der fuenf zaehlt mit.
  const s = schnitt([430, 490, 420, 280, 140, 220, 290, 400], { ausserhalb: (m) => m === vor(6), krank: krankIn(1, 2, 3, 4, 5) });
  assert.deepEqual([zaehlt(s), s.minuten], [[430, 490, 400], 440]);
  assert.deepEqual(s.wochen.map((w) => w.grund ?? "zaehlt"), ["zaehlt", "zaehlt", "ausserhalb", "krank", "krank", "krank", "krank", "zaehlt"]);
  // Ein neues Konto mit drei Wochen, die erste kurz: nicht nur die zwei hohen.
  assert.equal(schnitt([260, 540, 820]).minuten, 540);
  assert.equal(schnitt([300, 60]).minuten, 180);
  assert.equal(schnitt([300, 60]).ausfall, undefined, "die Woche zaehlt schon mit, sie bremst nicht ein zweites Mal");
  assert.equal(schnitt([280]).minuten, null);
  assert.equal(schnitt([300, 300, 300, 300, 0, 0, 0, 0]).minuten, null, "vier Wochen nichts: die alten sagen nichts mehr ueber heute");
});

// ── DIREKT NACH EINEM AUSFALL ───────────────────────────────────────────────

const umfang = (min, mehr = {}) => ({ heute: MO, schnitt: schnitt(min, mehr.opts), vergangenProTag: proTag(...min), ...mehr });

test("Die erste Woche nach einem Ausfall haelt den Schnitt, gesteigert wird danach", () => {
  const nach = umfang([300, 320, 310, 60]);
  assert.deepEqual(grenzeFuer(MO, nach), { grenze: 310, schnitt: 310, grund: "rampe", ohneSteigerung: true });
  assert.deepEqual([vor(-1), vor(-2)].map((m) => grenzeFuer(m, nach).grenze), [341, 375]);
  // Auch nach einer Woche ganz ohne Aufzeichnung.
  assert.equal(grenzeFuer(MO, umfang([300, 320, 310, 0])).grenze, 310);
  // Ohne Ausfall steigert schon die erste.
  assert.equal(grenzeFuer(MO, umfang([300, 320, 310, 310])).grenze, 341);
  assert.equal(schritteBis(MO, MO), 1);
  assert.equal(schritteBis(MO, MO, { ausfall: 1 }), 0);
  // Der Coach liest den Grund neben der Zahl: die erste Antwort auf «warum nur so wenig?».
  const stand = wochenStand(tage(MO, [0, 60, 60, 0, 60, 0, 90]), nach, MO);
  assert.equal(standText(stand), "Woche ab 01.02.: 270 Min, höchstens 310 Min (noch ohne Steigerung, weil die Woche davor deutlich unter dem Schnitt lag)");
});

test("«Ich habe trainiert, nur ohne Uhr»: eine tiefe Woche ist dann eine Luecke in den Daten, sie zaehlt nicht und bremst nicht", () => {
  const ohneUhr = { ohnePauseBis: MO };
  assert.equal(schnitt([300, 320, 310, 60]).ausfall, 1);
  const s = schnitt([300, 320, 310, 60], ohneUhr);
  assert.deepEqual([s.minuten, s.ausfall, s.wochen.at(-1).grund], [310, undefined, "luecke"]);
  // Auch wenn in der Woche gar nichts steht.
  assert.deepEqual([schnitt([300, 320, 310, 0]).ausfall, schnitt([300, 320, 310, 0], ohneUhr).ausfall], [1, undefined]);
  // Vier Wochen lang fast nichts aufgezeichnet: es zaehlen die vollen davor, weder der tiefe Schnitt noch die kleinen Schritte.
  const lange = schnitt([300, 320, 310, 90, 80, 70, 60], ohneUhr);
  assert.deepEqual([zaehlt(lange), lange.zuletzt], [[300, 320, 310], undefined]);
  assert.equal(schnitt([300, 320, 310, 90, 80, 70, 60]).minuten, 75, "ohne seine Angabe ist das sein neuer Umfang");
  // Eine volle Woche zaehlt trotzdem. Was nach dem Tag faellt, ist ein Ausfall, und krank bleibt krank.
  assert.equal(schnitt([300, 320, 310, 330], ohneUhr).minuten, 315);
  assert.equal(schnitt([300, 320, 310, 60], { ohnePauseBis: vor(2, 6) }).ausfall, 1);
  assert.equal(schnitt([300, 320, 310, 60], { ...ohneUhr, krank: krankIn(1) }).wochen.at(-1).grund, "krank");
  assert.match(umfangAuftrag(umfang([300, 320, 310, 60], { opts: ohneUhr }), MO, vor(-1, 6)), /25\.01\. 60 zaehlt nicht, er trainierte, zeichnete aber nicht alles auf/);
});

test("Mehr als zwei schwache Wochen am Stueck: der Umfang kommt schrittweise zurueck, gemessen an dem, was er zuletzt schaffte", () => {
  const viele = { opts: { krank: krankIn(1, 2, 3, 4) } };
  const u = umfang([450, 450, 450, 140, 150, 120, 130], viele);
  assert.deepEqual([u.schnitt.minuten, u.schnitt.zuletzt], [450, 130]);
  assert.deepEqual([0, 1, 2, 3].map((i) => grenzeFuer(vor(-i), u).grenze), [270, 405, 495, 545]);
  assert.equal(grenzeFuer(MO, u).grund, "schrittweise");
  // Hat er zuletzt schon fast wieder alles gemacht, bremst nichts mehr.
  const fast = umfang([450, 450, 450, 140, 150, 300, 400], viele);
  assert.deepEqual([grenzeFuer(MO, fast).grenze, grenzeFuer(MO, fast).grund], [495, "rampe"]);
  assert.equal(schrittweise(450, 200, 0), 335, "mehr als 60 %, wenn er zuletzt mehr schaffte");
  // Zwei Wochen am Stueck: ein Schritt zurueck genuegt. Eine Entlastungswoche dazwischen zaehlt weder so noch so.
  assert.equal(umfang([450, 450, 450, 150, 130], { opts: { krank: krankIn(1, 2) } }).schnitt.zuletzt, undefined);
  assert.equal(umfang([450, 450, 450, 140, 300, 120, 130], { opts: { krank: krankIn(1, 2, 4), ausserhalb: (m) => m === vor(3) } }).schnitt.zuletzt, 130);
  assert.equal(umfang([450, 450, 450, 130, 300, 120], { opts: { krank: krankIn(1, 3), ausserhalb: (m) => m === vor(2) } }).schnitt.zuletzt, undefined);
  // Der Coach und die Planung lesen, warum.
  assert.match(standText(wochenStand(tage(MO, [0, 60, 60, 0, 60, 0, 60]), u, MO)), /240 Min, höchstens 270 Min \(schrittweise zurück, nach mehreren Wochen mit wenig Training\)/);
  assert.match(umfangAuftrag(u, MO, vor(-1, 6)), /- Woche ab 01\.02\.: hoechstens 270 Min \(schrittweise zurueck nach mehreren Wochen mit wenig Training\)/);
  assert.match(umfangsVerstoesse(tage(MO, [0, 90, 90, 0, 90, 0, 90]), u)[0].text, /hoechstens 270 Min \(schrittweise zurueck nach mehreren Wochen mit wenig Training, realer Schnitt/);
});

test("Nach einer Krankheits- oder Ausfallwoche beginnt die harte Einheit eine Stufe tiefer; was in ihr gemacht wurde, zaehlt", () => {
  const schwelle = (date, arbeitMin) => ({ date, title: "Schwelle", detail: `${arbeitMin} Min an der Schwelle`, sessionTyp: "schwelle", arbeitMin });
  const lockere = { date: vor(1, 2), title: "Lockerer Lauf", detail: "", sessionTyp: "z1z2", arbeitMin: null };
  const stand = (zeilen, ausfall) => arbeitszeitStand(zeilen, MO, () => false, (m) => m === ausfall).schwelle;
  assert.deepEqual(stand([schwelle(vor(2, 1), 40), lockere], vor(1)), { woche: vor(2), arbeitMin: 40, nachEntlastung: true });
  assert.equal(stand([schwelle(vor(2, 1), 40), lockere], null).nachEntlastung, false);
  assert.deepEqual(stand([schwelle(vor(2, 1), 40), schwelle(vor(1, 1), 30)], vor(1)), { woche: vor(1), arbeitMin: 30, nachEntlastung: false });
});

// ── NACH EINER KRANKHEIT ────────────────────────────────────────────────────

const symptom = (date, ...namen) => ({ date, tagesDetail: { symptome: Object.fromEntries(namen.map((n) => [n, 2])) } });
const gesund = (date) => ({ date, tagesDetail: { symptomfrei: true } });
/** Sieben Tage krank, Montag 4. bis Sonntag 10. Januar; am 16. beschwerdefrei gemeldet, am Montag, 18., bestaetigt. */
const KRANK_AB = "2027-01-04";
const FREI = "2027-01-18";
const siebenTage = (name) => Array.from({ length: 7 }, (_, i) => symptom(shiftIsoDate(KRANK_AB, i), name));
const lage = (name, heute = FREI) => krankheitAus([...siebenTage(name), gesund("2027-01-11"), gesund(FREI)].filter((t) => t.date <= heute), heute);
const [ERSTE, ZWEITE, DRITTE] = [FREI, shiftIsoDate(FREI, 7), shiftIsoDate(FREI, 14)];
/** Vor der Krankheit drei Wochen mit je 300 Minuten. */
const DAVOR = new Map([["2026-12-16", 300], ["2026-12-23", 300], ["2026-12-30", 300]]);
const nachKrankheit = (k, heute = FREI, mehr = {}) => {
  const krankAm = (tag) => k.krankZeiten.some((z) => z.von <= tag && z.bis >= tag);
  return { heute, schnitt: wochenSchnitt(DAVOR, heute, { krank: krankAm }), vergangenProTag: DAVOR, rueckkehr: k.rueckkehr, ...mehr };
};
/** Eine Woche ab ihrem Montag: 0 = Ruhetag, sonst eine lockere Einheit. */
function tage(montag, minuten, mehr = {}) {
  return minuten.map((m, i) => ({
    date: shiftIsoDate(montag, i),
    title: m === 0 ? "Ruhetag" : m >= 90 ? "Longrun locker" : "Lockerer Lauf",
    detail: m === 0 ? "" : `${m} Min locker.`,
    sessionTyp: m === 0 ? "ruhe" : "z1z2",
    durationMin: m,
    ...mehr,
  }));
}

test("Nach einer Woche Krankheit: 60 % vom Schnitt, dann 90 %, dann wieder plus zehn Prozent", () => {
  const k = lage("Husten");
  assert.deepEqual(k.rueckkehr, [{ von: KRANK_AB, ab: FREI, stufe2: ZWEITE, ende: DRITTE, anteile: [0.6, 0.9], davor: 0 }]);
  const u = nachKrankheit(k);
  assert.equal(u.schnitt.minuten, 300);
  assert.deepEqual([ERSTE, ZWEITE, DRITTE].map((m) => grenzeFuer(m, u)), [
    { grenze: 180, schnitt: 300, grund: "krankheit" },
    { grenze: 270, schnitt: 300, grund: "krankheit" },
    { grenze: 330, schnitt: 300, grund: "rampe" },
  ]);
  // Nur Schnupfen: das obere Ende beider Spannen.
  const oben = nachKrankheit(lage("Schnupfen"));
  assert.deepEqual([ERSTE, ZWEITE, DRITTE].map((m) => grenzeFuer(m, oben).grenze), [210, 300, 330]);
  // Und bis zum Wochenbudget, nicht darueber.
  assert.equal(grenzeFuer(DRITTE, { ...u, wochenzielMin: 315 }).grenze, 315);
});

test("Eine laengere Krankheit braucht einen laengeren Aufbau, eine kurze einen kurzen", () => {
  const dauer = (tage) => {
    const bis = shiftIsoDate(KRANK_AB, tage);
    const ja = shiftIsoDate(bis, 2);
    const [r] = krankheitAus([symptom(KRANK_AB, "Husten"), symptom(shiftIsoDate(bis, -1), "Husten"), gesund(bis), gesund(ja)], ja).rueckkehr;
    return (Date.parse(r.ende) - Date.parse(r.ab)) / 86_400_000;
  };
  assert.deepEqual([1, 7, 10, 30].map(dauer), [6, 14, 20, 28]);
});

test("Freigabe mitten in der Woche: jeder Tag zaehlt mit seinem Anteil", () => {
  // Bestaetigt am Mittwoch, 13. Januar: die Stufen beginnen dann und enden an Mittwochen.
  const k = krankheitAus([...siebenTage("Husten"), gesund("2027-01-11"), gesund("2027-01-13")], "2027-01-13");
  const u = nachKrankheit(k, "2027-01-13");
  // Woche 1: fuenf Tage zu 60 %. Woche 2: zwei zu 60, fuenf zu 90 %. Woche 3: zwei zu 90, fuenf ganze.
  assert.deepEqual(["2027-01-11", "2027-01-18", "2027-01-25", MO].map((m) => grenzeFuer(m, u).grenze), [129, 244, 291, 330]);
  // Was er vor der Freigabe trotzdem gemacht hat, ist gemacht.
  assert.equal(minutenImAufbau("2027-01-11", { ...u, vergangenProTag: new Map([...DAVOR, ["2027-01-12", 40]]) }, 300), 169);
  // Am Sonntag bestaetigt: eine kurze Einheit geht immer.
  const so = krankheitAus([...siebenTage("Husten"), gesund("2027-01-15"), gesund("2027-01-17")], "2027-01-17");
  assert.equal(minutenImAufbau("2027-01-11", nachKrankheit(so, "2027-01-17"), 300), 30);
});

test("Solange er krank ist, rechnet der Plan mit dem fruehesten Tag; kein Training davor", () => {
  const heute = "2027-01-10";
  const k = lage("Husten", heute);
  assert.equal(k.zustand, "krank");
  assert.deepEqual([k.rueckkehr[0].ab > heute, k.rueckkehr[0].davor], [true, 0]);
  assert.deepEqual(k.krankZeiten, [{ von: KRANK_AB, bis: heute }]);
  assert.match(umfangAuftrag(nachKrankheit(k, heute), heute, shiftIsoDate(heute, 14), 6), /in Stufen zurueck \(gerechnet, als waere er ab \d\d\.\d\d\. beschwerdefrei\)/);
  // Die Tage bis zur Freigabe tragen nichts, die danach 60 %.
  const frei = [0, 1, 2, 3, 4, 5, 6].filter((n) => shiftIsoDate("2027-01-11", n) >= k.rueckkehr[0].ab).length;
  assert.ok(frei > 0 && frei < 7, `${frei} freie Tage`);
  assert.equal(minutenImAufbau("2027-01-11", nachKrankheit(k, heute), 300), Math.round((frei * 0.6 * 300) / 7));
  // Mit einem Schnupfen geht Lockeres weiter, mit weniger Umfang.
  const schnupfen = lage("Schnupfen", heute);
  assert.equal(schnupfen.rueckkehr[0].davor, 0.7);
  assert.equal(minutenImAufbau("2027-01-11", nachKrankheit(schnupfen, heute), 300), 210);
});

test("Kopfweh ist keine Krankheit mit Aufbau; aeltere Zeichen klammern nur ihre Tage aus", () => {
  const kopf = krankheitAus([symptom("2027-01-04", "Kopfschmerzen")], "2027-01-05");
  assert.deepEqual([kopf.rueckkehr, kopf.krankZeiten], [[], []]);
  assert.deepEqual(krankheitAus([symptom("2026-11-10", "Kopfschmerzen")], "2027-01-05").krankZeiten, []);
  // Vor dem 19.12.2026 gab es keine Freigabe: dort fehlt sie nicht, und nichts wirkt nach.
  const alt = krankheitAus([symptom("2026-11-10", "Fieber")], "2027-01-05");
  assert.deepEqual([alt.zustand, alt.rueckkehr, alt.krankZeiten], ["frei", [], [{ von: "2026-11-10", bis: "2026-11-12" }]]);
});

test("Der Aufbau bleibt ueber den Wiedereinstieg hinaus stehen und endet dann", () => {
  const am = (heute) => krankheitAus([...siebenTage("Husten"), gesund("2027-01-11"), gesund(FREI)], heute);
  assert.deepEqual([am(ZWEITE).zustand, am(ZWEITE).rueckkehr.length], ["frei", 1], "die zweite Stufe laeuft, auch wenn hart wieder geht");
  assert.equal(am(shiftIsoDate(DRITTE, 6)).rueckkehr.length, 1, "bis die letzte Woche mit einer Stufe vorbei ist");
  assert.equal(am(shiftIsoDate(DRITTE, 7)).rueckkehr.length, 0);
  // Sechs Wochen spaeter klammert die Krankheit ihre Wochen noch aus.
  assert.deepEqual(am(shiftIsoDate(DRITTE, 14)).krankZeiten, [{ von: KRANK_AB, bis: "2027-01-24" }]);
});

test("Rueckfall im Aufbau: es gilt das Strengere der beiden", () => {
  const k = krankheitAus([...siebenTage("Husten"), gesund("2027-01-11"), gesund(FREI), symptom("2027-01-26", "Husten"), gesund("2027-01-28"), gesund("2027-01-30")], "2027-01-30");
  assert.equal(k.rueckkehr.length, 2);
  const u = nachKrankheit(k, "2027-01-30");
  assert.ok(grenzeFuer(ZWEITE, u).grenze < 270, String(grenzeFuer(ZWEITE, u).grenze));
});

test("Nach einer Krankheit und einer langen Pause gilt der strengere der beiden Aufbauten", () => {
  const u = nachKrankheit(lage("Husten"));
  const mitPause = (vorher) => { const g = grenzeFuer(ERSTE, { ...u, wiedereinstieg: { abMontag: ERSTE, vorher } }); return [g.grenze, g.grund]; };
  assert.deepEqual(mitPause(200), [120, "wiedereinstieg"]);
  assert.deepEqual(mitPause(400), [180, "krankheit"]);
});

// ── WAS IHM VORGEHT, UND WAS NICHT ──────────────────────────────────────────

test("Weder ein vorgegebener Plan noch ein Lager hebt die Stufen auf; danach gilt die Vorgabe wieder", () => {
  const u = nachKrankheit(lage("Husten"), FREI, { vorgabeMin: () => 600, ausgenommenAm: () => true });
  assert.deepEqual([ERSTE, ZWEITE, DRITTE].map((m) => [grenzeFuer(m, u).grenze, grenzeFuer(m, u).grund]), [[180, "krankheit"], [270, "krankheit"], [600, "vorgabe"]]);
  const plan = [ERSTE, ZWEITE, DRITTE].flatMap((m) => tage(m, [0, 90, 90, 0, 90, 90, 240]));
  assert.deepEqual(umfangsVerstoesse(plan, u).map((v) => [v.montag, v.grenze, v.hart]), [[ERSTE, 180, true], [ZWEITE, 270, true]]);
  assert.match(umfangsVerstoesse(plan, u)[0].text, /Aufbau nach der Krankheit, realer Schnitt seiner letzten normalen Wochen 300 Min: bis und mit 24\.01\. rund 60 % seines Schnitts, bis und mit 31\.01\. rund 90 %, dann wieder die normale Steigerung/);
  const stand = wochenStand(plan, u, ERSTE);
  assert.deepEqual([stand.grenze, stand.vorgegeben, stand.warum], [180, false, "Aufbau nach der Krankheit"]);
  assert.deepEqual([wochenStand(plan, { ...u, ausgenommenAm: undefined }, DRITTE).vorgegeben, wochenStand(plan, u, DRITTE).grenze], [true, null]);
  // Verlangt die Vorgabe weniger als die Stufe, bleibt sie.
  assert.deepEqual([grenzeFuer(ERSTE, { ...u, vorgabeMin: () => 120 }).grenze, grenzeFuer(ERSTE, { ...u, vorgabeMin: () => 120 }).grund], [120, "vorgabe"]);
});

test("Der Coach nennt beim vorgegebenen Plan, dass der Aufbau zuerst kommt", () => {
  const u = nachKrankheit(lage("Husten"), FREI, { vorgabeMin: (m) => (m === ZWEITE ? 200 : 600) });
  const satz = ueberSeinemSchnitt([ERSTE, ZWEITE, DRITTE].map((montag) => ({ montag })), u);
  assert.match(satz, /^MEHR ALS BISHER: Woche ab 01\.02\. 10 h statt höchstens 5\.5 h \(Schnitt seiner letzten normalen Wochen: 5 h\)/);
  assert.match(satz, /NACH DER KRANKHEIT kommt der Umfang zuerst in Stufen zurück: Woche ab 18\.01\. höchstens 3 h statt 10 h\. Danach gilt der Plan wie vorgegeben/);
  assert.doesNotMatch(ueberSeinemSchnitt([{ montag: ERSTE }], { ...u, rueckkehr: [] }), /KRANKHEIT/);
});

test("In den Stufen ruht der Zyklus: keine Entlastungswoche obendrauf", () => {
  const u = nachKrankheit(lage("Husten"), FREI, { entlastungAm: (m) => m === ZWEITE });
  const plan = tage(ZWEITE, [0, 60, 60, 0, 60, 0, 90]);
  assert.deepEqual(umfangsVerstoesse(plan, u), []);
  assert.equal(umfangsVerstoesse(plan, { ...u, rueckkehr: [] })[0].art, "keineEntlastung");
  assert.match(umfangAuftrag(u, ERSTE, shiftIsoDate(DRITTE, 6), 6), /- Woche ab 25\.01\.: hoechstens 270 Min \(Aufbau nach der Krankheit, geht jeder Vorgabe vor\)/);
});

test("Je Sportart dieselben Wochen und dieselben Stufen, bis zum Sockel", () => {
  const laeufe = (min) => [...DAVOR.keys()].map((date) => ({ date, type: "Run", title: "Lauf", durationMin: min }));
  const raeder = (min) => [...DAVOR.keys()].map((date) => ({ date: shiftIsoDate(date, 1), type: "Ride", title: "Rad", durationMin: min }));
  const k = lage("Husten");
  const krank = (tag) => k.krankZeiten.some((z) => z.von <= tag && z.bis >= tag);
  const lauf = (einheiten, mehr = {}) => lastJeSportart({ einheiten, vergangen: [], heute: FREI, hauptsport: "laufsport", krank, rueckkehr: k.rueckkehr, ...mehr }).sportarten[0];
  assert.deepEqual([ERSTE, ZWEITE, DRITTE].map((m) => sportGrenzeFuer(m, lauf(laeufe(300)), FREI)), [
    { grenze: 180, schnitt: 300, grund: "krankheit" },
    { grenze: 270, schnitt: 300, grund: "krankheit" },
    { grenze: 330, schnitt: 300, grund: "schnitt" },
  ]);
  // Wer neben viel Rad wenig laeuft: dreimal eine halbe Stunde bleibt moeglich, die Woche als Ganzes haelt die Stufe.
  assert.deepEqual(sportGrenzeFuer(ERSTE, lauf([...laeufe(100), ...raeder(200)]), FREI), { grenze: 90, schnitt: 100, grund: "krankheit" });

  // Der Satz an ihn nennt den Grund.
  const [v] = sportLastVerstoesse(tage(ERSTE, [0, 60, 60, 0, 60, 0, 90]), { sportarten: [lauf(laeufe(300))], hauptsport: "laufsport" }, FREI);
  assert.equal(grenzeInWorten(v, FREI), "Diese Woche wären es 270 Minuten Laufen, im Schnitt deiner letzten normalen Wochen waren es 300. Nach deiner Krankheit kommt der Umfang in Stufen zurück, darum sind die lockeren Einheiten kürzer.");
  // Eine Vorgabe macht den Befund sonst weich, im Aufbau nicht.
  const u = nachKrankheit(k, FREI, { vorgabeMin: () => 600, jeSportart: { sportarten: [lauf(laeufe(300))], hauptsport: "laufsport" } });
  assert.ok(alleUmfangsVerstoesse(tage(ERSTE, [0, 60, 60, 0, 60, 0, 90]), u).every((x) => x.hart));
});

test("Im Neuaufbau nimmt der Code im Aufbau heraus, was zu viel ist: lockere zuerst, sonst nirgends", () => {
  const u = nachKrankheit(lage("Husten"));
  const plan = [...tage(ERSTE, [0, 60, 60, 0, 60, 0, 90]), ...tage(DRITTE, [0, 120, 120, 0, 120, 0, 180])];
  const { zeilen, gekuerzt } = kuerzeImAufbau(plan, u);
  assert.deepEqual(gekuerzt.map((x) => [x.datum, x.von, x.auf]), [1, 2, 4].map((t) => [shiftIsoDate(ERSTE, t), 60, 30]));
  assert.equal(zeilen[1].detail, "30 Min locker.");
  assert.deepEqual(zeilen.slice(7), plan.slice(7), "nach dem Aufbau kuerzt der Code den ganzen Umfang nicht");
  assert.deepEqual(kuerzeImAufbau(plan, { ...u, rueckkehr: [] }).gekuerzt, []);
  // Vereinbartes und Termine bleiben.
  const fest = (z) => z.date === shiftIsoDate(ERSTE, 1);
  assert.equal(kuerzeImAufbau(plan, u, fest).zeilen[1].durationMin, 60);
});

// ── DER WEG DURCH DEN KONTEXT ───────────────────────────────────────────────

test("Der Pruef-Kontext gibt Krankheit, Schnitt und Stufen weiter — an den Umfang, jede Sportart und die harten Einheiten", () => {
  const einheiten = [["2026-12-15", 150], ["2026-12-17", 150], ["2026-12-22", 150], ["2026-12-24", 150], ["2026-12-29", 150], ["2026-12-31", 150], ["2027-01-05", 200]].map(([date, durationMin], i) => ({
    id: `e${i}`, date, title: "Lauf", type: "running", source: "Garmin", distanceKm: 20, durationMin, avgHr: 140, avgPaceMinPerKm: 6, startedAt: `${date} 07:00:00`,
  }));
  const schwelle = { date: "2026-12-29", title: "Schwelle", detail: "4×10 Min an der Schwelle", sessionTyp: "schwelle", arbeitMin: 40, durationMin: 70 };
  const lockere = { date: "2027-01-05", title: "Lockerer Lauf", detail: "", sessionTyp: "z1z2", arbeitMin: null, durationMin: 60 };
  const baue = (krankheit, races = [], aktivitaeten = einheiten) =>
    baueWochenKontext({
      profile: { sport: "laufsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: 1995, weeklyGoalHours: 8, trainingSkeleton: null },
      races, heute: FREI, aktivitaeten, krankheit, krank: false, terminTage: [], rennserien: [], vergangen: [schwelle, lockere],
    }).kontext;
  const mit = baue(lage("Husten"));
  const ohne = baue(null);
  // Zwei Drittel des Ueblichen in der Krankheitswoche: nur mit der Krankheit keine normale Woche.
  assert.equal(umfangKontextAus(mit).schnitt.minuten, 300);
  assert.equal(umfangKontextAus(ohne).schnitt.minuten, Math.round((300 + 300 + 200) / 3));
  assert.equal(grenzeFuer(ERSTE, umfangKontextAus(mit)).grund, "krankheit");
  assert.equal(sportGrenzeFuer(ERSTE, umfangKontextAus(mit).jeSportart.sportarten[0], FREI).grund, "krankheit");
  assert.equal(mit.arbeitszeit.stand.schwelle.nachEntlastung, true);
  // Ohne Krankheit nur, wenn die Woche wirklich ausfiel.
  const ausgefallen = baue(null, [], einheiten.map((e) => (e.date === "2027-01-05" ? { ...e, durationMin: 60 } : e)));
  assert.deepEqual([ohne, ausgefallen].map((k) => k.arbeitszeit.stand.schwelle.nachEntlastung), [false, true]);
  assert.equal(imAufbau(ERSTE, umfangKontextAus(ohne).rueckkehr).length, 0);
  // Ein Lager in derselben Woche: sonst ausgenommen, im Aufbau gilt die Stufe trotzdem.
  const lager = [{ id: "l", name: "Lager", date: ERSTE, endDate: shiftIsoDate(ERSTE, 6), kind: "trainingslager", priority: "C", sport: "laufsport" }];
  const grenzeJe = (k) => sportGrenzeFuer(ERSTE, umfangKontextAus(k).jeSportart.sportarten[0], FREI);
  assert.equal(grenzeJe(baue(null, lager)), null);
  assert.deepEqual([grenzeJe(baue(lage("Husten"), lager)).grenze, grenzeJe(mit).grenze], [180, 180]);
});

test("Seine Angabe «trainiert, nur ohne Uhr» erreicht den ganzen Umfang und jede Sportart", () => {
  const einheiten = [["2026-12-29", 300], ["2027-01-05", 320], ["2027-01-12", 310], ["2027-01-19", 60]].map(([date, durationMin], i) => ({
    id: `u${i}`, date, title: "Lauf", type: "running", source: "Garmin", distanceKm: 20, durationMin, avgHr: 140, avgPaceMinPerKm: 6, startedAt: `${date} 07:00:00`,
  }));
  const baue = (fundament) =>
    umfangKontextAus(
      baueWochenKontext({
        profile: { sport: "laufsport", level: "amateur", memberSince: new Date("2026-12-28T00:00:00Z"), birthYear: 1995, weeklyGoalHours: 8, trainingSkeleton: null, fundament },
        races: [], heute: "2027-01-25", aktivitaeten: einheiten, krankheit: null, krank: false, terminTage: [], rennserien: [], vergangen: [],
      }).kontext,
    );
  const grenzen = (u) => [grenzeFuer("2027-01-25", u).ohneSteigerung === true, sportGrenzeFuer("2027-01-25", u.jeSportart.sportarten[0], "2027-01-25").ohneSteigerung === true];
  assert.deepEqual(grenzen(baue(null)), [true, true]);
  const eintrag = { art: "wiedereinstieg", beginn: "2027-01-25", quelle: "athlet", ende: { am: "2027-01-25", grund: "athlet" }, ohnePauseBis: "2027-01-25" };
  assert.deepEqual(grenzen(baue(eintrag)), [false, false]);
});

test("Der Auftrag an die Planung und der Hinweis auf dem Plan sagen es in Worten", () => {
  const k = lage("Husten");
  const auftrag = umfangAuftrag(nachKrankheit(k), ERSTE, shiftIsoDate(DRITTE, 6), 6);
  assert.match(auftrag, /Realer Schnitt seiner letzten normalen Wochen: 300 Min je Woche \(.*04\.01\. 0 zaehlt nicht, nichts aufgezeichnet/);
  assert.match(auftrag, /Nach der Krankheit kommt der Umfang in Stufen zurueck: bis und mit 24\.01\. rund 60 % seines Schnitts, bis und mit 31\.01\. rund 90 %, dann wieder die normale Steigerung\./);
  assert.equal(aufbauText(k.rueckkehr[0], ZWEITE), "bis und mit 31.01. rund 90 % seines Schnitts, dann wieder die normale Steigerung");
  assert.match(krankheitsAuftrag(k, FREI), /Der Wochenumfang kommt in Stufen zurück/);
  assert.match(k.text, /Auch der Wochenumfang kommt in Stufen zurueck; die Minuten rechnet der Code\./);
  assert.match(krankheitsHinweis(k, FREI), /^Wiedereinstieg nach deiner Krankheit: bis 20\.01\. kurz und locker, danach locker, zuerst mit rund 60 % deines üblichen Umfangs\./);
  // Kein Satz sagt noch, der Umfang sei gleich wieder normal.
  for (const datei of ["krankheit", "krankheitSperre"]) assert.doesNotMatch(readFileSync(new URL(`../lib/${datei}.ts`, import.meta.url), "utf8"), /im normalen\s+(?:\/\/ )?Umfang|Umfang wieder normal/, datei);
  assert.equal(wochenMontag(FREI), FREI);
});
