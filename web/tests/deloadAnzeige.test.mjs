// In der Deloadwoche sagte die App zweimal das Gegenteil.
//
// Zwei getrennte Symptome, EINE Ursache: die Phasen-Rotation
// (derivedMesocycleWeek, 4er-Rhythmus ab Anmeldedatum) und die Zyklus-Lage
// (zyklusLage, zaehlt Zyklen bis zur Deloadwoche) treffen sich nicht — und in
// JEDER Deloadwoche liefert die Rotation ausgerechnet Woche 1, also die
// HIT-Blockwoche.
//
//  1. Der Framework-Block enthielt woertlich beides: "Phase: HIT-Block,
//     70–80 % Volumen, bis 5 HIT-Einheiten — Reizsetzung" und wenige Zeilen
//     darunter "DELOADWOCHE. Volumen um 30-35 % senken (also auf 65-70 %)".
//     Zwei widersprechende Volumenvorgaben im selben Prompt.
//  2. Dashboard und /plan zeigten "Zyklus-Woche 1/4" — der Athlet las
//     "Reizsetzung", waehrend der Plan das Volumen senkte.
//
// Die Zaehler bleiben bewusst getrennt: sie anzugleichen wuerde Deload- und
// Testtermine lebender Konten verschieben (siehe Kommentar an istBlockwoche in
// lib/zyklus.ts). Korrigiert ist die Ausgabe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { zyklusLage } = await import("../lib/zyklus.ts");
const { derivedMesocycleWeek } = await import("../lib/zyklus.ts");
const { buildFrameworkContext, mesocyclePhase } = await import("../lib/framework.ts");
const { zyklusAnzeige } = await import("../lib/plan.ts");

// Ein Anmeldedatum, dessen 12. Woche auf einen bekannten Tag faellt.
const ANMELDUNG = new Date("2026-06-01T12:00:00Z");
function wocheNach(n) {
  const d = new Date(ANMELDUNG.getTime() + n * 7 * 24 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

test("die Ursache besteht weiterhin — sie wird nur nicht mehr ausgegeben", async (t) => {
  // Ohne diesen Nachweis koennte der Test gruen sein, weil jemand die Zaehler
  // doch angeglichen hat — dann wuerde er etwas anderes pruefen als gedacht.
  const deloadWoche = [...Array(20).keys()].find((n) => zyklusLage(ANMELDUNG, wocheNach(n), "amateur").testwoche);
  assert.ok(deloadWoche !== undefined, "in 20 Wochen keine Deloadwoche gefunden");

  await t.test("in der Deloadwoche zeigt die Rotation Woche 1", () => {
    assert.equal(derivedMesocycleWeek(ANMELDUNG, wocheNach(deloadWoche)), 1);
  });

  await t.test("und Woche 1 ist die Blockwoche", () => {
    assert.match(mesocyclePhase(1, "amateur").label, /Block/i);
  });
});

test("die Anzeige nennt die Deloadwoche beim Namen", async (t) => {
  const deload = [...Array(20).keys()].find((n) => zyklusLage(ANMELDUNG, wocheNach(n), "amateur").testwoche);
  const profil = { memberSince: ANMELDUNG, level: "amateur", planPhaseLabel: null };

  await t.test("statt 'Zyklus-Woche 1/4'", () => {
    const t1 = zyklusAnzeige(profil, wocheNach(deload));
    assert.equal(t1, " · Deloadwoche");
    assert.equal(/Zyklus-Woche/.test(t1), false);
  });

  await t.test("ausserhalb bleibt alles wie bisher", () => {
    // Regression: der Zusatz darf sich nur in der Deloadwoche aendern.
    for (let n = 0; n < 20; n++) {
      if (n === deload) continue;
      const woche = derivedMesocycleWeek(ANMELDUNG, wocheNach(n));
      assert.equal(zyklusAnzeige(profil, wocheNach(n)), ` · Zyklus-Woche ${woche}/4`, `Woche +${n}`);
    }
  });

  await t.test("und mit eigener Coach-Phase gibt es gar keinen Zusatz", () => {
    // Hat der Coach selbst eine Phase bestimmt, ist die Rotation bedeutungslos
    // — das galt vorher schon und muss weiter gelten.
    const mitPhase = { ...profil, planPhaseLabel: "Regenerationswoche" };
    assert.equal(zyklusAnzeige(mitPhase, wocheNach(deload)), "");
    assert.equal(zyklusAnzeige(mitPhase, wocheNach(1)), "");
  });
});

test("auch der Fokus auf dem Bildschirm gilt", async (t) => {
  // Der erste Anlauf hat nur den Prompt bereinigt. Auf dem Bildschirm blieb
  // phase.focus unveraendert — und weil daneben jetzt " · Deloadwoche" steht,
  // war der Widerspruch danach SICHTBARER als vorher.
  const { phasenAnzeige, DELOAD_FOKUS } = await import("../lib/plan.ts");
  const deload = [...Array(20).keys()].find((n) => zyklusLage(ANMELDUNG, wocheNach(n), "amateur").testwoche);
  const profil = { memberSince: ANMELDUNG, level: "amateur", planPhaseLabel: null };
  const roh = mesocyclePhase(1, "amateur");

  await t.test("in der Deloadwoche wird der Rotations-Fokus ersetzt", () => {
    const p = phasenAnzeige(profil, roh, wocheNach(deload));
    assert.equal(p.label, roh.label, "das Label bleibt");
    assert.equal(p.focus, DELOAD_FOKUS);
    assert.equal(/70–80 %|70-80 %|HIT-Einheiten/.test(p.focus), false);
  });

  await t.test("ersetzt, nicht geleert — leer waere nur weniger falsch", () => {
    assert.ok(phasenAnzeige(profil, roh, wocheNach(deload)).focus.length > 10);
  });

  await t.test("ausserhalb bleibt der Fokus unveraendert", () => {
    for (let n = 0; n < 20; n++) {
      if (n === deload) continue;
      assert.deepEqual(phasenAnzeige(profil, roh, wocheNach(n)), roh, `Woche +${n}`);
    }
  });

  await t.test("und mit eigener Coach-Phase wird gar nichts ersetzt", () => {
    const mitPhase = { ...profil, planPhaseLabel: "Regenerationswoche" };
    assert.deepEqual(phasenAnzeige(mitPhase, roh, wocheNach(deload)), roh);
  });

  await t.test("wer die Phase zeigt, leitet sie ab — und keiner rendert sie roh", () => {
    // Genau hier war die Luecke: /profil rief nicht einmal zyklusAnzeige auf.
    // Seit dem Umbau vom 04.09.2026 zeigt /profil die Phase gar nicht mehr —
    // sie steht auf dem Dashboard und auf /plan, und dieselbe Aussage an drei
    // Stellen war ueberhaupt erst der Grund, warum sie auseinanderlaufen
    // konnte. Der Waechter prueft deshalb beides: die zwei Seiten MIT Phase
    // leiten sie ab, und KEINE Seite rendert sie roh.
    for (const datei of ["../app/page.tsx", "../app/plan/page.tsx"]) {
      const s = readFileSync(new URL(datei, import.meta.url), "utf8");
      assert.match(s, /phasenAnzeige\(profile, phase\)/, `${datei} leitet die Phase nicht ab`);
    }
    for (const datei of ["../app/page.tsx", "../app/plan/page.tsx", "../app/profil/page.tsx"]) {
      const s = readFileSync(new URL(datei, import.meta.url), "utf8");
      assert.equal(/\{phase\.focus\}/.test(s), false, `${datei} rendert phase.focus roh`);
      assert.equal(/\{phase\.label\}/.test(s), false, `${datei} rendert phase.label roh`);
    }
  });
});

test("der Makro-Ausblick widerspricht sich nicht mehr", async (t) => {
  // Die zweite Stelle im SELBEN Prompt: der Ausblick rendert Label UND Fokus
  // aus derselben Rotation — "Woche +0: HIT-Block — 70-80 % Volumen" direkt
  // unter "DELOADWOCHE. Volumen um 30-35 % senken".
  const s = readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8");
  const i = s.indexOf("function buildMacroOutlook");
  const rumpf = s.slice(i, i + 2600);

  await t.test("weekOffset 0 bekommt in der Deloadwoche den Deload-Fokus", () => {
    assert.match(rumpf, /const inDeload = zyklusLage\(profile\.memberSince, today, profile\.level\)\.testwoche;/);
    assert.match(rumpf, /offset === 0 && inDeload \? DELOAD_FOKUS : phase\.focus/);
  });

  await t.test("aber nur weekOffset 0 — die Folgewochen sind keine Deloadwoche", () => {
    assert.equal(/offset <= 1 && inDeload|inDeload \? DELOAD_FOKUS : phase\.focus\s*\)/.test(rumpf), false);
  });
});

test("der Framework-Block nennt in der Deloadwoche nur EINE Volumenvorgabe", async (t) => {
  const lage = (heute) => ({ zyklus: zyklusLage(ANMELDUNG, heute, "amateur"), lager: null, test: null });
  const deload = [...Array(20).keys()].find((n) => zyklusLage(ANMELDUNG, wocheNach(n), "amateur").testwoche);

  const inDeload = buildFrameworkContext(
    "laufsport",
    "amateur",
    mesocyclePhase(1, "amateur"),
    [],
    wocheNach(deload),
    lage(wocheNach(deload)),
  );

  await t.test("die Deload-Ansage steht da", () => {
    assert.match(inDeload, /DELOADWOCHE/);
    assert.match(inDeload, /30-35 %/);
  });

  await t.test("aber die Phasen-Zeile nennt keine zweite Staffelung mehr", () => {
    const phasenZeile = inDeload.split("\n").find((z) => z.includes("Phase:"));
    assert.ok(phasenZeile, "keine Phasen-Zeile gefunden");
    assert.equal(/70–80 %|70-80 %/.test(phasenZeile), false, `widersprechende Volumenvorgabe: ${phasenZeile}`);
    assert.equal(/HIT-Einheiten/.test(phasenZeile), false, `Reizvorgabe in der Deloadwoche: ${phasenZeile}`);
  });

  await t.test("das Label bleibt, damit die Phase erkennbar ist", () => {
    assert.match(inDeload, /Phase: /);
  });

  await t.test("Regression: ausserhalb der Deloadwoche steht der Fokus weiter da", () => {
    const normal = buildFrameworkContext(
      "laufsport",
      "amateur",
      mesocyclePhase(1, "amateur"),
      [],
      wocheNach(deload === 0 ? 1 : 0),
      lage(wocheNach(deload === 0 ? 1 : 0)),
    );
    const phasenZeile = normal.split("\n").find((z) => z.includes("Phase:"));
    assert.match(phasenZeile, /HIT-Einheiten|Reizsetzung|%/, `Fokus fehlt: ${phasenZeile}`);
  });

  await t.test("und ohne Zyklus-Angabe aendert sich gar nichts", () => {
    // Der haeufigste Aufruf im Chat kommt ohne makro — er darf nicht
    // versehentlich in den Deload-Zweig fallen.
    const ohne = buildFrameworkContext("laufsport", "amateur", mesocyclePhase(1, "amateur"), [], wocheNach(0));
    const phasenZeile = ohne.split("\n").find((z) => z.includes("Phase:"));
    assert.match(phasenZeile, /,/, `Fokus fehlt: ${phasenZeile}`);
  });
});
