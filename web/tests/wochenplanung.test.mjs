// Die Wochenplanung (12.11.2026, lib/wochenplanung.ts): wer am Sonntagabend dran ist
// und wie er angestossen wird. WAS geplant wird und WANN es faellig ist, pruefen
// tests/planFenster.test.mjs (rein) und tests/planZuKurz.test.mjs (das Fenster).
//
// Hier gegen die lokale Datenbank, mit den echten Funktionen: Auswahl, atomare
// Beanspruchung, die Frage nach Probezeit und Notbremse vor dem Anstoss, der
// Deckel je Takt. Der Anstoss selbst (ein POST an /api/internal/plan-regenerate)
// geht an eine Adresse, die es nicht gibt, und fetch ist gestellt — nichts verlaesst
// den Rechner, und kein Modell wird gerufen.
//
// Jeder Takt laeuft mit `konten`: ohne den Filter beanspruchte er jedes faellige
// Konto der lokalen Datenbank, auch die der Tests, die gleichzeitig laufen.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

const ZIEL = "http://wochenplanung.test.invalid";
process.env.APP_URL = ZIEL;
process.env.INTERNAL_SECRET ??= "test-geheimnis-wochenplanung";
const anstoesse = [];
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith(`${ZIEL}/`)) throw new Error(`Netz im Test gesperrt: ${String(url).slice(0, 60)}`);
  anstoesse.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
  return new Response("{}", { status: 202 });
};

// Ein fester Sonntagabend: So 15.11.2026, 19:30 in Zuerich (UTC+1). Faellig ist, wessen
// letzter gelungener Neuaufbau vor 18 Uhr liegt.
const SONNTAG_ABEND = new Date("2026-11-15T18:30:00Z");
const VOR_SONNTAG = new Date("2026-11-09T07:00:00Z");

const angelegt = [];
let db, users, athleteProfiles, plannedWorkouts, eq, wochenplanungsTakt;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles, plannedWorkouts } = await import("../db/schema.ts"));
  ({ eq } = await import("drizzle-orm"));
  ({ wochenplanungsTakt } = await import("../lib/wochenplanung.ts"));
}

after(async () => {
  if (!LOKAL) return;
  for (const id of angelegt) await db.delete(users).where(eq(users.id, id));
  delete process.env.COACH_PROBEZEIT_AKTIV;
  const { probezeitCacheLeeren } = await import("../lib/probezeit.ts");
  probezeitCacheLeeren();
});

async function konto(felder = {}) {
  const [u] = await db
    .insert(users)
    .values({ email: `wochenplanung-${randomUUID()}@test.local`, name: "Wochenplanung" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({
    userId: u.id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    timezone: "Europe/Zurich",
    setupCompletedAt: new Date(Date.now() - 5 * 86_400_000),
    planPhaseLabel: "Aufbau",
    planLastRegeneratedAt: VOR_SONNTAG,
    ...felder,
  });
  angelegt.push(u.id);
  return u.id;
}
const profil = async (id) => (await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, id)))[0];
const anstoesseFuer = (id) => anstoesse.filter((a) => a.body.userId === id);

test("faellig mit Plan des Coachs: angestossen, als Wochenplanung, der Versuch gestempelt", { skip: !LOKAL }, async () => {
  const a = await konto();
  const t = await wochenplanungsTakt({ jetzt: SONNTAG_ABEND, konten: [a] });
  assert.equal(t.angesehen, 1);
  assert.equal(t.faellig, 1);
  assert.deepEqual(t.angestossen, [a]);
  const [anstoss] = anstoesseFuer(a);
  assert.ok(anstoss, "kein Anstoss");
  assert.equal(anstoss.url, `${ZIEL}/api/internal/plan-regenerate`);
  assert.deepEqual(anstoss.body, { userId: a, source: "Wochenplanung", wochenplanung: true });
  assert.ok((await profil(a)).planLastAttemptAt, "der Versuch ist nicht gestempelt — der naechste Takt stiesse noch einmal an");

  // Ein zweiter Takt in derselben Stunde stoesst nicht noch einmal an (atomar, ueber Invocations).
  const zwei = await wochenplanungsTakt({ jetzt: SONNTAG_ABEND, konten: [a] });
  assert.deepEqual(zwei.angestossen, []);
  assert.equal(zwei.spaeter, 1);
  assert.equal(anstoesseFuer(a).length, 1, "doppelt angestossen");
});

test("Standardplan und Kennenlernen planen nicht — nur ein Plan des Coachs wird woechentlich geplant", { skip: !LOKAL }, async () => {
  const standard = await konto({ planPhaseLabel: null });
  const kennenlernen = await konto({ coachIntroCompleted: false });
  const t = await wochenplanungsTakt({ jetzt: SONNTAG_ABEND, konten: [standard, kennenlernen] });
  assert.equal(t.angesehen, 0);
  assert.equal(anstoesseFuer(standard).length + anstoesseFuer(kennenlernen).length, 0);
});

test("schon geplant heisst: ein Neuaufbau NACH Sonntag 18 Uhr — einer davor zaehlt nicht", { skip: !LOKAL }, async () => {
  const nachher = await konto({ planLastRegeneratedAt: new Date("2026-11-15T17:10:00Z") }); // 18:10 Uhr
  const vorher = await konto({ planLastRegeneratedAt: new Date("2026-11-15T16:50:00Z") }); // 17:50 Uhr
  const t = await wochenplanungsTakt({ jetzt: SONNTAG_ABEND, konten: [nachher, vorher] });
  assert.equal(t.faellig, 1);
  assert.deepEqual(t.angestossen, [vorher]);
  assert.equal(anstoesseFuer(nachher).length, 0);
});

test("ausserhalb des Fensters ist niemand faellig", { skip: !LOKAL }, async () => {
  const x = await konto();
  // So 17:30 (vor der Wochenplanung) und Di 18:30 (nach dem Nachholen bis Di 18 Uhr).
  for (const jetzt of [new Date("2026-11-15T16:30:00Z"), new Date("2026-11-17T17:30:00Z")]) {
    const t = await wochenplanungsTakt({ jetzt, konten: [x] });
    assert.equal(t.faellig, 0, jetzt.toISOString());
  }
  // Mo 07:00 und Di 17:30 holen nach.
  for (const jetzt of [new Date("2026-11-16T06:00:00Z"), new Date("2026-11-17T16:30:00Z")]) {
    assert.equal((await wochenplanungsTakt({ jetzt, konten: [x], max: 0 })).faellig, 1, jetzt.toISOString());
  }
  assert.equal(anstoesseFuer(x).length, 0, "max: 0 stoesst nichts an");
});

test("hoechstens max je Takt, der aelteste Versuch zuerst", { skip: !LOKAL }, async () => {
  const p1 = await konto({ planLastAttemptAt: new Date("2026-11-03T07:00:00Z") });
  const p2 = await konto({ planLastAttemptAt: new Date("2026-11-05T07:00:00Z") });
  const p3 = await konto({ planLastAttemptAt: new Date("2026-11-07T07:00:00Z") });
  const t = await wochenplanungsTakt({ jetzt: SONNTAG_ABEND, konten: [p3, p1, p2], max: 2 });
  assert.equal(t.faellig, 3);
  assert.deepEqual(t.angestossen, [p1, p2]);
  assert.equal(t.spaeter, 1);
  assert.equal(anstoesseFuer(p3).length, 0);
});

test("abgelaufene Probezeit: ausgesetzt, kein Anstoss, kein Versuch — und kein Platz belegt", { skip: !LOKAL }, async () => {
  // Dieselbe Lehre wie im Planlauf (27.10.2026, tests/probezeitKeinFehler): eine Absage,
  // die einen Versuch stempelt oder einen Platz belegt, haelt die anderen auf.
  const { probezeitCacheLeeren } = await import("../lib/probezeit.ts");
  process.env.COACH_PROBEZEIT_AKTIV = "1";
  probezeitCacheLeeren();
  try {
    // Das abgelaufene Konto steht vorn (aelterer Stand), der Takt hat nur einen Platz.
    const abgelaufen = await konto({
      setupCompletedAt: new Date(Date.now() - 60 * 86_400_000),
      planLastRegeneratedAt: new Date("2026-11-01T07:00:00Z"),
    });
    const laeuft = await konto();
    const t = await wochenplanungsTakt({ jetzt: SONNTAG_ABEND, konten: [abgelaufen, laeuft], max: 1 });
    assert.equal(t.ausgesetzt.length, 1);
    assert.ok(t.ausgesetzt[0].startsWith(`${abgelaufen}: `), t.ausgesetzt[0]);
    assert.deepEqual(t.angestossen, [laeuft], "das abgelaufene Konto hat den Platz belegt");
    assert.equal(anstoesseFuer(abgelaufen).length, 0);
    assert.equal((await profil(abgelaufen)).planLastAttemptAt, null, "die Absage hat einen Versuch gestempelt");
  } finally {
    delete process.env.COACH_PROBEZEIT_AKTIV;
    probezeitCacheLeeren();
  }
});

test("eine Wochenplanung, deren Woche schon geplant ist, tut nichts — kein Modellaufruf, keine Zeile, kein neuer Anker", { skip: !LOKAL }, async () => {
  // Zwischen Anstoss und Lauf kann ein anderer Neuaufbau die Woche geplant haben (jeder ab
  // Sonntag 18 Uhr plant sie genau). Die Route prueft das vor dem Modellaufruf noch einmal
  // (neuplanungAusfuehren). Ein Anker in der Zukunft gilt zu jeder Uhrzeit als "geplant".
  // Fiele die Pruefung weg, liefe der Modellaufruf in das gesperrte Netz und scheiterte.
  const { regeneratePlanFromFullContext } = await import("../lib/plan.ts");
  const anker = new Date(Date.now() + 60 * 60_000);
  const id = await konto({ planLastRegeneratedAt: anker });
  const vorher = anstoesse.length;
  const r = await regeneratePlanFromFullContext(id, "Wochenplanung", false, Date.now() + 120_000, true, "wochenplanung");
  assert.deepEqual(r, { ok: true });
  const p = await profil(id);
  assert.equal(p.planLastRegeneratedAt?.getTime(), anker.getTime(), "der Anker wurde neu gesetzt");
  assert.equal(p.planLastAttemptAt, null, "ein Versuch wurde gestempelt");
  assert.equal((await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, id))).length, 0, "es wurde geschrieben");
  assert.equal(anstoesse.length, vorher, "es wurde etwas angestossen");
});

test("ein Plan schreibt nur die Tage seines Fensters — was das Modell davor oder danach liefert, bleibt weg", { skip: !LOKAL }, async () => {
  // Davor steht der Tag, den die Planung nicht anfasst (bei der Wochenplanung der Sonntag),
  // danach liegt nichts mehr im Auftrag (lib/plan.ts wendePlanAn, imFenster).
  const { wendePlanAn } = await import("../lib/plan.ts");
  const { planFenster } = await import("../lib/planFenster.ts");
  const { shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");
  const id = await konto();
  const fenster = planFenster(new Date(), "neuaufbau");
  const davor = shiftIsoDate(fenster.von, -1);
  const danach = shiftIsoDate(fenster.bis, 1);
  await db.insert(plannedWorkouts).values({ userId: id, date: davor, day: weekdayShortZurich(davor), title: "Bestand", detail: "Bestand.", sessionTyp: "z1z2", durationMin: 40 });
  const einheit = (date) => ({
    date,
    title: `Vom Modell ${date}`,
    detail: "45 Min locker.",
    durationMin: 45,
    sessionTyp: "z1z2",
    watchEligible: false,
    watchSport: null,
    slot: null,
    startTime: null,
    arbeitMin: null,
  });
  const tage = [];
  for (let d = davor; d <= danach; d = shiftIsoDate(d, 1)) tage.push(d);
  const r = await wendePlanAn(
    id,
    { ok: true, workouts: tage.map(einheit), currentPhase: { label: "Aufbau", focus: "Grundlage" }, macroOutlook: [] },
    false,
    [],
    fenster,
    "Test",
    new Date(),
  );
  assert.equal(r.ok, true, JSON.stringify(r));
  const zeilen = await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, id));
  const am = (d) => zeilen.filter((z) => z.date === d);
  assert.deepEqual(am(davor).map((z) => z.title), ["Bestand"], "der Tag vor dem Fenster wurde angefasst");
  assert.equal(am(danach).length, 0, "ein Tag hinter dem Fenster wurde geschrieben");
  assert.ok(am(fenster.von).length >= 1 && am(fenster.bis).length >= 1, "das Fenster ist nicht ganz geschrieben");
  assert.ok(zeilen.every((z) => z.date === davor || (z.date >= fenster.von && z.date <= fenster.bis)), "eine Zeile liegt ausserhalb");
});

test("der erwartete Abbruch des Anstosses ist kein Fehler, ein echter schon", { skip: !LOKAL }, async () => {
  // dispatchInternal wartet die Antwort nicht ab (die Zielroute rechnet in einer eigenen
  // Invocation weiter). Als Fehler geloggt stand der Abbruch bei Vercel als eigene
  // Fehlergruppe je Athlet — mit der Wochenplanung jeden Sonntag rund zwoelf neue.
  const { dispatchWochenplanung } = await import("../lib/plan.ts");
  const echtFetch = globalThis.fetch;
  const echtError = console.error;
  const fehler = [];
  console.error = (...a) => fehler.push(a.map(String).join(" "));
  try {
    globalThis.fetch = async () => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    };
    await dispatchWochenplanung("00000000-0000-4000-8000-000000000001");
    assert.deepEqual(fehler, [], "der erwartete Abbruch steht als Fehler im Log");
    globalThis.fetch = async () => {
      throw new TypeError("fetch failed");
    };
    await dispatchWochenplanung("00000000-0000-4000-8000-000000000001");
    assert.equal(fehler.length, 1, "ein echter Fehler fehlt im Log");
    assert.match(fehler[0], /fehlgeschlagen/);
  } finally {
    globalThis.fetch = echtFetch;
    console.error = echtError;
  }
});

test("Verdrahtung: der Takt laeuft alle 15 Minuten ueber alle Konten und merkt sich seinen Lauf", () => {
  const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.ok(
    vercel.crons.some((c) => c.path === "/api/cron/wochenplanung" && c.schedule === "*/15 * * * *"),
    "der Takt steht nicht in vercel.json",
  );
  const route = readFileSync(new URL("../app/api/cron/wochenplanung/route.ts", import.meta.url), "utf8");
  assert.match(route, /if \(!isAuthorizedCronCall\(req\)\)/);
  assert.match(route, /const t = await wochenplanungsTakt\(\);/, "die Route ruft den Takt mit einem Filter — dann plant nicht jeder");
  assert.match(route, /merkeLauf\("wochenplanung", \{/);
  // Der Anstoss fragt VOR der Beanspruchung, und die Beanspruchung kommt vor dem Anstoss.
  const lib = readFileSync(new URL("../lib/wochenplanung.ts", import.meta.url), "utf8");
  const frage = lib.indexOf('const darf = await darfProaktiv(userId, "plan");');
  const anspruch = lib.indexOf("await beanspruchePlanAnstoss(userId, WOCHENPLANUNG_WIEDERHOLEN_MS)");
  const anstoss = lib.indexOf("await dispatchWochenplanung(userId);");
  assert.ok(frage > 0 && anspruch > frage && anstoss > anspruch, "Reihenfolge Frage, Beanspruchung, Anstoss stimmt nicht");
});

// ── Der erste Plan, wenn der erste Versuch scheiterte (01.12.2026) ─────────

test("erster Plan: nie einen Plan des Coachs, kein Versuch in der letzten Stunde — der Takt holt ihn nach", { skip: !LOKAL }, async () => {
  const { limitZuruecksetzen } = await import("../lib/rateLimit.ts");
  const neu = await konto({ planPhaseLabel: null, planLastRegeneratedAt: null, planLastAttemptAt: new Date(Date.now() - 2 * 3_600_000) });
  const geradeVersucht = await konto({ planPhaseLabel: null, planLastRegeneratedAt: null, planLastAttemptAt: new Date(Date.now() - 10 * 60_000) });
  const zurueckZumStandard = await konto({ planPhaseLabel: null, planLastRegeneratedAt: VOR_SONNTAG });
  const nochInDerEinrichtung = await konto({ planPhaseLabel: null, planLastRegeneratedAt: null, coachIntroCompleted: false });
  try {
    // Mittwochmittag: keine Wochenplanung faellig.
    const t = await wochenplanungsTakt({ jetzt: new Date("2026-11-18T11:00:00Z"), konten: [neu, geradeVersucht, zurueckZumStandard, nochInDerEinrichtung] });
    assert.deepEqual(t.erstePlaene, [neu]);
    assert.equal(anstoesseFuer(neu).length, 1);
    assert.deepEqual(anstoesseFuer(neu)[0].body, { userId: neu, source: "Erster Plan (nachgeholt)" }, "ein gewoehnlicher Neuaufbau, keine Wochenplanung");
    assert.equal(anstoesseFuer(geradeVersucht).length, 0, "ein Versuch in der letzten Stunde laeuft vielleicht noch");
    assert.equal(anstoesseFuer(zurueckZumStandard).length, 0, "wer zum Standardplan zurueck wollte, bekommt keinen Coach-Plan aufgedraengt");
    assert.equal(anstoesseFuer(nochInDerEinrichtung).length, 0);
    assert.ok((await profil(neu)).planLastAttemptAt > new Date(Date.now() - 60_000), "der Versuch ist nicht gestempelt");
  } finally {
    for (const id of [neu, geradeVersucht]) await limitZuruecksetzen("erster-plan", id);
  }
});

test("erster Plan: zusammen mit der Wochenplanung hoechstens der Deckel, und hoechstens 4 Anstoesse je Konto und Tag", { skip: !LOKAL }, async () => {
  const { ersterPlanAnstossen, ERSTER_PLAN_JE_TAG } = await import("../lib/wochenplanung.ts");
  const { limitZuruecksetzen } = await import("../lib/rateLimit.ts");
  assert.equal(ERSTER_PLAN_JE_TAG, 4);
  const woche = await konto();
  const erst1 = await konto({ planPhaseLabel: null, planLastRegeneratedAt: null });
  const erst2 = await konto({ planPhaseLabel: null, planLastRegeneratedAt: null });
  try {
    const t = await wochenplanungsTakt({ jetzt: SONNTAG_ABEND, konten: [woche, erst1, erst2], max: 2 });
    assert.equal(t.angestossen.length + t.erstePlaene.length, 2, "der gemeinsame Deckel");
    assert.deepEqual(t.angestossen, [woche], "die Wochenplanung zuerst");
    assert.equal(t.spaeter, 1);

    // Ein dauerhaft scheiternder Aufbau: der Stempel laeuft jedes Mal ab, aber nach 4 am Tag ist Schluss.
    const ergebnisse = [];
    for (let i = 0; i < ERSTER_PLAN_JE_TAG + 1; i++) {
      await db.update(athleteProfiles).set({ planLastAttemptAt: null }).where(eq(athleteProfiles.userId, erst2));
      ergebnisse.push((await ersterPlanAnstossen(erst2)).anstoss);
    }
    assert.deepEqual(ergebnisse, ["angestossen", "angestossen", "angestossen", "angestossen", "spaeter"]);
  } finally {
    for (const id of [erst1, erst2]) await limitZuruecksetzen("erster-plan", id);
  }
});
