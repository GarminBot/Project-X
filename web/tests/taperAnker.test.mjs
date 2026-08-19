// Ein Testrennen kurz vor dem A-Wettkampf verdeckte den A-Taper.
//
// Jede Taper-Rechnung hing an nextRace(), also am CHRONOLOGISCH naechsten
// Termin. Liegt ein Formtest in 3 Tagen und der Marathon in 12, lieferte
// computeTaper(3, "C") "kein gezielter Taper" — und der A-Taper wurde NIE
// gerechnet. Fuer einen Laeufer mit Tune-up-Rennen vor dem Saisonziel ist das
// keine Ausnahme, sondern die uebliche Planung.
//
// Die Folge reichte weiter als der Text: in lib/coach.ts speist dieselbe Phase
// ueber `zyklusphase` die Trainability-Gewichtung und das Tages-Gate. Laut 16.1
// ist die Form im Taper der PRIMAERE Steuerwert, im Aufbau nur ein Faktor unter
// mehreren — ein uebersehener A-Taper verschiebt also die Steuerung in der
// wichtigsten Woche der Saison.
//
// Es gab VIER Stellen mit dieser Auswahl: buildFrameworkContext, das Dashboard,
// und eine inline duplizierte Kopie in lib/coach.ts. Sie einzeln zu reparieren
// haette den naechsten Zwei-Wahrheiten-Fall erzeugt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeTaper, nextRace, taperAnkerRennen } from "../lib/framework.ts";

const HEUTE = "2026-08-19";

function rennen(id, tageVoraus, priority, zusatz = {}) {
  const d = new Date(`${HEUTE}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + tageVoraus);
  return {
    id,
    name: id,
    date: d.toISOString().slice(0, 10),
    priority,
    sport: "laufsport",
    ...zusatz,
  };
}

const phaseVon = (r, level = "amateur") =>
  r ? computeTaper(Math.round((new Date(`${r.date}T00:00:00Z`) - new Date(`${HEUTE}T00:00:00Z`)) / 86_400_000), r.priority, level).phase : "keiner";

test("Taper-Anker", async (t) => {
  await t.test("der gemeldete Fall: C-Rennen in 3 Tagen, Marathon in 12", () => {
    const rennen_ = [rennen("Testlauf", 3, "C"), rennen("Marathon", 12, "A")];

    // So war es vorher — der Beleg fuer den Fehler.
    assert.equal(nextRace(rennen_, HEUTE).name, "Testlauf");
    assert.equal(phaseVon(nextRace(rennen_, HEUTE)), "keiner", "der Testaufbau trifft den Fall nicht");

    // Und so ist es jetzt.
    const anker = taperAnkerRennen(rennen_, "amateur", HEUTE);
    assert.equal(anker.name, "Marathon", "der A-Taper wird weiterhin verdeckt");
    assert.equal(phaseVon(anker), "beginn");
  });

  await t.test("gibt es nur einen Termin, aendert sich nichts (Regression)", () => {
    for (const [tage, prio] of [
      [3, "C"],
      [12, "A"],
      [4, "B"],
      [200, "A"],
    ]) {
      const r = [rennen("X", tage, prio)];
      assert.equal(
        taperAnkerRennen(r, "amateur", HEUTE)?.name,
        nextRace(r, HEUTE)?.name,
        `${tage} Tage, Prio ${prio}: der Anker weicht ohne Not ab`,
      );
    }
  });

  await t.test("liegt kein Termin im Taper-Fenster, gewinnt weiterhin der naechste", () => {
    // Sonst wuerde ein A-Termin in 200 Tagen die Kopfzeile besetzen, waehrend
    // ein C-Rennen morgen ansteht.
    const r = [rennen("Volkslauf", 2, "C"), rennen("Saisonziel", 200, "A")];
    assert.equal(taperAnkerRennen(r, "amateur", HEUTE).name, "Volkslauf");
  });

  await t.test("die DRINGENDERE Phase gewinnt, nicht einfach 'A'", () => {
    // Ein B-Rennen mitten im Mini-Taper schlaegt einen A-Termin, der noch in
    // der Vorstufe steckt: "ende" (Taper-Endphase) ist dringender als
    // "pre-taper-overload".
    const r = [rennen("B-Rennen", 2, "B"), rennen("A-Rennen", 18, "A")];
    assert.equal(phaseVon(r[0]), "mitte");
    assert.equal(phaseVon(r[1]), "pre-taper-overload");
    assert.equal(taperAnkerRennen(r, "amateur", HEUTE).name, "B-Rennen");
  });

  await t.test("bei Gleichstand gewinnt der chronologisch naechste", () => {
    const r = [rennen("Erster", 5, "A"), rennen("Zweiter", 9, "A")];
    assert.equal(taperAnkerRennen(r, "amateur", HEUTE).name, "Erster");
  });

  await t.test("ein Trainingslager ist nie der Taper-Anker", () => {
    const r = [rennen("Lager", 2, "A", { kind: "trainingslager", endDate: "2026-08-30" }), rennen("Marathon", 12, "A")];
    assert.equal(taperAnkerRennen(r, "amateur", HEUTE).name, "Marathon");
  });

  await t.test("vergangene Termine zaehlen nicht", () => {
    const r = [rennen("Gestern", -1, "A"), rennen("Marathon", 12, "A")];
    assert.equal(taperAnkerRennen(r, "amateur", HEUTE).name, "Marathon");
    assert.equal(taperAnkerRennen([rennen("Gestern", -1, "A")], "amateur", HEUTE), undefined);
  });

  await t.test("ohne Termine gibt es keinen Anker", () => {
    assert.equal(taperAnkerRennen([], "amateur", HEUTE), undefined);
  });

  await t.test("das Einsteiger-Fenster ist enger (7 statt 14 Tage)", () => {
    // Bei 12 Tagen ist ein Amateur im Taper, ein Einsteiger noch nicht.
    const r = [rennen("Testlauf", 3, "C"), rennen("Marathon", 12, "A")];
    assert.equal(taperAnkerRennen(r, "amateur", HEUTE).name, "Marathon");
    assert.equal(
      taperAnkerRennen(r, "einsteiger", HEUTE).name,
      "Marathon",
      "auch die Vorstufe (pre-taper) muss den Anker ziehen",
    );
    assert.equal(phaseVon(r[1], "einsteiger"), "pre-taper-overload");
  });
});

test("alle Anker-Stellen benutzen dieselbe Funktion", async (t) => {
  const ohneKommentare = (p) =>
    readFileSync(new URL(p, import.meta.url), "utf8")
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("//"))
      .join("\n");

  await t.test("lib/framework.ts (buildFrameworkContext)", () => {
    const code = ohneKommentare("../lib/framework.ts");
    assert.ok(/const race = taperAnkerRennen\(races, level, today\)/.test(code), "die Kopfzeile haengt wieder an nextRace");
  });

  await t.test("lib/coach.ts — und ohne die frueher inline duplizierte Kopie", () => {
    const code = ohneKommentare("../lib/coach.ts");
    assert.ok(/naechsterWettkampf = taperAnkerRennen\(/.test(code), "coach.ts waehlt den Anker wieder selbst");
    assert.ok(
      !/const naechsterWettkampf = \[\.\.\.races\]/.test(code),
      "die inline duplizierte Anker-Auswahl ist zurueck",
    );
  });

  await t.test("app/page.tsx (Dashboard)", () => {
    const code = ohneKommentare("../app/page.tsx");
    assert.ok(/const upcoming = taperAnkerRennen\(/.test(code), "das Dashboard haengt wieder an nextRace");
  });
});
