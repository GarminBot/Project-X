/**
 * Sportart-Familie fuer den Soll-Ist-Abgleich (lib/sportFamilie.ts).
 *
 * Der Anlass (gemeldet, 02.09.2026): "Alles gemacht heute" stand auf dem
 * Dashboard, obwohl nur die Radfahrt gemacht war und das Krafttraining noch
 * ausstand — die Zuordnung matchte allein ueber das Datum.
 *
 * Die Typen hier sind die ECHTEN aus der Produktions-Datenbank (Strava
 * deutsch, Garmin englisch), nicht erfundene.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { passtZurEinheit, sportDerEinheit, sportFamilie, watchSportHinweis } from "../lib/sportFamilie.ts";
import { comparePlanToActual } from "../lib/plan.ts";

test("Aktivitaetstypen beider Quellen landen in der richtigen Familie", () => {
  // Strava (deutsch)
  assert.equal(sportFamilie("Rad"), "rad");
  assert.equal(sportFamilie("Lauf"), "lauf");
  assert.equal(sportFamilie("Kraft"), "kraft");
  assert.equal(sportFamilie("E-Bike"), "rad");
  assert.equal(sportFamilie("Fussball"), "fussball");
  assert.equal(sportFamilie("Schwimmen"), "schwimmen");
  // Garmin (englisch)
  assert.equal(sportFamilie("running"), "lauf");
  assert.equal(sportFamilie("cycling"), "rad");
  assert.equal(sportFamilie("indoor_cycling"), "rad");
  assert.equal(sportFamilie("virtual_ride"), "rad");
  assert.equal(sportFamilie("road_biking"), "rad");
  assert.equal(sportFamilie("mountain_biking"), "rad");
  assert.equal(sportFamilie("strength_training"), "kraft");
  assert.equal(sportFamilie("open_water_swimming"), "schwimmen");
  assert.equal(sportFamilie("other"), null, "other ist unbekannt, nicht sonst");
});

test("Kennungen der Uhr, in denen ein Wort etwas anderes heisst als im Plan", () => {
  for (const k of ["inline_skating", "skating_ws", "american_football", "Inline Skating", "American Football"]) assert.equal(sportFamilie(k), null, k);
  for (const k of ["enduro_mtb", "e_enduro_mtb", "ENDURO_MTB"]) assert.equal(sportFamilie(k), "rad", k);
  // Nur die ganze Kennung: im Plan bleibt Skating Langlauf und Football Fussball.
  assert.equal(sportFamilie("Skating locker"), "ski");
  assert.equal(sportFamilie("mountaineering"), sportFamilie("hiking"));
});

test("Plan-Titel: Krafttraining ist kraft, Longrun ist lauf, Vereinstraining ist fussball", () => {
  assert.equal(sportFamilie("Krafttraining"), "kraft");
  assert.equal(sportFamilie("Krafttraining Maximalkraft", "strength"), "kraft");
  assert.equal(sportFamilie("Longrun Zone 1-2"), "lauf");
  assert.equal(sportFamilie("Künten - Longrun Zone 1-2"), "lauf");
  assert.equal(sportFamilie("Fussballtraining (fix)"), "fussball");
  assert.equal(sportFamilie("Radtraining Grundlage", "cycling"), "rad");
  assert.equal(sportFamilie("VO2max auf dem Peloton — Kurzintervalle"), "rad");
  assert.equal(sportFamilie("Lauf auf dem Peloton"), "lauf", "das Laufband heisst auch so");
  assert.equal(sportFamilie("Krafttraining mit Peloton"), "kraft");
  assert.equal(sportFamilie("Dauerlauf locker"), "lauf");
});

test("Fallen: 'Grundlage' ist kein Lauf, Zonen sagen nichts, Langlauf ist Ski", () => {
  assert.equal(sportFamilie("Grundlage 60 Min"), null, "'run' in Grundlage darf nicht zaehlen");
  assert.equal(sportFamilie("Z1/Z2 locker"), null);
  assert.equal(sportFamilie("Langlauf klassisch"), "ski");
  assert.equal(sportFamilie("Ruhetag"), null);
});

test("gemischte Einheit ergibt 'sonst' und passt zu allem", () => {
  assert.equal(sportFamilie("Z1/Z2 locker + Kraft Oberkörper", "cycling"), "sonst");
  assert.equal(sportFamilie("MX-Kraftausdauer (Moto-Serie) + Rad-Grundlage"), "sonst");
  assert.equal(passtZurEinheit("sonst", "rad"), true);
  assert.equal(passtZurEinheit("kraft", null), true);
  assert.equal(passtZurEinheit(null, "rad"), true);
});

test("passtZurEinheit sperrt nur den klaren Widerspruch", () => {
  assert.equal(passtZurEinheit("kraft", "rad"), false);
  assert.equal(passtZurEinheit("lauf", "rad"), false);
  assert.equal(passtZurEinheit("rad", "rad"), true);
  assert.equal(watchSportHinweis("strength"), "kraft");
  assert.equal(watchSportHinweis("other"), null);
  assert.equal(watchSportHinweis("running"), "running");
});

// ── Der gemeldete Fall, durch die echte Zuordnung ───────────────────────────

const heute = "2026-09-02";
const rad = { date: heute, title: "Künten Radfahren", distanceKm: 20.6, durationMin: 55, startZeit: "2026-09-02T09:38:00", type: "cycling" };

test("Radfahrt erfuellt das Krafttraining NICHT — es bleibt offen", () => {
  const r = comparePlanToActual(
    [{ date: heute, day: "Mi", title: "Krafttraining", slot: "ganztags", outcome: null, watchSport: "strength", sessionTyp: "kraft" }],
    [rad],
  );
  assert.equal(r[0].outcome, "ausgefallen", "fuer heute heisst das: steht noch aus");
});

test("dieselbe Radfahrt erfuellt die geplante Radeinheit", () => {
  const r = comparePlanToActual(
    [{ date: heute, day: "Mi", title: "Radtraining Grundlage", slot: "ganztags", outcome: null, watchSport: "cycling", sessionTyp: "z1z2" }],
    [rad],
  );
  assert.equal(r[0].outcome, "gemacht");
});

test("AM Rad + PM Kraft mit EINER Radfahrt: Rad gemacht, Kraft offen — nicht zweimal 'teilweise'", () => {
  const r = comparePlanToActual(
    [
      { date: heute, day: "Mi", title: "Radtraining Grundlage", slot: "am", outcome: null, watchSport: "cycling", sessionTyp: "z1z2" },
      { date: heute, day: "Mi", title: "Krafttraining", slot: "pm", outcome: null, watchSport: "strength", sessionTyp: "kraft" },
    ],
    [{ ...rad, startZeit: null }],
  );
  assert.equal(r[0].outcome, "gemacht");
  assert.equal(r[1].outcome, "ausgefallen");
});

test("Dehnen am Abend nimmt der Kraft nichts weg, auch wenn sie erst am Nachmittag lief (26.12.2026)", () => {
  const plan = (title, slot, o = {}) => ({ date: heute, day: "Sa", title, slot, outcome: null, ...o });
  const kraft = plan("Krafttraining (Athletik)", "am", { watchSport: "strength", sessionTyp: "kraft" });
  const lauf = plan("Lockerer Lauf", "am", { watchSport: "running", sessionTyp: "z1z2" });
  const dehnen = plan("Stretching", "pm", { sessionTyp: "z1z2" });
  const akt = (title, type, um) => ({ date: heute, title, type, distanceKm: 0, durationMin: 57, startZeit: um ? `${heute} ${um}:00` : null });
  const urteil = (p, a) => comparePlanToActual(p, a).map((x) => x.outcome);
  const krafttraining = (um) => akt("Krafttraining", "strength_training", um);
  for (const um of ["09:10", "13:10", "19:30", null]) {
    assert.deepEqual(urteil([kraft, dehnen], [krafttraining(um)]), ["gemacht", "ausgefallen"], String(um));
    assert.deepEqual(urteil([dehnen, kraft], [krafttraining(um)]), ["ausgefallen", "gemacht"], `Reihenfolge ${um}`);
  }
  // Das Dehnen selbst aufgezeichnet: beides gemacht, und allein ist es nicht die Kraft.
  const gedehnt = akt("Mobilität", "mobility", "19:30");
  assert.deepEqual(urteil([kraft, dehnen], [krafttraining("13:10"), gedehnt]), ["gemacht", "gemacht"]);
  assert.deepEqual(urteil([kraft, dehnen], [gedehnt]), ["ausgefallen", "gemacht"]);
  // Zwei Trainingseinheiten derselben Sportart trennt weiter die Startzeit.
  const abendlauf = plan("Lockerer Abendlauf", "pm", { watchSport: "running", sessionTyp: "z1z2" });
  assert.deepEqual(urteil([lauf, abendlauf, dehnen], [akt("Lauf", "running", "18:10")]), ["ausgefallen", "gemacht", "ausgefallen"]);
  // Sagt die Aufzeichnung keine Sportart, entscheidet wie bisher die Tageshaelfte.
  assert.deepEqual(urteil([kraft, dehnen], [akt("Morgenrunde", "other", "13:10")]), ["ausgefallen", "gemacht"]);
});

test("Eine andere Sportart ohne eigene Familie erfuellt keinen Lauf: gerudert ist nicht gelaufen", () => {
  const plan = (title, o = {}) => ({ date: heute, day: "Mi", title, slot: "ganztags", outcome: null, ...o });
  const akt = (title, type) => ({ date: heute, title, type, distanceKm: 0, durationMin: 40 });
  const urteil = (p, a) => comparePlanToActual([p], [a])[0].outcome;
  const lauf = plan("Schwellenlauf 3×10 Min", { watchSport: "running", sessionTyp: "schwelle" });
  // Je Beispiel nur EIN Hinweis: im Titel oder in der Kennung der Uhr.
  for (const [titel, typ] of [["Ruderergometer", "other"], ["Rowing", "other"], ["Training", "indoor_rowing"], ["Padel", "other"], ["Training", "paddelball"], ["Eishockey", "Sonstiges"], ["Training", "tennis_v2"], ["Training", "indoor_climbing"], ["Bouldern", "other"], ["Beachvolleyball", "other"], ["Training", "kayaking_v2"]]) {
    assert.equal(urteil(lauf, akt(titel, typ)), "ausgefallen", `${titel} / ${typ}`);
  }
  // Dieselbe Sportart passt, auch in der Sprache der Uhr, und umgekehrt erfuellt ein Lauf das Rudern nicht.
  assert.equal(urteil(plan("Rudern locker", { watchSport: "other" }), akt("Rowing", "indoor_rowing")), "gemacht");
  assert.equal(urteil(plan("Rudern locker", { watchSport: "other" }), akt("Morgenlauf", "running")), "ausgefallen");
  // Unklares sperrt weiterhin nichts: ersetzte und abgewandelte Einheiten.
  for (const [titel, typ] of [["Gehen", "walking"], ["Wanderung", "hiking"], ["Treppensteiger", "stair_climbing"], ["Mobilität", "mobility"], ["Morgenrunde", "other"]]) assert.equal(urteil(lauf, akt(titel, typ)), "gemacht", titel);
  assert.equal(urteil(plan("Stabi und Mobility", { sessionTyp: "kraft" }), akt("Mobilität", "mobility")), "gemacht");
});

test("Rudern oder laufen: eine Wahl im Titel passt zu beidem, im Krafttitel ist Rudern eine Uebung", () => {
  assert.equal(sportDerEinheit("Rudern oder locker laufen"), "sonst");
  assert.equal(sportDerEinheit("Rudern oder Tennis"), "sonst");
  assert.equal(sportDerEinheit("Oberkörper: Klimmzüge, Rudern vorgebeugt", null, "kraft"), "kraft");
  assert.equal(sportDerEinheit("Ruderergometer 40 Min"), "rudern");
  // Die Familie selbst bleibt, was sie war: Wochenvertrag und Zaehler lesen sportFamilie.
  assert.equal(sportFamilie("Ruderergometer 40 Min"), null);
  for (const t of ["Dauerlauf locker", "Krafttraining", "Rad + Kraft", "Grundlage 60 Min", "Supersatz Beine", "Runde am See"]) assert.equal(sportDerEinheit(t), sportFamilie(t), t);
});

test("Regression: ohne erkennbare Sportart bleibt die Datums-Zuordnung wie bisher", () => {
  const r = comparePlanToActual(
    [{ date: heute, day: "Mi", title: "Grundlage 60 Min", slot: "ganztags", outcome: null }],
    [{ ...rad, type: "other", title: "Morgenrunde" }],
  );
  assert.equal(r[0].outcome, "gemacht");
});

test("Regression: Ruhetag mit Aktivitaet ist weiterhin 'trotzdem trainiert'", () => {
  const r = comparePlanToActual([{ date: heute, day: "Mi", title: "Ruhetag", slot: "ganztags", outcome: null }], [rad]);
  assert.equal(r[0].outcome, "trotzdem trainiert");
});

test("Regression: eine ausdrueckliche Rueckmeldung schlaegt die Sportart", () => {
  const r = comparePlanToActual(
    [{ date: heute, day: "Mi", title: "Krafttraining", slot: "ganztags", outcome: "erledigt", watchSport: "strength" }],
    [rad],
  );
  assert.equal(r[0].outcome, "gemacht");
});
