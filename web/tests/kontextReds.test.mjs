// Der Energieverfuegbarkeits-Block muss im ECHTEN Kontext ankommen.
//
// Bis hierher war das Screening nur isoliert geprueft (screenEnergieverfuegbarkeit
// und renderReds fuer sich). Das beweist nicht, dass buildAthleteContext den
// Block auch wirklich baut, an der richtigen Stelle einsetzt und mit den
// richtigen Eingaben fuettert — genau dort sind in diesem Projekt schon mehrere
// Bloecke lautlos ins Leere gelaufen (der Kalender-Block, die Schlafphasen, die
// Tageszaehler).
//
// Moeglich ist dieser Test erst, seit der coach.ts-Stub aus tests/hook.mjs
// entfallen ist: das Modul laesst sich ohne Datenbank laden, der Stub war
// Altlast.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAthleteContext } from "../lib/coach.ts";

// ANKER IST DIE ECHTE UHR, nicht ein festes Datum.
//
// buildAthleteContext hat KEINEN today-Parameter — es rechnet immer gegen
// todayIsoZurich(), und das ist richtig so: der Block beschreibt das Jetzt
// des Athleten. Die erste Fassung dieses Tests hat trotzdem ein today-Feld
// uebergeben (wo es folgenlos im Objekt verschwand) und ihre Daten auf den
// 2026-08-19 verankert. Sie bestand an dem Tag und fiel am naechsten um,
// weil die Sieben-Tage-Fenster des Screenings dann einen Tag daneben lagen.
//
// Ein Test, der nur am Tag seiner Entstehung gruen ist, ist schlimmer als
// keiner: er kostet beim naechsten Lauf eine Fehlersuche am falschen Ort.
const HEUTE = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(new Date());

function tagVor(n) {
  const d = new Date(`${HEUTE}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** Ein Athlet mit dem Minimum, das buildAthleteContext braucht. */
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
    // RELATIV zu heute, nicht fest: mit einem festen Datum faellt der Test
    // alle zwoelf Wochen um, weil der Athlet dann in der Deloadwoche steckt
    // und das Formsignal dort zu Recht "nicht beurteilbar" meldet (am
    // 07.09.2026 genau so aufgefallen). Eine Woche Mitgliedschaft ist nie
    // Test- oder Deloadwoche.
    memberSince: new Date(`${tagVor(7)}T00:00:00Z`),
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

function aktivitaet(datum, min, zusatz = {}) {
  return {
    id: `a-${datum}-${min}`,
    date: datum,
    type: "running",
    title: "Dauerlauf",
    distanceKm: min / 5,
    durationMin: min,
    avgHr: 140,
    avgPaceMinPerKm: 5,
    source: "Garmin",
    garminDetail: null,
    ...zusatz,
  };
}

function gesundheit(datum, stunden) {
  return {
    date: datum,
    sleepHours: stunden,
    restingHr: 50,
    hrv: 60,
    bodyBattery: null,
    weightKg: null,
    source: "Garmin",
    sleepStatus: null,
    sleepEndAt: null,
    sleepDetail: null,
    restingHrMethod: null,
    stressScore: null,
  };
}

function kontext(zusatz = {}) {
  return buildAthleteContext({
    profile: profil(zusatz.profil ?? {}),
    memory: [],
    activities: zusatz.activities ?? [],
    healthDays: zusatz.healthDays ?? [],
    races: [],
    plan: [],
    ...(zusatz.rest ?? {}),
  });
}

test("Energieverfuegbarkeits-Block im echten Kontext", async (t) => {
  await t.test("er erscheint ueberhaupt", () => {
    const text = kontext();
    assert.ok(text.includes("## Energieverfuegbarkeit (Screening, Abschnitt 6)"), "der Block fehlt im Kontext");
  });

  await t.test("und steht zwischen Ueberlastung und Gate", () => {
    // Die Reihenfolge ist Absicht: erst der akute Zustand (5.4), dann das
    // Mehrwochen-Muster (6.1), dann die Tagesentscheidung (15.1).
    const text = kontext();
    const ueberlastung = text.indexOf("## Ueberlastung (gerechnet)");
    const energie = text.indexOf("## Energieverfuegbarkeit");
    const gate = text.indexOf("## Gate fuer die naechsten Einheiten");
    assert.ok(ueberlastung >= 0 && energie >= 0 && gate >= 0, "ein Block fehlt");
    assert.ok(ueberlastung < energie, "Energieverfuegbarkeit steht vor der Ueberlastung");
    assert.ok(energie < gate, "Energieverfuegbarkeit steht nach dem Gate");
  });

  await t.test("ohne jede Datengrundlage meldet er 'NICHT BEURTEILBAR', nicht 'unauffaellig'", () => {
    const text = kontext();
    assert.ok(text.includes("NICHT BEURTEILBAR"), "ein leeres Konto bekommt ein Urteil, das es nicht geben kann");
    assert.ok(!text.includes("Unauffaellig ("), "ein leeres Konto wird als unauffaellig gemeldet");
  });

  await t.test("fehlende Stammdaten werden beim Namen genannt und mit Handlungsaufforderung", () => {
    // Der heute wertvollste Rueckgabewert des ganzen Moduls: zwei der vier
    // Produktionskonten haben weder Geburtsjahr noch Koerpergroesse, und
    // niemand hat sie je danach gefragt.
    const text = kontext();
    assert.ok(text.includes("Geburtsjahr"), "das fehlende Geburtsjahr wird nicht genannt");
    assert.ok(text.includes("Koerpergroesse"), "die fehlende Koerpergroesse wird nicht genannt");
    assert.ok(text.includes("Frag den Athleten danach"), "die Handlungsaufforderung fehlt");
  });

  await t.test("sind die Stammdaten da, verschwindet die Aufforderung", () => {
    const text = kontext({
      profil: { birthYear: 1996, heightCm: 178, sex: "m" },
      healthDays: [{ ...gesundheit(tagVor(0), 8), weightKg: 72 }],
    });
    assert.ok(!text.includes("Frag den Athleten danach"), "die Aufforderung bleibt trotz vollstaendiger Angaben");
  });

  await t.test("mit Daten wird geurteilt statt geschwiegen", () => {
    const activities = [];
    for (let i = 0; i < 30; i++) activities.push(aktivitaet(tagVor(i), 60));
    const healthDays = [];
    for (let i = 0; i < 40; i++) healthDays.push(gesundheit(tagVor(i), 8));
    const text = kontext({ activities, healthDays, profil: { birthYear: 1996, heightCm: 178 } });
    assert.ok(!text.includes("NICHT BEURTEILBAR"), "trotz 30 Aktivitaeten und 40 Naechten kein Urteil");
    assert.ok(/Unauffaellig \(\d+ von 4 Signalen beurteilbar\)/.test(text), "die Zaehlung der Signale fehlt");
  });

  await t.test("ein echtes Muster erscheint als VERDACHT samt Massnahme", () => {
    // Form kommt ueber zwei Wochen nicht zurueck bei konstanter Last, dazu drei
    // Naechte deutlich unter der eigenen Norm.
    const activities = [];
    // Gleichmaessige Last, damit "nicht gestiegen" gilt.
    for (let i = 0; i < 21; i++) activities.push(aktivitaet(tagVor(i), 200));
    const healthDays = [];
    for (let i = 0; i < 3; i++) healthDays.push(gesundheit(tagVor(i), 5.5));
    for (let i = 3; i < 45; i++) healthDays.push(gesundheit(tagVor(i), 8.0));
    const text = kontext({ activities, healthDays, profil: { birthYear: 1996, heightCm: 178 } });
    assert.ok(text.includes("VERDACHT"), `kein Verdacht trotz Muster:\n${text.slice(text.indexOf("## Energie"), text.indexOf("## Gate"))}`);
    assert.ok(text.includes("MASSNAHME:"), "die Massnahme fehlt");
    assert.ok(text.includes("limitierender Faktor"), "der Satz aus 6.3 fehlt");
    assert.ok(text.includes("NICHT gekuerzt"), "die Abgrenzung 'pausiert, nicht gekuerzt' fehlt");
  });

  await t.test("der Block kostet im ruhigen Fall wenig", () => {
    // Er geht bei JEDER Nachricht mit. Die erste Fassung listete jede Luecke im
    // Volltext und kostete rund 124 Tokens fuer "wissen wir nicht".
    const text = kontext({
      profil: { birthYear: 1996, heightCm: 178 },
      healthDays: Array.from({ length: 40 }, (_, i) => ({ ...gesundheit(tagVor(i), 8), weightKg: 72 })),
    });
    const block = text.slice(text.indexOf("## Energieverfuegbarkeit"), text.indexOf("## Gate fuer die naechsten"));
    assert.ok(block.length < 350, `der Block ist auf ${block.length} Zeichen gewachsen`);
  });
});
