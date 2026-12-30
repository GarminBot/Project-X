// Check 7 (R-66/R-68) und Check 8 (R-67) in lib/planSanity.ts, dazu der
// Kontext-Helfer lib/kraftKontext.ts, den alle drei Aufrufer benutzen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { athletenZeile, pruefePlan } from "../lib/planSanity.ts";
import { kraftPruefKontext, kraftLageAus } from "../lib/kraftKontext.ts";
import { KRAFT_SOLL, ausnahme, wochen } from "./wochenHelfer.mjs";

const OHNE_HISTORIE = {
  tage: 0,
  einheiten: 0,
  minutenProWoche: 0,
  laengsteEinheitMin: 0,
  gruppen: [],
  hardware: { radPowermeter: false, laufLeistung: false },
};

// Mo 17.08.2026 bis So 23.08.2026.
const woche = (donnerstag) => [
  { date: "2026-08-17", title: "Grundlage", detail: "", durationMin: 60, sessionTyp: "z1z2" },
  { date: "2026-08-18", title: "Intervalle", detail: "", durationMin: 75, sessionTyp: "hit" },
  { date: "2026-08-19", title: "Grundlage", detail: "", durationMin: 60, sessionTyp: "z1z2" },
  { date: "2026-08-20", ...donnerstag },
  { date: "2026-08-21", title: "Grundlage", detail: "", durationMin: 60, sessionTyp: "z1z2" },
  { date: "2026-08-22", title: "Longrun", detail: "", durationMin: 90, sessionTyp: "z1z2" },
  { date: "2026-08-23", title: "Ruhetag", detail: "", durationMin: 0, sessionTyp: "ruhe" },
];
const RUHE = { title: "Ruhetag", detail: "", durationMin: 0, sessionTyp: "ruhe" };
const KRAFT = { title: "Kraft", detail: "Kniebeuge 3x5, Rumpf", durationMin: 45, sessionTyp: "kraft" };
const KRAFT_NORDIC = { title: "Kraft", detail: "Kniebeuge 3x5, Nordic Hamstring Curls 3x6", durationMin: 45, sessionTyp: "kraft" };
const PLYO = { maxStufe: 3, wechselNachWochen: 2, hinweis: null };

const kraftBefunde = (plan, ctx) => pruefePlan(plan, OHNE_HISTORIE, ctx).filter((b) => b.art === "kraft");

const mitKraft = (extra = {}) => ({ sport: "laufsport", wochen: wochen({ kraft: KRAFT_SOLL, ...extra }) });

test("R-66/R-68: eine AUSGEPLANTE kraftlose Woche ist eine WARNUNG — in der Wettkampfphase mit der Erhaltungsdosis im Text", () => {
  const erhalt = kraftBefunde(woche(RUHE), { ...mitKraft(), kraftphase: "erhalt" });
  assert.equal(erhalt.length, 1);
  assert.equal(erhalt[0].stufe, "warnung");
  assert.match(erhalt[0].text, /Erhaltungsdosis/);
  assert.match(erhalt[0].text, /R-66/);

  // Frueher ein Hinweis auf einer eingeklappten Seite, den kein Pfad las (Audit 10.11.2026, K-2).
  const aufbau = kraftBefunde(woche(RUHE), { ...mitKraft(), kraftphase: "maximalkraft" });
  assert.equal(aufbau.length, 1);
  assert.equal(aufbau[0].stufe, "warnung");
  assert.match(aufbau[0].text, /Kraft nie auf null/);
  assert.equal(aufbau[0].woche, "2026-08-17", "der Befund nennt seine Kalenderwoche (Montag)");
  assert.ok(Array.isArray(aufbau[0].behebbar));
});

test("R-66: Taper, Deload und Wiedereinstieg sind KEINE Kraft-Ausnahme, Krankheit und Lager schon", () => {
  // Der Taper senkt den Umfang, nicht die Einheit — die Ausnahme des Taper hebt nur
  // das Qualitaetsfenster auf (lib/planPruefKontext.ts), nie die Kraft.
  const ohne = (...a) => kraftBefunde(woche(RUHE), { ...mitKraft({ ausnahmen: a }), kraftphase: "erhalt" }).length;
  assert.equal(ohne(ausnahme("taper", "Taper vor dem A-Wettkampf", ["qualitaet"])), 1);
  assert.equal(ohne(ausnahme("deload", "Entlastungswoche", ["qualitaet"])), 1);
  // Kraft IST Teil des Wiedereinstiegs (anatomische Anpassung, 8.5 und 11) — kein Grund, sie zu streichen.
  assert.equal(ohne(ausnahme("wiedereinstieg", "gerechneter Wiedereinstieg", ["qualitaet"])), 1);
  assert.equal(ohne(ausnahme("krank", "Krankheitszeichen")), 0);
  assert.equal(ohne(ausnahme("lager", "Trainingslager")), 0);
});

test("eine angebrochene oder unvollstaendige Woche meldet nur einen HINWEIS — und eine Woche ohne Wissen ueber das Vergangene gar nichts", () => {
  const halb = woche(RUHE).slice(0, 4); // Mo-Do, Fr-So noch nicht geplant
  const b = kraftBefunde(halb, { ...mitKraft(), kraftphase: "maximalkraft" });
  assert.equal(b.length, 1);
  assert.equal(b[0].stufe, "hinweis", "der Nachtlauf holt den Rest der Woche noch");
  // Heute ist Mittwoch: Mo und Di liegen hinter uns. Ohne vergangene Zeilen und ohne
  // Aktivitaeten wuesste niemand, ob die Kraft am Montag stattfand.
  const mittwoch = woche(RUHE).filter((t) => t.date >= "2026-08-19");
  assert.equal(kraftBefunde(mittwoch, { ...mitKraft({ heute: "2026-08-19" }), kraftphase: "maximalkraft" }).length, 0);
  // Mit der aufgezeichneten Kraft vom Dienstag ist die Woche erfuellt.
  assert.equal(
    kraftBefunde(mittwoch, { ...mitKraft({ heute: "2026-08-19", kraftErledigt: new Set(["2026-08-18"]) }), kraftphase: "maximalkraft" }).length,
    0,
  );
  // Die Aufzeichnung allein beweist nicht, dass am Montag und Dienstag keine Kraft war
  // (Kraft ohne Uhr): ohne die vergangenen Planzeilen wird nichts behauptet.
  assert.equal(
    kraftBefunde(mittwoch, { ...mitKraft({ heute: "2026-08-19", kraftErledigt: new Set() }), kraftphase: "maximalkraft" }).length,
    0,
  );
  // Mit den vergangenen Planzeilen (Mo und Di ohne Kraft) ist die Woche beurteilbar: dann fehlt sie.
  const vorwoche = woche(RUHE).filter((t) => t.date < "2026-08-19");
  assert.equal(
    kraftBefunde(mittwoch, { ...mitKraft({ heute: "2026-08-19", vergangenesGeliefert: true }), kraftphase: "maximalkraft", vorwoche }).length,
    1,
  );
  // Stand am Dienstag eine Kraft im Plan, fehlt nichts — auch ohne Aufzeichnung.
  const mitDienstag = vorwoche.map((t) => (t.date === "2026-08-18" ? { ...t, ...KRAFT } : t));
  assert.equal(
    kraftBefunde(mittwoch, { ...mitKraft({ heute: "2026-08-19", vergangenesGeliefert: true }), kraftphase: "maximalkraft", vorwoche: mitDienstag }).length,
    0,
  );
});

test("die Woche zaehlt Montag bis Sonntag, nicht die ersten sieben Plantage", () => {
  // Zwei Wochen: Mo-So ohne Kraft (Do 20.08.), dann die Folgewoche MIT Kraft am Mo 24.08.
  // Ueber die ersten sieben Tage ab Mi 19.08. gerechnet stuende die Kraft vom Montag darin
  // — pro Kalenderwoche fehlt sie in der ersten trotzdem.
  const w1 = woche(RUHE);
  const w2 = [
    { date: "2026-08-24", title: "Kraft", detail: "Kniebeuge", durationMin: 45, sessionTyp: "kraft" },
    ...["25", "26", "27", "28", "29", "30"].map((d) => ({ date: `2026-08-${d}`, title: "Grundlage", detail: "", durationMin: 60, sessionTyp: "z1z2" })),
  ];
  const b = kraftBefunde([...w1, ...w2], { ...mitKraft(), kraftphase: "maximalkraft" });
  assert.deepEqual(b.map((x) => x.woche), ["2026-08-17"]);
});

test("R-66: mit Krafteinheit kein Befund; ohne Sportart im Kontext laeuft der Check nicht", () => {
  assert.equal(kraftBefunde(woche(KRAFT), { sport: "laufsport", kraftphase: "erhalt" }).length, 0);
  // Ohne ctx.sport: Regression fuer alle bestehenden Aufrufer, die ihn nicht setzen.
  assert.equal(kraftBefunde(woche(RUHE), { kraftphase: "erhalt" }).length, 0);
  // Ohne Wochenvertrag im Kontext zaehlt niemand Einheiten je Woche, auch bei Fitness nicht.
  assert.equal(kraftBefunde(woche(RUHE), { sport: "fitness", kraftphase: "erhalt" }).length, 0);
});

test("R-68: Sprint/Pivot-Sportart ohne Nordic Hamstring im Kraft-Slot ist ein Hinweis", () => {
  const ohne = kraftBefunde(woche(KRAFT), { sport: "fussball", kraftphase: "maximalkraft" });
  assert.equal(ohne.length, 1);
  assert.equal(ohne[0].stufe, "hinweis");
  assert.match(ohne[0].text, /Nordic Hamstring/);
  assert.match(ohne[0].text, /R-68/);
  assert.equal(kraftBefunde(woche(KRAFT_NORDIC), { sport: "fussball", kraftphase: "maximalkraft" }).length, 0);
  // Laufen ist kein Sprint/Pivot-Sport: Kraft ohne Nordic ist dort in Ordnung.
  assert.equal(kraftBefunde(woche(KRAFT), { sport: "laufsport", kraftphase: "maximalkraft" }).length, 0);
});

test("R-67: Plyo-Stufe ueber dem Rahmen und Kontakte ueber der Stufe sind Warnungen", () => {
  const plan = woche({ title: "Plyometrie", detail: "Stufe 3, 60 Bodenkontakte", durationMin: 15, sessionTyp: "kraft" });
  const einsteiger = kraftBefunde(plan, { sport: "laufsport", kraftphase: "anatomisch", plyo: { ...PLYO, maxStufe: 2, hinweis: "Einsteiger: nur Stufe 1-2 (8.6)." } });
  assert.equal(einsteiger.length, 1);
  assert.equal(einsteiger[0].stufe, "warnung");
  assert.match(einsteiger[0].text, /Stufe 3.*hoechstens Stufe 2/);

  const zuViel = woche({ title: "Reaktivkraft", detail: "Stufe 2, 80 Bodenkontakte", durationMin: 15, sessionTyp: "kraft" });
  const b = kraftBefunde(zuViel, { sport: "laufsport", kraftphase: "anatomisch", plyo: PLYO });
  assert.equal(b.length, 1);
  assert.match(b[0].text, /80 Bodenkontakte auf Stufe 2.*hoechstens 60/);

  // Innerhalb der Stufe: nichts. Ohne Plyo-Rahmen im Kontext: nichts (Regression).
  const ok = woche({ title: "Reaktivkraft", detail: "Stufe 2, 50 Bodenkontakte", durationMin: 15, sessionTyp: "kraft" });
  assert.equal(kraftBefunde(ok, { sport: "laufsport", kraftphase: "anatomisch", plyo: PLYO }).length, 0);
  assert.equal(kraftBefunde(zuViel, { sport: "laufsport", kraftphase: "anatomisch" }).length, 0);
});

test("R-67: Plyometrie ans Ende einer harten Einheit ist ein Hinweis", () => {
  const plan = woche({ title: "Intervalle + Plyo", detail: "6x800m, am Ende Stufe 2, 40 Bodenkontakte", durationMin: 70, sessionTyp: "hit" });
  // Die Woche traegt daneben keine Krafteinheit — Check 7 meldet das eigens;
  // hier zaehlt nur der Plyo-Befund.
  const b = kraftBefunde(plan, { sport: "laufsport", kraftphase: "maximalkraft", plyo: PLYO }).filter((x) => /FRISCH/.test(x.text));
  assert.equal(b.length, 1);
  assert.equal(b[0].stufe, "hinweis");
});

test("kraftPruefKontext: A-Wettkampf in 10 Tagen heisst Erhalt, ohne Wettkampf nach 20 Wochen Maximalkraft", () => {
  const heute = "2026-09-14";
  const seit = new Date("2026-04-27T00:00:00Z"); // 20 Wochen
  const rennen = [{ id: "r", name: "Lauf", date: "2026-09-24", priority: "A", sport: "laufsport" }];
  const kurz = kraftPruefKontext({ sport: "laufsport", level: "amateur", memberSince: seit, birthYear: 1990, races: rennen, today: heute });
  assert.equal(kurz.kraftphase, "erhalt");
  assert.equal(kurz.sport, "laufsport");
  assert.equal(kurz.plyo.maxStufe, 3);

  const frei = kraftPruefKontext({ sport: "laufsport", level: "amateur", memberSince: seit, birthYear: 1990, races: [], today: heute });
  assert.equal(frei.kraftphase, "maximalkraft");

  // C-Rennen loest keine Erhaltungsdosis aus.
  const c = kraftLageAus({ level: "amateur", memberSince: seit, races: [{ ...rennen[0], priority: "C" }], today: heute });
  assert.equal(c.phase, "maximalkraft");

  // Einsteiger: Plyo hoechstens Stufe 2; Masters: langsamere Progression.
  const e = kraftPruefKontext({ sport: "fussball", level: "einsteiger", memberSince: seit, birthYear: 1970, races: [], today: heute });
  assert.equal(e.plyo.maxStufe, 2);
  assert.equal(e.plyo.wechselNachWochen, 4);
});

test("die Kraft-Warnung traegt ihren Text fuer /plan mit — in den Worten des Athleten, und die Seite zeigt genau den", async () => {
  // Der Befund fuers Modell ist ASCII mit Regelnummern. Auf /plan stand er umgeschrieben ("naechste",
  // "Erhaltungsdosis"), weil die Seite ihn nur durch den Verweis-Filter schickte (Pruefer-Befund 11.11.2026).
  const [b] = kraftBefunde(woche(RUHE), { ...mitKraft(), kraftphase: "maximalkraft" });
  assert.match(b.athletenText, /^In der Woche ab Mo 17\.08\. steht keine Krafteinheit im Plan\./);
  assert.match(b.athletenText, /hält die Kraft und schützt vor Verletzungen/);
  assert.doesNotMatch(b.athletenText, /R-\d|Abschnitt|\b\d+\.\d+\b(?!\.)|ae|oe|ue|ß|Erhaltungsdosis/);
  const { readFileSync } = await import("node:fs");
  const seite = readFileSync(new URL("../app/plan/page.tsx", import.meta.url), "utf8");
  // Seit dem 14.11.2026 entscheidet athletenZeile (lib/planSanity.ts), was auf die Seite kommt:
  // der Athletentext gilt immer, ein Pruefhinweis an den Coach nie (tests/planBefundAnzeige.test.mjs).
  assert.equal(athletenZeile(b), b.athletenText);
  assert.match(seite, /const text = athletenZeile\(b\);/);
  // Offen stehen die Kraft-Warnung UND eine vereinbarte Wochenzahl, die der Plan nicht haelt —
  // seit dem 17.11.2026 auch der fehlende lange Lauf (tests/langerLauf.test.mjs).
  assert.match(
    seite,
    /\(b\) => b\.woche != null && b\.stufe === "warnung" && \(b\.art === "kraft" \|\| b\.wochenregel === "qualitaet" \|\| b\.wochenregel === "vo2max" \|\| b\.wochenregel === "sport"(?: \|\| b\.wochenregel === "langerLauf")?\)/,
  );
  // Der Satz zur Erhaltungseinheit gehoert nur zur Kraft.
  assert.match(seite, /\{g\[0\]\.art === "kraft"\s+\? " Sag dem Coach im Chat, an welchem Tag sie passt/);
  // Je Art ein Hinweis: die naechste Woche im Wortlaut (in den Worten des Athleten), weitere als Zahl.
  assert.match(seite, /\{g\[0\]\.athletenText \?\? ohneDokumentVerweise\(g\[0\]\.text, \{ nackteAbschnitte: true \}\)\}/);
  assert.match(seite, /Dasselbe gilt für \$\{g\.length === 2 \? "eine weitere Woche"/);
});
