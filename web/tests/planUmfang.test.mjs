// Umfang einer Aenderung (R-148) ueber das echte Werkzeug und die Datenbank: F-18, F-19 und die Faelle
// daneben. Die reinen Regeln dahinter prueft tests/planTausch.test.mjs.
//
// Bis zum 24.12.2026 kostete «stell die Schwelle auf Tempo um» die Uhrzeit und die Uhr, «tausch
// Dienstag und Donnerstag» eine der beiden Einheiten, und «am Abend noch Kraft dazu» den Lauf.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const { todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");

const konten = [];
let db, schema, eq, repo, edit, plan;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  schema = await import("../db/schema.ts");
  ({ eq } = await import("drizzle-orm"));
  repo = await import("../lib/repo.ts");
  edit = await import("../lib/planEditTool.ts");
  plan = await import("../lib/plan.ts");
}
after(async () => {
  for (const id of konten) await db.delete(schema.users).where(eq(schema.users.id, id));
});

const HEUTE = todayIsoZurich();
const T = (n) => shiftIsoDate(HEUTE, n);
async function konto(profil = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(schema.users).values({ id, email: `umfang-${id}@test.invalid`, name: "Umfang" });
  await db.insert(schema.athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", birthYear: 1990, coachIntroCompleted: true, ...profil });
  return id;
}
/** Eine Zeile, wie der Planer sie schreibt. */
const sae = (id, n, title, mehr = {}) =>
  db.insert(schema.plannedWorkouts).values({
    userId: id, date: T(n), day: weekdayShortZurich(T(n)), slot: "ganztags", title, detail: `${title}, Ausführung.`, sessionTyp: "z1z2", durationMin: 60, herkunft: "coach", pinned: false, watchEligible: mehr.watchPlan != null, ...mehr,
  });
const lies = async (id) => (await repo.getPlannedWorkouts(id)).sort((a, b) => a.date.localeCompare(b.date) || (a.slot ?? "").localeCompare(b.slot ?? ""));
const amTag = async (id, n) => repo.getPlannedWorkoutsByDate(id, T(n));
const fuehre = (id, operations, text) => edit.executePlanEditTool(id, { operations }, text);
/** Was eine Einheit ausmacht: alles ausser Platz, Schutz und Verwaltung. */
const inhalt = ({ title, detail, durationMin, arbeitMin, sessionTyp, startTime, watchPlan }) => ({ title, detail, durationMin, arbeitMin, sessionTyp, startTime, watchPlan });
const protokoll = async (id) =>
  (await db.select().from(schema.planAenderungen).where(eq(schema.planAenderungen.userId, id))).map((p) => ({ art: p.art, date: p.datum }));

const amTagText = (n) => `am ${weekdayShortZurich(T(n))}`;
const SCHRITTE = [{ type: "warmup", durationSec: 600 }, { type: "interval", durationSec: 480 }];
const SCHWELLE = {
  // So lange dauert der Ablauf darunter: sonst berichtigte jede Aenderung auch die Dauer (R-135, tests/planDauerWege).
  sessionTyp: "schwelle", arbeitMin: 24, durationMin: 50, startTime: "18:15",
  detail: "10 Min einlaufen, 3x8 Min bei Puls 165–172, dazwischen 2 Min Trabpause, 10 Min auslaufen.",
  watchPlan: { sport: "running", steps: SCHRITTE },
};
const AUF_TEMPO = "10 Min einlaufen, 3x8 Min bei 4:20–4:28 min/km, dazwischen 2 Min Trabpause, 10 Min auslaufen.";

// ── F-18: EINE ZIELGROESSE UMSTELLEN ────────────────────────────────────────

for (const [wie, op] of [
  ["edit", { action: "edit", detail: AUF_TEMPO }],
  ["set mit demselben Titel", { action: "set", title: "Schwelle 3x8", detail: AUF_TEMPO, sessionTyp: "schwelle", arbeitMin: 24 }],
]) {
  test(`F-18: von Puls auf Tempo umgestellt (${wie}) — nur die Beschreibung dieser Einheit ist neu`, { skip: !LOKAL }, async () => {
    const id = await konto();
    await sae(id, 1, "Lockerer Lauf");
    await sae(id, 2, "Schwelle 3x8", SCHWELLE);
    await sae(id, 4, "Kraft Ganzkörper", { sessionTyp: "kraft", durationMin: 45 });
    await sae(id, 6, "Longrun", { durationMin: 100, startTime: "09:00" });
    const vorher = await lies(id);
    const antwort = await fuehre(id, [{ date: T(2), ...op }], "Stell die Schwelle bitte auf Tempo um statt Puls");
    const nachher = await lies(id);
    assert.deepEqual(nachher.filter((w) => w.date !== T(2)), vorher.filter((w) => w.date !== T(2)), "die anderen Tage sind Zeile fuer Zeile dieselben");
    const [alt, neu] = [vorher, nachher].map((zs) => zs.find((w) => w.date === T(2)));
    assert.equal(neu.id, alt.id, "dieselbe Zeile, fortgeschrieben");
    assert.equal(neu.detail, AUF_TEMPO);
    // Die Schritte der Uhr standen auf Puls: sie entstehen aus dem neuen Text neu. Die Sportart bleibt.
    assert.deepEqual(inhalt(neu), { ...inhalt(alt), detail: AUF_TEMPO, watchPlan: { sport: "running", steps: [] } });
    assert.match(antwort, /"Schwelle 3x8" angepasst \(Beschreibung\), alles andere an der Einheit bleibt/);
    assert.deepEqual((await protokoll(id)).map((p) => p.date), [T(2)], "ein Eintrag im Protokoll, fuer genau diesen Tag");
  });
}

test("Einzelne Felder: kuerzer, andere Uhrzeit, andere Tageshaelfte — der Rest bleibt stehen", { skip: !LOKAL }, async () => {
  const id = await konto();
  await sae(id, 2, "Longrun", { durationMin: 100, startTime: "09:00", watchPlan: { sport: "running", steps: SCHRITTE } });
  const [alt] = await amTag(id, 2);
  assert.match(await fuehre(id, [{ action: "edit", date: T(2), durationMin: 80 }]), /angepasst \(Dauer\)/);
  assert.deepEqual(inhalt((await amTag(id, 2))[0]), { ...inhalt(alt), durationMin: 80, watchPlan: { sport: "running", steps: [] } });
  await fuehre(id, [{ action: "edit", date: T(2), startTime: "10:30" }]);
  const [spaeter] = await amTag(id, 2);
  assert.deepEqual([spaeter.startTime, spaeter.durationMin, spaeter.title, spaeter.id], ["10:30", 80, "Longrun", alt.id]);
  // «Auf den Abend» heisst nicht 10:30: die Uhrzeit faellt weg und wird genannt.
  assert.match(await fuehre(id, [{ action: "move", date: T(2), toSlot: "pm" }]), /ohne feste Uhrzeit \(10:30 passt nicht zur neuen Tageshälfte\)/);
  assert.deepEqual([(await amTag(id, 2))[0].slot, (await amTag(id, 2))[0].startTime], ["pm", null]);
  assert.match(await fuehre(id, [{ action: "edit", date: T(2), durationMin: 80 }]), /^Nichts geändert.*steht schon genau so da/);
});

test("Eine andere Uebung an der abgemachten Einheit: der Schutz bleibt, es kommt keine Rueckfrage", { skip: !LOKAL }, async () => {
  const id = await konto();
  await sae(id, 3, "Kraft Beine", { sessionTyp: "kraft", pinned: true, detail: "3x8 Kniebeugen, 3x10 Ausfallschritte." });
  assert.match(await fuehre(id, [{ action: "edit", date: T(3), detail: "3x8 Beinpresse, 3x10 Ausfallschritte." }]), /^Direkt im Trainingsplan geändert/);
  const [w] = await amTag(id, 3);
  assert.deepEqual([w.detail, w.pinned], ["3x8 Beinpresse, 3x10 Ausfallschritte.", true]);
});

// ── F-19: ZWEI TAGE TAUSCHEN ────────────────────────────────────────────────

for (const [wie, ops] of [
  ["swap", [{ action: "swap", date: T(2), toDate: T(4) }]],
  ["zwei Verschiebungen über Kreuz", [{ action: "move", date: T(2), toDate: T(4) }, { action: "move", date: T(4), toDate: T(2) }]],
  ["beide Tage neu getippt", [
    { action: "set", date: T(2), title: "Longrun", detail: "100 Min ruhig.", sessionTyp: "z1z2", durationMin: 100 },
    { action: "set", date: T(4), title: "Schwelle 3x8", detail: "3x8 Min Schwelle.", sessionTyp: "schwelle", arbeitMin: 24, durationMin: 60 },
  ]],
]) {
  test(`F-19: zwei Tage tauschen (${wie}) — der Inhalt beider Einheiten bleibt Wort für Wort`, { skip: !LOKAL }, async () => {
    const id = await konto();
    await sae(id, 2, "Schwelle 3x8", SCHWELLE);
    await sae(id, 4, "Longrun", { durationMin: 100, startTime: "09:00", detail: "100 Min im Grundlagenbereich, letzte 20 Min zügiger." });
    await sae(id, 5, "Lockerer Lauf");
    const [[schwelle], [lang], vorher] = [await amTag(id, 2), await amTag(id, 4), await lies(id)];
    const antwort = await fuehre(id, ops, "Kannst du die Schwelle und den Longrun tauschen?");
    const [[hier], [dort]] = [await amTag(id, 2), await amTag(id, 4)];
    assert.deepEqual([hier.id, dort.id], [lang.id, schwelle.id], antwort);
    assert.deepEqual(inhalt(hier), inhalt(lang));
    assert.deepEqual(inhalt(dort), inhalt(schwelle));
    assert.equal((await lies(id)).length, vorher.length, "keine Einheit ging verloren, keine kam dazu");
    assert.deepEqual((await lies(id)).find((w) => w.date === T(5)), vorher.find((w) => w.date === T(5)));
    assert.deepEqual([hier.pinned, dort.pinned, dort.watchStatus], [true, true, "pending_approval"], "abgemacht, und der Uhr-Termin zieht um");
    assert.match(antwort, /Getauscht: am \S+ steht jetzt "Longrun", am \S+ "Schwelle 3x8"/);
    assert.deepEqual([...new Set((await protokoll(id)).map((p) => p.art))], ["verschoben"]);
  });
}

test("«Schieb den Longrun auf Samstag», und dort steht die Schwelle: zuerst die Frage, auf seine Antwort der Tausch", { skip: !LOKAL }, async () => {
  const auf = (n) => `auf ${weekdayShortZurich(T(n))}`;
  const bitte = `Schieb den Longrun ${auf(2)}`;
  const tausch = { action: "swap", date: T(4), toDate: T(2) };
  const wege = {
    tauschen: [tausch],
    "räumen und verschieben": [{ action: "clear", date: T(2) }, { action: "move", date: T(4), toDate: T(2) }],
    "neu tippen": [{ action: "set", date: T(2), title: "Longrun", detail: "95 Min ruhig.", sessionTyp: "z1z2", durationMin: 95 }, { action: "clear", date: T(4) }],
  };
  for (const [wie, ops] of Object.entries(wege)) {
    const id = await konto();
    await sae(id, 2, "Schwelle 3x8", SCHWELLE);
    await sae(id, 4, "Longrun", { durationMin: 100 });
    const vorher = await lies(id);
    const antwort = await fuehre(id, ops, bitte);
    assert.deepEqual(await lies(id), vorher, wie);
    assert.equal(antwort.split('"Schwelle 3x8" (').length, 2, `einmal gesagt genuegt: ${antwort}`);
    assert.ok(antwort.startsWith("Nichts geändert") && antwort.includes(`"Schwelle 3x8" (${T(2)}) müsste für "Longrun" weichen und ${wie === "tauschen" ? `käme auf den ${T(4)}` : "fiele weg"}. Davon hat er nicht gesprochen.`), antwort);
    await repo.addCoachMessage(id, "user", bitte);
    await repo.addCoachMessage(id, "assistant", `Dort steht die Schwelle. Soll ich sie ${auf(4)} legen, oder fällt sie diese Woche weg?`);
    assert.match(await fuehre(id, ops, wie === "tauschen" ? `Ja, ${auf(4)}` : "Sie fällt weg"), /^Direkt im Trainingsplan geändert/);
    assert.deepEqual([(await amTag(id, 2)).map((w) => w.title), (await amTag(id, 4)).map((w) => w.title)], [["Longrun"], [wie === "tauschen" ? "Schwelle 3x8" : "Ruhetag"]], wie);
  }
  // Was er daneben verlangt hat, geht durch. Ohne seine Worte (automatische Runde, KI-App) haelt nichts auf.
  const id = await konto();
  await sae(id, 1, "Lockerer Lauf", { durationMin: 60 });
  await sae(id, 2, "Schwelle 3x8", SCHWELLE);
  await sae(id, 4, "Longrun", { durationMin: 100 });
  const beides = await fuehre(id, [{ action: "edit", date: T(1), durationMin: 40 }, tausch], `Mach den lockeren Lauf ${amTagText(1)} kürzer, 40 Minuten, und schieb den Longrun ${auf(2)}`);
  assert.match(beides, /^Direkt im Trainingsplan geändert/);
  assert.match(beides, /müsste für "Longrun" weichen/);
  assert.deepEqual([(await amTag(id, 1))[0].durationMin, (await amTag(id, 2))[0].title], [40, "Schwelle 3x8"]);
  assert.match(await fuehre(id, [tausch]), /Getauscht/);
});

test("Ein Tausch gelingt ganz oder gar nicht", { skip: !LOKAL }, async () => {
  const id = await konto();
  await sae(id, 2, "Schwelle 3x8", SCHWELLE);
  await sae(id, 4, "Longrun");
  const vorher = await lies(id);
  const [a, b] = vorher;
  const ziel = (w, date) => ({ id: w.id, vonDate: w.date, date, slot: "ganztags", vereinbart: true });
  // Die zweite Zeile wurde inzwischen verschoben: der ganze Tausch faellt aus, auch die erste Haelfte.
  await assert.rejects(repo.tauschePlannedWorkouts(id, [ziel(a, T(4)), { ...ziel(b, T(2)), vonDate: T(5) }]));
  assert.deepEqual(await lies(id), vorher);
});

test("Morgen und Abend tauschen, und ein fester Termin bleibt, wo er ist", { skip: !LOKAL }, async () => {
  const id = await konto();
  await sae(id, 2, "Lauf", { slot: "am", startTime: "06:30" });
  await sae(id, 2, "Mobility", { slot: "pm", startTime: "18:00", durationMin: 20 });
  await fuehre(id, [{ action: "swap", date: T(2), toDate: T(2) }]);
  assert.deepEqual((await amTag(id, 2)).map((w) => [w.slot, w.startTime, w.title]), [["am", "06:30", "Mobility"], ["pm", "18:00", "Lauf"]]);
  await sae(id, 5, "Fussballtraining", { sessionTyp: "fix", startTime: "19:30" });
  await sae(id, 6, "Longrun");
  assert.match(await fuehre(id, [{ action: "swap", date: T(5), toDate: T(6) }]), /^Nichts geändert.*"Fussballtraining".*fester Termin und bleibt/);
  assert.deepEqual([(await amTag(id, 5))[0].title, (await amTag(id, 6))[0].title], ["Fussballtraining", "Longrun"]);
});

// ── NICHTS FAELLT STILL WEG ─────────────────────────────────────────────────

test("Verschieben auf den Tag des Vereinstrainings: beide stehen danach da", { skip: !LOKAL }, async () => {
  const id = await konto();
  await sae(id, 2, "Longrun");
  await sae(id, 4, "Fussballtraining", { sessionTyp: "fix", startTime: "19:30", durationMin: 90 });
  const antwort = await fuehre(id, [{ action: "move", date: T(2), toDate: T(4) }]);
  assert.deepEqual((await amTag(id, 4)).map((w) => [w.slot, w.title, w.startTime]), [["am", "Longrun", null], ["pm", "Fussballtraining", "19:30"]], antwort);
  assert.match(antwort, /"Fussballtraining" am Abend bleibt am selben Tag/);
});

test("«Am Abend noch Kraft dazu»: der Lauf des Tages bleibt, bis er sagt, dass er weg soll", { skip: !LOKAL }, async () => {
  const id = await konto();
  await sae(id, 3, "Lockerer Lauf", { durationMin: 40 });
  const kraft = { action: "set", date: T(3), slot: "pm", title: "Kraft Oberkörper", detail: "4x8 Bankdrücken.", sessionTyp: "kraft", durationMin: 40 };
  const nein = await fuehre(id, [kraft]);
  assert.match(nein, /^Nichts geändert.*dort steht schon "Lockerer Lauf".*'move' und toSlot am, danach 'set' mit slot pm/);
  assert.deepEqual((await amTag(id, 3)).map((w) => w.title), ["Lockerer Lauf"]);
  // Genau die Aufrufe, die das Ergebnis nennt.
  const ja = await fuehre(id, [{ action: "move", date: T(3), toSlot: "am" }, kraft]);
  assert.deepEqual((await amTag(id, 3)).map((w) => [w.slot, w.title]), [["am", "Lockerer Lauf"], ["pm", "Kraft Oberkörper"]], ja);
});

test("Kein Platz am neuen Tag: die Einheit bleibt, auch wenn derselbe Aufruf ihren Tag neu belegt", { skip: !LOKAL }, async () => {
  const id = await konto();
  await sae(id, 2, "Longrun", { durationMin: 100 });
  await sae(id, 4, "Rad locker");
  const antwort = await fuehre(id, [
    { action: "set", date: T(2), title: "Mobility", detail: "20 Min Hüfte und Rücken.", sessionTyp: "z1z2", durationMin: 20 },
    { action: "move", date: T(2), toDate: T(4) },
  ]);
  assert.deepEqual([(await amTag(id, 2))[0].title, (await amTag(id, 4))[0].title], ["Longrun", "Rad locker"], antwort);
  assert.match(antwort, /^Nichts geändert/);
  assert.match(antwort, /"Longrun" sollte von diesem Tag weg, hat aber keinen neuen Platz und bleibt stehen/);
});

test("Raeumen und in denselben Tag schieben: der eben geraeumte Tag haelt nichts auf", { skip: !LOKAL }, async () => {
  const id = await konto();
  await sae(id, 2, "Longrun");
  await sae(id, 4, "Rad locker");
  await fuehre(id, [{ action: "move", date: T(2), toDate: T(4) }, { action: "clear", date: T(4) }], "Streich das Rad am anderen Tag und leg den Longrun dorthin");
  assert.deepEqual([(await amTag(id, 2))[0].title, (await amTag(id, 4)).map((w) => w.title)], ["Ruhetag", ["Longrun"]]);
  // Hat er den Tag frueher frei bekommen, bleibt er frei: abgesagt heisst abgesagt.
  await sae(id, 6, "Lockerer Lauf");
  await sae(id, 5, "Schwimmen");
  await fuehre(id, [{ action: "clear", date: T(5) }]);
  assert.match(await fuehre(id, [{ action: "move", date: T(6), toDate: T(5) }]), /^Nichts geändert.*als Ruhetag vereinbart.*unpin/);
});

test("Ausgefallen, dann verschoben oder ersetzt: die Einheit steht wieder offen da", { skip: !LOKAL }, async () => {
  const id = await konto();
  const weg = { outcome: "ausgefallen", outcomeNote: "keine Zeit" };
  const offen = async (n) => (await amTag(id, n)).map((w) => [w.title, w.outcome, w.outcomeNote]);
  await sae(id, 0, "Lockerer Lauf", weg);
  await fuehre(id, [{ action: "move", date: HEUTE, toDate: T(1) }]);
  assert.deepEqual(await offen(1), [["Lockerer Lauf", null, null]]);
  // Am Abend geht es doch noch: eine andere Einheit, dann dieselbe noch einmal.
  for (const [n, title] of [[3, "Mobility"], [4, "Schwimmen"]]) {
    await sae(id, n, "Schwimmen", weg);
    await fuehre(id, [{ action: "set", date: T(n), title, detail: "30 Min ruhig.", sessionTyp: "z1z2", durationMin: 30 }]);
    assert.deepEqual(await offen(n), [[title, null, null]]);
  }
  // Wer an einer erledigten Einheit nur Worte aendert, verliert die Rueckmeldung nicht.
  await sae(id, 5, "Rad locker", { outcome: "erledigt", outcomeNote: "lief gut" });
  await fuehre(id, [{ action: "edit", date: T(5), title: "Rad locker, flach" }]);
  assert.deepEqual(await offen(5), [["Rad locker, flach", "erledigt", "lief gut"]]);
});

// ── FOLGEN AN ANDEREN TAGEN ─────────────────────────────────────────────────

test("Eine feste Regel trifft den Nachbartag: dort aendert der Code nichts, der Coach fragt", { skip: !LOKAL }, async () => {
  const regel = { id: "kraft-tagDanach-fussball", art: "paar", einheit: "kraft", lage: "tagDanach", bezug: "fussball", gesetztAm: HEUTE };
  const id = await konto({ trainingSkeleton: { eintraege: [], quelle: "chat", bestaetigtAm: null, festeRegeln: [regel] } });
  await sae(id, 4, "Kraft Beine", { sessionTyp: "kraft", durationMin: 45 });
  const antwort = await fuehre(id, [{ action: "set", date: T(3), title: "Fussballspiel", detail: "Match 90 Min.", sessionTyp: "fix", durationMin: 90 }]);
  assert.equal((await amTag(id, 3))[0].title, "Fussballspiel", antwort);
  assert.equal((await amTag(id, 4))[0].title, "Kraft Beine", "der Tag danach war nicht gefragt");
  assert.match(antwort, /gegen eine feste Regel des Athleten/);
  assert.match(antwort, /an einem ANDEREN Tag, aendere dort nichts: nenn sie ihm mit dem Grund und warte auf sein Ja/);
});

test("«Verschieb sie jede Woche»: gespeichert ist nur dieses Datum, und das Ergebnis sagt es", { skip: !LOKAL }, async () => {
  const id = await konto();
  await sae(id, 2, "Kraft", { sessionTyp: "kraft" });
  const antwort = await fuehre(id, [{ action: "move", date: T(2), toDate: T(3), jedeWoche: true }]);
  assert.match(antwort, /speichert keine Wiederholung/);
});

// ── NUR, WONACH ER GEFRAGT HAT ──────────────────────────────────────────────

const LOCKER = (n) => ({ action: "set", date: T(n), title: "Lockerer Lauf", detail: "40 Min ruhig.", sessionTyp: "z1z2", durationMin: 40 });

test("F-18: aendert das Modell nebenbei einen Tag, den er nicht genannt hat, bleibt der stehen", { skip: !LOKAL }, async () => {
  const id = await konto();
  await sae(id, 2, "Schwelle 3x8", SCHWELLE);
  await sae(id, 4, "Schwimmen Technik");
  const text = `Stell die Schwelle ${amTagText(2)} bitte auf Tempo um`;
  const nebenbei = { action: "set", date: T(4), title: "Ruhetag", detail: "Erholung.", sessionTyp: "ruhe", durationMin: 0 };
  const antwort = await fuehre(id, [{ action: "edit", date: T(2), detail: AUF_TEMPO }, nebenbei], text);
  assert.equal((await amTag(id, 2))[0].detail, AUF_TEMPO, antwort);
  assert.deepEqual((await amTag(id, 4)).map((w) => w.title), ["Schwimmen Technik"]);
  assert.match(antwort, /"Schwimmen Technik"\): danach hat er nicht gefragt\. Ist es eine Folge seiner Bitte, nenn ihm die Änderung mit dem Grund und warte auf sein Ja/);
  // Der Coach hat es genannt, er sagt Ja: jetzt geht es.
  await repo.addCoachMessage(id, "user", text);
  await repo.addCoachMessage(id, "assistant", `Erledigt. Damit die Belastung passt, würde ich ${amTagText(4)} das Schwimmen streichen. Einverstanden?`);
  await fuehre(id, [nebenbei], "Ja, mach das");
  assert.deepEqual((await amTag(id, 4)).map((w) => w.title), ["Ruhetag"]);
});

test("«Ändere noch nichts»: das Werkzeug schreibt nichts, eine Rückmeldung zu gestern geht trotzdem", { skip: !LOKAL }, async () => {
  const id = await konto();
  await sae(id, -1, "Lockerer Lauf");
  await sae(id, 2, "Schwelle 3x8", SCHWELLE);
  const vorher = await lies(id);
  const text = "Ändere noch nichts, sag mir zuerst, was du anpassen würdest. Gestern bin ich gelaufen.";
  const antwort = await fuehre(id, [LOCKER(2), { action: "clear", date: T(3) }], text);
  assert.match(antwort, /^Nichts geändert.*Er hat gesagt, dass du noch nichts änderst/);
  assert.deepEqual(await lies(id), vorher);
  assert.match(await fuehre(id, [{ action: "mark", date: T(-1), outcome: "erledigt" }], text), /als "erledigt" festgehalten/);
});

test("«Warum habe ich keine langen Läufe?» ist eine Frage: zuerst die Antwort, eingetragen wird erst auf sein Ja (R-152)", { skip: !LOKAL }, async () => {
  const id = await konto();
  await sae(id, -1, "Lockerer Lauf");
  const lang = { action: "set", date: T(3), title: "Langer Lauf", detail: "80 Min ruhig.", sessionTyp: "z1z2", durationMin: 80 };
  const frage = "Warum habe ich keine langen Läufe?";
  const antwort = await fuehre(id, [lang], frage);
  assert.match(antwort, /^Nichts geändert.*Er hat gefragt, nicht verlangt\. Beantworte zuerst seine Frage/);
  assert.deepEqual(await amTag(id, 3), []);
  assert.match(await fuehre(id, [{ action: "mark", date: T(-1), outcome: "erledigt" }], frage), /als "erledigt" festgehalten/, "eine Rückmeldung ist keine Planänderung");
  await repo.addCoachMessage(id, "user", frage);
  await repo.addCoachMessage(id, "assistant", `Bisher fehlte die Grundlage dafür. Ich könnte ${amTagText(3)} einen langen Lauf eintragen. Soll ich?`);
  assert.match(await fuehre(id, [lang], "Ja gerne"), /^Direkt im Trainingsplan geändert/);
  assert.deepEqual((await amTag(id, 3)).map((w) => w.title), ["Langer Lauf"]);
});

test("Der eigene Umbau im Gespräch: der Coach nennt ihn und wartet, von sich aus schreibt er ihn nicht", { skip: !LOKAL }, async () => {
  const id = await konto();
  await sae(id, 2, "Schwelle 3x8", SCHWELLE);
  const op = { ...LOCKER(2), vereinbart: false };
  assert.match(await fuehre(id, [op], "Schlecht geschlafen."), /^Nichts geändert.*vereinbart=false heisst, dass er es nicht verlangt hat/);
  assert.equal((await amTag(id, 2))[0].title, "Schwelle 3x8");
  // Spricht er von der Einheit, ist es die Antwort darauf. Automatische Runden kennen seine Worte nicht und haben ihre eigene Grenze.
  assert.match(await fuehre(id, [op], "Ich glaube, die Schwelle ist mir zu viel"), /^Direkt im Trainingsplan geändert/);
  assert.match(await fuehre(id, [{ ...LOCKER(3), vereinbart: false }]), /^Direkt im Trainingsplan geändert/);
});

test("Ein Neuaufbau des ganzen Plans ist nicht die Antwort auf eine Bitte zu einer Einheit", { skip: !LOKAL }, async () => {
  const { dispatchCoachTool } = await import("../lib/coachTools.ts");
  const { neuaufbauZuViel } = await import("../lib/umfangPruefung.ts");
  const id = await konto();
  const ruf = (text) => dispatchCoachTool(id, { type: "tool_use", id: "t1", name: "update_training_plan", input: { instruction: "Der Athlet will die Schwelle nach Tempo." } }, text);
  assert.match(await ruf("Mach mir die Schwelle am Donnerstag nach Tempo"), /^Abgelehnt, es wurde nichts geändert: er spricht von einzelnen Tagen oder Einheiten.*edit_planned_workouts/);
  assert.match(await ruf("Den Plan noch nicht ändern bitte"), /^Abgelehnt, es wurde nichts geändert\. Er hat gesagt, dass du noch nichts änderst/);
  assert.match(await ruf("Warum habe ich so viele harte Einheiten?"), /^Abgelehnt, es wurde nichts geändert\. Er hat gefragt, nicht verlangt/);
  assert.deepEqual(await repo.getMemoryEntries(id), [], "auch das Gedaechtnis merkt sich den abgelehnten Auftrag nicht");
  for (const text of ["Bau mir den Plan bitte ganz neu", "Ich bin zwei Wochen in den Ferien ohne Rad", "Aktualisiere den Plan", undefined]) {
    assert.equal(await neuaufbauZuViel(id, text), null, String(text));
  }
});

// ── ZWEIMAL LESEN AENDERT NICHTS ────────────────────────────────────────────

test("Zwischen zwei Lesevorgaengen aendert sich keine Einheit, und Lesen schreibt nichts ins Protokoll", { skip: !LOKAL }, async () => {
  const id = await konto();
  await sae(id, 0, "Lockerer Lauf");
  await sae(id, 2, "Schwelle 3x8", SCHWELLE);
  await sae(id, 5, "Longrun", { durationMin: 100 });
  const vorher = await lies(id);
  const profil = await repo.getAthleteProfile(id);
  const sicht = async () => (await plan.ladePlanSicht(id, profil)).tage;
  assert.deepEqual(await sicht(), await sicht());
  assert.deepEqual((await lies(id)).filter((w) => vorher.some((v) => v.id === w.id)), vorher);
  assert.deepEqual((await protokoll(id)).filter((p) => vorher.some((v) => v.date === p.date)), []);
});
