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
const { familieDerPlanzeile, wendeRegelnAn, wochenBilanzen, sportBefunde, wochenvertragAuftrag, bilanzZeile } = await import("../lib/wochenvertrag.ts");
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

// Die Woche ab Mo 23.11.: EIN Ruhetag (der bleibt), sonst Hartes, Vereinbartes und Langes. Keine
// Einheit, die wechseln koennte, und kein freier Tag.
const OHNE_PLATZ = {
  "2026-11-23": ["Intervalle", { sessionTyp: "hit", durationMin: 60 }],
  "2026-11-24": ["Lockerer Lauf", { pinned: true }],
  "2026-11-25": ["Schwellenlauf", { sessionTyp: "schwelle", durationMin: 60 }],
  "2026-11-26": ["Ruhetag", { sessionTyp: "ruhe", durationMin: 0 }],
  "2026-11-27": ["Lockerer Lauf", { durationMin: 80 }],
  "2026-11-28": ["Intervalle", { sessionTyp: "hit", durationMin: 60 }],
  "2026-11-29": ["Longrun", { durationMin: 100 }],
};
const wocheAus = (o, aenderung = {}) => Object.entries({ ...o, ...aenderung }).map(([d, [titel, extra]]) => z(d, titel, extra));
const sollWeich = (m, so) => wendeRegelnAn(LEER, [WEICH], m, so);
const radBilanz = (zeilen, opts = {}) => wochenBilanzen({ zeilen, heute: HEUTE, soll: sollWeich, ...opts }).find((b) => b.montag === "2026-11-23");
const rad = (zeilen, opts) => radBilanz(zeilen, opts).sportarten[0];
const RAD_ERLEDIGT = [{ date: "2026-11-10", familie: "rad", durationMin: 60 }, { date: "2026-11-03", familie: "rad", durationMin: 60 }];

test("weich ohne Platz kein Befund: der einzige Ruhetag, Vereinbartes, Hartes und Langes wechseln nie", () => {
  const b = radBilanz(wocheAus(OHNE_PLATZ));
  assert.equal(b.sportarten[0].platz, null);
  assert.deepEqual(sportBefunde(b), []);
  // Fest (ohne weich) ist dieselbe Woche ein Befund.
  const fest = wochenBilanzen({ zeilen: wocheAus(OHNE_PLATZ), heute: HEUTE, soll: (m, so) => wendeRegelnAn(LEER, [RAD], m, so) }).find((x) => x.montag === "2026-11-23");
  assert.equal(sportBefunde(fest).length, 1);
  assert.equal(typeof sportPlatz, "function");
});

test("weich mit Platz: eine kurze lockere Einheit wechselt gleich lang, und so steht es im Befund", () => {
  const zeilen = wocheAus(OHNE_PLATZ, { "2026-11-27": ["Lockeres Ausspulen", { durationMin: 45 }] });
  const s = rad(zeilen);
  assert.equal(s.platz, "2026-11-27");
  assert.equal(s.platzStatt, "Lockeres Ausspulen");
  const [befund] = sportBefunde(radBilanz(zeilen));
  assert.match(befund.athletenText, /^In der Woche ab Mo 23\.11\. steht keine Rad-Einheit im Plan, obwohl sie am Fr 27\.11\. Platz hätte, statt «Lockeres Ausspulen» und gleich lang\. Abgemacht ist 1 pro Woche, wenn es drin liegt\./);
  assert.match(befund.text, /obwohl Platz waere \(z\.B\. am Fr 27\.11\. an Stelle von «Lockeres Ausspulen», gleich lang\)/);
  // Was nicht wechselt: ein Anker oder gemeinsamer Termin, ein Qualitaetsreiz (MX), der Tag nach
  // einem Wettkampf, ein gesperrter Tag, der lange Lauf.
  assert.equal(rad(zeilen, { geschuetzt: (x) => x.date === "2026-11-27" }).platz, null, "Anker");
  assert.equal(rad(zeilen, { istQualitaet: (x) => x.date === "2026-11-27" }).platz, null, "Qualitaetsreiz");
  assert.equal(rad(zeilen, { renntage: new Set(["2026-11-26"]) }).platz, null, "Tag nach dem Wettkampf");
  assert.equal(rad(zeilen, { gesperrteTage: new Set(["2026-11-27"]) }).platz, null, "Wettkampf, Tag davor, Verabredung");
  assert.equal(rad(zeilen, { gesperrteWochentage: new Set(["Fr"]) }).platz, null, "Ruhe- oder Fixtag des Skeletts");
  const mitLangemLauf = (m, so) => ({ ...sollWeich(m, so), langerLauf: { abMin: 45, laengsteMin: 60, medianMin: 39 } });
  assert.equal(
    wochenBilanzen({ zeilen, heute: HEUTE, soll: mitLangemLauf }).find((x) => x.montag === "2026-11-23").sportarten[0].platz,
    null,
    "ab der Schwelle ist es der lange Lauf",
  );
  const ausgefallen = zeilen.map((x) => (x.date === "2026-11-27" ? { ...x, outcome: "ausgefallen" } : x));
  assert.equal(rad(ausgefallen).platz, null, "eine ausgefallene Einheit ist kein Tausch");
  // Eine Rad-Einheit, die schon dasteht, ist kein Tausch: sie zaehlt.
  assert.equal(rad(wocheAus(OHNE_PLATZ, { "2026-11-27": ["Lockere Ausfahrt Rad", { durationMin: 45 }] })).ist, 1);
  // Bei zwei je Woche ist die eine Radfahrt, die dasteht, nie der Tausch fuer die zweite.
  const zweiRad = (m, so) => wendeRegelnAn(LEER, [{ ...WEICH, min: 2 }], m, so);
  const mitRad = wocheAus(OHNE_PLATZ, { "2026-11-27": ["Lockere Ausfahrt Rad", { durationMin: 45 }] });
  const b2 = wochenBilanzen({ zeilen: mitRad, heute: HEUTE, soll: zweiRad }).find((x) => x.montag === "2026-11-23");
  assert.deepEqual([b2.sportarten[0].ist, b2.sportarten[0].platz], [1, null]);
  // Die Zeile fuer den Coach sagt, dass es weich ist.
  assert.match(bilanzZeile(radBilanz(zeilen)), /Rad 0 von 1 \(vereinbart, wenn es drin liegt\)/);
  // Nie heute: der Tag kann schon begonnen haben.
  assert.equal(rad(zeilen, { heute: "2026-11-27" }).platz, null);
});

test("weich: ein freier Tag nur, wenn ein Ruhetag bleibt, und nur, wenn der Umfang reicht", () => {
  // Zwei Ruhetage: einer ist Platz, und ein freier Tag geht vor dem Tausch.
  const zwei = wocheAus(OHNE_PLATZ, { "2026-11-24": ["Ruhetag", { sessionTyp: "ruhe", durationMin: 0 }], "2026-11-27": ["Lockeres Ausspulen", { durationMin: 45 }] });
  const s = rad(zwei);
  assert.deepEqual([s.platz, s.platzStatt], ["2026-11-24", null]);
  assert.match(sportBefunde(radBilanz(zwei))[0].athletenText, /obwohl am Di 24\.11\. Platz wäre\. Abgemacht ist 1 pro Woche, wenn es drin liegt\./);
  // Ein vereinbarter Ruhetag ist kein Platz, der andere schon: einer bleibt.
  const gepinnt = zwei.map((x) => (x.date === "2026-11-24" ? { ...x, pinned: true } : x));
  assert.equal(rad(gepinnt).platz, "2026-11-26");
  // Der Umfang: 325 Min geplant, eine Radfahrt dauert bei ihm 60.
  assert.equal(rad(zwei, { sportErledigt: RAD_ERLEDIGT, umfangGrenze: () => 400 }).platz, "2026-11-24", "385 passt unter 400");
  const knapp = rad(zwei, { sportErledigt: RAD_ERLEDIGT, umfangGrenze: () => 380 });
  assert.deepEqual([knapp.platz, knapp.platzStatt], ["2026-11-27", "Lockeres Ausspulen"], "385 liegt ueber 380: nur der Tausch, gleich lang");
  // Ohne Tausch und ohne Umfang: kein Platz.
  const ohneTausch = wocheAus(OHNE_PLATZ, { "2026-11-24": ["Ruhetag", { sessionTyp: "ruhe", durationMin: 0 }] });
  assert.equal(rad(ohneTausch, { sportErledigt: RAD_ERLEDIGT, umfangGrenze: () => 380 }).platz, null);
  assert.equal(rad(ohneTausch).platz, "2026-11-24", "ohne Grenze reicht der freie Tag");
});

test("/plan und Zweitversuch rechnen den Platz mit derselben Umfang-Grenze", async () => {
  const ohneTausch = wocheAus(OHNE_PLATZ, { "2026-11-24": ["Ruhetag", { sessionTyp: "ruhe", durationMin: 0 }] });
  const kontext = (minuten) => ({
    wochen: { soll: sollWeich, heute: HEUTE, sportErledigt: RAD_ERLEDIGT },
    umfang: { schnitt: { minuten, wochen: [], mitDaten: 4 }, vergangenProTag: new Map() },
  });
  const radBefunde = (minuten) => pruefePlan(ohneTausch, { einheiten: 0, gruppen: [] }, kontext(minuten)).filter((b) => b.wochenregel === "sport");
  assert.equal(radBefunde(200).length, 0, "die Grenze laesst keine Radfahrt zu: kein Befund");
  assert.equal(radBefunde(600).length, 1, "mit Platz im Umfang: eine Warnung");
  const { wochenLueckenImVorschlag } = await import("../lib/plan.ts");
  const TAG = { "2026-11-23": "Mo", "2026-11-24": "Di", "2026-11-25": "Mi", "2026-11-26": "Do", "2026-11-27": "Fr", "2026-11-28": "Sa", "2026-11-29": "So" };
  const vorschlag = ohneTausch.map((r) => ({ ...r, day: TAG[r.date], watchEligible: false }));
  const norm = { von: "2026-11-23", tage: 7 };
  const luecken = (minuten) => wochenLueckenImVorschlag(vorschlag, [], null, "amateur", norm, kontext(minuten)).filter((x) => /Rad-Einheit geplant, obwohl Platz waere/.test(x));
  assert.equal(luecken(200).length, 0);
  assert.equal(luecken(600).length, 1);
});
