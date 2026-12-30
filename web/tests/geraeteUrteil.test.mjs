// Ein Zahlensystem fuer die Erholung (R-142, Auftrag «Gespraech und Glaubwuerdigkeit», 24.12.2026).
//
//   F-09  Eigener Erholungsstand «gut», Geraetewert sehr tief -> Chat und Bericht nennen denselben
//         eigenen Stand; der Geraetewert kommt nur auf Frage und gekennzeichnet; keine Planaenderung daraus.
//
// Oben die reinen Regeln (lib/uhrwerte.ts, lib/engines/geraeteUrteil.ts), unten F-09 ueber jeden echten
// Weg: Kontext, Chat, Morgenbericht, /status, Live-Werkzeuge und Planwerkzeug. Den Web-Chat faehrt
// tests/webChat.test.mjs.
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.APP_URL = "https://sniixx.com";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-geraet";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:geraet";

const { fragtNachUhrwert, uhrBereitschaft, uhrwerteBlock, uhrwertIm, NUR_AUF_FRAGE } = await import("../lib/uhrwerte.ts");
const { mitKennzeichnung, pruefeGeraeteUrteile } = await import("../lib/engines/geraeteUrteil.ts");

// Vor dem ersten Test: ein `after` der obersten Ebene laeuft sonst schon, waehrend die Datei noch auf einen
// Import wartet — dann ist der Netz-Ersatz weg und der Aufruf geht ins echte Netz.
const { db } = await import("../db/index.ts");
const { athleteProfiles, connections, garminMetrics, healthMetrics, plannedWorkouts, users } = await import("../db/schema.ts");
const { asc, eq } = await import("drizzle-orm");
const { askCoach } = await import("../lib/chatbot.ts");
const { ohneCodeMarker } = await import("../lib/chatMarker.ts");
const { dispatchCoachTool } = await import("../lib/coachTools.ts");
const { schnellAntwort } = await import("../lib/engines/quickReply.ts");
const { loadAthleteState } = await import("../lib/engines/state.ts");
const { ladeErholung } = await import("../lib/erholungLaden.ts");
const { runDueProactiveWork } = await import("../lib/proactive.ts");
const { erholungText } = await import("../lib/readiness.ts");
const { shiftIsoDate, todayIsoIn } = await import("../lib/time.ts");

const echtesFetch = globalThis.fetch;
const telegram = [];
let anfragen = [];
let modell = ["Alles klar."];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    const body = JSON.parse(init?.body ?? "{}");
    // Ohne den festen Auftrag: gefragt ist, was der Coach UEBER IHN liest.
    anfragen.push(JSON.stringify((body.messages ?? []).filter((m) => m.role !== "system")));
    const content = modell.length > 1 ? modell.shift() : modell[0];
    return json({ model: body.model, provider: "TestProvider", choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 20 } });
  }
  if (u.startsWith("https://api.telegram.org/")) {
    if (u.endsWith("/sendMessage")) telegram.push(JSON.parse(init?.body ?? "{}").text ?? "");
    return json({ ok: true, result: { message_id: 1 } });
  }
  return json({ error: "im Test gesperrt" }, 503);
};
const konten = [];
beforeEach(() => {
  telegram.length = 0;
  anfragen = [];
  modell = ["Alles klar."];
});
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

// ── Was ist ein Wert seines Geraets? ────────────────────────────────────────

test("erkannt wird das Urteil des Geraets, in den Worten, die der Coach benutzt", () => {
  for (const satz of [
    "Deine Training Readiness steht bei 34.",
    "Readiness 41/100, das ist wenig.",
    "Deine Body Battery ist mit 22 leer.",
    "Bei einer Bereitschaft von 12/100 passt das.",
    "Dazu kommen gut 40 Stunden Erholungsbedarf.",
    "Die fünf Stunden Erholungsrest sind kein Thema.",
    "Heute sieht es gut aus: Erholung noch 13.5 h.",
    "Trainingsstatus unproduktiv, das passt zum Bild.",
    "Deine Uhr führt die HRV noch als unausgeglichen.",
    "Die Uhr empfiehlt dir heute Ruhe.",
    "Dein Recovery Score liegt bei 35%.",
    "Deine Uhr hängt dir noch 31 Stunden Erholungszeit an.",
  ])
    assert.ok(uhrwertIm(satz), satz);
});

test("nicht erkannt: Trainingslehre, rohe Messwerte, und was die Uhr sonst zeigt", () => {
  for (const satz of [
    "Harte Einheiten kosten dich 48 Stunden Erholung.",
    "Der Plan lässt 48 Stunden Erholung zu.",
    "Gib der Erholung noch 48 Stunden.",
    "Das waren 8 Stunden tiefe Erholung.",
    "Die Erholungszeit pro Reiz bleibt gleich.",
    "Deine Erholungswerte sind gut.",
    "Am Samstag hast du Bereitschaftsdienst.",
    "Es sind noch 48 Stunden Erholung bis zum Rennen.",
    "Schlafdauer, HRV und Body Battery fehlen heute.",
    "Deine Uhr sagt 46:26 auf 10 km.",
    "Die Uhr zeigt 0 ml.",
    "Dein Stress lag bei 9.",
    "HRV 64, Ruhepuls 48, 7.8 h Schlaf.",
    "Deine Erholung 81/100 (Bereit) passt dazu.",
  ])
    assert.equal(uhrwertIm(satz), null, satz);
});

test("er fragt danach: beim Namen, nach dem, was die Uhr sagt, oder als Nachfrage zur gekennzeichneten Zahl", () => {
  for (const t of ["Wie ist meine Readiness?", "was sagt meine Uhr", "Warum zeigt Garmin 50h Erholungszeit?", "Meine Body Battery ist heute bei 12", "Ist meine Bereitschaft wieder ok?", "Wie steht mein Trainingsstatus", "wie sieht meine readybess aus?", "Deine Readyness stimmt nicht", "die body batterie ist nicht so hoch"])
    assert.equal(fragtNachUhrwert(t), true, t);
  for (const t of ["Was steht heute an?", "Bin ich erholt?", "Ich hab heute Bereitschaft im Spital", "Die Uhr zeigt 5:30 Pace", "Wie habe ich geschlafen?", "Lad das auf die Uhr", "Ich trinke ein Red Bull", "Reduziere bitte den Umfang"])
    assert.equal(fragtNachUhrwert(t), false, t);
  assert.equal(fragtNachUhrwert("Was meinst du dazu?", "", true), true, "ein Bild seiner Uhr zeigt die Zahl");

  const vorher = "Der Wert deiner Uhr liegt bei 12, deine Erholung 81/100 (Bereit).";
  for (const t of ["Warum so tief?", "Was heisst das?", "Und gestern?", "Ist das schlimm?", "Wieso ist der Wert anders?"]) {
    assert.equal(fragtNachUhrwert(t, vorher), true, t);
    assert.equal(fragtNachUhrwert(t, "Morgen läufst du 45 Minuten locker."), false, `${t} (nach etwas anderem)`);
  }
  for (const t of ["Was steht heute an?", "Kann ich morgen schwimmen?", "Ok danke"]) assert.equal(fragtNachUhrwert(t, vorher), false, t);
  assert.equal(fragtNachUhrwert("Warum so tief?", "Deine Uhr zeigt eine Bereitschaft von 12/100. Sie rechnet nach einer eigenen Formel."), true, "auch nach der Kennzeichnung mit anderen Worten");
});

// ── Der fertige Satz ────────────────────────────────────────────────────────

const WERT = (score, label = "Bereit") => ({ hasData: true, score, label, note: "", signale: 3, signalNamen: ["HRV", "Schlaf", "Ruhepuls"], bestandteile: ["HRV", "Schlaf", "Ruhepuls"], datum: "2026-12-24", wartet: false });
const STAND = (teil = {}) => async () => ({ erholung: WERT(82), heute: "2026-12-24", geraet: "uhr", tag: null, vorher: "", ...teil });
const pruefe = (text, frage, stand) => pruefeGeraeteUrteile(text, frage, false, STAND(stand));

test("ungefragt faellt der Satz, auf seine Frage bleibt er, als Grund fuer den Plan nie", async () => {
  const wert = "Deine Training Readiness steht bei 12.";
  const ungefragt = await pruefe(`${wert} Heute läufst du locker.`, "Was steht heute an?");
  assert.deepEqual(ungefragt.map((f) => [f.art, f.satz]), [["geraet", wert]], "nur dieser Satz");
  assert.match(ungefragt[0].hinweis, /danach hat er nicht gefragt.*Erholung 82\/100 \(Bereit\)/);
  assert.equal(await pruefe(`${wert} Heute läufst du locker.`, "Wie ist meine Readiness?"), null);
  const grund = await pruefe("Wegen Readiness 12 kürzen wir den Lauf auf 30 Minuten.", "Wie ist meine Readiness?");
  assert.match(grund[0].hinweis, /begruendet nie, was er trainiert/);
  // Auch ohne Zahl, wenn er nicht danach fragte.
  assert.ok(await pruefe("Der Erholungsbedarf ist hoch, darum verschieben wir die Intervalle.", "Was steht heute an?"));
  assert.equal(await pruefe("Deine Erholung liegt bei 82/100, die Intervalle bleiben.", "Was steht heute an?"), null);
});

test("die eigene Zahl stimmt und heisst ueberall gleich", async () => {
  assert.match((await pruefe("Deine Erholung liegt bei 55/100.", "Wie bin ich drauf?"))[0].hinweis, /nicht gerechnet/);
  for (const alt of ["Deine Tagesform liegt bei 82/100.", "Belastbarkeit heute 82/100.", "Deine Tagesbereitschaft: 82 von 100."])
    assert.match((await pruefe(alt, "Wie bin ich drauf?"))[0].hinweis, /heisst «Erholung»/, alt);
  assert.equal(await pruefe("Gestern lag deine Erholung bei 55/100, heute bei 82/100.", "Wie bin ich drauf?"), null, "ein anderer Tag");
  const ohne = { erholung: { ...WERT(0), hasData: false, wartet: true } };
  const f = await pruefe("Deine Erholung liegt bei 55/100.", "Wie bin ich drauf?", ohne);
  assert.equal(f[0].ersatz, "Zu deiner Erholung heute kann ich noch nichts sagen, die Messwerte der Nacht fehlen.");
});

test("die Kennzeichnung haengt der Code an, einmal, vor den Knoepfen und in den Worten des Geraets", async () => {
  const wert = "Deine Training Readiness steht bei 12.";
  assert.equal(await mitKennzeichnung(wert, STAND()), `${wert}\n\nDas ist der Wert deiner Uhr. Sie rechnet nach einer eigenen Formel, darum kann er von deiner Erholung 82/100 (Bereit) abweichen. Für deinen Plan zählt deine Erholung.`);
  assert.match(await mitKennzeichnung(`${wert} [[OPTIONEN: Ok | Mehr dazu]]`, STAND()), /zählt deine Erholung\.\n\n\[\[OPTIONEN: Ok \| Mehr dazu\]\]$/);
  assert.match(await mitKennzeichnung("Dein Recovery Score liegt bei 35%.", STAND({ geraet: "band" })), /Wert deines Bands\. Es rechnet/);
  assert.match(await mitKennzeichnung(wert, STAND({ erholung: { ...WERT(0), hasData: false, wartet: true } })), /hat heute noch keinen Wert\.$/);
  const fertig = "Readiness 12 ist der Wert deiner Uhr, deine Erholung liegt bei 82/100.";
  assert.equal(await mitKennzeichnung(fertig, STAND()), fertig, "schon gesagt");
  // Mit anderen Worten gesagt ist auch gesagt: der Satz des Codes stuende sonst doppelt da.
  for (const t of [
    "Deine Uhr zeigt eine Bereitschaft von 12/100, Stufe niedrig. Deine Erholung liegt bei 82/100. Die Uhr rechnet nach einer eigenen Formel.",
    "Deine Uhr sagt **12/100**, Stufe niedrig, und rechnet noch rund 31 Stunden Erholungszeit. Meine eigene Erholung aus deinen Werten liegt bei 82/100. Der Unterschied kommt daher, dass die Uhr nach ihrer eigenen Formel rechnet und den Trainingsstatus «Formerhalt» mit einbezieht.",
    "**12 von 100**, Stufe niedrig, deine Uhr hängt dir dazu noch 31 Stunden Erholungszeit an und nennt deinen Trainingsstatus Formerhalt. Meine Rechnung aus deinen Daten kommt auf **82 von 100**. Dein Gerät rechnet nach einer eigenen Formel.",
    "Laut deiner Uhr liegt die Readiness bei 12. Deine Erholung rechnen wir anders, sie steht bei 82/100: das sind zwei verschiedene Rechnungen.",
  ]) assert.equal(await mitKennzeichnung(t, STAND()), t, t);
  for (const t of [
    "Deine Uhr zeigt eine Bereitschaft von 12/100. Deine Erholung liegt bei 82/100.",
    "Die Bereitschaft liegt bei 12/100. Deine Erholung liegt bei 82/100, das sind zwei Rechnungen.",
    "Deine Uhr zeigt eine Bereitschaft von 12/100, sie rechnet nach einer eigenen Formel.",
  ]) assert.match(await mitKennzeichnung(t, STAND()), /Das ist der Wert deiner Uhr\./, `${t} (es fehlt der Grund, die Herkunft oder der eigene Stand)`);
  const halb = "Readiness 12 ist der Wert deiner Uhr.";
  assert.match(await mitKennzeichnung(halb, STAND()), /von deiner Erholung 82\/100 \(Bereit\) abweichen/, "gekennzeichnet, aber ohne den eigenen Stand daneben");
  let gelesen = 0;
  const ohne = "Heute läufst du 45 Minuten locker.";
  assert.equal(await mitKennzeichnung(ohne, async () => (gelesen++, STAND()())), ohne);
  assert.equal(gelesen, 0, "ohne Geraetewert keine Abfrage");
});

test("im Kontext steht der Wert der Uhr nur in dem Zug, in dem er fragt", () => {
  const q = { garmin: { date: "2026-12-24", readinessScore: 12, readinessLevel: "LOW", recoveryTimeHours: 50, trainingStatus: "UNPRODUCTIVE_1" }, tage: [{ date: "2026-12-24", source: "Garmin", bodyBattery: 22 }], heute: "2026-12-24" };
  assert.equal(uhrwerteBlock("Was steht heute an?", "", q), "");
  const block = uhrwerteBlock("Was sagt meine Uhr?", "", q);
  assert.match(block, /^## Werte deiner Uhr \(nur, weil er danach fragt\)\nBereitschaft 12\/100, Stufe niedrig, noch 50 h Erholungszeit, Trainingsstatus /);
  assert.match(block, /Körper-Akku nach der Nacht 22\/100/);
  assert.match(block, /Sie begruenden keine Planaenderung\.$/);
  assert.match(uhrwerteBlock("Wie ist meine Readiness?", "", { garmin: null, tage: [], heute: "2026-12-24" }), /Dazu ist nichts gespeichert/);
  assert.equal(uhrBereitschaft(q.garmin, "2026-12-24"), "Bereitschaft 12/100, niedrig, noch 50 h Erholungszeit");
  assert.equal(uhrBereitschaft(q.garmin, "2026-12-25"), null, "der von gestern steht nicht auf der Startseite");
});

// ── F-09 ueber jeden Weg ────────────────────────────────────────────────────

/** Eine Zone, in der es JETZT neun Uhr ist (Etc/GMT-N heisst UTC+N): der Morgengruss ist faellig. */
function zoneUmNeun() {
  let v = (((9 - new Date().getUTCHours()) % 24) + 24) % 24;
  if (v > 14) v -= 24;
  return v === 0 ? "Etc/GMT" : `Etc/GMT${v > 0 ? "-" : "+"}${Math.abs(v)}`;
}

/** Eine sehr gute Nacht nach zwanzig ruhigen, und eine Uhr, die das Gegenteil sagt. */
async function guteErholungTiefeUhr() {
  const id = randomUUID();
  konten.push(id);
  const zone = zoneUmNeun();
  const heute = todayIsoIn(zone);
  await db.insert(users).values({ id, email: `geraet-${id}@test.invalid`, name: "Lea Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: zone, morningBriefingEnabled: true, lastBackgroundCheckAt: new Date() });
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(6_000_000_000 + Math.floor(Math.random() * 900_000_000)) });
  const basis = { userId: id, source: "Garmin", restingHrMethod: "device", sleepStatus: "enhanced_confirmed_final" };
  const wach = (tage) => new Date(Date.now() - 2 * 3_600_000 - tage * 86_400_000);
  await db.insert(healthMetrics).values([
    ...Array.from({ length: 20 }, (_, i) => ({ ...basis, date: shiftIsoDate(heute, -(i + 1)), sleepHours: 7.8, restingHr: 49, hrv: 68, sleepEndAt: wach(i + 1) })),
    { ...basis, date: heute, sleepHours: 8.2, restingHr: 46, hrv: 76, bodyBattery: 22, sleepEndAt: wach(0) },
  ]);
  await db.insert(garminMetrics).values({ userId: id, date: heute, payload: { date: heute, readinessScore: 10, readinessLevel: "LOW", recoveryTimeHours: 50, trainingStatus: "UNPRODUCTIVE_1", vo2maxRunning: 52, steps: 4321, tag: { batterieJetzt: { wert: 22, um: "08:40" } } } });
  await db.insert(plannedWorkouts).values({ userId: id, date: heute, day: "Mo", title: "Intervalle 5x3 Min", detail: "Fünfmal drei Minuten zügig.", herkunft: "coach", sessionTyp: "hit", durationMin: 60, arbeitMin: 15 });
  return { id, zone, heute };
}
const plan = (id) => db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, id)).orderBy(asc(plannedWorkouts.date));
const UHRWERT = /Readiness|Bereitschaft 10|50 h|Erholungsbedarf|UNPRODUCTIVE|unproduktiv|(?:Körper-Akku|Body Battery) nach|\b22\/100/i;

test("F-09: Kontext, Morgenbericht, /status und Startseite nennen denselben eigenen Stand, keiner den der Uhr", async () => {
  const { id, zone, heute } = await guteErholungTiefeUhr();
  const { erholung } = await ladeErholung(id, { zone });
  assert.equal(erholung.label, "Bereit", "die Nacht war gut");
  const eigen = erholungText(erholung, heute);
  assert.match(eigen, /^Erholung \d+\/100 \(Bereit\)$/);

  modell = ["Heute stehen die Intervalle an, fünfmal drei Minuten."];
  assert.match(await askCoach(id, "Was steht heute an?"), /Intervalle/);
  assert.ok(anfragen[0].includes(eigen), "der Chat kennt ihn");
  assert.doesNotMatch(anfragen[0], UHRWERT, "und nur ihn");
  assert.match(anfragen[0], /VO2max Lauf 52/, "gemessene Kennzahlen bleiben");

  anfragen = [];
  modell = ["Guten Morgen Lea. Du hast gut geschlafen, die Intervalle passen heute."];
  const out = await runDueProactiveWork(id);
  assert.equal(out.briefing, "gesendet", out.briefingGrund);
  const auftrag = anfragen.find((a) => a.includes("Morgen")) ?? "";
  assert.ok(auftrag.includes(eigen), "der Morgenbericht nimmt denselben");
  assert.doesNotMatch(auftrag, UHRWERT);

  const status = schnellAntwort("/status", await loadAthleteState(id));
  assert.ok(status.text.includes(eigen), `/status auch: ${status.text}`);
});

test("F-09: im Chat kommt der Wert der Uhr nur auf Frage, gekennzeichnet, neben dem eigenen", async () => {
  const { id, zone, heute } = await guteErholungTiefeUhr();
  const eigen = erholungText((await ladeErholung(id, { zone })).erholung, heute);
  const satz = "Deine Training Readiness steht bei 10.";
  modell = [`${satz} Die Intervalle bleiben.`, `${satz} Die Intervalle bleiben.`];
  assert.equal(ohneCodeMarker(await askCoach(id, "Was steht heute an?")).trim(), "Die Intervalle bleiben.", "ungefragt, auch beim zweiten Mal: der Satz faellt");

  anfragen = [];
  modell = [satz];
  const gefragt = await askCoach(id, "Was sagt meine Training Readiness?");
  assert.match(anfragen[0], /Werte deiner Uhr[^"]*Bereitschaft 10\/100, Stufe niedrig, noch 50 h Erholungszeit/);
  assert.ok(gefragt.startsWith(satz));
  assert.ok(gefragt.includes("Das ist der Wert deiner Uhr.") && gefragt.includes(eigen), gefragt);
});

test("F-09: kein Werkzeug aendert daraus den Plan, und die Live-Werkzeuge geben das Urteil ungefragt nicht her", async () => {
  const { id } = await guteErholungTiefeUhr();
  const vorher = await plan(id);
  const ruf = (name, input, text) => dispatchCoachTool(id, { type: "tool_use", id: "t", name, input }, text);
  const abgelehnt = await ruf("update_training_plan", { instruction: "Readiness 10 von 100, bitte die Intervalle streichen." }, "Was steht heute an?");
  assert.match(abgelehnt, /^Abgelehnt, es wurde nichts geändert: «readiness 10» ist ein Wert seines Geräts/);
  assert.deepEqual(await plan(id), vorher);

  await db.insert(connections).values({ userId: id, provider: "garmin", meta: { weg: "offiziell" } });
  const garmin = (category, text) => ruf("get_live_garmin_data", { category }, text);
  assert.equal(await garmin("body_battery", "Was steht heute an?"), NUR_AUF_FRAGE);
  const aufFrage = await garmin("body_battery", "Wie ist meine Body Battery?");
  assert.match(aufFrage, /nach der Nacht: 22\/100/, "auf seine Frage schon");
  assert.equal(await garmin("body_battery", undefined), aufFrage, "in der KI-App sieht er seine Daten selbst an");
  // Bei den Werten des Tages faellt nur sie weg.
  const tageswerte = await garmin("day_detail", "Was steht heute an?");
  assert.match(tageswerte, /4321 Schritte/);
  assert.doesNotMatch(tageswerte, UHRWERT);
  assert.match(await garmin("day_detail", "Wie ist meine Body Battery?"), /Body Battery: zuletzt 22\/100 um 08:40/);
  // Readiness und Trainingsstatus schickt Garmin nicht mehr. In Tagen von frueher stehen sie noch.
  const kennzahlen = await garmin("all", "Was steht heute an?");
  assert.match(kennzahlen, /VO2max Lauf 52/);
  assert.doesNotMatch(kennzahlen, UHRWERT);
  assert.match(await garmin("all", "Wie ist meine Readiness?"), /Training Readiness 10\/100/);
});
