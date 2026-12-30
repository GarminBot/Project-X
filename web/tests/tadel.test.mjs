// Kein Tadel, wo er dem Plan gefolgt ist oder niemand es messen kann (R-149, R-150; F-20, F-21).
//
// Bis zum 24.12.2026 stand die Regel nur im Auftrag an das Modell. Jetzt rechnet der Code, woran
// gemessen wird (lib/massstab.ts, lib/auswertung.ts), und prueft den fertigen Text
// (lib/engines/tadel.ts). Dazu ein Fehler, der dabei auffiel: eine Einheit von gestern, die erst heute
// ankam, galt als «nicht im Plan», weil der Plan im Kontext heute beginnt.
//
// Alle Saetze und Werte erfunden.
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

process.env.APP_URL = "https://sniixx.com";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:tadel";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

const { tadelt, urteiltKadenz, pruefeTadel } = await import("../lib/engines/tadel.ts");
const { massstab } = await import("../lib/massstab.ts");
const { letzteAuswertungen, auswertungsZeilen, gemeinsameLage } = await import("../lib/auswertung.ts");
const { todayIsoIn, todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");

// Vor dem ersten Test: ein `after` der obersten Ebene laeuft sonst schon, waehrend die Datei noch auf einen
// Import wartet — dann ist der Netz-Ersatz weg und der Aufruf geht ins echte Netz.
const konten = [];
let db, schema, eq, and;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  schema = await import("../db/schema.ts");
  ({ eq, and } = await import("drizzle-orm"));
}
const echtesFetch = globalThis.fetch;
const anfragen = [];
const gesendet = [];
/** Was das Modell schreibt; je Aufruf der naechste Eintrag, der letzte bleibt. */
let entwuerfe = [];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    const roh = String(init?.body ?? "{}");
    const text = roh.includes("Schreib ihm jetzt die Morgennachricht") || roh.includes("Wie hat es sich") || roh.includes("abgeschlossene") || roh.includes("trainiert");
    const content = text ? entwuerfe[Math.min(anfragen.length, entwuerfe.length - 1)] : "{}";
    if (text) anfragen.push(roh);
    return json({ model: JSON.parse(roh).model, provider: "TestProvider", choices: [{ message: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 20 } });
  }
  if (u.startsWith("https://api.telegram.org/")) {
    if (u.endsWith("sendMessage")) gesendet.push(JSON.parse(init?.body ?? "{}").text ?? "");
    return json({ ok: true, result: { message_id: 1 } });
  }
  return json({ error: "im Test gesperrt" }, 503);
};
beforeEach(() => {
  anfragen.length = 0;
  gesendet.length = 0;
});
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(schema.users).where(eq(schema.users.id, id));
});

// ── DIE SAETZE ──────────────────────────────────────────────────────────────

test("Ein Tadel: zu hart, zu schnell, ueber der Grenze, nicht mehr locker", () => {
  for (const s of [
    "Das war zu schnell für einen lockeren Tag.",
    "Du bist die letzten Kilometer zu hart gelaufen.",
    "Dein Puls war **zu hoch** für diese Einheit.",
    "Mit 148 bpm lagst du klar über dem Deckel.",
    "Das war kein lockerer Lauf mehr.",
    "Du warst schneller als geplant unterwegs.",
    "Der Start war zu forsch, danach hast du dich gefangen.",
    "Mit 212 Watt bist du deutlich über deinem Band gefahren.",
  ]) assert.equal(tadelt(s), true, s);
});

test("Kein Tadel: Frage, Bedingung, Verneintes, anderes Thema, der Plan war schuld", () => {
  for (const s of [
    "War dir das Tempo zu hoch?",
    "Wenn der Puls über den Deckel steigt, geh ein Stück.",
    "Lass dich morgen nicht verleiten, sonst wird es zu schnell.",
    "Du warst nicht zu schnell, genau so war es gedacht.",
    "Dein Ruhepuls liegt heute über dem Schnitt.",
    "Deine HRV lag über deinem Band, du bist gut erholt.",
    "Dein Puls lag kurz über dem Deckel, alles im Rahmen.",
    "Zieh dir morgen eine Jacke drüber.",
    "Das Protein lag gestern über der Vorgabe.",
    "Tempo und Pulsgrenze passten nicht zusammen, das lag am Plan.",
    "Der Puls lag über dem Kontrollwert, das ist bei Hitze normal.",
    "Die Einheit war kein zu schnelles Lockeres, sondern dein zweiter Reiz der Woche.",
    "Morgen bleibst du unter dem Deckel.",
  ]) assert.equal(tadelt(s), false, s);
});

test("Ein Urteil zur Kadenz ist Lob wie Kritik; Ansage, Frage und «nicht aufgezeichnet» sind keines", () => {
  for (const s of ["Deine Kadenz war zu tief.", "Die Schrittfrequenz passt genau.", "Mit 168 Schritten pro Minute lagst du etwas darunter.", "92 U/min im Schnitt, die Trittfrequenz hast du sauber gehalten."]) assert.equal(urteiltKadenz(s), true, s);
  for (const s of ["Morgen achtest du auf die Kadenz.", "Wie war die Kadenz für dich?", "Deine Kadenz ist nicht aufgezeichnet, dazu kann ich nichts sagen.", "Die Kadenz-Blöcke waren kurz genug.", "Der Lauf war stark."]) assert.equal(urteiltKadenz(s), false, s);
});

test("Gestrichen wird nur, was die Lage nicht traegt", () => {
  const text = "Guter Lauf, 50 Minuten. Du warst aber zu schnell. Deine Kadenz war zu tief. Wie fühlen sich die Beine an?";
  assert.equal(pruefeTadel(text, { keinTadel: null, kadenzFehlt: false }), null);
  assert.deepEqual(pruefeTadel(text, { keinTadel: "er hat die Vorgabe eingehalten.", kadenzFehlt: false }).map((b) => b.satz), ["Du warst aber zu schnell."]);
  assert.deepEqual(pruefeTadel(text, { keinTadel: null, kadenzFehlt: true }).map((b) => b.satz), ["Deine Kadenz war zu tief."]);
  assert.equal(pruefeTadel("Guter Lauf, 50 Minuten.", { keinTadel: "er hat die Vorgabe eingehalten.", kadenzFehlt: true }), null);
});

// ── DIE LAGE ────────────────────────────────────────────────────────────────

const LAUF = { title: "Lockerer Dauerlauf", sessionTyp: "z1z2", detail: "50 Min bei 5:20-5:50/km, Puls unter 135 bpm (zur Kontrolle)." };
const G = { durationMin: 50, distanceKm: 9, avgHr: 148, avgPaceMinPerKm: 5.55, hoehenmeter: 30 };

test("Wann ein Tadel falsch waere — und wann nicht", () => {
  const kein = (plan, g, o) => massstab(plan, { ...G, ...g }, o).keinTadel != null;
  assert.equal(kein(LAUF), true, "F-20: das Tempo fuehrt und ist gehalten");
  assert.equal(kein(LAUF, { avgPaceMinPerKm: 6.2 }), true, "ruhiger");
  assert.equal(kein(LAUF, { avgPaceMinPerKm: 4.7 }), false, "deutlich schneller als vorgegeben: ein sachliches Urteil ist erlaubt");
  assert.equal(kein(LAUF, { avgPaceMinPerKm: 4.7 }, { zweifel: "drei Einheiten widersprechen ihr" }), true, "die Schwelle ist in Klaerung (R-126)");
  assert.equal(kein(LAUF, { avgPaceMinPerKm: 4.7, hoehenmeter: 400 }), true, "huegelig");
  assert.equal(kein({ ...LAUF, detail: "50 Min, Puls unter 135 bpm." }, { avgHr: null }), true, "die fuehrende Groesse fehlt");
  assert.equal(kein({ ...LAUF, detail: "50 Min ganz locker." }, { avgHr: 160 }), false, "ohne Zahl im Plan sagt die Rechnung nichts");
  assert.equal(kein({ ...LAUF, sessionTyp: "schwelle" }), false, "Intervalle: an den Runden, nicht am Schnitt");
  assert.equal(kein(null), false, "nicht im Plan");
  assert.equal(kein(null, {}, { zweifel: "drei Einheiten widersprechen ihr" }), true, "auch ungeplant kein «zu hart» an einer unsicheren Schwelle");
  assert.deepEqual([massstab(LAUF, G).kadenzFehlt, massstab(LAUF, { ...G, kadenz: 172 }).kadenzFehlt], [true, false]);
  // Den hohen Puls erklaert der Plan nur, wenn er das Tempo gehalten hat — nicht, wenn er schneller war.
  const planSchuld = (g) => /passten nicht zusammen, das lag am Plan/.test(massstab(LAUF, { ...G, ...g }).fakten.join(" "));
  assert.deepEqual([planSchuld({}), planSchuld({ avgPaceMinPerKm: 4.7, avgHr: 162 })], [true, false]);
});

const e = (id, date, mehr = {}) => ({ id, date, title: "Lauf", type: "running", durationMin: 50, distanceKm: 9, avgHr: 148, avgPaceMinPerKm: 5.55, startedAt: `${date} 18:00:00`, ...mehr });

test("Gestern und heute, jede Einheit gegen ihre eigene Planzeile", () => {
  const [HEUTE, GESTERN] = ["2026-12-16", "2026-12-15"];
  const soll = (date, mehr = {}) => ({ date, day: "X", slot: "ganztags", status: "geplant", durationMin: 50, ...LAUF, ...mehr });
  const p = { heute: HEUTE, schwellen: null, regeln: [], plan: [soll(HEUTE)], adherence: [{}, { einheit: soll(GESTERN) }] };
  const liste = letzteAuswertungen({ ...p, einheiten: [e("a", GESTERN), e("b", HEUTE, { avgPaceMinPerKm: 4.6 }), e("c", "2026-12-13")] });
  assert.deepEqual(liste.map((a) => [a.date, a.titel, a.geplant, a.massstab.keinTadel != null]), [
    [GESTERN, "Lockerer Dauerlauf", true, true],
    [HEUTE, "Lockerer Dauerlauf", true, false],
  ]);
  assert.match(auswertungsZeilen(liste)[0], /^- 2026-12-15 "Lockerer Dauerlauf": .*EINGEHALTEN/);
  assert.equal(gemeinsameLage(liste).keinTadel, null, "der Tadel fuer heute waere richtig: er bleibt erlaubt");
  assert.ok(gemeinsameLage(liste.slice(0, 1)).keinTadel);
  assert.deepEqual(gemeinsameLage([]), { keinTadel: null, kadenzFehlt: false });
});

test("Seine feste Regel gilt vor der Zahl im Plan: «lockere Läufe nur nach Puls»", () => {
  const p = { heute: "2026-12-16", schwellen: null, adherence: null, plan: [{ date: "2026-12-16", slot: "ganztags", durationMin: 50, ...LAUF, detail: "50 Min bei 5:20-5:50/km, Puls unter 150 bpm." }], einheiten: [e("a", "2026-12-16", { avgPaceMinPerKm: 4.7 })] };
  assert.equal(letzteAuswertungen({ ...p, regeln: [] })[0].massstab.keinTadel, null, "am Tempo gemessen: schneller als vorgegeben");
  const [nachPuls] = letzteAuswertungen({ ...p, regeln: [{ id: "x", art: "vorgabe", einheit: "lauf", nur: "locker", fuehrt: "puls" }] });
  assert.ok(nachPuls.massstab.keinTadel);
  assert.match(nachPuls.massstab.fakten.join(" "), /nur nach Puls, so hat er es festgelegt.*EINGEHALTEN/);
});

test("Am Doppeltag wird die Abendeinheit nicht an der Morgeneinheit gemessen", () => {
  const plan = [
    { date: "2026-12-16", slot: "am", title: "Schwellenlauf", sessionTyp: "schwelle", detail: "3x8 Min bei 4:20/km", durationMin: 60 },
    { date: "2026-12-16", slot: "pm", ...LAUF, durationMin: 50 },
  ];
  const [abends] = letzteAuswertungen({ heute: "2026-12-16", schwellen: null, regeln: [], adherence: null, plan, einheiten: [e("a", "2026-12-16")] });
  assert.equal(abends.titel, "Lockerer Dauerlauf");
  assert.ok(abends.massstab.keinTadel);
});

// ── DER GANZE WEG, MIT EINEM ERSATZ FUER DAS MODELL ─────────────────────────

const CHAT = 8_100_000_000 + Math.floor(Math.random() * 800_000_000);
async function konto(profil = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(schema.users).values({ id, email: `tadel-${id}@test.invalid`, name: "Lea Test" });
  await db.insert(schema.athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", birthYear: 1990, coachIntroCompleted: true, ...profil });
  await db.insert(schema.connections).values({ userId: id, provider: "telegram", externalId: String(CHAT + konten.length) });
  return id;
}
const geplant = (userId, date, mehr = {}) =>
  db.insert(schema.plannedWorkouts).values({ userId, date, day: weekdayShortZurich(date), slot: "ganztags", durationMin: 50, herkunft: "coach", watchEligible: false, ...LAUF, ...mehr });
// Mit Aufzeichnung: ohne sie wartet die Rueckmeldung (wartetAufAufzeichnung, lib/sync.ts).
const gelaufen = (userId, date, mehr = {}) =>
  db.insert(schema.activities).values({
    userId, date, startedAt: `${date} 07:00:00`, source: "Garmin", externalId: `t-${randomUUID()}`, type: "running", title: "Lauf",
    distanceKm: 9, durationMin: 50, avgHr: 148, avgPaceMinPerKm: 5.55, elevationGainM: 30, garminDetailAt: new Date(), ...mehr,
  });
const HEUTE = todayIsoZurich();
const GESTERN = shiftIsoDate(HEUTE, -1);
const letzte = async (id) => (await db.select().from(schema.coachMessages).where(and(eq(schema.coachMessages.userId, id), eq(schema.coachMessages.role, "assistant"))))[0]?.content ?? "";
const nachTraining = async (id) => (await import("../lib/sync.ts")).sendPostWorkoutFeedback(id);

test("F-20: Tempo gehalten, Puls ueber dem Kontrollwert — das Modell bekommt einen zweiten Anlauf", { skip: !LOKAL }, async () => {
  const id = await konto();
  await geplant(id, HEUTE);
  await gelaufen(id, HEUTE);
  entwuerfe = ["Die 50 Minuten sind drin, aber mit 148 bpm lagst du über dem Deckel. Das war zu hart.", "Die 50 Minuten sind drin, das Tempo hat gestimmt. Wie hat es sich angefühlt?"];
  await nachTraining(id);
  assert.equal(anfragen.length, 2);
  assert.match(anfragen[0], /Es führt Tempo: .*EINGEHALTEN/);
  assert.match(anfragen[1], /Kein Wort davon, dass er zu hart, zu schnell oder über einer Grenze war/);
  const text = await letzte(id);
  assert.match(text, /das Tempo hat gestimmt/);
  assert.doesNotMatch(text, /zu hart|über dem Deckel/);
});

test("F-20: beharrt das Modell darauf, streicht der Code den Satz", { skip: !LOKAL }, async () => {
  const id = await konto();
  await geplant(id, HEUTE);
  await gelaufen(id, HEUTE);
  entwuerfe = ["Die 50 Minuten sind drin. Das war zu hart. Wie hat es sich angefühlt?"];
  await nachTraining(id);
  const text = await letzte(id);
  assert.match(text, /Die 50 Minuten sind drin\./);
  assert.doesNotMatch(text, /zu hart/);
});

test("R-130: führt der Puls, trägt nur ein geprüfter Puls das Urteil «zu hart»", { skip: !LOKAL }, async () => {
  for (const [garminDetail, bleibt] of [[null, false], [{ sensoren: ["Handgelenk"] }, false], [{ sensoren: ["Pulssensor"] }, true]]) {
    const id = await konto();
    await geplant(id, HEUTE, { detail: "50 Min, Puls unter 135 bpm." });
    await gelaufen(id, HEUTE, { garminDetail });
    anfragen.length = 0;
    entwuerfe = ["Die 50 Minuten sind drin. Mit 148 bpm war das zu hart. Wie hat es sich angefühlt?"];
    await nachTraining(id);
    assert.equal(/zu hart/.test(await letzte(id)), bleibt, JSON.stringify(garminDetail));
  }
});

test("War er wirklich deutlich schneller als vorgegeben, bleibt der sachliche Satz stehen", { skip: !LOKAL }, async () => {
  const id = await konto();
  await geplant(id, HEUTE);
  await gelaufen(id, HEUTE, { distanceKm: 10.9, avgPaceMinPerKm: 4.6 });
  entwuerfe = ["Die 50 Minuten sind drin, mit 4:36/km warst du schneller als geplant. Wie hat es sich angefühlt?"];
  await nachTraining(id);
  assert.equal(anfragen.length, 1);
  assert.match(await letzte(id), /schneller als geplant/);
});

test("F-21: Kadenz vorgegeben, aber nicht aufgezeichnet — kein Urteil dazu; mit Daten ist es erlaubt", { skip: !LOKAL }, async () => {
  for (const [garminDetail, bleibt] of [[null, false], [{ trittfrequenz: 164 }, true]]) {
    const id = await konto();
    await geplant(id, HEUTE, { detail: "50 Min locker, Kadenz 170-180 Schritte/min." });
    await gelaufen(id, HEUTE, { garminDetail });
    anfragen.length = 0;
    entwuerfe = ["Die 50 Minuten sind drin. Deine Kadenz war etwas zu tief. Wie hat es sich angefühlt?"];
    await nachTraining(id);
    assert.equal(/Kadenz war etwas zu tief/.test(await letzte(id)), bleibt);
    assert.equal(/Kadenz: vorgegeben, aber nicht aufgezeichnet/.test(anfragen[0]), !bleibt);
  }
});

test("Eine Einheit von gestern, die erst heute ankommt, findet ihre Planzeile", { skip: !LOKAL }, async () => {
  const id = await konto();
  await geplant(id, GESTERN);
  await geplant(id, HEUTE, { title: "Kraft", sessionTyp: "kraft", detail: "Ganzkörper, 40 Min." });
  await gelaufen(id, GESTERN);
  entwuerfe = ["Der Lauf von gestern ist da. Das war zu schnell. Wie hat es sich angefühlt?"];
  await nachTraining(id);
  assert.ok(anfragen.length > 0, "keine Nachricht zur Einheit von gestern");
  assert.match(anfragen[0], /Lockerer Dauerlauf/);
  assert.doesNotMatch(anfragen[0], /(?:lag|stand) (?:kein Eintrag|nichts) im (?:Trainingsplan|Plan)/);
  assert.match(anfragen[0], /EINGEHALTEN/);
  assert.doesNotMatch(await letzte(id), /zu schnell/);
});

test("Morgengruss: derselbe Massstab im Kontext, und kein Tadel fuer den gehaltenen Lauf von gestern", { skip: !LOKAL }, async () => {
  let versatz = (((9 - new Date().getUTCHours()) % 24) + 24) % 24;
  if (versatz > 14) versatz -= 24;
  const zone = versatz === 0 ? "Etc/GMT" : `Etc/GMT${versatz > 0 ? "-" : "+"}${Math.abs(versatz)}`;
  const id = await konto({ timezone: zone, morningBriefingTime: "07:00", morningBriefingEnabled: true, lastBackgroundCheckAt: new Date() });
  const heute = todayIsoIn(zone);
  await db.insert(schema.healthMetrics).values(Array.from({ length: 20 }, (_, i) => ({
    userId: id, date: shiftIsoDate(heute, -i), source: "Garmin", sleepHours: 7.8, sleepStatus: "enhanced_confirmed_final",
    sleepEndAt: new Date(Date.now() - i * 86_400_000 - 2 * 3_600_000), restingHr: 48, restingHrMethod: "device", hrv: 70,
  })));
  await geplant(id, GESTERN);
  await geplant(id, HEUTE);
  await gelaufen(id, GESTERN, { coachNote: "gut" });
  entwuerfe = ["Guten Morgen Lea. Gestern warst du zu schnell. Heute stehen 50 Minuten locker an."];
  const { runDueProactiveWork } = await import("../lib/proactive.ts");
  await runDueProactiveWork(id);
  const morgen = anfragen.find((a) => a.includes("Schreib ihm jetzt die Morgennachricht"));
  assert.ok(morgen, "kein Morgengruss");
  assert.match(morgen, new RegExp(`Woran gestern und heute gemessen wird[^\\n]*?${GESTERN} \\\\?"Lockerer Dauerlauf`.replaceAll("\\\\?", "\\\\*")));
  const text = await letzte(id);
  assert.match(text, /50 Minuten locker/);
  assert.doesNotMatch(text, /zu schnell/);
});
