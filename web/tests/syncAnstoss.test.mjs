// Der Sync-Anstoss und die Apple-Nacht ohne Stabilitaets-Wartezeit.
//
// Der Fall (Apple-Watch-Athlet, Morgenzeit 07:15, wach um 05-06 Uhr): die
// Morgennachricht wartete auf eine Nacht, die nur die Sync-App bringen kann —
// an den Tagen mit Protokoll kam sie beim Oeffnen der App, im Median kam die
// Nachricht um 09:15. Entschieden (01.10.2026): zur Morgenzeit ein kurzer
// Anstoss, die App zu oeffnen, NUR mit Wach-Beleg; die volle Nachricht kommt,
// sobald die Nacht da ist — und dann ohne die 20-30 Minuten Wartezeit, weil
// die Watch die Nacht am Stueck nach dem Aufwachen schreibt.
//
// Erster Teil: die reinen Regeln. Zweiter Teil: der echte proaktive Lauf gegen
// die lokale Datenbank mit abgefangenem Telegram.
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const { anstossLage, anstossText, schlafNurVomIphone, wachBeleg } = await import("../lib/syncAnstoss.ts");
const { pruefeAufwachen } = await import("../lib/engines/wake.ts");

const HEUTE = "2026-10-01";
const ZONE = "Europe/Zurich";
// Zuerich im Sommer = UTC+2.
const utc = (hhmm) => new Date(`${HEUTE}T${String(Number(hhmm.slice(0, 2)) - 2).padStart(2, "0")}:${hhmm.slice(3)}:00Z`);

// ── Der echte Lauf gegen die lokale Datenbank ──────────────────────────────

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
process.env.TELEGRAM_BOT_TOKEN = "123:syncanstoss";

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, healthMetrics, connections, coachMessages } = await import("../db/schema.ts");
const { and, eq } = await import("drizzle-orm");
const { runDueProactiveWork } = await import("../lib/proactive.ts");
const { todayIsoIn, shiftIsoDate } = await import("../lib/time.ts");

const echtesFetch = globalThis.fetch;
const telegram = [];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    const body = JSON.parse(init?.body ?? "{}");
    return json({ model: body.model, provider: "TestProvider", choices: [{ message: { content: "{}" }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 2 } });
  }
  if (u.startsWith("https://api.telegram.org/")) {
    const methode = u.split("/").pop();
    if (methode === "sendMessage") telegram.push(JSON.parse(init?.body ?? "{}"));
    return json({ ok: true, result: methode === "sendMessage" ? { message_id: 1 } : true });
  }
  throw new Error(`Kein Netz im Test: ${u}`);
};
beforeEach(() => {
  telegram.length = 0;
});

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

/**
 * Eine Zone, in der es JETZT 07:xx Uhr ist (Etc/GMT-N heisst UTC+N), und eine Morgenzeit
 * hoechstens 15 Minuten davor: seit dem 17.11.2026 wartet der Gruss nur noch eine Stunde
 * auf die Nacht, und nur in dieser Stunde ist ein Anstoss moeglich.
 */
function morgenZone() {
  let versatz = (((7 - new Date().getUTCHours()) % 24) + 24) % 24;
  if (versatz > 14) versatz -= 24;
  return versatz === 0 ? "Etc/GMT" : `Etc/GMT${versatz > 0 ? "-" : "+"}${Math.abs(versatz)}`;
}
const morgenZeit = () => `07:${String(Math.max(0, new Date().getUTCMinutes() - 15)).padStart(2, "0")}`;

async function konto({ lieferungVorMin = 90, garminSchlaf = false, briefing = true, nachtHeute = null } = {}) {
  const id = randomUUID();
  konten.push(id);
  const zone = morgenZone();
  const heute = todayIsoIn(zone);
  await db.insert(users).values({ id, email: `syncanstoss-${id}@test.invalid`, name: "Robin Test" });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "fussball",
    level: "amateur",
    coachIntroCompleted: true,
    timezone: zone,
    morningBriefingTime: morgenZeit(),
    morningBriefingEnabled: briefing,
    lastBackgroundCheckAt: new Date(),
  });
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(4_300_000 + konten.length) });
  await db.insert(connections).values({
    userId: id,
    provider: "apple_health",
    meta: {
      syncApp: { letzterLauf: { at: new Date().toISOString(), app: "0.1.1" }, protokoll: [], builds: {} },
      ...(lieferungVorMin != null ? { letzteLieferung: { at: new Date(Date.now() - lieferungVorMin * 60_000).toISOString(), anzahl: 131 } } : {}),
    },
  });
  // Die letzten Naechte kamen von der Watch ueber die Sync-App.
  await db.insert(healthMetrics).values([1, 2, 3].map((n) => ({ userId: id, date: shiftIsoDate(heute, -n), source: "Apple Health", sleepHours: 6.5 })));
  if (garminSchlaf) await db.insert(healthMetrics).values({ userId: id, date: shiftIsoDate(heute, -1), source: "Garmin", sleepHours: 6.6 });
  if (nachtHeute) await db.insert(healthMetrics).values({ userId: id, date: heute, source: "Apple Health", sleepHours: nachtHeute.stunden, sleepEndAt: nachtHeute.ende });
  return { id, zone };
}


// Alle top-level awaits (Importe, Netz-Faenger, after) stehen VOR dem ersten
// test(): sonst laufen die reinen Tests schon, waehrend das Modul noch wartet,
// die Wurzel gilt als fertig, und ein spaeter registriertes after() laeuft
// sofort — es stellte das echte fetch wieder her und loeschte keine Konten.

// ── Die reinen Regeln ──────────────────────────────────────────────────────

test("Regeln: wann der Anstoss kommt", async (t) => {
  await t.test("nur, wenn die Nacht AUSSCHLIESSLICH ueber die Sync-App kommt", () => {
    assert.equal(schlafNurVomIphone({ syncAppGekoppelt: true, schlafQuellen: ["Apple Health"] }), true);
    assert.equal(schlafNurVomIphone({ syncAppGekoppelt: true, schlafQuellen: ["Apple Health", "Garmin"] }), false, "eine Uhr mit eigener Cloud");
    assert.equal(schlafNurVomIphone({ syncAppGekoppelt: false, schlafQuellen: ["Apple Health"] }), false, "Kurzbefehl statt Sync-App");
    assert.equal(schlafNurVomIphone({ syncAppGekoppelt: true, schlafQuellen: [] }), false);
  });

  await t.test("Wach-Beleg: Lieferung der Sync-App oder eigene Nachricht, heute ab 04:00", () => {
    // Der 01.10.: die Sync-App lieferte um 06:02 (iPhone entsperrt).
    assert.deepEqual(wachBeleg({ heuteIso: HEUTE, zeitzone: ZONE, letzteLieferung: utc("06:02").toISOString() }), { art: "iphone", minuten: 6 * 60 + 2 });
    assert.deepEqual(
      wachBeleg({ heuteIso: HEUTE, zeitzone: ZONE, letzteLieferung: utc("07:40"), eigeneNachrichten: [utc("05:31")] }),
      { art: "nachricht", minuten: 5 * 60 + 31 },
      "der frueheste Beleg zaehlt",
    );
    assert.equal(wachBeleg({ heuteIso: HEUTE, zeitzone: ZONE, letzteLieferung: "2026-09-30T21:41:00Z" }), null, "gestern 23:41 ist kein Beleg fuer heute");
    assert.equal(wachBeleg({ heuteIso: HEUTE, zeitzone: ZONE, eigeneNachrichten: [utc("03:30")] }), null, "vor 04:00 ist niemand aufgestanden");
    assert.equal(wachBeleg({ heuteIso: HEUTE, zeitzone: ZONE }), null);
  });

  const basis = { untergrenzeMin: 7 * 60 + 15, schlafHeute: null, morgennachrichtBereit: false, fensterZu: false, beleg: { art: "iphone", minuten: 362 } };
  await t.test("der Produktionsfall: 07:20, Nacht fehlt, iPhone seit 06:02 entsperrt -> faellig", () => {
    const r = anstossLage({ ...basis, jetztMin: 7 * 60 + 20 });
    assert.equal(r.faellig, true, r.grund);
    assert.match(r.grund, /wach seit 06:02/);
  });
  await t.test("ohne Wach-Beleg kein Anstoss — er schlaeft womoeglich (20.09.: Nachtende 10:49)", () => {
    const r = anstossLage({ ...basis, jetztMin: 7 * 60 + 20, beleg: null });
    assert.equal(r.faellig, false);
    assert.match(r.grund, /nicht nachweislich wach/);
  });
  await t.test("nicht vor der Morgenzeit, nicht wenn die Nacht da ist, nicht wenn die Nachricht ohnehin geht", () => {
    assert.equal(anstossLage({ ...basis, jetztMin: 7 * 60 }).faellig, false);
    assert.equal(anstossLage({ ...basis, jetztMin: 8 * 60, schlafHeute: 6.2 }).faellig, false);
    assert.equal(anstossLage({ ...basis, jetztMin: 11 * 60, morgennachrichtBereit: true }).faellig, false);
    assert.equal(anstossLage({ ...basis, jetztMin: 13 * 60, fensterZu: true }).faellig, false);
  });
  await t.test("der Text: kurz, mit Vorname, ohne App-Namen (bis zum Update heisst sie noch 'AI-Coach Sync')", () => {
    assert.match(anstossText("Robin"), /^Guten Morgen, Robin! .*Sync-App/);
    assert.match(anstossText(null), /^Guten Morgen! /);
    assert.doesNotMatch(anstossText("Robin"), /Sniixx Sync|AI-Coach Sync/);
  });
});

test("Aufwach-Pruefung: eine Apple-Nacht ist fertig, sobald sie da ist", async (t) => {
  const robin = { todayIso: HEUTE, zeitzone: ZONE, schlafSignalMoeglich: true, wunschStunde: 7, wunschMinute: 15, sleepStatus: null, schlafNormStunden: 6.6 };
  const um = (hhmm) => ({ aktuelleStunde: Number(hhmm.slice(0, 2)), aktuelleMinute: Number(hhmm.slice(3)), jetzt: utc(hhmm) });

  await t.test("25.09.: Nacht um 09:17 da (Ende 06:00) — beim ersten Sehen bereit, nicht erst 09:41", () => {
    // Morgenzeit 08:30 statt 07:15: seit dem 17.11.2026 wartet der Gruss nur eine Stunde, und um
    // 09:20 laege 07:15 schon ausserhalb. Die Gegenprobe ohne die Angabe braucht die Wartezeit.
    const spaeter = { ...robin, wunschStunde: 8, wunschMinute: 30 };
    const r = pruefeAufwachen({ ...spaeter, ...um("09:20"), sleepHours: 6.65, sleepEndAt: utc("06:00"), vorher: null, nachtAmStueck: true });
    assert.equal(r.bereit, true, r.grund);
    const vorher = pruefeAufwachen({ ...spaeter, ...um("09:20"), sleepHours: 6.65, sleepEndAt: utc("06:00"), vorher: null });
    assert.equal(vorher.bereit, false, "ohne die Angabe wartete der erste Lauf");
    assert.match(vorher.grund, /wächst noch/);
  });
  await t.test("Nachtende erst 10 Minuten her: er bleibt noch 20 Minuten ungestoert", () => {
    const r = pruefeAufwachen({ ...robin, ...um("07:20"), sleepHours: 7.1, sleepEndAt: utc("07:10"), vorher: null, nachtAmStueck: true });
    assert.equal(r.bereit, false);
  });
  await t.test("ein Nachtende von gestern zaehlt nicht als fertige Nacht von heute", () => {
    const r = pruefeAufwachen({ ...robin, ...um("08:00"), sleepHours: 6.5, sleepEndAt: "2026-09-30T04:00:00Z", vorher: null, nachtAmStueck: true });
    assert.equal(r.bereit, false, r.grund);
  });
  await t.test("ein verdaechtig kurzer Wert wartet weiterhin (Uhr am Ladegeraet, Teil der Nacht fehlt)", () => {
    const r = pruefeAufwachen({ ...robin, ...um("08:00"), sleepHours: 3.2, sleepEndAt: utc("06:00"), vorher: null, nachtAmStueck: true });
    assert.equal(r.bereit, false);
  });
});

// ── Gegen die Datenbank ────────────────────────────────────────────────────

test("Proaktiver Lauf: Anstoss zur Morgenzeit, genau einmal, nur mit Wach-Beleg", async (t) => {
  await t.test("Nacht fehlt, iPhone vor 90 Min entsperrt: ein Anstoss per Telegram, im Verlauf, dann nicht nochmals", async () => {
    const { id, zone } = await konto();
    const out = await runDueProactiveWork(id);
    assert.match(out.syncAnstoss ?? "", /^gesendet/, `Zone ${zone}: ${out.syncAnstoss} / ${out.briefingGrund}`);
    assert.equal(out.briefing, "wartet", "die Morgennachricht selbst wartet weiter auf die Nacht");
    const anstoesse = telegram.filter((m) => /Sync-App/.test(m.text ?? ""));
    assert.equal(anstoesse.length, 1);
    assert.match(anstoesse[0].text, /^Guten Morgen, Robin!/);
    const verlauf = await db.select().from(coachMessages).where(and(eq(coachMessages.userId, id), eq(coachMessages.role, "assistant")));
    assert.ok(verlauf.some((m) => /Sync-App/.test(m.content)), "steht im Verlauf");
    telegram.length = 0;
    const zweiter = await runDueProactiveWork(id);
    assert.match(zweiter.syncAnstoss ?? "", /^schon-gesendet/, "kein zweiter Anstoss — und auf /admin steht warum");
    assert.equal(telegram.filter((m) => /Sync-App/.test(m.text ?? "")).length, 0);
  });

  await t.test("kein Wach-Beleg (keine Lieferung heute, keine Nachricht): wartet, nichts geht raus", async () => {
    const { id } = await konto({ lieferungVorMin: null });
    const out = await runDueProactiveWork(id);
    assert.match(out.syncAnstoss ?? "", /^wartet .*nicht nachweislich wach/);
    assert.equal(telegram.length, 0);
  });

  await t.test("Schlaf kommt auch von Garmin: kein Thema, keine Zeile", async () => {
    const { id } = await konto({ garminSchlaf: true });
    const out = await runDueProactiveWork(id);
    assert.equal(out.syncAnstoss, undefined);
    assert.equal(telegram.length, 0);
  });

  await t.test("die Nacht ist da (Ende vor 3 h, am Stueck): kein Anstoss, die Morgennachricht ist sofort frei", async () => {
    const { id } = await konto({ briefing: false, nachtHeute: { stunden: 6.6, ende: new Date(Date.now() - 3 * 3_600_000) } });
    const out = await runDueProactiveWork(id);
    assert.equal(out.syncAnstoss, undefined);
    assert.match(out.briefingGrund, /abgeschlossen, seit \d+ Min wach/, out.briefingGrund);
  });
});
