// Die Tageskarten auf /plan (23.11.2026, Fynn mit einem Screenshot: Karte je Tag,
// Symbol der Sportart, Intervall-Profil rechts, Stand der Woche im Kopf). Die
// Rechnung dahinter ist rein: lib/intensitaetsProfil.ts und lib/planKlartext.ts.
import test from "node:test";
import assert from "node:assert/strict";
import { intensitaetsProfil, profilOhneStruktur } from "../lib/intensitaetsProfil.ts";
import { baueWochenband, symbolFuer } from "../lib/planKlartext.ts";

const einzeln = (stepType, durationMinutes) => ({ kind: "single", stepType, durationMinutes });

test("Profil aus der Uhr-Struktur: Einlaufen, Bloecke, Pausen und Auslaufen nach ihrer Dauer", () => {
  // Fynns Cruise-Intervalle vom 28.11.: 15 Min ein, 4x (8 Min Schwelle, 1.5 Min Trab), 10 Min aus.
  const plan = {
    sport: "running",
    steps: [
      einzeln("warmup", 15),
      { kind: "repeat", iterations: 4, steps: [einzeln("interval", 8), einzeln("recovery", 1.5)] },
      einzeln("cooldown", 10),
    ],
  };
  const p = intensitaetsProfil(plan, "schwelle");
  assert.deepEqual(
    p.map((a) => a.stufe),
    ["leicht", "schwelle", "leicht", "schwelle", "leicht", "schwelle", "leicht", "schwelle", "leicht"],
    "die letzte Trabpause und das Auslaufen sind ein Abschnitt",
  );
  const summe = p.reduce((s, a) => s + a.anteil, 0);
  assert.ok(Math.abs(summe - 1) < 1e-9);
  assert.ok(Math.abs(p[0].anteil - 15 / 63) < 1e-9, "15 von 63 Minuten");
  assert.ok(Math.abs(p[8].anteil - 11.5 / 63) < 1e-9);
});

test("Die Stufe eines Intervalls sagt der Typ der Einheit, nicht der Schritt", () => {
  const plan = { sport: "cycling", steps: [einzeln("warmup", 10), einzeln("interval", 40), einzeln("cooldown", 10)] };
  assert.equal(intensitaetsProfil(plan, "z1z2")[1].stufe, "grundlage");
  assert.equal(intensitaetsProfil(plan, "hit")[1].stufe, "hart");
  assert.equal(intensitaetsProfil(plan, "wettkampf")[1].stufe, "hart");
});

test("Strecke statt Zeit zaehlt nach der Sportart; ein Schritt ohne Mass zaehlt nicht", () => {
  const plan = {
    sport: "running",
    steps: [einzeln("warmup", 11), { kind: "single", stepType: "interval", distanceMeters: 2000 }, { kind: "single", stepType: "cooldown" }],
  };
  const p = intensitaetsProfil(plan, "hit");
  assert.equal(p.length, 2);
  assert.ok(Math.abs(p[0].anteil - 0.5) < 1e-9, "2 km im Lauf sind 11 Min");
});

test("Kein Profil fuer Kraft, Ruhetag, Uebungen und ohne Struktur", () => {
  const kraft = { sport: "strength", steps: [einzeln("interval", 5)] };
  assert.equal(intensitaetsProfil(kraft, "kraft"), null);
  assert.equal(intensitaetsProfil({ sport: "running", steps: [einzeln("interval", 30)] }, "kraft"), null);
  assert.equal(intensitaetsProfil({ sport: "yoga", steps: [einzeln("interval", 30)] }, "z1z2"), null, "Uebungen, auch falsch getippt");
  assert.equal(intensitaetsProfil(null, "z1z2"), null);
  assert.equal(intensitaetsProfil({ sport: "running", steps: [] }, "z1z2"), null);
});

test("Ohne Struktur ein einzelner Balken in der Stufe des Typs — nie bei Kraft, Ruhe, Fixtermin oder ohne Dauer", () => {
  assert.deepEqual(profilOhneStruktur("schwelle", 65), [{ anteil: 1, stufe: "schwelle" }]);
  assert.deepEqual(profilOhneStruktur("z1z2", 40), [{ anteil: 1, stufe: "grundlage" }]);
  for (const typ of ["kraft", "ruhe", "fix", null]) assert.equal(profilOhneStruktur(typ, 40), null, String(typ));
  assert.equal(profilOhneStruktur("hit", null), null);
  assert.equal(profilOhneStruktur("hit", 0), null);
});

test("Symbol: Typ vor Sportart, Sportart aus Titel und Uhr", () => {
  assert.equal(symbolFuer({ titel: "Ruhetag", typ: "ruhe" }), "ruhe");
  assert.equal(symbolFuer({ titel: "Chlauslauf", typ: "wettkampf" }), "wettkampf");
  assert.equal(symbolFuer({ titel: "Kraft leicht: Rumpf", typ: "kraft" }), "kraft");
  assert.equal(symbolFuer({ titel: "Grundlage locker", typ: "z1z2", watchSport: "running" }), "lauf");
  assert.equal(symbolFuer({ titel: "Lockeres Rad (Kadenz-Bloecke)", typ: "z1z2" }), "rad");
  assert.equal(symbolFuer({ titel: "Matchli (freiwillig)", typ: "fix" }), "fussball");
  assert.equal(symbolFuer({ titel: "Vereinstermin", typ: "fix" }), "termin");
  assert.equal(symbolFuer({ titel: "Grundlage locker", typ: "z1z2" }), "allgemein", "ohne Sportart kein geratenes Laufsymbol");
  assert.equal(symbolFuer({ titel: "Rad + Kraft", typ: "z1z2" }), "allgemein", "gemischt");
});

// ── Das Wochenband: Karte, Profil, Stand der Woche ────────────────────────────

const zeile = (date, title, sessionTyp, durationMin, extra = {}) => ({
  date,
  day: "x",
  title,
  detail: "",
  status: "geplant",
  id: `id-${date}-${title}`,
  durationMin,
  sessionTyp,
  slot: "ganztags",
  startTime: null,
  herkunft: "coach",
  wettkaempfe: [],
  gemeinsam: [],
  grob: false,
  watchEligible: true,
  watchStatus: "none",
  ...extra,
});

const HEUTE = "2026-11-25"; // Mittwoch

test("Stand der laufenden Woche: trainiert gegen geplant, die geplanten Minuten der ganzen Woche", () => {
  const band = baueWochenband({
    tage: [zeile(HEUTE, "Ruhetag", "ruhe", 0), zeile("2026-11-26", "Grundlage", "z1z2", 40), zeile("2026-11-28", "Schwelle", "schwelle", 65), zeile("2026-12-01", "Intervalle", "hit", 55)],
    heute: HEUTE,
    budgetStunden: 6,
    rueckblick: [],
    aufzeichnungen: [
      { date: "2026-11-23", durationMin: 41 },
      { date: "2026-11-24", durationMin: 56 },
      { date: "2026-11-22", durationMin: 90 }, // Vorwoche
    ],
    vergangen: [
      { date: "2026-11-23", title: "Grundlage", durationMin: 40, sessionTyp: "z1z2" },
      { date: "2026-11-24", title: "Bossi", durationMin: 55, sessionTyp: "hit" },
      { date: "2026-11-24", title: "Ruhetag", durationMin: 0, sessionTyp: "ruhe" },
      { date: "2026-11-21", title: "Schwelle", durationMin: 65, sessionTyp: "schwelle" }, // Vorwoche
    ],
  });
  assert.deepEqual(band.wochen[0].stand, { trainiertMin: 97, geplantMin: 40 + 55 + 40 + 65 });
  assert.equal(band.wochen[1].stand, null, "nur die laufende Woche hat einen Stand");
  // Ohne Eingaben kein Stand — nichts sieht aus wie null, was unbekannt ist.
  assert.equal(baueWochenband({ tage: [zeile(HEUTE, "Grundlage", "z1z2", 40)], heute: HEUTE, budgetStunden: null, rueckblick: [] }).wochen[0].stand, null);
});

test("Die Einheit traegt Symbol und Profil; ohne Struktur den Balken ihres Typs", () => {
  const profil = [{ anteil: 0.2, stufe: "leicht" }, { anteil: 0.8, stufe: "hart" }];
  const band = baueWochenband({
    tage: [zeile(HEUTE, "Bossi-Variation", "hit", 55, { profil, watchSport: "running" }), zeile("2026-11-26", "Lockeres Rad", "z1z2", 45), zeile("2026-11-27", "Kraft", "kraft", 30)],
    heute: HEUTE,
    budgetStunden: null,
    rueckblick: [],
  });
  const [mi, doTag, fr] = band.wochen[0].tage.slice(2, 5);
  assert.deepEqual(mi.einheiten[0].profil, profil);
  assert.equal(mi.einheiten[0].symbol, "lauf");
  assert.deepEqual(doTag.einheiten[0].profil, [{ anteil: 1, stufe: "grundlage" }]);
  assert.equal(doTag.einheiten[0].symbol, "rad");
  assert.equal(fr.einheiten[0].profil, null);
  assert.equal(fr.einheiten[0].symbol, "kraft");
});

test("Vergangene Tage: eine Karte je geplanter Einheit, ohne Aufzeichnung nicht als ausgefallen", () => {
  const band = baueWochenband({
    tage: [zeile(HEUTE, "Ruhetag", "ruhe", 0)],
    heute: HEUTE,
    budgetStunden: null,
    rueckblick: [
      { date: "2026-11-24", day: "Di", planned: "Bossi-Variation (VO2max)", outcome: "gemacht", actual: "Intervalle 9.8 km, 56 Min" },
      { date: "2026-11-24", day: "Di", planned: "Kraft leicht: Rumpf", outcome: "ausgefallen", actual: null, ohneAufzeichnung: true },
    ],
    aufzeichnungen: [],
    vergangen: [
      { date: "2026-11-24", title: "Bossi-Variation (VO2max)", durationMin: 55, sessionTyp: "hit", watchSport: "running" },
      { date: "2026-11-24", title: "Kraft leicht: Rumpf", durationMin: 30, sessionTyp: "kraft" },
    ],
  });
  const di = band.wochen[0].tage[1];
  assert.equal(di.rueckblickEinheiten.length, 2, "beide Einheiten, nicht nur die letzte");
  assert.deepEqual(
    di.rueckblickEinheiten.map((r) => [r.titel, r.outcome, r.ohneAufzeichnung, r.symbol]),
    [
      ["Bossi-Variation (VO2max)", "gemacht", false, "lauf"],
      ["Kraft leicht: Rumpf", "ausgefallen", true, "kraft"],
    ],
  );
  assert.deepEqual(band.wochen[0].tage[2].rueckblickEinheiten, [], "heute ist nicht vergangen");
});
