// R-144 und R-145 (Paket 5, 24.12.2026): was der Coach zusagt, ist gespeichert und haelt; was er
// ueber Plan und Uhr sagt, steht dort. Faelle F-12 bis F-14, F-15 steht in tests/uhrTraining.test.mjs.
//
// Oben die reinen Pruefungen, unten der ganze Weg an der lokalen Datenbank: Werkzeug, Neuplanung
// (wendePlanAn mit dem, was ein Modell liefern koennte), Auswertung. Kein Modell, kein Netz.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const echtesFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  throw new Error(`Netz im Test gesperrt: ${String(url).slice(0, 60)}`);
};

const { pruefeTestErwaehnung, pruefeZusagen, zusagenIm } = await import("../lib/engines/zusagePruefung.ts");
const { ohneAussagen } = await import("../lib/engines/aussagen.ts");
const { pruefePlanAussagen } = await import("../lib/engines/planAussage.ts");
const { aenderungsZeile, fragtWarumZumPlan } = await import("../lib/planWarum.ts");
const { offeneZusagen } = await import("../lib/zusagen.ts");
const { renderFaden } = await import("../lib/engines/gespraechsFaden.ts");
const { testSperreAusRegel } = await import("../lib/festeRegeln.ts");
const { abweichungsText } = await import("../lib/uhr/zuruecklesen.ts");
const { massstabFakten } = await import("../lib/massstab.ts");
const { vorgabeRegelFuer } = await import("../lib/festeRegelnPruefung.ts");
const { zielAngaben, uhrGroessen } = await import("../lib/fuehrendeVorgabe.ts");
const { todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");

const konten = [];
let db, users, athleteProfiles, plannedWorkouts, planAenderungen, eq, repo, edit, settings, plan, planFenster, pruefung;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles, plannedWorkouts, planAenderungen } = await import("../db/schema.ts"));
  ({ eq } = await import("drizzle-orm"));
  repo = await import("../lib/repo.ts");
  edit = await import("../lib/planEditTool.ts");
  settings = await import("../lib/settingsTool.ts");
  plan = await import("../lib/plan.ts");
  pruefung = await import("../lib/aussagenPruefung.ts");
  ({ planFenster } = await import("../lib/planFenster.ts"));
}
after(async () => {
  globalThis.fetch = echtesFetch;
  if (LOKAL) for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const HEUTE = todayIsoZurich();
const tag = (n) => shiftIsoDate(HEUTE, n);

// ── Eine Zusage erkennen ───────────────────────────────────────────────────

const NICHTS = { notizen: [], testGesperrt: false, einheiten: [] };
const lief = (name, text = "Gespeichert.") => [{ name, text }];

test("eine Zusage ohne Datensatz wird gefunden: Dauer, Test, «bleibt so»", async () => {
  const faelle = [
    ["Ab jetzt plane ich deine lockeren Läufe nur noch nach Puls.", "Bitte keine Pace mehr", "dauer"],
    ["Künftig keine Tempovorgaben mehr bei den lockeren Läufen.", "Pace stresst mich", "dauer"],
    ["Kein Test vor dem 10. Januar, versprochen.", "Keine Tests über die Festtage", "test"],
    ["Der FTP-Test kommt frühestens im Februar.", "ok", "test"],
    ["Der Donnerstag bleibt so, wie er ist.", "Lass den Donnerstag bitte", "bleibt"],
  ];
  for (const [antwort, er, art] of faelle) {
    assert.deepEqual(zusagenIm(antwort, er).map((z) => z.art), [art], antwort);
    const r = await pruefeZusagen(antwort, er, [], async () => NICHTS);
    assert.equal(r?.length, 1, antwort);
    assert.equal(r[0].art, "zusage");
  }
});

test("mit dem passenden Werkzeug, oder wenn es schon gespeichert ist, stimmt die Zusage", async () => {
  const dauer = "Ab jetzt plane ich deine lockeren Läufe nur noch nach Puls.";
  const testAus = "Kein Test vor dem 10. Januar, versprochen.";
  const bleibt = "Der Donnerstagslauf bleibt so, wie er ist.";
  const nie = async () => assert.fail("nach einem gelungenen Werkzeug wird nichts gelesen");
  assert.equal(await pruefeZusagen(dauer, "", lief("update_athlete_settings"), nie), null);
  assert.equal(await pruefeZusagen(testAus, "", lief("update_athlete_settings"), nie), null);
  assert.equal(await pruefeZusagen(bleibt, "Lass den Donnerstag", lief("edit_planned_workouts", "2026-12-31: \"Lauf\" festgehalten"), nie), null);
  // Schon frueher gespeichert.
  assert.equal(await pruefeZusagen(dauer, "", [], async () => ({ ...NICHTS, notizen: ["Lockere Läufe nur nach Puls, ohne Tempo- oder Wattziel"] })), null);
  assert.equal(await pruefeZusagen(testAus, "", [], async () => ({ ...NICHTS, testGesperrt: true })), null);
  // Ein abgelehntes Werkzeug hat nichts gespeichert, und ein Test wird nicht mit einer Notiz gesperrt.
  assert.equal((await pruefeZusagen(dauer, "", lief("update_athlete_settings", "Nichts geändert: festeRegeln fehlt."), async () => NICHTS))?.length, 1);
  assert.equal((await pruefeZusagen(testAus, "", lief("manage_memory"), async () => NICHTS))?.length, 1);
});

test("Fragen, Angebote, Bedingungen und die Beschreibung des Plans sind keine Zusage", () => {
  for (const s of [
    "Soll ich ab jetzt nur noch nach Puls planen?",
    "Wenn du willst, plane ich ab jetzt nur noch nach Puls.",
    "Ab sofort bin ich dein Coach.",
    "Morgen stehen 45 Min locker im Plan.",
    "Der Puls blieb die ganze Zeit unter 140.",
  ]) {
    assert.deepEqual(zusagenIm(s, "ok"), [], s);
  }
});

test("R-159: «sonst stelle ich es um» geschieht nie von selbst, daraus wird eine Frage", async () => {
  const nie = async () => assert.fail("dafuer wird nichts gelesen");
  for (const [satz, rest] of [
    ["Sag mir, ob das Rad wieder da ist — sonst stelle ich morgen auf einen lockeren Lauf um.", "Sag mir, ob das Rad wieder da ist."],
    ["Fährst du heute noch? Sag kurz Bescheid, sonst verschiebe ich die 90 Minuten auf Samstag.", "Fährst du heute noch? Sag kurz Bescheid."],
    ["Sag mir, ob es so passt, dann lasse ich es, ansonsten kürze ich den Sonntag.", "Sag mir, ob es so passt, dann lasse ich es."],
  ]) {
    // Auch nach einem Werkzeug: was danach ohne Antwort geschehen soll, geschieht nicht.
    for (const werkzeuge of [[], lief("edit_planned_workouts", "2026-12-31: \"Lauf\" gesetzt"), lief("manage_memory", "Gemerkt."), null]) {
      const r = await pruefeZusagen(satz, "", werkzeuge, nie);
      assert.equal(r?.length, 1, satz);
      assert.match(r[0].hinweis, /Das geschieht nicht: antwortet er nicht, aendert niemand den Plan/);
      assert.equal(/edit_planned_workouts/.test(r[0].hinweis), werkzeuge != null, "von sich aus hat er kein Werkzeug");
      assert.equal(ohneAussagen(`Guten Abend! ${satz} Schlaf gut.`, r), `Guten Abend! ${rest} Schlaf gut.`);
    }
  }
  const allein = "Sonst lege ich den Lauf auf Mittwoch.";
  assert.equal(ohneAussagen(allein, await pruefeZusagen(allein, "", null, nie)), "Von selbst ändere ich daran nichts. Sag mir kurz, ob ich es umstellen soll.");
  for (const s of [
    "Sonst lasse ich es so.",
    "Sag Bescheid, sonst melde ich mich morgen wieder.",
    "Trink genug, sonst wird die zweite Hälfte zäh.",
    "Soll ich ihn lassen, oder sonst lege ich ihn auf Freitag?",
    "Wie sonst nehme ich an, dass du morgens läufst.",
  ]) {
    assert.equal(await pruefeZusagen(s, "", null, nie), null, s);
  }
});

test("in einer Nachricht von sich aus faellt die Zusage weg, dort laesst sich nichts speichern", async () => {
  const r = await pruefeZusagen("Ab jetzt plane ich deine Läufe nur noch nach Puls.", "", null, async () => NICHTS);
  assert.match(r[0].hinweis, /laesst es sich nicht speichern: lass die Zusage weg/);
});

test("F-13: vor dem abgemachten Datum bringt kein Text einen Leistungstest ins Spiel", async () => {
  const sperre = async () => "so mit ihm vereinbart: kein Leistungstest bis 2027-01-10";
  for (const s of ["Nächste Woche machen wir den FTP-Test.", "Am Samstag steht dein Schwellentest an.", "Dann kommt die Testwoche.", "Ein Feldtest würde uns helfen."]) {
    assert.equal((await pruefeTestErwaehnung(`Guten Morgen! ${s} Schönen Tag.`, "", sperre))?.length, 1, s);
    assert.equal(await pruefeTestErwaehnung(s, "Wann kommt der nächste Test?", sperre), null, "er fragt selbst danach");
    assert.equal(await pruefeTestErwaehnung(s, "", async () => null), null, "ohne Sperre ist es erlaubt");
  }
  for (const s of ["Dein letzter Test war im Oktober.", "Bis dahin gibt es keinen Test.", "Nach deinem FTP-Test sind die Zonen neu.", "Teste das Gel vorher im Training."]) {
    assert.equal(await pruefeTestErwaehnung(s, "", async () => assert.fail(`dafuer wird nichts gelesen: ${s}`)), null, s);
  }
});

// ── Was er ueber Plan und Uhr sagt ─────────────────────────────────────────

const zeile = (n, title, o = {}) => ({ date: tag(n), title, detail: `${title}.`, sessionTyp: "z1z2", durationMin: 40, watchStatus: "pending_approval", ...o });
const planStand = (tage, aenderungen = []) => async () => ({ heute: HEUTE, tage, aenderungen });
const pruefe = (text, tage, werkzeuge = [], aenderungen) => pruefePlanAussagen(text, werkzeuge, planStand(tage, aenderungen));

test("F-15: «liegt auf der Uhr» nur, wenn es dort liegt und stimmt", async () => {
  const satz = "Der Lauf für morgen liegt auf deiner Uhr.";
  assert.equal(await pruefe(satz, [zeile(1, "Lauf", { watchStatus: "pushed" })]), null);
  const fehlt = await pruefe(satz, [zeile(1, "Lauf")]);
  assert.match(fehlt[0].hinweis, /liegt laut Datenbank keine Einheit auf der Uhr/);
  assert.equal(fehlt[0].ersatz, "Auf deiner Uhr liegt die Einheit noch nicht.");
  const anders = await pruefe(satz, [zeile(1, "Lauf", { watchStatus: "pushed", watchPushError: abweichungsText(["25:00 Min statt 10:00 Min"]) })], lief("push_workout_to_watch", "\"Lauf\" ist bei Garmin, aber mit anderen Werten"));
  assert.match(anders[0].hinweis, /mit anderen Werten als im Plan: 25:00 Min statt 10:00 Min/, "auch direkt nach dem Senden");
  assert.equal(anders[0].ersatz, "Auf deiner Uhr stehen für diese Einheit andere Werte als im Plan.");
  assert.equal(await pruefe("Soll ich dir den Lauf auf die Uhr legen?", [zeile(1, "Lauf")]), null);
});

test("F-15: fuer einen Ruhetag liegt nichts auf der Uhr", async () => {
  const ruhe = zeile(1, "Ruhetag", { sessionTyp: "ruhe", durationMin: 0, watchStatus: "none" });
  const lauf = zeile(0, "Lauf", { watchStatus: "pushed" });
  for (const satz of ["Der Lauf von morgen steht auf deiner Uhr.", "Die Kraft für morgen Abend liegt jetzt auf deiner Uhr."]) {
    const r = await pruefe(satz, [lauf, ruhe]);
    assert.match(r?.[0].hinweis ?? "", /steht im Plan keine Einheit, also liegt dafuer auch keine auf der Uhr/, satz);
    assert.match(r[0].ersatz, /^Am [A-Z][a-z] \d\d\.\d\d\. steht keine Einheit im Plan\.$/);
  }
  for (const satz of [
    "Ab morgen liegen alle Einheiten auf deiner Uhr.",
    "Der Ruhetag von morgen ist auch auf deiner Uhr vermerkt.",
    "Die Aufzeichnung von morgen liegt auf deiner Uhr.",
  ])
    assert.equal(await pruefe(satz, [lauf, ruhe]), null, satz);
  assert.equal(await pruefe("Das Dehnen für morgen liegt auf deiner Uhr.", [{ ...ruhe, title: "Ruhetag, 15 Min Dehnen", watchStatus: "pushed" }]), null, "das liegt wirklich dort");
  assert.equal(await pruefe("Der Lauf von morgen steht auf deiner Uhr.", [lauf]), null, "ueber morgen ist nichts bekannt");
});

test("«steht im Plan» wird mit dem Plan verglichen: Dauer und Ruhetag", async () => {
  assert.match((await pruefe("Morgen stehen 60 Min im Plan.", [zeile(1, "Lockerer Lauf")]))[0].hinweis, /"Lockerer Lauf" \(40 Min\)/);
  assert.equal(await pruefe("Morgen stehen 40 Min im Plan.", [zeile(1, "Lockerer Lauf")]), null);
  assert.match((await pruefe("Morgen steht ein Ruhetag im Plan.", [zeile(1, "Lockerer Lauf")]))[0].hinweis, /Lockerer Lauf/);
  assert.equal(await pruefe("Morgen steht ein Ruhetag im Plan.", [zeile(1, "Ruhetag", { sessionTyp: "ruhe" })]), null);
});

test("«das war schon so geplant» faellt, wenn das Protokoll eine Aenderung zeigt", async () => {
  const aenderung = [{ datum: tag(1), text: "Do 25.12.: 60 statt 40 Min." }];
  assert.match((await pruefe("Das war schon so geplant.", [zeile(1, "Lauf")], [], aenderung))[0].hinweis, /60 statt 40 Min/);
  assert.equal(await pruefe("Das war schon so geplant.", [zeile(1, "Lauf")], [], []), null);
});

test("warum etwas anders ist, erklaert nur das Protokoll — der feste Satz bis zum 24.12. nicht mehr", () => {
  assert.equal(fragtWarumZumPlan("Warum ist der Donnerstag anders als gestern? Ich hatte Intervalle im Plan"), true);
  assert.equal(fragtWarumZumPlan("Warum bin ich so müde?"), false);
  const a = (grund) => aenderungsZeile({ vorher: { ...zeile(1, "Fahrtspiel"), durationMin: 45, sessionTyp: "hit" }, nachher: { ...zeile(1, "Lockerer Lauf"), durationMin: 30 }, grund, createdAt: new Date("2026-12-24T00:10:00+01:00") });
  assert.match(a("Du hattest einen Rückfall."), /Geändert am 24\.12\.,? 00:10\. Grund: Du hattest einen Rückfall\.$/);
  const alt = a("Du hast eine Beschwerde gemeldet. Was sie belastet, fällt vorerst weg.");
  assert.doesNotMatch(alt, /gemeldet/, "er hatte nichts gemeldet");
  assert.match(alt, /Den genauen Anlass hält das Protokoll nicht fest/);
});

// ── Offene Zusagen im Gespraechsfaden ──────────────────────────────────────

test("der Faden nennt, was noch zugesagt ist: Regeln, Festgehaltenes, geplante Nachrichten", () => {
  const jetzt = new Date(`${HEUTE}T12:00:00Z`);
  const z = offeneZusagen(
    {
      regeln: [
        { id: "a", art: "ohne", begriffe: ["test"], bis: tag(17) },
        { id: "b", art: "vorgabe", einheit: "lauf", nur: "locker", fuehrt: "puls", am: tag(-2) },
        { id: "c", art: "ohne", begriffe: ["plank"], am: tag(-60) },
        { id: "d", art: "ohne", begriffe: ["test"], bis: tag(-1) },
      ],
      einheiten: [zeile(1, "Longrun", { pinned: true }), zeile(2, "Lauf"), zeile(40, "Weit weg", { pinned: true })],
      nachrichten: [
        { sendAt: new Date(`${tag(3)}T07:00:00Z`), anlass: "Nachfrage Knie", text: "Wie geht es dem Knie?" },
        { sendAt: new Date(`${tag(1)}T07:00:00Z`), anlass: "Serie", text: "Dehnen", wiederholung: { tage: ["Mo"] } },
      ],
    },
    "Europe/Zurich",
    jetzt,
  );
  assert.equal(z.length, 4, z.join("\n"));
  assert.match(z[0], new RegExp(`^Nie im Plan: Test bis ${tag(17)}`));
  assert.equal(z[1], "Lockere Läufe nur nach Puls, ohne Tempo- oder Wattziel");
  assert.match(z[2], /«Longrun» bleibt, wie es ist$/);
  assert.match(z[3], /^Nachricht am .*: Nachfrage Knie, «Wie geht es dem Knie\?»$/);
  const faden = { letzte: { am: jetzt, art: "Antwort", text: "Alles klar." }, frage: null, angebot: null, gefragt: [], mehrdeutig: null };
  assert.match(renderFaden(faden, jetzt, "Europe/Zurich", z), /Das hast du ihm zugesagt, es gilt noch:\n- Nie im Plan: Test/);
  assert.doesNotMatch(renderFaden(faden, jetzt, "Europe/Zurich", []), /zugesagt/);
});

// ── Der ganze Weg ──────────────────────────────────────────────────────────

async function konto(o = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `zusagen-${id}@test.invalid`, name: "Zusagen", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(athleteProfiles).values({
    userId: id, sport: "laufsport", level: "amateur", weeklyGoalHours: 5, birthYear: 1990, coachIntroCompleted: true, planPhaseLabel: "Aufbau",
    performanceSettings: { lthrRun: 168, thresholdPaceMinPerKm: 4.6 }, ...o,
  });
  return id;
}
const alle = async (id) => (await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, id))).sort((a, b) => (a.date < b.date ? -1 : 1));
const am = async (id, d) => (await alle(id)).filter((z) => z.date === d);
/** Eine Neuplanung im Hintergrund, mit dem, was ein Modell liefern koennte. */
async function neuplanung(id, tage) {
  const fenster = planFenster(new Date(), "neuaufbau");
  const r = await plan.wendePlanAn(
    id,
    { ok: true, workouts: tage.map((t) => ({ durationMin: 45, watchEligible: true, watchSport: "running", slot: null, startTime: null, arbeitMin: null, sessionTyp: "z1z2", ...t })), currentPhase: { label: "Aufbau", focus: "Grundlage" }, macroOutlook: [] },
    false, await alle(id), fenster, "Test", new Date(),
  );
  assert.equal(r.ok, true, JSON.stringify(r));
}
const tempoIm = (z) => zielAngaben(`${z.title} ${z.detail}`).some((a) => a.groesse === "tempo") || uhrGroessen(z.watchPlan, true).includes("tempo");

test("F-12: «lockere Läufe nur noch mit Pulsbereich» — kein Tempo mehr im Plan, auch nicht nach der Neuplanung, und gemessen wird am Puls", { skip: !LOKAL }, async () => {
  const id = await konto();
  await repo.setPlannedWorkout(id, tag(2), { day: weekdayShortZurich(tag(2)), title: "Lockerer Lauf", detail: "45 Min locker, 6:00-6:30/km, Puls unter 142 bpm.", watchPlan: null, sessionTyp: "z1z2", durationMin: 45, slot: "ganztags" });
  const antwort = await settings.executeSettingsTool(id, { reasoning: "", festeRegeln: [{ art: "vorgabe", einheit: "lauf", nur: "locker", fuehrt: "puls", wortlaut: "lockere läufe nur noch mit pulsbereich" }] });
  assert.match(antwort, /Lockere Läufe nur nach Puls, ohne Tempo- oder Wattziel/);
  const [gleich] = await am(id, tag(2));
  assert.equal(tempoIm(gleich), false, gleich.detail);
  assert.match(gleich.detail, /Puls unter 142 bpm/);

  await neuplanung(id, [
    { date: tag(3), title: "Lockerer Dauerlauf", detail: "50 Min locker in Zone 2, Tempo 5:50-6:20/km." },
    { date: tag(5), title: "Schwellenlauf", detail: "10 Min einlaufen, 3×8 Min an der Schwelle 4:30-4:40/km, 10 Min auslaufen.", sessionTyp: "schwelle", arbeitMin: 24, durationMin: 50 },
  ]);
  const [locker] = await am(id, tag(3));
  assert.equal(tempoIm(locker), false, locker.detail);
  assert.ok(zielAngaben(locker.detail).some((a) => a.groesse === "puls"), `sein Pulsbereich steht da: ${locker.detail}`);
  assert.equal(tempoIm((await am(id, tag(5)))[0]), true, "die harte Einheit behaelt ihr Tempo");

  // Die Auswertung: zu schnell fuers alte Tempo, Puls im Bereich → eingehalten, kein Wort zum Tempo.
  const regeln = (await repo.getAthleteProfile(id)).trainingSkeleton.festeRegeln;
  const festgelegt = vorgabeRegelFuer(locker, regeln)?.fuehrt;
  assert.equal(festgelegt, "puls");
  const fakten = massstabFakten({ ...locker, detail: "45 Min locker, Puls 125-142 bpm." }, { durationMin: 45, distanceKm: 9, avgHr: 138, avgPaceMinPerKm: 5 }, { festgelegt }).join("\n");
  assert.match(fakten, /nur nach Puls, so hat er es festgelegt/);
  assert.match(fakten, /EINGEHALTEN/);
  assert.doesNotMatch(fakten, /härter|5:00/);
});

test("F-13: «kein Test vor …», danach eine Neuplanung — vor dem Datum steht keiner im Plan, danach darf einer stehen", { skip: !LOKAL }, async () => {
  const id = await konto();
  const bis = tag(6);
  const antwort = await settings.executeSettingsTool(id, { reasoning: "", festeRegeln: [{ art: "ohne", begriffe: ["test"], bis, wortlaut: `kein test vor dem ${tag(7)}` }] });
  assert.match(antwort, /Nie im Plan: Test/);
  const regeln = (await repo.getAthleteProfile(id)).trainingSkeleton.festeRegeln;
  assert.match(testSperreAusRegel(regeln, HEUTE), /kein Leistungstest bis/);
  assert.equal(testSperreAusRegel(regeln, tag(7)), null);

  const test30 = (n) => ({ date: tag(n), title: "30-Minuten-Schwellentest", detail: "15 Min einlaufen, 30 Min so schnell wie möglich gleichmässig, 10 Min auslaufen.", sessionTyp: "hit", arbeitMin: 30, durationMin: 55 });
  await neuplanung(id, [test30(3), { date: tag(4), title: "Lockerer Lauf", detail: "40 Min locker nach Gefühl." }]);
  const vorher = (await alle(id)).filter((z) => z.date > HEUTE && z.date <= bis);
  assert.ok(vorher.length > 0);
  assert.deepEqual(vorher.filter((z) => /test/i.test(`${z.title} ${z.detail}`)).map((z) => z.title), [], "ein Test vor dem Datum");

  // Im Chat lehnt das Werkzeug ihn ab, und kein Text darf ihn ankuendigen.
  const nein = await edit.executePlanEditTool(id, { reasoning: "", operations: [{ action: "set", ...test30(4) }] }, "mach was draus");
  assert.match(nein, /Nichts geändert/);
  const falsch = await pruefung.pruefeAussagen(id, "Am Samstag steht dein Schwellentest an.", "");
  assert.match(falsch?.map((f) => f.hinweis).join(" ") ?? "", /kein Leistungstest bis/);
});

test("F-14: «die Einheit bleibt, wie sie ist» — festgehalten, und die Neuplanung im Hintergrund laesst sie stehen", { skip: !LOKAL }, async () => {
  const id = await konto();
  const setze = (n, title) => repo.setPlannedWorkout(id, tag(n), { day: weekdayShortZurich(tag(n)), title, detail: `${title}, 60 Min ruhig.`, watchPlan: null, sessionTyp: "z1z2", durationMin: 60, slot: "ganztags" });
  await setze(3, "Longrun am See");
  await setze(4, "Lockerer Lauf");
  const zusage = "Der Longrun bleibt so, wie er ist.";
  const wunsch = "Lass den Longrun bitte, wie er ist";
  assert.match((await pruefung.pruefeAussagen(id, zusage, wunsch, []))[0].hinweis, /Festgehalten ist die Einheit nicht/);

  const r = await edit.executePlanEditTool(id, { reasoning: "", operations: [{ action: "pin", date: tag(3) }] }, wunsch);
  assert.match(r, /"Longrun am See" festgehalten/);
  assert.equal(await pruefung.pruefeAussagen(id, zusage, wunsch, [{ name: "edit_planned_workouts", text: r }]), null);
  assert.equal(await pruefung.pruefeAussagen(id, zusage, wunsch, []), null, "auch am naechsten Tag ist es gedeckt");

  const vorher = (await am(id, tag(3)))[0];
  await neuplanung(id, [
    { date: tag(3), title: "Intervalle 6×800 m", detail: "15 Min einlaufen, 6×800 m schnell, 10 Min auslaufen.", sessionTyp: "hit", arbeitMin: 20 },
    { date: tag(4), title: "Fahrtspiel", detail: "40 Min mit freien Tempowechseln." },
  ]);
  const nachher = await am(id, tag(3));
  assert.deepEqual(nachher.map((z) => [z.id, z.title, z.detail, z.durationMin]), [[vorher.id, "Longrun am See", "Longrun am See, 60 Min ruhig.", 60]]);
  assert.notEqual((await am(id, tag(4)))[0]?.title, "Lockerer Lauf", "die freie Einheit durfte sich aendern");
  assert.equal((await db.select().from(planAenderungen).where(eq(planAenderungen.userId, id))).filter((a) => a.datum === tag(3) && a.nachher?.title !== "Longrun am See").length, 0);
});

test("kann eine Prüfung nichts lesen, geht der Text trotzdem hinaus", { skip: !LOKAL }, async () => {
  // Ein Konto, das es nicht gibt: jede Abfrage nach dem Profil scheitert.
  const meldungen = [];
  const vorher = console.error;
  console.error = (...a) => meldungen.push(String(a[0]));
  try {
    assert.equal(await pruefung.pruefeAussagen(randomUUID(), "Sauber gelaufen, das ist ein starker Test. Ab jetzt plane ich deine Läufe nach Puls.", ""), null);
  } finally {
    console.error = vorher;
  }
  assert.ok(meldungen.some((m) => m.includes("(Test)")) && meldungen.some((m) => m.includes("(Zusagen)")), meldungen.join(" | "));
});

test("Verdrahtet: beide Chat-Wege, die Auswertung und die ungefragten Angebote kennen die Zusagen", () => {
  const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  for (const p of ["lib/chatbot.ts", "app/api/coach/route.ts"]) {
    assert.match(lies(p), /renderFaden\(faden, jetztIst, profile\.timezone, offeneZusagen\(\{ regeln: profile\.trainingSkeleton\?\.festeRegeln, nachrichten: geplant, einheiten: plan \}/, p);
  }
  const sync = lies("lib/sync.ts");
  // Dass sie daran misst, prueft tests/tadel.test.mjs am Verhalten (lib/auswertung.ts).
  assert.match(sync, /massstabDerEinheit\([\s\S]{0,400}regeln: profile\.trainingSkeleton\?\.festeRegeln/, "die Auswertung bekommt die Regeln, die er gesetzt hat");
  assert.match(sync, /\[\.\.\.entscheidung\.fakten, \.\.\.massstab\.fakten, /, "und der Massstab steht bei den Fakten");
  assert.match(lies("lib/proactive.ts"), /testAusgeschlossen: testSperreAusRegel\(profile\.trainingSkeleton\?\.festeRegeln/);
});
