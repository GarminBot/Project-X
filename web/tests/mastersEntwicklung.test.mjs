// Masters (R-83, 1.3) nach Fynns Trainingsdokument vom 11.11.2026: VO2max
// phasenabhaengig (Entwicklungsblock 3-6 Wochen, sonst Erhalt mind. alle 1-2 Wochen)
// und Protein am oberen Ende (Punkt 4).
//
// Der Entwicklungsblock ist eine Wochenregel der Art "vo2max" im Skelett: der Coach
// schlaegt ihn vor, wenn die Daten ihn anzeigen (fallender VO2max-Trend, Vorbereitungs-
// phase), der Athlet stimmt zu, das Werkzeug prueft Dauer und Grund. Gezaehlt wird im
// Wochenvertrag wie Kraft und Qualitaet. Keine echten Werte eines Kontos.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// Die Datenbank VOR dem ersten Import: lib/settingsTool.ts zieht lib/repo.ts und damit
// die Verbindung mit — wer die Umgebung danach setzt, spricht die falsche an.
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const M = await import("../lib/masters.ts");
const { vo2Trend, vo2VsEfDivergenz } = await import("../lib/execution.ts");
const W = await import("../lib/wochenvertrag.ts");
const { wochenregelnAusEingabe } = await import("../lib/settingsTool.ts");
const { normalisiereSkelett, wochenregelText } = await import("../lib/skeleton.ts");
const { reizBilanz } = await import("../lib/reizBilanz.ts");
const { pruefeErnaehrungsregeln } = await import("../lib/nutritionRules.ts");
const { proteinZielAus } = await import("../lib/essplanGrundlage.ts");
const { baueWochenKontext } = await import("../lib/planPruefKontext.ts");
const { shiftIsoDate, wochenMontag } = await import("../lib/time.ts");

const HEUTE = "2026-11-11"; // Mittwoch
const MO = wochenMontag(HEUTE);
const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// ── Erhalt: hoechstens 14 Tage, und nur mit Dosis ─────────────────────────────

test("Erhalt: mind. alle 1-2 Wochen — hoechstens 14 Tage ohne VO2max-Reiz, faellig ab dem 8. Tag", () => {
  assert.equal(M.VO2MAX_SPAETESTENS_TAGE, 14);
  assert.deepEqual(M.ENTWICKLUNG_WOCHEN, { min: 3, max: 6 });
  const zeile = (vorTagen, extra = {}) => ({ date: shiftIsoDate(HEUTE, -vorTagen), title: "4x4 Min VO2max", sessionTyp: "hit", arbeitMin: 16, ...extra });
  const locker = (vorTagen) => ({ date: shiftIsoDate(HEUTE, -vorTagen), title: "Lockerer Lauf", sessionTyp: "z1z2" });
  assert.equal(M.vo2maxStand([zeile(7), locker(20)], HEUTE).faellig, false, "vor 7 Tagen: in der naechsten Woche reicht es noch");
  assert.equal(M.vo2maxStand([zeile(8), locker(20)], HEUTE).faellig, true, "vor 8 Tagen: ohne Reiz diese Woche waeren es mehr als 14");
  // Ohne Reiz im Rueckblick: erst ab zwei Wochen Rueckblick eine Aussage.
  assert.equal(M.vo2maxStand([locker(10), locker(1)], HEUTE).tageSeit, null);
  assert.equal(M.vo2maxStand([locker(14), locker(1)], HEUTE).faellig, true);
});

test("Dosis: ein VO2max-Format zaehlt erst ab 12 Min ueber der Schwelle — ohne Zahl (Altbestand) wie bisher", () => {
  const z = (arbeitMin, extra = {}) => ({ date: shiftIsoDate(HEUTE, -3), title: "Ronnestad 30/15", sessionTyp: "schwelle", arbeitMin, ...extra });
  assert.equal(M.vo2maxReizMitDosis(z(7)), false, "eine Serie 13x30/15 faerbt nur");
  assert.equal(M.vo2maxReizMitDosis(z(12)), true);
  assert.equal(M.vo2maxReizMitDosis(z(null)), true, "Altbestand ohne Zahl");
  assert.equal(M.vo2maxReizMitDosis({ ...z(30), title: "Schwelle 3x10" }), false, "eine gewoehnliche Schwelle ist kein VO2max-Reiz");
  // Die Pruefung und der Stand zaehlen dieselbe Regel.
  assert.equal(M.vo2maxStand([z(7), { date: shiftIsoDate(HEUTE, -20), title: "Lauf", sessionTyp: "z1z2" }], HEUTE).letzter, null);
  assert.match(lies("../lib/planSanity.ts"), /istVo2maxReiz\(t\) \|\| false|vo2maxReizMitDosis\(t\)/);
});

// ── Die Anzeichen fuer einen Entwicklungsblock ────────────────────────────────

test("der VO2max-Trend (5.13) kommt aus EINER Rechnung — fuer den Pruefhinweis und fuer den Masters-Block", () => {
  // Neueste zuerst: die juengere Haelfte liegt 5 % unter der aelteren.
  const fallend = [47.5, 47.5, 47.5, 50, 50, 50];
  const t = vo2Trend(fallend);
  assert.equal(t.richtung, "fallend");
  assert.ok(Math.abs(t.pct - -5) < 0.01);
  assert.equal(vo2Trend([50, 50, 50, 50, 50]), null, "weniger als sechs Werte: kein Trend");
  assert.equal(vo2Trend([50.5, 50.5, 50.5, 50, 50, 50]).richtung, "stabil");
  // Der Pruefhinweis rechnet unveraendert: VO2max faellt, die Oekonomie steigt.
  assert.match(vo2VsEfDivergenz(fallend, { richtung: "steigend", aenderungPct: 4 }, "Laufen"), /Garmins VO2max geht runter \(-5\.0 %\)/);
  assert.match(lies("../lib/execution.ts"), /const t = vo2Trend\(vo2Reihe\);/);
});

test("angezeigt bei fallendem Trend oder in der Vorbereitungsphase — sonst nichts", () => {
  assert.deepEqual(M.entwicklungsAnzeichen({ vo2Trend: null, vo2Sport: null, saisonPhase: "wettkampfperiode" }), []);
  const a = M.entwicklungsAnzeichen({ vo2Trend: { richtung: "fallend", pct: -4.2 }, vo2Sport: "Laufen", saisonPhase: "vorbereitung-allgemein" });
  assert.equal(a.length, 2);
  assert.match(a[0], /Garmins VO2max \(Laufen\) faellt: -4\.2 %/);
  assert.match(a[1], /Vorbereitungsphase \(allgemein\)/);
  assert.deepEqual(M.entwicklungsAnzeichen({ vo2Trend: { richtung: "steigend", pct: 5 }, vo2Sport: "Rad", saisonPhase: "pre-taper" }), []);
  assert.match(M.entwicklungsAnzeichen({ vo2Trend: null, vo2Sport: null, saisonPhase: "vorbereitung-spezifisch" })[0], /Vorbereitungsphase \(spezifisch\)/);
});

test("der Satz im Kontext: Erhalt, angezeigter Block, laufender Block", () => {
  const r = M.mastersRahmen({ alter: 52, sport: "laufsport", level: "amateur", wochenstunden: 7 });
  const erhalt = M.mastersSatz(r, { letzter: shiftIsoDate(HEUTE, -9), tageSeit: 9, faellig: true });
  assert.match(erhalt, /VO2max-Erhalt: mindestens alle 1-2 Wochen \(hoechstens 14 Tage Abstand\) ein echter VO2max-Reiz mit Dosis \(mind\. 12 Min ueber der Schwelle\)/);
  assert.match(erhalt, /DIESE WOCHE FAELLIG/);
  assert.doesNotMatch(erhalt, /2-3 Wochen|ENTWICKLUNGSBLOCK/);

  const angezeigt = M.mastersSatz(r, null, { anzeichen: ["Vorbereitungsphase (allgemein)"] });
  assert.match(angezeigt, /Ein ENTWICKLUNGSBLOCK ist angezeigt \(Vorbereitungsphase \(allgemein\)\): 3-6 Wochen/);
  assert.match(angezeigt, /zustimmen muss er/);
  assert.match(angezeigt, /wochenregeln \{typ:'vo2max', min:1, max:2, bis:<in 3-6 Wochen>, grund\}/);

  const block = M.mastersSatz(r, { letzter: null, tageSeit: 20, faellig: true }, { block: { bis: "2026-12-09", min: 1, max: 2, grund: "VO2max faellt" } });
  assert.match(block, /VO2max-ENTWICKLUNGSBLOCK bis 2026-12-09 \(VO2max faellt\): in jeder Woche sind die harten Tage VO2max-Formate/);
  assert.match(block, /1 bis 2 je Woche — die Schwelle laeuft nur auf Erhalt/);
  assert.doesNotMatch(block, /FAELLIG|angezeigt/, "im Block gilt der Block, nicht der Erhalt");
  // Einsteiger (und eine Fundamentphase, die als Einsteiger zaehlt): kein VO2max-Satz.
  const neu = M.mastersRahmen({ alter: 52, sport: "laufsport", level: "einsteiger", wochenstunden: 7 });
  assert.doesNotMatch(M.mastersSatz(neu, null, { anzeichen: ["x"], block: { bis: "2026-12-09", min: 1, max: 2, grund: null } }), /VO2max/);
});

// ── Der Block als Wochenregel ─────────────────────────────────────────────────

test("das Werkzeug: nur wo der Block erlaubt ist (vo2maxErlaubt), 3 bis 6 Wochen, mit Grund — sonst einzeln abgelehnt", () => {
  const regel = (extra = {}) => ({ typ: "vo2max", min: 1, max: 2, bis: shiftIsoDate(HEUTE, 28), grund: "VO2max faellt", ...extra });
  const nein = wochenregelnAusEingabe([regel()], HEUTE, { vo2maxErlaubt: false });
  assert.deepEqual(nein.regeln, []);
  assert.match(nein.abgelehnt[0], /Entwicklungsblock gilt nur in einer Ausdauersportart/);

  const ok = wochenregelnAusEingabe([regel()], HEUTE, { vo2maxErlaubt: true });
  assert.deepEqual(ok.regeln, [{ typ: "vo2max", min: 1, max: 2, bis: shiftIsoDate(HEUTE, 28), grund: "VO2max faellt" }]);
  // Dauer: bis und mit dem 21. Tag ab heute ist das Minimum (drei Wochen), der 42. das Maximum.
  assert.equal(wochenregelnAusEingabe([regel({ bis: shiftIsoDate(HEUTE, 20) })], HEUTE, { vo2maxErlaubt: true }).regeln.length, 1);
  assert.equal(wochenregelnAusEingabe([regel({ bis: shiftIsoDate(HEUTE, 41) })], HEUTE, { vo2maxErlaubt: true }).regeln.length, 1);
  for (const bis of [shiftIsoDate(HEUTE, 19), shiftIsoDate(HEUTE, 42), undefined]) {
    const r = wochenregelnAusEingabe([regel({ bis })], HEUTE, { vo2maxErlaubt: true });
    assert.deepEqual(r.regeln, [], String(bis));
    assert.match(r.abgelehnt[0], /dauert 3 bis 6 Wochen/);
  }
  assert.match(wochenregelnAusEingabe([regel({ grund: " " })], HEUTE, { vo2maxErlaubt: true }).abgelehnt[0], /braucht einen Grund/);
  assert.match(wochenregelnAusEingabe([regel({ min: 0 })], HEUTE, { vo2maxErlaubt: true }).abgelehnt[0], /1 bis 2 je Woche/);
  assert.match(wochenregelnAusEingabe([regel({ max: 3 })], HEUTE, { vo2maxErlaubt: true }).abgelehnt[0], /1 bis 2 je Woche/);
  // Ohne min/max: einer bis zwei.
  assert.deepEqual(wochenregelnAusEingabe([{ typ: "vo2max", bis: shiftIsoDate(HEUTE, 28), grund: "Vorbereitung" }], HEUTE, { vo2maxErlaubt: true }).regeln[0], {
    typ: "vo2max",
    min: 1,
    max: 2,
    bis: shiftIsoDate(HEUTE, 28),
    grund: "Vorbereitung",
  });
  // Kraft und Qualitaet sind unberuehrt.
  assert.equal(wochenregelnAusEingabe([{ typ: "kraft", min: 2 }], HEUTE).regeln.length, 1);
});

test("das Skelett behaelt den Block nur mit Ende; der Text nennt ihn", () => {
  const s = normalisiereSkelett({
    eintraege: [],
    wochenregeln: [
      { typ: "vo2max", min: 1, max: 2, bis: "2026-12-09", grund: "VO2max faellt" },
      { typ: "qualitaet", min: 2, max: 2 },
    ],
    gesetztAm: "2026-11-11T08:00:00Z",
    quelle: "chat",
  });
  assert.deepEqual(s.wochenregeln.map((r) => r.typ).sort(), ["qualitaet", "vo2max"]);
  const ohneEnde = normalisiereSkelett({ eintraege: [], wochenregeln: [{ typ: "vo2max", min: 1 }], gesetztAm: "2026-11-11T08:00:00Z", quelle: "chat" });
  assert.equal(ohneEnde, null, "ein Block ohne Ende ist keiner — und sonst steht nichts im Skelett");
  assert.equal(
    wochenregelText({ typ: "vo2max", min: 1, max: 2, bis: "2026-12-09", grund: "VO2max faellt" }),
    "VO2max-Entwicklungsblock: 1 bis 2 VO2max-Formate (Schwelle nur auf Erhalt) je Woche bis 2026-12-09 — VO2max faellt",
  );
});

const tag = (date, title, sessionTyp, extra = {}) => ({ date, title, sessionTyp, ...extra });

test("der Wochenvertrag zaehlt den Block: VO2max mit Dosis je Kalenderwoche, eine Ausnahme laesst ihn ruhen", () => {
  const regeln = [{ typ: "vo2max", min: 1, max: 2, bis: shiftIsoDate(MO, 20), grund: "Vorbereitung" }];
  const basis = { kraft: null, qualitaet: { min: 1, max: 2 }, ausnahmen: [] };
  const soll = W.wendeRegelnAn(basis, regeln, MO, shiftIsoDate(MO, 6));
  assert.deepEqual(soll.vo2max, { min: 1, max: 2, bis: shiftIsoDate(MO, 20), grund: "Vorbereitung" });
  assert.equal(W.wendeRegelnAn(basis, regeln, shiftIsoDate(MO, 21), shiftIsoDate(MO, 27)).vo2max ?? null, null, "nach dem Ende kein Block");
  assert.equal(W.wendeRegelnAn(basis, [{ typ: "vo2max", min: 1 }], MO, shiftIsoDate(MO, 6)).vo2max ?? null, null, "ohne Ende kein Block");

  // Eine ausgeplante Woche ab dem naechsten Montag: nur Schwelle — der Block fehlt.
  const naechster = shiftIsoDate(MO, 7);
  const woche = (harte) => [
    tag(naechster, "Lauf", "z1z2", { durationMin: 45 }),
    tag(shiftIsoDate(naechster, 1), harte.title, harte.typ, { durationMin: 60, arbeitMin: harte.arbeitMin }),
    ...[2, 3, 4, 5, 6].map((i) => tag(shiftIsoDate(naechster, i), "Lauf", "z1z2", { durationMin: 45 })),
  ];
  const sollFn = (montag, sonntag) => W.wendeRegelnAn({ ...basis, ausnahmen: [] }, regeln, montag, sonntag);
  const nurSchwelle = W.wochenBilanzen({ zeilen: woche({ title: "Schwelle 3x10", typ: "schwelle", arbeitMin: 30 }), heute: HEUTE, soll: sollFn })[0];
  assert.equal(nurSchwelle.vo2max.ist, 0);
  const befund = W.vo2maxBefund(nurSchwelle);
  assert.match(befund.text, /keine VO2max-Einheit mit Dosis geplant — der VEREINBARTE Entwicklungsblock/);
  assert.match(befund.athletenText, /fehlt die VO2max-Einheit deines Entwicklungsblocks/);
  assert.doesNotMatch(befund.athletenText, /R-\d|Abschnitt|\b(fuer|ueber|laeuft)\b/);
  // Mit einem VO2max-Format ueber der Dosis: kein Befund. Darunter zaehlt es nicht.
  const mit = W.wochenBilanzen({ zeilen: woche({ title: "4x4 Min VO2max", typ: "hit", arbeitMin: 16 }), heute: HEUTE, soll: sollFn })[0];
  assert.equal(mit.vo2max.ist, 1);
  assert.equal(W.vo2maxBefund(mit), null);
  const unter = W.wochenBilanzen({ zeilen: woche({ title: "Ronnestad 30/15", typ: "hit", arbeitMin: 7 }), heute: HEUTE, soll: sollFn })[0];
  assert.equal(unter.vo2max.ist, 0, "unter der Dosis zaehlt das Format nicht");
  // Eine Entlastungswoche laesst den Block ruhen.
  const deload = (montag, sonntag) =>
    W.wendeRegelnAn({ ...basis, ausnahmen: [{ art: "deload", von: montag, bis: sonntag, grund: "Entlastungswoche (Zyklus)", gilt: ["qualitaet"] }] }, regeln, montag, sonntag);
  const ruht = W.wochenBilanzen({ zeilen: woche({ title: "Schwelle", typ: "schwelle", arbeitMin: 30 }), heute: HEUTE, soll: deload })[0];
  assert.equal(ruht.vo2max.ausgenommen, "Entlastungswoche (Zyklus)");
  assert.equal(W.vo2maxBefund(ruht), null);
  // Zeile im Kontext und Auftrag an die Planung.
  assert.match(W.bilanzZeile(nurSchwelle), /VO2max 0 von 1 \(Entwicklungsblock bis /);
  const auftrag = W.wochenvertragAuftrag({ soll: sollFn, heute: HEUTE, tage: 14 });
  assert.match(auftrag, /VO2max-Entwicklungsblock: mindestens 1 VO2max-Format \(mind\. 12 Min ueber der Schwelle\), Schwelle nur auf Erhalt/);
});

test("der Pruef-Kontext gibt den Block nur, wo er gilt: Masters mit VO2max-Pflicht, nicht in der Fundamentphase", () => {
  const jahr = Number(HEUTE.slice(0, 4));
  const skelett = { eintraege: [], wochenregeln: [{ typ: "vo2max", min: 1, max: 2, bis: shiftIsoDate(HEUTE, 28), grund: "Vorbereitung" }], gesetztAm: "2026-11-11T08:00:00Z", quelle: "chat" };
  const kontext = (profil) =>
    baueWochenKontext({
      profile: { sport: "laufsport", level: "amateur", memberSince: new Date("2026-03-02T08:00:00Z"), birthYear: jahr - 52, weeklyGoalHours: 7, trainingSkeleton: skelett, ...profil },
      races: [],
      heute: HEUTE,
      aktivitaeten: [],
      krank: false,
      terminTage: [],
    });
  const naechster = shiftIsoDate(MO, 7);
  assert.ok(kontext({}).soll(naechster, shiftIsoDate(naechster, 6)).vo2max, "Masters: der Block gilt");
  // Seit dem 16.11.2026 fuer alle mit Ausdauerkern (VO2max fuer alle), nicht nur ab 45.
  assert.ok(kontext({ birthYear: jahr - 30 }).soll(naechster, shiftIsoDate(naechster, 6)).vo2max, "unter 45 mit Ausdauerkern: der Block gilt");
  assert.equal(kontext({ birthYear: jahr - 30, sport: "hyrox" }).soll(naechster, shiftIsoDate(naechster, 6)).vo2max ?? null, null, "Hyrox unter 45: kein Ausdauerkern");
  assert.equal(kontext({ birthYear: jahr - 30, level: "einsteiger" }).soll(naechster, shiftIsoDate(naechster, 6)).vo2max ?? null, null, "Einsteiger: nicht");
  assert.equal(kontext({ sport: "fussball" }).soll(naechster, shiftIsoDate(naechster, 6)).vo2max ?? null, null, "Fussball: R-83 gilt nicht");
  const wieder = { art: "wiedereinstieg", beginn: shiftIsoDate(HEUTE, -30), quelle: "athlet", pauseWochen: 20 };
  assert.equal(kontext({ fundament: wieder }).soll(naechster, shiftIsoDate(naechster, 6)).vo2max ?? null, null, "in der Fundamentphase nichts ueber der Schwelle");
});

test("Verdrahtung: Pruefung, Zweitversuch, /plan und Kontext kennen den Block", () => {
  const sanity = lies("../lib/planSanity.ts");
  assert.match(sanity, /const block = vo2maxBefund\(b\);/);
  assert.match(sanity, /befunde\.push\(\.\.\.pruefeVo2maxBlock\(ctx, bilanzen\)\);/, "die Pruefung ruft den Block-Befund auch");
  assert.match(sanity, /wochenregel: "vo2max",/);
  // Zwischen Qualitaet und Block steht seit dem 16.11.2026 die Untergrenze nach Wochenstunden
  // (katalogLuecke), danach darf die vereinbarte Sportart folgen (tests/sportWochenregel.test.mjs)
  // und seit dem 17.11.2026 der lange Lauf (tests/langerLauf.test.mjs) — der Block bleibt im
  // Zweitversuch. Ebenfalls seit dem 17.11.2026 haengt hinter der Untergrenze die MX-Woche
  // (mxLuecke, tests/mxWoche.test.mjs), umgebrochen und mit Kommentar.
  assert.match(
    lies("../lib/plan.ts"),
    /qualitaetBefund\(b\)\?\.text(?:\s*\?\?\s*\([^\n]*katalogLuecke\(b\) : null\))?(?:\s*\?\?\s*(?:\/\/[^\n]*\n\s*)?mxLuecke\(b\)\?\.text\s*\?\?\s*null)?,\s*vo2maxBefund\(b\)\?\.text,?\s*(?:\.\.\.sportBefunde\(b\)\.map\(\(s\) => s\.text\),?\s*)?(?:langerLaufBefund\(b\)\?\.text,?\s*)?\]/,
  );
  assert.match(lies("../app/plan/page.tsx"), /b\.wochenregel === "qualitaet" \|\| b\.wochenregel === "vo2max"/);
  const coach = lies("../lib/coach.ts");
  assert.match(coach, /vo2maxBlockAus\(/);
  assert.match(coach, /entwicklungsAnzeichen\(/);
  // Die Anzeichen nur im Chat: dort schlaegt der Coach den Block vor (nur dort laedt man den Verlauf).
  for (const datei of ["../lib/chatbot.ts", "../app/api/coach/route.ts"]) {
    const s = lies(datei);
    assert.match(s, /getVo2maxVerlauf\(/, datei);
    // Geladen heisst nicht angekommen: der Verlauf muss im Aufruf des Kontexts stehen
    // (Pruefer-Befund 11.11.2026, sonst kostet er eine Abfrage je Zug ohne Wirkung).
    assert.match(s, /const vo2maxVerlauf = mastersRahmenAusProfil\(/, datei);
    assert.match(s, /buildAthleteContext\(\{[^}]*\bvo2maxVerlauf,/, `${datei}: vo2maxVerlauf fehlt im Aufruf von buildAthleteContext`);
  }
  assert.doesNotMatch(lies("../lib/plan.ts"), /getVo2maxVerlauf\(/, "../lib/plan.ts");
  // Die Werkzeug-Beschreibung nennt die Art und ihre Grenzen.
  const werkzeug = lies("../lib/settingsTool.ts");
  assert.match(werkzeug, /enum: \["kraft", "qualitaet", "vo2max"(?:, "sport")?(?:, "block")?\]/);
  assert.match(werkzeug, /vo2maxErlaubt: blockErlaubt/);
  assert.match(werkzeug, /rahmenFuerBlock \? rahmenFuerBlock\.vo2maxPflicht : vo2maxPflichtAus\(\{ sport: profil\.sport, level: steuerung\.zyklusLevel \}\)/);
});

// ── Reiz-Bilanz und Protein ───────────────────────────────────────────────────

test("die Reiz-Bilanz nennt fuer Masters den Reiz nach 14 statt 21 Tagen faellig", () => {
  const laeufe = [];
  for (let i = 1; i <= 40; i += 2) {
    laeufe.push({ id: `l${i}`, date: shiftIsoDate(HEUTE, -i), type: "Lauf", durationMin: 50, avgPaceMinPerKm: 6.0, paceZonen: { gedecktSek: 3000, zonenSek: [600, 2400, 0, 0, 0] } });
  }
  // Der letzte Ueber-Schwellen-Reiz vor 17 Tagen: fuer Masters faellig, sonst noch nicht.
  laeufe.push({ id: "reiz", date: shiftIsoDate(HEUTE, -17), type: "Lauf", durationMin: 50, avgPaceMinPerKm: 5.0, paceZonen: { gedecktSek: 3000, zonenSek: [900, 600, 0, 600, 900] } });
  const masters = reizBilanz(laeufe, 4.5, HEUTE, { masters: true, hinweis: true });
  const jung = reizBilanz(laeufe, 4.5, HEUTE, { masters: false, hinweis: true });
  assert.equal(masters.faellig, true, masters.text);
  assert.equal(jung.faellig, false, jung.text);
  assert.match(masters.text, /ab 45 Jahren ist er mind\. alle 1-2 Wochen Pflicht/);
});

test("Protein am oberen Ende ab 45: 0.4 g/kg nach der Einheit, 2.0 g/kg am Tag, auf 3-4 Mahlzeiten verteilt", () => {
  const basis = {
    heutePlan: [{ slot: "am", title: "Lauf" }, { slot: "pm", title: "Kraft" }],
    morgenPlan: [],
    heuteAktivitaeten: [{ date: HEUTE, type: "Kraft", title: "Kraft", durationMin: 45 }],
    letzte21Tage: [],
    mahlzeitenHeute: [{ protein: 40 }],
    gewichtKg: 80,
  };
  const jung = pruefeErnaehrungsregeln(basis);
  const alt = pruefeErnaehrungsregeln({ ...basis, masters: true });
  const doppel = (h) => h.find((x) => x.regel === "14.1-doppeltag").leitplanke;
  assert.match(doppel(jung), /24-32 g Protein/);
  assert.match(doppel(alt), /32 g Protein/);
  assert.doesNotMatch(doppel(alt), /24-32/);
  const protein = (h) => h.find((x) => x.regel === "14.3-protein");
  assert.match(protein(jung).anlass, /Tagesziel von 128 g \(1\.6-2(\.0)? g\/kg bei 80 kg\)/);
  assert.match(protein(alt).anlass, /Tagesziel von 160 g \(2\.0 g\/kg bei 80 kg, ab 45 am oberen Ende\)/);
  assert.match(protein(alt).leitplanke, /auf 3-4 proteinhaltige Mahlzeiten verteilen/);
  assert.match(protein(alt).leitplanke, /Krafttraining/);

  // Der Wochen-Essplan: 2.0 statt 1.8 g/kg.
  assert.deepEqual(proteinZielAus({ ausZielen: null, gewicht: 80, masters: false }).proteinZielG, 145);
  const m = proteinZielAus({ ausZielen: null, gewicht: 80, masters: true });
  assert.equal(m.proteinZielG, 160);
  assert.match(m.proteinHerkunft, /2\.0 g je kg Körpergewicht \(80 kg\), ab 45 am oberen Ende, verteilt auf 3–4 Mahlzeiten mit Protein/);
  assert.equal(proteinZielAus({ ausZielen: null, gewicht: null, masters: true }).proteinZielG, null);
  // Ein ERZEUGTES Ziel darunter traegt die Regel nicht (Pruefer-Befund 11.11.2026: alle drei
  // Konten ab 45 lagen darunter) — ein im Chat GESETZTES gilt. Ohne Masters gilt jedes.
  assert.equal(proteinZielAus({ ausZielen: 130, gewicht: 80, masters: true }).proteinZielG, 160);
  assert.equal(proteinZielAus({ ausZielen: 130, gewicht: 80, masters: true, gesetzt: true }).proteinZielG, 130);
  assert.equal(proteinZielAus({ ausZielen: 170, gewicht: 80, masters: true }).proteinZielG, 170, "darueber bleibt es");
  assert.equal(proteinZielAus({ ausZielen: 130, gewicht: 80, masters: false }).proteinZielG, 130);

  // Der Hinweis nach der Kraft: dieselbe Regel.
  const erzeugt = pruefeErnaehrungsregeln({ ...basis, masters: true, proteinZielG: 130 });
  assert.match(protein(erzeugt).anlass, /Tagesziel von 160 g/);
  const gesetzt = pruefeErnaehrungsregeln({ ...basis, masters: true, proteinZielG: 130, proteinZielGesetzt: true });
  assert.match(protein(gesetzt).anlass, /Tagesziel von 130 g/);
});

// ── Das Werkzeug gegen die lokale Datenbank ───────────────────────────────────

test("das Werkzeug setzt den Block fuer jeden mit Ausdauerkern und lehnt ihn ohne ab", { skip: LOKAL ? false : "nur gegen eine lokale Datenbank" }, async () => {
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { getAthleteProfile } = await import("../lib/repo.ts");
  const { executeSettingsTool } = await import("../lib/settingsTool.ts");
  const { todayIsoZurich } = await import("../lib/time.ts");
  const heute = todayIsoZurich();
  const jahr = Number(heute.slice(0, 4));
  const ids = [];
  after(async () => {
    for (const id of ids) await db.delete(users).where(eq(users.id, id));
  });
  const konto = async (birthYear, sport = "laufsport") => {
    const [u] = await db.insert(users).values({ email: `masters-${randomUUID()}@test.invalid`, name: "Probe" }).returning({ id: users.id });
    ids.push(u.id);
    await db.insert(athleteProfiles).values({
      userId: u.id,
      sport,
      level: "amateur",
      birthYear,
      weeklyGoalHours: 7,
      coachIntroCompleted: true,
      timezone: "Europe/Zurich",
      setupCompletedAt: new Date(Date.now() - 200 * 86_400_000),
    });
    return u.id;
  };
  const bis = shiftIsoDate(heute, 28);
  const alt = await konto(jahr - 52);
  const r = await executeSettingsTool(alt, { reasoning: "Er will den Block.", wochenregeln: [{ typ: "vo2max", bis, grund: "VO2max faellt" }] });
  assert.match(r, /VO2max-Entwicklungsblock/, r);
  assert.deepEqual((await getAthleteProfile(alt)).trainingSkeleton.wochenregeln, [{ typ: "vo2max", min: 1, max: 2, bis, grund: "VO2max faellt" }]);
  // Aufheben geht wie bei den anderen Arten.
  await executeSettingsTool(alt, { reasoning: "doch nicht", wochenregelnAufheben: ["vo2max"] });
  assert.deepEqual((await getAthleteProfile(alt)).trainingSkeleton?.wochenregeln ?? [], []);

  // Seit dem 16.11.2026 auch unter 45, wenn die Sportart einen Ausdauerkern hat.
  const jung = await konto(jahr - 30);
  const j = await executeSettingsTool(jung, { reasoning: "Block", wochenregeln: [{ typ: "vo2max", bis, grund: "VO2max faellt" }] });
  assert.match(j, /VO2max-Entwicklungsblock/, j);
  assert.deepEqual((await getAthleteProfile(jung)).trainingSkeleton.wochenregeln, [{ typ: "vo2max", min: 1, max: 2, bis, grund: "VO2max faellt" }]);
  // Ohne Ausdauerkern (Hyrox unter 45) bleibt er abgelehnt.
  const hyrox = await konto(jahr - 30, "hyrox");
  const n = await executeSettingsTool(hyrox, { reasoning: "Block", wochenregeln: [{ typ: "vo2max", bis, grund: "VO2max faellt" }] });
  assert.match(n, /Entwicklungsblock gilt nur in einer Ausdauersportart/, n);
  assert.deepEqual((await getAthleteProfile(hyrox)).trainingSkeleton?.wochenregeln ?? [], [], "nichts gespeichert");
});
