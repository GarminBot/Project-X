// Die Strava-Beschreibung nach dem Training gegen die lokale Datenbank — mit
// abgefangenem Strava.
//
// Geprueft wird der ECHTE Weg (lib/stravaBeschreibungAblauf.ts): Schalter,
// Schreibrecht, Zuordnung zur geplanten Einheit ueber comparePlanToActual,
// atomare Reservierung, frisches Lesen, nur unseren Block tauschen, vermerken.
// Und einmal ganz von vorn ueber syncAllProviders, damit der Ausloeser nicht
// nur behauptet, sondern gelaufen ist.
//
// Strava ist ein kleines Gedaechtnis (Kennung -> Beschreibung). Stoerungen
// (401, 404, 429, 500) lassen sich je Kennung einstellen; jede Anfrage wird
// mitgeschrieben, damit "kein zweiter Block" auch "kein zweites PUT" heisst.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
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
// Kein Modellschluessel: die Rueckmeldung nach dem Training im Sync-Durchgang
// unten bricht damit vor jedem Modellaufruf ab.
delete process.env.OPENROUTER_API_KEY;
delete process.env.ANTHROPIC_API_KEY;

// Alle schweren Importe VOR dem ersten Datenbank-Test (tests: Import-Wettlauf).
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, connections, activities, plannedWorkouts } = await import("../db/schema.ts");
const { eq, sql } = await import("drizzle-orm");
const { encrypt } = await import("../lib/vault.ts");
const { todayIsoIn, shiftIsoDate } = await import("../lib/time.ts");
const ablauf = await import("../lib/stravaBeschreibungAblauf.ts");
const { schreibeStravaBeschreibungen, beschreibeVonHand, darfReservieren, stravaSicht, fuehreAus, findeStravaZeile, MAX_VERSUCHE } = ablauf;
const { executeStravaTextTool } = await import("../lib/stravaTextTool.ts");
const { syncAllProviders } = await import("../lib/sync.ts");

// ── Strava ──────────────────────────────────────────────────────────────────
const echtesFetch = globalThis.fetch;
const strava = {
  /** Kennung -> Beschreibung; fehlt die Kennung, antwortet Strava 404. */
  beschreibung: new Map(),
  /** "PUT 123" oder "123" -> { status } */
  stoerung: new Map(),
  /** Kennung -> Millisekunden, die das LESEN dauert (fuer den Gleichzeitigkeits-Fall). */
  langsam: new Map(),
  anfragen: [],
  /** Was die Liste /athlete/activities liefert (fuer den Sync-Durchgang). */
  liste: [],
};
const fremd = [];
globalThis.fetch = async (url, init) => {
  const u = String(url);
  const methode = init?.method ?? "GET";
  const einzel = /^https:\/\/www\.strava\.com\/api\/v3\/activities\/(\d+)(\?.*)?$/.exec(u);
  if (einzel) {
    const id = einzel[1];
    strava.anfragen.push({ id, methode, detail: Boolean(einzel[2]), body: init?.body ? JSON.parse(init.body) : null });
    const st = strava.stoerung.get(`${methode} ${id}`) ?? strava.stoerung.get(id);
    if (st) return new Response(JSON.stringify({ message: "Stoerung" }), { status: st.status });
    if (!strava.beschreibung.has(id)) return new Response(JSON.stringify({ message: "Record Not Found" }), { status: 404 });
    if (methode === "PUT") {
      const b = JSON.parse(init.body);
      assert.deepEqual(Object.keys(b), ["description"], "nur die Beschreibung, nie Titel oder Sichtbarkeit");
      strava.beschreibung.set(id, b.description);
      return Response.json({ id: Number(id), description: b.description });
    }
    const beschreibung = strava.beschreibung.get(id) || null;
    if (strava.langsam.has(id)) await new Promise((r) => setTimeout(r, strava.langsam.get(id)));
    return Response.json({ id: Number(id), description: beschreibung });
  }
  if (u.startsWith("https://www.strava.com/api/v3/athlete/activities")) {
    const seite = Number(new URL(u).searchParams.get("page") ?? "1");
    return Response.json(seite === 1 ? strava.liste : []);
  }
  fremd.push(u);
  return new Response("nicht im Test", { status: 503 });
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const heute = todayIsoIn("Europe/Zurich");
const gestern = shiftIsoDate(heute, -1);
const vorgestern = shiftIsoDate(heute, -2);
const VOLL = "read,activity:write,activity:read_all,profile:read_all";
const BLOCK = (titel) => `${titel} · Trainingsplan von Sniixx Coach\nsniixx.com`;
const ALLGEMEIN = "Trainiert mit Sniixx Coach\nsniixx.com";

let naechsteKennung = 9_100_000_000 + Math.floor(Math.random() * 1_000_000);
let naechsterAthlet = 77_000_000 + Math.floor(Math.random() * 1_000_000);

async function konto({ profil = {}, scope = VOLL, stravaVerbunden = true } = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `strava-${id}@test.invalid`, name: "Sina Strava" });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    setupCompletedAt: new Date(Date.now() - 30 * 86_400_000),
    timezone: "Europe/Zurich",
    ...profil,
  });
  if (stravaVerbunden) {
    await db.insert(connections).values({
      userId: id,
      provider: "strava",
      accessTokenEnc: encrypt(`token-${id}`),
      refreshTokenEnc: encrypt("refresh"),
      expiresAt: new Date(Date.now() + 3_600_000),
      externalId: String(naechsterAthlet++),
      meta: scope ? { name: "Sina Strava", scope } : { name: "Sina Strava" },
    });
  }
  return id;
}

async function stravaEinheit(userId, { date = heute, uhr = "08:30", title = "Morning Run", type = "Lauf", distanceKm = 10.88, durationMin = 74, beschreibung = "", createdAt } = {}) {
  const externalId = String(naechsteKennung++);
  const [row] = await db
    .insert(activities)
    .values({ userId, date, startedAt: `${date}T${uhr}:00Z`, title, type, distanceKm, durationMin, source: "Strava", externalId, ...(createdAt ? { createdAt } : {}) })
    .returning({ id: activities.id });
  strava.beschreibung.set(externalId, beschreibung);
  return { id: row.id, externalId };
}

async function geplant(userId, { date = heute, slot = "ganztags", title, sessionTyp = "z1z2", sport = "running", outcome = null }) {
  await db.insert(plannedWorkouts).values({
    userId,
    date,
    day: "Mo",
    slot,
    title,
    detail: "Testeinheit",
    sessionTyp,
    durationMin: 75,
    outcome,
    watchPlan: sport ? { sport, steps: [] } : null,
  });
}

const stand = async (activityId) =>
  (await db.select({ s: activities.stravaBeschreibung }).from(activities).where(eq(activities.id, activityId)))[0].s;
const puts = (externalId) => strava.anfragen.filter((a) => a.id === externalId && a.methode === "PUT").length;
const alle = (externalId) => strava.anfragen.filter((a) => a.id === externalId).length;
async function frisAb(activityId) {
  // "Zehn Minuten spaeter": den Zeitstempel der Reservierung zurueckdrehen.
  await db.execute(sql`update activities set strava_beschreibung = jsonb_set(strava_beschreibung, '{am}', to_jsonb('2026-01-01T00:00:00.000Z'::text)) where id = ${activityId}`);
}

// ── Reine Regel der Reservierung ────────────────────────────────────────────

test("darfReservieren: automatisch nie ueber eine Entscheidung des Athleten, von Hand fast immer", () => {
  const jetzt = Date.parse("2026-09-28T12:00:00Z");
  const frisch = "2026-09-28T11:58:00Z";
  const alt = "2026-09-28T11:40:00Z";
  assert.equal(darfReservieren(null, jetzt, "automatisch"), true);
  assert.equal(darfReservieren({ stand: "geschrieben", text: "x", am: alt }, jetzt, "automatisch"), false);
  assert.equal(darfReservieren({ stand: "entfernt", am: alt }, jetzt, "automatisch"), false, "entfernt heisst entfernt");
  assert.equal(darfReservieren({ stand: "weg", am: alt }, jetzt, "automatisch"), false);
  assert.equal(darfReservieren({ stand: "laeuft", am: frisch }, jetzt, "automatisch"), false);
  assert.equal(darfReservieren({ stand: "laeuft", am: alt }, jetzt, "automatisch"), true, "liegengeblieben");
  // Liegengeblieben MIT Text: ein Eingriff von Hand (vielleicht ein Entfernen)
  // brach ab — das nimmt der automatische Lauf nicht auf, der Athlet schon.
  assert.equal(darfReservieren({ stand: "laeuft", text: "Longrun · …", am: alt }, jetzt, "automatisch"), false);
  assert.equal(darfReservieren({ stand: "laeuft", text: "Longrun · …", am: alt }, jetzt, "hand"), true);
  assert.equal(darfReservieren({ stand: "fehler", am: frisch, versuche: 1 }, jetzt, "automatisch"), false, "nicht jeden Takt");
  assert.equal(darfReservieren({ stand: "fehler", am: alt, versuche: 1 }, jetzt, "automatisch"), true);
  assert.equal(darfReservieren({ stand: "fehler", am: alt, versuche: MAX_VERSUCHE }, jetzt, "automatisch"), false, "aufgegeben");
  assert.equal(darfReservieren({ stand: "entfernt", am: frisch }, jetzt, "hand"), true);
  assert.equal(darfReservieren({ stand: "geschrieben", text: "x", am: frisch }, jetzt, "hand"), true);
  assert.equal(darfReservieren({ stand: "laeuft", am: frisch }, jetzt, "hand"), false);
});

// ── Automatisch nach dem Training ───────────────────────────────────────────

test("nach dem Training: Name der geplanten Einheit plus Signatur, und nur das", async () => {
  const id = await konto();
  await geplant(id, { title: "Longrun Zone 1-2" });
  const e = await stravaEinheit(id);
  assert.equal(await schreibeStravaBeschreibungen(id), 1);
  assert.equal(strava.beschreibung.get(e.externalId), BLOCK("Longrun Zone 1-2"));
  const s = await stand(e.id);
  assert.equal(s.stand, "geschrieben");
  assert.equal(s.text, BLOCK("Longrun Zone 1-2"));
  assert.equal(puts(e.externalId), 1);
});

test("fremder Text in der Beschreibung bleibt stehen, unser Block kommt dahinter", async () => {
  const id = await konto();
  await geplant(id, { title: "Longrun Zone 1-2" });
  const wetter = "☀️ 18 °C, Wind 10 km/h — via klimat.app";
  const e = await stravaEinheit(id, { beschreibung: wetter });
  await schreibeStravaBeschreibungen(id);
  assert.equal(strava.beschreibung.get(e.externalId), `${wetter}\n\n${BLOCK("Longrun Zone 1-2")}`);
});

test("der naechste Takt schreibt nichts mehr — und zwei gleichzeitige Laeufe genau einmal", async () => {
  const id = await konto();
  await geplant(id, { title: "Longrun Zone 1-2" });
  const e = await stravaEinheit(id);
  // Webhook und Cron werden von derselben neuen Aktivitaet ausgeloest. Das
  // Lesen dauert hier absichtlich: ohne Reservierung laesen beide Laeufe die
  // leere Beschreibung, bevor einer schreibt — ohne Verzoegerung hinge das am
  // Zufall der Reihenfolge, und der Test waere auch ohne Reservierung gruen.
  strava.langsam.set(e.externalId, 150);
  const [a, b] = await Promise.all([schreibeStravaBeschreibungen(id), schreibeStravaBeschreibungen(id)]);
  strava.langsam.delete(e.externalId);
  assert.equal(a + b, 1, "genau ein Lauf hat geschrieben");
  assert.equal(await schreibeStravaBeschreibungen(id), 0);
  assert.equal(puts(e.externalId), 1, "ein PUT, nicht zwei");
  assert.equal(strava.beschreibung.get(e.externalId).split("sniixx.com").length - 1, 1, "ein Block, nicht zwei");
});

test("zwei Laeufe mit demselben Stand: die Reservierung laesst genau einen schreiben", async () => {
  // Der Test darueber geht durch schreibeStravaBeschreibungen, und dort
  // entscheidet der Zufall der Reihenfolge, ob der zweite Lauf die Liste noch
  // VOR der Reservierung des ersten liest — die Gegenprobe ohne Reservierung
  // blieb dort gruen. Hier bekommen beide denselben Stand in die Hand, und das
  // langsame Lesen haelt beide vor dem Schreiben auf: ohne Reservierung
  // schreiben zwingend beide.
  const id = await konto();
  await geplant(id, { title: "Longrun Zone 1-2" });
  const e = await stravaEinheit(id);
  const zeile = await findeStravaZeile(id, e.id);
  assert.equal(zeile.stravaBeschreibung, null);
  strava.langsam.set(e.externalId, 150);
  const [a, b] = await Promise.all([fuehreAus(id, zeile, "t", { art: "automatisch" }), fuehreAus(id, zeile, "t", { art: "automatisch" })]);
  strava.langsam.delete(e.externalId);
  assert.deepEqual([a.status, b.status].sort(), ["belegt", "geschrieben"]);
  assert.equal(puts(e.externalId), 1);
  assert.equal(strava.beschreibung.get(e.externalId), BLOCK("Longrun Zone 1-2"));
});

test("ein abgebrochenes Entfernen von Hand: der automatische Lauf schreibt den Block nicht zurueck", async () => {
  const id = await konto();
  await geplant(id, { title: "Longrun Zone 1-2" });
  const e = await stravaEinheit(id, { beschreibung: "Eigene Notiz." });
  await schreibeStravaBeschreibungen(id);
  // So sieht es aus, wenn das Entfernen bei Strava durchging, die Function
  // aber vor dem Vermerk abgebrochen wurde: Strava ohne Block, bei uns eine
  // liegengebliebene Reservierung mit dem alten Text.
  strava.beschreibung.set(e.externalId, "Eigene Notiz.");
  const alt = await stand(e.id);
  await db.update(activities).set({ stravaBeschreibung: { ...alt, stand: "laeuft", am: "2026-01-01T00:00:00.000Z" } }).where(eq(activities.id, e.id));
  const vorher = puts(e.externalId);
  assert.equal(await schreibeStravaBeschreibungen(id), 0);
  assert.equal(puts(e.externalId), vorher, "kein PUT");
  assert.equal(strava.beschreibung.get(e.externalId), "Eigene Notiz.");
});

test("Schalter aus, Einrichtung laeuft, kein Schreibrecht: kein einziger Abruf bei Strava", async () => {
  const aus = await konto({ profil: { stravaBeschreibungAn: false } });
  const einrichtung = await konto({ profil: { coachIntroCompleted: false } });
  const alteVerbindung = await konto({ scope: null }); // vor dem 28.09. verbunden
  const abgewaehlt = await konto({ scope: "read,activity:read_all,profile:read_all" });
  const kennungen = [];
  for (const id of [aus, einrichtung, alteVerbindung, abgewaehlt]) {
    await geplant(id, { title: "Longrun Zone 1-2" });
    kennungen.push((await stravaEinheit(id)).externalId);
    assert.equal(await schreibeStravaBeschreibungen(id), 0);
  }
  for (const k of kennungen) assert.equal(alle(k), 0, `Strava wurde fuer ${k} gefragt`);
});

test("nur neue Einheiten: nicht von vorgestern, nicht aus der Zeit vor der Einrichtung", async () => {
  const id = await konto({ profil: { setupCompletedAt: new Date(Date.now() - 60_000) } });
  await geplant(id, { title: "Longrun Zone 1-2" });
  await geplant(id, { date: vorgestern, title: "Longrun Zone 1-2" });
  const alt = await stravaEinheit(id, { date: vorgestern });
  const vorEinrichtung = await stravaEinheit(id, { createdAt: new Date(Date.now() - 3_600_000) });
  const neu = await stravaEinheit(id, { date: gestern });
  assert.equal(await schreibeStravaBeschreibungen(id), 1);
  assert.equal(alle(alt.externalId), 0);
  assert.equal(alle(vorEinrichtung.externalId), 0);
  assert.equal(strava.beschreibung.get(neu.externalId), ALLGEMEIN, "gestern ohne Plan: allgemeine Zeile");
});

test("keine passende Einheit: Rad statt Lauf, Ruhetag, privater Titel — die allgemeine Zeile", async () => {
  const rad = await konto();
  await geplant(rad, { title: "Longrun Zone 1-2" });
  const r = await stravaEinheit(rad, { title: "Afternoon Ride", type: "Rad", distanceKm: 22.1, durationMin: 59 });
  await schreibeStravaBeschreibungen(rad);
  assert.equal(strava.beschreibung.get(r.externalId), ALLGEMEIN, "eine Radfahrt ist kein Longrun");

  const ruhe = await konto();
  await geplant(ruhe, { title: "Ruhetag", sessionTyp: "ruhe", sport: null });
  const u = await stravaEinheit(ruhe);
  await schreibeStravaBeschreibungen(ruhe);
  assert.equal(strava.beschreibung.get(u.externalId), ALLGEMEIN, "'Ruhetag · Trainingsplan von …' waere Unsinn");

  const privat = await konto();
  await geplant(privat, { title: "Lockerer Lauf nach Infekt" });
  const p = await stravaEinheit(privat);
  await schreibeStravaBeschreibungen(privat);
  assert.equal(strava.beschreibung.get(p.externalId), ALLGEMEIN, "der Infekt gehoert nicht auf Strava");

  const ausgefallen = await konto();
  await geplant(ausgefallen, { title: "Longrun Zone 1-2", outcome: "ausgefallen" });
  const a = await stravaEinheit(ausgefallen);
  await schreibeStravaBeschreibungen(ausgefallen);
  assert.equal(strava.beschreibung.get(a.externalId), ALLGEMEIN, "als ausgefallen gemeldet — nicht diese Einheit");
});

test("zwei geplante Laeufe ohne Tagesabschnitt: nicht raten, die allgemeine Zeile", async () => {
  // comparePlanToActual gibt ohne Slot beiden Einheiten dieselbe Aktivitaet —
  // welche gemeint war, laesst sich nicht sagen. Auf Strava stuende sonst
  // zufaellig die erste.
  const id = await konto();
  await geplant(id, { title: "Lauf-ABC" });
  await geplant(id, { title: "Lockerer Dauerlauf" });
  const e = await stravaEinheit(id);
  await schreibeStravaBeschreibungen(id);
  assert.equal(strava.beschreibung.get(e.externalId), ALLGEMEIN);
});

test("Doppeltag: die Startzeit entscheidet, welche Einheit es war", async () => {
  const id = await konto();
  await geplant(id, { slot: "am", title: "Schwelle 3×10 min", sessionTyp: "hit" });
  await geplant(id, { slot: "pm", title: "Lockerer Dauerlauf" });
  const abend = await stravaEinheit(id, { uhr: "18:10", title: "Evening Run", durationMin: 45, distanceKm: 7 });
  await schreibeStravaBeschreibungen(id);
  assert.equal(strava.beschreibung.get(abend.externalId), BLOCK("Lockerer Dauerlauf"));
});

test("Strava lehnt das Schreiben ab (401): vermerkt an der Verbindung, die Einheit bleibt fuer spaeter offen", async () => {
  const id = await konto();
  await geplant(id, { title: "Longrun Zone 1-2" });
  const e = await stravaEinheit(id);
  strava.stoerung.set(`PUT ${e.externalId}`, { status: 401 });
  assert.equal(await schreibeStravaBeschreibungen(id), 0);
  assert.equal(await stand(e.id), null, "nach dem Neuverbinden soll genau diese Einheit wieder drankommen");
  const [c] = await db.select({ meta: connections.meta }).from(connections).where(eq(connections.userId, id));
  assert.ok(c.meta.schreibrechtFehlt, "schreibrechtFehlt fehlt");
  // Der naechste Takt fragt Strava gar nicht erst.
  const vorher = alle(e.externalId);
  assert.equal(await schreibeStravaBeschreibungen(id), 0);
  assert.equal(alle(e.externalId), vorher);
  strava.stoerung.delete(`PUT ${e.externalId}`);
});

test("Stravas Kontingent (429): nichts vermerkt, der naechste Takt schreibt", async () => {
  const id = await konto();
  await geplant(id, { title: "Longrun Zone 1-2" });
  const e = await stravaEinheit(id);
  strava.stoerung.set(e.externalId, { status: 429 });
  assert.equal(await schreibeStravaBeschreibungen(id), 0);
  assert.equal(await stand(e.id), null);
  strava.stoerung.delete(e.externalId);
  assert.equal(await schreibeStravaBeschreibungen(id), 1);
  assert.equal(strava.beschreibung.get(e.externalId), BLOCK("Longrun Zone 1-2"));
});

test("bei Strava geloescht (404): 'weg', und nie wieder angefragt", async () => {
  const id = await konto();
  const e = await stravaEinheit(id);
  strava.beschreibung.delete(e.externalId);
  await schreibeStravaBeschreibungen(id);
  assert.equal((await stand(e.id)).stand, "weg");
  const vorher = alle(e.externalId);
  await frisAb(e.id);
  await schreibeStravaBeschreibungen(id);
  assert.equal(alle(e.externalId), vorher);
});

test("Serverfehler: drei Versuche mit Abstand, dann aufgegeben", async () => {
  const id = await konto();
  const e = await stravaEinheit(id);
  strava.stoerung.set(`PUT ${e.externalId}`, { status: 500 });
  await schreibeStravaBeschreibungen(id);
  assert.deepEqual([(await stand(e.id)).stand, (await stand(e.id)).versuche], ["fehler", 1]);
  // Sofort danach: kein Versuch (Abstand).
  const nachEins = puts(e.externalId);
  await schreibeStravaBeschreibungen(id);
  assert.equal(puts(e.externalId), nachEins);
  for (let i = 2; i <= MAX_VERSUCHE; i++) {
    await frisAb(e.id);
    await schreibeStravaBeschreibungen(id);
    assert.equal((await stand(e.id)).versuche, i);
  }
  await frisAb(e.id);
  await schreibeStravaBeschreibungen(id);
  assert.equal(puts(e.externalId), MAX_VERSUCHE, "nach drei Versuchen Schluss");
  strava.stoerung.delete(`PUT ${e.externalId}`);
});

// ── Von Hand: Karte und Chat ────────────────────────────────────────────────

test("von Hand ueber die Strava-Einheit — die Garmin-Einheit desselben Laufs fuehrt nicht zu ihr", async () => {
  const id = await konto();
  await geplant(id, { title: "Longrun Zone 1-2" });
  const s = await stravaEinheit(id, { beschreibung: "Eigene Notiz." });
  const [g] = await db
    .insert(activities)
    .values({ userId: id, date: heute, startedAt: `${heute}T08:30:28`, title: "Künten - Longrun Zone 1-2", type: "running", distanceKm: 10.88, durationMin: 74, avgHr: 161, source: "Garmin", externalId: `garmin-${naechsteKennung++}` })
    .returning({ id: activities.id });
  // Bis zum 23.12.2026 suchte die Garmin-Einheit ihre Strava-Kopie. Strava-Daten werden nicht mehr
  // mit anderen zusammengefuehrt (Policy 5.4, lib/stravaGrenze.ts).
  assert.equal((await stravaSicht(id, g.id)).lage, "keine-strava");
  assert.equal((await beschreibeVonHand(id, g.id, { art: "setzen", zusatz: null })).ok, false);
  const sicht = await stravaSicht(id, s.id);
  assert.equal(sicht.lage, "bereit");
  assert.equal(sicht.stravaAktivitaetId, s.id);
  assert.equal(sicht.stravaUrl, `https://www.strava.com/activities/${s.externalId}`);

  const r = await beschreibeVonHand(id, s.id, { art: "setzen", zusatz: "Mit Robin am Stausee." });
  assert.equal(r.ok, true, r.meldung);
  assert.equal(strava.beschreibung.get(s.externalId), `Eigene Notiz.\n\nMit Robin am Stausee.\n\n${BLOCK("Longrun Zone 1-2")}`);
  // Nochmal ergaenzen ersetzt den Zusatz, statt einen zweiten Block anzuhaengen.
  await beschreibeVonHand(id, s.id, { art: "setzen", zusatz: "Mit Robin, Gegenwind." });
  assert.equal(strava.beschreibung.get(s.externalId), `Eigene Notiz.\n\nMit Robin, Gegenwind.\n\n${BLOCK("Longrun Zone 1-2")}`);
  // Nur die Signatur.
  await beschreibeVonHand(id, s.id, { art: "setzen", zusatz: null });
  assert.equal(strava.beschreibung.get(s.externalId), `Eigene Notiz.\n\n${BLOCK("Longrun Zone 1-2")}`);
});

test("entfernen: unser Block weg, der Rest bleibt — und der automatische Lauf schreibt ihn nicht wieder hin", async () => {
  const id = await konto();
  await geplant(id, { title: "Longrun Zone 1-2" });
  const e = await stravaEinheit(id, { beschreibung: "Eigene Notiz." });
  await schreibeStravaBeschreibungen(id);
  const r = await beschreibeVonHand(id, e.id, { art: "entfernen" });
  assert.equal(r.ok, true, r.meldung);
  assert.equal(strava.beschreibung.get(e.externalId), "Eigene Notiz.");
  assert.equal((await stand(e.id)).stand, "entfernt");
  await frisAb(e.id);
  assert.equal(await schreibeStravaBeschreibungen(id), 0);
  assert.equal(strava.beschreibung.get(e.externalId), "Eigene Notiz.");
});

test("auf Strava umgeschrieben: entfernen fasst nichts an", async () => {
  const id = await konto();
  await geplant(id, { title: "Longrun Zone 1-2" });
  const e = await stravaEinheit(id);
  await schreibeStravaBeschreibungen(id);
  strava.beschreibung.set(e.externalId, "Longrun mit Sniixx — lief super!");
  const r = await beschreibeVonHand(id, e.id, { art: "entfernen" });
  assert.equal(r.ok, true);
  assert.match(r.meldung, /nichts angefasst/);
  assert.equal(strava.beschreibung.get(e.externalId), "Longrun mit Sniixx — lief super!");
});

test("von Hand mit Schalter aus erlaubt, ohne Schreibrecht mit Anleitung, zu langer Text abgelehnt", async () => {
  const aus = await konto({ profil: { stravaBeschreibungAn: false } });
  const e = await stravaEinheit(aus);
  assert.equal((await beschreibeVonHand(aus, e.id, { art: "setzen", zusatz: null })).ok, true, "der Schalter gilt nur fuer das Automatische");
  assert.equal(strava.beschreibung.get(e.externalId), ALLGEMEIN);

  const ohne = await konto({ scope: null });
  const o = await stravaEinheit(ohne);
  const r = await beschreibeVonHand(ohne, o.id, { art: "setzen", zusatz: null });
  assert.equal(r.ok, false);
  assert.match(r.meldung, /neu/);
  assert.equal(alle(o.externalId), 0);

  const lang = await beschreibeVonHand(aus, e.id, { art: "setzen", zusatz: "x".repeat(301) });
  assert.equal(lang.ok, false);
  assert.equal(strava.beschreibung.get(e.externalId), ALLGEMEIN, "nichts geschrieben");
});

test("Werkzeug im Chat: nur der Schalter, nichts ueber einzelne Einheiten", async () => {
  // Bis zum 23.12.2026 las das Werkzeug die Strava-Einheiten eines Tages und gab Titel und
  // Beschreibung ans Modell (lib/stravaGrenze.ts).
  const id = await konto();
  await geplant(id, { title: "Longrun Zone 1-2" });
  const e = await stravaEinheit(id, { title: "Geheimer Lauf", beschreibung: "Private Notiz." });
  const vorher = alle(e.externalId);
  const an = async () => (await db.select({ an: athleteProfiles.stravaBeschreibungAn }).from(athleteProfiles).where(eq(athleteProfiles.userId, id)))[0].an;

  assert.match(await executeStravaTextTool(id, { an: false }), /nichts mehr/);
  assert.equal(await an(), false);
  assert.match(await executeStravaTextTool(id, { an: true }), /Ab jetzt/);
  assert.equal(await an(), true);
  // Ein alter Aufruf aus dem Verlauf verraet nichts und schreibt nichts.
  const alt = await executeStravaTextTool(id, { action: "anzeigen", date: heute });
  assert.match(alt, /fehlt 'an'/);
  assert.doesNotMatch(alt, /Geheimer Lauf|Private Notiz/);
  assert.equal(alle(e.externalId), vorher, "das Werkzeug hat Strava gefragt");
});

// ── Von vorn: der Sync loest es aus ─────────────────────────────────────────

test("syncAllProviders: eine neue Strava-Aktivitaet kommt an und bekommt ihre Zeile", async () => {
  const id = await konto();
  await geplant(id, { title: "Longrun Zone 1-2" });
  const kennung = String(naechsteKennung++);
  strava.beschreibung.set(kennung, "");
  strava.liste = [
    { id: Number(kennung), name: "Morning Run", type: "Run", start_date_local: `${heute}T08:30:00Z`, distance: 10880, moving_time: 4440, total_elevation_gain: 50 },
  ];
  const r = await syncAllProviders(id, { force: true });
  strava.liste = [];
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.synced, ["strava"]);
  assert.equal(strava.beschreibung.get(kennung), BLOCK("Longrun Zone 1-2"));
  const [zeile] = await db.select({ s: activities.stravaBeschreibung }).from(activities).where(eq(activities.externalId, kennung));
  assert.equal(zeile.s.stand, "geschrieben");
});
