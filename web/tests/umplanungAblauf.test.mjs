// Die Umplanung EINER Woche im Ablauf (lib/umplanungAblauf.ts), gegen die lokale Datenbank und mit einem
// Ersatz fuer das Modell: was sie schreibt, was sie stehen laesst, wann der Neuaufbau uebernimmt.
//
// Die Uhr steht auf Mittwoch, 13.01.2027, 06:01 Uhr. Alle Personen erfunden.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";

process.env.APP_URL = "https://app.example.test";
process.env.INTERNAL_SECRET ??= "test-geheimnis-umplanung";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
for (const k of ["ANTHROPIC_API_KEY", "TELEGRAM_BOT_TOKEN", "RESEND_API_KEY"]) delete process.env[k];
for (const zeile of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const skip = !LOKAL;

const ch = (iso, hhmm) => new Date(`${iso}T${hhmm}:00+01:00`);
const JETZT = ch("2027-01-13", "06:01"), GEPLANT = ch("2027-01-10", "18:31");
const [DI, MI, DO, FR, SA, SO] = [12, 13, 14, 15, 16, 17].map((t) => `2027-01-${t}`);

let db, S, eq, plan, repo, sicherungZuruecksetzen;
const konten = [], anfragen = [], anstoesse = [];
/** Was das Modell als Naechstes antwortet: Tage, oder ein Statuscode. */
let antworten = [];
const echtesFetch = globalThis.fetch;
before(async () => {
  if (skip) return;
  ({ db } = await import("../db/index.ts"));
  S = await import("../db/schema.ts");
  ({ eq } = await import("drizzle-orm"));
  plan = await import("../lib/plan.ts");
  repo = await import("../lib/repo.ts");
  ({ _sicherungZuruecksetzen: sicherungZuruecksetzen } = await import("../lib/llm/rueckfall.ts"));
  mock.timers.enable({ apis: ["Date"], now: JETZT });
  globalThis.__nachAntwort = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("/api/internal/")) {
      anstoesse.push(JSON.parse(init?.body ?? "{}"));
      return new Response("{}", { status: 200 });
    }
    if (!u.includes("openrouter.ai")) return new Response("{}", { status: 503 });
    const roh = String(init?.body ?? "");
    const body = JSON.parse(roh);
    anfragen.push({ art: roh.includes("macroOutlook\"") && roh.includes("currentPhase\"") ? "plan" : "umplanung", text: body.messages.map((m) => (typeof m.content === "string" ? m.content : m.content.map((c) => c.text ?? "").join("\n"))).join("\n") });
    const a = antworten.shift() ?? 503;
    if (typeof a === "number") return new Response(JSON.stringify({ error: { message: "gestellt", code: a } }), { status: a });
    return new Response(
      JSON.stringify({ model: body.model, provider: "TestProvider", choices: [{ message: { content: JSON.stringify({ workouts: a }) }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 20 } }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };
});
beforeEach(() => {
  anfragen.length = anstoesse.length = 0;
  antworten = [];
  if (skip) return;
  mock.timers.setTime(JETZT.getTime());
  // Drei Ausfaelle in Folge sperren ein Modell fuer zwei Minuten, und hier steht die Uhr.
  sicherungZuruecksetzen();
});
after(async () => {
  if (skip) return;
  mock.timers.reset();
  globalThis.fetch = echtesFetch;
  delete globalThis.__nachAntwort;
  for (const id of konten) await db.delete(S.users).where(eq(S.users.id, id));
});

const einheit = (date, title, sessionTyp, durationMin, mehr = {}) => ({
  date, day: ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"][new Date(`${date}T12:00:00Z`).getUTCDay()], slot: "ganztags", title, detail: `${title}: ${durationMin} Min nach Gefühl.`,
  sessionTyp, durationMin, arbeitMin: null, watchEligible: sessionTyp !== "ruhe", watchPlan: sessionTyp === "ruhe" ? null : { sport: sessionTyp === "kraft" ? "strength_training" : "running", steps: [] }, ...mehr,
});
/** Zwei Wochen, wie die Wochenplanung sie schrieb. Der lockere Lauf vom Dienstag fiel aus. */
const PLAN = [
  einheit("2027-01-11", "Kraft Ganzkörper", "kraft", 40, { outcome: "erledigt" }),
  einheit(DI, "Lockerer Dauerlauf", "z1z2", 45, { outcome: "ausgefallen", outcomeNote: "Musste länger arbeiten" }),
  einheit(MI, "Schwelle 3x8 Min", "schwelle", 50, { arbeitMin: 24 }),
  einheit(DO, "Ruhetag", "ruhe", 0),
  einheit(FR, "Lockerer Dauerlauf", "z1z2", 40, { note: "Auf Kies laufen", watchStatus: "pushed", garminWorkoutId: "uhr-1", garminScheduleId: "uhr-2" }),
  einheit(SA, "Kraft Rumpf und Hüfte", "kraft", 30),
  einheit(SO, "Langer Lauf", "z1z2", 80),
  einheit("2027-01-18", "Kraft Ganzkörper", "kraft", 40),
  einheit("2027-01-19", "Lockerer Dauerlauf", "z1z2", 45),
  einheit("2027-01-20", "Schwelle 4x6 Min", "schwelle", 50, { arbeitMin: 24 }),
  einheit("2027-01-22", "Lockerer Dauerlauf", "z1z2", 40),
  einheit("2027-01-24", "Langer Lauf", "z1z2", 85),
];
async function konto({ profil = {}, zeilen = PLAN } = {}) {
  const id = randomUUID();
  konten.push(id);
  const frueher = ch("2026-09-01", "08:00");
  await db.insert(S.users).values({ id, email: `umplanung-${id}@test.invalid`, name: "Lea Test", createdAt: frueher });
  await db.insert(S.athleteProfiles).values({
    userId: id, sport: "laufsport", secondarySports: [], level: "amateur", goal: "Halbmarathon unter 1:40", weeklyGoalHours: 5, trainingAgeYears: 4, birthYear: 1990,
    coachIntroCompleted: true, onboardingCompleted: true, setupCompletedAt: frueher, planPhaseLabel: "Aufbau", planPhaseFocus: "Schwelle", planLastRegeneratedAt: GEPLANT, planLastAttemptAt: GEPLANT, ...profil,
  });
  // Zwoelf Wochen Laufen davor: rund vier Stunden je Woche.
  const einheiten = [];
  for (let w = 1; w <= 12; w++) for (const [tag, min] of [[1, 45], [2, 50], [4, 45], [6, 85]]) {
    const date = new Date(Date.parse("2027-01-11T00:00:00Z") + (tag - 7 * w) * 86_400_000).toISOString().slice(0, 10);
    einheiten.push({ userId: id, externalId: `${id}-${date}`, date, type: "running", title: "Dauerlauf", source: "Garmin", distanceKm: min / 5.8, durationMin: min, avgHr: 140, startedAt: ch(date, "18:00") });
  }
  await db.insert(S.activities).values(einheiten);
  await db.insert(S.plannedWorkouts).values(zeilen.map((z) => ({ ...z, userId: id })));
  return id;
}
const zeilenVon = async (id) => (await db.select().from(S.plannedWorkouts).where(eq(S.plannedWorkouts.userId, id))).sort((a, b) => (`${a.date}${a.slot}` < `${b.date}${b.slot}` ? -1 : 1));
const profilVon = async (id) => (await db.select().from(S.athleteProfiles).where(eq(S.athleteProfiles.userId, id)))[0];
const protokollVon = (id) => db.select().from(S.planAenderungen).where(eq(S.planAenderungen.userId, id));
const plane = (id, darfKlein = true) => plan.regeneratePlanFromFullContext(id, "Fahrtag abgesagt", false, Date.now() + 700_000, true, "neuaufbau", darfKlein);
/** Eine Einheit, wie das Modell sie liefert. */
const vomModell = (date, title, sessionTyp, durationMin, mehr = {}) => ({ date, title, detail: `${title}: ${durationMin} Min ruhig.`, durationMin, arbeitMin: null, watchEligible: true, watchSport: sessionTyp === "kraft" ? "strength_training" : "running", slot: null, startTime: null, sessionTyp, ...mehr });

test("bleibt die Woche, wie sie ist, wird nichts geschrieben: eine Anfrage, keine Zeile, kein Protokoll", { skip }, async () => {
  const id = await konto();
  const vorher = await zeilenVon(id);
  antworten = [[]];
  assert.deepEqual(await plane(id), { ok: true });
  assert.deepEqual(anfragen.map((a) => a.art), ["umplanung"]);
  assert.deepEqual(await zeilenVon(id), vorher);
  assert.equal((await protokollVon(id)).length, 0);
  const p = await profilVon(id);
  assert.equal(p.planUmgeplantAm?.toISOString(), JETZT.toISOString(), "der Anlass ist angesehen");
  assert.equal(p.planLastRegeneratedAt.toISOString(), GEPLANT.toISOString(), "der ganze Plan ist deshalb nicht neuer");
  // Derselbe Ausfall stoesst danach nicht noch einmal an.
  const einhaltung = await plan.getPlanAdherence(id, await repo.getActivities(id, 200), MI);
  assert.equal(plan.planRefreshNeed({ ...(await repo.getAthleteProfile(id)), planLastAttemptAt: GEPLANT }, "2027-01-24", MI, einhaltung).needed, false);
});

test("nur der genannte Tag wird neu geschrieben — alles andere behaelt id, Notiz und Uhr-Eintrag", { skip }, async () => {
  const id = await konto({ zeilen: PLAN.map((z) => (z.date === SO ? { ...z, pinned: true } : z)) });
  const vorher = await zeilenVon(id);
  // Es darf den Samstag aendern. Vergangenes, der vereinbarte Sonntag und die naechste Woche stehen nicht zur Wahl.
  antworten = [[
    vomModell(SA, "Lockerer Dauerlauf mit Kraft", "z1z2", 40),
    vomModell(DI, "Nachgeholt", "z1z2", 45),
    vomModell(SO, "Etwas anderes", "z1z2", 30),
    vomModell("2027-01-19", "Etwas anderes", "z1z2", 30),
  ]];
  assert.equal((await plane(id)).ok, true);
  const nachher = await zeilenVon(id);
  const anders = nachher.filter((n) => !vorher.some((v) => v.id === n.id));
  assert.deepEqual(anders.map((z) => [z.date, z.title]), [[SA, "Lockerer Dauerlauf mit Kraft"]]);
  assert.deepEqual(nachher.filter((z) => z.date !== SA), vorher.filter((z) => z.date !== SA));
  assert.deepEqual([...new Set((await protokollVon(id)).map((e) => e.datum))], [SA], "das Protokoll nennt nur diesen Tag");
  const p = await profilVon(id);
  assert.deepEqual([p.planPhaseLabel, p.planPhaseFocus], ["Aufbau", "Schwelle"], "die Phase gehoert der Wochenplanung");
  assert.equal(p.planUmgeplantAm?.toISOString(), JETZT.toISOString());
  assert.equal(p.planLastRegeneratedAt.toISOString(), GEPLANT.toISOString());
});

test("das Modell bekommt die Woche, den Anlass und keinen der Bloecke, die nur eine ganze Planung braucht", { skip }, async () => {
  const id = await konto();
  antworten = [[]];
  await plane(id);
  const [{ text }] = anfragen;
  assert.match(text, /## Was passiert ist\n- Di 12\.01\.: «Lockerer Dauerlauf» ist ausgefallen\. Rueckmeldung: «Musste länger arbeiten»\./);
  assert.match(text, /Pass die Woche von 2027-01-13 bis 2027-01-17 an/);
  const { BLOECKE_WEG } = await import("../lib/umplanung.ts");
  for (const b of BLOECKE_WEG) assert.ok(!text.includes(`\n## ${b}`), b);
  assert.ok(text.length < 110_000, `${text.length} Zeichen`);
});

test("hat er die volle Woche nach der Rueckfrage bestaetigt, bekommt das Modell ihren ganzen Rest, auch nach einem ungeplanten Ausflug", { skip }, async () => {
  const auftrag = async (mitJa) => {
    const id = await konto();
    await db.insert(S.activities).values({ userId: id, externalId: `${id}-ausflug`, date: "2027-01-11", type: "hiking", title: "Wanderung", source: "Garmin", durationMin: 150, startedAt: ch("2027-01-11", "10:00") });
    if (mitJa) await db.insert(S.planAenderungen).values({ userId: id, quelle: "athlet", stufe: 2, grund: "Im Chat: «ja»", konflikt: "Woche ab 11.01.: 285 Min geplant — hoechstens 255 Min (erfunden).", art: "geaendert", datum: SO, slot: "ganztags", gemeldetAm: JETZT });
    anfragen.length = 0;
    antworten = [[]];
    assert.equal((await plane(id)).ok, true);
    const [{ text }] = anfragen;
    return { text, rest: Number(/Woche ab 11\.01\.: hoechstens \d+ Min[^\n]*bleiben hoechstens (\d+) Min/.exec(text)?.[1]) };
  };
  // Ab Mittwoch stehen 200 Minuten im Plan: 50, 40, 30 und 80.
  assert.ok((await auftrag(false)).rest < 150, "ohne sein Ja frisst die Wanderung den Rest der Woche");
  const mit = await auftrag(true);
  assert.equal(mit.rest, 200);
  assert.match(mit.text, /so viel hat er nach der Rueckfrage bestaetigt: deswegen wird nichts kuerzer, und es kommt nichts dazu/);
});

test("ein Vorschlag, der etwas Festes bricht, geht einmal zurueck; bleibt er so, steht der alte Plan weiter", { skip }, async () => {
  const id = await konto();
  const vorher = await zeilenVon(id);
  // Donnerstag hart, einen Tag nach der Schwelle vom Mittwoch: weniger als 48 Stunden.
  const schlecht = [vomModell(DO, "VO2max 5x3 Min", "hit", 50, { arbeitMin: 15 })];
  antworten = [schlecht, schlecht];
  assert.deepEqual(await plane(id), { ok: true });
  assert.deepEqual(anfragen.map((a) => a.art), ["umplanung", "umplanung"]);
  assert.match(anfragen[1].text, /Dein erster Vorschlag \(geaendert: Do 14\.01\.\) haelt feste Vorgaben nicht ein:\n- /);
  assert.deepEqual(await zeilenVon(id), vorher);
});

test("fiel eine harte Einheit aus und haette sie noch Platz, fragt der Code einmal nach — zwingen tut er nicht", { skip }, async () => {
  // Am Dienstag fiel die Schwelle aus, am Freitag und Samstag waeren 48 Stunden Abstand moeglich.
  const id = await konto({
    zeilen: PLAN.map((z) => (z.date === DI ? { ...z, title: "Schwelle 5x5 Min", sessionTyp: "schwelle", durationMin: 50, arbeitMin: 25 } : z.date === MI ? { ...z, title: "Lockerer Dauerlauf", sessionTyp: "z1z2", durationMin: 45, arbeitMin: null } : z)),
  });
  const vorher = await zeilenVon(id);
  antworten = [[], []];
  assert.deepEqual(await plane(id), { ok: true });
  assert.equal(anfragen.length, 2);
  assert.match(anfragen[0].text, /## Was am bisherigen Plan jetzt nicht mehr stimmt\n- .*Untergrenze/);
  assert.match(anfragen[1].text, /Dein erster Vorschlag \(nichts geaendert\)/);
  assert.deepEqual(await zeilenVon(id), vorher, "ohne Platz verfaellt sie");
});

test("scheitert das Modell, bleibt der Plan, der Fehler steht da, und der naechste Versuch ist der Neuaufbau", { skip }, async () => {
  const id = await konto();
  const vorher = await zeilenVon(id);
  const r = await plane(id); // ohne vorbereitete Antwort: 503
  assert.equal(r.ok, false);
  assert.ok(anfragen.length > 0 && anfragen.every((a) => a.art === "umplanung"));
  assert.deepEqual(await zeilenVon(id), vorher);
  const p = await repo.getAthleteProfile(id);
  assert.ok(p.planLastRegenerationError);
  assert.equal(p.planUmgeplantAm ?? null, null);
  assert.equal(plan.reichtUmplanung({ needed: true, reason: "x", klein: true }, { needed: false, reason: "" }, p), false);
});

test("bricht die Umplanung mittendrin ab, uebernimmt sofort der Neuaufbau", { skip }, async () => {
  const id = await konto();
  const vorher = await zeilenVon(id);
  antworten = [[null]]; // lesbar, aber keine Einheit
  await plane(id);
  assert.equal(anfragen[0].art, "umplanung");
  assert.ok(anfragen.length > 1 && anfragen.slice(1).every((a) => a.art === "plan"), JSON.stringify(anfragen.map((a) => a.art)));
  // Der Neuaufbau bekommt hier keine Antwort: der Plan bleibt, und der Fehler steht da.
  assert.deepEqual(await zeilenVon(id), vorher);
  assert.ok((await repo.getAthleteProfile(id)).planLastRegenerationError);
});

test("liegt der Ausfall in der letzten Woche, bleibt der Plan stehen, ohne dass das Modell gefragt wird", { skip }, async () => {
  mock.timers.setTime(ch("2027-01-18", "06:01").getTime());
  const id = await konto({
    profil: { planLastRegeneratedAt: ch(SO, "18:31") },
    zeilen: PLAN.map((z) => (z.date < "2027-01-18" ? { ...z, outcome: z.date === SO ? "ausgefallen" : "erledigt" } : z)),
  });
  const vorher = await zeilenVon(id);
  assert.deepEqual(await plane(id), { ok: true, ohneModell: true });
  assert.equal(anfragen.length, 0);
  assert.deepEqual(await zeilenVon(id), vorher);
  assert.equal((await profilVon(id)).planUmgeplantAm?.toISOString(), ch("2027-01-18", "06:01").toISOString());
});

test("der Neuaufbau uebernimmt: beim Standardplan, ohne Anlass und wenn niemand die kleine verlangt", { skip }, async () => {
  const standard = await konto({ profil: { planPhaseLabel: null } });
  const ohneAnlass = await konto({ zeilen: PLAN.map((z) => (z.date === DI ? { ...z, outcome: "erledigt" } : z)) });
  const voll = await konto();
  for (const [id, darfKlein] of [[standard, true], [ohneAnlass, true], [voll, false]]) {
    anfragen.length = 0;
    sicherungZuruecksetzen();
    await plane(id, darfKlein);
    assert.ok(anfragen.length > 0 && anfragen.every((a) => a.art === "plan"), JSON.stringify(anfragen.map((a) => a.art)));
    assert.equal((await profilVon(id)).planUmgeplantAm, null);
  }
});

// ── DER ANSTOSS ─────────────────────────────────────────────────────────────

/** Laesst die Anstoesse los, wie `after()` es nach der Antwort tut. */
async function losgeschickt() {
  for (const f of globalThis.__nachAntwort.splice(0)) await f();
  return anstoesse.map((a) => [a.source, a.klein === true]);
}

test("an die Uhr geht nur etwas, wenn sich etwas aendert — auch wenn der Anstoss sie freigab", { skip }, async () => {
  const mitFreigabe = async (antwort) => {
    const id = await konto();
    anstoesse.length = 0;
    antworten = [antwort];
    assert.deepEqual(await plan.regeneratePlanFromFullContext(id, "Fahrtag abgesagt", true, Date.now() + 700_000, true, "neuaufbau", true), { ok: true });
    await losgeschickt();
    return anstoesse.map((a) => a.mode);
  };
  assert.deepEqual(await mitFreigabe([]), []);
  assert.deepEqual(await mitFreigabe([vomModell(SA, "Lockerer Dauerlauf", "z1z2", 40)]), ["watch"]);
});

test("der Anstoss sagt der Route, ob die Woche reicht — nicht, wenn ein grosser mitfaehrt oder der letzte Versuch scheiterte", { skip }, async () => {
  const a = await konto();
  plan.deferUmplanung(a, "Fahrtag abgesagt");
  assert.deepEqual(await losgeschickt(), [["Fahrtag abgesagt", true]]);

  anstoesse.length = 0;
  plan.deferUmplanung(a, "Fahrtag abgesagt");
  plan.deferPlanRegeneration(a, "Wettkampf eingetragen");
  assert.deepEqual(await losgeschickt(), [["Fahrtag abgesagt + Wettkampf eingetragen", false]]);

  anstoesse.length = 0;
  const b = await konto({ profil: { planLastRegenerationError: "Modell nicht erreichbar" } });
  plan.deferUmplanung(b, "Fahrtag abgesagt");
  assert.deepEqual(await losgeschickt(), [["Fahrtag abgesagt", false]]);
});
