// VO2max fuer alle mit Ausdauerkern (Fynns Delta vom 14.11.2026, "VO2max universell"; die Nummer
// kommt mit dem Register). Bis zum 16.11.2026 galten Erhalt (hoechstens 14 Tage ohne VO2max-Reiz
// mit Dosis) und Entwicklungsblock nur fuer Masters; die Schwellenrotation konnte den Reiz bei
// allen anderen monatelang verdraengen. Masters bekommen dazu den Wochenstandard: bei zwei harten
// Tagen je Woche einer VO2max, einer Schwelle.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { vo2maxPflichtAus, vo2maxSatz, mastersSatz, mastersRahmen } = await import("../lib/masters.ts");
const { buildFrameworkContext } = await import("../lib/framework.ts");
const { baueWochenKontext } = await import("../lib/planPruefKontext.ts");
const { pruefePlan } = await import("../lib/planSanity.ts");
const { shiftIsoDate } = await import("../lib/time.ts");

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const HEUTE = "2026-11-16"; // ein Montag
const JAHR = 2026;
const OHNE_HISTORIE = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };

test("wer den VO2max-Erhalt hat: Ausdauerkern, kein Einsteiger", () => {
  for (const sport of ["laufsport", "radsport", "mtb", "triathlon", "ski"]) {
    assert.equal(vo2maxPflichtAus({ sport, level: "amateur" }), true, sport);
    assert.equal(vo2maxPflichtAus({ sport, level: "elite" }), true, sport);
    assert.equal(vo2maxPflichtAus({ sport, level: "einsteiger" }), false, `${sport} Einsteiger`);
  }
  for (const sport of ["hyrox", "mx", "fussball", "fitness", null]) assert.equal(vo2maxPflichtAus({ sport, level: "amateur" }), false, String(sport));
});

test("der Satz fuer alle: Erhalt, faellig, Block und Anzeichen — ohne Alter und ohne Masters-Deckel", () => {
  const faellig = vo2maxSatz({ letzter: null, tageSeit: 20, faellig: true });
  assert.match(faellig, /^VO2max-Erhalt: mindestens alle 1-2 Wochen \(hoechstens 14 Tage Abstand\) ein echter VO2max-Reiz mit Dosis/);
  assert.match(faellig, /In den letzten 20 Tagen stand keiner im Plan\. DIESE WOCHE FAELLIG/);
  assert.doesNotMatch(faellig, /Masters|ab 45|R-\d/);
  const block = vo2maxSatz(null, { block: { bis: "2026-12-13", min: 1, max: 2, grund: "VO2max faellt" } });
  assert.match(block, /^VO2max-ENTWICKLUNGSBLOCK bis 2026-12-13 \(VO2max faellt\)/);
  assert.match(block, /Der Abstand harter Tage bleibt\. Danach wieder der Erhalt\./);
  assert.doesNotMatch(block, /Deckel von 2 harten Tagen|72 h/);
  assert.match(vo2maxSatz(null, { anzeichen: ["Garmins VO2max faellt"] }), /Ein ENTWICKLUNGSBLOCK ist angezeigt \(Garmins VO2max faellt\)/);
});

test("Masters: derselbe VO2max-Teil und der Wochenstandard 1x VO2max + 1x Schwelle", () => {
  const r = mastersRahmen({ alter: 52, sport: "laufsport", level: "amateur", wochenstunden: 8 });
  const satz = mastersSatz(r, { letzter: null, tageSeit: 20, faellig: true });
  assert.ok(satz.includes(vo2maxSatz({ letzter: null, tageSeit: 20, faellig: true })), "eine Fassung des VO2max-Teils");
  assert.match(satz, /Bei zwei harten Tagen ist der Standard je Woche 1x VO2max und 1x Schwelle, bei nur einem harten Tag im Wechsel; gelenkschonende Formate/);
  // Mit Block keine Doppelansage, ohne VO2max-Pflicht (Einsteiger) gar keine.
  assert.doesNotMatch(mastersSatz(r, null, { block: { bis: "2026-12-13", min: 1, max: 2, grund: null } }), /Bei zwei harten Tagen/);
  assert.match(mastersSatz(r, null, { block: { bis: "2026-12-13", min: 1, max: 2, grund: null } }), /Der Deckel von 2 harten Tagen und die 72 h Abstand bleiben/);
  assert.doesNotMatch(mastersSatz(mastersRahmen({ alter: 60, sport: "laufsport", level: "einsteiger", wochenstunden: 3 })), /VO2max/);
});

test("Framework-Block: die VO2max-Zeile fuer alle ohne Masters-Rahmen, nie doppelt", () => {
  const stand = { letzter: null, tageSeit: 20, faellig: true };
  // Argumente nach dem Masters-Rahmen: die Testsperre einer Beschwerde, dann der VO2max-Erhalt.
  const ohneMasters = buildFrameworkContext("laufsport", "amateur", null, [], HEUTE, undefined, 8, null, null, null, { stand });
  assert.match(ohneMasters, /\nVO2max-Erhalt: mindestens alle 1-2 Wochen/);
  assert.match(ohneMasters, /DIESE WOCHE FAELLIG/);
  const rahmen = mastersRahmen({ alter: 52, sport: "laufsport", level: "amateur", wochenstunden: 8 });
  const mitMasters = buildFrameworkContext("laufsport", "amateur", null, [], HEUTE, undefined, 8, null, { rahmen, stand }, null, { stand });
  assert.equal(mitMasters.split("VO2max-Erhalt:").length - 1, 1, "Masters: der Teil steht nur in der Masters-Zeile");
  assert.doesNotMatch(buildFrameworkContext("laufsport", "amateur", null, [], HEUTE, undefined, 8, null), /VO2max-Erhalt/, "ohne Angabe keine Zeile");
});

// ── Die Pruefung des Plans ───────────────────────────────────────────────────

const zeile = (date, sessionTyp, title, mehr = {}) => ({ date, title, detail: "", durationMin: sessionTyp === "ruhe" ? 0 : 60, sessionTyp, ...mehr });
// Drei Wochen Vergangenheit ohne VO2max-Reiz: Schwelle und Grundlage.
const OHNE_VO2 = [-20, -17, -13, -10, -6, -3].map((d, i) => zeile(shiftIsoDate(HEUTE, d), i % 2 ? "schwelle" : "z1z2", i % 2 ? "Schwelle 3x10" : "Grundlage"));
// Eine Woche ab heute: Schwelle am Dienstag, die zweite harte Einheit am Freitag (72 h spaeter).
const woche = (freitag = zeile(shiftIsoDate(HEUTE, 4), "schwelle", "Schwelle 2x15", { arbeitMin: 30 })) => [
  zeile(HEUTE, "z1z2", "Grundlage"),
  zeile(shiftIsoDate(HEUTE, 1), "schwelle", "Schwelle 3x10", { arbeitMin: 30 }),
  zeile(shiftIsoDate(HEUTE, 2), "z1z2", "Grundlage"),
  zeile(shiftIsoDate(HEUTE, 3), "kraft", "Kraft"),
  freitag,
  zeile(shiftIsoDate(HEUTE, 5), "z1z2", "Long Run", { durationMin: 100 }),
  zeile(shiftIsoDate(HEUTE, 6), "ruhe", "Ruhetag"),
];
const befunde = (plan, profil = {}, rest = {}) => {
  const k = baueWochenKontext({
    profile: { sport: "laufsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: JAHR - 30, weeklyGoalHours: 8, trainingSkeleton: null, beschwerden: null, ...profil },
    races: [],
    heute: HEUTE,
    vergangen: OHNE_VO2,
    aktivitaeten: [],
    krank: false,
    terminTage: [],
    rennserien: [],
    ...rest,
  });
  return pruefePlan(plan, OHNE_HISTORIE, k.kontext).filter((b) => /VO2max-Reiz/.test(b.text));
};

test("ohne Masters-Rahmen: der Hinweis kommt, sobald der Reiz faellig ist und die Woche keinen traegt", () => {
  const b = befunde(woche());
  assert.equal(b.length, 1, JSON.stringify(b.map((x) => x.text)));
  assert.equal(b[0].stufe, "hinweis");
  assert.match(b[0].text, /^Seit 20 Tagen kein VO2max-Reiz im Plan, und auch diese Woche keiner — mind\. alle 1-2 Wochen \(hoechstens 14 Tage Abstand\)/);
  assert.match(b[0].text, /sonst verdraengt die Schwellenarbeit ihn ueber Monate/);
  assert.doesNotMatch(b[0].text, /ab 45|R-\d/);
  // Schon ueberfaellig (20 Tage), und die Woche plant ihn ein (Freitag, mit Dosis): kein Hinweis mehr.
  assert.deepEqual(befunde(woche(zeile(shiftIsoDate(HEUTE, 4), "hit", "VO2max 5x3", { arbeitMin: 15 }))), []);
  // Unter der Dosis zaehlt er nicht.
  assert.equal(befunde(woche(zeile(shiftIsoDate(HEUTE, 4), "hit", "30/15", { arbeitMin: 7 }))).length, 1);
  // Noch nicht ueberfaellig (letzter vor 9 Tagen), aber erst am Freitag geplant: 9 + 4 = 13 Tage, rechtzeitig.
  const vorNeun = [...OHNE_VO2, zeile(shiftIsoDate(HEUTE, -9), "hit", "VO2max 4x4", { arbeitMin: 16 })];
  assert.deepEqual(befunde(woche(zeile(shiftIsoDate(HEUTE, 4), "hit", "VO2max 5x3", { arbeitMin: 15 })), {}, { vergangen: vorNeun }), []);
  // Letzter vor 12 Tagen, und diese Woche keiner: 12 + 7 = 19 Tage — der Hinweis.
  const vorZwoelf = [...OHNE_VO2, zeile(shiftIsoDate(HEUTE, -12), "hit", "VO2max 4x4", { arbeitMin: 16 })];
  assert.match(befunde(woche(), {}, { vergangen: vorZwoelf })[0].text, /^Letzter VO2max-Reiz am 2026-11-04, und auch diese Woche keiner/);
});

test("kein Hinweis: Einsteiger, ohne Ausdauerkern, krank, ohne Vergangenheit, und bei Masters nur ihre eigene Fassung", () => {
  assert.deepEqual(befunde(woche(), { level: "einsteiger" }), [], "Einsteiger");
  assert.deepEqual(befunde(woche(), { sport: "hyrox" }), [], "Hyrox unter 45");
  assert.deepEqual(befunde(woche(), {}, { krank: true }), [], "krank: keine Intensitaet verlangt");
  assert.deepEqual(befunde(woche(), {}, { vergangen: [] }), [], "der Chat kennt keine Vergangenheit");
  const masters = befunde(woche(), { birthYear: JAHR - 52 });
  assert.equal(masters.length, 1, JSON.stringify(masters.map((x) => x.text)));
  assert.match(masters[0].text, /ab 45 gehoert mind\. alle 1-2 Wochen einer hinein/);
  // Im gerechneten Wiedereinstieg gibt es noch keine Intensitaet: auch keinen VO2max-Reiz,
  // weder als Erhalt noch als Wochenstandard ab 45. Das regelt der Wechselgrund der Woche
  // (wie bei krank); ist der Wiedereinstieg vorbei, kommt der Hinweis wieder.
  const wieder = { wiedereinstiegBis: shiftIsoDate(HEUTE, 6) };
  assert.deepEqual(befunde(woche(), {}, wieder), [], "Wiedereinstieg");
  assert.deepEqual(befunde(woche(), { birthYear: JAHR - 52 }, wieder), [], "Masters im Wiedereinstieg");
  assert.equal(befunde(woche(), {}, { wiedereinstiegBis: shiftIsoDate(HEUTE, -1) }).length, 1, "vorbei: der Hinweis kommt wieder");
});

test("Masters: zwei harte Tage ohne VO2max sind ein Hinweis — einer davon gehoert VO2max", () => {
  const MIT_VO2 = [...OHNE_VO2, zeile(shiftIsoDate(HEUTE, -4), "hit", "VO2max 4x4", { arbeitMin: 16 })];
  const masters = (plan) => befunde(plan, { birthYear: JAHR - 52 }, { vergangen: MIT_VO2 });
  const zweiSchwellen = masters(woche());
  assert.equal(zweiSchwellen.length, 1, JSON.stringify(zweiSchwellen.map((x) => x.text)));
  assert.match(zweiSchwellen[0].text, /2 harte Tage, keiner davon ein VO2max-Reiz mit Dosis — ab 45 ist bei zwei harten Tagen der Standard je Woche 1x VO2max/);
  // Einer VO2max (Freitag statt Schwelle): erfuellt.
  assert.deepEqual(masters(woche(zeile(shiftIsoDate(HEUTE, 4), "hit", "VO2max Huegel 6x3", { arbeitMin: 18 }))), []);
  // Nur ein harter Tag: kein Standard verlangt.
  assert.deepEqual(masters(woche(zeile(shiftIsoDate(HEUTE, 4), "z1z2", "Grundlage"))), []);
  // Unter 45 gilt der Wochenstandard nicht (dort reicht der Erhalt).
  assert.deepEqual(befunde(woche(), {}, { vergangen: MIT_VO2 }), []);
});

test("Verdrahtung: Kontext, Pruefung, Werkzeug, Chat und Planungsregel", () => {
  const coach = lies("../lib/coach.ts");
  assert.match(coach, /const vo2maxAllgemein = !mastersBlock && vo2maxPflichtAus\(\{ sport: profile\.sport, level: zyklusLevel \}\) \? vo2maxLage\(true\) : null;/);
  assert.match(coach, /return \{ rahmen, \.\.\.vo2maxLage\(rahmen\.vo2maxPflicht\) \};/, "Masters und alle anderen lesen dieselbe Lage");
  const kontext = lies("../lib/planPruefKontext.ts");
  assert.match(kontext, /const vo2maxPflicht = \(rahmen \? rahmen\.vo2maxPflicht : vo2maxPflichtAus\(\{ sport, level \}\)\) && !fundament\.ohneUeberSchwelle;/);
  assert.match(kontext, /return vo2maxPflicht \? mitRegeln : \{ \.\.\.mitRegeln, vo2max: null \};/);
  assert.match(kontext, /vo2maxErhalt: !rahmen && vo2maxPflicht && vergangen\.length > 0 \? \{ stand: vo2maxStand\(vergangen, heute\) \} : null,/);
  assert.match(lies("../lib/planSanity.ts"), /befunde\.push\(\.\.\.pruefeVo2maxErhalt\(plan, ctx\)\);/);
  for (const datei of ["../lib/chatbot.ts", "../app/api/coach/route.ts"]) {
    assert.match(lies(datei), /\}\) \|\|\n\s*\/\/[^\n]*\n\s*vo2maxPflichtAus\(\{ sport: profile\.sport, level: profile\.level as Level \}\)\n\s*\? await getVo2maxVerlauf\(/, datei);
  }
  assert.match(lies("../lib/phasePlan.ts"), /\n- VO2MAX-ERHALT: Steht im Framework-Block die Zeile "VO2max-Erhalt"/);
});
