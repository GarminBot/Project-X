// Zwischen dem 14-Tage-Plan und einem A-Wettkampf in 135 Tagen lag nichts.
//
// Abschnitt 10 sagt im ersten Satz selbst, warum das fehlt: "Der 3:1-Mesozyklus
// definiert *wie* trainiert wird, aber nicht *wann welche Phase im Jahr*
// ueberhaupt greift. Ohne Makrozyklus weiss die Engine nicht, ob gerade
// Grundlagen- oder Wettkampfperiode ist."
//
// Der Nachbarbefund gehoert dazu: computeTaper deckt hoechstens 21 Tage ab, ein
// A-Wettkampf steuerte also 94 % der Zeit ueberhaupt nichts.
//
// ABGELEITET, NICHT GESPEICHERT — kein Feld, keine Migration. Der Grund steht
// in der Projektgeschichte: athlete_profiles.mesocycle_week wurde nirgends
// fortgeschrieben und stand jahrelang fuer JEDEN Athleten auf 1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderSaison, saisonLage } from "../lib/saison.ts";
import { computeTaper, taperFensterTage } from "../lib/framework.ts";

const HEUTE = "2026-08-19";
const SEIT_LANGEM = new Date("2024-01-01T00:00:00Z");

function inTagen(n) {
  const d = new Date(`${HEUTE}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function rennen(name, tage, priority = "A", zusatz = {}) {
  return { id: name, name, date: inTagen(tage), priority, sport: "laufsport", ...zusatz };
}

const lage = (races, zusatz = {}) =>
  saisonLage({ races, sport: "laufsport", level: "amateur", memberSince: SEIT_LANGEM, today: HEUTE, ...zusatz });

test("Saisonphasen", async (t) => {
  await t.test("ohne A-Wettkampf gibt es keine Saison", () => {
    // Alle Phasen aus 10.1 sind relativ zu einem Wettkampf definiert. Ein B-
    // oder C-Termin macht daraus keine Saison.
    assert.equal(lage([]), null);
    assert.equal(lage([rennen("Volkslauf", 30, "C")]), null);
    assert.equal(lage([rennen("Testrennen", 30, "B")]), null);
    assert.equal(renderSaison(null), "", "ohne Saison wird trotzdem etwas gerendert");
  });

  await t.test("ein Trainingslager ist kein Saisonziel", () => {
    assert.equal(lage([rennen("Mallorca", 30, "A", { kind: "trainingslager", endDate: inTagen(37) })]), null);
  });

  await t.test("die Phasen liegen in der Reihenfolge der Tabelle 10.1", () => {
    // Amateur: T=14, P=21, spezifisch bis 63, allgemein bis 147.
    const f = (tage) => lage([rennen("Marathon", tage)]).phase;
    assert.equal(f(200), "vor-saison");
    assert.equal(f(147), "vorbereitung-allgemein");
    assert.equal(f(64), "vorbereitung-allgemein");
    assert.equal(f(63), "vorbereitung-spezifisch");
    assert.equal(f(22), "vorbereitung-spezifisch");
    assert.equal(f(21), "pre-taper");
    assert.equal(f(15), "pre-taper");
    assert.equal(f(14), "taper");
    assert.equal(f(1), "taper");
    assert.equal(f(0), "wettkampftag");
    assert.equal(f(-1), "transition");
    assert.equal(f(-14), "transition");
    assert.equal(f(-15), "uebergang");
  });

  await t.test("nach der Nachbereitung ist die Saison vorbei", () => {
    assert.equal(lage([rennen("Marathon", -50)]), null);
  });

  await t.test("die Taper-Grenze ist DIESELBE wie in computeTaper", () => {
    // Ein Saisonblock, der den Taper einen Tag anders ansetzt als der
    // Taper-Block darunter, waere der naechste Zwei-Wahrheiten-Fall.
    for (const level of ["einsteiger", "amateur", "elite"]) {
      const T = taperFensterTage(level);
      const s = lage([rennen("Marathon", T)], { level });
      assert.equal(s.phase, "taper", `${level}: bei ${T} Tagen kein Taper`);
      assert.notEqual(computeTaper(T, "A", level).phase, "keiner", `${level}: computeTaper sieht keinen Taper`);
      const davor = lage([rennen("Marathon", T + 1)], { level });
      assert.equal(davor.phase, "pre-taper", `${level}: bei ${T + 1} Tagen schon Taper`);
    }
  });

  await t.test("Einsteiger tapern kuerzer, die ganze Kette verschiebt sich mit", () => {
    const f = (tage) => lage([rennen("Marathon", tage)], { level: "einsteiger" }).phase;
    assert.equal(f(7), "taper");
    assert.equal(f(8), "pre-taper");
    assert.equal(f(14), "pre-taper");
    assert.equal(f(15), "vorbereitung-spezifisch");
  });
});

test("Ankerwahl", async (t) => {
  await t.test("ein gerade absolvierter A-Wettkampf bleibt der Anker", () => {
    // Der Fehler des ersten Entwurfs: mit "der naechste kuenftige A-Termin"
    // waere ein Athlet mit zwei Peaks am Tag nach Rennen 1 in
    // "vorbereitung-allgemein" — die Transition fiele ersatzlos aus, und zwar
    // in genau dem Fall, den 10.2 beschreibt.
    const s = lage([rennen("Peak 1", -3), rennen("Peak 2", 100)]);
    assert.equal(s.anker.name, "Peak 1");
    assert.equal(s.phase, "transition");
  });

  await t.test("aber ein naher Taper schlaegt die Transition", () => {
    // Ueberlappungsfall ausdruecklich entschieden: der Aufbau auf den naechsten
    // Peak ist wichtiger als der Abbau vom letzten.
    const s = lage([rennen("Peak 1", -3), rennen("Peak 2", 10)]);
    assert.equal(s.anker.name, "Peak 2");
    assert.equal(s.phase, "taper");
  });

  await t.test("weitere Peaks werden gezaehlt (10.2)", () => {
    const s = lage([rennen("Peak 1", 30), rennen("Peak 2", 120), rennen("Peak 3", 250)]);
    assert.equal(s.anker.name, "Peak 1");
    assert.equal(s.weiterePeaks, 2);
  });

  await t.test("ein mehrtaegiges Turnier kippt am zweiten Tag nicht in die Transition", () => {
    const s = lage([{ id: "t", name: "Turnier", date: inTagen(-1), endDate: inTagen(1), priority: "A", sport: "laufsport" }]);
    assert.equal(s.phase, "wettkampftag");
  });
});

test("Wettkampfperiode", async (t) => {
  await t.test("ein B-/C-Rennen vor dem Anker macht die spezifische Phase zur Wettkampfperiode", () => {
    // Z.746 definiert sie so. Ohne das bekam ein Athlet mit drei C-Rennen
    // "sportartspezifische Intensitaet steigt, Double-Threshold etabliert sich".
    const s = lage([rennen("Marathon", 50), rennen("Testlauf", 20, "C")]);
    assert.equal(s.phase, "wettkampfperiode");
    assert.match(s.inhalt, /Mini-Taper/);
  });

  await t.test("aber nicht mitten in der allgemeinen Vorbereitung", () => {
    // Sonst deklariert ein einzelnes B-Rennen die Grundlagenphase um.
    const s = lage([rennen("Marathon", 120), rennen("Testlauf", 30, "B")]);
    assert.equal(s.phase, "vorbereitung-allgemein");
  });
});

test("Inhalte", async (t) => {
  await t.test("Einsteiger bekommen KEIN 3:1 (R-03)", () => {
    const s = lage([rennen("Marathon", 100)], { level: "einsteiger" });
    assert.ok(!/3:1/.test(s.inhalt), `Einsteiger-Inhalt nennt 3:1: ${s.inhalt}`);
    assert.match(s.inhalt, /lineare Progression/i);
  });

  await t.test("Amateure und Elite ohne Ausdauerkern bekommen es (Hyrox)", () => {
    for (const level of ["amateur", "elite"]) {
      assert.match(lage([rennen("Hyrox", 100, "A", { sport: "hyrox" })], { level, sport: "hyrox" }).inhalt, /3:1/);
    }
  });

  await t.test("Sportarten mit Ausdauerkern planen kontinuierlich: kein 3:1, harte Reize jede Woche (lib/grundmodell.ts)", () => {
    for (const sport of ["laufsport", "triathlon", "ski", "radsport", "mtb"]) {
      for (const tage of [100, 50]) {
        const s = lage([rennen("Ziel", tage, "A", { sport })], { sport });
        assert.ok(!/3:1|Blockzyklus/.test(s.inhalt), `${sport}, ${tage} Tage (${s.phase}): ${s.inhalt}`);
      }
    }
    assert.match(lage([rennen("Marathon", 100)]).inhalt, /Qualitaetsreize jede Woche nach Wochenstunden/);
    assert.match(lage([rennen("Marathon", 50)]).inhalt, /Double-Threshold nur mit sicherer Steuerung/);
  });

  await t.test("MX wird nicht ueber Zonen gesteuert (R-49)", () => {
    // Die Entscheidung faellt in saisonLage, nicht beim Rendern: mxWochenprofil
    // hat vier eigene Guards und bekommt seine Prioritaet von einem ANDEREN
    // Anker — ein MX-Einsteiger haette sonst die Zonen-Inhalte gelesen.
    const s = saisonLage({
      races: [rennen("MX-Lauf", 100)],
      sport: "mx",
      level: "einsteiger",
      memberSince: SEIT_LANGEM,
      today: HEUTE,
    });
    assert.equal(s.inhalt, null, "MX bekommt Zonen-Inhalte");
    assert.equal(s.phase, "vorbereitung-allgemein", "Phase und Countdown bleiben trotzdem");
  });

  await t.test("bei MX ersetzt das Sharpening den Taper", () => {
    const s = saisonLage({
      races: [rennen("MX-Lauf", 100)],
      sport: "mx",
      level: "amateur",
      memberSince: SEIT_LANGEM,
      today: HEUTE,
    });
    assert.equal(s.entlastungAb, inTagen(100 - 14), "der Sharpening-Beginn stimmt nicht");
  });
});

test("Aufbaufenster und Vorlauf", async (t) => {
  await t.test("aufbauWochen rechnet gegen den Taper-Beginn, nicht gegen den Renntag", () => {
    const s = lage([rennen("Marathon", 100)]);
    assert.equal(s.aufbauWochen, Math.floor((100 - 14) / 7));
    assert.equal(s.entlastungAb, inTagen(86));
  });

  await t.test("im Taper gibt es keine Aufbauwochen mehr", () => {
    const s = lage([rennen("Marathon", 5)]);
    assert.equal(s.aufbauWochen, 0);
    assert.equal(s.entlastungAb, null);
  });

  await t.test("kurzer Vorlauf wird benannt, aber die Phase bleibt stehen", () => {
    // Traegt jemand einen A-Wettkampf 30 Tage im Voraus ein — der Normalfall
    // bei einem neuen Konto —, landet er direkt in der spezifischen Phase.
    const neu = new Date(`${HEUTE}T00:00:00Z`);
    neu.setUTCDate(neu.getUTCDate() - 21);
    const s = lage([rennen("Marathon", 30)], { memberSince: neu });
    assert.equal(s.basisUnsicher, true, "der kurze Vorlauf wird nicht bemerkt");
    assert.equal(s.phase, "vorbereitung-spezifisch", "die Phase wurde still verschoben");
  });

  await t.test("ein langjaehriger Athlet bekommt den Hinweis nicht (Regression)", () => {
    assert.equal(lage([rennen("Marathon", 30)]).basisUnsicher, false);
  });
});

test("Rendern", async (t) => {
  await t.test("vor-saison ist eine Zeile mit dem Startdatum", () => {
    const s = lage([rennen("Zuerich Marathon", 200)]);
    const text = renderSaison(s);
    assert.match(text, /## Saisonphase/);
    assert.match(text, /Zuerich Marathon/);
    assert.match(text, /Der strukturierte Aufbau beginnt am 20\d\d-\d\d-\d\d/);
    assert.ok(text.length < 220, `zu lang: ${text.length} Zeichen`);
  });

  await t.test("der Chat bekommt die Inhaltszeile NICHT", () => {
    // Die braucht der Coach beim Planen, nicht bei jeder Nachricht.
    const s = lage([rennen("Marathon", 100)]);
    assert.ok(!renderSaison(s, true).includes("Inhalt dieser Phase"), "die Inhaltszeile geht in den Chat");
    assert.ok(renderSaison(s, false).includes("Inhalt dieser Phase"), "sie fehlt beim Planen");
  });

  await t.test("keine gerechnete Fitness-Zahl", () => {
    // 10.3.2 verlangt woertlich "Du liegst aktuell im Plan" statt einer
    // scheinbar exakten Aussage. Eine Ziel-CTL-Tabelle steht nirgends im
    // Dokument, und sie zu erfinden hiesse, die Volumenplanung mit einer
    // ausgedachten Zahl zu steuern.
    for (const tage of [200, 100, 50, 20, 5, -3]) {
      const s = lage([rennen("Marathon", tage)]);
      if (!s) continue;
      const text = renderSaison(s, false);
      assert.ok(!/CTL/i.test(text), `CTL im Text bei ${tage} Tagen`);
      assert.ok(!/Fitness \d/.test(text), `Fitness-Zahl im Text bei ${tage} Tagen`);
    }
  });

  await t.test("der Block bleibt schlank", () => {
    const s = lage([rennen("Marathon", 100)]);
    assert.ok(renderSaison(s, true).length < 320, `Chat-Block: ${renderSaison(s, true).length} Zeichen`);
  });
});
