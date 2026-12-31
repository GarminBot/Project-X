// Die Einrichtung in Schritten (AUFTRAG-ONBOARDING.md) — Phase 1: das Geruest.
//
// Drei Dinge werden hier festgehalten:
//  1. Das Schritt-Modell (lib/einrichten.ts) ist rein und verhaelt sich wie
//     beschrieben: von vorn bei unbekanntem Stand, zurueck erlaubt, nach vorn
//     nie am naechsten offenen Schritt vorbei, Fortschritt geht nicht verloren.
//  2. Alle Wege, die frueher ins Chat-Onboarding fuehrten, fuehren jetzt nach
//     /einrichten — Dashboard, Plan, Coach, /kennenlernen, Registrierung.
//  3. Waehrend der Einrichtung entsteht KEINE proaktive Nachricht und keine
//     Rueckmeldung nach dem Training, und was waehrend der Einrichtung
//     synchronisiert wurde, loest auch danach keine mehr aus. Live belegt am
//     17.08.: vier Trainings-Rueckmeldungen in dreissig Minuten, waehrend der
//     Athlet die Fragen beantwortete.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ohne = (p) =>
  readFileSync(new URL(p, import.meta.url), "utf8")
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("//") && !l.trimStart().startsWith("*"))
    .join("\n");

const {
  SCHRITTE,
  ERSTER_SCHRITT,
  LETZTER_SCHRITT,
  istSchrittId,
  naechsterSchritt,
  vorherigerSchritt,
  aktuellerSchritt,
  neuerStand,
} = await import("../lib/einrichten.ts");

test("Schritt-Modell", async (t) => {
  await t.test("zehn Schritte, eindeutige Kennungen, Geraete zuerst und der Abschluss zuletzt", () => {
    assert.equal(SCHRITTE.length, 10);
    assert.equal(new Set(SCHRITTE.map((s) => s.id)).size, SCHRITTE.length);
    assert.equal(ERSTER_SCHRITT, "geraete");
    assert.equal(LETZTER_SCHRITT, "abschluss");
    for (const s of SCHRITTE) {
      assert.ok(s.titel.length > 3 && s.satz.length > 20, `${s.id} ohne Titel oder Satz`);
    }
  });

  await t.test("unbekannter oder leerer Stand heisst: von vorn", () => {
    assert.equal(naechsterSchritt(null), "geraete");
    assert.equal(naechsterSchritt(undefined), "geraete");
    assert.equal(naechsterSchritt("irgendwas"), "geraete");
    assert.equal(istSchrittId("irgendwas"), false);
  });

  await t.test("der Nachfolger folgt der Liste, der letzte bleibt der letzte", () => {
    assert.equal(naechsterSchritt("geraete"), "koerper");
    assert.equal(naechsterSchritt("sport"), "erfahrung");
    assert.equal(naechsterSchritt("plan"), "abschluss");
    assert.equal(naechsterSchritt("abschluss"), "abschluss");
    assert.equal(vorherigerSchritt("geraete"), null);
    assert.equal(vorherigerSchritt("koerper"), "geraete");
  });

  await t.test("zurueck ja, nach vorn nie am naechsten offenen vorbei", () => {
    // Erledigt bis "sport" -> offen ist "erfahrung".
    assert.equal(aktuellerSchritt("sport", null), "erfahrung");
    assert.equal(aktuellerSchritt("sport", "geraete"), "geraete", "zurueck zu einem erledigten Schritt");
    assert.equal(aktuellerSchritt("sport", "erfahrung"), "erfahrung", "der naechste offene ist erreichbar");
    assert.equal(aktuellerSchritt("sport", "abschluss"), "erfahrung", "der Abschluss ist per Adresse NICHT erreichbar");
    assert.equal(aktuellerSchritt("sport", "quatsch"), "erfahrung", "Muell in der Adresse wird ignoriert");
    assert.equal(aktuellerSchritt(null, "coach"), "geraete", "ohne Stand gibt es nur den ersten");
  });

  await t.test("Weiter merkt nur Fortschritt, nie Rueckschritt", () => {
    assert.equal(neuerStand(null, "geraete"), "geraete");
    assert.equal(neuerStand("geraete", "koerper"), "koerper");
    // Von Schritt 7 zurueck zu Schritt 3 und dort "Weiter": der Stand bleibt 7.
    assert.equal(neuerStand("coach", "sport"), "coach");
    assert.equal(neuerStand("coach", "coach"), "coach");
  });
});

test("alle Wege fuehren nach /einrichten, keiner mehr ins Chat-Onboarding", async (t) => {
  await t.test("Dashboard, Plan und Coach leiten ohne abgeschlossene Einrichtung nach /einrichten", () => {
    // Seit dem 17.11.2026 ueber zielOhneEinrichtung: die Einrichtung, ein Konto
    // fuer KI-Apps auf /ki (lib/mcp/einstieg.ts). Nie in den Chat.
    for (const p of ["../app/page.tsx", "../app/plan/page.tsx", "../app/coach/page.tsx"]) {
      const code = ohne(p);
      assert.ok(/redirect\(await zielOhneEinrichtung\(user\.sub, profile\)\)/.test(code), `${p} leitet nicht ueber zielOhneEinrichtung`);
      assert.ok(!/coachIntroCompleted[^\n]*\n[^\n]*redirect\("\/coach"\)/.test(code), `${p} leitet noch nach /coach`);
    }
    const regel = ohne("../lib/mcp/einstieg.ts");
    assert.match(regel, /export type ZielOhneEinrichtung = "\/ki" \| "\/einrichten";/, "die Weiche kennt nur die Einrichtung und /ki");
  });

  await t.test("/kennenlernen und die Registrierung zeigen auf /einrichten", () => {
    assert.ok(/redirect\("\/einrichten"\)/.test(ohne("../app/kennenlernen/page.tsx")));
    // Ein Konto fuer KI-Apps geht auf /ki (lib/mcp/einstieg.ts), jedes andere in die Einrichtung.
    assert.ok(/redirect: fuerKiApps \? "\/ki" : "\/einrichten"/.test(ohne("../app/api/auth/signup/route.ts")));
    // Die Anmeldeseite folgt dem redirect-Feld des Servers; einen eigenen
    // Koerperdaten-Schritt hat sie nicht mehr (der ist Schritt 2 auf /einrichten).
    //
    // Das Formular liegt seit dem Mailversand in components/LoginFormular.tsx:
    // app/login/page.tsx ist nur noch die Server-Huelle, die abfragt, ob
    // ueberhaupt Mails verschickt werden koennen (davon haengt ab, ob
    // "Passwort vergessen" ein Knopf ist oder ein Verweis auf den Betreiber).
    const login = ohne("../components/LoginFormular.tsx");
    assert.ok(/router\.push\(data\.redirect/.test(login), "die Anmeldeseite folgt nicht dem redirect des Servers");
    assert.ok(!/router\.push\("\/coach"\)/.test(login), "die Registrierung schickt noch in den Chat");
    assert.ok(!/koerperAbsenden|schritt === "koerper"/.test(login), "der Koerperdaten-Schritt steht noch auf der Anmeldeseite");
  });

  await t.test("die Sperre steht VOR allem, was Nachrichten erzeugt", () => {
    const code = ohne("../lib/proactive.ts");
    const sperre = code.indexOf("if (!profile.coachIntroCompleted) {");
    const tresor = code.indexOf("let state: AthleteState | undefined;");
    const briefing = code.indexOf("sendMorningBriefing(");
    assert.ok(sperre > 0, "Sperre fehlt in lib/proactive.ts");
    assert.ok(sperre < tresor && sperre < briefing, "die Sperre kommt zu spaet — nach dem Tresor-Zustand oder dem Morgengruss");

    const sync = ohne("../lib/sync.ts");
    const kopf = sync.indexOf("async function postWorkoutRueckmeldung(");
    const gate = sync.indexOf("if (!profilVorab.coachIntroCompleted) return;", kopf);
    const abfrage = sync.indexOf("getUncoachedRecentActivities(userId, 2, { nichtVor: profilVorab.setupCompletedAt })", kopf);
    assert.ok(gate > kopf && abfrage > gate, "in lib/sync.ts fehlt die Sperre vor der Abfrage, oder nichtVor wird nicht mitgegeben");
  });
});

// ── Gegen die lokale Datenbank ───────────────────────────────────────────────

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { getUncoachedRecentActivities, getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
const { runDueProactiveWork, EINRICHTUNG_LAEUFT } = await import("../lib/proactive.ts");
const { sendPostWorkoutFeedback } = await import("../lib/sync.ts");

async function testkonto() {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `einrichten-${id}@test.invalid`, name: "Einrichtungs-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
  return id;
}
const weg = (id) => db.delete(users).where(eq(users.id, id));
const heute = new Date().toISOString().slice(0, 10);

async function einheit(userId, ext, createdAt) {
  await db.insert(activities).values({
    userId,
    externalId: ext,
    source: "Garmin",
    type: "Lauf",
    title: `Testlauf ${ext}`,
    date: heute,
    distanceKm: 8,
    durationMin: 45,
    createdAt,
    // Mit Aufzeichnung: ohne sie wartet die Rueckmeldung (wartetAufAufzeichnung, lib/sync.ts).
    garminDetailAt: createdAt,
  });
}

/** Jeder Netzaufruf waehrend der Sperre ist ein Fehler — ein Modellaufruf waere bezahlt. */
function ohneNetz() {
  const echt = globalThis.fetch;
  let aufrufe = 0;
  globalThis.fetch = async (url) => {
    aufrufe++;
    throw new Error(`Netzaufruf im Test: ${String(url).slice(0, 80)}`);
  };
  return { zaehler: () => aufrufe, zurueck: () => (globalThis.fetch = echt) };
}

test("Datenbank: Sperre und Grenze", async (t) => {
  const id = await testkonto();
  const netz = ohneNetz();
  try {
    await t.test("ein frisches Konto hat weder Schritt noch Abschluss", async () => {
      const p = await getAthleteProfile(id);
      assert.equal(p.coachIntroCompleted, false);
      assert.equal(p.setupSchritt, null);
      assert.equal(p.setupCompletedAt, null);
    });

    await t.test("nichtVor laesst nur Einheiten durch, die NACH dem Zeitpunkt in die Datenbank kamen", async () => {
      const grenze = new Date(Date.now() - 60_000);
      await einheit(id, "vorher", new Date(Date.now() - 3_600_000));
      await einheit(id, "nachher", new Date());
      const alle = await getUncoachedRecentActivities(id, 2);
      assert.deepEqual(alle.map((a) => a.externalId).sort(), ["nachher", "vorher"]);
      const danach = await getUncoachedRecentActivities(id, 2, { nichtVor: grenze });
      assert.deepEqual(danach.map((a) => a.externalId), ["nachher"]);
      const ohneGrenze = await getUncoachedRecentActivities(id, 2, { nichtVor: null });
      assert.equal(ohneGrenze.length, 2, "null heisst: keine Grenze (Bestandskonten)");
    });

    await t.test("waehrend der Einrichtung: keine Rueckmeldung nach dem Training, kein Netzaufruf", async () => {
      await sendPostWorkoutFeedback(id);
      const rows = await db.select().from(activities).where(eq(activities.userId, id));
      assert.ok(rows.every((r) => r.coachNote == null), "eine Einheit wurde trotz Einrichtung kommentiert");
      assert.equal(netz.zaehler(), 0, "es wurde ins Netz gegriffen");
    });

    await t.test("waehrend der Einrichtung: der proaktive Lauf sendet nichts und sagt warum", async () => {
      const out = await runDueProactiveWork(id);
      assert.equal(out.briefing, "aus");
      assert.equal(out.briefingGrund, EINRICHTUNG_LAEUFT);
      assert.equal(out.alarm, "uebersprungen");
      assert.equal(out.ernaehrung, "nicht-faellig");
      assert.equal(netz.zaehler(), 0, "es wurde ins Netz gegriffen");
      // Die Spur steht in der Datenbank — /admin zeigt den Grund, nicht ein leeres Feld.
      const p = await getAthleteProfile(id);
      assert.equal(p.proactiveLastRun?.briefingGrund, EINRICHTUNG_LAEUFT);
    });

    await t.test("nach dem Abschluss: die Sperre faellt, die Grenze bleibt", async () => {
      await updateAthleteProfile(id, { coachIntroCompleted: true, setupCompletedAt: new Date() });
      const p = await getAthleteProfile(id);
      assert.equal(p.coachIntroCompleted, true);
      assert.ok(p.setupCompletedAt instanceof Date);
      // Beide Test-Einheiten kamen VOR dem Abschluss in die Datenbank — fuer sie
      // gibt es auch jetzt keine Rueckmeldung mehr.
      const offen = await getUncoachedRecentActivities(id, 2, { nichtVor: p.setupCompletedAt });
      assert.equal(offen.length, 0);
    });
  } finally {
    netz.zurueck();
    await weg(id);
  }
});

// ── PHASE 4: DAS KENNENLERNEN IM CHAT IST WEG ────────────────────────────────
//
// Waechter gegen das Zurueckkommen: die Einrichtung laeuft auf /einrichten,
// in Code. Ein Prompt-Katalog, ein Modell-Flag oder eine Extrarunde im Chat
// waeren die zweite Aufloesung, die der Auftrag abgeschafft hat.
test("Phase 4: kein Kennenlernen mehr im Chat", async (t) => {
  const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

  await t.test("kein ONBOARDING_SUFFIX, kein Kennenlern-Block im Athletenkontext", () => {
    const c = lies("../lib/coach.ts");
    assert.ok(!/export const ONBOARDING_SUFFIX/.test(c), "der Fragenkatalog haengt wieder am System-Prompt");
    assert.ok(!/Kennenlernphase \(JETZT AKTIV\)/.test(c));
    assert.ok(!/## Kennenlernphase/.test(c), "der Kontext-Block ist zurueck");
    assert.ok(!/renderLevelVorschlag/.test(c));
  });

  await t.test("beide Chat-Pfade: keine Extrarunde, kein Suffix", () => {
    for (const p of ["../app/api/coach/route.ts", "../lib/chatbot.ts"]) {
      const s = lies(p);
      assert.ok(!/imKennenlernen/.test(s), `${p}: imKennenlernen`);
      assert.ok(!/ONBOARDING_SUFFIX/.test(s), `${p}: ONBOARDING_SUFFIX`);
      assert.match(s, /MAX_TOOL_ITERATIONS = Number\(process\.env\.COACH_TOOL_RUNDEN \|\| "3"\);/, `${p}: Rundenzahl`);
    }
  });

  await t.test("update_athlete_settings kennt kein introCompleted mehr — das Flag setzt nur Schritt 10", () => {
    const s = lies("../lib/settingsTool.ts");
    assert.ok(!/introCompleted/.test(s));
    assert.ok(!/pruefeAbschluss/.test(s));
    assert.ok(!/coachIntroCompleted/.test(s), "das Werkzeug schreibt das Gate-Flag");
    assert.ok(!/Abschluss-Flag der Kennenlernphase/.test(lies("../lib/werkzeugKatalog.ts")));
    // Das Flag setzt genau die Abschluss-Aktion, zusammen mit dem Anker.
    const a = lies("../lib/einrichtenActions.ts");
    const block = a.slice(a.indexOf("export async function schliesseEinrichtungAb"));
    assert.match(block, /coachIntroCompleted: true,\s*setupCompletedAt: new Date\(\)/, "beide Felder in EINEM Update");
  });

  await t.test("Telegram: vor dem Abschluss ein Hinweis, kein Coach-Aufruf", () => {
    const s = lies("../lib/telegram.ts");
    const gate = s.indexOf("!stand.coachIntroCompleted");
    const coach = s.indexOf("askCoach(userId, text)");
    assert.ok(gate > 0, "der Hinweis fehlt");
    assert.ok(gate < coach, "der Hinweis steht NACH dem Coach-Aufruf");
    assert.match(s, /einrichtungHinweis\(\)/);
  });

  await t.test("die Chat-Karte hat keinen 'Fertig'-Knopf mehr", () => {
    assert.ok(!/onFertig/.test(lies("../components/CoachChat.tsx")));
    assert.ok(!/onFertig|Fertig — weiter/.test(lies("../components/ChatVerbindungen.tsx")));
  });

  await t.test("der Trichter steht auf /admin", async () => {
    const { einrichtungsStand } = await import("../lib/einrichten.ts");
    assert.equal(einrichtungsStand(null), "noch nicht begonnen");
    assert.equal(einrichtungsStand("koerper"), "Schritt 2 von 10 erledigt");
    assert.equal(einrichtungsStand("abschluss"), "Schritt 10 von 10 erledigt");
    assert.match(lies("../app/admin/technik/page.tsx"), /einrichtungsStand\(a\.setupSchritt\)/);
    assert.match(lies("../lib/repo.ts"), /eingerichtet: athleteProfiles\.coachIntroCompleted/);
  });

  await t.test("die alte Abschluss-Pruefung ist restlos weg", () => {
    assert.throws(() => readFileSync(new URL("../lib/onboardingAbschluss.ts", import.meta.url)));
  });
});
