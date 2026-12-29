// Eine Einheit VERSCHIEBEN, statt sie neu zu erfinden — und der Plan von
// heute und morgen als Aussage, nicht als Rechenaufgabe.
//
// DIE ZWEI GEMELDETEN FEHLER (09.09.2026, echtes Konto):
//
//   1. "ich werde das training auf den abend legen muessen" liess sich
//      dreimal nicht eintragen. Der Coach sagte woertlich: "Die 16:00 konnte
//      ich nicht im Plan festschreiben — das Feld fuer die Startzeit nimmt
//      das Tool nicht an." Ursache: es gab nur 'set', und 'set' verlangt
//      title UND detail und ueberschreibt alles Nicht-Genannte. Wer nur die
//      Uhrzeit aendern will, faellt durch — und wer die Einheit komplett neu
//      tippt, verliert bei einem vergessenen watchSport die Uhr-Tauglichkeit.
//
//   2. Am Vorabend schrieb derselbe Coach beilaeufig "Morgen ist ohnehin
//      Ruhetag" — im Plan standen Schwellen-Mikrointervalle. Auf die
//      Nachfrage "Ruhetag?" zaehlte er die Woche sofort richtig auf. Die
//      Daten waren also da; es fehlte die Zeile, die "morgen" beim Namen
//      nennt, statt sie aus 14 datierten Zeilen erschliessen zu lassen.
//
// Beides ist NICHT die Folge der Egress-Runden: 'set braucht title und
// detail' steht seit dem ersten Commit des Werkzeugs (bc3e47b, 26.07.), und
// die drei Egress-Commits haben am Plan-Block keine Zeile geaendert.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
}

// Erst NACH dem Env-Setup importieren: ein statischer Import zieht
// repo -> db und baut den Pool ohne DATABASE_URL (SSL gegen localhost).
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, plannedWorkouts } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const { executePlanEditTool } = await import("../lib/planEditTool.ts");
const { heuteUndMorgenGeplant } = await import("../lib/coach.ts");
const { todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");

const HEUTE = todayIsoZurich();
const MORGEN = shiftIsoDate(HEUTE, 1);
const UEBERMORGEN = shiftIsoDate(HEUTE, 2);

async function testkonto() {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `verschieben-${id}@test.invalid`, name: "Verschieben-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
  return id;
}
const weg = (id) => db.delete(users).where(eq(users.id, id));
const zeilen = (id, datum) =>
  db.select().from(plannedWorkouts).where(and(eq(plannedWorkouts.userId, id), eq(plannedWorkouts.date, datum)));

/** Die Einheit, um die es im gemeldeten Fall ging — uhr-tauglich und gepusht. */
async function saeeMikrointervalle(id, datum = HEUTE) {
  await db.insert(plannedWorkouts).values({
    userId: id,
    date: datum,
    day: "Mi",
    slot: "ganztags",
    title: "Schwellen-Mikrointervalle (reduziert)",
    detail: "10 Min einlaufen + 5x 3 min ueber Schwellenpace (4:06-4:10/km), 10 Min auslaufen.",
    durationMin: 50,
    sessionTyp: "schwelle",
    watchPlan: { sport: "running", steps: [] },
    watchStatus: "pushed",
    garminWorkoutId: "1661234567",
    garminScheduleId: "9987654321",
    herkunft: "coach",
  });
}

// ── 1. DER GEMELDETE FALL: AUF DEN ABEND, OHNE ETWAS ZU VERLIEREN ──────────

test("auf den Abend legen behaelt Titel, Dauer, Typ und Uhr-Tauglichkeit", async () => {
  const id = await testkonto();
  try {
    await saeeMikrointervalle(id);
    const antwort = await executePlanEditTool(id, {
      operations: [{ action: "move", date: HEUTE, toSlot: "pm" }],
    });

    const nach = await zeilen(id, HEUTE);
    assert.equal(nach.length, 1, "es bleibt EINE Einheit — nicht geloescht, nicht verdoppelt");
    const e = nach[0];
    assert.equal(e.slot, "pm", "steht jetzt abends");
    assert.equal(e.title, "Schwellen-Mikrointervalle (reduziert)", "Titel unveraendert");
    assert.equal(e.durationMin, 50, "Dauer unveraendert");
    assert.equal(e.sessionTyp, "schwelle", "Session-Typ unveraendert");
    assert.ok(e.detail.includes("4:06"), "Beschreibung unveraendert");
    assert.deepEqual(e.watchPlan, { sport: "running", steps: [] }, "Uhr-Plan unveraendert");
    // Garmin plant auf einen TAG, nicht auf eine Uhrzeit: derselbe Tag heisst,
    // der Uhr-Termin bleibt gueltig.
    assert.equal(e.watchStatus, "pushed", "bleibt auf der Uhr");
    assert.equal(e.garminWorkoutId, "1661234567", "Garmin-ID ueberlebt die Verschiebung");
    assert.match(antwort, /verschoben/i);
  } finally {
    await weg(id);
  }
});

test("eine genannte Uhrzeit wird eingetragen — der eigentliche Fehlschlag vom 09.09.", async () => {
  const id = await testkonto();
  try {
    await saeeMikrointervalle(id);
    const antwort = await executePlanEditTool(id, {
      operations: [{ action: "move", date: HEUTE, toSlot: "pm", startTime: "16:00" }],
    });
    const e = (await zeilen(id, HEUTE))[0];
    assert.equal(e.startTime, "16:00", "16 Uhr steht im Plan");
    assert.equal(e.slot, "pm");
    assert.equal(e.title, "Schwellen-Mikrointervalle (reduziert)");
    assert.doesNotMatch(antwort, /nimmt das Tool nicht an|braucht title/i);
  } finally {
    await weg(id);
  }
});

test("eine unlesbare Uhrzeit wird benannt statt still verworfen", async () => {
  const id = await testkonto();
  try {
    await saeeMikrointervalle(id);
    const antwort = await executePlanEditTool(id, {
      operations: [{ action: "move", date: HEUTE, toSlot: "pm", startTime: "am Abend" }],
    });
    assert.match(antwort, /keine lesbare Uhrzeit/i);
    const e = (await zeilen(id, HEUTE))[0];
    assert.equal(e.startTime, null, "keine erfundene Zeit");
    assert.equal(e.slot, "pm", "der Rest der Verschiebung greift trotzdem");
  } finally {
    await weg(id);
  }
});

test("leerer startTime nimmt eine frueher gesetzte Zeit wieder zurueck", async () => {
  const id = await testkonto();
  try {
    await saeeMikrointervalle(id);
    await executePlanEditTool(id, { operations: [{ action: "move", date: HEUTE, startTime: "16:00" }] });
    assert.equal((await zeilen(id, HEUTE))[0].startTime, "16:00");
    await executePlanEditTool(id, { operations: [{ action: "move", date: HEUTE, startTime: "" }] });
    assert.equal((await zeilen(id, HEUTE))[0].startTime, null, "Zeit wieder offen");
  } finally {
    await weg(id);
  }
});

// ── 2. AUF EINEN ANDEREN TAG ───────────────────────────────────────────────

test("auf einen anderen Tag: Uhr-Termin wird nachgezogen, Inhalt bleibt", async () => {
  const id = await testkonto();
  try {
    await saeeMikrointervalle(id);
    await executePlanEditTool(id, { operations: [{ action: "move", date: HEUTE, toDate: UEBERMORGEN }] });

    // Seit dem 24.10.2026 ein Ruhetag statt nichts: ein leerer Tag fuellte
    // bis dahin die Saat mit dem Standardplan, und seit sie nicht mehr in
    // einen Plan des Coachs laeuft, waere er ein Loch, das die Abdeckung
    // abschneidet und einen vollen Neuaufbau anstoesst.
    const alt = await zeilen(id, HEUTE);
    assert.equal(alt.length, 1, "am alten Tag steht genau eine Zeile");
    assert.equal(alt[0].title, "Ruhetag", "und zwar ein Ruhetag, nicht die Einheit");
    assert.equal(alt[0].sessionTyp, "ruhe");
    assert.equal(alt[0].durationMin, 0);
    assert.equal(alt[0].watchPlan, null, "nichts fuer die Uhr");
    assert.equal(alt[0].garminWorkoutId, null, "die Garmin-ID wandert mit der Einheit, nicht mit dem Tag");
    assert.equal(alt[0].pinned, false, "nicht vereinbart — eine Neuplanung darf den Tag wieder belegen");
    assert.equal(alt[0].herkunft, "coach", "und keine Saat");
    const nach = await zeilen(id, UEBERMORGEN);
    assert.equal(nach.length, 1);
    assert.equal(nach[0].title, "Schwellen-Mikrointervalle (reduziert)");
    assert.equal(nach[0].durationMin, 50);
    // Der Garmin-Termin liegt am FALSCHEN Tag: Status zurueck auf "bereit",
    // die IDs bleiben stehen, damit der naechste Push den alten abraeumt.
    assert.equal(nach[0].watchStatus, "pending_approval");
    assert.equal(nach[0].garminWorkoutId, "1661234567", "ID bleibt fuer das Abraeumen");
    // `"Fr" || nach[0].day` stand hier bis zum 10.09.2026 — ein Ausdruck, der
    // IMMER "Fr" ist. Geschrieben an einem Mittwoch (uebermorgen = Freitag),
    // schlug er an jedem anderen Wochentag fehl, ohne dass am Code etwas
    // kaputt war. Jetzt gegen den tatsaechlichen Wochentag des Zieldatums.
    assert.equal(nach[0].day, weekdayShortZurich(UEBERMORGEN), "Wochentag folgt dem neuen Datum");
  } finally {
    await weg(id);
  }
});

test("der Wochentag folgt dem neuen Datum", async () => {
  const id = await testkonto();
  try {
    await saeeMikrointervalle(id);
    await executePlanEditTool(id, { operations: [{ action: "move", date: HEUTE, toDate: MORGEN }] });
    const e = (await zeilen(id, MORGEN))[0];
    const erwartet = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"][(new Date(`${MORGEN}T12:00:00Z`).getUTCDay() + 6) % 7];
    assert.equal(e.day, erwartet, "sonst stuende auf /plan 'Mi' ueber einem Sonntag");
  } finally {
    await weg(id);
  }
});

// ── 3. WAS NICHT PASSIEREN DARF ────────────────────────────────────────────

test("ohne Einheit am Tag wird nichts erfunden", async () => {
  const id = await testkonto();
  try {
    const antwort = await executePlanEditTool(id, { operations: [{ action: "move", date: HEUTE, toSlot: "pm" }] });
    assert.match(antwort, /keine Einheit/i);
    assert.equal((await zeilen(id, HEUTE)).length, 0, "es entsteht keine leere Zeile");
  } finally {
    await weg(id);
  }
});

test("bei zwei Einheiten am Tag wird nicht geraten, sondern gefragt", async () => {
  // Beide Tage in derselben Woche: Vom Sonntag auf den Montag bliebe die alte Woche ohne Kraft, und das haelt die Pruefung zu Recht auf.
  const von = weekdayShortZurich(HEUTE) === "So" ? MORGEN : HEUTE;
  const nach = shiftIsoDate(von, 1);
  const id = await testkonto();
  try {
    await db.insert(plannedWorkouts).values([
      { userId: id, date: von, day: "Mi", slot: "am", title: "Longrun", detail: "90 Min", durationMin: 90 },
      { userId: id, date: von, day: "Mi", slot: "pm", title: "Kraft", detail: "45 Min", durationMin: 45 },
    ]);
    const antwort = await executePlanEditTool(id, { operations: [{ action: "move", date: von, toDate: nach }] });
    assert.match(antwort, /zwei Einheiten|sag mit slot/i);
    assert.equal((await zeilen(id, nach)).length, 0, "nichts verschoben");
    assert.equal((await zeilen(id, von)).length, 2, "beide stehen unveraendert");

    // Mit Angabe geht es dann.
    await executePlanEditTool(id, { operations: [{ action: "move", date: von, slot: "pm", toDate: nach }] });
    assert.equal((await zeilen(id, nach))[0].title, "Kraft", "genau die genannte");
    assert.equal((await zeilen(id, von))[0].title, "Longrun", "die andere bleibt");
  } finally {
    await weg(id);
  }
});

test("in die Vergangenheit wird nichts verschoben", async () => {
  const id = await testkonto();
  try {
    await saeeMikrointervalle(id);
    const antwort = await executePlanEditTool(id, {
      operations: [{ action: "move", date: HEUTE, toDate: shiftIsoDate(HEUTE, -3) }],
    });
    assert.match(antwort, /Vergangenheit/i);
    assert.equal((await zeilen(id, HEUTE)).length, 1, "die Einheit bleibt, wo sie war");
  } finally {
    await weg(id);
  }
});

test("eine Verschiebung ohne Ziel meldet das, statt Arbeit vorzutaeuschen", async () => {
  const id = await testkonto();
  try {
    await saeeMikrointervalle(id);
    const antwort = await executePlanEditTool(id, { operations: [{ action: "move", date: HEUTE }] });
    assert.match(antwort, /nichts zu verschieben/i);
  } finally {
    await weg(id);
  }
});

test("REGRESSION: 'set' verhaelt sich unveraendert", async () => {
  const id = await testkonto();
  try {
    await saeeMikrointervalle(id);
    // Pflichtfelder weiterhin Pflicht — 'set' ist das Ueberschreiben.
    const ohne = await executePlanEditTool(id, { operations: [{ action: "set", date: MORGEN }] });
    assert.match(ohne, /braucht title und detail/i);

    // Und es ueberschreibt weiterhin vollstaendig.
    await executePlanEditTool(id, {
      operations: [{ action: "set", date: HEUTE, title: "Ruhetag", detail: "Nichts.", durationMin: 0 }],
    });
    const e = (await zeilen(id, HEUTE))[0];
    assert.equal(e.title, "Ruhetag");
    assert.equal(e.watchPlan, null, "ohne watchEligible ist die Einheit nicht mehr uhr-tauglich — wie bisher");
  } finally {
    await weg(id);
  }
});

// ── 4. HEUTE UND MORGEN ALS AUSSAGE ────────────────────────────────────────

test("der gemeldete Ruhetag-Fall: heute und morgen stehen beim Namen", () => {
  const plan = [
    { date: HEUTE, day: "Mi", title: "Schwellen-Mikrointervalle (reduziert)", durationMin: 50, sessionTyp: "schwelle" },
    { date: MORGEN, day: "Do", title: "Fussballtraining (fix)", durationMin: 90, sessionTyp: "fix", startTime: "19:30" },
  ];
  const text = heuteUndMorgenGeplant(plan, [], null);
  assert.match(text, /HEUTE.*Schwellen-Mikrointervalle/s);
  assert.match(text, /MORGEN.*Fussballtraining/s);
  assert.match(text, /19:30/, "die feste Zeit gehoert dazu");
  assert.doesNotMatch(text, /Ruhetag/, "an keinem der beiden Tage steht ein Ruhetag");
});

test("ein leerer Tag sagt das, statt Ruhetag zu behaupten", () => {
  const text = heuteUndMorgenGeplant([{ date: HEUTE, day: "Mi", title: "Longrun", durationMin: 90 }], [], null);
  assert.match(text, /MORGEN.*steht nichts im Plan/s);
});

test("ein Ruhetag heisst Ruhetag, ein Doppeltag nennt beide Einheiten", () => {
  const text = heuteUndMorgenGeplant(
    [
      { date: HEUTE, day: "Mi", title: "Ruhetag", durationMin: 0, sessionTyp: "ruhe" },
      { date: MORGEN, day: "Do", title: "Longrun", durationMin: 90, slot: "am" },
      { date: MORGEN, day: "Do", title: "Kraft", durationMin: 45, slot: "pm" },
    ],
    [],
    null,
  );
  assert.match(text, /HEUTE.*Ruhetag/s);
  assert.match(text, /Longrun.*UND.*Kraft/s);
});

test("liegt morgen erst im groben Fenster, wird es trotzdem genannt", () => {
  const text = heuteUndMorgenGeplant(
    [{ date: HEUTE, day: "Mi", title: "Longrun", durationMin: 90 }],
    [{ date: MORGEN, day: "Do", title: "Grundlage locker", durationMin: 60 }],
    null,
  );
  assert.match(text, /MORGEN.*Grundlage locker/s);
  assert.doesNotMatch(text, /MORGEN.*steht nichts/s);
});

// ── 5. WAS IM PLAN STEHT, MUSS NIEMAND ZWEIMAL SAGEN ───────────────────────
//
// Dritter Fehlschlag desselben Gespraechs: der Athlet nannte seine 90
// Minuten, der Coach fragte dreimal danach ("mir hat die Dauer in Minuten
// gefehlt"), bis der Athlet schrieb "Ja habe ich vorhin schon geschrieveb".
// Die 90 Minuten und die Startzeit 19:30 standen im Plan desselben Tages.

test("ohne genannte Dauer wird sie aus dem Plan uebernommen — samt Startzeit", async () => {
  const id = await testkonto();
  try {
    const { executeTrainingLogTool } = await import("../lib/trainingLogTool.ts");
    const { activities } = await import("../db/schema.ts");
    await db.insert(plannedWorkouts).values({
      userId: id,
      date: HEUTE,
      day: "Di",
      slot: "ganztags",
      title: "Fussballtraining (fix)",
      detail: "Fester Vereinstermin 19:30-21:00.",
      durationMin: 90,
      startTime: "19:30",
      sessionTyp: "fix",
    });
    const antwort = await executeTrainingLogTool(id, {
      action: "add",
      title: "Fussballtraining",
      type: "Fussball",
      rpe: 2,
    });
    assert.doesNotMatch(antwort, /brauche ich die Dauer/i, "keine Rueckfrage nach etwas, das dasteht");
    const [a] = await db.select().from(activities).where(eq(activities.userId, id));
    assert.equal(a.durationMin, 90, "aus dem Plan");
    assert.equal(a.rpe, 2, "das Genannte bleibt");
    assert.ok(a.startedAt, "auch die Startzeit kommt mit — sonst fehlt sie auf dem Zeitstrahl");
    // Die Herkunft muss dastehen, damit der Coach eine falsche Uebernahme
    // korrigieren kann.
    assert.match(antwort, /aus dem Plan/i);
  } finally {
    await weg(id);
  }
});

test("eine GENANNTE Dauer gewinnt immer gegen den Plan", async () => {
  const id = await testkonto();
  try {
    const { executeTrainingLogTool } = await import("../lib/trainingLogTool.ts");
    const { activities } = await import("../db/schema.ts");
    await db.insert(plannedWorkouts).values({
      userId: id, date: HEUTE, day: "Di", slot: "ganztags",
      title: "Fussballtraining (fix)", detail: "90 Min", durationMin: 90, sessionTyp: "fix",
    });
    const antwort = await executeTrainingLogTool(id, {
      action: "add", title: "Fussballtraining", durationMin: 40,
    });
    const [a] = await db.select().from(activities).where(eq(activities.userId, id));
    assert.equal(a.durationMin, 40, "'ich war nur 40 Minuten dort' zaehlt, nicht der Plan");
    assert.doesNotMatch(antwort, /aus dem Plan/i);
  } finally {
    await weg(id);
  }
});

test("bei zwei geplanten Einheiten wird die Dauer nicht geraten", async () => {
  const id = await testkonto();
  try {
    const { executeTrainingLogTool } = await import("../lib/trainingLogTool.ts");
    await db.insert(plannedWorkouts).values([
      { userId: id, date: HEUTE, day: "Di", slot: "am", title: "Longrun", detail: "90", durationMin: 90 },
      { userId: id, date: HEUTE, day: "Di", slot: "pm", title: "Kraft", detail: "45", durationMin: 45 },
    ]);
    const antwort = await executeTrainingLogTool(id, { action: "add", title: "Kraft" });
    assert.match(antwort, /brauche ich die Dauer/i, "eine falsche Dauer verfaelscht die Trainingslast");
  } finally {
    await weg(id);
  }
});

test("ein Ruhetag im Plan liefert keine Dauer", async () => {
  const id = await testkonto();
  try {
    const { executeTrainingLogTool } = await import("../lib/trainingLogTool.ts");
    await db.insert(plannedWorkouts).values({
      userId: id, date: HEUTE, day: "Di", slot: "ganztags",
      title: "Ruhetag", detail: "frei", durationMin: 0, sessionTyp: "ruhe",
    });
    const antwort = await executeTrainingLogTool(id, { action: "add", title: "Spontaner Lauf" });
    assert.match(antwort, /brauche ich die Dauer/i);
  } finally {
    await weg(id);
  }
});

// ── 6. WAECHTER: DIE BESCHREIBUNG MUSS DEN WEG NENNEN ──────────────────────

test("die Werkzeug-Beschreibung erklaert, wann 'move' und wann 'set' gilt", async () => {
  const { PLAN_EDIT_TOOL } = await import("../lib/planEditTool.ts");
  const d = PLAN_EDIT_TOOL.description;
  assert.match(d, /move/, "die Aktion muss in der Beschreibung vorkommen");
  assert.match(d, /Abend/i, "der gemeldete Fall muss als Beispiel dastehen");
  assert.match(d, /Uhrzeit/i);
  // Ohne diese Abgrenzung greift das Modell wieder zu 'set' und verliert dabei
  // die Uhr-Tauglichkeit.
  assert.match(d, /set.*ueberschreibt|ueberschreibt.*alles/is);
  const enums = PLAN_EDIT_TOOL.input_schema.properties.operations.items.properties.action.enum;
  assert.ok(enums.includes("move"), "und im Schema stehen");
});

// 29.12.2026: Auf «wie funktioniert das mit den zehn Prozent?» rief er das Werkzeug nicht auf, erzaehlte
// die Rechnung aus einer alten Notiz und nannte 150 statt 142 Minuten (drei von drei Probegespraechen).
test("die Werkzeug-Beschreibung schickt auch die Frage nach der Steigerung ans Werkzeug", async () => {
  const { PLAN_EDIT_TOOL } = await import("../lib/planEditTool.ts");
  const d = PLAN_EDIT_TOOL.description;
  const satz = d.slice(d.indexOf("Fragt er, wie das mit den zehn Prozent")).split(". ")[0];
  assert.match(satz, /operations: \[\]/, "der Aufruf ohne Aenderung muss dastehen");
  assert.match(satz, /Gedaechtnis[^.]*Abmachung[^.]*ueberholt/, "und dass eine gemerkte Rechnung nicht mehr gilt");
  // Was die Beschreibung verspricht, nimmt das Schema an: eine leere Liste ist erlaubt.
  assert.equal(PLAN_EDIT_TOOL.input_schema.properties.operations.minItems, undefined);
});

test("der Plan-Kontext haengt heute/morgen an den fluechtigen Teil", async () => {
  const quelle = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  // Im Chat hinter der Cache-Grenze (dort liest das Modell zuverlaessig),
  // in den proaktiven Pfaden inline — die haben keinen fluechtigen Block.
  // Geprueft wird die ZUSAGE, nicht die genaue Zeichenkette: seit dem
  // 10.09.2026 steht an beiden Stellen ein zweiter Block daneben (die
  // geplanten Nachrichten, siehe tests/proaktivEntwurf.test.mjs). Ein
  // Waechter, der an der Formatierung haengt, meldet dann eine Verletzung,
  // obwohl die Zusage unveraendert gilt — diese Klasse hat in diesem Projekt
  // schon mehrfach eine ueberholte Mechanik festgehalten statt einer Regel.
  assert.match(quelle, /fluechtigOut\.text\s*=\s*[\s\S]{0,160}heuteMorgenText/);
  assert.match(quelle, /ohneJetzt \? "" : `[^`]*heuteMorgenText/);
});
