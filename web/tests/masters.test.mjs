// R-83 — Masters-Modifier (Abschnitt 1.3): lib/masters.ts, Check 10 in
// lib/planSanity.ts und die Zeile im Framework-Block.
//
// Die Zyklus-Daten sind so gewaehlt, dass dieselben Kalendertage einmal in
// einer LIT-Woche und einmal in einer Blockwoche liegen — sonst koennte ein
// Test die Blockwochen-Ausnahme nicht von der normalen Regel unterscheiden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pruefePlan } from "../lib/planSanity.ts";
import { buildFrameworkContext, mesocyclePhase } from "../lib/framework.ts";
import { istBlockwoche } from "../lib/zyklus.ts";
import {
  istVo2maxReiz,
  mastersPruefKontext,
  mastersRahmen,
  mastersRahmenAusProfil,
  mastersSatz,
  vo2maxStand,
} from "../lib/masters.ts";

const OHNE_HISTORIE = {
  tage: 0,
  einheiten: 0,
  minutenProWoche: 0,
  laengsteEinheitMin: 0,
  gruppen: [],
  hardware: { radPowermeter: false, laufLeistung: false },
};

// Fenster Mo 07.01.2030 bis So 13.01.2030.
const LIT_START = new Date("2030-01-07T00:00:00Z"); // Woche 0 -> LIT
const BLOCK_START = new Date("2029-12-17T00:00:00Z"); // Woche 3 -> Blockwoche

test("die Zyklus-Daten der Tests liegen wirklich in LIT- bzw. Blockwoche", () => {
  for (const d of ["2030-01-07", "2030-01-10", "2030-01-13"]) {
    assert.equal(istBlockwoche(LIT_START, d, "amateur", "hyrox"), false, `${d} LIT`);
    assert.equal(istBlockwoche(BLOCK_START, d, "amateur", "hyrox"), true, `${d} Block`);
    // Laufen plant kontinuierlich (Grundmodell nach Sportart): dieselbe Woche ist dort keine Blockwoche.
    assert.equal(istBlockwoche(BLOCK_START, d, "amateur", "laufsport"), false, `${d} Laufen`);
  }
});

const tag = (date, sessionTyp, title = sessionTyp === "z1z2" ? "Grundlage" : "Intervalle", detail = "") => ({
  date,
  title,
  detail,
  durationMin: sessionTyp === "ruhe" ? 0 : 60,
  sessionTyp,
});
const woche = (harte) =>
  ["2030-01-07", "2030-01-08", "2030-01-09", "2030-01-10", "2030-01-11", "2030-01-12", "2030-01-13"].map((d) =>
    harte.includes(d) ? tag(d, "hit") : tag(d, "z1z2"),
  );
const kontext = (alter, memberSince, extra = {}) => ({
  sport: extra.sport ?? "laufsport",
  masters: mastersPruefKontext({
    alter,
    sport: extra.sport ?? "laufsport",
    level: extra.level ?? "amateur",
    wochenstunden: extra.stunden ?? 10,
    memberSince,
    vergangen: extra.vergangen ?? [],
    heute: "2030-01-07",
  }),
  ...(extra.ctx ?? {}),
});
const befunde = (plan, ctx) => pruefePlan(plan, OHNE_HISTORIE, ctx).filter((b) => /R-83/.test(b.text));

// ── Der Rahmen ─────────────────────────────────────────────────────────────

test("R-83 gilt ab 45 und nur fuer die Ausdauersteuerung", () => {
  assert.equal(mastersRahmen({ alter: 44, sport: "laufsport", level: "amateur", wochenstunden: 10 }), null);
  assert.ok(mastersRahmen({ alter: 45, sport: "laufsport", level: "amateur", wochenstunden: 10 }));
  // MX: die Moto-Tage SIND die Qualitaetsreize (R-53), Fussball steuert der Verein.
  assert.equal(mastersRahmen({ alter: 55, sport: "mx", level: "amateur", wochenstunden: 10 }), null);
  assert.equal(mastersRahmen({ alter: 55, sport: "fussball", level: "amateur", wochenstunden: 10 }), null);
  assert.equal(mastersRahmen({ alter: null, sport: "laufsport", level: "amateur", wochenstunden: 10 }), null);
});

test("R-83 Punkt 3: Blockwoche reduziert ab 50 oder unter 8 h — dazwischen nicht", () => {
  assert.equal(mastersRahmen({ alter: 48, sport: "radsport", level: "amateur", wochenstunden: 10 }).blockReduziert, false);
  assert.equal(mastersRahmen({ alter: 50, sport: "radsport", level: "amateur", wochenstunden: 10 }).blockReduziert, true);
  assert.equal(mastersRahmen({ alter: 46, sport: "radsport", level: "amateur", wochenstunden: 7 }).blockReduziert, true);
  // Unbekanntes Volumen ist kein "unter 8 h" — aber der Grund sagt es.
  const offen = mastersRahmen({ alter: 46, sport: "radsport", level: "amateur", wochenstunden: null });
  assert.equal(offen.blockReduziert, false);
  assert.match(offen.blockGrund, /Wochenvolumen unbekannt/);
});

test("R-83 Punkt 1 haengt an der Schwellen-Rotation — fuer Einsteiger entfaellt er", () => {
  assert.equal(mastersRahmen({ alter: 55, sport: "laufsport", level: "einsteiger", wochenstunden: 4 }).vo2maxPflicht, false);
  assert.equal(mastersRahmen({ alter: 55, sport: "laufsport", level: "elite", wochenstunden: 12 }).vo2maxPflicht, true);
});

// ── Der VO2max-Reiz ────────────────────────────────────────────────────────

test("ein VO2max-Reiz: hit immer, Schwelle nur als Ueber-Schwellen-Format", () => {
  assert.equal(istVo2maxReiz({ title: "Intervalle", detail: "", sessionTyp: "hit" }), true);
  assert.equal(istVo2maxReiz({ title: "Schwelle", detail: "8x3 min Über-Schwellen-Mikrointervalle", sessionTyp: "schwelle" }), true);
  assert.equal(istVo2maxReiz({ title: "Schwelle", detail: "2x15 min Sub-Schwelle 90-95 % LT2", sessionTyp: "schwelle" }), false);
  // Eine lockere Einheit ist nie ein VO2max-Reiz, auch wenn das Wort darin steht.
  assert.equal(istVo2maxReiz({ title: "Grundlage", detail: "kein VO2max heute", sessionTyp: "z1z2" }), false);
});

test("vo2maxStand: faellig, sobald die Luecke ohne Reiz diese Woche ueber zwei Wochen waechst (Erhalt seit 11.11.2026)", () => {
  const z = (date, sessionTyp, outcome = null) => ({ date, title: "x", detail: "", sessionTyp, outcome });
  const sieben = vo2maxStand([z("2029-12-31", "hit"), z("2030-01-05", "z1z2")], "2030-01-07");
  assert.deepEqual([sieben.letzter, sieben.tageSeit, sieben.faellig], ["2029-12-31", 7, false], "7 + 7 Tage sind nicht mehr als 14");
  const acht = vo2maxStand([z("2029-12-30", "hit")], "2030-01-07");
  assert.equal(acht.faellig, true, "8 + 7 Tage sind mehr als 14");
  // Ein ausgefallener Reiz war keiner.
  const ausgefallen = vo2maxStand([z("2029-12-20", "z1z2"), z("2030-01-02", "hit", "ausgefallen")], "2030-01-07");
  assert.equal(ausgefallen.letzter, null);
  assert.equal(ausgefallen.tageSeit, 18, "Rueckblick ohne Reiz: die Laenge des Rueckblicks");
  assert.equal(ausgefallen.faellig, true);
  // Ein junges Konto ist nicht ueberfaellig.
  const jung = vo2maxStand([z("2030-01-03", "z1z2")], "2030-01-07");
  assert.deepEqual([jung.tageSeit, jung.faellig], [null, false]);
});

test("mastersSatz nennt Pflicht, Abstand, Blockwoche — und FAELLIG nur, wenn es so ist", () => {
  const r = mastersRahmen({ alter: 52, sport: "hyrox", level: "amateur", wochenstunden: 10 });
  const faellig = mastersSatz(r, { letzter: "2029-12-20", tageSeit: 18, faellig: true });
  assert.match(faellig, /Masters \(R-83, 1\.3, 52 J\.\)/);
  assert.match(faellig, /mindestens alle 1-2 Wochen \(hoechstens 14 Tage Abstand\) ein echter VO2max-Reiz mit Dosis/);
  assert.match(faellig, /DIESE WOCHE FAELLIG/);
  assert.match(faellig, /mindestens 72 h auseinander, ausserhalb der Blockwoche hoechstens 2 pro Woche/);
  assert.match(faellig, /hoechstens 3 Qualitaetseinheiten mit 72 h Abstand, oder das verteilte Modell/);
  assert.doesNotMatch(mastersSatz(r, { letzter: "2029-12-30", tageSeit: 8, faellig: false }), /FAELLIG/);
  const jung = mastersSatz(mastersRahmen({ alter: 47, sport: "hyrox", level: "amateur", wochenstunden: 10 }));
  assert.match(jung, /Blockwoche \(47 J\. mit 10 h\/Woche\): wie im Zyklus vorgesehen; die 72 h gelten dort nicht/);
  // Laufen, Triathlon, Langlauf, Rad und MTB planen kontinuierlich (lib/grundmodell.ts): keine Blockwoche im Satz,
  // sonst plante das Modell eine, die der Code nirgends vorsieht.
  for (const sport of ["laufsport", "triathlon", "ski", "radsport", "mtb"]) {
    const kontinuierlich = mastersSatz(mastersRahmen({ alter: 52, sport, level: "amateur", wochenstunden: 10 }));
    assert.doesNotMatch(kontinuierlich, /Blockwoche/, sport);
    assert.match(kontinuierlich, /mindestens 72 h auseinander, hoechstens 2 pro Woche/, sport);
  }
  const einsteiger = mastersSatz(mastersRahmen({ alter: 60, sport: "laufsport", level: "einsteiger", wochenstunden: 3 }));
  assert.doesNotMatch(einsteiger, /VO2max/);
  assert.doesNotMatch(einsteiger, /Blockwoche/);
  assert.match(einsteiger, /72 h/);
});

// ── Check 10 ───────────────────────────────────────────────────────────────

test("Check 10: ausserhalb der Blockwoche mindestens 72 h zwischen harten Tagen", () => {
  const eng = befunde(woche(["2030-01-07", "2030-01-09"]), kontext(48, LIT_START));
  assert.equal(eng.length, 1);
  assert.equal(eng[0].stufe, "warnung");
  assert.equal(eng[0].datum, "2030-01-09");
  assert.match(eng[0].text, /48 h nach dem vom 2030-01-07 — ab 45 mindestens 72 h/);
  assert.deepEqual(befunde(woche(["2030-01-07", "2030-01-10"]), kontext(48, LIT_START)), []);
});

test("Check 10: ausserhalb der Blockwoche hoechstens zwei harte Tage", () => {
  const drei = befunde(woche(["2030-01-07", "2030-01-10", "2030-01-13"]), kontext(48, LIT_START, { sport: "hyrox" }));
  assert.equal(drei.length, 1);
  assert.match(drei[0].text, /3 harte Tage — ab 45 ausserhalb der Blockwoche hoechstens 2/);
  // Laufen kennt keine Blockwoche — der Befund sagt es ohne sie.
  const lauf = befunde(woche(["2030-01-07", "2030-01-10", "2030-01-13"]), kontext(48, LIT_START));
  assert.equal(lauf.length, 1);
  assert.match(lauf[0].text, /3 harte Tage — ab 45 hoechstens 2/);
});

test("Check 10: die Blockwoche der 45-49-Jaehrigen mit >= 8 h bleibt, wie sie ist (Hyrox: eigener Zyklus)", () => {
  const eigen = { sport: "hyrox" };
  // Dieselben fuenf harten Tage wie bei einem Juengeren — keine Masters-Befunde.
  const block = woche(["2030-01-07", "2030-01-08", "2030-01-09", "2030-01-11", "2030-01-13"]);
  assert.deepEqual(befunde(block, kontext(48, BLOCK_START, eigen)), []);
  // Gegenstueck: dieselbe Woche ausserhalb der Blockwoche faellt auf.
  assert.ok(befunde(block, kontext(48, LIT_START, eigen)).length > 0);
  // Laufen plant kontinuierlich: dieselbe Kalenderwoche ist dort keine Blockwoche.
  assert.ok(befunde(block, kontext(48, BLOCK_START)).length > 0);
});

test("Check 10: reduzierte Blockwoche (ab 50) — hoechstens 3, mindestens 48 h (Hyrox: eigener Zyklus)", () => {
  const eigen = { sport: "hyrox" };
  const vier = befunde(woche(["2030-01-07", "2030-01-09", "2030-01-11", "2030-01-13"]), kontext(52, BLOCK_START, eigen));
  assert.equal(vier.length, 1, "48 h Abstand ist im verteilten Modell erlaubt, der vierte Tag nicht");
  assert.match(vier[0].text, /Blockwoche ab 2030-01-07: 4 harte Tage — reduziert \(ab 50 J\.\) sind es hoechstens 3/);
  const folge = befunde(woche(["2030-01-07", "2030-01-08", "2030-01-12"]), kontext(52, BLOCK_START, eigen));
  assert.equal(folge.length, 1);
  assert.match(folge[0].text, /24 h nach dem vom 2030-01-07 — in deiner reduzierten Blockwoche \(ab 50 J\.\) mindestens 48 h/);
  assert.deepEqual(befunde(woche(["2030-01-07", "2030-01-10", "2030-01-13"]), kontext(52, BLOCK_START, eigen)), []);
  // Unter 8 h zaehlt auch mit 46 als reduziert.
  assert.equal(befunde(woche(["2030-01-07", "2030-01-09", "2030-01-11", "2030-01-13"]), kontext(46, BLOCK_START, { ...eigen, stunden: 6 })).length, 1);
});

test("Check 10: der Abstand zur Vorwoche zaehlt, ein Wettkampf ist ein harter Tag", () => {
  const vorwoche = [{ date: "2030-01-06", durationMin: 120, sessionTyp: "wettkampf", title: "Halbmarathon" }];
  const nach = befunde(woche(["2030-01-07", "2030-01-11"]), kontext(48, LIT_START, { ctx: { vorwoche } }));
  assert.equal(nach.length, 1);
  assert.match(nach[0].text, /2030-01-07: harter Tag 24 h nach dem vom 2030-01-06/);
});

test("Check 10: VO2max-Pflicht aus den vergangenen Planzeilen", () => {
  const vergangen = [
    { date: "2029-12-27", title: "Intervalle", detail: "", sessionTyp: "hit" },
    { date: "2030-01-03", title: "Grundlage", detail: "", sessionTyp: "z1z2" },
  ];
  const ohne = befunde(woche([]), kontext(48, LIT_START, { vergangen }));
  assert.equal(ohne.length, 1);
  assert.equal(ohne[0].stufe, "hinweis");
  assert.match(ohne[0].text, /Letzter VO2max-Reiz am 2029-12-27, und auch diese Woche keiner/);
  assert.match(ohne[0].text, /mind\. alle 1-2 Wochen einer hinein, mit mind\. 12 Min ueber der Schwelle/);
  // Am Mittwoch geplant: 11 + 2 = 13 Tage, rechtzeitig.
  assert.deepEqual(befunde(woche(["2030-01-09"]), kontext(48, LIT_START, { vergangen })), []);
  // Erst am Freitag: 11 + 4 = 15 Tage.
  assert.match(befunde(woche(["2030-01-11"]), kontext(48, LIT_START, { vergangen }))[0].text, /der naechste erst am 2030-01-11/);
  // Unter der Dosis zaehlt das Format nicht (4.2 Punkt 4): eine Serie 30/15 am Mittwoch
  // ist kein Reiz — weder geplant noch im Rueckblick.
  const unterDosis = woche(["2030-01-09"]).map((t) => (t.date === "2030-01-09" ? { ...t, arbeitMin: 7 } : t));
  assert.match(befunde(unterDosis, kontext(48, LIT_START, { vergangen }))[0].text, /und auch diese Woche keiner/);
  const zuWenig = [{ ...vergangen[0], arbeitMin: 7 }, vergangen[1], { date: "2029-12-20", title: "Lauf", detail: "", sessionTyp: "z1z2" }];
  assert.match(befunde(woche([]), kontext(48, LIT_START, { vergangen: zuWenig }))[0].text, /Seit 18 Tagen kein VO2max-Reiz im Plan/);
  // Einsteiger: Punkt 1 gilt nicht.
  assert.deepEqual(befunde(woche([]), kontext(48, LIT_START, { vergangen, level: "einsteiger" })), []);
  // Ohne vergangene Planzeilen (Chat) keine Aussage.
  assert.deepEqual(befunde(woche([]), kontext(48, LIT_START)), []);
});

test("Check 10: waehrend eines Entwicklungsblocks zaehlt der Wochenvertrag — kein Erhaltungshinweis daneben", () => {
  const vergangen = [
    { date: "2029-12-27", title: "Intervalle", detail: "", sessionTyp: "hit" },
    { date: "2030-01-03", title: "Grundlage", detail: "", sessionTyp: "z1z2" },
  ];
  // Der Block steht im Soll der Woche (Wochenregel "vo2max", lib/wochenvertrag.ts).
  const block = { soll: () => ({ kraft: null, qualitaet: null, ausnahmen: [], vo2max: { min: 1, max: 2, bis: "2030-02-01" } }), heute: "2030-01-07" };
  assert.equal(befunde(woche([]), kontext(48, LIT_START, { vergangen })).length, 1, "ohne Block: der Erhaltungshinweis");
  assert.deepEqual(befunde(woche([]), kontext(48, LIT_START, { vergangen, ctx: { wochen: block } })), [], "im Block: keiner — die Woche meldet der Block-Befund");
  // Der Block-Befund selbst steht da (ohne Regelnummer, er ist eine Abmachung).
  const alle = pruefePlan(woche([]), OHNE_HISTORIE, kontext(48, LIT_START, { vergangen, ctx: { wochen: block } }));
  assert.ok(alle.some((b) => b.wochenregel === "vo2max" && b.stufe === "warnung"), JSON.stringify(alle.map((b) => b.text)));
});

test("Check 10: unter 45, MX und ein Wechselgrund schalten ihn ab", () => {
  const eng = woche(["2030-01-07", "2030-01-08"]);
  assert.deepEqual(befunde(eng, kontext(44, LIT_START)), []);
  assert.deepEqual(befunde(eng, kontext(55, LIT_START, { sport: "mx" })), []);
  assert.deepEqual(befunde(eng, kontext(55, LIT_START, { ctx: { wechselGrund: "Taper vor dem A-Wettkampf" } })), []);
  // Ohne Masters-Kontext (alle bestehenden Aufrufer vor R-83) ebenso.
  assert.deepEqual(befunde(eng, { sport: "laufsport" }), []);
});

// ── Framework-Block ────────────────────────────────────────────────────────

test("Framework-Block: Masters-Zeile nur mit Rahmen, die Klarstellung zur Grauzone fuer alle", () => {
  const rahmen = mastersRahmen({ alter: 52, sport: "laufsport", level: "amateur", wochenstunden: 10 });
  const mit = buildFrameworkContext("laufsport", "amateur", null, [], "2030-01-07", undefined, 10, null, {
    rahmen,
    stand: { letzter: "2029-12-20", tageSeit: 18, faellig: true },
  });
  assert.match(mit, /Masters \(R-83, 1\.3, 52 J\.\)/);
  assert.match(mit, /DIESE WOCHE FAELLIG/);
  const ohne = buildFrameworkContext("laufsport", "amateur", null, [], "2030-01-07", undefined, 10, null);
  assert.doesNotMatch(ohne, /Masters \(R-83/);
  // 1.3, Klarstellung "gilt fuer alle": geplante Sub-Schwellen-Intervalle sind keine Grauzone.
  for (const block of [mit, ohne]) {
    assert.match(block, /Unstrukturiertes Dahinfahren in Zone 3 ermuedet wie hart/);
    assert.match(block, /Sub-Schwellen-\/Sweet-Spot-Intervalle \(90-95 % LT2\) zaehlen dagegen zum Qualitaetsanteil/);
  }
});

test("Phasen-Zeile: die reduzierte Blockwoche sagt nicht 'bis 5', wenn die Masters-Zeile 'hoechstens 3' sagt (Hyrox: eigener Zyklus)", () => {
  const jahr = new Date().getUTCFullYear();
  const reduziert = mastersRahmenAusProfil({ birthYear: jahr - 52, sport: "hyrox", level: "amateur", weeklyGoalHours: 10 });
  const voll = mastersRahmenAusProfil({ birthYear: jahr - 47, sport: "hyrox", level: "amateur", weeklyGoalHours: 10 });
  assert.equal(reduziert.blockReduziert, true);
  assert.equal(voll.blockReduziert, false);
  assert.equal(mastersRahmenAusProfil({ birthYear: null, sport: "hyrox", level: "amateur", weeklyGoalHours: 10 }), null);

  assert.match(mesocyclePhase(1, "amateur", reduziert, "hyrox").focus, /höchstens 3 Qualitätseinheiten mit 72 h Abstand oder verteiltes Modell/);
  assert.match(mesocyclePhase(1, "amateur", voll, "hyrox").focus, /bis 5 HIT-Einheiten/);
  assert.match(mesocyclePhase(1, "amateur", null, "hyrox").focus, /bis 5 HIT-Einheiten/);
  // Nur die Blockwoche aendert sich.
  assert.deepEqual(mesocyclePhase(2, "amateur", reduziert, "hyrox"), mesocyclePhase(2, "amateur", null, "hyrox"));

  // Im Framework-Block (Rueckfall ohne eigene Phase des Coachs) dieselbe Regel.
  const mit = buildFrameworkContext("hyrox", "amateur", null, [], "2030-01-07", undefined, 10, null, { rahmen: reduziert });
  assert.match(mit, /Phase: HIT-Block, 70–80 % Volumen, höchstens 3 Qualitätseinheiten/);
  assert.doesNotMatch(mit, /bis 5 HIT-Einheiten/);
  const ohne = buildFrameworkContext("hyrox", "amateur", null, [], "2030-01-07", undefined, 10, null, { rahmen: voll });
  assert.match(ohne, /bis 5 HIT-Einheiten/);

  // Laufen plant kontinuierlich (lib/grundmodell.ts): weder Phase noch Masters-Zeile nennen eine Blockwoche.
  const lauf = mastersRahmenAusProfil({ birthYear: jahr - 52, sport: "laufsport", level: "amateur", weeklyGoalHours: 10 });
  assert.equal(mesocyclePhase(1, "amateur", lauf, "laufsport").label, "Aufbau");
  const laufBlock = buildFrameworkContext("laufsport", "amateur", null, [], "2030-01-07", undefined, 10, null, { rahmen: lauf });
  assert.match(laufBlock, /Phase: Aufbau, 100 % Volumen, Qualitätsreize nach Wochenstunden/);
  assert.doesNotMatch(laufBlock, /HIT-Block|Blockwoche \(/);
});

test("Verdrahtung: Kontext, /plan, der Neuaufbau und der Planer kennen R-83", () => {
  const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const coach = lies("../lib/coach.ts");
  // Nach dem Masters-Rahmen folgen die Testsperre einer Beschwerde und der VO2max-Erhalt fuer alle (beide seit 16.11.2026).
  assert.match(
    coach,
    /\{ lage: kraftLage, alter: alterJahre \},\n\s*mastersBlock,\n\s*\/\/[^\n]*\n\s*testSperreDerHauptsportart\(profile\.beschwerden, today, profile\.sport\),\n\s*vo2maxAllgemein,\n\)\}/,
    "Framework-Block ohne Masters-Rahmen oder ohne VO2max fuer alle",
  );
  assert.match(coach, /vo2maxStand\(vergangen, today\)/, "der Stand kommt nicht aus den vergangenen Planzeilen");
  // Check 10 steht EINMAL im gemeinsamen Pruef-Kontext (lib/planPruefKontext.ts); alle drei Aufrufer lesen ihn.
  assert.match(lies("../lib/planPruefKontext.ts"), /masters: mastersPruefKontext\(\{[\s\S]{0,300}vergangen,/, "Check 10 im gemeinsamen Pruef-Kontext fehlt");
  assert.match(coach, /baueWochenKontext\(/, "Check 10 im Chat-Kontext fehlt");
  assert.match(lies("../app/plan/page.tsx"), /baueWochenKontext\(\{[\s\S]{0,200}vergangen,/, "/plan ohne Check 10 (die vergangenen Planzeilen fuer die VO2max-Pflicht)");
  // Seit dem 12.11.2026 plant nur noch der Neuaufbau (auch als Wochenplanung).
  assert.match(lies("../lib/plan.ts"), /baueWochenKontext\(\{[\s\S]{0,300}vergangen: oldWorkouts\.filter/, "der Neuaufbau ohne Check 10 (die vergangenen Planzeilen fuer die VO2max-Pflicht)");
  assert.match(lies("../lib/phasePlan.ts"), /- MASTERS \(R-83, 1\.3\): /, "Planer-Regel fehlt");
  // Phasen-Rueckfall und Makro-Ausblick (Anzeige und Prompt) mit der reduzierten Blockwoche.
  const plan = lies("../lib/plan.ts");
  // Das Level ist das des Zyklus: in der Fundamentphase das der Einsteiger (R-86, zyklusLevelFuer).
  // Seit dem 17.11.2026 mit der Blockphase von Rad/MTB: Woche im Zyklus der Phase und das Blockmodell.
  assert.match(
    plan,
    /const level = zyklusLevelFuer\(profile, today\);\n\s*const option = blockOptionFuer\(profile, today, level\);\n\s*return mesocyclePhase\(\n\s*blockZyklusWoche\(profile\.memberSince, today, profile\.sport, option\),\n\s*level,\n\s*mastersRahmenAusProfil\(\{ \.\.\.profile, level \}\),\n\s*profile\.sport,\n\s*blockmodellAm\(profile\.sport, today, option\),\n\s*\)/,
    "resolveCurrentPhase ohne Masters, ohne Fundamentphase, ohne Sportart (Grundmodell) oder ohne Blockphase",
  );
  assert.match(
    plan,
    /const level = zyklusLevelFuer\(profile, today\);\n[\s\S]{0,900}mesocyclePhase\(weekNumber, level, mastersRahmenAusProfil\(\{ \.\.\.profile, level \}\), profile\.sport, blockmodellAm\(profile\.sport, datum, option\)\)/,
    "Makro-Ausblick ohne Masters, ohne Fundamentphase, ohne Sportart (Grundmodell) oder ohne Blockphase",
  );
});
