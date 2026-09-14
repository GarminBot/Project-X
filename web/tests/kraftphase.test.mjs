// R-66 / Abschnitt 8.5 — die Kraftphase aus der Makrozyklus-Position.
// R-68 / Abschnitt 8.7 — der Kraft-Slot als Verletzungsschutz.

import test from "node:test";
import assert from "node:assert/strict";

import {
  ANATOMISCH_WOCHEN,
  ERHALT_AB_TAGEN,
  MASTERS_AB_JAHREN,
  UMWANDLUNG_AB_TAGEN,
  istMasters,
  istSprintPivotSport,
  kraftSatz,
  kraftphase,
} from "../lib/kraftphase.ts";

const basis = { level: "amateur", wochenSeitStart: 20, wiedereinstieg: false, tageBisWettkampf: null, taper: false };

test("die vier Phasen der 8.5-Tabelle, in der Reihenfolge des Makrozyklus", async (t) => {
  await t.test("Vorbereitungsbeginn: Anatomische Anpassung", () => {
    const l = kraftphase({ ...basis, wochenSeitStart: ANATOMISCH_WOCHEN - 1 });
    assert.equal(l.phase, "anatomisch");
    assert.match(l.parameter, /8-12 Wdh/);
  });
  await t.test("fruehe/mittlere Vorbereitung: Maximalkraft", () => {
    const l = kraftphase({ ...basis, tageBisWettkampf: UMWANDLUNG_AB_TAGEN + 30 });
    assert.equal(l.phase, "maximalkraft");
    assert.match(l.parameter, /3-6 Wdh/);
  });
  await t.test("wettkampfnah: Umwandlung", () => {
    const l = kraftphase({ ...basis, tageBisWettkampf: UMWANDLUNG_AB_TAGEN });
    assert.equal(l.phase, "umwandlung");
    assert.match(l.parameter, /explosiv|Kraftausdauer/);
  });
  await t.test("Wettkampfphase: In-Season-Erhalt — und NIE auf null", () => {
    const l = kraftphase({ ...basis, tageBisWettkampf: ERHALT_AB_TAGEN });
    assert.equal(l.phase, "erhalt");
    assert.match(l.parameter, /1x\/Woche/);
    assert.match(l.parameter, /NIE auf null/);
    assert.match(l.parameter, /R-66/);
  });
});

test("ohne Wettkampf: Aufbau, nach der Anpassung", () => {
  assert.equal(kraftphase({ ...basis }).phase, "maximalkraft");
  assert.equal(kraftphase({ ...basis, wochenSeitStart: 0 }).phase, "anatomisch");
});

test("der Taper ist Wettkampfphase, unabhaengig vom Tagesabstand", () => {
  // Das ist der Fall, in dem das Skelett Athletik bisher ganz wegfallen liess.
  assert.equal(kraftphase({ ...basis, taper: true, tageBisWettkampf: 20 }).phase, "erhalt");
});

test("Wiedereinstieg schlaegt alles: Gewebe zuerst (Abschnitt 11)", () => {
  const l = kraftphase({ ...basis, wiedereinstieg: true, tageBisWettkampf: 10, taper: true });
  assert.equal(l.phase, "anatomisch");
  assert.match(l.grund, /Wiedereinstieg/);
});

test("Spielsportart in der Saison: zwei Termine in drei Wochen heissen In-Season", () => {
  assert.equal(kraftphase({ ...basis, termineIn21Tagen: 2 }).phase, "erhalt");
  assert.equal(kraftphase({ ...basis, termineIn21Tagen: 1 }).phase, "maximalkraft");
});

test("Einsteiger bauen keinen Maximalkraft-Block (8.2) — die Erhaltungsdosis gilt trotzdem", () => {
  const l = kraftphase({ ...basis, level: "einsteiger" });
  assert.equal(l.phase, "anatomisch");
  assert.match(l.parameter, /Eigengewicht|GPP/);
  assert.equal(kraftphase({ ...basis, level: "einsteiger", taper: true }).phase, "erhalt");
});

test("Masters ab 50, Sprint-/Pivot-Sportarten woertlich aus 8.7", () => {
  assert.equal(MASTERS_AB_JAHREN, 50);
  assert.equal(istMasters(50), true);
  assert.equal(istMasters(49), false);
  assert.equal(istMasters(null), false);
  for (const s of ["fussball", "ski", "hyrox", "mx"]) assert.equal(istSprintPivotSport(s), true, s);
  for (const s of ["laufsport", "radsport", "triathlon", "mtb", "fitness"]) assert.equal(istSprintPivotSport(s), false, s);
});

test("der Kraft-Satz: Phase, Verletzungsschutz, Nordic Hamstring, Masters", async (t) => {
  const lage = kraftphase({ ...basis, tageBisWettkampf: ERHALT_AB_TAGEN });

  await t.test("Ausdauersportart mit Maximalkraft-Slot", () => {
    const s = kraftSatz({ sport: "laufsport", level: "amateur", lage, maximalkraftSlot: true, alter: 35 });
    assert.match(s, /In-Season-Erhalt/);
    // 8.7 / R-68: die Begruendung als Verletzungsschutz gehoert IMMER dazu.
    assert.match(s, /VERLETZUNGSSCHUTZ/);
    assert.match(s, /R-68/);
    assert.doesNotMatch(s, /Nordic/, "ein Laeufer ist keine Sprint-/Pivot-Sportart");
    assert.doesNotMatch(s, /Masters/);
  });

  await t.test("Sprint-/Pivot-Sportart ohne Maximalkraft-Slot: Nordic Hamstring, kein 8.5-Satz", () => {
    const s = kraftSatz({ sport: "fussball", level: "amateur", lage, maximalkraftSlot: false, alter: 28 });
    assert.match(s, /Nordic Hamstring/);
    assert.match(s, /VERLETZUNGSSCHUTZ/);
    assert.doesNotMatch(s, /In-Season-Erhalt/);
  });

  await t.test("Ski hat beides", () => {
    const s = kraftSatz({ sport: "ski", level: "amateur", lage, maximalkraftSlot: true, alter: 40 });
    assert.match(s, /In-Season-Erhalt/);
    assert.match(s, /Nordic Hamstring/);
  });

  await t.test("Masters bekommen den Sehnen-Hinweis", () => {
    const s = kraftSatz({ sport: "laufsport", level: "amateur", lage, maximalkraftSlot: true, alter: 52 });
    assert.match(s, /Masters/);
    assert.match(s, /Sehnengewebe/);
  });

  await t.test("Fitness ohne Slot: nichts", () => {
    assert.equal(kraftSatz({ sport: "fitness", level: "amateur", lage, maximalkraftSlot: false, alter: null }), "");
  });
});
