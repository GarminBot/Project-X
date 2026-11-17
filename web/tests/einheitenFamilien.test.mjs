// Die Einheitenfamilien je Sportart (lib/einheitenFamilien.ts, Fynns Delta vom 14.11.2026).
//
// Gerechnet, nicht erbeten: welche Form an welchem Datum dran ist, die Gewichtung der Saisonphase,
// der Wechsel VO2max/wettkampfspezifisch, die lange Einheit mit Block alle zwei Wochen ab 6 h,
// Antritt und Sprint jede Woche — und keine Form dreimal in Folge am selben Wochentag.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ANTRITT_FORMEN,
  antrittFormAm,
  antrittFormAus,
  durabilityFuer,
  durabilityWoche,
  familienAuftrag,
  familienBlock,
  familienDisziplinen,
  familienGewichtung,
  monotonieBefunde,
  schwellenFormAus,
  spezifischFormAm,
  spezifischFormAus,
  zweiterReizDerWoche,
} from "../lib/einheitenFamilien.ts";
import { schwellenFormat } from "../lib/schwellenFormat.ts";
import { baueWochenKontext } from "../lib/planPruefKontext.ts";
import { pruefePlan } from "../lib/planSanity.ts";
import { zielbaenderAus, zielwertBefunde } from "../lib/zielBaender.ts";
import { saisonLage } from "../lib/saison.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const plus = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const HEUTE = "2026-11-23"; // Montag, Kalenderwoche mit geradem Index (Block und VO2max)
const OHNE_HISTORIE = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };

test("Nur Laufen und Rad; Triathlon beide, in der Folge der eigenen Sportart", () => {
  assert.deepEqual(familienDisziplinen("laufsport"), ["lauf"]);
  assert.deepEqual(familienDisziplinen("mtb"), ["rad"]);
  assert.deepEqual(familienDisziplinen("triathlon", true), ["rad", "lauf"]);
  for (const s of ["hyrox", "mx", "fussball", "fitness", "ski"]) assert.deepEqual(familienDisziplinen(s), [], s);
});

test("Je Datum die naechste Form: derselbe Wochentag bekommt jede Woche eine andere, Einsteiger nur die Steigerungen", () => {
  for (let i = 0; i < 28; i++) {
    const d = plus(HEUTE, i);
    for (const disz of ["lauf", "rad"]) {
      assert.notEqual(antrittFormAm(d, disz, "amateur").id, antrittFormAm(plus(d, 7), disz, "amateur").id, `${disz} ${d}`);
      assert.notEqual(spezifischFormAm(d, disz).id, spezifischFormAm(plus(d, 7), disz).id, `${disz} ${d}`);
      assert.equal(antrittFormAm(d, disz, "amateur").hart, false, "nie die harte Form als Zusatz");
    }
    assert.equal(antrittFormAm(d, "lauf", "einsteiger").id, "steigerung");
  }
  assert.ok(ANTRITT_FORMEN.rad.some((f) => f.id === "anaerob" && f.hart), "die anaerobe Kapazitaet steht als harte Form in der Bibliothek");
});

test("Die Schwelle hat bei Laufen und Rad fuenf Formen in der Rotation, sonst drei", () => {
  const start = new Date("2026-01-05T00:00:00Z");
  const namen = (sport) => {
    const out = [];
    for (let w = 0; w < 40 && out.length < 12; w++) {
      const l = schwellenFormat(start, plus("2026-01-05", w * 7), "amateur", sport);
      if (l.gilt) out.push(l.format.name);
    }
    return out;
  };
  const lauf = namen("laufsport");
  assert.ok(lauf.includes("Tempodauerlauf") && lauf.includes("Cruise-Intervalle"));
  assert.equal(new Set(lauf).size, 5);
  for (let i = 1; i < lauf.length; i++) assert.notEqual(lauf[i], lauf[i - 1]);
  const rad = namen("radsport");
  assert.ok(rad.includes("Sweet Spot") && rad.includes("Over-Unders"));
  assert.deepEqual(namen("hyrox"), namen(undefined), "andere Sportarten unveraendert");
  assert.equal(new Set(namen("triathlon")).size, 3);
});

test("Gewichtung nach der Phase und der Wechsel VO2max/wettkampfspezifisch", () => {
  assert.equal(familienGewichtung(null).spezifisch, false);
  assert.match(familienGewichtung("vorbereitung-allgemein").text, /^Grundlage, Schwelle und Kraft betont; VO2max auf Erhalt/);
  assert.equal(familienGewichtung("vorbereitung-spezifisch").spezifisch, true);
  assert.match(familienGewichtung("wettkampfperiode").text, /^Wettkampfspezifisches betont; Schwelle und VO2max auf Erhalt; Kraft auf Erhalt\./);
  assert.equal(familienGewichtung("taper"), null);
  assert.equal(zweiterReizDerWoche(HEUTE, "vorbereitung-spezifisch"), "vo2max");
  assert.equal(zweiterReizDerWoche(plus(HEUTE, 7), "vorbereitung-spezifisch"), "spezifisch");
  assert.equal(zweiterReizDerWoche(HEUTE, "vorbereitung-allgemein"), null);
  assert.equal(durabilityWoche(HEUTE), true);
  assert.equal(durabilityWoche(plus(HEUTE, 7)), false);
});

test("Die lange Einheit mit Block: ab 6 h, jede zweite Woche, knapp bei Masters und kleinem Fenster", () => {
  const basis = { disziplinen: ["lauf"], wochenstunden: 8, level: "amateur", fundamentLaeuft: false, montag: HEUTE, ausgenommen: false, masters: false, qualitaetMax: 3 };
  assert.equal(durabilityFuer(basis), "voll");
  assert.equal(durabilityFuer({ ...basis, masters: true }), "knapp");
  assert.equal(durabilityFuer({ ...basis, qualitaetMax: 2 }), "knapp");
  assert.equal(durabilityFuer({ ...basis, wochenstunden: 5.5 }), null);
  assert.equal(durabilityFuer({ ...basis, level: "einsteiger" }), null);
  assert.equal(durabilityFuer({ ...basis, ausgenommen: true }), null);
  assert.equal(durabilityFuer({ ...basis, fundamentLaeuft: true }), null);
  assert.equal(durabilityFuer({ ...basis, montag: plus(HEUTE, 7) }), null);
  assert.equal(durabilityFuer({ ...basis, disziplinen: [] }), null);
  const a = familienAuftrag([
    { montag: HEUTE, zweiter: "vo2max", durability: "voll", antritt: true },
    { montag: plus(HEUTE, 7), zweiter: "spezifisch", durability: null, antritt: true },
  ]);
  assert.match(a, /^\n\nEINHEITENFAMILIEN JE WOCHE:\n- Woche ab Mo 23\.11\.: der Reiz neben der Schwelle ist VO2max; die lange Einheit traegt in der zweiten Haelfte einen Block: die letzten 20-30 Min/);
  assert.match(a, /ersetzt hoechstens die zweite Schwelleneinheit, nie die einzige/);
  assert.match(a, /- Woche ab Mo 30\.11\.: der Reiz neben der Schwelle ist wettkampfspezifisch/);
  assert.match(familienAuftrag([{ montag: HEUTE, zweiter: null, durability: "knapp", antritt: false }]), /15-20 Min knapp unter der Schwelle \(90-95 %, «Sub-Schwelle» im Text\), bleibt eine lockere Einheit \(sessionTyp "z1z2"\) und zaehlt nicht als harter Tag/);
  assert.equal(familienAuftrag([{ montag: HEUTE, zweiter: null, durability: null, antritt: false }]), "");
});

test("Der Block fuer die Planung: Antritt je Datum, das Wettkampfspezifische nur, wo es betont ist", () => {
  const ohne = familienBlock({ heute: HEUTE, sport: "laufsport", level: "amateur", saison: null });
  assert.match(ohne, /^## Einheitenfamilien \(Antritt und Sprint, Wettkampfspezifisch\)/);
  assert.match(ohne, /Antritt und Sprint Laufen \(am Ende einer lockeren Einheit, kein harter Tag\) an diesem Datum: Mo 23\.11\. /);
  assert.ok(!/Wettkampfspezifische Einheit/.test(ohne));
  assert.match(ohne, /Gewichtung \(ohne nahes Saisonziel\): Grundlage, Schwelle und Kraft betont/);
  assert.equal(familienBlock({ heute: HEUTE, sport: "hyrox", level: "amateur", saison: null }), "");
  // Ein A-Rennen fuenf Wochen voraus: spezifische Vorbereitung.
  const saison = saisonLage({ races: [{ name: "Stadtlauf", date: plus(HEUTE, 35), priority: "A", kind: "wettkampf", sport: "laufsport" }], sport: "laufsport", level: "amateur", memberSince: "2026-01-05", today: HEUTE });
  assert.equal(saison.phase, "vorbereitung-spezifisch");
  const mit = familienBlock({ heute: HEUTE, sport: "laufsport", level: "amateur", saison });
  assert.match(mit, /Wettkampfspezifische Einheit Laufen an diesem Datum: Mo 23\.11\. /);
  assert.match(mit, /- Intervalle im Wettkampftempo \(Laufen\): z\. B\. 5-8×1 km im Zieltempo/);
  const fundament = familienBlock({ heute: HEUTE, sport: "laufsport", level: "einsteiger", saison, ohneUeberSchwelle: true });
  assert.ok(!/Wettkampfspezifische Einheit/.test(fundament));
  assert.match(fundament, /nur die Steigerungen am Ende/);
});

test("Erkennung im Plantext", () => {
  assert.equal(antrittFormAus("Lockerer Lauf 45 Min, am Ende 6×20 s Steigerungen"), "steigerung");
  assert.equal(antrittFormAus("Hügelsprints 8×10 s"), "huegelsprint");
  assert.equal(antrittFormAus("Lockere Ausfahrt mit 8 Sprints à 12 s"), "sprint");
  assert.equal(antrittFormAus("Koppeltraining für die Sprintdistanz"), null);
  assert.equal(antrittFormAus("Lockerer Lauf vor dem Sprint-Triathlon am Sonntag"), null);
  assert.equal(antrittFormAus("Lauf mit 1 km Trabpause 200 m"), null, "eine Trabpause ist keine 200-m-Wiederholung");
  // Eine schonende Einheit nennt sie verneint (Produktionsprobe 17.11.2026).
  assert.equal(antrittFormAus("60 Min locker auf dem Rad, kein Wiegetritt, keine Antritte"), null);
  assert.equal(antrittFormAus("gleichmaessig, ohne Antritte, solange die Wade nicht schmerzfrei ist"), null);
  assert.equal(antrittFormAus("Lockerer Lauf, nicht sprinten, am Ende 4 Steigerungen"), "steigerung", "das verneinte Wort faellt weg, das andere bleibt");
  assert.equal(spezifischFormAus("Langer Lauf 100 Min, die letzten 30 Min im Marathontempo"), "lang-tempo");
  assert.equal(spezifischFormAus("6×1 km im 10-km-Tempo"), "zieltempo");
  assert.equal(spezifischFormAus("Rennsimulation mit Attacken"), "rennsim");
  assert.equal(schwellenFormAus("Sweet Spot 3×15 Min"), "sweetspot");
  assert.equal(schwellenFormAus("Cruise-Intervalle 4×8 Min"), "cruise");
  assert.equal(schwellenFormAus("Schwelle 5×6 min, 1 min Pause"), "bakken");
});

test("Dreimal in Folge dieselbe Form am selben Wochentag: ein Hinweis beim dritten Mal", () => {
  const z = (date, title, sessionTyp = "z1z2") => ({ date, title, detail: "", sessionTyp });
  const drei = [z("2026-11-10", "Fahrtspiel 50 Min"), z("2026-11-17", "Fahrtspiel 50 Min"), z("2026-11-24", "Fahrtspiel 50 Min")];
  const b = monotonieBefunde(drei, HEUTE);
  assert.equal(b.length, 1);
  assert.equal(b[0].datum, "2026-11-24");
  assert.match(b[0].athletenText, /^Am Di 24\.11\. steht zum dritten Mal in Folge dieselbe Form/);
  assert.deepEqual(monotonieBefunde(drei, "2026-11-25"), [], "das dritte Mal liegt vor `ab`");
  assert.deepEqual(monotonieBefunde([drei[0], drei[1], z("2026-11-24", "Negative Split 50 Min")], HEUTE), []);
  assert.deepEqual(monotonieBefunde([drei[0], drei[2], z("2026-11-18", "Fahrtspiel 50 Min")], HEUTE), [], "anderer Wochentag");
  assert.equal(monotonieBefunde([...drei, z("2026-11-18", "Fahrtspiel 50 Min")], HEUTE).length, 1, "ein anderer Wochentag dazwischen unterbricht die Folge am Dienstag nicht");
  const vo2 = ["2026-11-05", "2026-11-12", "2026-11-19"].map((d) => z(d, "VO2max 5×4 min", "hit"));
  assert.deepEqual(monotonieBefunde(vo2, "2026-11-01").map((x) => x.datum), ["2026-11-19"]);
  // Ausgefallenes zaehlt nicht, und eine Ersatzzeile der Beschwerden-Sperre traegt keine Form.
  assert.deepEqual(monotonieBefunde([drei[0], { ...drei[1], outcome: "ausgefallen" }, drei[2]], HEUTE), []);
  assert.deepEqual(monotonieBefunde([drei[0], drei[1], z("2026-11-24", "Locker aufs Rad statt «Fahrtspiel 50 Min»")], HEUTE), []);
  // Der Satz liest sich mit jeder Familie.
  // «Steigerungslaeufe» ist auch die lockere Form «Antritte am Ende» (lib/sessionVarianten.ts).
  const sprints = ["2026-11-10", "2026-11-17", "2026-11-24"].map((d) => z(d, "Lockerer Lauf mit 6 Steigerungsläufen"));
  assert.match(monotonieBefunde(sprints, HEUTE)[0].text, /^Di 24\.11\.: die Einheit mit Antritt und Sprint hat zum dritten Mal in Folge/);
  assert.equal(monotonieBefunde(sprints, HEUTE).length, 1, "die Steigerungen zaehlen nur bei Antritt und Sprint, nicht noch einmal als lockere Form");
});

const profil = (o = {}) => ({ sport: "laufsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: 1995, weeklyGoalHours: 8, trainingSkeleton: null, beschwerden: null, performanceSettings: null, ...o });
const kontext = (o = {}, extra = {}) =>
  baueWochenKontext({ profile: profil(o), races: [], heute: HEUTE, aktivitaeten: [], krank: false, terminTage: [], rennserien: [], ...extra });
const tag = (i, title, sessionTyp, mehr = {}) => ({ date: plus(HEUTE, i), title, detail: "", sessionTyp, durationMin: 50, ...mehr });
const woche = (mitSteigerungen) => [
  tag(0, "Lockerer Lauf", "z1z2"),
  tag(1, "Schwelle 3×10 Min", "schwelle", { arbeitMin: 30 }),
  tag(2, mitSteigerungen ? "Lockerer Lauf mit 6 Steigerungen am Ende" : "Lockerer Lauf", "z1z2"),
  tag(3, "Ruhetag", "ruhe", { durationMin: 0 }),
  tag(4, "VO2max 5×4 Min", "hit", { arbeitMin: 20 }),
  tag(5, "Kraft", "kraft", { durationMin: 40 }),
  tag(6, "Langer Lauf", "z1z2", { durationMin: 100 }),
];

test("Auf /plan: eine ganze Woche ohne Antritt und Sprint ist ein Hinweis — ausser krank", () => {
  const k = kontext();
  const ohne = pruefePlan(woche(false), OHNE_HISTORIE, k.kontext).filter((b) => /Antritt und Sprint/.test(b.text));
  assert.equal(ohne.length, 1);
  assert.equal(ohne[0].stufe, "hinweis");
  assert.match(ohne[0].athletenText, /^In der Woche ab Mo 23\.11\. steht keine Einheit mit Steigerungen oder kurzen Sprints\./);
  assert.deepEqual(pruefePlan(woche(true), OHNE_HISTORIE, k.kontext).filter((b) => /Antritt und Sprint/.test(b.text)), []);
  const krank = kontext({}, { krank: true });
  assert.deepEqual(pruefePlan(woche(false), OHNE_HISTORIE, krank.kontext).filter((b) => /Antritt und Sprint/.test(b.text)), []);
  assert.equal(kontext({ sport: "hyrox" }).kontext.familien, null);
});

test("Je Kalenderwoche, was die Familien verlangen: Wechsel, Block, Steigerungen", () => {
  const k = kontext();
  const w = k.kontext.familien.wochen(HEUTE, plus(HEUTE, 13));
  assert.deepEqual(w.map((x) => x.montag), [HEUTE, plus(HEUTE, 7)]);
  assert.deepEqual(w.map((x) => x.durability), ["voll", null]);
  assert.deepEqual(w.map((x) => x.zweiter), [null, null], "ohne Saisonziel kein Wechsel");
  assert.ok(w.every((x) => x.antritt));
  // Die Woche ab Mo 30.11. ist die Test- und Entlastungswoche des Zyklus: dort verlangen die
  // Familien keinen Reiz und keinen Block, die Steigerungen bleiben.
  const testwoche = kontext({}, { races: [{ id: "r", name: "Stadtlauf", date: plus(HEUTE, 35), priority: "A", kind: "wettkampf", sport: "laufsport" }] }).kontext.familien.wochen(HEUTE, plus(HEUTE, 13));
  assert.deepEqual(testwoche.map((x) => [x.zweiter, x.durability, x.antritt]), [["vo2max", "voll", true], [null, null, true]]);
  // Zwei gewoehnliche Wochen in der spezifischen Vorbereitung: VO2max, dann wettkampfspezifisch.
  const ab = "2026-12-07";
  const races = [{ id: "r", name: "Stadtlauf", date: plus(ab, 35), priority: "A", kind: "wettkampf", sport: "laufsport" }];
  const mitRennen = kontext({}, { races, heute: ab }).kontext.familien.wochen(ab, plus(ab, 13));
  assert.deepEqual(mitRennen.map((x) => x.zweiter), ["vo2max", "spezifisch"]);
  assert.deepEqual(mitRennen.map((x) => x.durability), ["voll", null]);
  const masters = kontext({ birthYear: 1975 }).kontext.familien.wochen(HEUTE, plus(HEUTE, 6));
  assert.equal(masters[0].durability, "knapp");
  assert.equal(kontext({ weeklyGoalHours: 5 }).kontext.familien.wochen(HEUTE, plus(HEUTE, 6))[0].durability, null);
});

test("Ein Block knapp unter der Schwelle in einer lockeren Einheit passt ins Sub-Schwellen-Band", () => {
  const b = zielbaenderAus({ ftpWatts: 270 });
  const z = (detail) => ({ date: HEUTE, title: "Lange Ausfahrt", detail, sessionTyp: "z1z2" });
  assert.deepEqual(zielwertBefunde([z("Grundlage 150-190 W, in der zweiten Hälfte 20 Min Sub-Schwelle bei 245 W")], b, { ab: HEUTE, hauptFamilie: "rad" }), []);
  assert.equal(zielwertBefunde([z("Grundlage 150-190 W, in der zweiten Hälfte 20 Min bei 245 W")], b, { ab: HEUTE, hauptFamilie: "rad" }).length, 1, "ohne das Wort bleibt es eine lockere Einheit");
  assert.equal(zielwertBefunde([z("20 Min Sub-Schwelle bei 275 W")], b, { ab: HEUTE, hauptFamilie: "rad" }).length, 1, "die Schwelle selbst ist kein Sub-Schwellen-Block");
});

test("Verdrahtung: Kontext, Neuaufbau, Pruefung", () => {
  const coach = lies("../lib/coach.ts");
  assert.match(coach, /schwellenFormatText\(schwellenFormat\(profile\.memberSince, today, zyklusLevel, profile\.sport\)\)/);
  assert.match(coach, /compact \? "" : familienBlock\(\{ heute: today, sport: profile\.sport, level: zyklusLevel, saison, ohneUeberSchwelle: fundament\.steuerung\.ohneUeberSchwelle, radZuerst \}\)/);
  assert.match(lies("../lib/plan.ts"), /if \(familien\) wochenAuftrag \+= familienAuftrag\(familien\.wochen\(fenster\.von, fenster\.bis\)\);/);
  assert.match(lies("../lib/planSanity.ts"), /befunde\.push\(\.\.\.pruefeFamilien\(plan, ctx, bilanzen\)\);/);
});
