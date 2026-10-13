// RF-12 (Athletinnen-Framework, 6.3): die Koerperkompositions-Anzeige wird bei
// aktivem REDs-Verdachtsweg ausgeblendet — bis zur aerztlichen Klaerung.
//
// ── WAS AUF DEM SPIEL STEHT ────────────────────────────────────────────────
// Das Ausblenden selbst waere in einer Stunde gebaut gewesen; der AUSSTIEG
// war der Grund, warum RF-12 als einziger Punkt aus Phase 6 liegen blieb.
// Ohne Ausstieg waere die Ausblendung entweder dauerhaft, oder sie kehrte
// beim Abklingen des Signals unbemerkt zurueck — "ein abklingendes Signal ist
// keine aerztliche Klaerung" (E4 im Auftrag). Deshalb zwei Zeitstempel und
// eine Episoden-Regel (lib/koerperkomposition.ts), die hier in beide
// Richtungen geprueft wird: ausgeblendet, nach Klaerung sichtbar, nach einer
// NEUEN Episode wieder ausgeblendet — und die Klaerung bleibt wirksam, auch
// wenn die Signale noch anstehen.
//
// Der zweite Teil haelt fest, dass es NUR EINE Zusammenstellung des Screenings
// gibt (lib/redsLage.ts): Kontext und Tresor-Zustand rufen dieselbe Funktion.
// Ein zweiter Zusammenbau im Zustand waere die "zweite Aufloesung", vor der
// der Auftrag ausdruecklich warnt.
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
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const ohneKommentare = (p) =>
  lies(p)
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("//") && !l.trimStart().startsWith("*"))
    .join("\n");

const { koerperkompositionAusgeblendet, naechsterRedsMarker, KOERPERKOMPOSITION_HINWEIS } = await import("../lib/koerperkomposition.ts");

const T = (iso) => new Date(iso);

// ── 1. Die reine Regel ─────────────────────────────────────────────────────

test("koerperkompositionAusgeblendet — nur Athletin, nur mit offener Episode", async (t) => {
  await t.test("ein Mann ist nie betroffen, auch mit Marker", () => {
    assert.equal(koerperkompositionAusgeblendet({ sex: "m", redsVerdachtSeit: T("2026-09-01"), koerperkompositionGeklaertAm: null }), false);
  });
  await t.test("ohne gesetztes Geschlecht wird nichts abgeleitet (RF-16)", () => {
    assert.equal(koerperkompositionAusgeblendet({ sex: null, redsVerdachtSeit: T("2026-09-01"), koerperkompositionGeklaertAm: null }), false);
  });
  await t.test("Athletin ohne Marker: sichtbar", () => {
    assert.equal(koerperkompositionAusgeblendet({ sex: "w", redsVerdachtSeit: null, koerperkompositionGeklaertAm: null }), false);
  });
  await t.test("Athletin mit Marker und ohne Klaerung: ausgeblendet", () => {
    assert.equal(koerperkompositionAusgeblendet({ sex: "w", redsVerdachtSeit: T("2026-09-01"), koerperkompositionGeklaertAm: null }), true);
  });
  await t.test("Klaerung NACH dem Marker hebt die Ausblendung auf", () => {
    assert.equal(
      koerperkompositionAusgeblendet({ sex: "w", redsVerdachtSeit: T("2026-09-01"), koerperkompositionGeklaertAm: T("2026-09-05") }),
      false,
    );
  });
  await t.test("eine Klaerung VOR einer neuen Episode zaehlt nicht mehr", () => {
    assert.equal(
      koerperkompositionAusgeblendet({ sex: "w", redsVerdachtSeit: T("2026-09-10"), koerperkompositionGeklaertAm: T("2026-09-05") }),
      true,
    );
  });
  await t.test("ISO-Strings aus der Datenbank werden wie Date gelesen, Unsinn wie 'kein Marker'", () => {
    assert.equal(koerperkompositionAusgeblendet({ sex: "w", redsVerdachtSeit: "2026-09-01T06:00:00.000Z", koerperkompositionGeklaertAm: null }), true);
    assert.equal(koerperkompositionAusgeblendet({ sex: "w", redsVerdachtSeit: "kein datum", koerperkompositionGeklaertAm: null }), false);
  });
});

test("naechsterRedsMarker — die Episoden-Regel in allen vier Zweigen", async (t) => {
  const jetzt = T("2026-09-07T10:00:00Z");
  await t.test("Verdacht ohne Marker beginnt eine Episode", () => {
    assert.equal(naechsterRedsMarker({ level: "verdacht", seit: null, geklaert: null, jetzt })?.getTime(), jetzt.getTime());
  });
  await t.test("Verdacht mit Marker laesst ihn stehen — auch nach einer Klaerung", () => {
    const seit = T("2026-09-01");
    assert.equal(naechsterRedsMarker({ level: "verdacht", seit, geklaert: null, jetzt }), seit);
    assert.equal(naechsterRedsMarker({ level: "verdacht", seit, geklaert: T("2026-09-05"), jetzt }), seit);
  });
  await t.test("kein Verdacht, Episode NICHT geklaert: der Marker bleibt (ein abklingendes Signal ist keine Klaerung)", () => {
    const seit = T("2026-09-01");
    for (const level of ["unauffaellig", "hinweis", "unbekannt"]) {
      assert.equal(naechsterRedsMarker({ level, seit, geklaert: null, jetzt }), seit, level);
    }
  });
  await t.test("kein Verdacht, Episode geklaert: der Marker faellt — die Episode ist zu Ende", () => {
    assert.equal(naechsterRedsMarker({ level: "unauffaellig", seit: T("2026-09-01"), geklaert: T("2026-09-05"), jetzt }), null);
  });
  await t.test("ohne Marker aendert 'kein Verdacht' nichts", () => {
    assert.equal(naechsterRedsMarker({ level: "unauffaellig", seit: null, geklaert: T("2026-09-05"), jetzt }), null);
  });
});

// ── 2. Der Marker in der Datenbank, ueber die echten Schreibpfade ──────────

const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { merkeRedsBeobachtung, getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
const { executeSettingsTool } = await import("../lib/settingsTool.ts");

async function konto(sex) {
  const [u] = await db
    .insert(users)
    .values({ email: `rf12-${randomUUID()}@test.local`, name: "Lea" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", sex, coachIntroCompleted: true });
  return u.id;
}

test("die ganze Episode ueber die Datenbank: Verdacht -> Klaerung -> Abklingen -> neuer Verdacht", async (t) => {
  const uid = await konto("w");
  t.after(async () => {
    await db.delete(users).where(eq(users.id, uid));
  });
  const lage = async () => {
    const p = await getAthleteProfile(uid);
    return {
      seit: p.redsVerdachtSeit,
      geklaert: p.koerperkompositionGeklaertAm,
      aus: koerperkompositionAusgeblendet({ sex: p.sex, redsVerdachtSeit: p.redsVerdachtSeit, koerperkompositionGeklaertAm: p.koerperkompositionGeklaertAm }),
    };
  };

  await t.test("vorher: kein Marker, sichtbar", async () => {
    assert.equal((await lage()).seit, null);
    assert.equal((await lage()).aus, false);
  });

  const t1 = T("2026-09-01T06:00:00Z");
  await t.test("ein Verdacht setzt den Marker und blendet aus", async () => {
    await merkeRedsBeobachtung(uid, "verdacht", t1);
    const l = await lage();
    assert.equal(l.seit?.getTime(), t1.getTime());
    assert.equal(l.aus, true);
  });

  await t.test("der Marker bleibt bei weiteren Verdachts-Laeufen unveraendert", async () => {
    await merkeRedsBeobachtung(uid, "verdacht", T("2026-09-02T06:00:00Z"));
    assert.equal((await lage()).seit?.getTime(), t1.getTime());
  });

  await t.test("abklingende Signale heben NICHTS auf", async () => {
    await merkeRedsBeobachtung(uid, "unauffaellig", T("2026-09-03T06:00:00Z"));
    const l = await lage();
    assert.equal(l.seit?.getTime(), t1.getTime());
    assert.equal(l.aus, true, "ohne Klaerung bleibt die Anzeige aus");
  });

  await t.test("die Athletin meldet die Klaerung ueber das Werkzeug — sichtbar, auch wenn der Verdacht noch ansteht", async () => {
    const antwort = await executeSettingsTool(uid, { koerperkompositionGeklaertAm: "2026-09-05" });
    assert.match(antwort, /geklärt am 2026-09-05/);
    assert.equal((await lage()).aus, false);
    // Ein Lauf, der den Verdacht weiterhin sieht, darf die Klaerung nicht kippen.
    await merkeRedsBeobachtung(uid, "verdacht", T("2026-09-06T06:00:00Z"));
    const l = await lage();
    assert.equal(l.seit?.getTime(), t1.getTime(), "die alte Episode laeuft weiter, kein neuer Marker");
    assert.equal(l.aus, false);
  });

  await t.test("nach dem Abklingen ist die geklaerte Episode zu Ende", async () => {
    await merkeRedsBeobachtung(uid, "unauffaellig", T("2026-09-05T18:00:00Z"));
    assert.equal((await lage()).seit, null);
  });

  await t.test("ein NEUER Verdacht danach blendet wieder aus", async () => {
    // Nach der Klaerung (05.09. mittags), aber vor 'heute' — sonst laege der
    // Marker fuer den 'heute'-Fall unten in der Zukunft.
    const t2 = T("2026-09-06T06:00:00Z");
    await merkeRedsBeobachtung(uid, "verdacht", t2);
    const l = await lage();
    assert.equal(l.seit?.getTime(), t2.getTime());
    assert.equal(l.aus, true, "die Klaerung vom 05.09. gilt nicht fuer eine Episode vom 01.10.");
  });

  await t.test("das Werkzeug lehnt Unsinn ab und schreibt dann nichts", async () => {
    const antwort = await executeSettingsTool(uid, { koerperkompositionGeklaertAm: "irgendwann" });
    assert.match(antwort, /kein Datum/);
    assert.equal((await lage()).geklaert?.toISOString().slice(0, 10), "2026-09-05");
  });

  await t.test("'heute' setzt das heutige Datum", async () => {
    await executeSettingsTool(uid, { koerperkompositionGeklaertAm: "heute" });
    const heute = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(new Date());
    assert.equal((await lage()).geklaert?.toISOString().slice(0, 10), heute);
    assert.equal((await lage()).aus, false);
  });
});

test("bei einem Mann wird der Marker gefuehrt, wirkt aber nicht auf die Anzeige", async (t) => {
  const uid = await konto("m");
  t.after(async () => {
    await db.delete(users).where(eq(users.id, uid));
  });
  await merkeRedsBeobachtung(uid, "verdacht", T("2026-09-01T06:00:00Z"));
  const p = await getAthleteProfile(uid);
  assert.ok(p.redsVerdachtSeit, "der Marker ist Diagnose fuer /admin, auch bei Maennern");
  assert.equal(koerperkompositionAusgeblendet({ sex: p.sex, redsVerdachtSeit: p.redsVerdachtSeit, koerperkompositionGeklaertAm: null }), false);
  // updateAthleteProfile kann die Klaerung setzen (der Weg des Werkzeugs).
  await updateAthleteProfile(uid, { koerperkompositionGeklaertAm: T("2026-09-02") });
  assert.equal((await getAthleteProfile(uid)).koerperkompositionGeklaertAm?.toISOString().slice(0, 10), "2026-09-02");
});

// ── 3. Der Kontext: der Coach nennt kein Gewicht, das die Athletin nicht sieht ──

const { buildAthleteContext } = await import("../lib/coach.ts");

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
    birthYear: 1996,
    heightCm: 168,
    sex: "w",
    trainingAgeYears: null,
    indexFingerCm: null,
    redsVerdachtSeit: null,
    koerperkompositionGeklaertAm: null,
    ...zusatz,
  };
}

const HEUTE = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(new Date());
const gesundheit = () => [
  { date: HEUTE, sleepHours: 7.5, restingHr: 52, hrv: 70, bodyBattery: null, weightKg: 55.4, source: "Garmin", sleepStatus: null, sleepEndAt: null, sleepDetail: null, restingHrMethod: null, stressScore: null },
];

test("buildAthleteContext blendet das Gewicht in beiden Darstellungen aus", async (t) => {
  const kontext = (zusatz, compact) =>
    buildAthleteContext({ profile: profil(zusatz), memory: [], activities: [], healthDays: gesundheit(), races: [], plan: [], compact });

  await t.test("ohne Verdacht steht das Gewicht drin (Regression)", () => {
    for (const compact of [true, false]) {
      assert.match(kontext({}, compact), /Gewicht 55\.4 kg/, compact ? "kompakt" : "voll");
    }
  });
  await t.test("mit offenem Verdacht steht statt der Zahl der Hinweis", () => {
    for (const compact of [true, false]) {
      const text = kontext({ redsVerdachtSeit: new Date("2026-09-01T06:00:00Z") }, compact);
      assert.doesNotMatch(text, /55\.4/, compact ? "kompakt nennt die Zahl" : "voll nennt die Zahl");
      assert.match(text, /Anzeige ausgeblendet \(RF-12/, compact ? "kompakt" : "voll");
      assert.match(text, /koerperkompositionGeklaertAm/, "der Coach muss den Ausstieg kennen");
    }
  });
  await t.test("nach der Klaerung ist das Gewicht wieder da", () => {
    const text = kontext({ redsVerdachtSeit: new Date("2026-09-01T06:00:00Z"), koerperkompositionGeklaertAm: new Date("2026-09-05T12:00:00Z") }, true);
    assert.match(text, /Gewicht 55\.4 kg/);
  });
  await t.test("bei einem Mann aendert der Marker nichts", () => {
    assert.match(kontext({ sex: "m", redsVerdachtSeit: new Date("2026-09-01T06:00:00Z") }, true), /Gewicht 55\.4 kg/);
  });
  await t.test("die Bedarfsrechnung laeuft mit dem Gewicht weiter (Verarbeitung unangetastet)", () => {
    // Ohne Gewicht meldet das Screening "Koerpergewicht" als fehlend; mit
    // ausgeblendeter Anzeige darf das NICHT passieren.
    const text = kontext({ redsVerdachtSeit: new Date("2026-09-01T06:00:00Z") }, true);
    assert.doesNotMatch(text, /Koerpergewicht/, "die Ausblendung hat das Gewicht aus der Rechnung genommen");
  });
});

// ── 4. Eine Zusammenstellung, nicht zwei ────────────────────────────────────

test("das Screening wird an genau einer Stelle zusammengestellt", async (t) => {
  await t.test("screenEnergieverfuegbarkeit ruft nur lib/redsLage.ts", () => {
    assert.match(ohneKommentare("../lib/redsLage.ts"), /screenEnergieverfuegbarkeit\(/);
    assert.doesNotMatch(ohneKommentare("../lib/coach.ts"), /screenEnergieverfuegbarkeit\(/, "coach.ts baut wieder selbst zusammen");
    assert.doesNotMatch(ohneKommentare("../lib/engines/state.ts"), /screenEnergieverfuegbarkeit\(/, "state.ts baut selbst zusammen");
  });
  await t.test("Kontext und Zustand rufen dieselbe Funktion", () => {
    assert.match(ohneKommentare("../lib/coach.ts"), /bewerteEnergieverfuegbarkeit\(/);
    assert.match(ohneKommentare("../lib/engines/state.ts"), /bewerteEnergieverfuegbarkeit\(/);
  });
  await t.test("der proaktive Lauf fuehrt den Marker aus dem Zustand", () => {
    assert.match(ohneKommentare("../lib/proactive.ts"), /merkeRedsBeobachtung\(userId, state\.reds\.level\)/);
  });
  await t.test("die Anzeige-Stellen fragen die Regel, nicht ein eigenes Urteil", () => {
    const analytics = ohneKommentare("../app/analytics/page.tsx");
    assert.match(analytics, /koerperkompositionAusgeblendet\(/);
    assert.match(analytics, /KOERPERKOMPOSITION_HINWEIS/);
    assert.match(analytics, /ohneGewicht=\{koerperAus\}/, "das Garmin-Panel bekommt den Schalter nicht");
    assert.match(ohneKommentare("../components/GarminPanel.tsx"), /!ohneGewicht/);
    assert.match(KOERPERKOMPOSITION_HINWEIS, /ärztlich geklärt/);
    // Der Satz steht vor der Athletin — ohne Regelnummer, seit die
    // Trainingsgrundlagen intern sind (13.10.2026, lib/internesWissen.ts).
    assert.doesNotMatch(KOERPERKOMPOSITION_HINWEIS, /RF-\d/);
  });
});

// ── 5. Der Zustand traegt das Urteil ───────────────────────────────────────

const { loadAthleteState } = await import("../lib/engines/state.ts");

test("loadAthleteState liefert dasselbe Screening wie der Kontext", async (t) => {
  const uid = await konto("w");
  t.after(async () => {
    await db.delete(users).where(eq(users.id, uid));
  });
  const state = await loadAthleteState(uid);
  assert.ok(["unbekannt", "unauffaellig", "hinweis", "verdacht"].includes(state.reds.level), `unerwartetes Level: ${state.reds.level}`);
  assert.equal(state.reds.level, "unbekannt", "ein leeres Konto hat nichts zu beurteilen");
});
