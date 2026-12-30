// KI-Zweitmeinung zur Belastung (lib/zweitmeinung.ts).
//
// Was diese Tests festhalten: (1) die Antwort-Validierung zieht die Grenzen,
// die das strict-Schema nicht ziehen kann (enum, Leerstrings, Deckel auf 4
// Befunde) — eine unbrauchbare Antwort darf NIE als Meinung gespeichert
// werden; (2) das Datenpaket traegt die rohe Serie UND die gerechneten
// Urteile als verbindliche Referenz — ohne beides wuerde das Modell aus
// Modellwissen statt aus Daten urteilen; (3) der Kontext-Block erscheint nur
// FRISCH (heute/gestern) und markiert eine Abweichung vom gerechneten Urteil
// ausdruecklich — inklusive der Regel, dass fuer harte Einheiten die
// strengere Einschaetzung gilt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { baueDatenpaket, pruefeAntwort } from "../lib/zweitmeinung.ts";
import { buildAthleteContext } from "../lib/coach.ts";

// Anker ist die echte Uhr (siehe kontextReds.test.mjs): buildAthleteContext
// rechnet immer gegen todayIsoZurich(), ein festes Datum wuerde am Folgetag
// umfallen.
const HEUTE = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(new Date());

function tagVor(n) {
  const d = new Date(`${HEUTE}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

// ── pruefeAntwort ───────────────────────────────────────────────────────────

test("pruefeAntwort: gueltige Antwort kommt bereinigt zurueck", () => {
  const r = pruefeAntwort({
    risiko: "beobachten",
    kurztext: "  HRV faellt seit fuenf Tagen leicht, ohne die Schwelle zu reissen.  ",
    befunde: [{ titel: " Schleichender HRV-Trend ", begruendung: " 62 -> 55 zwischen 25.08. und 29.08. " }],
  });
  assert.ok(r);
  assert.equal(r.risiko, "beobachten");
  assert.equal(r.kurztext, "HRV faellt seit fuenf Tagen leicht, ohne die Schwelle zu reissen.");
  assert.deepEqual(r.befunde, [
    { titel: "Schleichender HRV-Trend", begruendung: "62 -> 55 zwischen 25.08. und 29.08." },
  ]);
});

test("pruefeAntwort: ungueltiges risiko, leerer kurztext, Nicht-Objekt -> null", () => {
  assert.equal(pruefeAntwort({ risiko: "kritisch", kurztext: "x", befunde: [] }), null);
  assert.equal(pruefeAntwort({ risiko: "ok", kurztext: "   ", befunde: [] }), null);
  assert.equal(pruefeAntwort(null), null);
  assert.equal(pruefeAntwort("ok"), null);
});

test("pruefeAntwort: hoechstens 4 Befunde, kaputte Eintraege fliegen raus", () => {
  const befunde = Array.from({ length: 6 }, (_, i) => ({ titel: `T${i}`, begruendung: `B${i}` }));
  befunde.splice(1, 0, { titel: "", begruendung: "leer" }, { titel: "ohne" }, 42);
  const r = pruefeAntwort({ risiko: "ok", kurztext: "passt", befunde });
  assert.ok(r);
  assert.equal(r.befunde.length, 4);
  assert.ok(r.befunde.every((b) => b.titel.startsWith("T") && b.begruendung.startsWith("B")));
});

test("pruefeAntwort: ueberlange Texte werden gekappt statt abgelehnt", () => {
  const r = pruefeAntwort({ risiko: "ok", kurztext: "x".repeat(1000), befunde: [] });
  assert.ok(r);
  assert.equal(r.kurztext.length, 400);
});

// ── baueDatenpaket ──────────────────────────────────────────────────────────

function zustand(zusatz = {}) {
  return {
    today: HEUTE,
    healthDays: [
      { date: HEUTE, sleepHours: 7.4, sleepStatus: null, restingHr: 48, hrv: 62, bodyBattery: 71, stressScore: 4 },
      { date: tagVor(1), sleepHours: null, sleepStatus: "AUTO_TENTATIVE", restingHr: null, hrv: null, bodyBattery: null, stressScore: null },
    ],
    activities: [
      { date: tagVor(1), type: "running", title: "Longrun", durationMin: 92, distanceKm: 18.2, avgHr: 148, rpe: 7, feeling: "muede" },
      { date: tagVor(40), type: "running", title: "Uralt", durationMin: 60, distanceKm: 12, avgHr: 140 },
    ],
    load: { ctl: 52.4, atl: 68.1, tsb: -15.7 },
    tsbSeries: Array.from({ length: 20 }, (_, i) => -i),
    acwr: 1.12,
    rampRate: 3.2,
    injuryRisk: { score: 22, label: "niedrig" },
    readiness: { score: 61, label: "Moderat", hasData: true },
    overload: {
      level: "beobachten",
      activeCount: 1,
      action: "Naechste harte Einheit um eine Stufe entschaerfen.",
      nfor: false,
      signals: [
        { label: "HRV unter Baseline", detail: "2 Tage unter -1.5 SD", active: true },
        { label: "Ruhepuls", detail: "unauffaellig", active: false },
      ],
    },
    plan: [{ date: tagVor(-1), title: "Intervalle 6x800m", durationMin: 65 }],
    races: [
      { name: "Stadtlauf", date: tagVor(-20), priority: "B" },
      { name: "Zu weit weg", date: tagVor(-80), priority: "A" },
    ],
    ...zusatz,
  };
}

test("Datenpaket: rohe Tageszeilen mit '-' fuer fehlende Werte und Vorlaeufig-Marker", () => {
  const p = baueDatenpaket(zustand());
  assert.ok(p.includes(`${HEUTE}: Schlaf 7.4h, RHR 48, HRV 62, BB 71, Stress 4`));
  // Fehlende Werte sind fehlende Werte — und eine vorlaeufige Nacht ist als
  // solche markiert, sonst urteilt die Analyse ueber eine halbe Zahl.
  assert.ok(p.includes(`${tagVor(1)}: Schlaf - (vorlaeufig), RHR -, HRV -, BB -, Stress -`));
});

test("Datenpaket: gerechnete Urteile stehen als verbindliche Referenz drin", () => {
  const p = baueDatenpaket(zustand());
  assert.ok(p.includes("CTL 52, ATL 68, TSB -16"));
  assert.ok(p.includes("ACWR: 1.1"));
  assert.ok(p.includes("Ueberlastung nach Abschnitt 5: BEOBACHTEN"));
  assert.ok(p.includes("HRV unter Baseline (2 Tage unter -1.5 SD)"));
  // Inaktive Signale gehoeren NICHT hinein — sie waeren Rauschen.
  assert.ok(!p.includes("unauffaellig"));
  assert.ok(p.includes("Massnahme: Naechste harte Einheit"));
});

test("Datenpaket: Einheiten nur aus dem 35-Tage-Fenster, Wettkaempfe nur aus 6 Wochen", () => {
  const p = baueDatenpaket(zustand());
  assert.ok(p.includes("Longrun [running] 92 Min, 18.2 km, Puls 148, RPE 7, Empfinden: muede"));
  assert.ok(!p.includes("Uralt"));
  assert.ok(p.includes("Stadtlauf (Prio B)"));
  assert.ok(!p.includes("Zu weit weg"));
});

test("Datenpaket: ein RPE, das nicht zum Puls passt, steht als unbestaetigt da (R-130)", () => {
  const einheit = { date: tagVor(2), type: "running", title: "Locker", durationMin: 45, distanceKm: 8, avgHr: 140, rpe: 10 };
  const mit = (mehr) => baueDatenpaket(zustand({ profile: { performanceSettings: { lthrRun: 180 } }, activities: [{ ...einheit, ...mehr }] }));
  assert.match(mit({}), /Puls 140, RPE 10\/10 UNBESTÄTIGT, passt nicht zum Puls/);
  assert.match(mit({ rpeSource: "bestaetigt" }), /Puls 140, RPE 10$/m, "hat er sie bestaetigt, zaehlt sie");
  assert.match(mit({ avgHr: 176 }), /Puls 176, RPE 10$/m);
});

test("Datenpaket: leere Lagen stuerzen nicht ab und sagen 'keine'", () => {
  const p = baueDatenpaket(zustand({ healthDays: [], activities: [], load: null, tsbSeries: [], acwr: null, rampRate: null, plan: [], races: [] }));
  assert.ok(p.includes("## Gesundheits-Rohdaten (neuester Tag zuerst, '-' = kein Wert)\nkeine"));
  assert.ok(p.includes("keine Daten"));
});

// ── Render im echten Kontext ────────────────────────────────────────────────

function profil(zusatz = {}) {
  return {
    userId: "test",
    sport: "laufsport",
    level: "amateur",
    goal: null,
    city: null,
    weeklyGoalHours: null,
    constraints: null,
    preferences: null,
    methodologyPreference: null,
    memberSince: new Date("2026-01-05T00:00:00Z"),
    coachIntroCompleted: true,
    performanceSettings: null,
    nutritionTargets: null,
    planPhaseLabel: null,
    planPhaseFocus: null,
    planMacroOutlook: null,
    timezone: "Europe/Zurich",
    sourcePriority: null,
    trainingSkeleton: null,
    secondarySports: [],
    birthYear: null,
    heightCm: null,
    sex: null,
    trainingAgeYears: null,
    indexFingerCm: null,
    ...zusatz,
  };
}

function meinung(zusatz = {}) {
  return {
    date: HEUTE,
    einverstanden: true,
    risiko: "ok",
    befunde: [{ titel: "Stabile HRV", begruendung: "60-64 ueber die letzten 14 Tage." }],
    kurztext: "Keine Auffaelligkeiten jenseits der Regeln.",
    modell: "z-ai/glm-5.3-flash",
    erstelltAm: new Date().toISOString(),
    ...zusatz,
  };
}

function kontext(kiZweitmeinung) {
  return buildAthleteContext({
    profile: profil({ kiZweitmeinung }),
    memory: [],
    activities: [],
    healthDays: [],
    races: [],
    plan: [],
    compact: true,
  });
}

test("Kontext: frische Zweitmeinung erscheint zwischen Ueberlastung und Gate", () => {
  const text = kontext(meinung());
  const ueberlastung = text.indexOf("## Ueberlastung (gerechnet)");
  const zweit = text.indexOf("## KI-Zweitmeinung zur Belastung");
  const gate = text.indexOf("## Gate fuer die naechsten Einheiten");
  assert.ok(ueberlastung >= 0 && zweit >= 0 && gate >= 0, "ein Block fehlt");
  assert.ok(ueberlastung < zweit && zweit < gate, "die Zweitmeinung steht an der falschen Stelle");
  assert.ok(text.includes("deckt sich mit dem gerechneten Urteil"));
  assert.ok(text.includes("- Stabile HRV: 60-64 ueber die letzten 14 Tage."));
});

test("Kontext: Abweichung wird markiert, mit der Strenger-gilt-Regel", () => {
  // Ohne Daten ist das gerechnete Urteil "ok" — eine Meinung "beobachten"
  // weicht also ab, und zwar gegen das AKTUELLE Urteil, nicht gegen den beim
  // Speichern abgelegten einverstanden-Stand (der hier absichtlich luegt).
  const text = kontext(meinung({ risiko: "beobachten", einverstanden: true }));
  assert.ok(text.includes("BEOBACHTEN — WEICHT vom gerechneten Urteil (OK) ab"));
  assert.ok(text.includes("gilt die strengere der beiden Einschaetzungen"));
  assert.ok(text.includes("Gate-Block bleibt verbindlich"));
});

test("Kontext: eine alte Meinung (3 Tage) erscheint NICHT", () => {
  const text = kontext(meinung({ date: tagVor(3) }));
  assert.ok(!text.includes("## KI-Zweitmeinung"), "eine veraltete Meinung steht im Kontext");
});

test("Kontext: gestern ist noch frisch genug", () => {
  const text = kontext(meinung({ date: tagVor(1) }));
  assert.ok(text.includes("## KI-Zweitmeinung zur Belastung"));
});

test("Kontext: ohne Zweitmeinung kein Block (Regression fuer Bestandskonten)", () => {
  const text = kontext(undefined);
  assert.ok(!text.includes("KI-Zweitmeinung"));
  // Und die Nachbarschaft bleibt intakt.
  assert.ok(text.includes("## Ueberlastung (gerechnet)"));
  assert.ok(text.includes("## Gate fuer die naechsten Einheiten"));
});
