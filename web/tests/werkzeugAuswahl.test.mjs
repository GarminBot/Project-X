// Werkzeuge fuer nicht verbundene Apps gehen gar nicht erst mit.
//
// WARUM: In Produktion waren neun der dreizehn Live-Werkzeuge fuer Anbieter da,
// die niemand verbunden hat (WHOOP, Oura, Polar, Suunto). Sie kosteten bei
// JEDER Nachricht Tokens und konnten nur "nicht verbunden" antworten.
//
// ── DER UNTERSCHIED ZUR ZURUECKHALTUNG VOM 26.08., der alles entscheidet ────
//
// Damals wurden Werkzeuge weggefiltert, die FUNKTIONIERT haetten — ein Athlet
// fragte nach seinen Strava-Segmenten, und der Coach konnte nicht antworten.
// Hier faellt nur weg, was garantiert "nicht verbunden" ergaebe. Es geht also
// keine beantwortbare Frage verloren.
//
// Dieser Test haelt genau diese Grenze fest: die Konto-Werkzeuge sind IMMER
// dabei, ohne Argument kommt ALLES mit (sicherer Rueckfall), und ein Werkzeug
// verschwindet nur zusammen mit seiner App.
import { test } from "node:test";
import assert from "node:assert/strict";
import { COACH_TOOLS, coachTools } from "../lib/coachTools.ts";
import { GARMIN_PER_PASSWORT, GARMIN_UMGESTELLT } from "../lib/garminWeg.ts";

const namen = (liste) => liste.map((t) => t.name);

/** Werkzeuge, die an einer App haengen — der Rest ist Konto-Werkzeug. */
const APP_WERKZEUGE = new Set([
  "get_live_garmin_data",
  "push_workout_to_watch",
  "get_whoop_recovery",
  "get_whoop_strain",
  "get_oura_readiness",
  "get_oura_activity",
  "get_oura_sessions",
  "get_polar_recharge",
  "get_polar_thresholds",
  "get_polar_cardio_load",
  "get_suunto_workouts",
  "get_google_health_devices",
  "get_calendar_events",
  "manage_calendar",
  // Der HealthKit-Tresor wird nur von der iOS-Sync-App gefuellt.
  "get_health_samples",
  // Der Schalter fuer die Zeile in der Strava-Beschreibung (28.09.2026, nur noch Schalter seit 23.12.2026).
  "edit_strava_description",
]);

test("Apple Health schaltet den Tresor-Zugriff frei, sonst bleibt er weg", () => {
  assert.ok(namen(coachTools(new Set(["apple_health"]))).includes("get_health_samples"));
  assert.equal(namen(coachTools(new Set(["garmin", "strava"]))).includes("get_health_samples"), false, "ohne Sync-App gaebe es nichts zu lesen");
});

test("ohne Argument kommen ALLE Werkzeuge mit — der sichere Rueckfall", () => {
  // Schlaegt die Verbindungsabfrage fehl, ist ein Werkzeug zu viel harmlos.
  // Eines zu wenig ist der teuerste Fehler, den dieser Assistent machen kann.
  assert.deepEqual(namen(coachTools()), namen(COACH_TOOLS));
  assert.deepEqual(namen(coachTools(null)), namen(COACH_TOOLS));
  assert.deepEqual(namen(coachTools(undefined)), namen(COACH_TOOLS));
});

test("nur Garmin: Garmin-Werkzeuge bleiben, die anderen Apps fallen weg", () => {
  const t = namen(coachTools(new Set(["garmin"])));
  assert.ok(t.includes("get_live_garmin_data"), "Garmins Live-Abruf fehlt");
  assert.ok(t.includes("push_workout_to_watch"), "der Uhr-Push fehlt");
  for (const weg of [
    "edit_strava_description",
    "get_whoop_recovery",
    "get_whoop_strain",
    "get_oura_readiness",
    "get_polar_recharge",
    "get_suunto_workouts",
    "get_google_health_devices",
    "get_calendar_events",
    "manage_calendar",
  ]) {
    assert.equal(t.includes(weg), false, `${weg} ist ohne seine App dabei`);
  }
});

test("Garmin + Strava: beide da, der Rest weg", () => {
  const t = namen(coachTools(new Set(["garmin", "strava"])));
  for (const da of ["get_live_garmin_data", "edit_strava_description"]) {
    assert.ok(t.includes(da), `${da} fehlt`);
  }
  for (const weg of ["get_whoop_recovery", "get_oura_readiness", "get_polar_recharge", "get_suunto_workouts"]) {
    assert.equal(t.includes(weg), false, `${weg} ist dabei`);
  }
});

test("jeder Kalender-Anbieter schaltet die Kalender-Werkzeuge frei", () => {
  // Ein Athlet kann Abo, CalDAV oder Google haben — jedes einzeln muss reichen.
  for (const p of ["google_calendar", "microsoft_calendar", "apple_calendar", "caldav", "ics_feed"]) {
    const t = namen(coachTools(new Set([p])));
    assert.ok(t.includes("get_calendar_events"), `${p} schaltet get_calendar_events nicht frei`);
    assert.ok(t.includes("manage_calendar"), `${p} schaltet manage_calendar nicht frei`);
  }
});

test("die Konto-Werkzeuge sind IMMER dabei — auch ohne jede Verbindung", () => {
  const ohneAlles = namen(coachTools(new Set()));
  const konto = namen(COACH_TOOLS).filter((n) => !APP_WERKZEUGE.has(n));
  assert.ok(konto.length >= 10, `zu wenige Konto-Werkzeuge erkannt (${konto.length})`);
  assert.deepEqual(ohneAlles, konto, "ohne Verbindung bleiben genau die Konto-Werkzeuge");
  // Die wichtigsten namentlich, damit ein Umbenennen auffaellt.
  for (const pflicht of ["edit_planned_workouts", "log_meal", "manage_races", "manage_memory", "update_athlete_settings"]) {
    assert.ok(ohneAlles.includes(pflicht), `${pflicht} fehlt ohne Verbindung`);
  }
});

test("die Reihenfolge bleibt stabil — sonst zerfaellt der Prompt-Cache", () => {
  // Die Werkzeuge stehen VOR dem System-Prompt im Prefix, und der erste
  // Cache-Breakpoint sitzt dahinter. Gleiche Verbindungen muessen deshalb
  // einen byte-identischen Prefix ergeben.
  const a = JSON.stringify(coachTools(new Set(["garmin", "strava"])));
  const b = JSON.stringify(coachTools(new Set(["strava", "garmin"])));
  assert.equal(a, b, "die Mengen-Reihenfolge schlaegt auf die Werkzeugliste durch");
  // Und die Teilmenge behaelt die Ordnung der Gesamtliste.
  const voll = namen(COACH_TOOLS);
  const teil = namen(coachTools(new Set(["garmin"])));
  assert.deepEqual(teil, voll.filter((n) => teil.includes(n)), "die Ordnung weicht von COACH_TOOLS ab");
});

test("jedes App-Werkzeug verschwindet auch wirklich ohne seine App", () => {
  // Der Waechter: kommt ein neues Live-Werkzeug dazu, ohne in der Zuordnung
  // erfasst zu sein, ginge es dauerhaft an jeden Athleten — und der Gewinn
  // waere still weg.
  const ohneAlles = new Set(namen(coachTools(new Set())));
  for (const name of namen(COACH_TOOLS)) {
    const istApp = /^get_(strava|whoop|oura|polar|suunto|google_health)_|^get_live_garmin_data$|^get_calendar_events$/.test(name);
    if (!istApp) continue;
    assert.equal(ohneAlles.has(name), false, `${name} haengt an einer App, geht aber ohne Verbindung mit`);
  }
});

test("der Gewinn ist messbar", () => {
  const alle = COACH_TOOLS.length;
  const nurGarminStrava = coachTools(new Set(["garmin", "strava"])).length;
  assert.ok(
    nurGarminStrava < alle - 5,
    `erwartet deutlich weniger Werkzeuge, bekommen ${nurGarminStrava} von ${alle}`,
  );
});

// ── DER KONTEXT MUSS DEN GRUND NENNEN ──────────────────────────────────────
//
// Ohne Werkzeug wuesste der Coach sonst nicht, WARUM er WHOOP nicht abrufen
// kann. Er wuerde "dazu habe ich kein Werkzeug" sagen statt "du hast WHOOP
// nicht verbunden" — fuer den Athleten der Unterschied zwischen einem Defekt
// und einer Einstellung.
const { buildAthleteContext } = await import("../lib/coach.ts");

function profil() {
  return {
    userId: "test", sport: "laufsport", level: "amateur", goal: null, city: null,
    weeklyGoalHours: null, constraints: null, preferences: null, methodologyPreference: null,
    memberSince: new Date("2026-01-05T00:00:00Z"), coachIntroCompleted: true,
    performanceSettings: null, timezone: "Europe/Zurich",
  };
}
const kontext = (verbundeneApps) =>
  buildAthleteContext({ profile: profil(), memory: [], activities: [], healthDays: [], races: [], plan: [], verbundeneApps });

test("der Kontext nennt die verbundenen Apps und die fehlenden", () => {
  const t = kontext(new Set(["garmin", "strava"]));
  assert.match(t, /## Verbundene Apps/);
  assert.match(t, /Garmin/);
  assert.match(t, /Strava/);
  assert.match(t, /Nicht verbunden:.*Polar/, "die fehlenden Apps werden nicht genannt");
  assert.match(t, /verbindungen/i, "der Weg zur Abhilfe fehlt");
});

test("was sich noch nicht verbinden laesst, heisst „kommt bald“ — kein Verweis auf /verbindungen", () => {
  // Bis zum 29.10.2026 stand WHOOP in „Nicht verbunden: … verweis auf
  // /verbindungen“ — dort gab es fuer WHOOP aber keinen Knopf (keine
  // Schluessel, lib/geraeteStand.ts). Der Coach schickte den Athleten ins Leere.
  const t = kontext(new Set(["garmin", "strava"]));
  const nicht = t.split("\n").find((z) => z.startsWith("Nicht verbunden:")) ?? "";
  const bald = t.split("\n").find((z) => z.startsWith("Noch nicht verbindbar, kommt bald:")) ?? "";
  assert.ok(bald, "die Zeile „kommt bald“ fehlt");
  for (const name of ["WHOOP", "Oura", "Suunto", "COROS"]) {
    assert.ok(bald.includes(name), `${name} fehlt unter „kommt bald“: ${bald}`);
    assert.ok(!nicht.includes(name), `${name} steht unter „Nicht verbunden“ mit Verweis auf /verbindungen: ${nicht}`);
  }
  assert.match(bald, /NICHT auf \/verbindungen/);
  // Gegenprobe: was verbindbar ist, bleibt bei „Nicht verbunden“ — seit dem
  // 03.11.2026 auch Wahoo und Google Health (lib/geraeteStand.ts). Nur die
  // Aufzaehlung zaehlt: der Satz danach nennt Apple Health als Umweg.
  const baldListe = bald.split(". ")[0];
  for (const name of ["Polar", "Apple Health", "Wahoo", "Google Health"]) {
    assert.ok(nicht.includes(name), `${name} fehlt unter „Nicht verbunden“: ${nicht}`);
    assert.ok(!baldListe.includes(name), `${name} steht unter „kommt bald“, laesst sich aber verbinden: ${baldListe}`);
  }
});

test("haengt Garmin noch am Passwort, weiss der Coach, dass eine Umstellung nicht gelungen ist", () => {
  // Am 28.12.2026 schrieb ein Athlet «Gemacht», und der Coach bestaetigte: «Gut, dann läuft es ab jetzt
  // direkt über Garmin». Umgestellt war nichts. Im Kontext stand nur, dass Garmin verbunden ist.
  const alt = kontext(new Set(["garmin", GARMIN_PER_PASSWORT]));
  const zeile = alt.split("\n").find((z) => z.startsWith("Garmin: NICHT umgestellt"));
  assert.ok(zeile, "die Zeile fehlt");
  assert.match(zeile, /auch wenn er schreibt, er habe es gemacht.*nicht angekommen.*bestaetige nichts.*\/verbindungen.*15\. Januar 2027.*Sprich es nicht von dir aus an/);
  assert.doesNotMatch(alt, new RegExp(GARMIN_PER_PASSWORT), "die Kennung ist kein Name fuer ein Geraet");
  assert.match(alt, /^Garmin$/m, "verbunden ist Garmin trotzdem");
  const neu = kontext(new Set(["garmin", GARMIN_UMGESTELLT]));
  assert.doesNotMatch(neu, new RegExp(`NICHT umgestellt|Garmin-Passwort|${GARMIN_UMGESTELLT}`));
  assert.match(neu, /^Garmin: umgestellt, .*ob das geklappt hat: ja\./m, "sonst sagt er, das koenne er nicht sehen");
  for (const ohne of [["polar"], ["garmin"]]) assert.doesNotMatch(kontext(new Set(ohne)), /umgestellt/, "ohne Angabe aus der Datenbank sagt er nichts dazu");
  for (const zusatz of [GARMIN_PER_PASSWORT, GARMIN_UMGESTELLT]) assert.deepEqual(coachTools(new Set(["garmin", zusatz])), coachTools(new Set(["garmin"])), "dieselben Werkzeuge");
});

test("ohne den Parameter entfaellt der Block ganz", () => {
  // Die proaktiven Pfade uebergeben ihn nicht — dort waere er nur Ballast,
  // weil sie ohnehin keine App-Werkzeuge nutzen.
  assert.equal(/## Verbundene Apps/.test(kontext(undefined)), false);
});

test("alles verbunden: keine Nicht-verbunden-Zeile", () => {
  const alle = new Set(["garmin", "strava", "whoop", "oura", "polar", "suunto", "wahoo", "coros", "apple_health", "google_health", "caldav"]);
  const t = kontext(alle);
  assert.match(t, /## Verbundene Apps/);
  assert.equal(/Nicht verbunden/.test(t), false, "es wird etwas als fehlend gemeldet, obwohl alles da ist");
  assert.match(t, /Kalender/, "der Kalender fehlt in der Aufzaehlung");
});

test("ein falsches Argument kippt nicht den Chat", () => {
  // Gefunden beim Umbau: tests/liveWerkzeuge.test.mjs rief noch coachTools(true)
  // — ein Ueberbleibsel des frueheren Schalters. Das lief in ".has is not a
  // function" und haette in Produktion nicht ein Werkzeug gekostet, sondern die
  // ganze Antwort. Im Zweifel also alles mitschicken statt zu werfen.
  for (const mist of [true, false, 0, 1, "garmin", ["garmin"], {}, { has: 1 }, NaN]) {
    let liste;
    assert.doesNotThrow(() => { liste = coachTools(mist); }, `coachTools(${JSON.stringify(mist)}) wirft`);
    assert.deepEqual(namen(liste), namen(COACH_TOOLS), `coachTools(${JSON.stringify(mist)}) filtert statt zurueckzufallen`);
  }
  // Eine echte Menge wird weiterhin ausgewertet — der Schutz darf ihn nicht
  // aushebeln.
  assert.ok(coachTools(new Set(["garmin"])).length < COACH_TOOLS.length);
});

test("Indoor-Plattformen: verbunden wird genannt, fehlend NICHT", () => {
  // Die Zeile "Nicht verbunden" hat einen engen Zweck: coachTools() laesst
  // Werkzeuge fuer nicht verbundene Apps weg, und ohne den Hinweis saehe der
  // Coach nur ein fehlendes Werkzeug ("dazu habe ich kein Werkzeug" statt "du
  // hast X nicht verbunden").
  //
  // Zwift und MyWhoosh haben GAR KEIN Werkzeug — nur einen Sync. Sie als
  // fehlend zu melden hiesse, in jedem gecachten Athletenkontext zwei
  // Plattformen aufzuzaehlen, die die allermeisten nie nutzen. Verbunden sind
  // sie dagegen eine Tatsache ueber diesen Athleten und gehoeren genannt.
  const ohne = kontext(new Set(["garmin"]));
  assert.equal(/Nicht verbunden:.*Zwift/.test(ohne), false, "Zwift wird als fehlend gemeldet");
  assert.equal(/Nicht verbunden:.*MyWhoosh/.test(ohne), false, "MyWhoosh wird als fehlend gemeldet");
  // Gegenprobe: die Zeile gibt es weiterhin, nur ohne die beiden — auch nicht
  // unter „kommt bald“ (beide lassen sich seit dem 03.11.2026 verbinden).
  assert.match(ohne, /Nicht verbunden:.*Polar/);
  assert.equal(/kommt bald:.*(Zwift|MyWhoosh)/.test(ohne), false, "Zwift oder MyWhoosh stehen unter „kommt bald“");

  const mit = kontext(new Set(["garmin", "zwift"]));
  assert.match(mit, /Zwift/, "eine verbundene Indoor-Plattform gehoert in den Kontext");
});
