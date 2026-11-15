// Die Lastmethode je Aktivitaetstyp.
//
// Die Trainingslast kannte fuer alles dieselbe Formel. Drei Folgen, gefunden in
// der Durchsicht der Testprofile vom 14.11.2026:
//
//   - Eine MX-Einheit mit tiefer Selbsteinschaetzung auf der Uhr zaehlte fast
//     nichts — weniger als das Stretching danach.
//   - Eine MX-Einheit OHNE Selbsteinschaetzung fiel auf den Puls zurueck (den
//     die Grundlagen fuer MX als verzerrt beschreiben) oder auf den Faktor einer
//     lockeren Ausfahrt. Der geplante Fahrtag ebenso.
//   - Stretching trug eine Last: aufgezeichnet ueber den Puls, geplant ueber
//     den Faktor einer lockeren Ausdauereinheit.
//
// Die Regel: Ausdauer ueber Puls, MX ueber Selbsteinschaetzung mal Dauer mit
// einem konservativen Standardwert und einem Boden, Stretching, Mobilitaet und
// Spaziergaenge ohne Last.
import { test } from "node:test";
import assert from "node:assert/strict";
import { activityLoad, lastGrundlage, mxLast } from "../lib/trainingLoad.ts";
import { istLastfrei, istLastfreiTitel } from "../lib/lastfrei.ts";
import { MX_FAHRZEIT_ANTEIL, MX_RENNEN_AUFSCHLAG, MX_STANDARD_RPE, istMxAufzeichnung } from "../lib/mx.ts";
import { baueTrainingsbogen, geplanteLast } from "../lib/trainingsbogen.ts";

const SCHWELLEN = { lthrRun: 170, lthrRide: 160 };
const einheit = (type, title, durationMin, extra = {}) => ({ date: "2026-10-06", type, title, durationMin, avgHr: null, rpe: null, ...extra });
const last = (e) => activityLoad(e, SCHWELLEN);
const nah = (a, b, was) => assert.ok(Math.abs(a - b) < 1e-9, `${was}: ${a} statt ${b}`);

test("Einheiten ohne Last: am Typ der Quelle", () => {
  for (const typ of ["mobility", "Mobilität", "Mobilitaet", "Gehen", "walking", "stretching", "flexibility", "cooldown", "breathwork"]) {
    assert.equal(istLastfrei(typ, "irgendein Titel"), true, typ);
  }
  // Wandern ist Ausdauer, Yoga und Pilates koennen fordern.
  for (const typ of ["Wandern", "hiking", "Yoga", "yoga", "pilates"]) {
    assert.equal(istLastfrei(typ, typ), false, typ);
  }
});

test("Einheiten ohne Last: am Titel, wenn der Typ nichts sagt", () => {
  assert.equal(istLastfrei("other", "Ortsname - Stretching"), true);
  assert.equal(istLastfrei("other", "Ortsname - Stretching nach dem Lauf"), true);
  assert.equal(istLastfrei("Sonstiges", "Dehnen und Blackroll"), true);
  assert.equal(istLastfrei("Sonstiges", "Spaziergang am Abend"), true);
  // Der Typ nennt eine Sportart: dann ist es diese, was auch im Titel steht.
  assert.equal(istLastfrei("running", "Lauf, danach Stretching"), false);
  assert.equal(istLastfrei("running", "Stretching vergessen"), false, "ein Lauf bleibt ein Lauf");
  assert.equal(istLastfrei("strength_training", "Mobility und Kraft"), false);
  assert.equal(istLastfrei("indoor_cycling", "Stretching"), false);
  assert.equal(istLastfrei("other", "Fussballmatch"), false);
  assert.equal(istLastfrei("other", null), false);
  assert.equal(istLastfrei(null, "Stretching"), true);
});

test("Der Titel: das Dehn-Wort muss VOR jedem Wort einer anderen Einheit stehen", () => {
  for (const t of ["Stretching", "Stretching nach dem Lauf", "Stretching nach MX", "Stretching nach dem Test", "Mobilität", "Mobility-Routine", "Dehnen", "Blackroll und Faszien", "Regenerations-Spaziergang"]) {
    assert.equal(istLastfreiTitel(t), true, t);
  }
  for (const t of ["Lockerer Lauf mit Dehnen", "Krafttraining + Mobility", "Rad Z2, danach Stretching", "Lauf-ABC und Mobilisation", "Schwelle 3x8, Auslaufen, Dehnen", "Ruhetag", "Lockere Ausfahrt", "", null]) {
    assert.equal(istLastfreiTitel(t), false, String(t));
  }
  // "dehn" mitten im Wort ist kein Dehnen.
  assert.equal(istLastfreiTitel("Ausdehnung der Grundlage"), false);
});

test("Stretching und Mobilitaet tragen keine Last — auch mit Puls", () => {
  assert.equal(last(einheit("mobility", "Mobilität", 30, { avgHr: 82 })), 0);
  assert.equal(last(einheit("other", "Ortsname - Stretching", 25, { avgHr: 78 })), 0);
  assert.equal(last(einheit("Gehen", "Spaziergang", 60, { avgHr: 95 })), 0);
  // Die Gegenrechnung: dieselbe halbe Stunde hatte ueber den Puls eine Last.
  assert.ok(last(einheit("other", "Freies Training", 30, { avgHr: 82 })) > 5);
});

test("MX ohne Selbsteinschaetzung: der Standardwert, nie der Puls und nie die Pauschale", () => {
  const ohne = last(einheit("motocross_v2", "Ortsname Motocross", 20));
  nah(ohne, (20 / 60) * (MX_STANDARD_RPE / 7) ** 2 * 100, "ohne RPE");
  // Mit Puls dasselbe — der Puls fuehrt bei MX nicht.
  nah(last(einheit("motocross_v2", "Ortsname Motocross", 20, { avgHr: 120 })), ohne, "mit Puls");
  // Die alte Rechnung daneben: Puls 120 gegen die Schwelle 170.
  const alt = (20 / 60) * (120 / 170) ** 2 * 100;
  assert.ok(ohne > alt * 2, `Standardwert ${ohne.toFixed(1)}, alt ueber den Puls ${alt.toFixed(1)}`);
  // Und sie liegt ueber der Pauschale einer lockeren Ausfahrt.
  assert.ok(ohne > lastGrundlage(20) * 2);
});

test("MX mit tiefer Selbsteinschaetzung: nie unter der lockeren Grundlage derselben Dauer", () => {
  const tief = last(einheit("motocross_v2", "Ortsname Motocross", 20, { rpe: 2 }));
  nah(tief, lastGrundlage(20), "RPE 2");
  // Die alte Rechnung: (0.4)² — die Untergrenze der RPE-Umrechnung.
  const alt = (20 / 60) * 0.4 ** 2 * 100;
  assert.ok(alt < lastGrundlage(20) / 2.5, "vorher weniger als die Haelfte der Grundlage");
  // Fuer jede Angabe und jede Dauer gilt der Boden.
  for (const rpe of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    for (const min of [5, 14, 20, 27, 45, 95, 150]) {
      const l = last(einheit("motocross_v2", "Ortsname Motocross", min, { rpe }));
      assert.ok(l >= lastGrundlage(min) - 1e-9, `RPE ${rpe}, ${min} Min: ${l} unter ${lastGrundlage(min)}`);
    }
  }
});

test("MX mit hoher Selbsteinschaetzung rechnet wie bisher, ein Rennen mit Aufschlag", () => {
  const training = last(einheit("motocross_v2", "Ortsname Motocross", 30, { rpe: 8 }));
  nah(training, 0.5 * (8 / 7) ** 2 * 100, "RPE 8");
  const rennen = last(einheit("motocross_v2", "Ortsname Motocross Rennen", 30, { rpe: 8 }));
  nah(rennen, training * (1 + MX_RENNEN_AUFSCHLAG), "Rennen");
  nah(mxLast(30, 8, true), rennen, "mxLast");
});

test("Der Typ der Quelle geht vor dem Titel: ein Lauf als Ersatz fuer MX ist ein Lauf", () => {
  assert.equal(istMxAufzeichnung("running", "Lockerer Lauf (Ersatz für MX)"), false);
  assert.equal(istMxAufzeichnung("strength_training", "Kraft für die Motos"), false);
  assert.equal(istMxAufzeichnung("indoor_cycling", "Rad statt MX"), false);
  assert.equal(istMxAufzeichnung("motocross_v2", "Ortsname Motocross"), true);
  assert.equal(istMxAufzeichnung("other", "Ortsname Mo"), true, "die Kurzform der Uhr");
  assert.equal(istMxAufzeichnung("Sonstiges", "Motocross Streckenzeit Moto 4"), true);
  assert.equal(istMxAufzeichnung("Sonstiges", "Töff-Training"), true, "das Schweizer Wort");
  assert.equal(istMxAufzeichnung("Sonstiges", "Toeff fahren"), true);
  assert.equal(istMxAufzeichnung("Sonstiges", "Fussballmatch"), false);

  // In der Last: der Lauf rechnet ueber seinen Puls, nicht ueber die MX-Formel.
  const lauf = einheit("running", "Lockerer Lauf (Ersatz für MX)", 30, { avgHr: 140, rpe: 5 });
  nah(last(lauf), 0.5 * (140 / 170) ** 2 * 100, "Lauf ueber den Puls");
  assert.notEqual(Math.round(last(lauf)), Math.round(mxLast(30, 5, false)), "sonst unterschiede der Test die Wege nicht");
  // Ohne Angabe bekaeme er sonst die Last einer harten Streckeneinheit.
  const ohneRpe = einheit("running", "Lockerer Lauf (Ersatz für MX)", 30);
  nah(last(ohneRpe), lastGrundlage(30), "Lauf ohne Messung: die Pauschale");
});

test("Von Hand erfasstes Töff-Training: MX mit Boden statt der blossen Angabe", () => {
  const l = last(einheit("Sonstiges", "Töff-Training", 150, { rpe: 3 }));
  nah(l, lastGrundlage(150), "150 Min, RPE 3");
  assert.ok(l > 2.5 * (150 / 60) * (3 / 7) ** 2 * 100, "vorher weniger als die Haelfte");
});

test("Alles andere rechnet unveraendert", () => {
  nah(last(einheit("running", "Dauerlauf", 60, { avgHr: 136 })), (136 / 170) ** 2 * 100, "Lauf ueber Puls");
  nah(last(einheit("cycling", "Ausfahrt", 90, { avgHr: 128 })), 1.5 * (128 / 160) ** 2 * 100, "Rad ueber Puls");
  nah(last(einheit("Fussball", "Match", 90, { rpe: 7 })), 1.5 * 100, "ohne Puls ueber die Selbsteinschaetzung");
  nah(last(einheit("strength_training", "Kraft", 40)), lastGrundlage(40), "ohne alles: die Pauschale");
});

test("Geplante Last: Stretching 0, der Fahrtag wie eine Moto ohne Angabe auf die reine Fahrzeit", () => {
  // Der Plan hat keinen Typ fuer Mobilitaet: das Modell fuehrt sie als lockere Ausdauer.
  assert.equal(geplanteLast(30, "z1z2", "Stretching nach MX"), 0);
  assert.equal(geplanteLast(30, "z1z2", "Stretching nach dem Lauf"), 0);
  assert.equal(geplanteLast(20, "kraft", "Mobility-Routine"), 0);
  // Die Gegenrechnung: ohne den Titel war es die Last einer lockeren halben Stunde.
  assert.equal(geplanteLast(30, "z1z2"), 23);
  assert.equal(geplanteLast(30, "z1z2", "Lockerer Lauf mit Dehnen"), 23);

  // Der Fahrtag: fester Termin, bisher mit dem Faktor einer lockeren Ausfahrt.
  const alt = geplanteLast(90, "fix");
  const neu = geplanteLast(90, "fix", "Motocross Moto-Serie");
  assert.equal(alt, Math.round((90 / 60) * 0.7 * 0.7 * 100), "der alte Wert: der Faktor einer lockeren Ausfahrt");
  assert.equal(neu, Math.round(mxLast(90 * MX_FAHRZEIT_ANTEIL, null, false)));
  assert.ok(neu > alt * 1.8, `${neu} gegen ${alt}`);
  // Nennt die Zeile ihre Arbeitszeit, ist das die Fahrzeit.
  assert.equal(geplanteLast(90, "fix", "Motocross Moto-Serie", 60), Math.round(mxLast(60, null, false)));
  // Mehr als die Dauer kann sie nicht sein.
  assert.equal(geplanteLast(90, "fix", "Motocross Moto-Serie", 200), Math.round(mxLast(90, null, false)));

  // Kein Fahrtag: der Ersatz-Lauf, das Stretching danach, ein Ruhetag.
  assert.equal(geplanteLast(30, "z1z2", "Lockerer Lauf (Ersatz für MX)"), 23);
  assert.equal(geplanteLast(60, "ruhe", "Ruhetag nach MX"), 0);
  // Ein Rennen bleibt ein Wettkampf (eigener Typ, eigener Faktor).
  assert.equal(geplanteLast(60, "wettkampf", "Motocross Rennen"), 100);
  // Ohne Dauer keine Last, wie bisher.
  assert.equal(geplanteLast(null, "fix", "Motocross Moto-Serie"), 0);
});

test("Im Trainingsbogen: das Stretching nach dem Fahrtag zaehlt nichts, der Fahrtag viel", () => {
  const heute = "2026-10-06";
  const bogen = baueTrainingsbogen({
    einheiten: [einheit("running", "Dauerlauf", 50, { avgHr: 135, date: "2026-10-05" })],
    settings: SCHWELLEN,
    heute,
    plan: [
      { date: "2026-10-10", title: "Motocross Moto-Serie", durationMin: 90, sessionTyp: "fix" },
      { date: "2026-10-10", title: "Stretching nach MX", durationMin: 30, sessionTyp: "z1z2" },
      { date: "2026-10-11", title: "Lockere Rad-Grundlage", durationMin: 45, sessionTyp: "z1z2" },
    ],
    rennen: null,
  });
  assert.ok(bogen);
  const tag = bogen.wochen.flatMap((w) => w.tageDetail).find((t) => t.date === "2026-10-10");
  assert.ok(tag, "der Samstag steht im Bogen");
  const nach = Object.fromEntries(tag.einheiten.map((e) => [e.titel, e.last]));
  assert.equal(nach["Stretching nach MX"], 0);
  assert.equal(nach["Motocross Moto-Serie"], Math.round(mxLast(90 * MX_FAHRZEIT_ANTEIL, null, false)));
  assert.equal(tag.last, nach["Motocross Moto-Serie"]);
});

test("Die Fahrzeit einer geplanten MX-Einheit erreicht den Trainingsbogen — und das Dashboard gibt sie mit", async () => {
  const heute = "2026-10-06";
  const plan = (arbeitMin) => [{ date: "2026-10-10", title: "Motocross Moto-Serie", durationMin: 90, sessionTyp: "fix", arbeitMin }];
  const last = (arbeitMin) => {
    const bogen = baueTrainingsbogen({ einheiten: [einheit("running", "Dauerlauf", 50, { avgHr: 135, date: "2026-10-05" })], settings: SCHWELLEN, heute, plan: plan(arbeitMin), rennen: null });
    return bogen.wochen.flatMap((w) => w.tageDetail).find((t) => t.date === "2026-10-10").last;
  };
  // Mit der Fahrzeit der Zeile (vier Motos), nicht mit dem Anteil der Dauer.
  assert.equal(last(40), Math.round(mxLast(40, null, false)));
  assert.notEqual(last(40), last(null));
  // Das Dashboard reicht arbeit_min der Planzeile durch.
  const { readFileSync } = await import("node:fs");
  const seite = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.ok(seite.includes("sessionTyp: t.sessionTyp ?? null, arbeitMin: t.arbeitMin ?? null }"), "app/page.tsx gibt arbeitMin an den Trainingsbogen");
});
