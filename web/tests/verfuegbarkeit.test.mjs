// Die Verfuegbarkeit je Fahrtag als Struktur (lib/verfuegbarkeit.ts, Fynns Delta vom 14.11.2026,
// «äussere Bedingungen»): die Antwort auf die Rueckfrage zwei Tage vorher ohne Modell, das
// Werkzeug, der Auftrag an den Neuaufbau, der Zweitversuch, /plan, das Edit-Werkzeug und die
// Planpflege. Die Daten hier sind erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const {
  normalisiereVerfuegbarkeit,
  setzeVerfuegbarkeit,
  verfuegbarkeitAm,
  abgesagteFahrtage,
  verfuegbarkeitGeaendertAm,
  verfuegbarkeitAuftrag,
  fahrtagTrotzAbsage,
  verfuegbarkeitZeile,
  mxFixAusfall,
  mxFixZurueck,
  FAHRTAG_AUSFALL_GRUND,
  VERFUEGBARKEIT_HORIZONT_TAGE,
} = await import("../lib/verfuegbarkeit.ts");
const { leseFahrtagAntwort, fahrtagAntwortText } = await import("../lib/fahrtagAntwort.ts");
const { fahrtagFrageText, fahrtagMarker, fahrtagMarkerDatum } = await import("../lib/fahrtagPlanB.ts");
const { leseMarker, ohneCodeMarker, strippeMarker } = await import("../lib/chatMarker.ts");
const { baueWochenKontext } = await import("../lib/planPruefKontext.ts");
const { athletenZeile, pruefePlan } = await import("../lib/planSanity.ts");

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const HEUTE = "2026-11-23";
const e = (datum, moeglich, o = {}) => ({ datum, sport: "mx", moeglich, grund: null, am: "2026-11-21T10:00:00.000Z", quelle: "frage", ...o });
const skelett = (eintraege, o = {}) => ({ eintraege, gesetztAm: "2026-10-01T08:00:00.000Z", ...o });

test("Die Struktur: je Datum der juengste Eintrag, vergangene und ferne Tage fallen weg", () => {
  const roh = [e("2026-11-28", false, { am: "2026-11-21T10:00:00.000Z" }), e("2026-11-28", true, { am: "2026-11-22T10:00:00.000Z" }), e("2026-11-20", false), { datum: "28.11.", moeglich: true }, null];
  assert.deepEqual(normalisiereVerfuegbarkeit(roh).map((x) => [x.datum, x.moeglich]), [["2026-11-20", false], ["2026-11-28", true]]);
  const neu = setzeVerfuegbarkeit(roh, [e("2026-11-25", false, { grund: "  Strecke gesperrt  " }), e("2027-06-01", false)], HEUTE);
  assert.deepEqual(neu.map((x) => x.datum), ["2026-11-25", "2026-11-28"], "gestern und ueber den Horizont weg");
  assert.equal(neu[0].grund, "Strecke gesperrt");
  assert.equal(verfuegbarkeitAm(neu, "2026-11-28").moeglich, true);
  assert.equal(verfuegbarkeitAm(neu, "2026-11-29"), null);
  assert.ok(VERFUEGBARKEIT_HORIZONT_TAGE >= 60);
});

test("Abgesagte Tage, der Ausloeser der Planpflege und der Auftrag an den Neuaufbau", () => {
  const liste = [e("2026-11-25", false, { grund: "Strecke gesperrt", am: "2026-11-22T18:00:00.000Z" }), e("2026-11-28", true), e("2026-11-21", false)];
  assert.deepEqual(abgesagteFahrtage(liste, HEUTE).map((x) => x.datum), ["2026-11-25"]);
  assert.equal(verfuegbarkeitGeaendertAm(liste, HEUTE)?.toISOString(), "2026-11-22T18:00:00.000Z");
  assert.equal(verfuegbarkeitGeaendertAm([e("2026-11-28", true)], HEUTE), null, "eine Zusage stoesst nichts an");
  const a = verfuegbarkeitAuftrag(liste, HEUTE, "2026-11-29");
  assert.match(a, /^\n\nFAHRTAG ABGESAGT \(der Athlet hat gesagt, dass es nicht klappt\): Mi 25\.11\. \(Strecke gesperrt\)\. An diesen Tagen KEIN Fahrtag/);
  assert.match(a, /Technik laesst sich nicht ersetzen/);
  assert.equal(verfuegbarkeitAuftrag(liste, "2026-11-26", "2026-11-29"), "", "ausserhalb des Fensters");
  assert.equal(verfuegbarkeitAuftrag([], HEUTE, "2026-11-29"), "");
});

test("Ein Fahrtag an einem abgesagten Tag ist ein Befund — ein Ersatz oder ein anderer Tag nicht", () => {
  const liste = [e("2026-11-25", false, { grund: "Motorrad in der Werkstatt" })];
  const zeilen = [
    { date: "2026-11-25", title: "MX Training (Strecke)" },
    { date: "2026-11-25", title: "Locker aufs Rad statt «MX Training»" },
    { date: "2026-11-26", title: "MX Training (Strecke)" },
    { date: "2026-11-25", title: "MX Motos", outcome: "ausgefallen" },
  ];
  const b = fahrtagTrotzAbsage(zeilen, liste, HEUTE);
  assert.equal(b.length, 1);
  assert.match(b[0].text, /^Mi 25\.11\. «MX Training \(Strecke\)»: der Athlet hat den Fahrtag abgesagt \(Motorrad in der Werkstatt\)/);
  assert.equal(b[0].athletenText, "Am Mi 25.11. steht noch «MX Training (Strecke)» im Plan, obwohl du für diesen Tag abgesagt hast.");
  assert.deepEqual(fahrtagTrotzAbsage(zeilen, liste, "2026-11-26"), [], "vor dem Fenster");
});

test("Die Zeile im Athletenblock nennt Zu- und Absagen der kommenden Tage", () => {
  assert.equal(
    verfuegbarkeitZeile([e("2026-11-25", false, { grund: "Strecke gesperrt" }), e("2026-11-28", true), e("2026-11-20", false)], HEUTE),
    "Fahrtage, die der Athlet zu- oder abgesagt hat: Mi 25.11. abgesagt (Strecke gesperrt) — dort kein Fahrtag, der Reiz kommt als Plan B; Sa 28.11. klappt.",
  );
  assert.equal(verfuegbarkeitZeile([e("2026-11-20", false)], HEUTE), null);
});

test("Ein fester MX-Termin faellt am abgesagten Datum aus, andere feste Termine bleiben", () => {
  const mx = { tag: "Mi", rolle: "fix", sport: "mx", hinweis: "MX Training auf der Strecke" };
  const s = mxFixAusfall(skelett([mx]), "2026-11-25");
  assert.deepEqual(s.ausfaelle, [{ datum: "2026-11-25", tag: "Mi", grund: FAHRTAG_AUSFALL_GRUND }]);
  assert.equal(s.gesetztAm, "2026-10-01T08:00:00.000Z", "keine neue Vereinbarung");
  assert.equal(mxFixAusfall(s, "2026-11-25"), null, "schon vermerkt");
  assert.equal(mxFixAusfall(skelett([{ tag: "Mi", rolle: "fix", sport: "fussball", hinweis: "Matchli" }]), "2026-11-25"), null, "kein MX-Termin");
  assert.equal(mxFixAusfall(null, "2026-11-25"), null);
  // Zwei feste Termine am Tag: der Ausfall nennt den Tagesabschnitt des MX-Termins.
  const paar = skelett([{ ...mx, slot: "pm" }, { tag: "Mi", slot: "am", rolle: "fix", sport: "fussball", hinweis: "Matchli" }]);
  assert.equal(mxFixAusfall(paar, "2026-11-25").ausfaelle[0].slot, "pm");
  // Ohne Tagesabschnitt traefe der Ausfall beide: dann keiner.
  assert.equal(mxFixAusfall(skelett([mx, { tag: "Mi", rolle: "fix", sport: "fussball", hinweis: "Matchli" }]), "2026-11-25"), null);
  // Die Zusage nimmt nur den eigenen Ausfall zurueck.
  const fremd = { datum: "2026-11-25", tag: "Mi", grund: "vom Trainer abgesagt" };
  const zurueck = mxFixZurueck({ ...s, ausfaelle: [...s.ausfaelle, fremd] }, "2026-11-25");
  assert.deepEqual(zurueck.ausfaelle, [fremd]);
  assert.equal(mxFixZurueck(skelett([mx]), "2026-11-25"), null);
});

test("Die Antwort: nur die zwei Knoepfe, auch getippt", () => {
  assert.equal(leseFahrtagAntwort("Klappt"), true);
  assert.equal(leseFahrtagAntwort(" klappt 👍 "), true);
  assert.equal(leseFahrtagAntwort("Klappt nicht!"), false);
  assert.equal(leseFahrtagAntwort("KLAPPT NICHT"), false);
  assert.equal(leseFahrtagAntwort("klappt leider nicht"), null);
  assert.equal(leseFahrtagAntwort("Klappt das am Samstag?"), null);
  assert.equal(leseFahrtagAntwort("ok"), null);
  assert.match(fahrtagAntwortText("2026-11-25", false), /^Danke\. Dann fällt der Fahrtag am Mi 25\.11\. aus, und ich plane die Woche neu/);
  assert.equal(fahrtagAntwortText("2026-11-25", true), "Gut, dann bleibt der Fahrtag am Mi 25.11. im Plan.");
});

test("Der Marker in der Frage: der Code liest ihn, Anzeige und Modell sehen ihn nicht", () => {
  const t = fahrtagFrageText({ date: "2026-11-25", title: "MX Training (Strecke)", detail: "" });
  assert.equal(fahrtagMarkerDatum(t), "2026-11-25");
  assert.ok(t.includes(fahrtagMarker("2026-11-25")));
  const m = leseMarker(t);
  assert.doesNotMatch(m.text, /fahrtag-frage/);
  assert.deepEqual(m.chips.map((c) => c.text), ["Klappt", "Klappt nicht"]);
  assert.doesNotMatch(strippeMarker(t), /fahrtag-frage/, "Messenger");
  const modell = ohneCodeMarker(t);
  assert.doesNotMatch(modell, /fahrtag-frage/);
  assert.match(modell, /\[\[antworten: Klappt\|Klappt nicht\]\]$/, "die Knoepfe sieht es");
});

test("Auf /plan: ein Fahrtag an einem abgesagten Tag, in den Worten des Athleten — nur MX", () => {
  const ohne = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
  const kontext = (sport) =>
    baueWochenKontext({
      profile: { sport, level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: 1995, weeklyGoalHours: 8, trainingSkeleton: null, beschwerden: null, performanceSettings: null, verfuegbarkeit: [e("2026-11-25", false)] },
      races: [],
      heute: HEUTE,
      aktivitaeten: [],
      krank: false,
      terminTage: [],
      rennserien: [],
    }).kontext;
  const plan = [{ date: "2026-11-25", title: "MX Training (Strecke)", detail: "Plan B: 5×4 Min Ski-Ergometer", sessionTyp: "hit", durationMin: 120 }];
  const b = pruefePlan(plan, ohne, kontext("mx")).filter((x) => /abgesagt/.test(x.text));
  assert.equal(b.length, 1);
  assert.equal(b[0].stufe, "warnung");
  assert.equal(athletenZeile(b[0]), "Am Mi 25.11. steht noch «MX Training (Strecke)» im Plan, obwohl du für diesen Tag abgesagt hast.");
  assert.deepEqual(pruefePlan(plan, ohne, kontext("laufsport")).filter((x) => /abgesagt/.test(x.text)), []);
});

test("Die Planpflege holt einen gescheiterten Neuaufbau nach einer Absage nach", async () => {
  const { planRefreshNeed } = await import("../lib/plan.ts");
  const geplant = new Date("2026-11-21T10:00:00Z");
  const profil = (verfuegbarkeit, o = {}) => ({ coachIntroCompleted: true, planLastRegeneratedAt: geplant, planLastAttemptAt: geplant, trainingSkeleton: null, settingsChangedAt: null, verfuegbarkeit, ...o });
  const need = (p) => planRefreshNeed(p, "2026-11-29", HEUTE, "ok", [], [], false, [{ date: "2026-11-22" }], 5, [], null, []);
  assert.equal(need(profil([])).needed, false);
  assert.equal(need(profil([e("2026-11-25", false, { am: "2026-11-21T08:00:00.000Z" })])).needed, false, "vor der letzten Planung: schon eingeplant");
  const neu = need(profil([e("2026-11-25", false, { am: "2026-11-22T18:00:00.000Z" })]));
  assert.equal(neu.needed, true);
  assert.match(neu.reason, /Fahrtag ist abgesagt/);
  assert.equal(need(profil([e("2026-11-25", true, { am: "2026-11-22T18:00:00.000Z" })])).needed, false, "eine Zusage nicht");
  // Seither schon versucht: erst nach der Wiederhol-Sperre (6 h vor heute 12 Uhr) wieder.
  assert.equal(need(profil([e("2026-11-25", false, { am: "2026-11-22T18:00:00.000Z" })], { planLastAttemptAt: new Date("2026-11-23T08:00:00Z") })).needed, false, "seither schon versucht");
  assert.equal(need(profil([e("2026-11-25", false, { am: "2026-11-22T18:00:00.000Z" })], { planLastAttemptAt: new Date("2026-11-22T19:00:00Z") })).needed, true, "nach der Sperre wieder");
});

test("Verdrahtung: beide Chat-Eingaenge, Pflege, Neuaufbau, Edit-Werkzeug, Kontext, Werkzeug", () => {
  const chatbot = lies("../lib/chatbot.ts");
  assert.match(chatbot, /beantworteBewertung\(userId, userText\)[\s\S]{0,900}beantworteFahrtagFrage\(userId, userText\)[\s\S]{0,700}return fahrtag\.text;/);
  const route = lies("../app/api/coach/route.ts");
  assert.match(route, /beantworteBewertung\(user\.sub, lastUserMessage\.content\)[\s\S]{0,600}beantworteFahrtagFrage\(user\.sub, lastUserMessage\.content\)/);
  const pflege = lies("../lib/fahrtagFragePflege.ts");
  assert.match(pflege, /if \(verfuegbarkeitAm\(profile\.verfuegbarkeit, fahrtag\.date\)\) return null;/);
  const plan = lies("../lib/plan.ts");
  assert.match(plan, /wochenAuftrag \+= verfuegbarkeitAuftrag\(profile\.verfuegbarkeit, fenster\.von, fenster\.bis\)/);
  assert.match(plan, /\.\.\.fahrtagTrotzAbsage\(\s*verschmelzeMitPins\(r\.workouts, gepinnt\)/, "im Zweitversuch");
  assert.match(plan, /verfuegbarkeitGeaendertAm\(profile\.verfuegbarkeit, today\)/, "in der Planpflege");
  assert.match(lies("../lib/planEditTool.ts"), /const abgesagt = planGeaendert \? await abgesagterFahrtagVerletzt\(userId, operations\) : "";/);
  assert.match(lies("../lib/planSanity.ts"), /befunde\.push\(\.\.\.pruefeVerfuegbarkeit\(plan, ctx\)\);/);
  assert.match(lies("../lib/planPruefKontext.ts"), /verfuegbarkeit: profile\.verfuegbarkeit \?\? null/);
  assert.match(lies("../lib/coach.ts"), /profile\.sport === "mx" \? verfuegbarkeitZeile\(profile\.verfuegbarkeit, today\) : null/);
  assert.match(lies("../lib/settingsTool.ts"), /fahrtagVerfuegbarkeit: \{\s*type: "array"/);
});

test("Gegen die Datenbank: «Klappt nicht» legt den Fahrtag um, «Klappt» nimmt es zurueck, eine spaetere Frage gewinnt", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  delete process.env.TELEGRAM_BOT_TOKEN;
  const { db } = await import("../db/index.ts");
  const { users, coachMessages } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { addCoachMessage, getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
  const { beantworteFahrtagFrage } = await import("../lib/fahrtagAntwort.ts");
  const { dispatchCoachTool } = await import("../lib/coachTools.ts");
  const { zurichDayKey, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");
  const [u] = await db.insert(users).values({ email: `verfuegbarkeit-${randomUUID()}@test.local`, name: "Mia Test" }).returning();
  try {
    const heute = zurichDayKey(new Date());
    const tag = shiftIsoDate(heute, 2);
    await getAthleteProfile(u.id);
    await updateAthleteProfile(u.id, {
      sport: "mx",
      level: "amateur",
      coachIntroCompleted: true,
      trainingSkeleton: skelett([{ tag: weekdayShortZurich(tag), rolle: "fix", sport: "mx", hinweis: "MX Training auf der Strecke" }]),
    });

    // Ohne Frage: nichts. Und eine Frage zu einem Tag, der schon vorbei ist, auch nicht.
    assert.equal(await beantworteFahrtagFrage(u.id, "Klappt nicht"), null);
    await addCoachMessage(u.id, "assistant", fahrtagFrageText({ date: shiftIsoDate(heute, -1), title: "MX Training (Strecke)", detail: "" }));
    assert.equal(await beantworteFahrtagFrage(u.id, "Klappt nicht"), null, "der Tag ist vorbei");
    assert.deepEqual((await getAthleteProfile(u.id)).verfuegbarkeit ?? [], []);
    await db.delete(coachMessages).where(eq(coachMessages.userId, u.id));
    await addCoachMessage(u.id, "assistant", fahrtagFrageText({ date: tag, title: "MX Training (Strecke)", detail: "" }));
    // Eine andere Antwort geht an den Coach.
    assert.equal(await beantworteFahrtagFrage(u.id, "klappt leider nur am Morgen"), null);

    const ab = await beantworteFahrtagFrage(u.id, "Klappt nicht");
    assert.equal(ab?.art, "klappt-nicht");
    let p = await getAthleteProfile(u.id);
    assert.deepEqual(p.verfuegbarkeit.map((x) => [x.datum, x.moeglich, x.quelle]), [[tag, false, "frage"]]);
    assert.deepEqual(p.trainingSkeleton.ausfaelle.map((a) => [a.datum, a.grund]), [[tag, FAHRTAG_AUSFALL_GRUND]]);
    const verlauf = await db.select().from(coachMessages).where(eq(coachMessages.userId, u.id));
    assert.deepEqual(verlauf.map((m) => m.role), ["assistant", "user", "assistant"], "Frage, Antwort, feste Rueckmeldung");

    // Doch moeglich: Absage und Ausfall zurueck.
    assert.equal((await beantworteFahrtagFrage(u.id, "Klappt"))?.art, "klappt");
    p = await getAthleteProfile(u.id);
    assert.equal(p.verfuegbarkeit[0].moeglich, true);
    assert.deepEqual(p.trainingSkeleton.ausfaelle ?? [], []);

    // Fragt der Coach danach etwas anderes, gehoert die Antwort zu ihm.
    await addCoachMessage(u.id, "assistant", "Wie lief das Krafttraining? [[antworten: Gut|Streng]]");
    assert.equal(await beantworteFahrtagFrage(u.id, "Klappt nicht"), null);

    // Das Werkzeug: dieselbe Struktur aus dem Chat, mit Grund.
    const r = await dispatchCoachTool(u.id, {
      type: "tool_use",
      id: `t-${randomUUID()}`,
      name: "update_athlete_settings",
      input: { reasoning: "Strecke ist am Fahrtag gesperrt", fahrtagVerfuegbarkeit: [{ datum: tag, moeglich: false, grund: "Strecke gesperrt" }] },
    });
    assert.match(r, /Fahrtag .* → abgesagt \(Strecke gesperrt\)/);
    p = await getAthleteProfile(u.id);
    assert.deepEqual(p.verfuegbarkeit.map((x) => [x.moeglich, x.grund, x.quelle]), [[false, "Strecke gesperrt", "chat"]]);
    assert.equal(p.trainingSkeleton.ausfaelle.length, 1);
    const falsch = await dispatchCoachTool(u.id, {
      type: "tool_use",
      id: `t-${randomUUID()}`,
      name: "update_athlete_settings",
      input: { reasoning: "x", fahrtagVerfuegbarkeit: [{ datum: shiftIsoDate(heute, -1), moeglich: false }] },
    });
    assert.match(falsch, /ABGELEHNT: fahrtagVerfuegbarkeit/);

    // Keine MX-Hauptsportart: abgelehnt.
    await updateAthleteProfile(u.id, { sport: "laufsport" });
    const lauf = await dispatchCoachTool(u.id, {
      type: "tool_use",
      id: `t-${randomUUID()}`,
      name: "update_athlete_settings",
      input: { reasoning: "x", fahrtagVerfuegbarkeit: [{ datum: tag, moeglich: true }] },
    });
    assert.match(lauf, /ABGELEHNT: fahrtagVerfuegbarkeit gilt nur fuer Motocross/);
  } finally {
    await db.delete(users).where(eq(users.id, u.id));
  }
});
