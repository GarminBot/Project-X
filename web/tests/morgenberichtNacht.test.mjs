// Der Morgenbericht und die Vollstaendigkeit der Nacht (R-143).
//
// Neun falsche Morgenbilder in sieben Wochen hatten denselben Grund: die Uhr hatte die Nacht noch
// nicht (ganz) uebertragen, und ein Teilwert ging in Bereitschaft, Warnung und Text ein. Drei
// Regressionsfaelle des Auftrags «Gespraech und Glaubwuerdigkeit» stehen hier:
//
//   F-07  «Uhr nachts nicht getragen» -> niemand nennt an diesem Tag Schlaf oder HRV der Nacht
//   F-10  keine abgeschlossene Aufzeichnung, Ruhepuls der Teilnacht erhoeht -> kein Urteil, kein Hinweis
//   F-11  die Nacht trifft nach dem Bericht ein -> einmal nachgereicht
//
// Erster Teil: die reinen Regeln. Zweiter Teil: der echte Lauf gegen die lokale Datenbank mit
// abgefangenem Modell und Telegram.
import { test, after, beforeEach } from "node:test";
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
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:nacht";

const { pruefeAufwachen } = await import("../lib/engines/wake.ts");
const { aktivitaetAmMorgen, garminOhneNacht, mitFertigerNacht, nachtMeldungGilt, nachtStandAus, nachtZeile } = await import("../lib/nachtLage.ts");
const { leseNachtMeldung, merkeNachtMeldung } = await import("../lib/nachtMeldung.ts");
const { berichtOhneNacht, nachtFehltSatz, nachtUrteilImText, sagtNachtFehlt } = await import("../lib/nachtImText.ts");
const { nachreichenFaellig, nachreichText } = await import("../lib/nachtNachreichen.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, healthMetrics, garminMetrics, connections, coachMessages, activities, plannedWorkouts } = await import("../db/schema.ts");
const { and, eq } = await import("drizzle-orm");
const { runDueProactiveWork } = await import("../lib/proactive.ts");
const { loadAthleteState } = await import("../lib/engines/state.ts");
const { checkHealthAlerts } = await import("../lib/healthAlert.ts");
const { getHealthMetricForDate, getHealthMetrics } = await import("../lib/repo.ts");
const { currentTimeIn, shiftIsoDate, todayIsoIn, todayIsoZurich } = await import("../lib/time.ts");

const echtesFetch = globalThis.fetch;
const telegram = [];
const anfragen = [];
/** Was das Modell als Morgennachricht schreibt; je Aufruf der naechste Eintrag, der letzte bleibt. */
let entwuerfe = ["Guten Morgen Lea. Heute steht ein lockerer Lauf an."];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    const roh = init?.body ?? "{}";
    const body = JSON.parse(roh);
    const morgen = roh.includes("Schreib ihm jetzt die Morgennachricht");
    let content = "{}";
    if (morgen) {
      content = entwuerfe[Math.min(anfragen.length, entwuerfe.length - 1)];
      anfragen.push(body);
    }
    return json({ model: body.model, provider: "TestProvider", choices: [{ message: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 20 } });
  }
  if (u.startsWith("https://api.telegram.org/")) {
    const methode = u.split("/").pop();
    if (methode === "sendMessage") telegram.push(JSON.parse(init?.body ?? "{}").text ?? "");
    return json({ ok: true, result: methode === "sendMessage" ? { message_id: 1 } : true });
  }
  throw new Error(`Kein Netz im Test: ${u}`);
};
beforeEach(() => {
  telegram.length = 0;
  anfragen.length = 0;
});

const konten = [];
/** Zufaellig, damit zwei gleichzeitige Laeufe auf derselben Datenbank nicht denselben Chat benutzen. */
const CHAT_BASIS = 8_000_000_000 + Math.floor(Math.random() * 900_000_000);
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

/**
 * Eine Zone, in der es JETZT 09:xx oder 10:xx Uhr ist (Etc/GMT-N heisst UTC+N), und zwar am selben Tag wie
 * in Zuerich: nach 20 Uhr lag der Morgen sonst schon im naechsten Tag, und die Aufzeichnung von «heute» galt
 * dem Zustand (gerechnet in Zuercher Tagen) als zukuenftig (27.12.2026, 20:26 Uhr).
 */
function morgenZone() {
  const utc = new Date().getUTCHours();
  const versaetze = [9, 10].flatMap((uhr) => [uhr - utc, uhr - utc + 24]).filter((v) => v >= -12 && v <= 14);
  const zonen = versaetze.map((v) => (v === 0 ? "Etc/GMT" : `Etc/GMT${v > 0 ? "-" : "+"}${Math.abs(v)}`));
  return zonen.find((z) => todayIsoIn(z) === todayIsoZurich()) ?? zonen[0];
}

/** Zwanzig ruhige Naechte: 8 h, Ruhepuls 48, HRV 70. */
async function konto({ spaetestens = null, heuteNacht = null, wakeState = null } = {}) {
  const id = randomUUID();
  konten.push(id);
  const zone = morgenZone();
  const heute = todayIsoIn(zone);
  await db.insert(users).values({ id, email: `nacht-${id}@test.invalid`, name: "Lea Test" });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "laufen",
    level: "amateur",
    coachIntroCompleted: true,
    timezone: zone,
    morningBriefingTime: "07:00",
    morningBriefingLatest: spaetestens,
    morningBriefingEnabled: true,
    lastBackgroundCheckAt: new Date(),
    wakeState,
  });
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(CHAT_BASIS + konten.length) });
  await db.insert(healthMetrics).values(
    Array.from({ length: 20 }, (_, i) => ({
      userId: id,
      date: shiftIsoDate(heute, -(i + 1)),
      source: "Garmin",
      sleepHours: 8,
      sleepStatus: "enhanced_confirmed_final",
      sleepEndAt: new Date(Date.now() - (i + 1) * 86_400_000 - 2 * 3_600_000),
      restingHr: 48,
      restingHrMethod: "device",
      hrv: 70,
    })),
  );
  if (heuteNacht) await nacht(id, heute, heuteNacht);
  return { id, zone, heute };
}
/** Eine eigene Einheit heute. Ohne eigenen Plan gilt der Standardplan, und dessen Sonntag ist ein Ruhetag: Dann fehlt der Satz zum Training zu Recht. */
const laufHeute = (userId, date) => db.insert(plannedWorkouts).values({ userId, date, day: "Mo", title: "Lockerer Lauf", detail: "45 Min.", durationMin: 45, sessionTyp: "z1z2", slot: "am" });
async function nacht(userId, date, werte) {
  await db
    .insert(healthMetrics)
    .values({ userId, date, source: "Garmin", restingHrMethod: "device", ...werte })
    .onConflictDoUpdate({ target: [healthMetrics.userId, healthMetrics.date, healthMetrics.source], set: werte });
}
const vorStunden = (h) => new Date(Date.now() - h * 3_600_000);
const FERTIG = () => ({ sleepHours: 7.6, sleepStatus: "enhanced_confirmed_final", sleepEndAt: vorStunden(2), restingHr: 49, hrv: 68 });
const TEILNACHT = () => ({ sleepHours: 2.1, sleepStatus: "AUTO_TENTATIVE", sleepEndAt: vorStunden(4), restingHr: 66, hrv: 38 });

// ── Die reinen Regeln ──────────────────────────────────────────────────────

const HEUTE = "2026-10-01";
const um = (hh, mm) => ({ aktuelleStunde: hh, aktuelleMinute: mm, jetzt: new Date(`${HEUTE}T${String(hh - 2).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00Z`) });
const basis = { todayIso: HEUTE, schlafSignalMoeglich: true, wunschStunde: 7, wunschMinute: 0, zeitzone: "Europe/Zurich", sleepStatus: null, sleepEndAt: null, schlafNormStunden: 7.5, sleepHours: null, vorher: null };
const tag = (n, felder = {}) => ({ date: shiftIsoDate(HEUTE, -n), sleepHours: 8, sleepStatus: "enhanced_confirmed_final", restingHr: 48, restingHrMethod: "device", hrv: 70, bodyBattery: 80, ...felder });
const woche = Array.from({ length: 12 }, (_, i) => tag(i + 1));

test("Stand der Nacht: fertig, fehlt, unvollstaendig, ohne Tracking", () => {
  assert.equal(nachtStandAus([tag(0), ...woche], HEUTE), "fertig");
  assert.equal(nachtStandAus([tag(0, { sleepHours: null }), ...woche], HEUTE), "fehlt");
  assert.equal(nachtStandAus(woche, HEUTE), "fehlt", "auch ganz ohne Zeile von heute");
  assert.equal(nachtStandAus([tag(0, { sleepStatus: "AUTO_TENTATIVE" }), ...woche], HEUTE), "unvollstaendig");
  assert.equal(nachtStandAus([tag(0, { sleepHours: 3, sleepStatus: "enhanced_confirmed" }), ...woche], HEUTE), "unvollstaendig", "Teil-Scan");
  assert.equal(nachtStandAus([tag(0, { sleepHours: 3 }), ...woche], HEUTE), "fertig", "eine bestaetigte kurze Nacht ist eine kurze Nacht");
  assert.equal(nachtStandAus([tag(0, { sleepHours: null })], HEUTE), "ohne-tracking");
  assert.equal(nachtStandAus([tag(0, { sleepHours: 5, sleepStatus: null, herkunft: { sleepHours: { quelle: "Manuell" } } }), ...woche], HEUTE), "fertig", "selbst genannt");
});

test("Ohne fertige Nacht hat heute keine Nachtwerte, die Vortage und seine eigenen Angaben bleiben", () => {
  const heute = tag(0, { sleepStatus: "AUTO_TENTATIVE", restingHr: 66, hrv: 38, steps: 900, herkunft: { restingHr: { quelle: "Garmin" }, hrv: { quelle: "Manuell" } } });
  const { tage, stand } = mitFertigerNacht([heute, ...woche], HEUTE);
  assert.equal(stand, "unvollstaendig");
  assert.deepEqual([tage[0].sleepHours, tage[0].restingHr, tage[0].bodyBattery, tage[0].sleepStatus], [null, null, null, null]);
  assert.equal(tage[0].hrv, 38, "von ihm genannt");
  assert.equal(tage[0].steps, 900, "der Tag selbst bleibt");
  assert.deepEqual(tage.slice(1), woche);
  assert.equal(mitFertigerNacht([tag(0), ...woche], HEUTE).tage[0].restingHr, 48, "fertige Nacht: unveraendert");
  assert.equal(mitFertigerNacht([tag(0), ...woche], HEUTE, "unvollstaendig").tage[0].restingHr, null, "der strengere Befund des Aufrufers gilt");
});

test("Auch die Bereitschaft der Uhr von heute faellt weg, die Trainingslast nicht", () => {
  const snap = { date: HEUTE, readinessScore: 22, readinessLevel: "LOW", readinessFeedback: "wenig Schlaf", acuteLoad: 400 };
  assert.deepEqual(garminOhneNacht(snap, HEUTE, "unvollstaendig"), { ...snap, readinessScore: null, readinessLevel: null, readinessFeedback: null, respirationAvg: null, spo2Avg: null });
  assert.equal(garminOhneNacht(snap, HEUTE, "fertig"), snap);
  // Was die Uhr im Tagesstand ueber die Nacht mitschickt (lib/garminTag.ts), ebenso. Der Tag selbst bleibt.
  const tagsueber = { batterieJetzt: { um: "07:10", wert: 40 }, nickerchen: [{ um: "13:00", minuten: 25 }], stressMax: 60 };
  const nachts = { nacht: { von: "23:10", bis: "01:20", wach: [] }, hrvHoechst: 90, schlafUrteile: { dauer: "poor" }, hautAbweichungC: 1.4, atemVariation: "occasional" };
  const mitTag = { ...snap, tag: { ...tagsueber, ...nachts } };
  assert.deepEqual(garminOhneNacht(mitTag, HEUTE, "fehlt").tag, tagsueber);
  assert.equal(mitTag.tag.hautAbweichungC, 1.4, "der gespeicherte Stand bleibt unberuehrt");
  assert.equal(garminOhneNacht(mitTag, HEUTE, "fertig"), mitTag);
  assert.equal(garminOhneNacht({ ...mitTag, date: "2026-09-30" }, HEUTE, "fehlt").tag.hrvHoechst, 90, "der Stand von gestern gehoert zur Nacht davor");
});

test("Eine Aktivitaet am Morgen heisst: er ist wach — eine um 01:30 nicht", () => {
  assert.equal(aktivitaetAmMorgen([{ date: HEUTE, startedAt: `${HEUTE}T06:40:00` }], HEUTE, 4), true);
  assert.equal(aktivitaetAmMorgen([{ date: HEUTE, startedAt: `${HEUTE} 01:30:00` }], HEUTE, 4), false);
  assert.equal(aktivitaetAmMorgen([{ date: "2026-09-30", startedAt: "2026-09-30T18:00:00" }], HEUTE, 4), false);
  assert.equal(aktivitaetAmMorgen([{ date: HEUTE, startedAt: null }], HEUTE, 4), false, "ohne Startzeit kein Beleg");
});

test("Er sagt es: Uhr nicht getragen, noch nicht die ganze Nacht", () => {
  for (const text of [
    "Ich habe die Uhr in der Nacht nicht getragen",
    "hab die Uhr heute Nacht nicht angehabt, lag am Laden",
    "Habe ohne Uhr geschlafen.",
    "Die Uhr war letzte Nacht leer. Was steht heute an?",
    "Uhr nicht getragen",
    "ha d Uhr ned treit",
  ]) assert.equal(leseNachtMeldung(text, 8), "ohne_uhr", text);
  for (const text of ["Das ist noch nicht die ganze Nacht", "Die Schlafdaten sind noch nicht da", "Der Schlaf ist noch nicht komplett synchronisiert!"])
    assert.equal(leseNachtMeldung(text, 8), "unvollstaendig", text);
});

test("Kein Satz ueber die Nacht: Training ohne Uhr, Fragen, Vorhaben, Nachmittag", () => {
  for (const text of [
    "Beim Lauf hatte ich die Uhr nicht an",
    "Gestern im Gym ohne Uhr trainiert",
    "Soll ich die Uhr nachts tragen?",
    "Morgen Nacht lasse ich die Uhr weg, ich will ohne Uhr schlafen",
    "Ich habe gut geschlafen",
    "Kommen wir um 7 Uhr nicht zu spaet?",
  ]) assert.equal(leseNachtMeldung(text, 8), null, text);
  assert.equal(leseNachtMeldung("Uhr nicht getragen", 17), null, "am Nachmittag ohne Nacht-Wort: vermutlich das Training");
  assert.equal(leseNachtMeldung("Uhr letzte Nacht nicht getragen", 17), "ohne_uhr");
});

test("Die Meldung gilt, bis neue Daten da sind", () => {
  const m = { art: "unvollstaendig", am: `${HEUTE}T05:00:00Z`, schlafH: 3.2, endeAm: `${HEUTE}T02:00:00.000Z` };
  assert.equal(nachtMeldungGilt(m, { sleepHours: 3.2, sleepEndAt: `${HEUTE}T02:00:00Z` }), true);
  assert.equal(nachtMeldungGilt(m, { sleepHours: 7.4, sleepEndAt: `${HEUTE}T02:00:00Z` }), false);
  assert.equal(nachtMeldungGilt(m, { sleepHours: 3.2, sleepEndAt: `${HEUTE}T05:10:00Z` }), false);
  assert.equal(nachtMeldungGilt({ ...m, schlafH: null, endeAm: null }, { sleepHours: null }), true);
  assert.equal(nachtMeldungGilt(null, { sleepHours: null }), false);
});

test("Wann der Bericht geht: fertige Nacht, Aktivitaet, spaetester Zeitpunkt", async (t) => {
  await t.test("F-10: um 07:00 ohne abgeschlossene Aufzeichnung wartet er", () => {
    const r = pruefeAufwachen({ ...basis, ...um(7, 0), sleepHours: 2.1, sleepStatus: "AUTO_TENTATIVE" });
    assert.equal(r.bereit, false);
    assert.equal(r.nacht, "unvollstaendig");
  });
  await t.test("fertige Nacht: er geht, mit Werten", () => {
    const r = pruefeAufwachen({ ...basis, ...um(8, 0), sleepHours: 7.6, sleepStatus: "enhanced_confirmed_final", sleepEndAt: `${HEUTE}T04:50:00Z` });
    assert.deepEqual([r.bereit, r.nacht], [true, "fertig"]);
  });
  await t.test("ein Nachtende von gestern gehoert nicht zu dieser Nacht", () => {
    const r = pruefeAufwachen({ ...basis, ...um(8, 0), sleepHours: 7.6, sleepStatus: "enhanced_confirmed", sleepEndAt: "2026-09-30T04:50:00Z" });
    assert.deepEqual([r.bereit, r.nacht], [false, "unvollstaendig"]);
  });
  await t.test("ohne Einstellung bleibt es bei 11:00, dann ohne die Nacht", () => {
    assert.equal(pruefeAufwachen({ ...basis, ...um(10, 50) }).bereit, false);
    const r = pruefeAufwachen({ ...basis, ...um(11, 0) });
    assert.deepEqual([r.bereit, r.nacht], [true, "fehlt"]);
  });
  await t.test("sein spaetester Zeitpunkt gilt, nach vorn und nach hinten", () => {
    assert.equal(pruefeAufwachen({ ...basis, ...um(8, 50), spaetestensMin: 9 * 60 }).bereit, false);
    assert.equal(pruefeAufwachen({ ...basis, ...um(9, 0), spaetestensMin: 9 * 60 }).bereit, true);
    assert.equal(pruefeAufwachen({ ...basis, ...um(12, 30), spaetestensMin: 13 * 60 }).bereit, false);
    assert.equal(pruefeAufwachen({ ...basis, ...um(12, 30), spaetestensMin: 13 * 60 }).fensterZu, undefined, "das Fenster ist noch offen");
    assert.equal(pruefeAufwachen({ ...basis, ...um(13, 10), spaetestensMin: 13 * 60 }).bereit, true);
    assert.equal(pruefeAufwachen({ ...basis, ...um(6, 30), spaetestensMin: 6 * 60 }).bereit, false, "nie vor der Wunschzeit");
  });
  await t.test("eine Aktivitaet von heute: er wartet nicht mehr auf die Nacht", () => {
    const r = pruefeAufwachen({ ...basis, ...um(8, 0), aktivitaetHeute: true });
    assert.deepEqual([r.bereit, r.nacht], [true, "fehlt"]);
    assert.equal(pruefeAufwachen({ ...basis, ...um(6, 30), aktivitaetHeute: true }).bereit, false, "nicht vor der Wunschzeit");
  });
  await t.test("«Uhr nicht getragen»: es kommt keine Nacht, er wartet nicht darauf", () => {
    const r = pruefeAufwachen({ ...basis, ...um(8, 0), ohneUhr: true });
    assert.deepEqual([r.bereit, r.nacht], [true, "fehlt"]);
  });
  await t.test("ohne Schlaf-Tracking ist nichts unvollstaendig", () => {
    assert.equal(pruefeAufwachen({ ...basis, ...um(8, 0), schlafSignalMoeglich: false }).nacht, "ohne-tracking");
  });
});

test("Der fertige Text: Urteile fallen weg, der Satz zur Nacht steht genau einmal", () => {
  const boese = "Guten Morgen Lea. Dein Ruhepuls ist hoch, du bist nicht erholt. Heute steht der lockere Lauf über 45 Min an. Wie fühlst du dich erholt?";
  assert.equal(nachtUrteilImText(boese).length, 1, "die Frage an sie ist kein Urteil");
  const gut = berichtOhneNacht(boese, null);
  assert.equal(gut, `Guten Morgen Lea. ${nachtFehltSatz(null)} Heute steht der lockere Lauf über 45 Min an. Wie fühlst du dich erholt?`);
  assert.equal(berichtOhneNacht(gut, null), gut, "ein zweites Mal aendert nichts");
  const eigener = "Guten Morgen Lea. Deine Nacht ist noch nicht übertragen, die Werte reiche ich dir nach. Heute 45 Min locker.";
  assert.equal(berichtOhneNacht(eigener, null), eigener);
  assert.match(berichtOhneNacht("Heute 45 Min locker.", "ohne_uhr"), /^Von der letzten Nacht habe ich keine Werte/);
  for (const s of ["Heute ein lockerer Lauf zur Erholung, das passt gut in die Woche.", "Morgen ist Erholungstag.", "Lauf 8 h nach dem Frühstück los.", "Die Beine dürfen locker bleiben.", "Schlaf, HRV und Ruhepuls fehlen noch.", "Ob du erholt bist, kann ich ohne die Nacht nicht sagen."])
    assert.deepEqual(nachtUrteilImText(s), [], s);
  for (const s of ["Du bist gut erholt.", "Deine Erholung sieht solide aus.", "7.5 h Schlaf sind genug.", "Du hast wenig geschlafen.", "Alles im grünen Bereich.", "HRV bei 60.", "Dein Ruhepuls ist deutlich erhöht, du bist noch nicht erholt.", "Die Nacht fehlt noch, aber du bist gut erholt."])
    assert.equal(nachtUrteilImText(s).length, 1, s);
  assert.ok(sagtNachtFehlt(nachtFehltSatz(null)) && sagtNachtFehlt(nachtFehltSatz("ohne_uhr")));
  assert.equal(nachtFehltSatz(null).match(/[.!?]/g).length, 1, "ein Satz");
});

test("Nachreichen: die Werte mit seinem Schnitt, kein Urteil, einmal", () => {
  const vortage = woche.slice(0, 10);
  assert.equal(
    nachreichText({ sleepHours: 7.6, restingHr: 49, restingHrMethod: "device", hrv: 68 }, vortage),
    "Deine Nacht ist jetzt da: 7.6 h Schlaf (dein Schnitt 8), Ruhepuls 49 (dein Schnitt 48) und HRV 68 ms (dein Schnitt 70). Dein Training für heute bleibt, wie es ist.",
  );
  assert.equal(nachreichText({ sleepHours: 7 }, []), "Deine Nacht ist jetzt da: 7 h Schlaf. Dein Training für heute bleibt, wie es ist.");
  assert.equal(nachreichText({ sleepHours: 7 }, [], true), nachreichText({ sleepHours: 7 }, []));
  assert.equal(nachreichText({ sleepHours: 7 }, [], false), "Deine Nacht ist jetzt da: 7 h Schlaf.", "das Training ist gemacht");
  assert.deepEqual(nachtUrteilImText("Dein Training für heute bleibt, wie es ist."), []);
  const ja = { zustand: { date: HEUTE, ohneNacht: true }, heute: HEUTE, berichtHeuteGesendet: true, nacht: "fertig", sleepHours: 7.6, vonHand: false, ruhig: true, stunde: 13 };
  assert.equal(nachreichenFaellig(ja), true);
  for (const [name, anders] of Object.entries({
    "der Bericht hatte die Nacht": { zustand: { date: HEUTE } },
    "schon nachgereicht": { zustand: { date: HEUTE, ohneNacht: false } },
    "Zustand von gestern": { zustand: { date: "2026-09-30", ohneNacht: true } },
    "kein Bericht heute": { berichtHeuteGesendet: false },
    "noch unvollstaendig": { nacht: "unvollstaendig" },
    "waechst noch": { ruhig: false },
    "selbst genannt": { vonHand: true },
    "spaet am Abend": { stunde: 21 },
  })) assert.equal(nachreichenFaellig({ ...ja, ...anders }), false, name);
});

test("Die Zeile im Kontext: verbietet Werte und Urteil, und schweigt bei fertiger Nacht", () => {
  assert.match(nachtZeile("fehlt", { art: "ohne_uhr" }), /nicht getragen/);
  assert.match(nachtZeile("unvollstaendig", null), /noch nicht vollstaendig/);
  assert.equal(nachtZeile("fertig", null), "");
  assert.equal(nachtZeile("ohne-tracking", null), "");
});

// ── Gegen die Datenbank ────────────────────────────────────────────────────

const morgenItems = (text) => text.replace(/\n\n\[\[morgencheck:.*$/s, "");

test("F-07: «Uhr nachts nicht getragen» -> kein Leser sieht heute noch Werte der Nacht, bis neue Daten da sind", async () => {
  const { id, heute } = await konto({ heuteNacht: { ...TEILNACHT(), sleepStatus: "enhanced_confirmed_final", sleepHours: 6.9, steps: 700 } });
  assert.equal((await getHealthMetricForDate(id, heute)).sleepHours, 6.9);
  assert.equal(await merkeNachtMeldung(id, "Ich habe die Uhr in der Nacht nicht getragen"), "ohne_uhr");

  const einzel = await getHealthMetricForDate(id, heute);
  assert.deepEqual([einzel.sleepHours, einzel.restingHr, einzel.hrv, einzel.nachtMeldung?.art], [null, null, null, "ohne_uhr"]);
  const inListe = (await getHealthMetrics(id, 30)).find((h) => h.date === heute);
  assert.deepEqual([inListe.sleepHours, inListe.restingHr, inListe.hrv, inListe.steps], [null, null, null, 700]);
  const state = await loadAthleteState(id);
  assert.equal(state.nacht, "fehlt");

  const { buildAthleteContext } = await import("../lib/coach.ts");
  const text = buildAthleteContext({ ...state, plan: state.plan ?? [], compact: true });
  // Die Zeile beginnt mit dem Wochentag («- Mi 2026-12-23: …»).
  const zeile = text.split("\n").find((z) => z.includes(` ${heute}: Schlaf`));
  assert.ok(zeile, "die Zeile von heute steht im Kontext");
  assert.doesNotMatch(zeile, /6\.9|66|38/, zeile);
  assert.match(text, /Uhr in der Nacht auf heute nicht getragen/);

  await nacht(id, heute, FERTIG());
  const neu = await getHealthMetricForDate(id, heute);
  assert.deepEqual([neu.sleepHours, neu.restingHr, neu.nachtMeldung], [7.6, 49, null], "neue Daten: die Meldung ist erledigt");
});

test("F-10: Teilnacht mit hohem Ruhepuls -> kein Bericht, kein Alarm, keine Bereitschaft daraus", async () => {
  const { id, heute } = await konto({ heuteNacht: TEILNACHT() });
  const state = await loadAthleteState(id);
  assert.equal(state.nacht, "unvollstaendig");
  assert.equal(state.healthDays.find((h) => h.date === heute).restingHr, null);
  assert.deepEqual(state.alerts, []);
  // Ohne mitgegebenen Zustand laedt der Alarm die Tage selbst, mit derselben Regel.
  assert.deepEqual(await checkHealthAlerts(id), { sent: false, grund: "kein-alarm" });
  const out = await runDueProactiveWork(id);
  assert.equal(out.briefing, "wartet", out.briefingGrund);
  assert.deepEqual(telegram, []);

  // Dieselben Werte als FERTIGE Nacht warnen sehr wohl — die Sperre haengt an der Vollstaendigkeit.
  await nacht(id, heute, { ...TEILNACHT(), sleepHours: 5.2, sleepStatus: "enhanced_confirmed_final" });
  const fertig = await loadAthleteState(id);
  assert.equal(fertig.nacht, "fertig");
  assert.ok(fertig.alerts.length > 0, "Gegenprobe: Ruhepuls 66 bei 48 ist ein Hinweis");
});

test("F-10: die Hauttemperatur einer halben Nacht warnt nicht, die einer ganzen schon", async () => {
  // Die offizielle Garmin-Verbindung schickt die Abweichung im Tagesstand mit (tag.hautAbweichungC).
  const { id, heute } = await konto({ heuteNacht: { sleepHours: 2.1, sleepStatus: "AUTO_TENTATIVE", sleepEndAt: vorStunden(4) } });
  await db.insert(garminMetrics).values({ userId: id, date: heute, payload: { date: heute, tag: { hautAbweichungC: 1.4, batterieJetzt: { um: "07:10", wert: 40 } } } });
  const halb = await loadAthleteState(id);
  assert.deepEqual(halb.alerts, []);
  assert.deepEqual(halb.garmin.tag, { batterieJetzt: { um: "07:10", wert: 40 } });

  await nacht(id, heute, { sleepHours: 7.6, sleepStatus: "enhanced_confirmed_final", sleepEndAt: vorStunden(2) });
  const ganz = await loadAthleteState(id);
  assert.deepEqual(ganz.alerts.map((a) => a.key), [`handgelenk-${heute}`]);
});

test("F-10/F-11: zum spaetesten Zeitpunkt ohne Urteil, spaeter die Werte genau einmal", async () => {
  entwuerfe = [
    "Guten Morgen Lea. Dein Ruhepuls ist deutlich erhöht, du bist noch nicht erholt. Heute steht ein lockerer Lauf über 45 Min an.",
    "Guten Morgen Lea. Du bist heute nicht erholt. Heute steht ein lockerer Lauf über 45 Min an.",
  ];
  const { id, heute } = await konto({ spaetestens: "08:00", heuteNacht: TEILNACHT() });
  await laufHeute(id, heute);
  const erst = await runDueProactiveWork(id);
  assert.equal(erst.briefing, "gesendet", erst.briefingGrund);
  const bericht = telegram.find((t) => t.includes("Guten Morgen"));
  assert.equal(morgenItems(bericht).trim(), `Guten Morgen Lea. ${nachtFehltSatz(null)} Heute steht ein lockerer Lauf über 45 Min an.\n\nMit Daten von Garmin-Geräten`);
  const [anfrage] = anfragen;
  const prompt = JSON.stringify(anfrage.messages);
  assert.doesNotMatch(prompt, /Ruhepuls 66|HRV 38|Tagesstatus: /, "die Teilwerte erreichen das Modell nicht");
  assert.ok(!JSON.stringify(anfrage.tools ?? []).includes("edit_planned_workouts"), "kein Werkzeug fuer den Plan");
  assert.equal(telegram.filter((t) => /Ruhepuls|erholt/i.test(t)).length, 0, "auch kein Gesundheits-Alarm");

  const [p] = await db.select({ w: athleteProfiles.wakeState }).from(athleteProfiles).where(eq(athleteProfiles.userId, id));
  assert.equal(p.w.ohneNacht, true);
  assert.equal(p.w.gemeldetStunden, null);

  telegram.length = 0;
  await nacht(id, heute, { ...FERTIG(), sleepDetail: { score: 82, scoreLabel: "GOOD", tiefMin: 80 } });
  const zweit = await runDueProactiveWork(id);
  assert.equal(zweit.nachgereicht, "gesendet");
  assert.deepEqual(telegram, ["Deine Nacht ist jetzt da: 7.6 h Schlaf (dein Schnitt 8), Schlafscore 82, Ruhepuls 49 (dein Schnitt 48) und HRV 68 ms (dein Schnitt 70). Dein Training für heute bleibt, wie es ist.\n\nMit Daten von Garmin-Geräten"]);
  const verlauf = await db.select({ c: coachMessages.content }).from(coachMessages).where(and(eq(coachMessages.userId, id), eq(coachMessages.role, "assistant")));
  assert.ok(verlauf.some((m) => m.c.startsWith("Deine Nacht ist jetzt da")), "steht im Verlauf");

  telegram.length = 0;
  await nacht(id, heute, { sleepHours: 8.9 });
  const dritt = await runDueProactiveWork(id);
  assert.equal(dritt.nachgereicht, undefined);
  assert.equal(dritt.korrektur, undefined, "danach auch keine Korrektur mehr");
  assert.deepEqual(telegram, []);
});

test("Kommt die Nacht erst nach dem Training, sagt die Nachricht nichts mehr zum Training von heute", async () => {
  entwuerfe = ["Guten Morgen Lea. Heute steht ein lockerer Lauf über 45 Min an."];
  const { id, heute } = await konto({ spaetestens: "08:00", heuteNacht: TEILNACHT() });
  await db.insert(plannedWorkouts).values([
    { userId: id, date: heute, day: "Mo", title: "Lockerer Lauf", detail: "45 Min.", durationMin: 45, sessionTyp: "z1z2", slot: "am" },
    { userId: id, date: heute, day: "Mo", title: "Stretching", detail: "20 Min.", durationMin: 20, sessionTyp: "z1z2", slot: "pm" },
  ]);
  assert.equal((await runDueProactiveWork(id)).briefing, "gesendet");
  await db.insert(activities).values({ userId: id, date: heute, title: "Lauf", type: "running", distanceKm: 8, durationMin: 46, source: "Garmin" });
  telegram.length = 0;
  await nacht(id, heute, FERTIG());
  assert.equal((await runDueProactiveWork(id)).nachgereicht, "gesendet");
  const text = telegram.find((t) => t.startsWith("Deine Nacht ist jetzt da"));
  assert.match(text, /HRV 68 ms \(dein Schnitt 70\)\.\n\nMit Daten von/);
});

test("Im Kontext des Coachs steht nie die Bereitschaft der Uhr; auf seine Frage ja, aus einer halben Nacht auch dann nicht", async () => {
  const { buildAthleteContext, jetztBlock } = await import("../lib/coach.ts");
  const { id, heute } = await konto({ heuteNacht: TEILNACHT() });
  const state = await loadAthleteState(id);
  const garmin = { date: heute, readinessScore: 23, readinessLevel: "LOW", recoveryTimeHours: 11, tag: { hrvHoechst: 61 } };
  // Roh hinein, so wie es die beiden Chat-Wege tun: aussortiert wird im Kontext selbst.
  const text = async () => buildAthleteContext({ ...state, plan: state.plan ?? [], garmin, healthDays: await getHealthMetrics(id, 30), compact: true });
  const jetzt = async (frage) => jetztBlock(state.profile, null, { memory: [], frage }, garmin, null, null, null, null, await getHealthMetrics(id, 30));
  const nie = /Readiness|Bereitschaft 23|5-Minuten-Abschnitt 61|11 h Erholungszeit/;
  assert.doesNotMatch(await text(), nie, "halbe Nacht");
  assert.doesNotMatch(await jetzt("Wie ist meine Bereitschaft?"), /Bereitschaft 23/, "halbe Nacht, auch auf Frage");

  await nacht(id, heute, FERTIG());
  assert.doesNotMatch(await text(), nie, "ganze Nacht: im Kontext nur seine eigene Erholung (R-142)");
  assert.doesNotMatch(await jetzt("Was steht heute an?"), nie, "ungefragt nicht");
  assert.match(await jetzt("Wie ist meine Bereitschaft?"), /Bereitschaft 23\/100, Stufe niedrig, noch 11 h Erholungszeit/, "auf seine Frage");
});

test("Aendert sich der Schlafwert nach dem Bericht, stehen in der Korrektur die Zahl und seine Erholung, kein Urteil (R-142)", async () => {
  const { ladeErholung } = await import("../lib/erholungLaden.ts");
  const { erholungText } = await import("../lib/readiness.ts");
  const { id, heute } = await konto({ heuteNacht: FERTIG() });
  await laufHeute(id, heute);
  await db
    .update(athleteProfiles)
    .set({ morningBriefingLastSentDate: heute, wakeState: { date: heute, sleepHours: 5.2, sleepStatus: "enhanced_confirmed_final", seenAt: vorStunden(1).toISOString(), gemeldetStunden: 5.2 } })
    .where(eq(athleteProfiles.userId, id));
  const erholung = erholungText((await ladeErholung(id)).erholung);
  assert.match(erholung, /^Erholung \d+\/100 \(/);
  const out = await runDueProactiveWork(id);
  assert.equal(out.korrektur, "gesendet", JSON.stringify(out));
  assert.deepEqual(telegram.filter((t) => t.startsWith("Kurze Korrektur")), [
    `Kurze Korrektur: heute Morgen hatte ich nur einen Teil-Scan — deine Uhr hatte noch nicht fertig synchronisiert. Statt 5.2 h waren es 7.6 h Schlaf. Mit dem neuen Wert: ${erholung}. Dein Training für heute bleibt, wie es ist.\n\nMit Daten von Garmin-Geräten`,
  ]);
});

test("Nachgereicht wird mit der Quelle jedes Werts: Schlaf aus Apple Health, Ruhepuls von der Garmin-Uhr", async () => {
  const { id, heute } = await konto();
  await db.update(athleteProfiles).set({ morningBriefingLastSentDate: heute, wakeState: { date: heute, ohneNacht: true } }).where(eq(athleteProfiles.userId, id));
  await nacht(id, heute, { restingHr: 49 });
  await db.insert(healthMetrics).values({ userId: id, date: heute, source: "Apple Health", sleepHours: 7.6, sleepEndAt: vorStunden(2) });
  const out = await runDueProactiveWork(id);
  assert.equal(out.nachgereicht, "gesendet", JSON.stringify(out));
  const text = telegram.find((t) => t.startsWith("Deine Nacht ist jetzt da"));
  assert.match(text, /7\.6 h Schlaf .*Ruhepuls 49 /);
  assert.match(text, /Mit Daten von Garmin-Geräten$/, "der Ruhepuls stammt von der Uhr, auch wenn der Schlaf es nicht tut");
});

test("Eine Aktivitaet am Morgen loest den Bericht aus, auch ohne Nacht", async () => {
  entwuerfe = ["Guten Morgen Lea. Schön, dass du schon unterwegs warst."];
  const { id, zone, heute } = await konto();
  const { hour, minute } = currentTimeIn(zone);
  assert.ok(hour === 9 || hour === 10, `${zone}: ${hour} Uhr`);
  await db.insert(activities).values({
    userId: id, source: "Garmin", externalId: `n-${id}`, date: heute, type: "Laufen", title: "Morgenlauf",
    distanceKm: 6, durationMin: 36, avgHr: 138, startedAt: `${heute}T07:${String(minute).padStart(2, "0")}:00`,
  });
  const out = await runDueProactiveWork(id);
  assert.equal(out.briefing, "gesendet", out.briefingGrund);
  assert.ok(telegram.some((t) => t.includes(nachtFehltSatz(null))), telegram.join("|"));
});

test("Wächter: beide Chat-Wege hören die Meldung vor dem Laden der Nacht, und das Dashboard rechnet ohne die Teilnacht", () => {
  const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  for (const [datei, ruf] of [["lib/chatbot.ts", "await merkeNachtMeldung(userId, userText)"], ["app/api/coach/route.ts", "await merkeNachtMeldung(user.sub, lastUserMessage.content)"]]) {
    const q = lies(datei);
    const hoert = q.indexOf(ruf);
    assert.ok(hoert > 0, `${datei}: hört «Uhr nicht getragen»`);
    assert.ok(hoert < q.indexOf("HEALTH_CONTEXT_DAYS)", hoert) && !q.slice(0, hoert).includes("HEALTH_CONTEXT_DAYS)"), `${datei}: bevor die Gesundheitstage geladen sind`);
  }
  assert.match(lies("app/page.tsx"), /ladeErholung\(user\.sub, \{/, "die Startseite nimmt denselben Wert wie der Coach");
  assert.match(lies("lib/erholungLaden.ts"), /mitFertigerNacht\(/, "und der rechnet ohne die Teilnacht");
});
