// Wann die Kennenlernphase als abgeschlossen gilt.
//
// Der erste Test hier ist der, der den Befund beim Schreiben gefangen haette:
// ein FRISCHES Profil besteht nur aus Schema-Defaults, und zwei der vier
// Pflichtpruefungen waren dagegen dauerhaft blind — `sport` und `level` sind
// `notNull().default(...)`, `!nach.sport` konnte also nie wahr werden. An einem
// echten Konto wurde der Abschluss dadurch nach Frage 3 gesetzt; vier Fragen
// wurden nie gestellt, und mit dem Flag verschwindet der Fragenkatalog aus dem
// Prompt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CITY_DEFAULT, pruefeAbschluss } from "../lib/onboardingAbschluss.ts";

/** Ein frisch angelegtes Profil — ausschliesslich Schema-Defaults. */
const FRISCH = {
  goal: "",
  weeklyGoalHours: null,
  city: CITY_DEFAULT,
  trainingAgeYears: null,
  constraints: "",
  methodologyPreference: "",
};

/** Alles beantwortet. */
const VOLLSTAENDIG = {
  goal: "Marathon unter 3:30",
  weeklyGoalHours: 8,
  city: "Bern",
  trainingAgeYears: 6,
  constraints: "Di/Do Vereinstraining",
  methodologyPreference: "kurz und direkt",
};

test("Abschluss der Kennenlernphase", async (t) => {
  await t.test("ein FRISCHES Profil meldet ALLE VIER Pflichtfelder", () => {
    // Der eigentliche Regressionstest. Vorher meldete derselbe Fall nur zwei.
    const { fehlt } = pruefeAbschluss({ nach: FRISCH, patch: {}, abgelehnt: [] });
    assert.equal(fehlt.length, 4, `erwartet 4, war ${fehlt.length}: ${fehlt.join(" | ")}`);
    assert.ok(fehlt.some((f) => /Hauptsportart/.test(f)));
    assert.ok(fehlt.some((f) => /Level/.test(f)));
    assert.ok(fehlt.some((f) => /Ziel/.test(f)));
    assert.ok(fehlt.some((f) => /Wochenstunden/.test(f)));
  });

  await t.test("Sportart und Level zaehlen nur aus DIESEM Aufruf", () => {
    // Der gespeicherte Wert beweist nichts — die Spalte hat immer einen.
    const nurGespeichert = pruefeAbschluss({
      nach: { ...VOLLSTAENDIG },
      patch: {},
      abgelehnt: [],
    });
    assert.equal(nurGespeichert.fehlt.length, 2, "ohne sport/level im Aufruf fehlen genau diese zwei");

    const mitgeschickt = pruefeAbschluss({
      nach: { ...VOLLSTAENDIG },
      patch: { sport: "radsport", level: "amateur" },
      abgelehnt: [],
    });
    assert.deepEqual(mitgeschickt.fehlt, [], "mit beiden im Aufruf ist nichts offen");
  });

  await t.test("ein abgelehnter Wert blockiert den Abschluss", () => {
    const { fehlt } = pruefeAbschluss({
      nach: VOLLSTAENDIG,
      patch: { sport: "radsport", level: "amateur" },
      abgelehnt: ['"fortgeschritten" ist kein gültiges Level'],
    });
    assert.ok(fehlt.some((f) => /abgelehnt/.test(f)), `erwartet Hinweis auf Ablehnung, war: ${fehlt.join(" | ")}`);
  });

  await t.test("Wochenstunden 0 heisst BEANTWORTET, nicht fehlend", () => {
    // NULL = nie gefragt, 0 = ausdruecklich offen gelassen ("du bestimmst").
    const { fehlt } = pruefeAbschluss({
      nach: { ...VOLLSTAENDIG, weeklyGoalHours: 0 },
      patch: { sport: "laufsport", level: "amateur" },
      abgelehnt: [],
    });
    assert.deepEqual(fehlt, []);
  });

  await t.test("ein leeres oder nur aus Leerzeichen bestehendes Ziel zaehlt nicht", () => {
    for (const goal of ["", "   ", null, undefined, 42]) {
      const { fehlt } = pruefeAbschluss({
        nach: { ...VOLLSTAENDIG, goal },
        patch: { sport: "laufsport", level: "amateur" },
        abgelehnt: [],
      });
      assert.ok(fehlt.some((f) => /Ziel/.test(f)), `goal=${JSON.stringify(goal)} haette fehlen muessen`);
    }
  });

  await t.test("die Wohnort-Erinnerung greift beim Standardwert", () => {
    // Sie war tot: `city` defaultet auf "Zürich", `!nach.city` konnte nie
    // wahr werden. Sie blockiert nicht, soll aber erscheinen.
    const { fehlt, offen } = pruefeAbschluss({
      nach: { ...VOLLSTAENDIG, city: CITY_DEFAULT },
      patch: { sport: "laufsport", level: "amateur" },
      abgelehnt: [],
    });
    assert.deepEqual(fehlt, [], "die Erinnerung darf NICHT blockieren");
    assert.ok(offen.some((o) => /Wohnort/.test(o)));
  });

  await t.test("wer den Wohnort in diesem Aufruf setzt, wird nicht erinnert", () => {
    const { offen } = pruefeAbschluss({
      nach: { ...VOLLSTAENDIG, city: CITY_DEFAULT },
      patch: { sport: "laufsport", level: "amateur", city: CITY_DEFAULT },
      abgelehnt: [],
    });
    assert.equal(offen.some((o) => /Wohnort/.test(o)), false, "ausdruecklich bestaetigt ist kein offener Punkt");
  });

  await t.test("die uebrigen Erinnerungen erscheinen, blockieren aber nicht", () => {
    const { fehlt, offen } = pruefeAbschluss({
      nach: { ...FRISCH, goal: "Marathon", weeklyGoalHours: 0 },
      patch: { sport: "laufsport", level: "amateur" },
      abgelehnt: [],
    });
    assert.deepEqual(fehlt, []);
    for (const wort of ["Wohnort", "Trainingsalter", "feste Termine", "Anweisungen"]) {
      assert.ok(offen.some((o) => o.includes(wort)), `${wort} fehlt in der Erinnerung`);
    }
  });

  await t.test("bei blockiertem Abschluss gibt es keine Erinnerungsliste", () => {
    // Sonst stuenden Pflicht und Kuer nebeneinander und das Modell muesste
    // raten, was den Abschluss verhindert.
    const { fehlt, offen } = pruefeAbschluss({ nach: FRISCH, patch: {}, abgelehnt: [] });
    assert.ok(fehlt.length > 0);
    assert.deepEqual(offen, []);
  });
});
