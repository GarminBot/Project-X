// Was die Fundamentphase und die Mindestdosis in der PLANUNG bewirken — der eine
// Pruef-Kontext (lib/planPruefKontext.ts), der Wochenvertrag, die Befunde, die
// Level-Regel und die Regeln des Werkzeugs (lib/fundament.ts fundamentAenderung).
// Fynns Trainingsdokument vom 11.11.2026, 11.4 und 4.2 Punkt 4.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { baueWochenKontext } from "../lib/planPruefKontext.ts";
import { wochenBilanzen } from "../lib/wochenvertrag.ts";
import { pruefePlan } from "../lib/planSanity.ts";
import { schlageLevelVor } from "../lib/levelRule.ts";
import { levelSatz } from "../lib/einrichten.ts";
import { fundamentAenderung, fundamentNachLevelwechsel, fundamentAuftrag, fundamentSteuerungAus, neuePauseAus } from "../lib/fundament.ts";
import { injuryKriterien, mskFlagAus } from "../lib/injuryKriterien.ts";
import { shiftIsoDate, wochenMontag } from "../lib/time.ts";

/** Die Trainingsrealitaet ohne Verlauf — die Befunde dieser Tests brauchen keinen. */
const OHNE_HISTORIE = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };

const HEUTE = "2026-11-11"; // Mittwoch
const MONTAG = wochenMontag(HEUTE);
const vor = (n) => shiftIsoDate(HEUTE, -n);
const tag = (n) => shiftIsoDate(MONTAG, n);

const profil = (extra = {}) => ({
  sport: "laufsport",
  level: "amateur",
  memberSince: new Date("2026-05-01T10:00:00Z"),
  birthYear: 1990,
  weeklyGoalHours: 8,
  trainingSkeleton: null,
  fundament: null,
  setupCompletedAt: new Date("2026-05-01T10:00:00Z"),
  ...extra,
});
const kontext = (p, extra = {}) =>
  baueWochenKontext({ profile: profil(p), races: [], heute: HEUTE, aktivitaeten: [], krank: false, terminTage: [], ...extra });
const wiedereinstieg = (beginn) => ({ art: "wiedereinstieg", beginn, quelle: "athlet", pauseWochen: 30 });

test("Pruef-Kontext: waehrend des langen Wiedereinstiegs genau EINE Schwelleneinheit je Woche, vorher keine Intensitaet", () => {
  // Seit 20 Tagen: die zwei Wochen ohne Intensitaet sind vorbei.
  const k = kontext({ fundament: wiedereinstieg(vor(20)) });
  assert.deepEqual(k.soll(tag(7), tag(13)).qualitaet, { min: 1, max: 1 });
  assert.equal(k.fundament.zyklusLevel, "einsteiger");
  assert.deepEqual(k.kontext.fundament, { art: "wiedereinstieg", ohneUeberSchwelle: true, ohneIntensitaetBis: null });
  // Seit 5 Tagen: die laufende Woche ist eine Ausnahme fuer die Qualitaet (11.3), die Kraft nicht.
  const jung = kontext({ fundament: wiedereinstieg(vor(5)) });
  assert.equal(jung.kontext.fundament.ohneIntensitaetBis, shiftIsoDate(vor(5), 13), "die Pruefung kennt die zwei Wochen ohne Intensitaet");
  const a = jung.ausnahmen.find((x) => x.art === "wiedereinstieg");
  assert.equal(a.bis, shiftIsoDate(vor(5), 13));
  assert.deepEqual(a.gilt, ["qualitaet"]);
  // Die ersten drei Wochen: Kraft als anatomische Anpassung (leichte Lasten).
  assert.equal(jung.kontext.kraftphase, "anatomisch");
  // Ohne Phase: das Fenster der Sportart — fuer Laufen seit dem 16.11.2026 der Mindestkatalog (8 h: 2 bis 3).
  const ohne = kontext({});
  assert.equal(ohne.fundament.laeuft, false);
  assert.equal(ohne.kontext.fundament, null);
  assert.deepEqual(ohne.soll(tag(7), tag(13)).qualitaet, { min: 2, max: 3 });
});

test("Pruef-Kontext: ein Einsteiger hat seine Phase ab der Einrichtung, auch ohne gespeicherten Eintrag", () => {
  const k = kontext({ level: "einsteiger", setupCompletedAt: new Date("2026-10-12T08:00:00Z") });
  assert.deepEqual([k.fundament.laeuft, k.fundament.art, k.fundament.beginn, k.fundament.schwelleJeWoche], [true, "einsteiger", "2026-10-12", null]);
  // Beendet: das Level des Profils (hier schon Amateur) gilt wieder.
  const ende = kontext({ level: "amateur", fundament: { art: "einsteiger", beginn: "2026-05-01", quelle: "einrichtung", ende: { am: vor(3), grund: "kriterien" } } });
  assert.equal(ende.fundament.laeuft, false);
});

test("Wochenvertrag: eine harte Einheit unter der Dosis zaehlt nicht; ohne Zahl (Altbestand) zaehlt sie wie bisher", () => {
  const soll = () => ({ kraft: null, qualitaet: { min: 2, max: 2, vereinbart: true }, ausnahmen: [] });
  const woche = (arbeitDi, arbeitDo) => [
    { date: tag(7), title: "Locker", sessionTyp: "z1z2", durationMin: 45 },
    { date: tag(8), title: "30/15", sessionTyp: "hit", durationMin: 50, arbeitMin: arbeitDi },
    { date: tag(9), title: "Ruhe", sessionTyp: "ruhe", durationMin: 0 },
    { date: tag(10), title: "Schwelle", sessionTyp: "schwelle", durationMin: 60, arbeitMin: arbeitDo },
    { date: tag(11), title: "Locker", sessionTyp: "z1z2", durationMin: 40 },
    { date: tag(12), title: "Lang", sessionTyp: "z1z2", durationMin: 100 },
    { date: tag(13), title: "Ruhe", sessionTyp: "ruhe", durationMin: 0 },
  ];
  const [b] = wochenBilanzen({ zeilen: woche(7, 24), heute: HEUTE, soll });
  assert.deepEqual([b.qualitaet.ist, b.qualitaet.unterDosis], [1, [tag(8)]], "eine 30/15-Serie (7 Min) faerbt, fuellt nicht");
  const [voll] = wochenBilanzen({ zeilen: woche(20, 24), heute: HEUTE, soll });
  assert.deepEqual([voll.qualitaet.ist, voll.qualitaet.unterDosis], [2, []], "drei Serien (20 Min) zaehlen");
  const [alt] = wochenBilanzen({ zeilen: woche(null, null), heute: HEUTE, soll });
  assert.equal(alt.qualitaet.ist, 2, "Zeilen von vor dem 11.11. ohne Zahl zaehlen wie bisher");
  // Die MX-Moto hat keine Dosis (lib/reiz.ts): auch als "hit" mit kleiner Zahl zaehlt sie.
  const moto = woche(7, 24).map((z) => (z.date === tag(8) ? { ...z, title: "Motocross Training Wohlen" } : z));
  const [mx] = wochenBilanzen({ zeilen: moto, heute: HEUTE, soll });
  assert.deepEqual([mx.qualitaet.ist, mx.qualitaet.unterDosis], [2, []], "die Moto zaehlt, wie im Dosis-Befund von /plan");
});

test("Befunde: unter der Dosis eine Warnung in den Worten des Athleten; im Wiedereinstieg ist 'hit' eine Warnung", () => {
  const k = kontext({ fundament: wiedereinstieg(vor(30)) });
  const plan = [
    { date: tag(7), title: "Locker", detail: "45 Min", sessionTyp: "z1z2", durationMin: 45 },
    { date: tag(8), title: "Schwelle kurz", detail: "2x5", sessionTyp: "schwelle", durationMin: 50, arbeitMin: 10 },
    { date: tag(10), title: "VO2max", detail: "4x4", sessionTyp: "hit", durationMin: 55, arbeitMin: 16 },
  ];
  const befunde = pruefePlan(plan, OHNE_HISTORIE, k.kontext);
  const dosis = befunde.find((b) => /unter der Mindestdosis/.test(b.text));
  assert.ok(dosis, JSON.stringify(befunde.map((b) => b.text)));
  assert.equal(dosis.stufe, "warnung");
  assert.match(dosis.athletenText, /hat 10 Minuten im Zielband\. Damit sie als Reiz zählt, braucht sie mindestens 15 Minuten/);
  const hit = befunde.find((b) => /Fundamentphase \(Wiedereinstieg, R-86\)/.test(b.text));
  assert.ok(hit);
  assert.equal(hit.datum, tag(10));
  assert.doesNotMatch(hit.athletenText, /R-\d|Fundament|hit\b/, "der Athlet liest keine Regelnummer und keinen Fachbegriff");
  // Ohne Phase ist dieselbe hit-Zeile kein Fundament-Befund.
  const ohne = pruefePlan(plan, OHNE_HISTORIE, kontext({}).kontext);
  assert.equal(ohne.some((b) => /Fundamentphase/.test(b.text)), false);
});

test("Doppeltage gehoeren zur Leistungsklasse: die Pruefung liest in der Phase das Level des Profils", () => {
  // 6.2 nennt fuer die Phase Zyklus, Qualitaet und Test, keine Tagesstruktur. Neuaufbau,
  // Nachtlauf und Edit-Werkzeug pruefen die Doppeltage mit dem Level des Profils, und
  // /plan muss dasselbe sehen (Befund 11.11.2026: dort galt das Einsteiger-Level).
  const skelett = {
    eintraege: [
      { tag: "Di", slot: "am", rolle: "grundlage", sport: "laufsport" },
      { tag: "Di", slot: "pm", rolle: "athletik" },
    ],
    gesetztAm: "2026-06-01T08:00:00.000Z",
    quelle: "chat",
  };
  const k = kontext({ fundament: wiedereinstieg(vor(30)), trainingSkeleton: skelett });
  assert.deepEqual([k.kontext.varianten.level, k.kontext.leistungsLevel], ["einsteiger", "amateur"]);
  const plan = [{ date: tag(8), title: "Lockerer Lauf", detail: "45 Min", sessionTyp: "z1z2", durationMin: 45 }];
  const paar = pruefePlan(plan, OHNE_HISTORIE, k.kontext).filter((b) => b.vereinbarung && b.datum === tag(8));
  assert.equal(paar.length, 1, "das vereinbarte Paar am Dienstag fehlt — wie im Neuaufbau");
  // Ein echter Einsteiger hat kein Paar (8.4): dort ist dieselbe Woche in Ordnung.
  const neuling = kontext({ level: "einsteiger", trainingSkeleton: skelett, setupCompletedAt: new Date("2026-10-12T08:00:00Z") });
  assert.equal(pruefePlan(plan, OHNE_HISTORIE, neuling.kontext).some((b) => b.vereinbarung && b.datum === tag(8)), false);
});

test("Level-Regel: wenig Training heute bei Trainingsjahren ist ein Wiedereinstieg, kein Einsteiger", () => {
  // Der gemessene Fall: zwoelf Trainingsjahre, gerade unter zwei Einheiten pro Woche.
  const w = schlageLevelVor({ jahre: 12, einheitenProWoche: 1, longestKm: 10 });
  assert.deepEqual([w.level, w.wiedereinstieg], ["amateur", true]);
  assert.match(w.begruendung, /Wiedereinstieg, kein Neuanfang/);
  // Eine genannte lange Pause: Amateur mit Fundamentphase.
  const p = schlageLevelVor({ jahre: 3, einheitenProWoche: 3, longestKm: 10, pauseWochen: 16 });
  assert.deepEqual([p.level, p.wiedereinstieg], ["amateur", true]);
  assert.match(levelSatz(p.level, { jahre: 3, pauseWochen: 16 }), /Nach der Pause beginnst du mit einer Fundamentphase/);
  // Ohne Trainingsjahre bleibt es der Einsteiger.
  assert.equal(schlageLevelVor({ jahre: 0, einheitenProWoche: 1 }).level, "einsteiger");
  assert.equal(schlageLevelVor({ jahre: null, einheitenProWoche: 1 }).level, "einsteiger");
  // Viel Training, keine Pause: Amateur ohne Wiedereinstieg.
  assert.equal(schlageLevelVor({ jahre: 5, einheitenProWoche: 4, longestKm: 15 }).wiedereinstieg, undefined);
  // Die eigene Einordnung gilt weiter.
  assert.equal(schlageLevelVor({ jahre: 12, einheitenProWoche: 1, selbstEingestuft: "einsteiger" }).level, "einsteiger");
});

test("Werkzeug-Regeln: beginnen ab 12 Wochen, verlaengern nur mit Grund UND Datum, beenden mit Grund", () => {
  const basis = { eintrag: null, level: "amateur", setupAm: "2026-05-01", heute: HEUTE };
  assert.equal(fundamentAenderung({ ...basis, eingabe: { aktion: "beginnen", pauseWochen: 8 } }).ok, false);
  const b = fundamentAenderung({ ...basis, eingabe: { aktion: "beginnen", pauseWochen: 20 } });
  assert.deepEqual(b.eintrag, { art: "wiedereinstieg", beginn: HEUTE, quelle: "athlet", pauseWochen: 20 });
  assert.equal(fundamentAenderung({ ...basis, level: "einsteiger", eingabe: { aktion: "beginnen", pauseWochen: 20 } }).ok, false, "ein Neuling hat keinen Wiedereinstieg");
  const laeuft = { ...basis, eintrag: wiedereinstieg(vor(60)) };
  assert.equal(fundamentAenderung({ ...laeuft, eingabe: { aktion: "beginnen", pauseWochen: 20 } }).ok, false, "laeuft schon");

  // Verlaengern: ohne Datum, ohne Grund, zu lang — alles abgelehnt. Keine stille Verlaengerung.
  assert.equal(fundamentAenderung({ ...laeuft, eingabe: { aktion: "verlaengern", grund: "Knie" } }).ok, false);
  assert.equal(fundamentAenderung({ ...laeuft, eingabe: { aktion: "verlaengern", bis: shiftIsoDate(HEUTE, 20) } }).ok, false);
  assert.equal(fundamentAenderung({ ...laeuft, eingabe: { aktion: "verlaengern", bis: shiftIsoDate(HEUTE, 85), grund: "Knie" } }).ok, false);
  const v = fundamentAenderung({ ...laeuft, eingabe: { aktion: "verlaengern", bis: shiftIsoDate(HEUTE, 84), grund: "Knie, Physio" } });
  assert.deepEqual(v.eintrag.verlaengerungen, [{ am: HEUTE, bis: shiftIsoDate(HEUTE, 84), grund: "Knie, Physio" }]);
  // Ein Neuling darf bis zum 12-Monats-Punkt verlaengern ("laeuft planmaessig").
  const neuling = { eintrag: null, level: "einsteiger", setupAm: vor(26 * 7), heute: HEUTE };
  const nv = fundamentAenderung({ ...neuling, eingabe: { aktion: "verlaengern", bis: shiftIsoDate(vor(26 * 7), 52 * 7 - 1), grund: "laeuft planmaessig" } });
  assert.equal(nv.ok, true, nv.text);
  assert.equal(nv.eintrag.art, "einsteiger", "der abgeleitete Eintrag wird mit der Verlaengerung gespeichert");

  // Beenden: mit Grund; beim Einsteiger wird das Level Amateur.
  assert.equal(fundamentAenderung({ ...laeuft, eingabe: { aktion: "beenden" } }).ok, false);
  const e = fundamentAenderung({ ...neuling, eingabe: { aktion: "beenden", grund: "fuehlt sich sicher" } });
  assert.deepEqual([e.eintrag.ende.grund, e.level], ["athlet", "amateur"]);
});

test("keinePause: sein Widerspruch gilt schon vor der Phase, beendet eine laufende und laesst die des Neulings stehen", () => {
  const basis = { level: "amateur", setupAm: vor(30), heute: HEUTE };
  const tage = [vor(170), vor(110), vor(2), vor(1)];
  const worte = { aktion: "keinePause", grund: "dreimal pro Woche gelaufen, ohne Uhr" };
  assert.ok(neuePauseAus({ ...basis, eintrag: null, trainingsTage: tage }), "in den Daten steht eine lange Pause");
  assert.equal(fundamentAenderung({ ...basis, eintrag: null, eingabe: { aktion: "keinePause" } }).ok, false, "nur mit seinen Worten");

  const { eintrag } = fundamentAenderung({ ...basis, eintrag: null, eingabe: worte });
  assert.equal(neuePauseAus({ ...basis, eintrag, trainingsTage: tage }), null);
  assert.equal(fundamentSteuerungAus({ ...basis, eintrag }).laeuft, false);
  // Die erste Aufzeichnung kommt erst drei Tage nach seiner Aussage: dieselbe Luecke, keine neue Pause.
  const dann = shiftIsoDate(HEUTE, 3);
  assert.equal(neuePauseAus({ ...basis, heute: dann, eintrag, trainingsTage: [vor(170), vor(110), dann] }), null);
  // Eine lange Pause NACH seiner Aussage zaehlt wieder.
  const spaeter = shiftIsoDate(HEUTE, 100);
  assert.deepEqual(neuePauseAus({ ...basis, heute: spaeter, eintrag, trainingsTage: [...tage, spaeter] }), { beginn: spaeter, pauseWochen: 14 });

  const laufend = { ...wiedereinstieg(vor(5)), quelle: "daten" };
  const e = fundamentAenderung({ ...basis, eintrag: laufend, eingabe: worte });
  assert.deepEqual(e.eintrag, { ...laufend, ohnePauseBis: HEUTE, ende: { am: HEUTE, grund: "athlet" } });
  assert.match(e.text, /die Fundamentphase ist beendet/);

  const neuling = { eintrag: null, level: "einsteiger", setupAm: vor(40), heute: HEUTE };
  const n = fundamentAenderung({ ...neuling, eingabe: worte });
  assert.equal(n.eintrag.ohnePauseBis, HEUTE);
  assert.equal(n.level, undefined, "er bleibt Einsteiger");
  assert.equal(fundamentSteuerungAus({ ...neuling, eintrag: n.eintrag }).laeuft, true, "seine Phase haengt nicht an einer Pause");
  // Auch ein Wechsel des Levels vergisst seine Aussage nicht.
  assert.equal(fundamentNachLevelwechsel({ eintrag, alt: "amateur", neu: "einsteiger", setupAm: null, heute: HEUTE }).ohnePauseBis, HEUTE);
});

test("Levelwechsel traegt die Phase: auf Einsteiger beginnt sie HEUTE, weg davon endet sie", () => {
  assert.deepEqual(fundamentNachLevelwechsel({ eintrag: null, alt: "amateur", neu: "einsteiger", setupAm: "2026-05-01", heute: HEUTE }), {
    art: "einsteiger",
    beginn: HEUTE,
    quelle: "athlet",
  });
  const ende = fundamentNachLevelwechsel({ eintrag: null, alt: "einsteiger", neu: "amateur", setupAm: "2026-10-12", heute: HEUTE });
  assert.deepEqual(ende, { art: "einsteiger", beginn: "2026-10-12", quelle: "einrichtung", ende: { am: HEUTE, grund: "level" } });
  assert.equal(fundamentNachLevelwechsel({ eintrag: null, alt: "amateur", neu: "elite", setupAm: null, heute: HEUTE }), null);
  // Ein Wiedereinstieg bleibt beim Wechsel Amateur -> Elite unberuehrt.
  assert.equal(fundamentNachLevelwechsel({ eintrag: wiedereinstieg(vor(10)), alt: "amateur", neu: "elite", setupAm: null, heute: HEUTE }), null);
});

test("der Auftrag an den Neuaufbau nennt, was gilt — und nichts, wenn keine Phase laeuft", () => {
  const s = fundamentSteuerungAus({ eintrag: wiedereinstieg(vor(5)), level: "amateur", setupAm: null, heute: HEUTE });
  const a = fundamentAuftrag(s);
  assert.match(a, /## Fundamentphase — gilt fuer diese Planung/);
  // Beginn Fr 06.11., die 14 Tage ohne Intensitaet enden am Do 19.11.
  assert.match(a, /Bis Do 19\.11\. keine Intensitaet/);
  assert.match(a, /GENAU EINE Schwelleneinheit je Kalenderwoche \(sessionTyp "schwelle", arbeitMin mindestens 15\)/);
  assert.match(a, /kein sessionTyp "hit"/);
  assert.match(fundamentAuftrag(fundamentSteuerungAus({ eintrag: null, level: "einsteiger", setupAm: vor(30), heute: HEUTE })), /Einsteiger-Formen von Anfang an/);
  assert.equal(fundamentAuftrag(fundamentSteuerungAus({ eintrag: null, level: "amateur", setupAm: null, heute: HEUTE })), "");
  // Verdrahtet in den Neuaufbau (seit dem 12.11.2026 auch die Wochenplanung — der
  // Nachtlauf, der es neben seiner Wochenbilanz las, ist weg), aus DERSELBEN Steuerung
  // wie Pruefung und Netz (baueWochenKontext), mit dem Wochenvertrag am Ende.
  const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  assert.match(lies("../lib/plan.ts"), /\}\) \+\s*fundamentAuftrag\(wochenKontext\.fundament\)(?:;| \+)/);
  assert.equal(existsSync(new URL("../lib/planRoll.ts", import.meta.url)), false, "der rollende Tageslauf ist zurueck");
});

test("die Kriterien des Verletzungs-Flags sind EINE Regel fuer Coach und Fundamentphase", () => {
  const k = injuryKriterien({ acwr: 1.6, tsbSeries: [0, -1, -2, -3, -4, -5], wochenSprungPct: 12 });
  assert.deepEqual([k.volumeJump, k.tsbLongNegative, k.acwrHigh, k.anzahl], [true, true, true, 3]);
  assert.equal(mskFlagAus(k), true);
  assert.equal(mskFlagAus(injuryKriterien({ acwr: 1.6, tsbSeries: [0, -1, -2, -3, -4, -5], wochenSprungPct: 5 })), false, "ohne Volumensprung kein muskuloskelettales Muster");
  assert.equal(mskFlagAus(injuryKriterien({ acwr: 1.0, tsbSeries: [], wochenSprungPct: 15 })), false, "der Sprung allein ist kein Flag");
  // detectOverload liest dieselbe Funktion — keine zweite Fassung der drei Kriterien.
  const overload = readFileSync(new URL("../lib/overload.ts", import.meta.url), "utf8");
  assert.match(overload, /const kriterien = injuryKriterien\(/);
  assert.doesNotMatch(overload, /tail\.every\(\(v, i\) => i === 0/);
});

test("Verdrahtung: das Werkzeug, die Einrichtung und die proaktive Runde", () => {
  const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const werkzeug = lies("../lib/settingsTool.ts");
  assert.match(werkzeug, /fundamentAenderung\(\{ eintrag: profil\.fundament/);
  assert.match(werkzeug, /fundamentNachLevelwechsel\(/);
  assert.match(werkzeug, /"trainingSkeleton",\n  "fundament",\n\] as const;/, "die Phase ist planungsrelevant");
  // Eine ungefragte Nachricht hat das Einstellungs-Werkzeug nicht — sie kann die Phase nie aendern.
  assert.match(lies("../lib/proaktivRunde.ts"), /export const PROAKTIV_WERKZEUGE: Anthropic\.Tool\[\] = \[PLAN_EDIT_TOOL, SCHEDULE_TOOL\];/);
  // Die Einrichtung fragt nach der Pause; patchProfil schreibt sie als Eintrag.
  const actions = lies("../lib/actions.ts");
  assert.match(actions, /case "wiedereinstiegPauseWochen": \{/);
  assert.match(actions, /quelle: "einrichtung", pauseWochen: Math\.round\(w\)/);
  // Die Level-Regel laeuft im Browser: sie darf lib/fundament.ts nicht laden.
  assert.doesNotMatch(lies("../lib/levelRule.ts"), /from "\.\/fundament"/);
  assert.doesNotMatch(lies("../lib/einrichten.ts"), /from "\.\/fundament"/);
  // Der Beginn der Phase mit dem Zuercher Tag, wie Planpflege, Kontext und Plan rechnen
  // (Pruefer-Befund 11.11.2026: oestlich von Zuerich "begann" sie erst einen Tag spaeter).
  assert.match(werkzeug, /const heute = todayIsoZurich\(\);\n\s*const levelNeu = patch\.level/);
  assert.match(actions, /setupAm: zurichDayKey\(alt\.setupCompletedAt\),\n[\s\S]{0,260}?heute: todayIsoZurich\(\),/);
  assert.match(actions, /const heute = todayIsoZurich\(\);\n\s*if \(w >= FUNDAMENT_PAUSE_WOCHEN\)/);
});

test("in den ersten zwei Wochen des Wiedereinstiegs ist auch eine Schwelle ein Befund — danach nur, was darueber liegt", () => {
  const k = kontext({ fundament: wiedereinstieg(vor(5)) });
  const bis = shiftIsoDate(vor(5), 13);
  const plan = [
    { date: tag(8), title: "Schwellenlauf", detail: "3x8 Min", sessionTyp: "schwelle", durationMin: 55, arbeitMin: 24 },
    { date: shiftIsoDate(bis, 1), title: "Schwellenlauf", detail: "3x8 Min", sessionTyp: "schwelle", durationMin: 55, arbeitMin: 24 },
  ];
  assert.ok(tag(8) <= bis, "der erste Tag liegt in den zwei Wochen");
  const befunde = pruefePlan(plan, OHNE_HISTORIE, k.kontext).filter((b) => /ersten zwei Wochen/.test(b.text));
  assert.deepEqual(befunde.map((b) => b.datum), [tag(8)]);
  assert.equal(befunde[0].stufe, "warnung");
  assert.match(befunde[0].athletenText, /In den ersten zwei Wochen deines Wiedereinstiegs ist noch nichts Hartes vorgesehen/);
  assert.doesNotMatch(befunde[0].athletenText, /R-\d|Fundament|schwelle\b/);
});

test("der Taper rechnet mit der Leistungsklasse, nicht mit dem Zyklus der Phase — wie der Chat", () => {
  // Ein A-Rennen in zwoelf Tagen: fuer einen Amateur ist die laufende Woche schon Taper
  // (14 Tage), fuer einen Einsteiger noch nicht (7). Der Wiedereinsteiger bleibt Amateur.
  const rennen = { name: "Testlauf", date: shiftIsoDate(HEUTE, 12), endDate: null, priority: "A", kind: "wettkampf" };
  const k = kontext({ fundament: wiedereinstieg(vor(30)) }, { races: [rennen] });
  assert.equal(k.fundament.zyklusLevel, "einsteiger");
  assert.ok(k.ausnahmen.some((a) => a.art === "taper" && a.von === MONTAG), JSON.stringify(k.ausnahmen));
  // Ein echter Einsteiger hat dort noch keinen Taper.
  const neu = kontext({ level: "einsteiger", setupCompletedAt: new Date("2026-10-12T08:00:00Z") }, { races: [rennen] });
  assert.equal(neu.ausnahmen.some((a) => a.art === "taper" && a.von === MONTAG), false);
});
