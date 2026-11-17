// Die Blockphase als Option fuer Rad und MTB (lib/grundmodell.ts, 17.11.2026).
//
// Fynns Delta vom 14.11.2026 nennt fuer Rad und MTB "kontinuierlich als Standard, die Blockwoche
// als Option in spezifischer Vorbereitung bzw. vor dem Saisonhoehepunkt". Entscheid in seinem
// Auftrag: ja, Standard aus. Der Coach schlaegt sie vor, sie gilt erst mit dem Ja des Athleten und
// steht dann als Wochenregel "block" mit Ende im Skelett. In ihren Wochen plant das Rad im
// Blockmodell: Blockwoche (Ausnahme beim Abstand harter Tage, fuer Masters reduziert) und
// Grundlagenwochen mit einer harten Einheit, der Katalog nach Wochenstunden ruht. Ihr Zyklus
// zaehlt ab ihrem Beginn — an der Rotation seit der Anmeldung haette eine Phase von vier Wochen
// ihre Blockwoche nur zufaellig.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BLOCK_OPTION_SPORTARTEN, blockmodellAm, blockOptionAus, katalogAm, wirksameBlockOption } from "../lib/grundmodell.ts";
import { blockZyklusWoche, blockwochenDerPhase, istBlockwoche, zyklusLage } from "../lib/zyklus.ts";
import { reizFenster } from "../lib/intensitaet.ts";
import { hartBudget, mergeSkelett, normalisiereSkelett, skelettNachSportwechsel, wochenregelLabel, wochenregelText } from "../lib/skeleton.ts";
import { BLOCKPHASE_HIT, buildFrameworkContext, mesocyclePhase } from "../lib/framework.ts";
import { BLOCKPHASE_GRUNDLAGE_HART, BLOCKWOCHE_HARTE_EINHEIT, generateWeekPlan, standardplanMitAbstand } from "../lib/planner.ts";
import { wochenregelnAusEingabe } from "../lib/settingsTool.ts";
import { baueWochenKontext } from "../lib/planPruefKontext.ts";
import { resolveCurrentPhase } from "../lib/plan.ts";
import { mastersRahmen } from "../lib/masters.ts";
import { shiftIsoDate } from "../lib/time.ts";

const MEMBER = new Date("2026-01-05T00:00:00Z"); // ein Montag
const REGEL = { typ: "block", ab: "2026-11-23", bis: "2027-01-17", grund: "Vorbereitung Rundfahrt" };
const OPTION = { ab: REGEL.ab, bis: REGEL.bis, grund: REGEL.grund };
const SKELETT = { eintraege: [], wochenregeln: [REGEL], gesetztAm: "2026-11-17T08:00:00Z", quelle: "chat" };
const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

/** Der erste Montag ab `ab`, der die Entlastungswoche des Zyklus ist (Amateur). */
function naechsteEntlastung(ab) {
  for (let d = ab; ; d = shiftIsoDate(d, 7)) if (zyklusLage(MEMBER, d, "amateur").testwoche) return d;
}

test("die Phase gilt nur mit Rad oder MTB als Hauptsportart und nie, solange der Zyklus wie fuer Einsteiger zaehlt", () => {
  assert.deepEqual([...BLOCK_OPTION_SPORTARTEN].sort(), ["mtb", "radsport"]);
  assert.deepEqual(wirksameBlockOption([REGEL], "2026-11-17", { sport: "radsport", level: "amateur" }), OPTION);
  assert.deepEqual(wirksameBlockOption([REGEL], "2026-11-17", { sport: "mtb", level: "elite" }), OPTION);
  for (const sport of ["laufsport", "triathlon", "ski", "hyrox", "mx", null]) {
    assert.equal(wirksameBlockOption([REGEL], "2026-11-17", { sport, level: "amateur" }), null, String(sport));
  }
  assert.equal(wirksameBlockOption([REGEL], "2026-11-17", { sport: "radsport", level: "einsteiger" }), null, "Einsteiger und Fundamentphase: kein Blockzyklus");
  assert.equal(wirksameBlockOption([REGEL], "2027-01-18", { sport: "radsport", level: "amateur" }), null, "nach dem Ende ruht sie");
  // Die juengste gilt; eine abgelaufene zaehlt nicht.
  const alt = { typ: "block", ab: "2026-08-03", bis: "2026-09-27", grund: "alt" };
  assert.equal(blockOptionAus([alt, REGEL], "2026-11-17").grund, "Vorbereitung Rundfahrt");
  assert.equal(blockOptionAus([alt], "2026-11-17"), null);
});

test("eine Woche gehoert dazu, sobald ein Tag von ihr in der Phase liegt; dort ruht der Katalog", () => {
  assert.equal(blockmodellAm("radsport", "2026-11-22", OPTION), false, "die Woche davor");
  assert.equal(blockmodellAm("radsport", "2026-11-23", OPTION), true);
  assert.equal(blockmodellAm("radsport", "2027-01-17", OPTION), true, "der letzte Tag");
  assert.equal(blockmodellAm("radsport", "2027-01-18", OPTION), false, "die Woche danach");
  assert.equal(blockmodellAm("laufsport", "2026-11-23", OPTION), false, "Laufen hat keine Option");
  assert.equal(blockmodellAm("hyrox", "2026-11-23", null), true, "die eigenen Sportarten immer");
  assert.equal(katalogAm("radsport", "2026-11-23", OPTION), false);
  assert.equal(katalogAm("radsport", "2027-01-18", OPTION), true);
  assert.equal(katalogAm("radsport", "2026-11-23", null), true);
});

test("der Zyklus der Phase zaehlt ab ihrem Beginn: die erste Woche ist die Blockwoche", () => {
  const wochen = ["2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"].map((d) => blockZyklusWoche(MEMBER, d, "radsport", OPTION));
  assert.deepEqual(wochen, [1, 2, 3, 4, 1, 2]);
  // Ausserhalb der Phase und fuer die eigenen Sportarten die Rotation seit der Anmeldung.
  assert.equal(blockZyklusWoche(MEMBER, "2026-11-16", "radsport", OPTION), blockZyklusWoche(MEMBER, "2026-11-16", "hyrox", null));
  // Blockwoche heisst: im Blockmodell, Woche 1 der Phase, keine Entlastungswoche.
  assert.equal(istBlockwoche(MEMBER, "2026-11-25", "amateur", "radsport", OPTION), true);
  assert.equal(istBlockwoche(MEMBER, "2026-12-09", "amateur", "radsport", OPTION), false, "Grundlagenwoche");
  assert.equal(istBlockwoche(MEMBER, "2026-11-25", "amateur", "radsport", null), false, "ohne Phase kontinuierlich");
  assert.equal(istBlockwoche(MEMBER, "2026-11-25", "einsteiger", "radsport", OPTION), false);
  // Faellt die Entlastungswoche auf Woche 1 eines spaeteren Zyklus, gewinnt sie — und die
  // Rueckmeldung des Werkzeugs nennt es.
  const entlastung = naechsteEntlastung("2026-11-23");
  const phase = { ab: shiftIsoDate(entlastung, -28), bis: shiftIsoDate(entlastung, 27), grund: "x" };
  assert.equal(istBlockwoche(MEMBER, entlastung, "amateur", "radsport", phase), false);
  assert.deepEqual(blockwochenDerPhase(MEMBER, "amateur", "radsport", phase), { blockwochen: [phase.ab], entlastung: [entlastung] });
  assert.deepEqual(blockwochenDerPhase(MEMBER, "amateur", "radsport", OPTION).blockwochen.slice(0, 2), ["2026-11-23", "2026-12-21"]);
});

test("Wochenvertrag: in der Blockwoche das Budget des Blockmodells, in den Grundlagenwochen eine, danach wieder der Katalog", () => {
  assert.deepEqual(reizFenster(8.5, "amateur", hartBudget(true), { sport: "radsport", blockmodell: true }), { min: 1, max: 3 });
  assert.deepEqual(reizFenster(8.5, "amateur", hartBudget(false), { sport: "radsport", blockmodell: true }), { min: 1, max: 1 });
  assert.deepEqual(reizFenster(8.5, "amateur", hartBudget(false), { sport: "radsport" }), { min: 2, max: 3 }, "ohne Phase der Katalog (6-10 h: 2 bis 3)");

  const k = baueWochenKontext({
    profile: { sport: "radsport", level: "amateur", memberSince: MEMBER, birthYear: 1990, weeklyGoalHours: 8.5, trainingSkeleton: SKELETT },
    races: [],
    heute: "2026-11-17",
    aktivitaeten: [],
  });
  const soll = (montag) => k.soll(montag, shiftIsoDate(montag, 6)).qualitaet;
  assert.deepEqual(soll("2026-11-16"), { min: 2, max: 3 }, "vor der Phase der Katalog");
  assert.deepEqual(soll("2026-11-23"), { min: 1, max: 3 }, "Blockwoche");
  assert.deepEqual(soll("2026-12-07"), { min: 1, max: 1 }, "Grundlagenwoche");
  assert.deepEqual(soll("2027-01-18"), { min: 2, max: 3 }, "nach der Phase wieder der Katalog");
  assert.deepEqual(k.kontext.blockOption, OPTION);
  // Die Ausnahme beim Abstand harter Tage gilt nur in der Blockwoche.
  assert.equal(k.kontext.abstand.blockwocheAm("2026-11-24"), true);
  assert.equal(k.kontext.abstand.blockwocheAm("2026-12-08"), false);

  // Dieselbe Regel bei einem Laeufer: keine Option, ueberall der Katalog.
  const lauf = baueWochenKontext({
    profile: { sport: "laufsport", level: "amateur", memberSince: MEMBER, birthYear: 1990, weeklyGoalHours: 8.5, trainingSkeleton: SKELETT },
    races: [],
    heute: "2026-11-17",
    aktivitaeten: [],
  });
  assert.equal(lauf.kontext.blockOption, null);
  assert.deepEqual(lauf.soll("2026-11-23", "2026-11-29").qualitaet, { min: 2, max: 3 });
  assert.equal(lauf.kontext.abstand.blockwocheAm("2026-11-24"), false);
});

test("Framework-Block: die Phase mit Ende und Grund, der Cocktail im Blockmodell, Masters reduziert", () => {
  assert.equal(mesocyclePhase(1, "amateur", null, "radsport", true).label, "HIT-Block");
  assert.equal(mesocyclePhase(3, "amateur", null, "radsport", true).label, "LIT");
  assert.equal(mesocyclePhase(1, "amateur", null, "radsport").label, "Aufbau", "ohne Phase kontinuierlich");

  const block = buildFrameworkContext("radsport", "amateur", null, [], "2026-11-24", { zyklus: null, lager: null, blockmodell: true, blockOption: OPTION }, 8.5);
  assert.match(block, /BLOCKPHASE vereinbart ab 2026-11-23 bis 2027-01-17 \(Vorbereitung Rundfahrt\) — diese Woche gehoert dazu\./);
  assert.match(block, /Phase: HIT-Block/);
  assert.ok(block.includes(`| HIT ${BLOCKPHASE_HIT} |`), "der Cocktail nennt das Blockmodell");
  assert.doesNotMatch(block, /HIT Qualitätsreize nach Wochenstunden/, "nicht den Katalog daneben");
  assert.match(block, /bis zu 5 harten Einheiten/);

  const kommend = buildFrameworkContext("radsport", "amateur", null, [], "2026-11-17", { zyklus: null, lager: null, blockmodell: false, blockOption: OPTION }, 8.5);
  assert.match(kommend, /BLOCKPHASE vereinbart ab 2026-11-23 bis 2027-01-17 \(Vorbereitung Rundfahrt\) — sie hat noch nicht begonnen\./);
  assert.match(kommend, /HIT Qualitätsreize nach Wochenstunden/, "vor der Phase der Text der Sportart");

  const lauf = buildFrameworkContext("laufsport", "amateur", null, [], "2026-11-24", { zyklus: null, lager: null, blockmodell: false, blockOption: OPTION }, 8.5);
  assert.doesNotMatch(lauf, /BLOCKPHASE/, "Laufen kennt die Option nicht");

  const rahmen = mastersRahmen({ alter: 52, sport: "radsport", level: "amateur", wochenstunden: 8.5, blockOption: OPTION });
  assert.equal(rahmen.mitBlockwoche, true, "mit vereinbarter Phase hat er Blockwochen");
  assert.equal(mastersRahmen({ alter: 52, sport: "radsport", level: "amateur", wochenstunden: 8.5 }).mitBlockwoche, false);
  const masters = buildFrameworkContext("radsport", "amateur", null, [], "2026-11-24", { zyklus: null, lager: null, blockmodell: true, blockOption: OPTION }, 8.5, null, { rahmen });
  assert.match(masters, /die Blockwoche in der reduzierten Fassung: hoechstens 3 Qualitaetseinheiten mit 72 h Abstand/);
});

test("Standardplan: das Muster des Blockmodells, Texte der Phase, und der Abstand nur innerhalb der Blockwoche aufgehoben", () => {
  const blockwoche = generateWeekPlan("radsport", "amateur", 1, "2026-11-23", null, false, "amateur", true);
  const hart = blockwoche.filter((t) => t.sessionTyp === "hit");
  assert.equal(hart.length, 3);
  assert.ok(hart.every((t) => t.title === "HIT-Einheit (Blockwoche)" && t.detail === BLOCKWOCHE_HARTE_EINHEIT));
  const grundlage = generateWeekPlan("radsport", "amateur", 3, "2026-12-07", null, false, "amateur", true);
  assert.deepEqual(grundlage.filter((t) => t.sessionTyp === "hit" || t.sessionTyp === "schwelle").map((t) => t.detail), [BLOCKPHASE_GRUNDLAGE_HART]);
  const ohne = generateWeekPlan("radsport", "amateur", 3, "2026-12-07", null, false, "amateur");
  assert.equal(ohne.filter((t) => t.sessionTyp === "hit" || t.sessionTyp === "schwelle").length, 2, "ohne Phase zwei Reize");
  assert.ok(!ohne.some((t) => t.detail === BLOCKPHASE_GRUNDLAGE_HART));
  assert.ok(!blockwoche.some((t) => /Wochenstunden/.test(t.detail)), "kein Katalog-Text in der Blockwoche");

  const tag = (date, sessionTyp) => ({ date, day: "", title: sessionTyp, detail: "", sessionTyp, startTime: null, status: "geplant" });
  const imBlock = (d) => d >= "2026-11-23" && d <= "2026-11-29";
  const folge = [tag("2026-11-23", "hit"), tag("2026-11-24", "hit")];
  assert.deepEqual(standardplanMitAbstand(folge, "radsport", [], imBlock).map((t) => t.sessionTyp), ["hit", "hit"], "zwei Tage in der Blockwoche duerfen dicht stehen");
  assert.deepEqual(standardplanMitAbstand(folge, "radsport").map((t) => t.sessionTyp), ["hit", "z1z2"], "ohne Blockwoche 48 h");
  assert.deepEqual(
    standardplanMitAbstand([tag("2026-11-23", "hit")], "radsport", ["2026-11-22"], imBlock).map((t) => t.sessionTyp),
    ["z1z2"],
    "zu einem harten Tag vor der Blockwoche gilt der Abstand",
  );
});

test("Werkzeug: Beginn an einem Montag, 4 bis 12 Wochen, Grund Pflicht, nie mit der Entlastungswoche beginnen", () => {
  const offen = { erlaubt: true, entlastungAm: () => false };
  const nimm = (r, heute = "2026-11-17", blockphase = offen) => wochenregelnAusEingabe([{ typ: "block", grund: "Rundfahrt", ...r }], heute, { blockphase });
  assert.deepEqual(nimm({ bis: "2027-01-17" }).regeln, [{ typ: "block", ab: "2026-11-23", bis: "2027-01-17", grund: "Rundfahrt" }], "ohne Beginn der naechste Montag");
  assert.equal(nimm({ ab: "2026-11-25", bis: "2027-01-24" }).regeln[0].ab, "2026-11-30", "ein Mittwoch wird zum Montag danach");
  assert.equal(nimm({ ab: "2026-11-30", bis: "2027-01-24" }).regeln[0].ab, "2026-11-30");
  assert.equal(nimm({ bis: "2026-12-20" }, "2026-11-23").regeln[0].ab, "2026-11-23", "heute Montag: ab heute");
  for (const [r, muster] of [
    [{ bis: "2026-12-19" }, /dauert 4 bis 12 Wochen/],
    [{ bis: "2027-02-15" }, /dauert 4 bis 12 Wochen/],
    [{}, /dauert 4 bis 12 Wochen/],
    [{ bis: "2027-01-17", grund: " " }, /braucht einen Grund/],
    [{ ab: "2026-11-10", bis: "2027-01-17" }, /in der Vergangenheit/],
  ]) {
    const e = nimm(r);
    assert.deepEqual(e.regeln, [], JSON.stringify(r));
    assert.match(e.abgelehnt[0], muster);
  }
  const nein = nimm({ bis: "2027-01-17" }, "2026-11-17", { erlaubt: false, entlastungAm: () => false });
  assert.deepEqual(nein.regeln, []);
  assert.match(nein.abgelehnt[0], /nur mit Rad oder MTB als Hauptsportart/);
  const entlastung = nimm({ ab: "2026-11-30", bis: "2027-01-24" }, "2026-11-17", { erlaubt: true, entlastungAm: (m) => m === "2026-11-30" });
  assert.deepEqual(entlastung.regeln, []);
  assert.match(entlastung.abgelehnt[0], /Entlastungswoche des Zyklus.*ab 2026-12-07/);
});

test("Skelett: gespeichert mit Beginn und Ende, aufhebbar, und ein Wechsel der Hauptsportart raeumt sie sichtbar weg", () => {
  assert.deepEqual(normalisiereSkelett(SKELETT).wochenregeln, [REGEL]);
  assert.equal(normalisiereSkelett({ ...SKELETT, wochenregeln: [{ typ: "block", bis: "2027-01-17" }] }), null, "ohne Beginn keine Phase");
  assert.equal(normalisiereSkelett({ ...SKELETT, wochenregeln: [{ typ: "block", ab: "2027-01-18", bis: "2027-01-17" }] }), null);
  assert.deepEqual(mergeSkelett(normalisiereSkelett(SKELETT), [], [], { quelle: "chat", wochenregelnAufheben: ["block"] })?.wochenregeln ?? [], [], "aufgehoben");
  assert.match(wochenregelText(REGEL), /^Blockphase \(Rad im Blockmodell.*\) ab 2026-11-23 bis 2027-01-17 — Vorbereitung Rundfahrt$/);
  assert.doesNotMatch(wochenregelText(REGEL), /je Woche/);
  assert.match(wochenregelLabel(REGEL), /^Blockphase: /);

  // Mit einem festen Eintrag daneben (ein Skelett, das nur die Phase traegt, waere danach leer und hiesse null).
  const s = normalisiereSkelett({ ...SKELETT, eintraege: [{ tag: "Sa", rolle: "grundlage", hinweis: "Lange Ausfahrt" }] });
  assert.equal(skelettNachSportwechsel(s, ["radsport", "laufsport"], [], "2026-11-17T09:00:00Z", { neu: [], kontingent: true }), s, "Rad bleibt Hauptsportart: unveraendert");
  const nachher = skelettNachSportwechsel(s, ["laufsport", "radsport"], [], "2026-11-17T09:00:00Z", { neu: [], kontingent: true });
  assert.ok(!(nachher?.wochenregeln ?? []).some((r) => r.typ === "block"), "Laufen als Hauptsportart: die Phase faellt weg");
  assert.ok(nachher?.sportwechsel?.entfernt.includes("Blockphase bis So 17.01."), JSON.stringify(nachher?.sportwechsel));
});

test("Phase im Rueckfall: der Zyklus der Blockphase, bei einem Laeufer das Grundmodell", () => {
  const profil = (sport) => ({
    sport,
    level: "amateur",
    memberSince: MEMBER,
    planPhaseLabel: null,
    planPhaseFocus: null,
    planPhaseWoche: null,
    planMacroOutlook: null,
    planLastRegeneratedAt: null,
    trainingSkeleton: SKELETT,
    coachIntroCompleted: true,
    birthYear: 1990,
    weeklyGoalHours: 8.5,
  });
  assert.equal(resolveCurrentPhase(profil("radsport"), "2026-11-24").label, "HIT-Block");
  assert.equal(resolveCurrentPhase(profil("radsport"), "2026-12-08").label, "LIT");
  assert.match(resolveCurrentPhase(profil("laufsport"), "2026-11-24").label, /^Aufbau/, "kontinuierlich: keine Block- und LIT-Wochen");
});

test("Verdrahtung: eine Regel fuer Kontext, Pruefung, Werkzeug und Anzeige", () => {
  const ohneKommentar = (p) =>
    lies(p)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split("\n")
      .filter((l) => !/^\s*\/\//.test(l))
      .join("\n");
  assert.match(ohneKommentar("../lib/coach.ts"), /wirksameBlockOption\(normalisiereSkelett\(profile\.trainingSkeleton\)\?\.wochenregeln, today, \{ sport: profile\.sport, level: zyklusLevel \}\)/);
  assert.match(ohneKommentar("../lib/planPruefKontext.ts"), /wirksameBlockOption\(skelett\?\.wochenregeln, heute, \{ sport: profile\.sport, level \}\)/);
  assert.match(ohneKommentar("../lib/plan.ts"), /wirksameBlockOption\(normalisiereSkelett\(profile\.trainingSkeleton\)\?\.wochenregeln, heute, \{ sport: profile\.sport, level \}\)/);
  // Ausser grundmodell.ts liest niemand die Regel roh — sonst gaelte sie fuer einen Laeufer.
  for (const datei of ["../lib/coach.ts", "../lib/planPruefKontext.ts", "../lib/plan.ts"]) {
    assert.doesNotMatch(ohneKommentar(datei), /blockOptionAus\(/, datei);
  }
  const werkzeug = ohneKommentar("../lib/settingsTool.ts");
  assert.match(werkzeug, /erlaubt: BLOCK_OPTION_SPORTARTEN\.has\(profil\.sport \?\? ""\) && steuerung\.zyklusLevel !== "einsteiger"/);
  assert.match(werkzeug, /entlastungAm: \(montag\) => zyklusLage\(profil\.memberSince, montag, steuerung\.zyklusLevel\)\.testwoche/);
  assert.match(werkzeug, /enum: \["kraft", "qualitaet", "vo2max", "sport", "block"\] \},\n\s*sport:/, "typ block im Schema");
  assert.match(werkzeug, /items: \{ type: "string", enum: \["kraft", "qualitaet", "vo2max", "sport", "block"\] \},\n\s*\},\n\s*fundament:/, "aufheben kennt block");
  assert.match(werkzeug, /blockwochenDerPhase\(profil\.memberSince, steuerung\.zyklusLevel, profil\.sport, phase\)/, "die Rueckmeldung nennt die Blockwochen");
  assert.match(ohneKommentar("../app/plan/page.tsx"), /r\.typ === "block"\s*\?\s*`\$\{r\.ab \? `Vom \$\{kurzDatum\(r\.ab\)\} ` : ""\}bis \$\{kurzDatum\(r\.bis \?\? ""\)\}`/);
  assert.match(ohneKommentar("../lib/planSanity.ts"), /katalogAm\(ctx\.sport, woche, ctx\.blockOption\)/);
  assert.match(ohneKommentar("../lib/plan.ts"), /istBlockwoche\(profile\.memberSince, start, level, profile\.sport, option\)/, "der Standardplan kennt die Blockwoche");
  assert.match(ohneKommentar("../lib/plan.ts"), /level !== "einsteiger" && blockmodellAm\(profile\.sport, start, option\),\n\s*\);/, "und das Muster des Blockmodells");
  // Vorschlagen darf der Coach sie in der spezifischen Vorbereitung, nur bei Rad und MTB.
  assert.match(ohneKommentar("../lib/saison.ts"), /sport && BLOCK_OPTION_SPORTARTEN\.has\(sport\)\s*\?\s*" Fuer das Rad ist hier eine Blockphase moeglich/);
});

test("/plan: in einer Woche der Blockphase begruendet der Hinweis nicht mit dem Katalog", async () => {
  const { pruefePlan } = await import("../lib/planSanity.ts");
  const OHNE_HISTORIE = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
  const woche = Array.from({ length: 7 }, (_, i) => ({ date: shiftIsoDate("2026-11-23", i), title: "Grundlage", detail: "", durationMin: 60, sessionTyp: "z1z2" }));
  const hinweis = (sport) => {
    const k = baueWochenKontext({
      profile: { sport, level: "amateur", memberSince: MEMBER, birthYear: 1990, weeklyGoalHours: 8.5, trainingSkeleton: SKELETT },
      races: [],
      heute: "2026-11-23",
      aktivitaeten: [],
    });
    return pruefePlan(woche, OHNE_HISTORIE, k.kontext).find((b) => b.art === "intensitaet" && /keine harte Einheit/.test(b.text));
  };
  const rad = hinweis("radsport");
  assert.ok(rad, "die leere Blockwoche ist ein Hinweis");
  assert.doesNotMatch(rad.text, /Untergrenze nach Wochenstunden/, "in der Blockphase gilt der Katalog nicht");
  assert.match(hinweis("laufsport").text, /Untergrenze nach Wochenstunden/, "beim Laeufer derselbe Hinweis mit dem Katalog");
});

test("Saison: in der spezifischen Vorbereitung nennt der Kontext die Option, nur bei Rad und MTB", async () => {
  const { saisonLage } = await import("../lib/saison.ts");
  const heute = "2026-08-19";
  const rennen = (sport) => ({ id: "r", name: "Rundfahrt", date: shiftIsoDate(heute, 40), priority: "A", sport });
  const lage = (sport) => saisonLage({ races: [rennen(sport)], sport, level: "amateur", memberSince: new Date("2024-01-01T00:00:00Z"), today: heute });
  for (const sport of ["radsport", "mtb"]) {
    assert.equal(lage(sport).phase, "vorbereitung-spezifisch", sport);
    assert.match(lage(sport).inhalt, /Blockphase moeglich/, sport);
  }
  for (const sport of ["laufsport", "triathlon", "ski"]) assert.doesNotMatch(lage(sport).inhalt ?? "", /Blockphase/, sport);
});
