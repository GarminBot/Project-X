// Was der Coach sagt, waehrend der Plan neu gemacht wird, und die eine Nachricht danach (31.12.2026).
//
// Der Anlass: jemand schrieb, dass ihm auf unbestimmte Zeit ein Geraet fehlt. Der Coach bot in derselben Antwort
// einen selbst gerechneten Ersatz an, Minuten spaeter lag im Plan etwas anderes, und niemand sagte es. Jetzt haelt
// das Werkzeug den Coach an: kein eigener Ersatz, bis der neue Plan steht, und danach kommt einmal eine Nachricht.
// Alle Texte und Werte sind erfunden. Ob das Modell den Hinweis befolgt, prueft kein Test (Gespraechsprobe).
import { test, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

for (const zeile of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const DB = { skip: !LOKAL && "nur gegen eine lokale Datenbank" };

const { dispatchCoachTool } = await import("../lib/coachTools.ts");
const { LUECKE_WARTET, NACHRICHT_KOMMT, NEUAUFBAU_KONTEXT, PROBE_WARTET, neuaufbauHinweis } = await import("../lib/neuaufbauText.ts");
const { istAblehnung } = await import("../lib/engines/speicherBehauptung.ts");
const { laeuftNeuaufbau, NEUAUFBAU_LAEUFT_MS } = await import("../lib/planAnstoss.ts");
const { deferPlanRegeneration, neuaufbauLaeuft, planeNachAnstoss, recordRegenerationOutcome, vermerkeUmplanung } = await import("../lib/plan.ts");
const { executePlanEditTool } = await import("../lib/planEditTool.ts");
const { imGespraech, laufendesGespraech, mitPlanProtokoll, ungemeldeteAenderungen } = await import("../lib/planProtokoll.ts");
const { meldeNachGespraech, pflegePlanMeldung } = await import("../lib/planMeldungPflege.ts");
const { gespraechsGrund, neuaufbauVorgang } = await import("../lib/planAusloeser.ts");
const repo = await import("../lib/repo.ts");
const { shiftIsoDate, todayIsoZurich, wochenMontag } = await import("../lib/time.ts");

const HEUTE = todayIsoZurich();
const T = (i) => shiftIsoDate(HEUTE, i);
const lauf = (title, mehr = {}) => ({ day: "x", title, detail: `${mehr.durationMin ?? 40} Min locker im Grundlagenbereich.`, sessionTyp: "z1z2", durationMin: 40, ...mehr });
const rufe = (id, name, input, worte = "ok") => dispatchCoachTool(id, { type: "tool_use", id: "t1", name, input }, worte);
const KEIN_RAD = { reasoning: "Rad bis auf Weiteres nicht verfügbar", festeRegeln: [{ art: "fenster", einheit: "rad", wann: [] }] };

const konten = [];
async function konto(werte = {}) {
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `neuaufbau-${id}@test.invalid`, name: "Neuaufbau" });
  const frueher = new Date(Date.now() - 2 * 86_400_000);
  await db.insert(athleteProfiles).values({
    userId: id, sport: "laufsport", level: "amateur", birthYear: 1990, coachIntroCompleted: true, einrichtungAbgeschlossenAm: frueher,
    planPhaseLabel: "Aufbau", planPhaseFocus: "Grundlage", planLastRegeneratedAt: frueher, planLastAttemptAt: frueher, ...werte,
  });
  return id;
}
after(async () => {
  if (!konten.length) return;
  const { db } = await import("../db/index.ts");
  const { users } = await import("../db/schema.ts");
  const { inArray } = await import("drizzle-orm");
  await db.delete(users).where(inArray(users.id, konten));
});

// Die Anstoesse an die eigene Route abfangen; after() fuehrt der Test selbst aus.
let anstoesse = [];
const fetchAlt = globalThis.fetch;
const antworten = async () => {
  for (const f of (globalThis.__nachAntwort ?? []).splice(0)) await f();
};
beforeEach(() => {
  anstoesse = [];
  globalThis.__nachAntwort = [];
  globalThis.fetch = async (url, init) => {
    anstoesse.push(JSON.parse(String(init?.body ?? "{}")));
    return new Response("{}");
  };
});
afterEach(() => {
  globalThis.fetch = fetchAlt;
  globalThis.__nachAntwort = undefined;
});

// ── DER HINWEIS ─────────────────────────────────────────────────────────────

test("Wer einen Neuaufbau anstoesst, bekommt den Hinweis dazu, genau einmal, und die neue Regel als Grund", DB, async () => {
  const id = await konto();
  await repo.setPlannedWorkout(id, T(2), lauf("Rad: lange Ausfahrt", { durationMin: 120, sessionTyp: "long" }));
  const text = await rufe(id, "update_athlete_settings", KEIN_RAD, "Mein Rad ist kaputt, ich habe bis auf Weiteres keines");
  assert.match(text, /Der Plan wird jetzt passend dazu neu gemacht/);
  assert.equal(text.split(NACHRICHT_KOMMT).length, 2, text);
  assert.match(text, /Schlag ihm darum keinen eigenen Ersatz vor/);
  assert.match(text, /Will er selbst etwas Bestimmtes, trag es ein/);
  assert.equal(istAblehnung(text), false, "der Hinweis macht aus einem Erfolg keine Ablehnung");
  await antworten();
  const plan = anstoesse.filter((a) => a.source);
  assert.equal(plan.length, 1);
  assert.match(plan[0].gespraech, /^Neu gilt diese feste Regel: Keine Radfahrt.*Darum habe ich neu geplant\.$/);
});

test("Ein Aufruf ohne Neuaufbau bekommt keinen Hinweis, und der naechste erbt nichts vom letzten", DB, async () => {
  const id = await konto();
  // Der Morgenbericht hat mit dem Plan nichts zu tun.
  await repo.setPlannedWorkout(id, T(2), lauf("Lockerer Lauf"));
  const text = await rufe(id, "update_athlete_settings", { morningBriefingLatest: "9:30" }, "Schreib mir am Morgen spätestens um halb zehn");
  assert.doesNotMatch(text, /neu gemacht|eigenen Ersatz/);
  assert.ok(!text.includes(NACHRICHT_KOMMT));
  const neu = await rufe(id, "update_training_plan", { instruction: "Mehr Abwechslung in den lockeren Läufen" }, "Mach mir bitte einen neuen Plan");
  assert.ok(neu.includes(NACHRICHT_KOMMT), neu);
  assert.ok(!(await rufe(id, "edit_planned_workouts", { operations: [{ action: "edit", date: T(2), durationMin: 35 }] }, "Mach den Lauf übermorgen 35 Minuten")).includes(NACHRICHT_KOMMT));
});

test("Vor dem Abschluss des Kennenlernens verspricht er keinen Plan, und beim ersten Plan keine Nachricht", DB, async () => {
  const neu = await konto({ planLastRegeneratedAt: null, planLastAttemptAt: null, planPhaseLabel: null });
  const erster = await rufe(neu, "update_training_plan", { instruction: "Bitte planen" }, "Mach mir bitte einen Plan");
  assert.match(erster, /Das wird sein erster Plan\. In ein paar Minuten steht er unter «Plan»/);
  assert.ok(!erster.includes(NACHRICHT_KOMMT));
  const mitten = await konto({ coachIntroCompleted: false, planLastRegeneratedAt: null, planLastAttemptAt: null });
  const text = await rufe(mitten, "update_training_plan", { instruction: "Bitte planen" }, "Mach mir bitte einen Plan");
  assert.match(text, /Geplant wird aber erst, wenn das Kennenlernen abgeschlossen ist/);
  assert.doesNotMatch(text, /in ein paar Minuten/);
});

test("Die Texte nennen dem Coach, was er stattdessen tut, und nie eine Tabelle oder Regelnummer", () => {
  for (const t of [neuaufbauHinweis("laufend"), PROBE_WARTET, NEUAUFBAU_KONTEXT]) {
    assert.match(t, /in ein paar Minuten/);
    assert.match(t, /Will er selbst etwas Bestimmtes, trag es ein: das bleibt im neuen Plan stehen/);
    assert.doesNotMatch(t, /R-\d|plan_|Modell/);
    assert.equal(istAblehnung(t), false, t);
  }
});

// ── DIE SPERRE DER RECHENPROBE ──────────────────────────────────────────────

test("Solange der Plan neu gemacht wird, rechnet niemand einen Vorschlag aus dem alten. Sein Wunsch geht durch", DB, async () => {
  const id = await konto();
  await repo.setPlannedWorkout(id, T(2), lauf("Rad: lange Ausfahrt", { durationMin: 120, sessionTyp: "long" }));
  await repo.setPlannedWorkout(id, T(1), lauf("Lockerer Lauf"));
  const probe = () => rufe(id, "edit_planned_workouts", { operations: [{ action: "edit", date: T(1), durationMin: 30 }], nurPruefen: true });
  assert.match(await probe(), /nur durchgerechnet/, "vorher rechnet er");

  await rufe(id, "update_athlete_settings", KEIN_RAD, "Mein Rad ist kaputt, ich habe bis auf Weiteres keines");
  assert.equal(await probe(), PROBE_WARTET, "im selben Zug: der Anstoss ist noch nicht abgeschickt");
  await antworten();
  assert.equal(await neuaufbauLaeuft(id), true, "danach steht der Versuch in der Datenbank");
  assert.equal(await probe(), PROBE_WARTET);
  const wunsch = await rufe(id, "edit_planned_workouts", { operations: [{ action: "edit", date: T(1), durationMin: 30 }] }, "Mach den Lauf morgen 30 Minuten");
  assert.match(wunsch, /geändert/);
  const [w] = await repo.getPlannedWorkoutsByDate(id, T(1));
  assert.deepEqual([w.durationMin, w.pinned], [30, true], "eingetragen und vereinbart: der Neuaufbau laesst es stehen");

  await recordRegenerationOutcome(id, null, undefined, undefined, new Date());
  assert.equal(await neuaufbauLaeuft(id), false);
  assert.match(await probe(), /nur durchgerechnet/, "nachher rechnet er wieder");
});

test("Kommt der Anstoss aus demselben Zug, waehrend die Probe schon rechnet, gilt sie auch nicht", DB, async () => {
  const id = await konto();
  await repo.setPlannedWorkout(id, T(1), lauf("Lockerer Lauf"));
  // Die Werkzeuge eines Zugs laufen gleichzeitig: die Probe hat eben gefragt, ob ein Neuaufbau laeuft, dann kommt er.
  const probe = executePlanEditTool(id, { operations: [{ action: "edit", date: T(1), durationMin: 30 }], nurPruefen: true }, "ok");
  deferPlanRegeneration(id, "athlet-chat-einstellungen");
  assert.equal(await probe, PROBE_WARTET);
});

test("Fehlt einer Woche danach die Kraft, fragt er erst nach dem neuen Plan danach", DB, async () => {
  const id = await konto();
  const montag = shiftIsoDate(wochenMontag(HEUTE), 7);
  const kraft = shiftIsoDate(montag, 2);
  const woche = async () => {
    for (let i = 0; i < 7; i++) await repo.setPlannedWorkout(id, shiftIsoDate(montag, i), i === 2 ? lauf("Kraft Ganzkörper", { sessionTyp: "kraft" }) : lauf("Lockerer Lauf"));
  };
  const streiche = () => rufe(id, "edit_planned_workouts", { operations: [{ action: "clear", date: kraft }] }, "Streich mir die Kraft am Mittwoch");
  await woche();
  await rufe(id, "update_athlete_settings", KEIN_RAD, "Mein Rad ist kaputt, ich habe bis auf Weiteres keines");
  const waehrend = await streiche();
  assert.match(waehrend, /geändert/, "gestrichen ist sie trotzdem");
  assert.ok(waehrend.includes(LUECKE_WARTET), waehrend);
  assert.doesNotMatch(waehrend, /trag (?:sie|ihn) nach seinem Ja ein|Nenn ihm den Tag/, "sonst bietet er etwas an, das der neue Plan anders legt");

  await antworten();
  await recordRegenerationOutcome(id, null, undefined, undefined, new Date());
  await woche();
  const danach = await streiche();
  assert.match(danach, /fehlt einer Woche die Kraft[\s\S]*trag sie nach seinem Ja ein/);
  assert.ok(!danach.includes(LUECKE_WARTET));
});

test("Gescheitert, umgeplant oder liegen geblieben: dann laeuft nichts mehr", DB, async () => {
  const id = await konto();
  await repo.vermerkePlanAnstoss(id);
  assert.equal(await neuaufbauLaeuft(id), true);
  await recordRegenerationOutcome(id, "Zeitüberschreitung");
  assert.equal(await neuaufbauLaeuft(id), false, "gescheitert");
  await repo.vermerkePlanAnstoss(id);
  await vermerkeUmplanung(id, new Date(Date.now() + 1_000));
  assert.equal(await neuaufbauLaeuft(id), false, "die kleine Umplanung einer Woche ist fertig");
});

test("laeuftNeuaufbau je Lage", () => {
  const jetzt = Date.parse("2027-02-02T10:00:00Z");
  const vor = (min) => new Date(jetzt - min * 60_000);
  const lage = (l) => laeuftNeuaufbau({ sperreSeit: null, anker: vor(600), einstellungenAm: null, versuchAm: vor(600), ...l }, jetzt, 13 * 60_000);
  assert.equal(lage({}), false);
  assert.equal(lage({ versuchAm: vor(2) }), true);
  assert.equal(lage({ versuchAm: vor(2), anker: null }), true, "der erste Plan");
  assert.equal(lage({ versuchAm: vor(2), umgeplantAm: vor(1) }), false);
  assert.equal(lage({ versuchAm: vor(2), fehlerAm: vor(2) }), false);
  assert.equal(lage({ versuchAm: vor(NEUAUFBAU_LAEUFT_MS / 60_000) }), false, "liegen geblieben");
  assert.equal(lage({ sperreSeit: vor(5) }), true, "ein Lauf haelt die Sperre");
  assert.equal(lage({ sperreSeit: vor(14) }), false, "verfallen");
  assert.equal(lage({ versuchAm: null, anker: null }), false);
});

// ── DIE NACHRICHT DANACH ────────────────────────────────────────────────────

/** Was ein Neuaufbau schreibt, mit dem Grund aus dem Gespraech. */
async function neuGeplant(id, grund = "Nach unserem Gespräch habe ich deinen Plan angepasst.") {
  const { mitAusloeser } = await import("../lib/planAusloeser.ts");
  const vorgang = await mitAusloeser(grund, async () => neuaufbauVorgang("vom Coach im Gespräch angepasst", false));
  await mitPlanProtokoll(id, vorgang, () => repo.setPlannedWorkout(id, T(2), lauf("Lockerer Lauf am See", { durationMin: 50 })));
  await recordRegenerationOutcome(id, null, undefined, undefined, new Date());
}
const nachrichten = async (id) => (await repo.getCoachMessages(id, 2, 20)).filter((m) => m.role === "assistant").map((m) => m.content);
const nachts = async (fn) => {
  const echt = Date.now;
  const versatz = Date.parse(`${HEUTE}T21:30:00Z`) - echt();
  Date.now = () => echt() + versatz;
  try {
    return await fn();
  } finally {
    Date.now = echt;
  }
};

test("Nach dem Neuaufbau kommt einmal eine Nachricht mit dem Grund, auch am spaeten Abend", DB, async () => {
  const id = await konto();
  await repo.setPlannedWorkout(id, T(2), lauf("Rad: lange Ausfahrt", { durationMin: 120, sessionTyp: "long" }));
  await neuGeplant(id);
  assert.match(await nachts(() => pflegePlanMeldung(id, HEUTE)), /warten aufs Tagesfenster/, "ungefragt wartet sie bis zum Morgen");
  assert.match(await nachts(() => meldeNachGespraech(id, 0)), /1 Planaenderung\(en\) gemeldet/);
  const [text, ...mehr] = await nachrichten(id);
  assert.equal(mehr.length, 0);
  assert.match(text, /^\*\*Dein Plan hat sich geändert\.\*\* Nach unserem Gespräch habe ich deinen Plan angepasst\.\n\n- .*«Lockerer Lauf am See» \(50 Min\) statt «Rad: lange Ausfahrt» \(120 Min\)/);
  assert.equal((await ungemeldeteAenderungen(id)).length, 0);
  assert.equal(await meldeNachGespraech(id, 0), null, "ein zweites Mal ist nichts offen");
});

test("Laeuft schon der naechste Neuaufbau, meldet erst der: eine Nachricht statt zwei", DB, async () => {
  const id = await konto();
  await repo.setPlannedWorkout(id, T(2), lauf("Rad: lange Ausfahrt", { durationMin: 120, sessionTyp: "long" }));
  await neuGeplant(id);
  await repo.vermerkePlanAnstoss(id);
  assert.match(await meldeNachGespraech(id, 0), /der naechste Neuaufbau laeuft schon/);
  assert.deepEqual(await nachrichten(id), []);
  assert.equal((await ungemeldeteAenderungen(id)).length, 1, "sie bleibt offen");
});

test("Aendert der Neuaufbau in den naechsten Tagen nichts, kommt keine Nachricht", DB, async () => {
  const id = await konto();
  await repo.setPlannedWorkout(id, T(2), lauf("Lockerer Lauf am See", { durationMin: 50 }));
  await neuGeplant(id);
  await meldeNachGespraech(id, 0);
  assert.deepEqual(await nachrichten(id), []);
});

// ── DER GRUND ───────────────────────────────────────────────────────────────

test("Jeder Anstoss aus dem Gespraech hat einen ganzen Satz als Grund", () => {
  const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  const quellen = ["lib/settingsTool.ts", "lib/planTool.ts", "lib/raceTool.ts", "lib/injuryTool.ts", "lib/healthLogTool.ts", "lib/fahrtagAntwort.ts", "lib/radAntwort.ts", "app/api/coach/route.ts"].flatMap((p) =>
    [...lies(p).matchAll(/defer(?:PlanRegeneration|Umplanung)\([\w.]+, ([^\n]+?)(?:, true)?\)/g)].flatMap((m) =>
      // Ein Ausdruck mit zwei Texten («absagen ? "…" : "…"») sind zwei Quellen; Platzhalter bekommen einen Namen.
      [...m[1].matchAll(/"([^"]+)"|`([^`]+)`/g)].map((t) => (t[1] ?? t[2]).replace(/\$\{istLager[^}]*\}/, "Wettkampf").replace(/\$\{[^}]+\}/g, "Probe")),
    ),
  );
  assert.ok(quellen.length >= 15, `${quellen.length} Quellen gefunden`);
  for (const q of [...quellen, "Streckenprofil hinterlegt", "Eckdaten der Strecke hinterlegt"]) {
    const satz = gespraechsGrund(q);
    assert.match(satz, /^[A-ZÄÖÜ«].*\.$/, q);
    assert.ok(satz.length <= 300 && !/Probe\b.*Probe|undefined|\(/.test(satz), `${q}: ${satz}`);
  }
  const g = (q) => gespraechsGrund(q);
  assert.equal(g("vom Coach im Gespräch angepasst"), "Nach unserem Gespräch habe ich deinen Plan angepasst.");
  assert.match(g("Beschwerde «linkes Knie»: pause"), /von einer Beschwerde erzählt/);
  assert.match(g("Beschwerde «linkes Knie»: abgeschlossen"), /Beschwerde ist abgeschlossen/);
  assert.match(g("Krankheit: freigegeben"), /wieder gesund/);
  assert.match(g("Fahrtag abgesagt (im Gespräch)"), /Fahrtag fällt aus/);
  assert.match(g("Fahrtag doch möglich"), /findet doch statt/);
  assert.match(g("weiter ohne Rad"), /weiterhin kein Rad/);
  assert.equal(g('Wettkampf "Seelauf" eingetragen'), "«Seelauf» steht neu in deinem Kalender, darum habe ich den Plan angepasst.");
  assert.match(g("Wettkampf abgesagt"), /Kalender hat sich etwas geändert/);
  assert.match(g("Rennresultat erfasst — Trainingsfokus neu gewichten"), /Rennresultat/);
  assert.match(g("Streckenprofil hinterlegt"), /Strecke deines Wettkampfs/);
});

test("Der Grund steht auch dann, wenn ihn ein Klick auf dieselbe Art ausloest: der bleibt still", () => {
  assert.equal(neuaufbauVorgang('Wettkampf "Seelauf" eingetragen', false).melden, false, "vom Knopf: er sieht auf /plan nach");
  assert.equal(neuaufbauVorgang("Einstellungen gespeichert", false).melden, false);
});

test("Verschachtelt ist es dieselbe Antwort", async () => {
  assert.equal(laufendesGespraech(), null);
  await imGespraech(async () => {
    const aussen = laufendesGespraech();
    await imGespraech(async () => {
      laufendesGespraech().angestossen = true;
    });
    assert.equal(aussen.angestossen, true);
  });
  assert.equal(laufendesGespraech(), null);
});

// ── «ICH SCHREIBE DIR, WAS SICH AENDERT» ────────────────────────────────────

test("Sagt er die Nachricht zum neuen Plan an, ist das gedeckt. Eine Uhrzeit oder etwas anderes nicht", async () => {
  const { pruefeSpeicherBehauptung } = await import("../lib/engines/nachfassen.ts");
  const jetzt = new Date("2027-02-02T10:00:00Z");
  const stand = {
    gedaechtnisSeit: async () => 0,
    offeneNachrichten: async () => [],
    profil: async () => ({ zone: "Europe/Zurich", morgengruss: { an: false } }),
    einheiten: async () => [],
  };
  const pruefe = async (satz, mehr) => (await pruefeSpeicherBehauptung(satz, { athletenText: "Ok", werkzeuge: [], beginn: new Date(jetzt.getTime() - 20_000), jetzt, ...mehr }, stand))?.nachricht?.satz ?? null;
  const satz = "Der neue Plan steht in ein paar Minuten, ich schreibe dir dann, was sich bis Freitag ändert.";
  const angestossen = { werkzeuge: [{ name: "update_athlete_settings", text: `Einstellungen aktualisiert. ${neuaufbauHinweis("laufend")}` }] };
  assert.equal(await pruefe(satz), satz, "ohne Neuaufbau kommt nichts: dann ist es eine leere Zusage");
  assert.equal(await pruefe(satz, angestossen), null);
  assert.equal(await pruefe(satz, { planWirdNeu: true }), null, "auch in der Nachricht danach, solange er laeuft");
  assert.ok(await pruefe("Ich schreibe dir um 18 Uhr, was sich im Plan ändert.", angestossen), "eine Uhrzeit haelt nur ein Eintrag");
  assert.ok(await pruefe("Ich melde mich heute Abend und frage nach deinem Knie.", angestossen), "das meint etwas anderes");
});

// ── VERDRAHTUNG ─────────────────────────────────────────────────────────────

test("Verdrahtet: der Grund reist mit, die Nachricht kommt nach dem Neuaufbau, und beide Chat-Wege sagen es dem Coach", async () => {
  const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  const route = lies("app/api/internal/plan-regenerate/route.ts");
  assert.match(route, /gespraech: body\.gespraech,\s*\}\);[\s\S]{0,200}if \(body\.gespraech && nachlauf\.ok\)[\s\S]{0,600}budgetMs: budgetEndetUm - Date\.now\(\)[\s\S]{0,60}meldeNachGespraech\(userId\)/);
  assert.match(lies("lib/plan.ts"), /mitAusloeser\(a\.gespraech, \(\) => regeneratePlanFromFullContext\(/);
  for (const p of ["lib/chatbot.ts", "app/api/coach/route.ts"]) {
    assert.match(lies(p), /const wirdNeuGemacht = await neuaufbauLaeuft\(/, p);
    assert.match(lies(p), /\.\.\.\(wirdNeuGemacht \? \[\{ type: "text" as const, text: NEUAUFBAU_KONTEXT \}\] : \[\]\),\s*\.\.\.\(fadenText/, p);
    assert.match(lies(p), /pruefeSpeicherBehauptung\([\s\S]{0,300}planWirdNeu: wirdNeuGemacht \}/, p);
  }
  for (const p of ["lib/gpxAnhang.ts", "lib/streckenSucheAblauf.ts", "lib/fahrtagAntwort.ts", "lib/radAntwort.ts", "app/api/coach/route.ts"]) assert.match(lies(p), /await imGespraech\(/, p);
  assert.equal(typeof planeNachAnstoss, "function");
});
