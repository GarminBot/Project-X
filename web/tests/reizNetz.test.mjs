// Validator 30 an der Datenbank: eine harte Einheit wird zuerst verschoben und erst ohne Platz
// gestrichen, und ein Verfall steht mit Grund im Protokoll. Vier Wege: der Planlauf (Abstand, feste
// Regeln), der Neuaufbau vor dem Schreiben und der Chat. Alle Daten erfunden.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

const konten = [];
let db, s, eq, setPlannedWorkout, getPlannedWorkoutsByDate, netz, regelNetz, protokoll, edit, zeit;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  s = await import("../db/schema.ts");
  ({ eq } = await import("drizzle-orm"));
  ({ setPlannedWorkout, getPlannedWorkoutsByDate } = await import("../lib/repo.ts"));
  netz = await import("../lib/wochenvertragNetz.ts");
  regelNetz = await import("../lib/festeRegelnNetz.ts");
  protokoll = await import("../lib/planProtokoll.ts");
  edit = await import("../lib/planEditTool.ts");
  zeit = await import("../lib/time.ts");
}
after(async () => {
  if (!LOKAL) return;
  for (const id of konten) await db.delete(s.users).where(eq(s.users.id, id));
});

// Die naechste Kalenderwoche nach dem Tag des Laufs: das Protokoll und der Chat rechnen mit der echten
// Uhr, und so ist der Wochentag des Laufs egal. Der Planlauf bekommt sein «heute» uebergeben.
const HEUTE = LOKAL ? zeit.todayIsoZurich() : "2026-01-01";
const [MO, DI, MI, DO, FR, SA, SO] = LOKAL ? Array.from({ length: 7 }, (_, i) => zeit.shiftIsoDate(zeit.wochenMontag(HEUTE), 7 + i)) : [];
const kurz = (iso) => `${zeit.weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

async function konto({ skelett = null, sport = "laufsport", level = "amateur", geburtsjahr = 1998, beschwerden = null } = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(s.users).values({ id, email: `reiz-${id}@test.invalid`, name: "Reiz", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(s.athleteProfiles).values({ userId: id, sport, level, weeklyGoalHours: 6, birthYear: geburtsjahr, coachIntroCompleted: true, trainingSkeleton: skelett, ...(beschwerden ? { beschwerden } : {}) });
  return id;
}
async function zeile(id, datum, typ, titel, o = {}) {
  await setPlannedWorkout(id, datum, {
    day: zeit.weekdayShortZurich(datum),
    title: titel,
    detail: `${titel} — Text des Coachs`,
    sessionTyp: typ,
    durationMin: o.min ?? (typ === "ruhe" ? 0 : 50),
    arbeitMin: typ === "hit" ? 16 : typ === "schwelle" ? 24 : null,
    slot: o.slot ?? "ganztags",
    watchPlan: o.uhr ? { sport: "running", steps: [{ dummy: true }] } : null,
    startTime: o.start ?? null,
    vereinbart: o.vereinbart === true,
    note: "Test",
  });
}
/** Eine ganze Woche, damit sie als ausgeplant gilt; `anders` ersetzt einzelne Tage. */
async function woche(id, anders = {}) {
  const tage = {
    [MO]: ["z1z2", "Lockerer Dauerlauf"],
    [DI]: ["hit", "VO2max-Intervalle"],
    [MI]: ["z1z2", "Lockerer Dauerlauf"],
    [DO]: ["kraft", "Kraft Basis", { min: 40 }],
    [FR]: ["z1z2", "Dauerlauf locker"],
    [SA]: ["ruhe", "Ruhetag"],
    [SO]: ["z1z2", "Langer Lauf", { min: 100 }],
    ...anders,
  };
  for (const [d, [typ, titel, o]] of Object.entries(tage)) await zeile(id, d, typ, titel, o);
}
const typen = async (id, daten = [MO, DI, MI, DO, FR, SA, SO]) =>
  (await Promise.all(daten.map(async (d) => (await getPlannedWorkoutsByDate(id, d)).map((w) => `${zeit.weekdayShortZurich(d)} ${w.sessionTyp}`).join("+")))).join(", ");
const eintraege = (id) => db.select().from(s.planAenderungen).where(eq(s.planAenderungen.userId, id));
const ohneNeue = async (id) => (await eintraege(id)).filter((e) => e.art !== "neu");
const leereProtokoll = (id) => db.delete(s.planAenderungen).where(eq(s.planAenderungen.userId, id));

// ── DER PLANLAUF: ABSTAND HARTER TAGE ───────────────────────────────────────

test("Planlauf: von zwei harten Tagen nacheinander wechselt der spaetere den Tag, und nichts verfaellt", { skip: !LOKAL }, async () => {
  const id = await konto();
  await woche(id, { [MI]: ["schwelle", "Schwellenlauf", { uhr: true, start: "18:00" }], [DO]: ["z1z2", "Dauerlauf locker", { start: "07:00" }], [FR]: ["kraft", "Kraft Basis", { min: 40 }] });
  await leereProtokoll(id);
  const h = await netz.erzwingeAbstandImPlan(id, HEUTE);
  assert.equal(h.length, 1, JSON.stringify(h));
  assert.match(h[0], new RegExp(`${MI}: harte Einheit "Schwellenlauf" steht neu am ${DO} `));
  assert.equal(await typen(id), "Mo z1z2, Di hit, Mi z1z2, Do schwelle, Fr kraft, Sa ruhe, So z1z2");
  const [neu] = await getPlannedWorkoutsByDate(id, DO);
  assert.deepEqual([neu.title, neu.durationMin, neu.arbeitMin, neu.day, neu.pinned], ["Schwellenlauf", 50, 24, "Do", false], "dieselbe Einheit, nur am anderen Tag");
  const e = await ohneNeue(id);
  assert.equal(e.length, 2, "beide Haelften des Tauschs");
  assert.ok(e.every((x) => x.quelle === "lastpruefung" && x.konflikt == null && x.gemeldetAm == null), JSON.stringify(e.map((x) => [x.quelle, x.konflikt])));
  assert.match(e[0].grund, /^Zwei harte Einheiten lagen zu nah beieinander\.$/);
  assert.deepEqual(await netz.erzwingeAbstandImPlan(id, HEUTE), [], "danach ist nichts mehr zu tun");

  // Und er bekommt genau eine Nachricht mit beiden Haelften.
  const { planMeldungText } = await import("../lib/planMeldung.ts");
  const plan = (await Promise.all([MI, DO].map((d) => getPlannedWorkoutsByDate(id, d)))).flat();
  const text = planMeldungText(e, plan, zeit.shiftIsoDate(MO, 0));
  assert.match(text, new RegExp(`${kurz(DO).replace(/\./g, "\\.")}: «Schwellenlauf» vom ${kurz(MI).replace(/\./g, "\\.")} hierhin verschoben`));
  assert.match(text, new RegExp(`${kurz(MI).replace(/\./g, "\\.")}: «Dauerlauf locker» vom ${kurz(DO).replace(/\./g, "\\.")} hierhin verschoben`));
  assert.doesNotMatch(text, /statt/);
});

test("Planlauf: ohne freien Tag wird sie locker, und das Protokoll nennt den Verfall mit Grund", { skip: !LOKAL }, async () => {
  const id = await konto();
  const fest = { vereinbart: true };
  await woche(id, { [MO]: ["z1z2", "Lockerer Dauerlauf", fest], [MI]: ["schwelle", "Schwellenlauf"], [DO]: ["z1z2", "Dauerlauf locker", fest], [FR]: ["kraft", "Kraft Basis", { min: 40, ...fest }], [SA]: ["z1z2", "Rolle locker", fest] });
  await leereProtokoll(id);
  const h = await netz.erzwingeAbstandImPlan(id, HEUTE);
  assert.equal(h.length, 1, JSON.stringify(h));
  assert.match(h[0], /harte Einheit "Schwellenlauf" wird locker/);
  const [e, ...rest] = await ohneNeue(id);
  assert.equal(rest.length, 0);
  assert.equal(e.konflikt, `Reiz verfallen: «Schwellenlauf» vom ${kurz(MI)} hatte zu wenig Abstand zu einem anderen harten Tag, und in derselben Woche war kein anderer Tag frei.`);
  assert.match(e.grund, /passt keine davon an einen anderen Tag\. Darum wird eine locker\. Nachgeholt wird sie nicht\.$/);

  // Fragt er danach, steht der Verfall in der Antwort des Protokolls.
  const { aenderungsZeile } = await import("../lib/planWarum.ts");
  assert.match(aenderungsZeile(e), /Nachgeholt wird sie nicht\. Reiz verfallen: «Schwellenlauf»/);
  assert.doesNotMatch(aenderungsZeile({ ...e, konflikt: "Etwas anderes" }), /verfallen|Etwas anderes/);
});

test("Planlauf: eine Abmachung, die der Tausch braeche, haelt ihn auf", { skip: !LOKAL }, async () => {
  // Donnerstags hoechstens 45 Minuten: die 50 Minuten passen dort nicht, am Freitag schon.
  const id = await konto({ skelett: { eintraege: [], ausschluesse: [{ tag: "Do", was: "laenger", minuten: 45 }] } });
  await woche(id, { [MI]: ["schwelle", "Schwellenlauf"], [DO]: ["z1z2", "Dauerlauf locker", { min: 40 }] });
  const h = await netz.erzwingeAbstandImPlan(id, HEUTE);
  assert.match(h.join(" | "), new RegExp(`"Schwellenlauf" steht neu am ${FR} `));
  assert.equal(await typen(id, [MI, DO, FR]), "Mi z1z2, Do z1z2, Fr schwelle");
});

test("Planlauf: schuetzt eine Vorgabe die harte Einheit, bleibt sie, und der Rest wird neu gerechnet", { skip: !LOKAL }, async () => {
  // Zwei harte Einheiten je Woche sind abgemacht. Platz haette die zweite nur am Tag des langen Laufs, und der bleibt.
  const id = await konto({ skelett: { eintraege: [], wochenregeln: [{ typ: "qualitaet", min: 2 }] } });
  const fest = { vereinbart: true };
  await woche(id, { [MO]: ["z1z2", "Lockerer Dauerlauf", fest], [MI]: ["schwelle", "Schwellenlauf"], [DO]: ["z1z2", "Dauerlauf locker", fest], [FR]: ["kraft", "Kraft Basis", { min: 40, ...fest }], [SA]: ["z1z2", "Rolle locker", fest] });
  // In der Woche danach liegen auch zwei nebeneinander, und dort ist Platz.
  const danach = [MO, DI, MI, DO, FR, SA, SO].map((d) => zeit.shiftIsoDate(d, 7));
  for (const [i, typ, titel, o] of [[0, "z1z2", "Lockerer Dauerlauf"], [1, "hit", "VO2max-Intervalle"], [2, "schwelle", "Cruise Intervals"], [3, "z1z2", "Dauerlauf locker"], [4, "kraft", "Kraft Basis", { min: 40 }], [5, "ruhe", "Ruhetag"], [6, "z1z2", "Langer Lauf", { min: 100 }]]) await zeile(id, danach[i], typ, titel, o);
  const h = (await netz.erzwingeAbstandImPlan(id, HEUTE)).join(" | ");
  assert.match(h, new RegExp(`${MI}: Abstand harter Tage ausgesetzt — das braeche eine Vorgabe: `));
  assert.equal(await typen(id), "Mo z1z2, Di hit, Mi schwelle, Do z1z2, Fr kraft, Sa z1z2, So z1z2", "Stufe 2 geht vor Stufe 4");
  assert.match(h, new RegExp(`"Cruise Intervals" steht neu am ${danach[3]} `), "was danach kommt, richtet derselbe Lauf");
});

test("Getauscht wird nur, wenn die gemeinte Einheit noch so dasteht und nichts davon abgemacht ist", { skip: !LOKAL }, async () => {
  const { tauscheImPlan } = await import("../lib/planTauschAblauf.ts");
  const versuch = async (id, anders = {}) => {
    const [di] = await getPlannedWorkoutsByDate(id, DI);
    return tauscheImPlan(id, { action: "swap", date: DI, toDate: DO, vereinbart: false }, { id: di.id, title: di.title, ...anders }, { quelle: "lastpruefung", grund: "Probe.", melden: true });
  };
  const id = await konto();
  await woche(id);
  // Seit dem Rechnen hat jemand die Einheit geaendert oder neu geschrieben.
  assert.equal(await versuch(id, { title: "Schwellenlauf" }), false);
  assert.equal(await versuch(id, { id: randomUUID() }), false);
  assert.equal(await typen(id, [DI, DO]), "Di hit, Do kraft");
  assert.equal(await versuch(id), true);
  assert.equal(await typen(id, [DI, DO]), "Di kraft, Do hit");
  // Der andere Tag ist inzwischen abgemacht.
  const abgemacht = await konto();
  await woche(abgemacht, { [DO]: ["kraft", "Kraft Basis", { min: 40, vereinbart: true }] });
  assert.equal(await versuch(abgemacht), false);
  assert.equal(await typen(abgemacht, [DI, DO]), "Di hit, Do kraft");
});

// ── DER PLANLAUF: FESTE REGELN ──────────────────────────────────────────────

const REGEL_HART = { eintraege: [], festeRegeln: [{ id: "r1", art: "paar", einheit: "hart", bezug: "kraft", lage: "tagDanach" }] };

test("Planlauf: verbietet eine feste Regel die harte Einheit an ihrem Tag, wechselt sie den Tag", { skip: !LOKAL }, async () => {
  const id = await konto({ skelett: REGEL_HART });
  await woche(id, { [DI]: ["z1z2", "Lockerer Dauerlauf"], [FR]: ["schwelle", "Schwellenlauf"], [SA]: ["z1z2", "Rolle locker"] });
  await leereProtokoll(id);
  const h = await regelNetz.setzeRegelnImPlanDurch(id, HEUTE);
  assert.equal(h.length, 1, JSON.stringify(h));
  assert.match(h[0], /"Schwellenlauf" steht neu am .* — feste Regel des Athleten: /);
  const plan = await typen(id);
  assert.equal(plan.match(/schwelle/g).length, 1, plan);
  assert.doesNotMatch(plan, /Fr schwelle/);
  const e = await ohneNeue(id);
  assert.ok(e.length === 2 && e.every((x) => x.quelle === "athlet" && x.konflikt == null && /^Deine feste Regel: /.test(x.grund)), JSON.stringify(e));

  // Nach dem letzten erlaubten Tausch wird entschaerft, und niemand behauptet, es sei kein Tag frei gewesen.
  const genug = await konto({ skelett: REGEL_HART });
  await woche(genug, { [DI]: ["z1z2", "Lockerer Dauerlauf"], [FR]: ["schwelle", "Schwellenlauf"], [SA]: ["z1z2", "Rolle locker"] });
  await leereProtokoll(genug);
  await regelNetz.setzeRegelnImPlanDurch(genug, HEUTE, undefined, 0);
  assert.doesNotMatch(await typen(genug), /schwelle/);
  assert.match((await ohneNeue(genug))[0].konflikt, /^Reiz verfallen: .* steht in derselben Woche an keinem anderen Tag\.$/);

  // Im Chat raeumt der Code nur an den Tagen der Aenderung auf: dort wird sie locker, ohne Suche, auch wenn er zwei Tage nannte.
  const imChat = await konto({ skelett: REGEL_HART });
  await woche(imChat, { [DI]: ["z1z2", "Lockerer Dauerlauf"], [FR]: ["schwelle", "Schwellenlauf"], [SA]: ["z1z2", "Rolle locker"] });
  await leereProtokoll(imChat);
  await regelNetz.setzeRegelnImPlanDurch(imChat, HEUTE, [FR, SA]);
  assert.doesNotMatch(await typen(imChat), /schwelle/);
  const [c] = await ohneNeue(imChat);
  assert.match(c.konflikt, /^Reiz verfallen: .* steht in derselben Woche an keinem anderen Tag\.$/);
});

test("Planlauf: ohne anderen Tag wird sie nach der Regel locker, mit dem Grund im Protokoll", { skip: !LOKAL }, async () => {
  const id = await konto({ skelett: REGEL_HART });
  const fest = { vereinbart: true };
  await woche(id, { [MO]: ["z1z2", "Lockerer Dauerlauf", fest], [DI]: ["z1z2", "Lockerer Dauerlauf", fest], [MI]: ["z1z2", "Dauerlauf ruhig", fest], [DO]: ["kraft", "Kraft Basis", { min: 40, ...fest }], [FR]: ["schwelle", "Schwellenlauf"], [SA]: ["z1z2", "Rolle locker", fest] });
  await leereProtokoll(id);
  const h = await regelNetz.setzeRegelnImPlanDurch(id, HEUTE);
  assert.match(h.join(" | "), /"Schwellenlauf" angepasst/);
  const [e] = await ohneNeue(id);
  assert.equal(e.konflikt, `Reiz verfallen: «Schwellenlauf» vom ${kurz(FR)} passte nicht zu einer festen Regel, und in derselben Woche war kein anderer Tag frei.`);
});

// ── DER NEUAUFBAU, VOR DEM SCHREIBEN ────────────────────────────────────────

const tag = (date, sessionTyp, title, mehr = {}) => ({ date, day: zeit.weekdayShortZurich(date), title, detail: "Text", watchEligible: true, watchSport: "running", slot: "ganztags", sessionTyp, durationMin: sessionTyp === "ruhe" ? 0 : 50, arbeitMin: sessionTyp === "hit" ? 16 : sessionTyp === "schwelle" ? 24 : null, ...mehr });
const neueWoche = (anders = {}) => {
  const t = { [MO]: tag(MO, "z1z2", "Lockerer Dauerlauf"), [DI]: tag(DI, "hit", "VO2max-Intervalle"), [MI]: tag(MI, "schwelle", "Schwellenlauf"), [DO]: tag(DO, "z1z2", "Dauerlauf locker"), [FR]: tag(FR, "kraft", "Kraft Basis", { durationMin: 40 }), [SA]: tag(SA, "ruhe", "Ruhetag"), [SO]: tag(SO, "z1z2", "Langer Lauf", { durationMin: 100 }), ...anders };
  return Object.values(t);
};

test("Neuaufbau: zuerst verlegt, sonst locker, und keine Hilfsfelder in den Zeilen", { skip: !LOKAL }, async () => {
  const id = await konto();
  const r = await netz.netzFuerNeuaufbau(id, neueWoche(), HEUTE, []);
  assert.deepEqual(r.abstand, []);
  assert.deepEqual(r.verlegt, [`${MI} → ${DO} ("Schwellenlauf")`]);
  const am = (d) => r.zeilen.find((z) => z.date === d);
  assert.deepEqual([am(DO).title, am(DO).day, am(MI).title, am(MI).day], ["Schwellenlauf", "Do", "Dauerlauf locker", "Mi"]);

  const fest = { id: "vereinbart" };
  const voll = neueWoche({ [MO]: tag(MO, "z1z2", "Lockerer Dauerlauf", fest), [DO]: tag(DO, "z1z2", "Dauerlauf locker", fest), [FR]: tag(FR, "kraft", "Kraft Basis", { durationMin: 40, ...fest }), [SA]: tag(SA, "z1z2", "Rolle locker", fest) });
  const ohne = await netz.netzFuerNeuaufbau(id, voll, HEUTE, []);
  assert.deepEqual([ohne.verlegt, ohne.abstand], [[], [`${MI} ("Schwellenlauf")`]]);
  for (const z of [...r.zeilen, ...ohne.zeilen]) assert.ok(!("fest" in z) && !("verfall" in z), JSON.stringify(z));
});

test("Neuaufbau: verbietet eine feste Regel die harte Einheit an ihrem Tag, wechselt sie den Tag", { skip: !LOKAL }, async () => {
  const id = await konto({ skelett: REGEL_HART });
  const r = await netz.netzFuerNeuaufbau(
    id,
    neueWoche({ [DI]: tag(DI, "z1z2", "Dauerlauf ruhig"), [MI]: tag(MI, "z1z2", "Dauerlauf im Wald"), [DO]: tag(DO, "kraft", "Kraft Basis", { durationMin: 40 }), [FR]: tag(FR, "schwelle", "Schwellenlauf"), [SA]: tag(SA, "z1z2", "Rolle locker") }),
    HEUTE,
    [],
  );
  assert.match(r.kraft.join(" | "), new RegExp(`${FR} \\("Schwellenlauf", verlegt auf ${SA}: `));
  const am = (d) => r.zeilen.filter((z) => z.date === d).map((z) => z.title);
  assert.deepEqual([am(DO), am(FR), am(SA)], [["Kraft Basis"], ["Rolle locker"], ["Schwellenlauf"]]);
});

test("Neuaufbau: der Verfall steht mit seinem Grund an der Zeile, die geschrieben wird", { skip: !LOKAL }, async () => {
  // Das Protokoll merkt einen Verfall nur bis zum Sonntag vor, der Vermerk des Netzes gilt immer.
  const id = await konto();
  await woche(id, { [MI]: ["schwelle", "Schwellenlauf"] });
  await leereProtokoll(id);
  const fest = { id: "vereinbart" };
  const voll = neueWoche({ [MO]: tag(MO, "z1z2", "Lockerer Dauerlauf", fest), [DO]: tag(DO, "z1z2", "Dauerlauf locker", fest), [FR]: tag(FR, "kraft", "Kraft Basis", { durationMin: 40, ...fest }), [SA]: tag(SA, "z1z2", "Rolle locker", fest) });
  await protokoll.mitPlanProtokoll(id, { quelle: "planer", grund: "Dein Plan wurde neu gerechnet.", neuaufbau: true }, async () => {
    const r = await netz.netzFuerNeuaufbau(id, voll, HEUTE, []);
    const mi = r.zeilen.find((z) => z.date === MI);
    await setPlannedWorkout(id, MI, { day: "Mi", title: mi.title, detail: mi.detail, sessionTyp: mi.sessionTyp, durationMin: 50, slot: "ganztags", watchPlan: null });
  });
  const e = (await ohneNeue(id)).find((x) => x.datum === MI);
  assert.match(e.konflikt, /^Reiz verfallen: «Schwellenlauf» vom Mi .* hatte zu wenig Abstand/);

  // Ein ausgeschlossener Test wird locker, aber nicht aus Platzmangel: dazu steht nichts von einem freien Tag.
  const test30 = await konto({ skelett: { eintraege: [], festeRegeln: [{ id: "r3", art: "ohne", begriffe: ["Leistungstest"] }] } });
  await woche(test30, { [DI]: ["schwelle", "30-Minuten-Test"] });
  await leereProtokoll(test30);
  await protokoll.mitPlanProtokoll(test30, { quelle: "planer", grund: "Neu gerechnet." }, async () => {
    const r = await netz.netzFuerNeuaufbau(test30, neueWoche({ [DI]: tag(DI, "schwelle", "30-Minuten-Test"), [MI]: tag(MI, "z1z2", "Lockerer Dauerlauf") }), HEUTE, []);
    const di = r.zeilen.find((z) => z.date === DI);
    assert.equal(di.sessionTyp, "z1z2", JSON.stringify(r.kraft));
    await setPlannedWorkout(test30, DI, { day: "Di", title: di.title, detail: di.detail, sessionTyp: di.sessionTyp, durationMin: 50, slot: "ganztags", watchPlan: null });
  });
  const t = (await ohneNeue(test30)).find((x) => x.datum === DI);
  assert.doesNotMatch(t.konflikt ?? "", /kein anderer Tag frei/);
});

// ── DER CHAT ────────────────────────────────────────────────────────────────

const lockerAm = (date, mehr = {}) => ({ action: "set", date, title: "Lockerer Dauerlauf", detail: "50 Min locker im Grundlagenbereich.", sessionTyp: "z1z2", durationMin: 50, ...mehr });

test("Chat: von sich aus streicht der Coach die einzige harte Einheit der Woche nicht, solange sie Platz hat", { skip: !LOKAL }, async () => {
  const id = await konto();
  await woche(id);
  // Er spricht vom ganzen Plan, nicht von dieser Einheit. Ohne ein Wort dazu haelt schon die Sperre davor (R-148).
  const BITTE = "Kannst du die nächste Woche noch etwas anpassen?";
  const nein = await edit.executePlanEditTool(id, { operations: [lockerAm(DI, { vereinbart: false })] }, BITTE);
  assert.match(nein, /^NICHT geaendert: damit fiele «VO2max-Intervalle» \(Di /m, nein);
  assert.match(nein, /haette 0 von mindestens \d harten Einheiten/);
  assert.match(nein, /leg sie auf .* \(swap\), dort haelt sie den Abstand, oder lass sie stehen/);
  assert.match(nein, /Mindestdosis \(arbeitMin: Schwelle 15, darueber 12\)/);
  assert.match(await typen(id, [DI]), /hit/, "nichts geschrieben");

  // Verschieben darf er, und kleiner machen bis zur Mindestdosis.
  const tausch = await edit.executePlanEditTool(id, { operations: [{ action: "swap", date: DI, toDate: FR, vereinbart: false }] }, BITTE);
  assert.match(tausch, /^Direkt im Trainingsplan geändert/, tausch);
  assert.doesNotMatch(tausch, /fehlt jetzt eine harte Einheit/);
  assert.match(await typen(id, [DI, FR]), /Di z1z2, Fr hit/);

  // Eine automatische Runde und seine eigene KI-App rufen ohne seine Worte: dieselbe Antwort.
  assert.match(await edit.executePlanEditTool(id, { operations: [lockerAm(FR, { vereinbart: false })] }), /^NICHT geaendert: damit fiele «VO2max-Intervalle» \(Fr /m);
  assert.match(await edit.executePlanEditTool(id, { operations: [{ action: "clear", date: FR, vereinbart: false }] }), /^NICHT geaendert: damit fiele/m);
  assert.match(await typen(id, [FR]), /hit/);
});

test("Chat: hat sie in der Woche keinen Platz, darf der Coach sie von sich aus wegnehmen, und sie verfaellt", { skip: !LOKAL }, async () => {
  // Di und Mi hart: eine von beiden muss weichen, und alle uebrigen Tage sind abgemacht.
  const id = await konto();
  const fest = { vereinbart: true };
  await woche(id, { [MO]: ["z1z2", "Lockerer Dauerlauf", fest], [DI]: ["schwelle", "Tempolauf mit dem Verein", fest], [MI]: ["hit", "VO2max-Intervalle"], [DO]: ["z1z2", "Dauerlauf locker", fest], [FR]: ["kraft", "Kraft Basis", { min: 40, ...fest }], [SA]: ["z1z2", "Rolle locker", fest], [SO]: ["z1z2", "Langer Lauf", { min: 100, ...fest }] });
  const r = await edit.executePlanEditTool(id, { operations: [lockerAm(MI, { vereinbart: false })] });
  assert.match(r, /^Direkt im Trainingsplan geändert/, r);
  assert.match(await typen(id, [MI]), /z1z2/);
});

test("Chat: will er sie weglassen, gilt das, und der Coach nennt ihm einmal den Tag mit Platz", { skip: !LOKAL }, async () => {
  const id = await konto();
  await woche(id);
  const ja = await edit.executePlanEditTool(id, { operations: [lockerAm(DI)] }, `Mach aus den Intervallen am Dienstag bitte einen lockeren Lauf`);
  assert.match(ja, /^Direkt im Trainingsplan geändert/, ja);
  assert.match(ja, /HINWEIS, der Woche ab Mo .* fehlt jetzt eine harte Einheit: «VO2max-Intervalle» \(Di /);
  assert.match(ja, /Platz mit Abstand haette eine harte Einheit am .*Biete ihm das einmal an und trag sie nach seinem Ja ein/);
  assert.doesNotMatch(ja.match(/Platz mit Abstand haette eine harte Einheit am ([^\n]*?)\. Biete/)[1], /Di |So /, "nicht am Tag seiner Aenderung, nicht am Tag des langen Laufs");
  assert.match(await typen(id, [DI]), /z1z2/);
  const e = (await ohneNeue(id)).find((x) => x.datum === DI && x.nachher?.sessionTyp === "z1z2");
  assert.match(e.konflikt, /^Reiz verfallen: «VO2max-Intervalle»/);
});

test("Chat: der Hinweis auf die fehlende Einheit kommt nur, wenn sie danach wirklich fehlt", { skip: !LOKAL }, async () => {
  // Gerechnet wird vor dem Schreiben, und das Schreiben kann scheitern: dann steht sie noch da.
  const { reizFehltNach } = await import("../lib/planAenderungNetz.ts");
  const luecke = [{ montag: MO, weg: [{ date: DI, title: "VO2max-Intervalle" }], ist: 0, min: 1, platz: [FR] }];
  const id = await konto();
  await woche(id);
  assert.equal(await reizFehltNach(id, HEUTE, luecke), "");
  await zeile(id, DI, "z1z2", "Lockerer Dauerlauf");
  assert.match(await reizFehltNach(id, HEUTE, luecke), /^HINWEIS, der Woche ab Mo .* fehlt jetzt eine harte Einheit: «VO2max-Intervalle»/);
  assert.equal(await reizFehltNach(id, HEUTE, []), "");
  assert.equal(await reizFehltNach(id, HEUTE, undefined), "");
});

test("Chat: schmerzt etwas, darf der Coach sie von sich aus wegnehmen", { skip: !LOKAL }, async () => {
  // «beobachten» sperrt noch keine Einheit: genau dann entscheidet der Coach selbst.
  const zwickt = { id: "b1", art: "schmerz", ort: "linkes Knie", sportarten: ["lauf"], stufe: "beobachten", seit: HEUTE, stufeSeit: HEUTE, verlauf: [], geaendertAm: new Date().toISOString() };
  const id = await konto({ beschwerden: [zwickt] });
  await woche(id);
  const r = await edit.executePlanEditTool(id, { operations: [lockerAm(DI, { vereinbart: false })] });
  assert.match(r, /^Direkt im Trainingsplan geändert/, r);
  assert.match(await typen(id, [DI]), /z1z2/);

  // Ist die Stelle abgeschlossen, gilt die Sperre wieder.
  const vorbei = await konto({ beschwerden: [{ ...zwickt, ende: HEUTE, endeGrund: "schmerzfrei" }] });
  await woche(vorbei);
  assert.match(await edit.executePlanEditTool(vorbei, { operations: [lockerAm(DI, { vereinbart: false })] }), /^NICHT geaendert: damit fiele/m);
});
