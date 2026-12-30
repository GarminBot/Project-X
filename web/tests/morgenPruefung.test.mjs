// Passt eine Angabe vom Morgen nicht zum Rest, fragt die App einmal nach; bis dahin zaehlt sie nicht (R-130).
//
// Der Anlass ist eine Messung vom 25.12.2026: alle 13 Angaben «Motivation 1» standen neben lauter tiefen,
// also guten Werten. Wer dort danebengriff, loeste mit zwei solchen Tagen ein Warnzeichen aus. Und eine
// alte Stress-Angabe drueckte das Pensum noch Wochen spaeter.
//
// Alle Werte erfunden. Netz und Modell sind abgefangen.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

process.env.APP_URL = "https://sniixx.com";
process.env.TELEGRAM_BOT_TOKEN = "123:morgenpruefung";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");

const P = await import("../lib/morgenPruefung.ts");
const { MORGEN_KARTE, morgenStand, morgenZusammenfassung, selbstangaben, morgenCheckZeile } = await import("../lib/morgenCheck.ts");
const { detectOverload, nachtGegenNorm, urteileUeberlastung } = await import("../lib/overload.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
const T = await import("../lib/telegramTasten.ts");
const { leseWhatsAppTipp, nachfrageSchritt } = await import("../lib/whatsappFassung.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, connections, healthMetrics, activities } = await import("../db/schema.ts");
const { and, eq } = await import("drizzle-orm");
const { speichereMorgenItem, ladeMorgenStand } = await import("../lib/morgenKarteSpeichern.ts");
const { executeHealthLogTool } = await import("../lib/healthLogTool.ts");
const { getHealthMetrics } = await import("../lib/repo.ts");
const { handleTelegramUpdate } = await import("../lib/telegram.ts");
const { gesundheitText } = await import("../lib/mcp/lesen.ts");

const echtesFetch = globalThis.fetch;
let aufrufe = [];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith("https://api.telegram.org/")) {
    aufrufe.push({ methode: u.split("/").pop(), rumpf: JSON.parse(init?.body ?? "{}") });
    return json({ ok: true, result: { message_id: 1 } });
  }
  return json({ error: "im Test gesperrt" }, 503);
};
const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const HEUTE = todayIsoZurich();
const vor = (n) => shiftIsoDate(HEUTE, -n);
const GUT = { muedigkeit: 1, muskelkater: 1, stress: 1 };
const RUHIG = { nacht: { gemessen: 3, auffaellig: 0 }, muedeMitGrund: false };

// ── DIE REGEL ───────────────────────────────────────────────────────────────

test("Hoechste Muedigkeit und hoechster Stress nach einer ruhigen Nacht werden hinterfragt, sonst nichts", () => {
  const faelle = [
    [{ muedigkeit: 5 }, RUHIG, ["muedigkeit"]],
    [{ stress: 5 }, RUHIG, ["stress"]],
    [{ muedigkeit: 5, stress: 5 }, RUHIG, ["muedigkeit", "stress"]],
    [{ muedigkeit: 4, stress: 4, muskelkater: 5 }, RUHIG, []],
    // Im Zweifel nicht fragen: zu wenig gemessen, etwas faellt auf, gestern lang trainiert oder krank.
    [{ muedigkeit: 5, stress: 5 }, { ...RUHIG, nacht: { gemessen: 1, auffaellig: 0 } }, []],
    [{ muedigkeit: 5, stress: 5 }, { ...RUHIG, nacht: { gemessen: 3, auffaellig: 1 } }, []],
    [{ muedigkeit: 5, stress: 5 }, { ...RUHIG, muedeMitGrund: true }, ["stress"]],
  ];
  for (const [stand, lage, erwartet] of faelle) assert.deepEqual(P.unpassendeAngaben(stand, lage), erwartet, JSON.stringify([stand, lage]));
});

test("Motivation 1 neben lauter guten Werten: die Skala laeuft andersherum als bei den drei Fragen davor", () => {
  const ohneNacht = { nacht: { gemessen: 0, auffaellig: 0 }, muedeMitGrund: false };
  const offen = (s) => P.unpassendeAngaben(s, ohneNacht);
  assert.deepEqual(offen({ ...GUT, motivation: 1 }), ["motivation"]);
  assert.deepEqual(offen({ muedigkeit: 2, muskelkater: 2, stress: 2, motivation: 1 }), ["motivation"]);
  assert.deepEqual(offen({ ...GUT, muedigkeit: 3, motivation: 1 }), [], "muede und keine Lust: das passt zusammen");
  assert.deepEqual(offen({ ...GUT, motivation: 2 }), []);
  assert.deepEqual(offen({ motivation: 1 }), [], "allein genannt sagt nichts dagegen");
  // Und nur, wo etwas zu pruefen ist, wird die Nacht geladen.
  assert.deepEqual([{ ...GUT, motivation: 1 }, { muedigkeit: 5 }, { stress: 5 }, { ...GUT, motivation: 4 }, { muedigkeit: 4, motivation: 2 }].map(P.angabenPruefen), [true, true, true, false, false]);
});

test("Bestaetigt heisst: dieselbe Zahl, und nur zwei Wochen lang", () => {
  const bekannt = (n, bestaetigt, wert = 1) => P.kuerzlichBestaetigt([{ date: vor(n), morgenCheck: { bestaetigt } }], HEUTE, "motivation", wert);
  assert.deepEqual([1, 14, 15].map((n) => bekannt(n, { motivation: 1 })), [true, true, false]);
  assert.equal(bekannt(1, { motivation: 4 }), false, "gestern hat er sich korrigiert: die naechste 1 kann wieder danebengegriffen sein");
  assert.equal(bekannt(1, { stress: 1 }), false, "eine andere Frage");
  assert.equal(bekannt(0, { motivation: 1 }), false, "der Tag selbst wird fuer sich beurteilt");
});

test("Die Frage ist neutral und sagt, was die Zahl heisst", () => {
  for (const feld of ["muedigkeit", "stress", "motivation"]) {
    const t = P.morgenNachfrage(feld);
    assert.match(t, /Stimmt die [15]\?/);
    assert.match(t, /Tipp sie nochmals an, oder die, die besser passt\.$/);
    assert.doesNotMatch(t, /falsch|unmöglich|glaub|aber|—/i);
    const ende = MORGEN_KARTE.find((k) => k.schluessel === feld).skala;
    const [zahl, wort] = /(\d) heisst ([a-zäöü ]+)/i.exec(t).slice(1);
    assert.ok(ende.includes(`${zahl} = ${wort.replace(/,.*/, "").trim()}`), `${t} gegen ${ende}`);
  }
  // In Telegram und WhatsApp tragen die Knoepfe nur Ziffern: dort steht die Skala dabei.
  assert.match(T.nachfrageText("motivation"), /\n1 = keine Lust · 5 = brennt$/);
});

test("Die Nacht wird mit denselben Grenzen beurteilt wie in der Lastpruefung", () => {
  const tag = (i, o = {}) => ({ date: vor(i), hrv: 60 + (i % 5), restingHr: 48, restingHrMethod: "device", sleepHours: 7.5, ...o });
  const reihe = (o0 = {}, o1 = {}) => [tag(0, o0), tag(1, o1), ...Array.from({ length: 30 }, (_, i) => tag(i + 2))];
  assert.deepEqual(nachtGegenNorm(reihe()), { gemessen: 3, auffaellig: 0 });
  assert.deepEqual(nachtGegenNorm(reihe({ hrv: 40 })), { gemessen: 3, auffaellig: 1 });
  assert.deepEqual(nachtGegenNorm(reihe({ hrv: 40, restingHr: 56, sleepHours: 5 })), { gemessen: 3, auffaellig: 3 });
  assert.deepEqual(nachtGegenNorm(reihe({ hrv: null, restingHr: null })), { gemessen: 1, auffaellig: 0 });
  assert.deepEqual(nachtGegenNorm([]), { gemessen: 0, auffaellig: 0 });
  // Ohne eigene Norm sagt ein Wert nichts: in den ersten Tagen, oder wenn der Ruhepuls neu anders gemessen wird.
  assert.deepEqual(nachtGegenNorm([tag(0), tag(1)]), { gemessen: 1, auffaellig: 0 }, "nur der Schlaf braucht keine");
  assert.deepEqual(nachtGegenNorm(reihe({ restingHrMethod: "sleep" })), { gemessen: 2, auffaellig: 0 });
  // Was hier zwei Naechte hintereinander auffaellt, ist dort ein aktives Signal.
  for (const o of [{ hrv: 40 }, { restingHr: 56 }]) {
    assert.equal(nachtGegenNorm(reihe(o)).auffaellig, 1);
    assert.equal(detectOverload({ days: reihe(o, o), acwr: null, tsbSeries: [] }).signals.filter((s) => s.active).length, 1);
  }
});

// ── DIE WIRKUNG ─────────────────────────────────────────────────────────────

test("Eine offene Angabe zaehlt nicht, und alte Angaben zaehlen nicht mehr", () => {
  const c = { muedigkeit: 1, motivation: 1, offen: ["motivation", "stress"] };
  assert.deepEqual(P.wirksameAngaben({ stressScore: 10, morgenCheck: c }), { stress: null, check: { muedigkeit: 1, offen: ["motivation", "stress"] } });
  assert.deepEqual(P.wirksameAngaben({ stressScore: 8, morgenCheck: { motivation: 1 } }), { stress: 8, check: { motivation: 1 } });

  const tage = (...liste) => liste.map(([n, stressScore, morgenCheck]) => ({ date: vor(n), stressScore, morgenCheck }));
  assert.equal(P.wirksamerStress(tage([0, 8]), HEUTE), 8);
  assert.equal(P.wirksamerStress(tage([0, null], [1, 8]), HEUTE), 8, "am Morgen vor der Karte gilt die Angabe von gestern");
  assert.equal(P.wirksamerStress(tage([0, null], [2, 8]), HEUTE), null, "vorgestern sagt nichts mehr ueber heute");
  assert.equal(P.wirksamerStress(tage([0, 10, { offen: ["stress"] }], [1, 4]), HEUTE), 4, "offen: es gilt, was davor bestaetigt war");
  assert.deepEqual(P.angabenFuerLast(tage([0, 2], [2, 3], [3, 9]), HEUTE).map((t) => t.stress), [2, 3]);
});

const S = { thresholdPaceMinPerKm: 4.8, lthrRun: 170 };
const signal = (healthDays, key) => urteileUeberlastung({ activities: [], healthDays, performanceSettings: S, today: HEUTE, geplant: [] }).signals.find((s) => s.key === key);
const gesund = (n, o = {}) => ({ date: vor(n), hrv: 62, restingHr: 48, restingHrMethod: "device", sleepHours: 7.6, stressScore: null, morgenCheck: null, ...o });

test("Zweimal «Motivation 1» loest nur bestaetigt ein Warnzeichen aus, und nur solange es frisch ist", () => {
  const reihe = (check, ab = 0) => Array.from({ length: 20 }, (_, i) => gesund(i, i === ab || i === ab + 1 ? { morgenCheck: check } : {}));
  assert.equal(signal(reihe({ motivation: 1 }), "subjektiv").active, true, "ohne die Pruefung war das so");
  assert.equal(signal(reihe({ motivation: 1, offen: ["motivation"] }), "subjektiv").active, false);
  assert.equal(signal(reihe({ motivation: 1, offen: [], bestaetigt: { motivation: 1 } }), "subjektiv").active, true);
  assert.equal(signal(reihe({ motivation: 1 }, 1), "subjektiv").active, true, "gestern und vorgestern");
  assert.equal(signal(reihe({ motivation: 1 }, 5), "subjektiv").active, false, "zwei Angaben von letzter Woche");
  // Der Stress ebenso.
  const stress = (o) => signal(Array.from({ length: 20 }, (_, i) => gesund(i, i < 2 ? { stressScore: 10, ...o } : {})), "stress").active;
  assert.deepEqual([stress({}), stress({ morgenCheck: { offen: ["stress"] } })], [true, false]);
});

const plan = [{ date: HEUTE, day: "Fr", slot: "ganztags", status: "geplant", title: "Intervalle 5x4 Min", detail: "5x4 Min hart, 3 Min locker", durationMin: 60, sessionTyp: "hit", sport: null }];
const kontext = (healthDays) =>
  buildAthleteContext({
    profile: { sport: "laufsport", level: "amateur", memberSince: new Date(`${vor(100)}T12:00:00Z`), performanceSettings: S, timezone: "Europe/Zurich", secondarySports: [] },
    memory: [], activities: [], healthDays, races: [], plan, compact: true,
  });

test("Das Pensum von heute haengt nur an frischem, bestaetigtem Stress", () => {
  const zeile = (tage) => /- \d{4}-\d\d-\d\d "Intervalle 5x4 Min" \[hit\]: (.*)/.exec(kontext(tage))?.[1] ?? "(fehlt)";
  const mit = (n, o) => Array.from({ length: 20 }, (_, i) => gesund(i, i === n ? o : {}));
  assert.match(zeile(mit(0, { stressScore: 8 })), /Stress 8\/10/);
  assert.match(zeile(mit(1, { stressScore: 8 })), /Stress 8\/10/);
  assert.doesNotMatch(zeile(mit(9, { stressScore: 8 })), /Stress/, "eine Angabe von vor neun Tagen drueckte bis zum 25.12.2026 das Pensum");
  assert.doesNotMatch(zeile(mit(0, { stressScore: 10, morgenCheck: { offen: ["stress"] } })), /Stress/);
});

test("Im Kontext steht die Zahl mit dem Zusatz, dass sie nichts begruendet, und die Leserichtung ist eindeutig", () => {
  const text = kontext([gesund(0, { stressScore: 2, morgenCheck: { ...GUT, stress: undefined, motivation: 1, offen: ["motivation"] } }), ...Array.from({ length: 10 }, (_, i) => gesund(i + 1))]);
  assert.match(text, /Motivation 1\/5 \(UNBESTÄTIGT: nichts daraus ableiten, nicht nochmals danach fragen\)/);
  assert.match(text, /Muedigkeit 1\/5, Muskelkater 1\/5/);
  assert.match(text, /bei Motivation ist 5 gut/);
  assert.doesNotMatch(text, /Motivation umgekehrt/);
  assert.match(morgenCheckZeile({ motivation: 1, offen: ["motivation"] }), /UNBESTÄTIGT/);
  assert.deepEqual(selbstangaben({ stressScore: 8, morgenCheck: null }), ["Stress 8/10"]);
});

// ── DIE WEGE ────────────────────────────────────────────────────────────────

const CHAT = 8_300_000_000 + Math.floor(Math.random() * 600_000_000);
async function konto() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `morgenpruefung-${id}@test.invalid`, name: "Lea Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: "Europe/Zurich" });
  const chat = CHAT + konten.length;
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(chat) });
  return { id, chat };
}
/** Zwei Monate ruhige Naechte. */
const naechte = (id, o = {}) =>
  db.insert(healthMetrics).values(Array.from({ length: 40 }, (_, i) => ({
    userId: id, date: vor(i), source: "Garmin", sleepHours: 7.5, sleepStatus: "enhanced_confirmed_final", restingHr: 48, restingHrMethod: "device", hrv: 60 + (i % 5), ...(i === 0 ? o : {}),
  })));
const manuell = async (id, datum = HEUTE) =>
  (await db.select().from(healthMetrics).where(and(eq(healthMetrics.userId, id), eq(healthMetrics.source, "Manuell"), eq(healthMetrics.date, datum))))[0];
async function karte(id, werte, datum = HEUTE) {
  let r;
  for (const [i, w] of werte.entries()) r = await speichereMorgenItem(id, datum, MORGEN_KARTE[i].schluessel, w);
  return r.stand;
}

test("Karte: die Zahl ist gespeichert, zaehlt aber erst nach seiner Antwort; am naechsten Tag fragt niemand mehr", async () => {
  const { id } = await konto();
  const stand = await karte(id, [1, 1, 1, 1]);
  assert.deepEqual(stand, { muedigkeit: 1, muskelkater: 1, stress: 1, motivation: 1, nachfrage: ["motivation"] });
  assert.equal((await manuell(id)).morgenCheck.motivation, 1);
  assert.deepEqual((await ladeMorgenStand(id, [HEUTE]))[HEUTE].nachfrage, ["motivation"], "auch nach einem Neuladen der Seite");
  assert.match(morgenZusammenfassung(stand), /Motivation 1 \(offen\)/);

  // Derselbe Tipp ohne Rueckfrage (ein Doppeltipp) bestaetigt nichts.
  const doppelt = await speichereMorgenItem(id, HEUTE, "motivation", 1);
  assert.deepEqual(doppelt.stand.nachfrage, ["motivation"]);
  // Auf die Rueckfrage schon.
  const ja = await speichereMorgenItem(id, HEUTE, "motivation", 1, true);
  assert.equal(ja.stand.nachfrage, undefined);
  assert.deepEqual((await manuell(id)).morgenCheck, { muedigkeit: 1, muskelkater: 1, motivation: 1, offen: [], bestaetigt: { motivation: 1 } });
  // Er kennt die Skala jetzt: dieselbe Zahl an einem spaeteren Tag wird nicht nochmals hinterfragt.
  const gestern = await konto();
  await karte(gestern.id, [1, 1, 1, 1], vor(1));
  await speichereMorgenItem(gestern.id, vor(1), "motivation", 1, true);
  assert.equal((await karte(gestern.id, [1, 1, 1, 1])).nachfrage, undefined);
});

test("Karte: greift er daneben und korrigiert, ist nichts mehr offen", async () => {
  const { id } = await konto();
  await karte(id, [1, 2, 1, 1]);
  const r = await speichereMorgenItem(id, HEUTE, "motivation", 5, true);
  assert.deepEqual(r.stand, { muedigkeit: 1, muskelkater: 2, stress: 1, motivation: 5 });
  // Aendert er stattdessen eine andere Angabe, passt die 1 wieder dazu: auch dann ist nichts mehr offen.
  const { id: a } = await konto();
  await karte(a, [1, 1, 1, 1]);
  assert.equal((await speichereMorgenItem(a, HEUTE, "muedigkeit", 4)).stand.nachfrage, undefined);
  assert.deepEqual((await manuell(a)).morgenCheck, { muedigkeit: 4, muskelkater: 1, motivation: 1, offen: [], bestaetigt: {} });
  // Ueblicher Morgen: kein Feld der Pruefung in der Datenbank.
  const { id: b } = await konto();
  await karte(b, [2, 3, 2, 4]);
  assert.deepEqual((await manuell(b)).morgenCheck, { muedigkeit: 2, muskelkater: 3, motivation: 4 });
});

test("Stress 5 nach einer ruhigen Nacht: offen; nach einer schlechten Nacht oder ohne Messwerte gilt er sofort", async () => {
  const ruhig = await konto();
  await naechte(ruhig.id);
  assert.deepEqual((await karte(ruhig.id, [3, 3, 5])).nachfrage, ["stress"]);
  const tage = await getHealthMetrics(ruhig.id, 20);
  assert.equal(tage[0].stressScore, 10);
  assert.equal(P.wirksamerStress(tage, HEUTE), null);
  await speichereMorgenItem(ruhig.id, HEUTE, "stress", 5, true);
  assert.equal(P.wirksamerStress(await getHealthMetrics(ruhig.id, 20), HEUTE), 10);

  const schlecht = await konto();
  await naechte(schlecht.id, { hrv: 38 });
  assert.equal((await karte(schlecht.id, [3, 3, 5])).nachfrage, undefined);
  const leer = await konto();
  assert.equal((await karte(leer.id, [5, 3, 5])).nachfrage, undefined);
  // Die Nacht ist noch nicht fertig: dann sagt sie nichts (R-143).
  const unfertig = await konto();
  await naechte(unfertig.id, { sleepStatus: "enhanced_tentative" });
  assert.equal((await karte(unfertig.id, [5, 3, 5])).nachfrage, undefined);
});

test("Muedigkeit 5: gefragt wird nicht, wenn gestern lang trainiert wurde oder er krank ist; Golf erklaert nichts", async () => {
  const [normal, lang, hart, krank, golf] = await Promise.all([konto(), konto(), konto(), konto(), konto()]);
  for (const k of [normal, lang, hart, krank, golf]) await naechte(k.id);
  const einheit = (id, o) => db.insert(activities).values({ userId: id, date: vor(1), source: "Garmin", externalId: `t-${randomUUID()}`, type: "cycling", title: "Rad", distanceKm: 30, durationMin: 60, ...o });
  await einheit(normal.id, {});
  await einheit(lang.id, { durationMin: 150, distanceKm: 70 });
  await einheit(hart.id, { rpe: 9, rpeSource: "knopf" });
  // Eine Runde gilt wie ein Spaziergang (R-161), wie lang sie auch dauert und wie schwer er sie fand.
  await einheit(golf.id, { type: "Sonstiges", title: "Golf", durationMin: 240, distanceKm: 0, rpe: 9 });
  await executeHealthLogTool(krank.id, { action: "add", symptome: [{ name: "Husten", stufe: 2 }] });
  const offen = async (k) => (await karte(k.id, [5])).nachfrage ?? [];
  assert.deepEqual([await offen(normal), await offen(lang), await offen(hart), await offen(krank), await offen(golf)], [["muedigkeit"], [], [], [], ["muedigkeit"]]);
});

let updateId = 8_000_000 + Math.floor(Math.random() * 1_000_000);
const tipp = (chat, daten) => {
  updateId++;
  return { update_id: updateId, callback_query: { id: `cb${updateId}`, from: { id: chat }, data: daten, message: { message_id: 55, date: Math.floor(Date.now() / 1000) - 20, chat: { id: chat, type: "private" }, reply_markup: T.morgenTasten(HEUTE, []) } } };
};
const editiert = () => aufrufe.filter((a) => a.methode === "editMessageText").at(-1)?.rumpf;

test("Telegram: nach dem vierten Schritt die Rueckfrage mit eigenen Knoepfen, ein doppelter Tipp bestaetigt nichts", async () => {
  const { id, chat } = await konto();
  for (const ziffern of ["1", "11", "111"]) await handleTelegramUpdate(tipp(chat, `m:${HEUTE}:${ziffern}`));
  aufrufe = [];
  await handleTelegramUpdate(tipp(chat, `m:${HEUTE}:1111`));
  assert.match(editiert().text, /^Motivation 1 heisst keine Lust, 5 heisst brennt\. Stimmt die 1\?/);
  assert.match(editiert().text, /1 = keine Lust · 5 = brennt$/);
  assert.deepEqual(editiert().reply_markup.inline_keyboard[0].map((k) => k.callback_data), [1, 2, 3, 4, 5].map((n) => `n:${HEUTE}:3:${n}`));

  await handleTelegramUpdate(tipp(chat, `m:${HEUTE}:1111`));
  assert.deepEqual((await manuell(id)).morgenCheck.offen, ["motivation"]);

  aufrufe = [];
  await handleTelegramUpdate(tipp(chat, `n:${HEUTE}:3:5`));
  assert.equal(editiert().text, "✓ Notiert: Müdigkeit 1 · Muskelkater 1 · Stress 1 · Motivation 5");
  assert.deepEqual(editiert().reply_markup, { inline_keyboard: [] });
  assert.equal((await manuell(id)).morgenCheck.motivation, 5);

  // Bleibt er bei der 1, ist das seine Bestaetigung: ab jetzt zaehlt sie.
  const zweites = await konto();
  await handleTelegramUpdate(tipp(zweites.chat, `m:${HEUTE}:1`));
  await karte(zweites.id, [1, 1, 1, 1]);
  await handleTelegramUpdate(tipp(zweites.chat, `n:${HEUTE}:3:1`));
  assert.equal(editiert().text, "✓ Notiert: Müdigkeit 1 · Muskelkater 1 · Stress 1 · Motivation 1");
  assert.deepEqual((await manuell(zweites.id)).morgenCheck.bestaetigt, { motivation: 1 });
});

test("Karte im Web: die Aktion meldet die Rueckfrage, und nur seine Antwort darauf bestaetigt", async () => {
  const { id } = await konto();
  const tippe = (...schritte) => {
    const aus = execFileSync(process.execPath, ["--import", "tsx", "tests/morgenAktionLauf.mjs", id, JSON.stringify(schritte)], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
    return JSON.parse(aus.slice(aus.lastIndexOf("@@") + 2));
  };
  const karteVoll = MORGEN_KARTE.map((k) => [HEUTE, k.schluessel, 1]);
  assert.deepEqual(tippe(...karteVoll, [HEUTE, "motivation", 1]).slice(-2), [{ ok: true, nachfrage: ["motivation"] }, { ok: true, nachfrage: ["motivation"] }]);
  assert.deepEqual(tippe([HEUTE, "motivation", 1, true], [vor(5), "motivation", 1], [HEUTE, "laune", 1]), [
    { ok: true, nachfrage: [] },
    { ok: false, text: "Dieser Morgen ist vorbei." },
    { ok: false, text: "Unbekannte Frage." },
  ]);
  assert.deepEqual((await manuell(id)).morgenCheck.bestaetigt, { motivation: 1 });
});

test("Auch ein anderer Assistent liest, dass die Zahl noch offen ist", async () => {
  const { id } = await konto();
  await karte(id, [1, 1, 1, 1]);
  const text = await gesundheitText(id, {});
  assert.match(text, /selbst angegeben: Stress 2\/10, Muedigkeit 1\/5, Muskelkater 1\/5, Motivation 1\/5 \(UNBESTÄTIGT/);
  assert.match(text, /bei Motivation ist 5 gut/);
});

test("Telegram und WhatsApp lesen dieselben Kennungen; Fremdes faellt durch", () => {
  assert.deepEqual(T.leseTastenDaten("n:2026-12-25:3:1"), { art: "morgenAntwort", datum: "2026-12-25", feld: "motivation", wert: 1 });
  assert.deepEqual(leseWhatsAppTipp("n:2026-12-25:0:5"), { daten: { art: "morgenAntwort", datum: "2026-12-25", feld: "muedigkeit", wert: 5 }, gesendetSek: null });
  for (const d of ["n:2026-12-25:4:1", "n:2026-12-25:3:6", "n:2026-12-25:3", "n:25.12.:3:1"]) assert.equal(T.leseTastenDaten(d), null, d);
  const s = nachfrageSchritt("2026-12-25", "motivation");
  assert.deepEqual(s.zeilen.map((z) => [z.id, z.titel, z.beschreibung]), [
    ["n:2026-12-25:3:1", "1", "keine Lust"], ["n:2026-12-25:3:2", "2", undefined], ["n:2026-12-25:3:3", "3", undefined], ["n:2026-12-25:3:4", "4", undefined], ["n:2026-12-25:3:5", "5", "brennt"],
  ]);
});

test("Im Chat genannt: das Werkzeug verlangt EINE neutrale Frage; nennt er die Zahl nochmals, gilt sie", async () => {
  const { id } = await konto();
  const erst = await executeHealthLogTool(id, { action: "add", morgenCheck: { muedigkeit: 1, muskelkater: 1, stress: 1, motivation: 1 } });
  assert.match(erst, /Motivation 1\/5 passt nicht zu den anderen Angaben/);
  assert.match(erst, /frag EINMAL und neutral/);
  assert.match(erst, /leite bis dahin nichts daraus ab/);
  assert.doesNotMatch(erst, /Zählt ab jetzt/);
  const dann = await executeHealthLogTool(id, { action: "add", morgenCheck: { motivation: 1 } });
  assert.doesNotMatch(dann, /frag EINMAL/);
  assert.match(dann, /Zählt ab jetzt/);
  assert.deepEqual((await manuell(id)).morgenCheck.bestaetigt, { motivation: 1 });
  // Ein Nachtrag von frueher wirkt auf nichts mehr: er wird nicht hinterfragt.
  assert.doesNotMatch(await executeHealthLogTool(id, { action: "add", date: vor(9), morgenCheck: { muedigkeit: 1, muskelkater: 1, stress: 1, motivation: 1 } }), /frag EINMAL/);
  // Der Stress auf seiner eigenen Skala.
  const { id: b } = await konto();
  await naechte(b);
  assert.match(await executeHealthLogTool(b, { action: "add", stressScore: 9 }), /Der hohe Stress passt nicht zu den Messwerten der Nacht/);
  assert.deepEqual((await manuell(b)).morgenCheck.offen, ["stress"]);
  assert.deepEqual(morgenStand((await manuell(b)).morgenCheck, 9).nachfrage, ["stress"]);
});
