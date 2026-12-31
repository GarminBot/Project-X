// Die Abbildung eines WatchPlans auf ein Ziel — Nullprobe fuer Garmin,
// sichtbare Verluste fuer alles andere, Fallback-Kette der Steuergroessen.
//
// Reine Funktionen, kein Netz, keine Datenbank.
import { test } from "node:test";
import assert from "node:assert/strict";

const { bildeAb, schreibeWiederholungenAus, verlusteKurz, offenerSchrittText } = await import("../lib/uhr/abbildung.ts");
const { FIT, GARMIN, KALENDER } = await import("../lib/uhr/faehigkeiten.ts");
const { schrittMass } = await import("../lib/uhr/garminGemeinsam.ts");
const { PCT_LTHR, PCT_FTP, hfZone, wattZone } = await import("../lib/uhr/zielUmrechnung.ts");

const LAUF = {
  sport: "running",
  steps: [
    { kind: "single", stepType: "warmup", durationMinutes: 10, target: { type: "heart_rate", min: 120, max: 140 } },
    {
      kind: "repeat",
      iterations: 2,
      description: "Hauptsatz",
      steps: [
        { kind: "single", stepType: "interval", distanceMeters: 800, target: { type: "pace", min: 4, max: 4.5 } },
        { kind: "single", stepType: "recovery", durationMinutes: 2 },
      ],
    },
    { kind: "single", stepType: "cooldown", durationMinutes: 0.5, target: { type: "power", min: 200, max: 250 } },
  ],
};
const KRAFT = {
  sport: "strength",
  steps: [
    { kind: "repeat", iterations: 3, steps: [
      { kind: "single", stepType: "interval", durationMinutes: 1, description: "Plank" },
      { kind: "single", stepType: "rest", durationMinutes: 1, description: "Pause" },
    ] },
  ],
};
const nurPuls = { ...GARMIN, kennung: "test", label: "Testuhr", ziele: new Set(["heart_rate"]) };
const nurPace = { ...GARMIN, label: "Pace-Uhr", ziele: new Set(["pace"]) };
const nurWatt = { ...GARMIN, label: "Watt-Gerät", ziele: new Set(["power"]) };
const arten = (v) => v.map((x) => x.art);

test("Garmin ist die Nullprobe", async (t) => {
  await t.test("jeder Plan ohne offenen Schritt kommt unveraendert heraus", () => {
    for (const plan of [LAUF, KRAFT, { sport: "cycling", steps: [{ kind: "single", stepType: "interval", durationMinutes: 60 }] }]) {
      const ab = bildeAb(plan, GARMIN, { ftpWatts: 250, lthrRun: 170 });
      assert.deepEqual(ab.plan, plan);
      assert.deepEqual(ab.verluste, []);
      assert.equal(ab.unmoeglich, null);
    }
  });

  await t.test("auch ganz ohne Schwellen — die Kette laeuft bei Garmin nie an", () => {
    assert.deepEqual(bildeAb(LAUF, GARMIN, null).plan, LAUF);
  });

  await t.test("eine Startzeit wird als Verlust gemeldet, aendert den Plan aber nicht", () => {
    const ab = bildeAb(LAUF, GARMIN, null, { startTime: "18:30" });
    assert.deepEqual(ab.plan, LAUF);
    assert.deepEqual(arten(ab.verluste), ["uhrzeit"]);
    assert.match(ab.verluste[0].text, /18:30.*kennt nur den Tag/);
  });

  await t.test("ein Schritt auf Tastendruck bleibt einer, sein Mass faellt ohne Verlust weg", () => {
    const rennen = { kind: "single", stepType: "interval", durationMinutes: 35, offen: true, description: "Rennen" };
    const ab = bildeAb({ sport: "running", steps: [rennen] }, GARMIN, null);
    assert.deepEqual(ab.plan.steps, [{ kind: "single", stepType: "interval", offen: true, description: "Rennen" }]);
    assert.deepEqual([ab.verluste, ab.unmoeglich], [[], null]);
  });

  await t.test("ein Schritt ohne jede Angabe scheitert beim Bauen — mit demselben Text wie die Abbildung fuer andere Geraete", () => {
    const schritt = { kind: "single", stepType: "interval", description: "offen" };
    const text = offenerSchrittText(schritt, "Schritt 1");
    assert.match(text, /"offen" \(Schritt 1\) hat weder eine Dauer noch eine Distanz/);
    assert.throws(() => schrittMass(schritt, "Schritt 1"), { message: text });
    assert.equal(bildeAb({ sport: "running", steps: [schritt] }, { ...GARMIN, offeneSchritte: false }, null).unmoeglich, text);
  });
});

test("FIT: Wiederholungen ausgeschrieben, Blockname und Termin als Verlust", async (t) => {
  await t.test("die Verluste stehen da", () => {
    const ab = bildeAb(LAUF, FIT, null);
    assert.deepEqual(arten(ab.verluste), ["blockname", "wiederholung-ausgeschrieben", "termin"]);
    assert.match(ab.verluste[0].text, /„Hauptsatz“/);
    assert.match(ab.verluste[1].text, /2× Wiederholung.*4 einzelne Schritte/);
    assert.equal(ab.unmoeglich, null);
  });

  await t.test("der Plan ist flach und traegt i/n vor den Schrittnamen", () => {
    const ab = bildeAb(LAUF, FIT, null);
    assert.deepEqual(
      ab.plan.steps.map((s) => [s.kind, s.stepType, s.description ?? null]),
      [
        ["single", "warmup", null],
        ["single", "interval", "1/2"],
        ["single", "recovery", "1/2"],
        ["single", "interval", "2/2"],
        ["single", "recovery", "2/2"],
        ["single", "cooldown", null],
      ],
    );
    // Ziele bleiben: FIT nimmt Puls, Watt und Pace.
    assert.deepEqual(ab.plan.steps[1].target, { type: "pace", min: 4, max: 4.5 });
    assert.deepEqual(ab.plan.steps[5].target, { type: "power", min: 200, max: 250 });
  });

  await t.test("schreibeWiederholungenAus ist die Funktion, die der Encoder nutzt", () => {
    assert.deepEqual(
      schreibeWiederholungenAus(KRAFT.steps).map((s) => s.description),
      ["1/3 Plank", "1/3 Pause", "2/3 Plank", "2/3 Pause", "3/3 Plank", "3/3 Pause"],
    );
    // Runden werden auf 1..50 begrenzt, wie bisher im Encoder.
    assert.equal(schreibeWiederholungenAus([{ kind: "repeat", iterations: 99, steps: [KRAFT.steps[0].steps[0]] }]).length, 50);
    assert.equal(schreibeWiederholungenAus([{ kind: "repeat", iterations: 0, steps: [KRAFT.steps[0].steps[0]] }]).length, 1);
  });

  await t.test("ein Schrittname ueber 30 Zeichen wird gekuerzt und gemeldet", () => {
    const plan = { sport: "strength", steps: [{ kind: "single", stepType: "interval", durationMinutes: 1, description: "Ein wirklich sehr langer Übungsname mit Zusatz" }] };
    const ab = bildeAb(plan, FIT, null);
    assert.equal(ab.plan.steps[0].description.length, 30);
    assert.ok(ab.verluste.some((v) => v.art === "schrittname-gekuerzt"));
  });

  await t.test("ein offener Schritt ist in der Datei erlaubt", () => {
    const ab = bildeAb({ sport: "running", steps: [{ kind: "single", stepType: "interval" }] }, FIT, null);
    assert.equal(ab.unmoeglich, null);
  });
});

test("Kalender: Struktur und Ziele kommen nicht an — und das steht da", () => {
  const ab = bildeAb(LAUF, KALENDER, { lthrRun: 170 });
  assert.equal(ab.verluste[0].art, "struktur");
  assert.ok(ab.verluste.filter((v) => v.art === "ziel-entfaellt").length >= 3, "jedes Ziel entfaellt einzeln und sichtbar");
  for (const s of ab.plan.steps) if (s.kind === "single") assert.equal(s.target, undefined);
});

test("Fallback-Kette der Steuergroessen", async (t) => {
  await t.test("Zonentabellen sind die aus /analytics", () => {
    assert.deepEqual(PCT_LTHR, { z1: 0.81, z2: 0.89, z3: 0.94, z4: 0.99 });
    assert.deepEqual([...PCT_FTP], [0.55, 0.75, 0.9, 1.05, 1.2, 1.5]);
    assert.equal(hfZone(0.81), 1);
    assert.equal(hfZone(0.82), 2);
    assert.equal(hfZone(1.2), 5);
    assert.equal(wattZone(0.8), 3);
    assert.equal(wattZone(1.0), 4);
    assert.equal(wattZone(1.6), 7);
  });

  await t.test("Watt → Puls ueber die Zone (Rad, FTP 250, LTHR 170)", () => {
    const plan = { sport: "cycling", steps: [{ kind: "single", stepType: "interval", durationMinutes: 20, target: { type: "power", min: 200, max: 250 } }] };
    const ab = bildeAb(plan, nurPuls, { ftpWatts: 250, lthrRide: 170 });
    // 200/250 = 0.8 -> Coggan 3, 250/250 = 1.0 -> Coggan 4; Pulszonen 3-4 =
    // [0.89, 0.99] x 170 = 151-168.
    assert.deepEqual(ab.plan.steps[0].target, { type: "heart_rate", min: 151, max: 168 });
    assert.equal(ab.verluste[0].art, "ziel-umgerechnet");
    assert.match(ab.verluste[0].text, /Watt 200-250 → Puls 151-168 über Zonen 3-4/);
    assert.match(ab.verluste[0].text, /nimmt keine Watt-Ziele/);
  });

  await t.test("Pace → Puls (Laufen, Schwellenpace 4:30, LTHR 175)", () => {
    const plan = { sport: "running", steps: [{ kind: "single", stepType: "interval", distanceMeters: 800, target: { type: "pace", min: 4, max: 4.5 } }] };
    const ab = bildeAb(plan, nurPuls, { lthrRun: 175, thresholdPaceMinPerKm: 4.5 });
    // 4:30 = Schwelle (1.0 -> Zone 4), 4:00 = 1.125 -> Zone 5; Puls 4-5 =
    // [0.94, 1.06] x 175 = 165-186.
    assert.deepEqual(ab.plan.steps[0].target, { type: "heart_rate", min: 165, max: 186 });
    assert.match(ab.verluste[0].text, /Pace 4:00-4:30 → Puls 165-186 über Zonen 4-5/);
  });

  await t.test("Watt → Pace (Laufen, Stryd-CP 300, Schwellenpace 4:30)", () => {
    const plan = { sport: "running", steps: [{ kind: "single", stepType: "interval", durationMinutes: 10, target: { type: "power", min: 240, max: 270 } }] };
    const ab = bildeAb(plan, nurPace, { strydCpWatts: 300, thresholdPaceMinPerKm: 4.5 });
    // Anteile 0.8-0.9: Pace = 4.5/0.9 = 5.00 (schnell) bis 4.5/0.8 = 5.63 (langsam).
    assert.deepEqual(ab.plan.steps[0].target, { type: "pace", min: 5, max: 5.63 });
    assert.match(ab.verluste[0].text, /proportional zur Geschwindigkeit/);
  });

  await t.test("Puls → Watt ueber die Zone (Rad, LTHR 170, FTP 250)", () => {
    const plan = { sport: "cycling", steps: [{ kind: "single", stepType: "interval", durationMinutes: 30, target: { type: "heart_rate", min: 140, max: 155 } }] };
    const ab = bildeAb(plan, nurWatt, { ftpWatts: 250, lthrRide: 170 });
    // 140/170 = 0.82 -> Zone 2, 155/170 = 0.91 -> Zone 3; Coggan 2-3 =
    // [0.55, 0.9] x 250 = 138-225.
    assert.deepEqual(ab.plan.steps[0].target, { type: "power", min: 138, max: 225 });
    assert.match(ab.verluste[0].text, /Puls 140-155 → Watt 138-225 über Zonen 2-3/);
  });

  await t.test("Watt auf dem Rad wird NIE zu Pace", () => {
    const plan = { sport: "cycling", steps: [{ kind: "single", stepType: "interval", durationMinutes: 10, target: { type: "power", min: 200, max: 250 } }] };
    const ab = bildeAb(plan, nurPace, { ftpWatts: 250, thresholdPaceMinPerKm: 4.5 });
    assert.equal(ab.plan.steps[0].target, undefined);
    assert.equal(ab.verluste[0].art, "ziel-entfaellt");
  });

  await t.test("fehlt die Schwelle, entfaellt das Ziel — mit Grund, der Schritt bleibt", () => {
    const plan = { sport: "cycling", steps: [{ kind: "single", stepType: "interval", durationMinutes: 20, target: { type: "power", min: 200, max: 250 } }] };
    const ab = bildeAb(plan, nurPuls, null);
    assert.equal(ab.plan.steps[0].target, undefined);
    assert.equal(ab.plan.steps[0].durationMinutes, 20);
    assert.deepEqual(arten(ab.verluste), ["ziel-entfaellt"]);
    assert.match(ab.verluste[0].text, /entfällt.*keine Schwellenwerte hinterlegt.*bleibt ohne Ziel/);
  });

  await t.test("in einem Wiederholungsblock wird jedes Kind einzeln umgerechnet", () => {
    const ab = bildeAb(LAUF, nurPuls, { lthrRun: 175, thresholdPaceMinPerKm: 4.5, strydCpWatts: 300 });
    assert.equal(ab.plan.steps[1].kind, "repeat");
    assert.equal(ab.plan.steps[1].steps[0].target.type, "heart_rate");
    assert.ok(ab.verluste.some((v) => /^Schritt 2\.1:/.test(v.text)));
    // Der Cooldown mit Watt-Ziel ebenso (Stryd-CP 300: 200-250 = 0.67-0.83 ->
    // Coggan 2-3 -> Puls [0.81, 0.94] x 175 = 142-165).
    assert.deepEqual(ab.plan.steps[2].target, { type: "heart_rate", min: 142, max: 165 });
  });
});

test("verlusteKurz: eine Zeile, ohne die Schritt-Praefixe", () => {
  assert.equal(verlusteKurz([]), null);
  assert.equal(
    verlusteKurz([
      { art: "blockname", text: "Schritt 2: der Blockname fehlt." },
      { art: "termin", text: "Kein Tag." },
    ]),
    "der Blockname fehlt. · Kein Tag.",
  );
});
