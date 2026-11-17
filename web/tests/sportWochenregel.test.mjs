// Eine weitere Sportart als Abmachung je Woche ("Rad 1x pro Woche, wenn es drin liegt").
//
// Fynn, 05.11.2026: der Coach sagte "Rad bleibt Erhaltung, eine Einheit pro Woche", Fynn
// "Top". Speichern liess sich das nur als Satz in den Anweisungen — die Wochenregeln
// kannten nur Kraft, Qualitaet und VO2max. Am 07.11. schrieb der Coach den Satz zu
// "0-1x optional" um, und ab dem 16.11. stand zwei Wochen lang kein Rad im Plan. Nichts
// zaehlte es, nichts meldete es.
import { test } from "node:test";
import assert from "node:assert/strict";

const { normalisiereSkelett, wochenregelText, wochenregelLabel } = await import("../lib/skeleton.ts");
const { familieDerPlanzeile, wendeRegelnAn, wochenBilanzen, sportBefunde, wochenvertragAuftrag } = await import("../lib/wochenvertrag.ts");
const { pruefePlan } = await import("../lib/planSanity.ts");
const { wochenregelnAusEingabe } = await import("../lib/settingsTool.ts");

const RAD = { typ: "sport", sport: "radsport", min: 1, grund: "wenn es drin liegt" };
const LEER = { kraft: null, qualitaet: null, ausnahmen: [] };
const z = (date, title, extra = {}) => ({ date, title, detail: "", durationMin: 45, sessionTyp: "z1z2", ...extra });
// Woche Mo 23.11. bis So 29.11.2026, "heute" der Montag davor: ganz in der Zukunft, ausgeplant.
const HEUTE = "2026-11-16";
const woche = (titel = {}) =>
  ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"].map((d) => z(d, titel[d] ?? "Lockerer Lauf"));
const bilanz = (zeilen, regeln = [RAD], ausnahmen = [], opts = {}) =>
  wochenBilanzen({ zeilen, heute: opts.heute ?? HEUTE, soll: (m, s) => wendeRegelnAn({ ...LEER, ausnahmen }, regeln, m, s), ...opts }).find((b) => b.montag === "2026-11-23");

test("die Regel wird gespeichert: je Sportart eine, nur mit Untergrenze und zaehlbarer Sportart", () => {
  const s = normalisiereSkelett({ eintraege: [], wochenregeln: [RAD, { typ: "sport", sport: "schwimmen", min: 1 }, { typ: "sport", sport: "radsport", min: 2 }] });
  assert.deepEqual(
    s.wochenregeln.map((r) => `${r.sport}:${r.min}`),
    ["radsport:2", "schwimmen:1"],
    "die juengste Regel derselben Sportart gewinnt, eine andere Sportart steht daneben",
  );
  assert.equal(normalisiereSkelett({ eintraege: [], wochenregeln: [{ typ: "sport", sport: "radsport", min: 0 }] }), null, "ohne Untergrenze keine Abmachung");
  assert.equal(normalisiereSkelett({ eintraege: [], wochenregeln: [{ typ: "sport", min: 1 }] }), null, "ohne Sportart keine Abmachung");
  assert.match(wochenregelText(RAD), /^Rad: mindestens 1 Einheit je Woche, dauerhaft — wenn es drin liegt$/);
  assert.equal(wochenregelLabel(RAD), "Rad: mindestens 1 Einheit");
});

test("die Sportart einer Planzeile: auch die Ersatzzeilen der Beschwerden-Sperre", () => {
  assert.equal(familieDerPlanzeile("Rad Z2 60 Min"), "rad");
  assert.equal(familieDerPlanzeile("Locker aufs Rad statt Schwellenlauf"), "rad");
  assert.equal(familieDerPlanzeile("Locker statt «Rad-Intervalle 4x8»"), "rad", "nur die Intensitaet weicht, die Sportart bleibt");
  assert.equal(familieDerPlanzeile("Locker statt «Schwellenlauf 3x8»"), "lauf");
  assert.equal(familieDerPlanzeile("Ersatz ohne Laufen — Crosstrainer oder Schwimmen"), null, "offen");
  assert.equal(familieDerPlanzeile("Pause — Laufen ruht, die Wade braucht Ruhe"), null, "die Pause der Sperre ist ein Ruhetag, kein Lauf");
  assert.equal(familieDerPlanzeile("Locker statt «Strecke X: 4x Motos à 15 Min»"), "mx", "das Zitat bis zum letzten »");
  assert.equal(familieDerPlanzeile("Rad statt Lauf wegen Regen"), "rad", "ein Titel des Modells mit «statt»");
  assert.equal(familieDerPlanzeile("Grundlage 45 Min"), null);
});

test("eine Woche ohne Rad ist ein Befund — in den Worten des Athleten und als Auftrag an die Planung", () => {
  const b = bilanz(woche());
  assert.deepEqual(b.sportarten.map((s) => [s.name, s.ist, s.min]), [["Rad", 0, 1]]);
  const befunde = sportBefunde(b);
  assert.equal(befunde.length, 1);
  assert.match(befunde[0].athletenText, /In der Woche ab Mo 23\.11\. steht keine Rad-Einheit im Plan\. Abgemacht ist 1 pro Woche\./);
  assert.match(befunde[0].text, /VEREINBART ist 1 je Woche/);
  assert.deepEqual(sportBefunde(bilanz(woche({ "2026-11-25": "Rad Z2 60 Min" }))), [], "mit einer Radeinheit erfuellt");
  assert.deepEqual(sportBefunde(bilanz(woche({ "2026-11-25": "Locker aufs Rad statt Lauf" }))), [], "auch als Ersatzzeile");
  const auftrag = wochenvertragAuftrag({ soll: (m, s) => wendeRegelnAn(LEER, [RAD], m, s), heute: "2026-11-23", tage: 7 });
  assert.match(auftrag, /Rad mindestens 1 \(vereinbart: wenn es drin liegt; locker — ob zusaetzlich oder an Stelle einer lockeren Einheit, sagen seine Anweisungen; nie an Stelle des Ankers oder einer harten Einheit\)/);
});

test("was die Abmachung ruhen laesst: Taper, Krankheit — der Deload nicht; ausgefallen zaehlt nicht, aufgezeichnet schon", () => {
  const taper = [{ art: "taper", von: "2026-11-20", bis: "2026-11-29", grund: "Taper", gilt: ["qualitaet"] }];
  assert.deepEqual(sportBefunde(bilanz(woche(), [RAD], taper)), []);
  assert.equal(bilanz(woche(), [RAD], taper).sportarten[0].ausgenommen, "Taper");
  const deload = [{ art: "deload", von: "2026-11-23", bis: "2026-11-29", grund: "Entlastungswoche", gilt: ["qualitaet"] }];
  assert.equal(sportBefunde(bilanz(woche(), [RAD], deload)).length, 1, "eine lockere Radeinheit passt auch in die Entlastung");
  const ausgefallen = woche({ "2026-11-25": "Rad Z2 60 Min" }).map((r) => (r.date === "2026-11-25" ? { ...r, outcome: "ausgefallen" } : r));
  assert.equal(sportBefunde(bilanz(ausgefallen)).length, 1);
  // In der laufenden Woche zaehlt eine aufgezeichnete Fahrt von gestern.
  const laufend = woche();
  const b = bilanz(laufend, [RAD], [], { heute: "2026-11-26", vergangenesGeliefert: true, sportErledigt: [{ date: "2026-11-24", familie: "rad" }] });
  assert.deepEqual(b.sportarten[0].tage, ["2026-11-24"]);
  // Eine Regel mit Beginn gilt erst ab ihrer Woche.
  assert.equal(bilanz(woche(), [{ ...RAD, ab: "2026-11-30" }]).sportarten, undefined);
});

test("/plan zeigt es als Abmachung (Warnung mit Sportart), dieselbe Bilanz wie Zweitversuch und Werkzeug", () => {
  const befunde = pruefePlan(woche(), { einheiten: 0, gruppen: [] }, { wochen: { soll: (m, s) => wendeRegelnAn(LEER, [RAD], m, s), heute: HEUTE } });
  const rad = befunde.filter((b) => b.wochenregel === "sport");
  assert.equal(rad.length, 1);
  assert.equal(rad[0].stufe, "warnung");
  assert.equal(rad[0].sport, "radsport");
  assert.equal(rad[0].woche, "2026-11-23");
});

test("das Werkzeug: die Sportart ist Pflicht, die Zahl ab 1", () => {
  const ok = wochenregelnAusEingabe([RAD], HEUTE);
  assert.deepEqual(ok.regeln, [{ typ: "sport", sport: "radsport", min: 1, grund: "wenn es drin liegt" }]);
  assert.deepEqual(ok.abgelehnt, []);
  assert.equal(wochenregelnAusEingabe([{ typ: "sport", min: 1 }], HEUTE).regeln.length, 0);
  assert.match(wochenregelnAusEingabe([{ typ: "sport", min: 1 }], HEUTE).abgelehnt[0], /"sport" muss eine Sportart sein/);
  assert.match(wochenregelnAusEingabe([{ typ: "sport", sport: "radsport", min: 0 }], HEUTE).abgelehnt[0], /mindestens 1 je Woche/);
});

test("der Zweitversuch des Neuaufbaus zaehlt die fehlende Sportart als Verstoss", async () => {
  const { wochenLueckenImVorschlag } = await import("../lib/plan.ts");
  const TAG = { "2026-11-23": "Mo", "2026-11-24": "Di", "2026-11-25": "Mi", "2026-11-26": "Do", "2026-11-27": "Fr", "2026-11-28": "Sa", "2026-11-29": "So" };
  const vorschlag = (zeilen) => zeilen.map((r) => ({ ...r, day: TAG[r.date], watchEligible: false }));
  const kontext = { wochen: { soll: (m, s) => wendeRegelnAn(LEER, [RAD], m, s), heute: HEUTE } };
  const norm = { von: "2026-11-23", tage: 7 };
  const ohne = wochenLueckenImVorschlag(vorschlag(woche()), [], null, "amateur", norm, kontext);
  assert.ok(ohne.some((x) => /VEREINBART ist 1 je Woche \(Wochenzahl im Skelett, Sportart radsport\)/.test(x)), ohne.join(" | "));
  const mit = wochenLueckenImVorschlag(vorschlag(woche({ "2026-11-25": "Rad Z2 60 Min" })), [], null, "amateur", norm, kontext);
  assert.deepEqual(mit.filter((x) => /radsport/.test(x)), []);
});

// ── «Wenn es drin liegt» (Entscheid vom 17.11.2026) ───────────────────────────
// Eine weiche Abmachung: eingeplant, wenn Wochenumfang, Abstand harter Tage und feste Termine
// es zulassen; passt sie nicht, faellt sie ohne Befund weg. Fehlt sie, obwohl Platz gewesen
// waere, ist das eine Warnung mit Zweitversuch. So hat Fynn es gesagt: "ich moechte es einmal
// pro Woche, wenn es drin liegt".
const WEICH = { typ: "sport", sport: "radsport", min: 1, weich: true };
const { sportPlatz } = await import("../lib/wochenvertrag.ts");

test("weich wird gespeichert, nur bei einer Sportart, und steht im Wortlaut", () => {
  const s = normalisiereSkelett({ eintraege: [], wochenregeln: [WEICH, { typ: "qualitaet", min: 2, weich: true }] });
  assert.equal(s.wochenregeln.find((r) => r.typ === "sport").weich, true);
  assert.equal(s.wochenregeln.find((r) => r.typ === "qualitaet").weich, undefined, "nur bei typ sport");
  assert.equal(wochenregelLabel(WEICH), "Rad: mindestens 1 Einheit (wenn es drin liegt)");
  assert.deepEqual(wochenregelnAusEingabe([WEICH], HEUTE).regeln, [{ typ: "sport", sport: "radsport", weich: true, min: 1 }]);
  const auftrag = wochenvertragAuftrag({ soll: (m, so) => wendeRegelnAn(LEER, [WEICH], m, so), heute: "2026-11-23", tage: 7 });
  assert.match(auftrag, /Rad mindestens 1, WENN ES DRIN LIEGT/);
});

test("ohne Platz kein Befund — mit Platz (ein freier Tag, Umfang reicht) eine Warnung", () => {
  const soll = (m, so) => wendeRegelnAn(LEER, [WEICH], m, so);
  // Jeder Tag belegt: kein Platz, kein Befund.
  const voll = wochenBilanzen({ zeilen: woche(), heute: HEUTE, soll }).find((b) => b.montag === "2026-11-23");
  assert.equal(voll.sportarten[0].platz, null);
  assert.deepEqual(sportBefunde(voll), []);
  // Ein nicht vereinbarter Ruhetag am Mittwoch: dort waere Platz.
  const mitRuhe = woche().map((z) => (z.date === "2026-11-25" ? { ...z, title: "Ruhetag", sessionTyp: "ruhe", durationMin: 0 } : z));
  const frei = wochenBilanzen({ zeilen: mitRuhe, heute: HEUTE, soll }).find((b) => b.montag === "2026-11-23");
  assert.equal(frei.sportarten[0].platz, "2026-11-25");
  const [befund] = sportBefunde(frei);
  assert.match(befund.athletenText, /^In der Woche ab Mo 23\.11\. steht keine Rad-Einheit im Plan, obwohl am Mi 25\.11\. Platz wäre\. Abgemacht ist 1 pro Woche, wenn es drin liegt\./);
  // Ein vereinbarter Ruhetag (gepinnt oder im Skelett) ist kein Platz.
  const gepinnt = mitRuhe.map((z) => (z.date === "2026-11-25" ? { ...z, pinned: true } : z));
  assert.equal(wochenBilanzen({ zeilen: gepinnt, heute: HEUTE, soll }).find((b) => b.montag === "2026-11-23").sportarten[0].platz, null);
  assert.equal(
    wochenBilanzen({ zeilen: mitRuhe, heute: HEUTE, soll, gesperrteWochentage: new Set(["Mi"]) }).find((b) => b.montag === "2026-11-23").sportarten[0].platz,
    null,
    "Ruhetag im Skelett",
  );
  // Der Umfang reicht nicht: 6 x 45 Min geplant, Grenze 300, eine Radfahrt dauert bei ihm 60.
  const erledigt = [{ date: "2026-11-10", familie: "rad", durationMin: 60 }, { date: "2026-11-03", familie: "rad", durationMin: 60 }];
  const knapp = wochenBilanzen({ zeilen: mitRuhe, heute: HEUTE, soll, sportErledigt: erledigt, umfangGrenze: () => 300 }).find((b) => b.montag === "2026-11-23");
  assert.equal(knapp.sportarten[0].platz, null, "270 + 60 liegt ueber 300");
  const genug = wochenBilanzen({ zeilen: mitRuhe, heute: HEUTE, soll, sportErledigt: erledigt, umfangGrenze: () => 330 }).find((b) => b.montag === "2026-11-23");
  assert.equal(genug.sportarten[0].platz, "2026-11-25");
  // Die feste Abmachung (ohne weich) bleibt ein Befund, auch ohne Platz.
  const fest = wochenBilanzen({ zeilen: woche(), heute: HEUTE, soll: (m, so) => wendeRegelnAn(LEER, [RAD], m, so) }).find((b) => b.montag === "2026-11-23");
  assert.equal(sportBefunde(fest).length, 1);
  assert.equal(typeof sportPlatz, "function");
});
