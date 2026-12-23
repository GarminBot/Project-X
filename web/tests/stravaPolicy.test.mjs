// Stravas API-Policy (Fassung vom 01.06.2026), soweit der Code sie halten kann.
//
// Am 10.12.2026 lehnte Strava den Antrag auf mehr Plaetze ab. Nachgelesen und
// behoben (lib/stravaLoeschung.ts, REGELN.md «Strava»):
//   2.5 / 7.4  Freigabe entzogen -> alle Strava-Daten weg, schriftlich bestaetigt.
//              Vorher nahm der Webhook nur die Verbindung weg.
//   6.3        Bei Strava geloeschte Aktivitaet -> hier innert 48 Stunden weg.
//              Vorher ignoriert.
//   7.3 / 2.1  Datenschutzerklaerung und Offenlegung vor dem Verbinden nennen
//              Daten, Weg, Widerruf, Loeschen und die Bestaetigung.
//   Effizienz  Webhook statt Polling: der Hintergrund fragt Strava hoechstens
//              alle sechs Stunden (vorher alle zehn Minuten je Athlet).
// Und weil Strava seine Ereignisse nicht signiert: geloescht wird nur, wenn
// Strava auf Nachfrage nicht bestaetigt, dass es noch da ist.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  for (const name of ["DATABASE_URL", "ENCRYPTION_KEY"]) {
    if (zeile.startsWith(`${name}=`) && !process.env[name]) process.env[name] = zeile.slice(name.length + 1).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test schreibt Konten und Aktivitaeten — nur gegen eine lokale Datenbank.");
}
// Ohne Messenger und ohne Mailversand landet die Bestaetigung nur im Chat.
delete process.env.TELEGRAM_BOT_TOKEN;
delete process.env.RESEND_API_KEY;

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
// a steht vor b, und BEIDE stehen da. Ein blosses indexOf(a) < indexOf(b) ist
// auch wahr, wenn a fehlt (-1): die Gegenprobe ohne Rueckfrage blieb so gruen.
const vorher = (text, a, b) => {
  const i = text.indexOf(a);
  const j = text.indexOf(b);
  return i >= 0 && j > i;
};

const { db } = await import("../db/index.ts");
const { users, connections, activities, coachMessages } = await import("../db/schema.ts");
const { and, eq } = await import("drizzle-orm");
const { encrypt } = await import("../lib/vault.ts");
const L = await import("../lib/stravaLoeschung.ts");
const { stravaFreigabeLebt, stravaAktivitaetBesteht, STRAVA_LISTE_GRENZE } = await import("../lib/strava.ts");
const { autoSyncAbstandMs, STRAVA_NETZ_ABSTAND_MS } = await import("../lib/sync.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
// Relativ statt fest: aelter als sieben Tage loescht der Takt (und tests/stravaGrenze.test.mjs) sie weg.
const vor = (n) => shiftIsoDate(todayIsoZurich(), -n);

const echtesFetch = globalThis.fetch;
const angelegt = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of angelegt) await db.delete(users).where(eq(users.id, id));
});

/** Strava im Kleinen: `antworten` bildet einen Pfad auf einen Status ab. */
function strava(antworten) {
  const aufrufe = [];
  globalThis.fetch = async (url) => {
    const pfad = new URL(String(url)).pathname.replace(/^\/api\/v3/, "");
    aufrufe.push(pfad);
    const status = antworten[pfad];
    if (status === "netz") throw new TypeError("fetch failed");
    return new Response(JSON.stringify({ id: 1 }), { status: status ?? 404, headers: { "content-type": "application/json" } });
  };
  return aufrufe;
}

let nr = 0;
async function athlet() {
  nr++;
  const [u] = await db
    .insert(users)
    .values({ email: `strava-policy-${nr}-${Date.now()}@example.invalid`, name: "Policy" })
    .returning({ id: users.id });
  angelegt.push(u.id);
  await db.insert(connections).values({
    userId: u.id,
    provider: "strava",
    externalId: String(880000 + nr),
    accessTokenEnc: encrypt("tok"),
    // Gueltig, damit frischesToken nicht erneuert.
    expiresAt: new Date(Date.now() + 3_600_000),
  });
  return u.id;
}
async function einheit(userId, source, externalId, date) {
  await db.insert(activities).values({ userId, source, externalId: `${externalId}`, date, title: "Lauf", type: "Lauf", distanceKm: 10, durationMin: 50 });
}
const kennungen = async (userId, source) =>
  (await db.select({ k: activities.externalId }).from(activities).where(and(eq(activities.userId, userId), eq(activities.source, source))))
    .map((z) => z.k)
    .sort();

// ── Rein ─────────────────────────────────────────────────────────────────

test("Abgleich: nur eine vollstaendige, nicht leere Liste darf etwas als geloescht ausweisen", () => {
  assert.deepEqual(L.fehlendeStravaKennungen(["1", "2", "3"], ["1", "3"]), ["2"]);
  assert.deepEqual(L.fehlendeStravaKennungen(["1"], []), [], "eine leere Antwort sieht aus wie eine Stoerung");
  const voll = Array.from({ length: STRAVA_LISTE_GRENZE }, (_, i) => String(i + 10));
  assert.deepEqual(L.fehlendeStravaKennungen(["1"], voll), [], "an der Seitengrenze kann die Liste abgeschnitten sein");
  // Zwei Tage Rand gegen die Zeitzone: after ist UTC, das Datum Ortszeit.
  assert.equal(L.abgleichAb(Date.UTC(2026, 11, 1) / 1000), "2026-12-03");
});

test("die Rueckfrage bei Strava: nur eine 2xx-Antwort heisst «noch da»", async () => {
  strava({ "/athlete": 200, "/activities/5": 200, "/activities/6": 404, "/activities/7": 403 });
  assert.equal(await stravaFreigabeLebt("tok"), true);
  assert.equal(await stravaAktivitaetBesteht("tok", "5"), true);
  assert.equal(await stravaAktivitaetBesteht("tok", "6"), false, "404: geloescht");
  assert.equal(await stravaAktivitaetBesteht("tok", "7"), false, "403: privat ohne Freigabe (Policy 7.1)");
  strava({ "/athlete": 401 });
  assert.equal(await stravaFreigabeLebt("tok"), false, "401: Freigabe entzogen");
  strava({ "/athlete": 429 });
  assert.equal(await stravaFreigabeLebt("tok"), false, "ein 429 wirft hier nicht");
  strava({ "/athlete": "netz" });
  assert.equal(await stravaFreigabeLebt("tok"), false, "eine Stoerung wirft nicht");
  const aufrufe = strava({});
  assert.equal(await stravaAktivitaetBesteht("tok", "../athlete"), false);
  assert.deepEqual(aufrufe, [], "eine Kennung, die keine ist, geht nie an Strava");
});

test("Webhook statt Polling: Strava hoechstens alle sechs Stunden aus dem Hintergrund", () => {
  assert.equal(STRAVA_NETZ_ABSTAND_MS, 6 * 60 * 60 * 1000);
  assert.equal(autoSyncAbstandMs("strava"), STRAVA_NETZ_ABSTAND_MS);
  assert.equal(autoSyncAbstandMs("garmin"), 4 * 60 * 1000, "die anderen Quellen behalten ihren Takt");
  const sync = lies("../lib/sync.ts");
  assert.match(sync, /minAbstandMs: opts\.force \? 0 : autoSyncAbstandMs\(provider\)/, "der Dispatcher nimmt den Takt nicht aus autoSyncAbstandMs");
  // Der Abgleich steht direkt nach dem Speichern, mit demselben Fenster.
  const s = sync.slice(sync.indexOf("export async function syncStravaForUser"));
  assert.ok(
    vorher(s, "await upsertActivities(userId, items);", "await gleicheStravaLoeschungenAb(userId, geholt.map((i) => i.externalId), afterUnix);"),
    "der Abgleich nach dem Abruf fehlt",
  );
});

test("der Webhook loescht nur nach Rueckfrage — und nie direkt", () => {
  const r = lies("../app/api/webhooks/strava/route.ts");
  assert.doesNotMatch(r, /deleteConnection\(/, "der Webhook nimmt die Verbindung wieder ohne Daten weg");
  assert.match(r, /event\?\.aspect_type === "delete"/, "Loesch-Ereignisse werden ignoriert (Policy 6.3)");
  const entzug = r.slice(r.indexOf("if (deauthorized) {", r.indexOf("after(")));
  assert.ok(vorher(entzug, "if (!(await stravaEntzugBestaetigt(userId))) {", "await loescheStravaNachEntzug(userId);"), "Entzug ohne Rueckfrage");
  // Das Loesch-Ereignis kommt durch den Zaehler und loest die Loeschung aus.
  assert.match(r, /if \(newActivity \|\| deauthorized \|\| geloeschteAktivitaet\) \{/, "Loesch-Ereignisse erreichen after() nicht");
  assert.match(r, /if \(geloeschteAktivitaet\) \{\s*const weg = await loescheBeiStravaGeloeschte\(userId, String\(event!\.object_id\)\);/);
  // Das Trennen bei uns bestaetigt ebenfalls, NACH dem Loeschen.
  const t = lies("../lib/verbindungTrennen.ts");
  const tr = t.slice(t.indexOf("export async function trenneVerbindung"));
  assert.ok(vorher(tr, "await loescheVerbindungUndDaten(userId, provider);", 'bestaetigeStravaLoeschung(userId, "getrennt", stravaVerbindungId)'));
});

test("Datenschutzerklaerung: ein Abschnitt zu Strava mit allem, was Policy 2.1 und 7.3 verlangen", () => {
  const ds = lies("../content/datenschutz.md");
  const abschnitt = ds.split(/^## /m).find((s) => s.startsWith("Daten von Strava")) ?? "";
  assert.ok(abschnitt, "Abschnitt „Daten von Strava“ fehlt");
  for (const s of [
    "auch die privaten",
    "meldet Strava von selbst",
    // Seit dem 23.12.2026 (lib/stravaGrenze.ts): zwei Zwecke, kein Modell, sieben Tage.
    "genau zwei Dinge",
    "Daten von Strava gehen nie an ein Sprachmodell",
    "Nur du siehst sie",
    "Nach sieben Tagen löscht Sniixx sie von selbst",
    "Einstellungen › Meine Apps",
    "bestätigt dir das",
    "spätestens nach 48 Stunden",
    "https://www.strava.com/legal/privacy",
  ]) {
    assert.ok(abschnitt.includes(s), `Strava-Abschnitt ohne „${s}“`);
  }
  // Was die Erklaerung zusagt, muss der Code halten.
  assert.match(abschnitt, /höchstens alle sechs Stunden/);
  assert.equal(STRAVA_NETZ_ABSTAND_MS / 3_600_000, 6);
});

test("Bestaetigungstexte: sagen, dass geloescht ist, und bleiben fest", () => {
  for (const anlass of ["getrennt", "entzogen"]) {
    const t = L.stravaLoeschText(anlass);
    assert.match(t, /Ich habe alles gelöscht, was Sniixx von Strava hatte/);
    assert.match(t, /Bei Strava selbst bleibt alles, wie es war\./);
  }
  assert.match(L.stravaLoeschText("entzogen"), /bei Strava den Zugriff entzogen/);
});

// ── Gegen die lokale Datenbank ───────────────────────────────────────────

test("Entzug: ein gefaelschtes Ereignis loescht nichts, ein echtes alles von Strava — und bestaetigt", async () => {
  const id = await athlet();
  await einheit(id, "Strava", 7001, vor(1));
  await einheit(id, "Garmin", "garmin-7001", vor(1));

  strava({ "/athlete": 200 });
  assert.equal(await L.stravaEntzugBestaetigt(id), false, "die Freigabe lebt — das Ereignis war gefaelscht");

  strava({ "/athlete": 401 });
  assert.equal(await L.stravaEntzugBestaetigt(id), true);
  await L.loescheStravaNachEntzug(id);

  const conn = await db.select().from(connections).where(and(eq(connections.userId, id), eq(connections.provider, "strava")));
  assert.equal(conn.length, 0, "die Verbindung steht noch");
  assert.deepEqual(await kennungen(id, "Strava"), [], "die Strava-Einheiten stehen noch (Policy 2.5, 7.4)");
  assert.deepEqual(await kennungen(id, "Garmin"), ["garmin-7001"], "Garmin gehoert nicht Strava");
  const chat = await db.select({ text: coachMessages.content }).from(coachMessages).where(eq(coachMessages.userId, id));
  assert.ok(chat.some((m) => /bei Strava den Zugriff entzogen/.test(m.text)), "keine schriftliche Bestaetigung im Chat");
});

test("eine Bestaetigung je Verbindung: Trennen bei uns und das Echo von Strava schicken nicht zweimal", async () => {
  // Trennen bei uns zieht die Freigabe bei Strava zurueck, Strava meldet darauf
  // "Zugriff entzogen". Kommt das vor dem Loeschen an, laufen beide Wege.
  const id = await athlet();
  const [conn] = await db.select({ id: connections.id }).from(connections).where(and(eq(connections.userId, id), eq(connections.provider, "strava")));
  await L.bestaetigeStravaLoeschung(id, "getrennt", conn.id);
  await L.bestaetigeStravaLoeschung(id, "entzogen", conn.id);
  const chat = await db.select({ text: coachMessages.content }).from(coachMessages).where(eq(coachMessages.userId, id));
  assert.equal(chat.filter((m) => /Ich habe alles gelöscht, was Sniixx von Strava hatte/.test(m.text)).length, 1);
  assert.match(chat[0].text, /Strava ist getrennt/, "der erste Weg gewinnt");
});

test("eine bei Strava geloeschte Aktivitaet: weg nach Rueckfrage, bleibt, wenn Strava sie noch hat", async () => {
  const id = await athlet();
  await einheit(id, "Strava", 111, vor(2));
  await einheit(id, "Strava", 222, vor(1));

  const aufrufe = strava({ "/activities/222": 200 });
  assert.equal(await L.loescheBeiStravaGeloeschte(id, "111"), true);
  assert.equal(await L.loescheBeiStravaGeloeschte(id, "222"), false, "Strava hat sie noch — gefaelschtes Ereignis");
  assert.equal(await L.loescheBeiStravaGeloeschte(id, "333"), false);
  assert.deepEqual(await kennungen(id, "Strava"), ["222"]);
  assert.ok(!aufrufe.includes("/activities/333"), "fuer eine Aktivitaet, die wir nicht haben, keine Anfrage an Strava");
});

test("Abgleich nach dem Abruf: was im Fenster fehlt, ist weg; davor und bei leerer Antwort bleibt alles", async () => {
  const id = await athlet();
  await einheit(id, "Strava", 411, vor(1));
  await einheit(id, "Strava", 422, vor(0));
  await einheit(id, "Strava", 499, vor(5));
  // Das Fenster beginnt vor fuenf Tagen, verglichen wird ab vor drei (zwei Tage Rand).
  const afterUnix = Date.parse(`${vor(5)}T00:00:00Z`) / 1000;

  assert.equal(await L.gleicheStravaLoeschungenAb(id, [], afterUnix), 0);
  assert.deepEqual(await kennungen(id, "Strava"), ["411", "422", "499"], "eine leere Antwort hat etwas geloescht");

  assert.equal(await L.gleicheStravaLoeschungenAb(id, ["411"], afterUnix), 1);
  assert.deepEqual(await kennungen(id, "Strava"), ["411", "499"], "vor dem Fenster bleibt, im Fenster Fehlendes ist weg");
});
