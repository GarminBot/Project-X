// §6 des Anforderungsdokuments, Checks 3 und 4 — die beiden, die fehlten.
//
// Check 3 ist der einzige Befund im ganzen Projekt mit der Stufe "fehler":
// "Fehlt ein bestaetigter Fixtermin in der neu generierten Woche komplett, ist
// das ein harter Fehler, kein Grenzfall — Generierung darf in diesem Fall
// nicht als abgeschlossen gelten."
import { test } from "node:test";
import assert from "node:assert/strict";
import { planUnvollstaendig, pruefePlan } from "../lib/planSanity.ts";
import { normalisiereSkelett } from "../lib/skeleton.ts";

/** Keine Historie: die Struktur-Pruefungen muessen trotzdem laufen. */
// Die ECHTE Form aus lib/trainingsRealitaet.ts. Hier standen erfundene Felder
// (wochenMinuten, spanneWochen), die im gesamten Produktionscode nicht
// vorkommen — unbemerkt, weil pruefePlan bei einheiten === 0 frueh aussteigt
// und damit JEDE Form "funktioniert" haette.
const OHNE_HISTORIE = {
  tage: 0,
  einheiten: 0,
  minutenProWoche: 0,
  laengsteEinheitMin: 0,
  gruppen: [],
  hardware: { radPowermeter: false, laufLeistung: false },
};

const SKELETT = normalisiereSkelett({
  eintraege: [{ tag: "Mi", rolle: "fix", sport: "cycling", hinweis: "Social Ride" }],
  ausschluesse: [{ tag: "Fr", was: "intensitaet" }],
  gesetztAm: "2026-08-01T00:00:00Z",
  quelle: "chat",
});

// Mo 17.08.2026 bis So 23.08.2026 — eine volle Kalenderwoche.
const woche = (mittwoch) => [
  { date: "2026-08-17", title: "Grundlage", detail: "", durationMin: 60, sessionTyp: "z1z2" },
  { date: "2026-08-18", title: "Intervalle", detail: "", durationMin: 75, sessionTyp: "hit" },
  { date: "2026-08-19", ...mittwoch },
  { date: "2026-08-20", title: "Ruhetag", detail: "", durationMin: 0, sessionTyp: "ruhe" },
  { date: "2026-08-21", title: "Grundlage", detail: "", durationMin: 60, sessionTyp: "z1z2" },
  { date: "2026-08-22", title: "Longrun", detail: "", durationMin: 90, sessionTyp: "z1z2" },
  { date: "2026-08-23", title: "Ruhetag", detail: "", durationMin: 0, sessionTyp: "ruhe" },
];

test("Check 3: der fehlende Fixtermin ist ein harter Fehler", async (t) => {
  await t.test("fehlt er, gilt die Generierung als NICHT abgeschlossen", () => {
    const b = pruefePlan(
      woche({ title: "Grundlage locker", detail: "", durationMin: 60, sessionTyp: "z1z2" }),
      OHNE_HISTORIE,
      { skelett: SKELETT },
    );
    const fehler = b.filter((x) => x.stufe === "fehler");
    assert.equal(fehler.length, 1, JSON.stringify(b));
    assert.match(fehler[0].text, /Social Ride/);
    assert.equal(planUnvollstaendig(b), true);
  });

  await t.test("steht er drin, ist alles in Ordnung", () => {
    const b = pruefePlan(
      woche({ title: "Social Ride", detail: "", durationMin: 120, sessionTyp: "fix" }),
      OHNE_HISTORIE,
      { skelett: SKELETT },
    );
    assert.equal(planUnvollstaendig(b), false, JSON.stringify(b));
  });

  await t.test("faellt der Tag KOMPLETT weg, ist das erst recht ein Fehler", () => {
    // Der eigentlich gemeldete Fall ("Social Ride fiel nach einer Woche weg")
    // — und genau der fiel bis zum Browser-Testat durch: die Pruefung sprang
    // ueber jeden Wochentag, fuer den keine Planzeile existierte, und konnte
    // damit nur "Tag da, aber falsch belegt" erkennen.
    const ohneMittwoch = woche({ title: "Social Ride", detail: "", durationMin: 120, sessionTyp: "fix" }).filter(
      (t) => t.date !== "2026-08-19",
    );
    const b = pruefePlan(ohneMittwoch, OHNE_HISTORIE, { skelett: SKELETT });
    const fehler = b.filter((x) => x.stufe === "fehler");
    assert.equal(fehler.length, 1, JSON.stringify(b));
    assert.match(fehler[0].text, /Social Ride/);
    assert.match(fehler[0].text, /2026-08-19/);
    assert.equal(fehler[0].datum, "2026-08-19");
    assert.equal(planUnvollstaendig(b), true);
  });

  await t.test("ein Tag VOR dem Planungsstart zaehlt nicht als Auslassung", () => {
    // Die angeschnittene Woche: der Plan beginnt am Donnerstag, der fixe
    // Mittwoch liegt davor. Das ist keine Auslassung, sondern schlicht
    // ausserhalb des Fensters — sonst meldet jeder Planungsstart mitten in
    // der Woche einen harten Fehler.
    const abDonnerstag = woche({ title: "Social Ride", detail: "", durationMin: 120, sessionTyp: "fix" }).filter(
      (t) => t.date >= "2026-08-20",
    );
    const b = pruefePlan(abDonnerstag, OHNE_HISTORIE, { skelett: SKELETT });
    assert.equal(planUnvollstaendig(b), false, JSON.stringify(b));
  });

  await t.test("ein Tag NACH dem Planungsende zaehlt ebenfalls nicht", () => {
    const bisDienstag = woche({ title: "Social Ride", detail: "", durationMin: 120, sessionTyp: "fix" }).filter(
      (t) => t.date <= "2026-08-18",
    );
    const b = pruefePlan(bisDienstag, OHNE_HISTORIE, { skelett: SKELETT });
    assert.equal(planUnvollstaendig(b), false, JSON.stringify(b));
  });

  await t.test("der Titel allein reicht auch ohne sessionTyp", () => {
    const b = pruefePlan(
      woche({ title: "Social Ride mit der Gruppe", detail: "", durationMin: 120, sessionTyp: "z1z2" }),
      OHNE_HISTORIE,
      { skelett: SKELETT },
    );
    assert.equal(planUnvollstaendig(b), false, JSON.stringify(b));
  });

  await t.test("liegt der Wochentag gar nicht im Fenster, ist das keine Auslassung", () => {
    const b = pruefePlan(
      [{ date: "2026-08-17", title: "Grundlage", detail: "", durationMin: 60, sessionTyp: "z1z2" }],
      OHNE_HISTORIE,
      { skelett: SKELETT },
    );
    assert.equal(planUnvollstaendig(b), false);
  });

  await t.test("ohne Skelett gibt es die Prüfung gar nicht (Regression)", () => {
    const b = pruefePlan(woche({ title: "Grundlage", detail: "", durationMin: 60, sessionTyp: "z1z2" }), OHNE_HISTORIE);
    assert.equal(b.length, 0);
  });
});

test("Check 3b: eine harte Einheit an einem ausgeschlossenen Tag ist eine Warnung", () => {
  const plan = woche({ title: "Social Ride", detail: "", durationMin: 120, sessionTyp: "fix" });
  plan[4] = { date: "2026-08-21", title: "Schwelle 4x8", detail: "", durationMin: 75, sessionTyp: "schwelle" };
  const b = pruefePlan(plan, OHNE_HISTORIE, { skelett: SKELETT });
  const w = b.filter((x) => x.art === "struktur" && x.stufe === "warnung");
  assert.equal(w.length, 1, JSON.stringify(b));
  assert.match(w[0].text, /keine harte Einheit/);
  // Eine Warnung ist KEIN Fehler — der Plan gilt trotzdem als fertig.
  assert.equal(planUnvollstaendig(b), false);
});

test("Check 4: Sprung zur Vorwoche", async (t) => {
  const plan = woche({ title: "Social Ride", detail: "", durationMin: 120, sessionTyp: "fix" });
  // Die geplante Woche hat 405 Min (60+75+120+60+90). Gegen 200 Min Vorwoche
  // sind das +103 % — deutlich ueber der 40-%-Schwelle.
  const vorwoche = [
    { date: "2026-08-10", durationMin: 60, sessionTyp: "z1z2" },
    { date: "2026-08-13", durationMin: 70, sessionTyp: "schwelle" },
    { date: "2026-08-15", durationMin: 70, sessionTyp: "z1z2" },
  ];

  await t.test("ohne Auslöser wird der Sprung gemeldet", () => {
    const b = pruefePlan(plan, OHNE_HISTORIE, { skelett: SKELETT, vorwoche });
    const k = b.filter((x) => x.art === "kontinuitaet");
    assert.equal(k.length >= 1, true, JSON.stringify(b));
    assert.match(k[0].text, /Vorwoche/);
  });

  await t.test("MIT Auslöser ist der Sprung Absicht und wird nicht gemeldet", () => {
    const b = pruefePlan(plan, OHNE_HISTORIE, { skelett: SKELETT, vorwoche, wechselGrund: "Deload-Woche" });
    assert.equal(b.filter((x) => x.art === "kontinuitaet").length, 0);
  });

  await t.test("ohne Vorwoche gibt es nichts zu vergleichen", () => {
    const b = pruefePlan(plan, OHNE_HISTORIE, { skelett: SKELETT });
    assert.equal(b.filter((x) => x.art === "kontinuitaet").length, 0);
  });

  await t.test("eine normale Woche schlägt NICHT an", () => {
    const normal = [
      { date: "2026-08-10", durationMin: 60, sessionTyp: "z1z2" },
      { date: "2026-08-11", durationMin: 75, sessionTyp: "hit" },
      { date: "2026-08-12", durationMin: 120, sessionTyp: "fix" },
      { date: "2026-08-14", durationMin: 60, sessionTyp: "z1z2" },
      { date: "2026-08-15", durationMin: 90, sessionTyp: "z1z2" },
    ];
    const b = pruefePlan(plan, OHNE_HISTORIE, { skelett: SKELETT, vorwoche: normal });
    assert.equal(b.filter((x) => x.art === "kontinuitaet").length, 0, JSON.stringify(b));
  });

  await t.test("eine angeschnittene Woche wird nicht verglichen", () => {
    const zweiTage = plan.slice(5);
    const b = pruefePlan(zweiTage, OHNE_HISTORIE, { skelett: SKELETT, vorwoche });
    assert.equal(b.filter((x) => x.art === "kontinuitaet").length, 0);
  });
});
