// planNormalize las das Skelett nur fuer die Rolle "fix" — nicht fuer
// "grundlage" und "athletik", also genau die zwei Rollen, aus denen R-53 die
// Zwischentage baut ("Rad Z1/Z2 und/oder Laufen Z1/Z2, Athletik nach
// Trainingsskelett (R-35, 8.2)"). Ein leerer Mittwoch mit Skelett-Rolle
// "grundlage" wurde damit zum "Ruhetag" — das Fehlverhalten aus 16.4.4, eine
// Ebene tiefer.
//
// Die Regel ist bewusst NICHT-DESTRUKTIV: nur LEERE Tage werden aus dem
// Skelett gefuellt. Was an einem belegten Tag steht, hat die Periodisierung
// entschieden. "schluessel" bleibt draussen — ob ein Tag hart wird, haengt am
// Wochenbudget, das planNormalize nicht kennt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalisierePlan, istFuellRuhetag } from "../lib/planNormalize.ts";

const MO = "2026-09-07"; // Montag
const tag = (d, extra = {}) => ({
  date: d,
  day: "",
  title: "Grundlage",
  detail: "Locker.",
  durationMin: 60,
  sessionTyp: "z1z2",
  slot: "ganztags",
  watchEligible: false,
  ...extra,
});
const SKELETT = {
  eintraege: [
    { tag: "Mi", rolle: "grundlage", sport: "radsport", hinweis: "Rad Z1/Z2 60-90 Min" },
    { tag: "Fr", rolle: "athletik" },
    { tag: "Do", rolle: "schluessel" },
  ],
  gesetztAm: "2026-09-01T00:00:00Z",
  quelle: "chat",
};
const am = (workouts, day) => workouts.filter((w) => w.day === day);

test("leere Tage mit Skelett-Rolle grundlage/athletik werden gefuellt, nicht zu Ruhetagen", async (t) => {
  const { workouts, bericht } = normalisierePlan([tag(MO)], { von: MO, tage: 7, skelett: SKELETT });

  await t.test("Mittwoch: Grundlage mit Sportart und Hinweis", () => {
    const [mi] = am(workouts, "Mi");
    assert.ok(mi, "kein Mittwoch");
    assert.equal(mi.sessionTyp, "z1z2");
    assert.equal(mi.title, "Radsport Grundlage (Z1/Z2)");
    assert.match(mi.detail, /Rad Z1\/Z2 60-90 Min/);
    assert.match(mi.detail, /Wochenskelett/);
    assert.equal(mi.watchEligible, false, "ohne Struktur nichts fuer die Uhr");
    assert.equal(mi.durationMin, undefined, "die Dauer bleibt ehrlich offen");
  });

  await t.test("Freitag: Athletik", () => {
    const [fr] = am(workouts, "Fr");
    assert.equal(fr.sessionTyp, "kraft");
    assert.equal(fr.title, "Athletik");
  });

  await t.test("Donnerstag (schluessel) bleibt ein Ruhetag — das Wochenbudget kennt diese Datei nicht", () => {
    const [d] = am(workouts, "Do");
    assert.equal(d.sessionTyp, "ruhe");
    assert.ok(istFuellRuhetag(d.detail));
  });

  await t.test("der Bericht nennt die gefuellten Tage, und sie zaehlen nicht als Ruhetage", () => {
    assert.deepEqual(bericht.skelettErgaenzt, ["2026-09-09", "2026-09-11"]);
    assert.deepEqual(bericht.ruhetageErgaenzt, ["2026-09-08", "2026-09-10", "2026-09-12", "2026-09-13"]);
    assert.equal(workouts.length, 7);
  });
});

test("nicht-destruktiv: ein belegter Tag wird nicht angefasst", () => {
  const { workouts, bericht } = normalisierePlan(
    [tag(MO), tag("2026-09-09", { title: "Intervalle 6x800", sessionTyp: "hit" })],
    { von: MO, tage: 7, skelett: SKELETT },
  );
  const mi = am(workouts, "Mi");
  assert.equal(mi.length, 1);
  assert.equal(mi[0].title, "Intervalle 6x800");
  assert.deepEqual(bericht.skelettErgaenzt, ["2026-09-11"]);
});

test("ein am/pm-Paar aus dem Skelett wird zum Doppeltag — Einsteiger bekommen eine Einheit (8.4)", async (t) => {
  const paar = {
    eintraege: [
      { tag: "Di", slot: "am", rolle: "grundlage" },
      { tag: "Di", slot: "pm", rolle: "athletik" },
    ],
    gesetztAm: "2026-09-01T00:00:00Z",
    quelle: "chat",
  };

  await t.test("Amateur: beide Einheiten mit ihrem Tagesabschnitt", () => {
    const { workouts } = normalisierePlan([tag(MO)], { von: MO, tage: 2, skelett: paar, level: "amateur" });
    const di = am(workouts, "Di");
    assert.equal(di.length, 2);
    assert.deepEqual(di.map((w) => [w.slot, w.sessionTyp]), [["am", "z1z2"], ["pm", "kraft"]]);
  });

  await t.test("Einsteiger: nur der wichtigere Eintrag, ganztags", () => {
    const { workouts } = normalisierePlan([tag(MO)], { von: MO, tage: 2, skelett: paar, level: "einsteiger" });
    const di = am(workouts, "Di");
    assert.equal(di.length, 1);
    assert.equal(di[0].sessionTyp, "kraft");
    assert.equal(di[0].slot, "ganztags");
  });
});

test("Grundlage am Morgen plus fixer Vereinstermin am Abend — Regel 3 laeuft VOR Regel 2", () => {
  const mitVerein = {
    eintraege: [
      { tag: "Di", slot: "am", rolle: "grundlage" },
      { tag: "Di", slot: "pm", rolle: "fix", hinweis: "Fussballtraining 19:30" },
    ],
    gesetztAm: "2026-09-01T00:00:00Z",
    quelle: "chat",
  };
  const { workouts, bericht } = normalisierePlan([tag(MO)], { von: MO, tage: 2, skelett: mitVerein });
  const di = am(workouts, "Di");
  assert.equal(di.length, 2, JSON.stringify(di));
  assert.deepEqual(di.map((w) => [w.slot, w.sessionTyp]), [["am", "z1z2"], ["pm", "fix"]]);
  assert.deepEqual(bericht.skelettErgaenzt, ["2026-09-08"]);
  assert.deepEqual(bericht.fixErgaenzt, ["2026-09-08"]);
});

test("ein Wettkampftag bekommt den Wettkampf, nicht die Skelett-Grundlage", () => {
  const { workouts, bericht } = normalisierePlan([tag(MO)], {
    von: MO,
    tage: 7,
    skelett: SKELETT,
    wettkampfTage: new Map([["2026-09-09", "Volkslauf"]]),
  });
  const [mi] = am(workouts, "Mi");
  assert.equal(mi.title, "Volkslauf");
  assert.deepEqual(bericht.skelettErgaenzt, ["2026-09-11"]);
});

test("jenseits des Fuell-Fensters bleibt der Tag leer — wie bei den Ruhetagen", () => {
  const { workouts, bericht } = normalisierePlan([tag(MO)], { von: MO, tage: 7, skelett: SKELETT, fuelleBisTag: 2 });
  assert.equal(am(workouts, "Mi").length, 0);
  assert.equal(am(workouts, "Fr").length, 0);
  assert.deepEqual(bericht.skelettErgaenzt, []);
});

test("ohne Skelett (und mit reinem Fix-Skelett) exakt wie vorher (Regression)", async (t) => {
  await t.test("ohne Skelett: sechs Ruhetage", () => {
    const { workouts, bericht } = normalisierePlan([tag(MO)], { von: MO, tage: 7 });
    assert.equal(bericht.ruhetageErgaenzt.length, 6);
    assert.deepEqual(bericht.skelettErgaenzt, []);
    assert.equal(workouts.length, 7);
  });

  await t.test("nur fix: der Termin kommt, der Rest sind Ruhetage", () => {
    const nurFix = { eintraege: [{ tag: "Di", rolle: "fix", hinweis: "Fussballtraining 19:30" }], gesetztAm: "2026-09-01T00:00:00Z", quelle: "chat" };
    const { workouts, bericht } = normalisierePlan([tag(MO)], { von: MO, tage: 7, skelett: nurFix });
    assert.deepEqual(bericht.fixErgaenzt, ["2026-09-08"]);
    assert.deepEqual(bericht.skelettErgaenzt, []);
    assert.equal(bericht.ruhetageErgaenzt.length, 5);
    assert.equal(workouts.length, 7);
  });
});
