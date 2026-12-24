// Koppeltraining: eine Einheit, zwei Sportarten (lib/uhr/koppel.ts).
//
// DER ANLASS: „Krafttraining (Maximalkraft) + Lockere Ausfahrt“ vom 07.11.2026
// lag ganz als Rad auf der Uhr, die Kniebeugen als Zeitschritte ohne
// Wiederholungen. Die Titel unten stehen so in der Produktion.
//
// Reine Funktionen, kein Netz, keine Datenbank. Der Weg bis zur Uhr steht in
// tests/uhrTraining.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { abschnitte, istKoppel, koppelSportarten, leereRueckkehr, mitAusklang, mitSportarten } = await import("../lib/uhr/koppel.ts");
const { bildeAb, zielHinweise } = await import("../lib/uhr/abbildung.ts");
const { FIT, GARMIN, KALENDER } = await import("../lib/uhr/faehigkeiten.ts");
const { normalisiereSchritte, geschaetzteMinuten, strukturBefunde, uhrNachbesserungNoetig } = await import("../lib/uhr/strukturPruefung.ts");
const { bereinigeZiele, zielePlausibel } = await import("../lib/uhr/zielPlausibilitaet.ts");
const { pruefeKraftStruktur } = await import("../lib/uhrStrukturTreue.ts");
const { baueTraining, trainingVerluste } = await import("../lib/uhr/garminTraining.ts");
const { kraftVerluste } = await import("../lib/uhr/garminKraft.ts");
const { nimmtMehrsport } = await import("../lib/uhr/garminGeraete.ts");
const { baueAufbau } = await import("../lib/uhr/aufbau.ts");
const { strukturZeilen } = await import("../lib/uhr/pushAufgegeben.ts");
const { einheitNachricht } = await import("../lib/planRender.ts");
const { bewerteEntwurf, koppelRegel } = await import("../lib/watchStepGen.ts");
const { NOE_GEKOPPELT } = await import("./uhrStrukturFaelle.mjs");

const ID = "11111111-1111-4111-8111-111111111111";
const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const einzeln = (stepType, durationMinutes, mehr = {}) => ({ kind: "single", stepType, durationMinutes, ...mehr });
const kraft = (stepType, durationMinutes, mehr = {}) => einzeln(stepType, durationMinutes, { ...mehr, sport: "strength" });
const PULS = { type: "heart_rate", min: 125, max: 140 };

/** Rad, dann Kraft — auf einer Planzeile mit Rad als Sportart. */
const RAD_KRAFT = {
  sport: "cycling",
  steps: [
    einzeln("warmup", 10, { target: PULS, description: "Einrollen, 85-95 U/min" }),
    { kind: "repeat", iterations: 5, steps: [einzeln("interval", 5, { target: PULS, description: "95-105 U/min" }), einzeln("recovery", 3, { description: "frei" })] },
    einzeln("cooldown", 5, { description: "Ausrollen" }),
    kraft("warmup", 5, { description: "Mobilisieren" }),
    {
      kind: "repeat",
      iterations: 4,
      steps: [
        kraft("interval", 0.75, { description: "Kniebeuge schwer", uebung: "Kniebeuge", hinweis: "kontrolliert absenken", reps: 4, gewichtKg: 80 }),
        kraft("rest", 2.5, { description: "Satzpause" }),
      ],
    },
    { kind: "repeat", iterations: 3, steps: [kraft("interval", 1, { description: "Plank", uebung: "Plank" }), kraft("rest", 1)] },
  ],
};

// ── Erkennen ────────────────────────────────────────────────────────────────

test("die Titel aus der Produktion werden erkannt", () => {
  const faelle = [
    ["Krafttraining (Maximalkraft) + Lockere Ausfahrt — Kadenz-Blöcke", ["strength", "cycling"]],
    ["Rad-Grundlage + Rumpf/Athletik", ["cycling", "strength"]],
    ["Kraft Rumpf und lockeres Rad — Fahrtspiel im Z2-Deckel", ["strength", "cycling"]],
    ["Lockerer Lauf + Griffkraft", ["running", "strength"]],
    ["Rad mit Koppellauf", ["cycling", "running"]],
    ["Koppeltraining Rad/Lauf", ["cycling", "running"]],
    ["Brick: 60 Min Rad, 20 Min Lauf", ["cycling", "running"]],
    ["Schwimmen + Rad + Lauf", ["swimming", "cycling", "running"]],
    ["Lauf- und Krafttraining", ["running", "strength"]],
  ];
  for (const [titel, arten] of faelle) assert.deepEqual(koppelSportarten(titel), arten, titel);
  assert.deepEqual(koppelSportarten(NOE_GEKOPPELT.titel, NOE_GEKOPPELT.detail), ["strength", "cycling"]);
});

test("aus der Beschreibung: nur, wenn sie von dieser Einheit spricht", () => {
  assert.deepEqual(koppelSportarten("Koppeltraining", "60 Min Rad locker, danach 20 Min Lauf im Renntempo."), ["cycling", "running"]);
  assert.deepEqual(koppelSportarten("Rad-Grundlage 90 Min", "75 Min locker, direkt danach 15 Min Koppellauf."), ["cycling", "running"]);
  assert.deepEqual(koppelSportarten("Triathlon-Simulation", "400 m Schwimmen, 20 km Rad, 5 km Lauf."), ["swimming", "cycling", "running"]);
  assert.equal(koppelSportarten("Lockerer Lauf", "45 Min Z2. Beine schonen fürs Koppeltraining am Samstag (Rad + Lauf)."), null);
  assert.equal(koppelSportarten("Rad-Grundlage", "Heute ohne Koppellauf, 90 Min locker."), null);
  assert.equal(koppelSportarten("Koppellauf 20 Min", "Direkt nach dem Rad vom Morgen, locker."), null, "der Lauf allein ist der zweite Termin des Tages");
  assert.equal(koppelSportarten("Lockerer Lauf", "45 Min Z2, gestern war Krafttraining."), null);
});

test("im Zweifel nein: Zielgruppen, Kraftausdauer auf dem Rad, eine Wahl, fremde Sportarten", () => {
  for (const titel of [
    "Radspezifische Kraft: K3 + Grundlage",
    "Kraft für Radfahrer",
    "Kraft und Stabi für Radfahrer",
    "Mobility für Radfahrer + Kraft",
    "Kraftausdauer (K3) + Grundlage",
    "Kraft-Ausdauer am Berg + lockerer Lauf",
    "Rad mit Kraftblöcken",
    "Rad locker mit Kraft am Berg",
    "Rad oder Lauf locker",
    "Lauf/Rad locker",
    "Rad oder Lauf + Kraft",
    "Kraft: Grundlagen + Plyometrie Stufe 1",
    "MX-Kraftausdauer (Moto-Serie) + Rad-Grundlage",
    "Fussball + Kraft",
    "Lauf + Mobility",
    "Long Run + Strides",
    "Laufen (locker) + 4 Steigerungen",
    "Longrun mit Entkopplung",
    "Locker aufs Rad statt Laufen — linke Wade",
    "Grundlage 60 Min",
    "",
  ]) {
    assert.equal(koppelSportarten(titel), null, titel);
  }
});

// ── Die Teile ───────────────────────────────────────────────────────────────

test("eine Einheit mit einer Sportart ist ein einziger Teil und bekommt kein neues Feld", () => {
  const lauf = { sport: "running", steps: [einzeln("warmup", 10), einzeln("interval", 30)] };
  assert.equal(istKoppel(lauf), false);
  assert.deepEqual(abschnitte(lauf), [{ sport: "running", steps: lauf.steps }]);
  assert.deepEqual(abschnitte({ sport: "running", steps: [] }), [{ sport: "running", steps: [] }]);
  // Nennt das Modell ueberall dieselbe Sportart, bleibt auch das ohne Feld.
  assert.deepEqual(mitSportarten(lauf.steps.map((s) => ({ ...s, sport: "running" })), "running"), lauf.steps);
  assert.deepEqual(mitSportarten(lauf.steps.map((s) => ({ ...s, sport: "strength" })), "running"), lauf.steps);
});

test("die Teile folgen der Reihenfolge der Schritte; eine fehlende Angabe uebernimmt die vorige", () => {
  assert.equal(istKoppel(RAD_KRAFT), true);
  assert.deepEqual(abschnitte(RAD_KRAFT).map((a) => [a.sport, a.steps.length]), [["cycling", 3], ["strength", 3]]);
  const roh = [einzeln("interval", 20, { sport: "strength" }), einzeln("rest", 5), einzeln("interval", 40, { sport: "cycling" }), einzeln("cooldown", 5, { sport: "tennis" })];
  assert.deepEqual(mitSportarten(roh, "cycling").map((s) => s.sport), ["strength", "strength", undefined, undefined]);
});

test("eine Pause traegt nie eine eigene Sportart", () => {
  const S = { sport: "strength" };
  const R = { sport: "cycling" };
  // Satzpausen, die das Modell unter der Sportart der Planzeile liess.
  const satz = { kind: "repeat", iterations: 4, steps: [einzeln("interval", 0.5, { ...S, uebung: "Kniebeuge", reps: 4 }), einzeln("rest", 2, R)] };
  const pauseZuerst = { kind: "repeat", iterations: 3, steps: [einzeln("rest", 1, R), einzeln("interval", 1, { ...S, uebung: "Plank" })] };
  const steps = mitSportarten([einzeln("interval", 30, R), einzeln("rest", 5, S), satz, pauseZuerst], "cycling");
  assert.deepEqual(abschnitte({ sport: "cycling", steps }).map((a) => [a.sport, a.steps.length]), [["cycling", 2], ["strength", 2]]);
  assert.deepEqual(steps.slice(2).map((b) => b.steps.map((s) => s.sport)), [["strength", "strength"], ["strength", "strength"]]);
  // Beginnt der Block nach dem Rad mit der Pause, gehoert auch die zur Kraft — sonst waere er gemischt.
  assert.deepEqual(mitSportarten([einzeln("interval", 30, R), pauseZuerst], "cycling")[1].steps.map((s) => s.sport), ["strength", "strength"]);
  // Eine lockere Fahrt ist keine Pause: sie behaelt ihre Sportart.
  assert.equal(mitSportarten([einzeln("interval", 1, S), einzeln("recovery", 10, R)], "strength")[1].sport, "cycling");
});

// So kam es am 23.12.2026 vom Modell: das Austraben als Rad mit Watt.
const LAUF = { sport: "running" };
const WATT = { target: { type: "power", min: 80, max: 130 } };
const BRICK_TEXT = "10 Min einrollen, 45 Min zügig bei 170-190 W, direkt danach 15 Min Koppellauf im Wettkampftempo und 5 Min austraben.";
const brick = (...schluss) => [einzeln("warmup", 10), einzeln("interval", 45, { target: { type: "power", min: 170, max: 190 } }), einzeln("interval", 15, { ...LAUF, target: { type: "pace", min: 4.75, max: 5 } }), ...schluss];

test("der Ausklang gehoert zum Teil, nach dem er steht: austraben ist kein Rad", () => {
  const steps = mitAusklang(brick(einzeln("cooldown", 5, WATT)), "cycling", BRICK_TEXT);
  assert.deepEqual(steps[3], einzeln("cooldown", 5, LAUF), "Lauf, und die Watt vom Rad sind weg");
  assert.deepEqual(steps.slice(0, 3), brick());
  assert.equal(leereRueckkehr({ sport: "cycling", steps }, BRICK_TEXT), null);
  // Der Puls gilt in beiden Sportarten. Und auf einer Planzeile mit Lauf faellt das Feld weg, statt „running“ zu heissen.
  assert.deepEqual(mitAusklang(brick(einzeln("cooldown", 5, { target: PULS })), "cycling", BRICK_TEXT)[3].target, PULS);
  const vomLauf = mitAusklang([einzeln("interval", 45, { sport: "cycling" }), einzeln("interval", 15), einzeln("cooldown", 5, { sport: "cycling" })], "running", BRICK_TEXT);
  assert.deepEqual(vomLauf[2], einzeln("cooldown", 5));
});

test("wo der Text zurueckwechselt oder es offen laesst, wird nichts umgeschrieben", () => {
  const unveraendert = (steps, text, planSport = "cycling") => assert.equal(mitAusklang(steps, planSport, text), steps, text);
  const kraftDazwischen = [einzeln("warmup", 10), kraft("interval", 20), einzeln("cooldown", 10)];
  unveraendert(kraftDazwischen, "10 Min einrollen, 20 Min Kraft, danach 10 Min ausrollen.");
  assert.equal(leereRueckkehr({ sport: "cycling", steps: kraftDazwischen }, "10 Min einrollen, 20 Min Kraft, danach 10 Min ausrollen."), null);
  // Zwei Ausklaenge im Text: der letzte steht am Schluss.
  assert.equal(mitAusklang(brick(einzeln("cooldown", 5)), "cycling", "45 Min zügig, 5 Min ausrollen, 15 Min Lauf, 5 Min auslaufen.")[3].sport, "running");
  unveraendert(brick(einzeln("cooldown", 5)), "45 Min Rad, 15 Min Koppellauf, 5 Min locker.");
  unveraendert(brick(einzeln("cooldown", 5, { description: "Ausrollen" })), BRICK_TEXT);
  unveraendert(brick(einzeln("interval", 20)), BRICK_TEXT);
  unveraendert(brick(einzeln("cooldown", 5, LAUF)), BRICK_TEXT);
  // Dehnen nach dem Lauf gehoert zur Kraft, auch wenn sie laengst vorbei war.
  unveraendert([einzeln("interval", 20, { sport: "strength" }), einzeln("interval", 30), einzeln("cooldown", 5, { sport: "strength" })], "20 Min Kraft, 30 Min Lauf, 5 Min auslaufen und dehnen.", "running");
});

test("laesst der Text es offen, fragt die Pruefung noch einmal nach, auch mitten in der Einheit", () => {
  const urteil = (steps, detail, title = "Rad mit Koppellauf") => bewerteEntwurf({ title, detail, sport: "cycling" }, steps).vermutungen.filter((v) => /noch einmal ein Schritt/.test(v));
  const offen = "45 Min Rad, 15 Min Koppellauf, 5 Min locker.";
  assert.deepEqual(urteil(brick(einzeln("cooldown", 5)), offen), [
    "Nach dem Teil Lauf steht noch einmal ein Schritt als Rad, ohne dass dort trainiert wird. Gehört er zu Lauf, trägt er sport = running und kein Ziel von Rad. Er bleibt nur, wenn die Beschreibung wirklich dorthin zurück wechselt.",
  ]);
  assert.equal(urteil(brick(einzeln("recovery", 2), einzeln("interval", 10, LAUF)), BRICK_TEXT).length, 1);
  assert.equal(urteil(brick(einzeln("cooldown", 5, LAUF)), offen).length, 0);
  // Ein echter Wechsel hin und zurueck wird dort trainiert, und eine Einheit mit einer Sportart hat keine Teile.
  assert.equal(urteil([...brick(), ...brick()], offen).length, 0);
  assert.equal(urteil(brick(einzeln("cooldown", 5)), "45 Min zügig.", "Rad zügig").length, 0);
});

// ── Pruefen und Aufraeumen ──────────────────────────────────────────────────

test("jeder Teil behaelt seine Regeln: Wiederholungen im Kraftteil, Aufwaermen am Anfang jedes Teils", () => {
  assert.equal(normalisiereSchritte(RAD_KRAFT), RAD_KRAFT, "nichts daran ist falsch, also bleibt es dasselbe Objekt");
  const n = normalisiereSchritte({
    sport: "strength",
    steps: [
      einzeln("interval", 0.75, { uebung: "Kniebeuge", description: "Kniebeuge", reps: 5 }),
      einzeln("warmup", 10, { sport: "cycling", description: "Einrollen" }),
      einzeln("interval", 30, { sport: "cycling", reps: 3, description: "Locker" }),
    ],
  });
  assert.equal(n.steps[0].reps, 5);
  assert.equal(n.steps[1].stepType, "warmup", "das Einrollen nach der Kraft ist kein zu spaetes Aufwaermen");
  assert.equal(n.steps[2].reps, undefined, "auf dem Rad zaehlt niemand Wiederholungen");
  const radLauf = { sport: "cycling", steps: [einzeln("interval", 60), einzeln("warmup", 5, { sport: "running" }), einzeln("interval", 15, { sport: "running" })] };
  assert.equal(normalisiereSchritte(radLauf), radLauf, "das Einlaufen nach dem Rad ebenso wenig");
});

test("ein Teil ohne Belastung: ab zwanzig Minuten ist der laengste Schritt sein Hauptteil", () => {
  const arten = (plan) => normalisiereSchritte(plan).steps.map((s) => s.stepType);
  const griff = kraft("interval", 1, { description: "Farmers Walk", uebung: "Farmers Walk" });
  // „45 Min locker laufen, 5 Min auslaufen, danach Griffkraft“ — so kam es vom Modell.
  const lauf = { sport: "running", steps: [einzeln("warmup", 40), einzeln("cooldown", 5), griff] };
  assert.deepEqual(arten(lauf), ["interval", "cooldown", "interval"]);
  assert.equal(normalisiereSchritte(lauf).steps[2], griff);
  const fertig = normalisiereSchritte(lauf);
  assert.equal(normalisiereSchritte(fertig), fertig, "ein zweiter Lauf aendert nichts mehr");
  assert.deepEqual(arten({ sport: "running", steps: [einzeln("warmup", undefined, { distanceMeters: 8000 }), griff] }), ["interval", "interval"], "8 km sind laenger als zwanzig Minuten");
  // Das Einrollen vor dem Krafttraining bleibt es, und wer schon einen Hauptteil hat, behaelt sein langes Einfahren.
  for (const steps of [[einzeln("warmup", 10), griff, einzeln("cooldown", 10)], [einzeln("warmup", 25), einzeln("interval", 10), griff]]) {
    const plan = { sport: "cycling", steps };
    assert.equal(normalisiereSchritte(plan), plan);
  }
  // Eine Einheit mit einer Sportart bleibt, wie sie ist: dort meldet die Pruefung den fehlenden Hauptteil.
  const allein = { sport: "running", steps: [einzeln("warmup", 40), einzeln("cooldown", 5)] };
  assert.equal(normalisiereSchritte(allein), allein);
});

test("ein Block ueber zwei Sportarten wird ausgeschrieben", () => {
  const n = normalisiereSchritte({
    sport: "cycling",
    steps: [{ kind: "repeat", iterations: 3, steps: [einzeln("interval", 5, { description: "Rad" }), einzeln("interval", 5, { description: "Lauf", sport: "running" })] }],
  });
  assert.deepEqual(n.steps.map((s) => [s.kind, s.sport ?? "cycling"]), Array(3).fill([["single", "cycling"], ["single", "running"]]).flat());
  assert.equal(abschnitte(n).length, 6);
});

test("die Pruefung meldet eine gekoppelte Einheit nicht als falsch — einen echten Fehler darin schon", () => {
  const arten = (plan, mehr = {}) => strukturBefunde(plan, { detail: "10 Min einrollen, dann Kadenz-Blöcke. Danach Kraft.", durationMin: 87, ...mehr }).map((b) => b.art);
  assert.deepEqual(arten(RAD_KRAFT), []);
  assert.ok(Math.abs(geschaetzteMinuten(RAD_KRAFT) - 79) < 1, String(geschaetzteMinuten(RAD_KRAFT)));
  // Kraft zuerst: dass die Einheit mit einer Belastung beginnt, ist dort kein Fehler.
  const kraftZuerst = { sport: "cycling", steps: [...RAD_KRAFT.steps.slice(4), ...RAD_KRAFT.steps.slice(0, 3)] };
  assert.deepEqual(arten(kraftZuerst), []);
  assert.deepEqual(arten(RAD_KRAFT, { durationMin: 120 }), [], "66 % der Dauer: der Kraftteil schaetzt seine Satzzeiten");
  assert.deepEqual(arten({ sport: "cycling", steps: RAD_KRAFT.steps.slice(0, 3) }, { durationMin: 80 }), ["dauer"], "eine reine Ausfahrt mit 69 % faellt auf");
  assert.ok(arten({ sport: "cycling", steps: RAD_KRAFT.steps.slice(0, 1).concat(RAD_KRAFT.steps[4]) }).includes("dauer"));
  // Ein zu spaetes Aufwaermen INNERHALB des Kraftteils faellt weiter auf.
  const spaet = { sport: "cycling", steps: [...RAD_KRAFT.steps, kraft("warmup", 5, { description: "Mobilisieren" })] };
  assert.ok(arten(spaet, { durationMin: 92 }).includes("reihenfolge"));
});

test("Namenspflicht und Zielwerte gelten je Teil", () => {
  assert.deepEqual(pruefeKraftStruktur("cycling", RAD_KRAFT.steps), { ok: true });
  const ohneNamen = RAD_KRAFT.steps.map((s) => (s.kind === "repeat" && s.steps[0].sport ? { ...s, steps: s.steps.map((k) => ({ ...k, description: undefined, uebung: undefined })) } : s));
  assert.equal(pruefeKraftStruktur("cycling", ohneNamen).ok, false, "der Kraftteil ohne Uebungsnamen");
  assert.deepEqual(pruefeKraftStruktur("strength", [einzeln("interval", 40, { sport: "cycling" }), kraft("interval", 1, { description: "Plank" })]), { ok: true }, "der Radteil braucht keinen");

  const mitZiel = { sport: "cycling", steps: [...RAD_KRAFT.steps, kraft("interval", 1, { description: "Wandsitz", target: { type: "heart_rate", min: 80, max: 90 } })] };
  const b = bereinigeZiele(mitZiel, null);
  assert.equal(b.plan.steps.at(-1).target, undefined);
  assert.deepEqual(b.plan.steps[0].target, PULS, "der Radteil behaelt seines");
  assert.equal(b.verluste.length, 1);
  assert.match(b.verluste[0].text, /^1 Zielwert entfernt — .*Kraft/);
  assert.equal(zielePlausibel("strength", RAD_KRAFT.steps.slice(0, 3).map((s) => (s.kind === "repeat" ? { ...s, steps: s.steps.map((k) => ({ ...k, sport: "cycling", target: { type: "heart_rate", min: 3, max: 4 } })) } : s)), null), false, "eine Zonennummer im Radteil faellt auch bei einer Kraft-Zeile auf");
  const schwellen = { lthr: 170, ftpWatts: 250 };
  assert.equal(uhrNachbesserungNoetig({ watchPlan: { sport: "strength", steps: RAD_KRAFT.steps.map((s) => s) }, title: "x", detail: "" }, schwellen), false);
});

// ── Auf die Uhr ─────────────────────────────────────────────────────────────

test("Garmin: je Teil ein Abschnitt mit seiner Sportart, die Nummern laufen durch", () => {
  const t = baueTraining("Rad + Kraft", RAD_KRAFT, ID);
  assert.equal(t.sport, "MULTI_SPORT");
  assert.equal(t.isSessionTransitionEnabled, true);
  assert.deepEqual(t.segments.map((s) => [s.segmentOrder, s.sport, s.poolLengthUnit]), [[1, "CYCLING", null], [2, "STRENGTH_TRAINING", null]]);
  const nummern = t.segments.flatMap((s) => s.steps.flatMap((x) => [x.stepOrder, ...(x.steps ?? []).map((k) => k.stepOrder)]));
  assert.deepEqual(nummern, Array.from({ length: nummern.length }, (_, i) => i + 1));
  const kniebeuge = t.segments[1].steps[1].steps[0];
  assert.deepEqual([kniebeuge.durationType, kniebeuge.durationValue, kniebeuge.exerciseName, kniebeuge.weightValue], ["REPS", 4, "SQUAT", 80]);
  assert.equal(t.segments[0].steps[0].targetType, "HEART_RATE");
  assert.equal(t.segments[1].steps[2].skipLastRestStep, true, "nach dem letzten Satz kommt nichts mehr");
  assert.deepEqual(trainingVerluste(RAD_KRAFT), []);
});

test("Garmin: das Becken im Triathlon-Tag, die Grenzen und die Position in der Meldung", () => {
  const becken = {
    sport: "running",
    steps: [
      { kind: "repeat", iterations: 4, steps: [{ kind: "single", stepType: "interval", distanceMeters: 100, sport: "swimming", target: { type: "pace", min: 18, max: 20 } }, einzeln("rest", 0.5, { sport: "swimming" })] },
      einzeln("interval", 20),
    ],
  };
  const t = baueTraining("Schwimmen + Lauf", becken, ID);
  assert.deepEqual([t.poolLengthUnit, ...t.segments.map((s) => s.poolLengthUnit)], ["METER", "METER", null]);
  const viele = (n) => ({ sport: "running", steps: [...Array(n).fill(einzeln("interval", 1)), kraft("interval", 1, { description: "Plank" })] });
  assert.equal(baueTraining("X", viele(249), ID).segments.length, 2);
  assert.throws(() => baueTraining("X", viele(250), ID), /251 Schritte.*höchstens 250/);
  const wechsel = { sport: "running", steps: Array.from({ length: 26 }, (_, i) => (i % 2 ? kraft("interval", 1, { description: "Plank" }) : einzeln("interval", 1))) };
  assert.throws(() => baueTraining("X", wechsel, ID), /25-mal die Sportart/);
  assert.throws(() => baueTraining("X", { sport: "running", steps: [einzeln("interval", 5), { kind: "single", stepType: "interval", sport: "strength" }] }, ID), /Schritt 2/);
});

test("nur Uhren, die zwei Sportarten kennen — im Zweifel nein", () => {
  const radKraft = RAD_KRAFT;
  const laufKraft = { sport: "running", steps: [einzeln("interval", 30), kraft("interval", 1, { description: "Plank" })] };
  for (const uhr of ["Garmin fēnix® 8 Pro – 47 mm, AMOLED", "fenix 8", "Fenix E", "Garmin Forerunner 970", "Forerunner 570 - 42mm", "Venu X1", "Venu 4", "Enduro 3", "tactix 8", "quatix 8 Pro", "D2™ Mach 2"]) {
    assert.equal(nimmtMehrsport([uhr], radKraft), true, uhr);
  }
  for (const uhr of ["Forerunner 965", "Garmin Forerunner 265", "fenix 7X", "epix Pro", "Venu 3", "Venu 2", "Enduro 2", "D2 Mach 1", "Instinct 3", "vívoactive 6"]) {
    assert.equal(nimmtMehrsport([uhr], radKraft), false, uhr);
  }
  assert.equal(nimmtMehrsport([], radKraft), false, "ohne bekannte Uhr bleibt es bei einer Sportart");
  assert.equal(nimmtMehrsport(["unknown"], radKraft), false);
  assert.equal(nimmtMehrsport(["fenix 8", "Forerunner 265"], radKraft), false, "eine zweite, aeltere Uhr zaehlt mit");
  assert.equal(nimmtMehrsport(["fenix 8", "Zwift"], radKraft), true, "ein Programm ist keine Uhr");
  assert.equal(nimmtMehrsport(["fenix 8", "Edge 840"], radKraft), false, "auf dem Radcomputer fehlte sonst die Ausfahrt");
  assert.equal(nimmtMehrsport(["fenix 8", "Edge 840"], laufKraft), true, "den Lauf und die Kraft zeichnet der Radcomputer nicht auf");
  assert.equal(nimmtMehrsport(["Edge 840"], laufKraft), false);
});

test("Geraete mit einer Sportart: alles unter der Sportart der Planzeile, die anderen Schritte mit Namen", () => {
  const { plan, verluste } = bildeAb(RAD_KRAFT, GARMIN, null);
  assert.equal(istKoppel(plan), false);
  assert.deepEqual(plan.steps.slice(0, 3), RAD_KRAFT.steps.slice(0, 3), "der Radteil bleibt, wie er ist");
  const flach = plan.steps.slice(3).flatMap((s) => (s.kind === "repeat" ? s.steps : [s]));
  assert.deepEqual(flach.map((s) => s.description), ["Kraft: Mobilisieren", "Kraft: Kniebeuge schwer, 4 Wdh., 80 kg", "Satzpause", "Kraft: Plank", undefined]);
  assert.ok(flach.every((s) => !s.reps && !s.gewichtKg && !s.uebung && !s.sport));
  assert.deepEqual(verluste, [
    { art: "struktur", text: "Mit zwei Sportarten kommt diese Einheit nicht auf deine Garmin-Uhr. Sie steht dort als «Rad», die Schritte für «Kraft» sind mit Namen dabei, ohne Wiederholungszähler." },
  ]);
  // Die .fit-Datei schreibt ausserdem die Bloecke aus — gesagt wird es einmal.
  const fit = bildeAb(RAD_KRAFT, FIT, null);
  assert.equal(istKoppel(fit.plan), false);
  assert.ok(fit.plan.steps.some((s) => s.description === "1/4 Kniebeuge, 4 Wdh., 80 kg"), "wo der Name kurz sein muss, bleiben die Zahlen");
  assert.equal(fit.verluste.filter((v) => /kennt kein Training mit zwei Sportarten/.test(v.text)).length, 1);
  // Steht die Zahl schon im Namen, kommt sie nicht ein zweites Mal.
  const doppelt = { sport: "cycling", steps: [einzeln("interval", 30), kraft("interval", 1, { description: "Kniebeuge 55 kg, 4 Wdh.", reps: 4, gewichtKg: 55 })] };
  assert.equal(bildeAb(doppelt, GARMIN, null).plan.steps[1].description, "Kraft: Kniebeuge 55 kg, 4 Wdh.");
  // Steht die Einheit unter Kraft, steuert die Uhr kein Ziel: es wandert in den Namen des Radschritts.
  const unterKraft = { sport: "strength", steps: [einzeln("interval", 1, { description: "Plank" }), einzeln("interval", 30, { sport: "cycling", description: "Locker", target: PULS })] };
  const s = bildeAb(unterKraft, GARMIN, null).plan.steps[1];
  assert.equal(s.target, undefined);
  assert.match(s.description, /^Rad: Locker, .*125.*140/);
  // Der Radschritt ist keine Uebung, die im Katalog fehlt; die unbekannte Uebung daneben schon.
  const mitFremder = { ...unterKraft, steps: [...unterKraft.steps, einzeln("interval", 1, { description: "Zottelhopser" }), einzeln("cooldown", 5, { sport: "cycling" }), einzeln("interval", 5, { sport: "cycling" })] };
  for (const verluste of [trainingVerluste, kraftVerluste]) {
    assert.deepEqual(verluste(bildeAb(unterKraft, GARMIN, null).plan), []);
    assert.match(verluste(bildeAb(mitFremder, GARMIN, null).plan)[0].text, /^Eine Übung hat .*: Zottelhopser\.$/);
  }
  // Wo ohnehin nur Titel und Beschreibung ankommen, gibt es dazu nichts zu sagen.
  assert.equal(bildeAb(RAD_KRAFT, KALENDER, null).verluste.filter((v) => /Sportarten/.test(v.text)).length, 0);
});

test("wer die .fit-Datei laedt, weiss es vorher; bei Garmin haengt es an der Uhr", () => {
  assert.match(zielHinweise(FIT, null, true)[0], /^\.fit-Datei: alles läuft unter einer Sportart, /);
  assert.doesNotMatch(zielHinweise(FIT, null).join(" "), /Sportart/);
  assert.deepEqual(zielHinweise(GARMIN, "07:00", true), zielHinweise(GARMIN, "07:00"));
  assert.match(lies("lib/planKlartext.ts"), /zielHinweise\(FIT, p\.startTime \?\? null, koppelSportarten\(p\.title, p\.detail\) != null\)/);
});

test("kennt das Ziel zwei Sportarten, bleibt der Plan unveraendert", () => {
  const { plan, verluste } = bildeAb(RAD_KRAFT, { ...GARMIN, mehrsport: true }, null);
  assert.deepEqual(plan, { sport: RAD_KRAFT.sport, steps: RAD_KRAFT.steps });
  assert.deepEqual(verluste, []);
});

// ── Lesen ───────────────────────────────────────────────────────────────────

test("die Leseansicht nennt jeden Teil einmal und zeigt ihn nach seiner Art", () => {
  const a = baueAufbau(RAD_KRAFT);
  assert.deepEqual(a.bloecke.map((b) => [b.buchstabe, b.teil ?? null, b.titel, b.runden]), [
    ["A", "Rad", "Einfahren", null],
    ["B", null, "Intervalle", "5 ×"],
    ["C", null, "Ausfahren", null],
    ["D", "Kraft", "Aufwärmen", null],
    ["E", null, "Kniebeuge", "4 Sätze"],
    ["F", null, "Plank", "3 Sätze"],
  ]);
  assert.equal(a.uebungen, true);
  assert.equal(a.bloecke[4].zeilen[0].vorgabe, "4 Wdh. · 80 kg");
  // Ohne Koppelung gibt es das Feld nicht.
  assert.ok(baueAufbau({ sport: "cycling", steps: RAD_KRAFT.steps.slice(0, 3) }).bloecke.every((b) => !("teil" in b)));

  const text = einheitNachricht({ date: "2026-12-30", title: "Rad + Kraft", detail: "", aufbau: a }, false);
  assert.ok(text.indexOf("**Rad**") < text.indexOf("A  Einfahren") && text.indexOf("C  Ausfahren") < text.indexOf("**Kraft**") && text.indexOf("**Kraft**") < text.indexOf("D  Aufwärmen"), text);
  assert.deepEqual(strukturZeilen(RAD_KRAFT).filter((z) => /^(?:Rad|Kraft):$/.test(z)), ["Rad:", "Kraft:"]);
});

test("die Zeit zum Umziehen steht als Pause danach, nicht als Satzpause", () => {
  const plan = { sport: "cycling", steps: [{ kind: "repeat", iterations: 3, steps: [kraft("interval", 1, { description: "Plank", uebung: "Plank" }), kraft("rest", 1)] }] };
  const [saetze] = plan.steps;
  const ohneSatzpause = { ...saetze, steps: saetze.steps.slice(0, 1) };
  for (const pause of [kraft("rest", 10), einzeln("rest", 10)]) {
    const a = baueAufbau({ sport: "cycling", steps: [ohneSatzpause, pause, einzeln("interval", 40)] });
    assert.deepEqual(a.bloecke.map((b) => [b.teil ?? null, b.pause]), [["Kraft", "10 Min Pause danach"], ["Rad", null]]);
  }
});

// ── Erzeugen ────────────────────────────────────────────────────────────────

test("ein Entwurf ohne die zweite Sportart bekommt einen zweiten Versuch mit Grund", () => {
  const { titel, detail, plan } = NOE_GEKOPPELT;
  const b = bewerteEntwurf({ title: titel, detail, sport: "cycling", durationMin: 150 }, plan.steps);
  assert.ok(b.vermutungen.some((v) => /besteht aus Kraft und Rad/.test(v)), b.vermutungen.join(" | "));
  assert.deepEqual(b.fehler, [], "ein Verdacht, kein Fehler: die Einheit geht trotzdem auf die Uhr");
  const mitTeilen = plan.steps.map((s) => (s.kind === "repeat" && s.steps.some((k) => k.uebung) ? { ...s, steps: s.steps.map((k) => ({ ...k, sport: "strength" })) } : s));
  assert.ok(!bewerteEntwurf({ title: titel, detail, sport: "cycling", durationMin: 150 }, mitTeilen).vermutungen.some((v) => /besteht aus/.test(v)));
  assert.ok(!bewerteEntwurf({ title: "Rad locker", detail: "", sport: "cycling" }, plan.steps).vermutungen.some((v) => /besteht aus/.test(v)));
});

test("Regel und Schema gehen nur bei einer gekoppelten Einheit mit, im Nutzerteil", () => {
  const regel = koppelRegel(["cycling", "strength"]);
  assert.match(regel, /^GEKOPPELTE EINHEIT aus Rad und Kraft\./);
  assert.match(regel, /cycling = Rad, strength = Kraft/);
  assert.match(regel, /Beides trägt die Sportart dieses Teils \(ausrollen = cycling\)\./);
  assert.match(koppelRegel(["cycling", "running"]), /\(ausrollen = cycling, austraben = running\)/);
  const quelle = lies("lib/watchStepGen.ts");
  assert.match(quelle, /schema: gekoppelt \? KOPPEL_SCHEMA : STEPS_SCHEMA/);
  assert.match(quelle, /\(gekoppelt \? koppelRegel\(gekoppelt\) : ""\)/);
  assert.match(quelle, /gekoppelt \? mitAusklang\(mitSportarten\(parsed\.steps \?\? \[\], params\.sport\), params\.sport, params\.detail\) : \(parsed\.steps \?\? \[\]\)/);
  assert.doesNotMatch(quelle.slice(quelle.indexOf("export const WATCH_STRUCTURE_RULES"), quelle.indexOf("const STEPS_SCHEMA")), /KOPPEL|gekoppelt/i, "der Systemteil ist fuer alle derselbe");
  assert.doesNotMatch(lies("lib/watchStepSchema.ts"), /koppel/i, "das Schema des Chats geht mit jeder Nachricht mit");
});
