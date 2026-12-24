// Strecken auf die Uhr ueber Garmins offizielle Courses API: die Linie im
// Speicher (lib/gpx.ts, lib/repo.ts), die Nutzlast (lib/uhr/garminStrecke.ts)
// und der Weg zu Garmin und zurueck (lib/garminStrecke.ts).
//
// Wie in uhrTraining.test.mjs ist Garmin ein kleiner nachgestellter Server
// hinter `fetch`: am Ende zaehlt, was in Garmin Connect LIEGT. Alle Strecken
// sind erfunden.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  const i = zeile.indexOf("=");
  if (i < 0) continue;
  const name = zeile.slice(0, i).trim();
  if (name === "DATABASE_URL" || name === "ENCRYPTION_KEY") process.env[name] = zeile.slice(i + 1).trim().replace(/^"|"$/g, "");
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}
process.env.GARMIN_CLIENT_ID = "unsere-id";
process.env.GARMIN_CLIENT_SECRET = "s";
delete process.env.COACH_PROBEZEIT_AKTIV;

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { activities, athleteProfiles, connections, races, users } = await import("../db/schema.ts");
const { encrypt } = await import("../lib/vault.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
const { baueStreckenprofil, leseStreckenspur } = await import("../lib/gpx.ts");
const { abstandM, baueRoute, darfAufUhr, dekodierePolyline, kodierePolyline, leereRoute } = await import("../lib/route.ts");
const { streckenMoeglich } = await import("../lib/garminWeg.ts");
const { StreckenFehler, streckeAusEinheit, streckeAusRennen } = await import("../lib/uhr/garminStrecke.ts");
const { entferneRennstrecke, sendeEinheitStrecke, sendeRennstrecke } = await import("../lib/garminStrecke.ts");
const { getRaces, getRennstrecke, setRaceCourse } = await import("../lib/repo.ts");
const { executeRaceTool } = await import("../lib/raceTool.ts");
const { istAblehnung } = await import("../lib/engines/speicherBehauptung.ts");
after(() => db.$client.end?.());

/** `km` nach Norden, leicht geschlaengelt, alle `schrittM` ein Punkt. */
function linie(km, schrittM, hoehe = (m) => 400 + 40 * Math.sin(m / 700)) {
  const n = Math.ceil((km * 1000) / schrittM);
  return Array.from({ length: n + 1 }, (_, i) => {
    const m = (km * 1000 * i) / n;
    return { lat: 46.5 + m / 111_195, lon: 8.1 + 0.002 * Math.sin(m / 900), ele: hoehe(m) };
  });
}
const profil = (punkte, mehr = {}) => ({ ...baueStreckenprofil(punkte, { dateiname: "test.gpx", quelle: "trkpt" }), ...mehr });
const rennen = (course, werte = {}) => ({ name: "Testlauf am See", date: "2027-05-09", sport: "laufsport", eckdaten: null, course, ...werte });
const orte = (strecke) => strecke.geoPoints.map((p) => ({ lat: p.latitude, lon: p.longitude }));
/** Der groesste Abstand zwischen zwei Nachbarn. */
const luecke = (punkte) => punkte.slice(1).reduce((max, p, i) => Math.max(max, abstandM(punkte[i], p)), 0);

// ── Die Linie im Speicher ───────────────────────────────────────────────────

test("die Linie kommt mit ihren Hoehen aus dem Speicher zurueck", () => {
  const punkte = linie(12, 50);
  const { spur } = profil(punkte);
  const zurueck = leseStreckenspur(spur);
  assert.equal(spur.punkte, punkte.length);
  assert.equal(zurueck.length, punkte.length);
  zurueck.forEach((p, i) => {
    assert.ok(abstandM(p, punkte[i]) < 2, `Punkt ${i} liegt ${abstandM(p, punkte[i])} m daneben`);
    assert.ok(Math.abs(p.ele - punkte[i].ele) < 0.051, `Hoehe ${i}: ${p.ele} statt ${punkte[i].ele}`);
  });
  // Ein Marathon, jede Sekunde ein Punkt: der Speicher bleibt klein.
  const marathon = profil(linie(42.2, 3)).spur;
  assert.ok(marathon.punkte < 4300, `${marathon.punkte} Punkte`);
  assert.ok(JSON.stringify(marathon).length < 45_000, `${JSON.stringify(marathon).length} Zeichen`);
});

test("Hoehen ganz oder gar nicht: mit Luecken oder Platzhaltern geht keine mit", () => {
  assert.equal(profil(linie(5, 50, (m) => (m > 2000 && m < 2060 ? null : 400 + m / 100))).spur.hoehen, undefined);
  assert.equal(profil(linie(5, 50, () => 0)).spur.hoehen, undefined);
  assert.equal(profil(linie(5, 50, () => null)).spur.hoehen, undefined);
  assert.ok(profil(linie(5, 50, (m) => -3 + m / 1000)).spur.hoehen, "unter dem Meer ist eine Hoehe wie jede andere");
});

// ── Die Nutzlast ────────────────────────────────────────────────────────────

test("Wettkampf: Name, Art, Distanz und Hoehenmeter stehen drin, nichts ist null", () => {
  const p = profil(linie(10, 20));
  const s = streckeAusRennen(rennen(p), p.spur);
  assert.equal(s.courseName, "Testlauf am See");
  assert.equal(s.description, "Wettkampf am 09.05.2027 · Sniixx Coach");
  assert.equal(s.activityType, "RUNNING");
  assert.equal(s.coordinateSystem, "WGS84");
  assert.deepEqual([s.distance, s.elevationGain, s.elevationLoss], [p.distanzM, p.hmAuf, p.hmAb]);
  assert.ok(s.elevationGain > 100);
  assert.ok(s.geoPoints.every((x) => Number.isFinite(x.elevation) && x.elevation > 355 && x.elevation < 445));
  assert.equal(JSON.stringify(s).includes("null"), false);

  // Ohne Hoehen in der Datei: die offizielle Zahl, sonst 0, und keine Hoehe je Punkt.
  const flach = profil(linie(10, 20, () => null));
  assert.equal(flach.hmAuf, null);
  const ohne = streckeAusRennen(rennen(flach), flach.spur);
  assert.deepEqual([ohne.elevationGain, ohne.elevationLoss], [0, 0]);
  assert.equal(ohne.geoPoints.some((x) => "elevation" in x), false);
  assert.equal(streckeAusRennen(rennen(flach, { eckdaten: { hmAuf: 310, hmAb: 290 } }), flach.spur).elevationGain, 310);
});

test("Wettkampf: die Sportart, und Trail ab denselben Hoehenmetern je Kilometer wie im Training", () => {
  const flach = profil(linie(10, 20));
  const steil = profil(linie(10, 20, (m) => 900 + 150 * Math.sin(m / 700)));
  const art = (p, sport) => streckeAusRennen(rennen(p, { sport }), p.spur).activityType;
  assert.equal(art(steil, "laufsport"), "TRAIL_RUNNING");
  assert.equal(art(steil, "radsport"), "ROAD_CYCLING");
  assert.equal(art(flach, "mtb"), "MOUNTAIN_BIKING");
  assert.equal(art(flach, "triathlon"), "OTHER");
});

test("Einheit: Art aus der Aufzeichnung, das Datum im Namen", () => {
  const route = baueRoute(linie(8, 5), "garmin");
  const s = streckeAusEinheit({ title: "Musterdorf Laufen", date: "2026-12-20", type: "running", garminDetail: { hoehenmeter: 84 } }, route);
  assert.equal(s.courseName, "Musterdorf Laufen 20.12.2026");
  assert.deepEqual([s.distance, s.elevationGain, s.elevationLoss], [route.laengeM, 84, 0]);
  assert.equal(s.geoPoints.some((x) => "elevation" in x), false, "die Spur einer Einheit hat keine Hoehen");
  for (const [type, art] of [
    ["Laufen", "RUNNING"], ["trail_running", "TRAIL_RUNNING"], ["road_biking", "ROAD_CYCLING"], ["Ride", "ROAD_CYCLING"],
    ["gravel_cycling", "GRAVEL_CYCLING"], ["MountainBikeRide", "MOUNTAIN_BIKING"], ["Wandern", "HIKING"],
    ["mountaineering", "HIKING"], ["open_water_swimming", "OTHER"], ["motocross", "OTHER"],
  ]) {
    assert.equal(streckeAusEinheit({ title: "Runde", date: "2026-12-20", type }, route).activityType, art, type);
  }
});

test("der Name ist nie leer, nie zu lang und nie mitten in einem Zeichen abgeschnitten", () => {
  const p = profil(linie(5, 50));
  const route = baueRoute(linie(5, 50), "garmin");
  const rennName = (name) => streckeAusRennen(rennen(p, { name }), p.spur).courseName;
  const einheitName = (title) => streckeAusEinheit({ title, date: "2026-12-20", type: "running" }, route).courseName;
  assert.equal(rennName("   "), "Wettkampf");
  assert.equal(rennName("🏔".repeat(80)), "🏔".repeat(50));
  assert.equal(einheitName(""), "Strecke 20.12.2026");
  const lang = einheitName("Sehr langer Lauf ".repeat(10));
  assert.ok([...lang].length <= 50, lang);
  assert.match(lang, / 20\.12\.2026$/);
});

test("die Linie ist ueberall dicht und bleibt begrenzt gross, Start und Ziel bleiben", () => {
  // Duenne Dateien (alle 1,8 km ein Punkt), dichte und sehr lange.
  for (const [km, schrittM] of [[42.2, 1800], [5, 3], [0.4, 100], [180, 700], [900, 4000]]) {
    const punkte = linie(km, schrittM);
    const spur = { polyline: kodierePolyline(punkte), punkte: punkte.length };
    const s = streckeAusRennen(rennen({ distanzM: km * 1000, hmAuf: 0, hmAb: 0 }), spur);
    const o = orte(s);
    assert.ok(o.length <= 10_000, `${km} km: ${o.length} Punkte`);
    assert.ok(luecke(o) < 96, `${km} km: Luecke von ${luecke(o)} m`);
    assert.ok(abstandM(o[0], punkte[0]) < 2, `${km} km: Start verschoben`);
    assert.ok(abstandM(o.at(-1), punkte.at(-1)) < 2, `${km} km: Ziel verschoben`);
    // Die Form bleibt: jeder Punkt der Datei liegt nahe an der gesendeten Linie.
    const weit = Math.max(...punkte.filter((_, i) => i % 7 === 0).map((p) => Math.min(...o.map((x) => abstandM(x, p)))));
    assert.ok(weit <= 50, `${km} km: ein Punkt liegt ${weit} m neben der Linie`);
  }
});

test("zu lang fuer die Uhr oder gar keine Linie: eine Absage statt einer kaputten Strecke", () => {
  const schicke = (punkte) => streckeAusRennen(rennen({ distanzM: 1, hmAuf: 0, hmAb: 0 }), { polyline: kodierePolyline(punkte), punkte: punkte.length });
  assert.throws(() => schicke(linie(1300, 5000)), (e) => e instanceof StreckenFehler && /1300 km ist die Strecke zu lang/.test(e.message));
  assert.throws(() => schicke([]), (e) => e instanceof StreckenFehler && /fehlt die Linie/.test(e.message));
  assert.throws(() => schicke([linie(1, 50)[0]]), StreckenFehler);
});

test("angeboten wird es nur bei offizieller Verbindung, und nicht, wenn die Freigabe nachweislich fehlt", () => {
  const mit = (meta) => streckenMoeglich({ meta });
  assert.equal(mit({ weg: "offiziell", garminRechte: ["COURSE_IMPORT"] }), true);
  assert.equal(mit({ weg: "offiziell", garminRechte: ["WORKOUT_IMPORT"] }), false);
  assert.equal(mit({ weg: "offiziell" }), true, "unbekannt ist nicht verweigert");
  assert.equal(mit({ garminRechte: ["COURSE_IMPORT"] }), false, "der Passwort-Weg kann es nicht");
  assert.equal(streckenMoeglich(undefined), false);
  const spur = linie(5, 50);
  assert.equal(darfAufUhr(baueRoute(spur, "garmin")), true);
  assert.equal(darfAufUhr(baueRoute(spur, "strava")), false);
  assert.equal(darfAufUhr(leereRoute("garmin")), false);
  assert.equal(darfAufUhr(null), false);
});

// ── Der ganze Weg ───────────────────────────────────────────────────────────

const RECHTE = ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT", "COURSE_IMPORT"];
const [ANLEGEN, ERSETZEN, LESEN, LOESCHEN] = ["POST ", "PUT /#", "GET /#", "DELETE /#"];
const echtesFetch = globalThis.fetch;
/** Garmin, nachgestellt. `stoere(name, wievielter, tu)` greift vor jeder Antwort ein. */
function garmin(t, { rechte = RECHTE, stoere = () => null } = {}) {
  const g = { strecken: new Map(), log: [], naechste: 1000 };
  t.after(() => {
    globalThis.fetch = echtesFetch;
  });
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    assert.equal(u.origin, "https://apis.garmin.com");
    assert.equal(init.headers.Authorization, "Bearer zugang");
    if (u.pathname.endsWith("/user/permissions")) return Response.json({ permissions: rechte });
    const [, id] = /^\/training-api\/courses\/v1\/course(?:\/(\d+))?$/.exec(u.pathname) ?? assert.fail(u.pathname);
    const name = `${init.method} ${id ? "/#" : ""}`;
    g.log.push(name);
    const rumpf = init.body ? JSON.parse(init.body) : null;
    const tu = () => {
      if (!id) {
        assert.equal("courseId" in rumpf, false);
        const neu = String(++g.naechste);
        g.strecken.set(neu, rumpf);
        return Response.json({ ...rumpf, courseId: Number(neu) });
      }
      if (!g.strecken.has(id)) return new Response("", { status: g.wegStatus ?? 404 });
      if (init.method === "GET") return Response.json({ ...g.strecken.get(id), courseId: Number(id) });
      if (init.method === "DELETE") g.strecken.delete(id);
      else {
        assert.equal(rumpf.courseId, Number(id));
        g.strecken.set(id, rumpf);
      }
      return new Response(null, { status: 204 });
    };
    return (await stoere(name, g.log.filter((x) => x === name).length, tu)) ?? tu();
  };
  return g;
}
const inGarmin = (g) => [...g.strecken.values()].map((s) => s.courseName);

let nr = 0;
async function konto(t, meta = {}, werte = {}) {
  const [u] = await db.insert(users).values({ email: `strecke-${Date.now()}-${process.pid}-${++nr}@example.invalid`, name: "S" }).returning({ id: users.id });
  t.after(() => db.delete(users).where(eq(users.id, u.id)));
  await db.insert(athleteProfiles).values({ userId: u.id });
  if (meta) {
    await db.insert(connections).values({
      userId: u.id, provider: "garmin", accessTokenEnc: encrypt("zugang"), refreshTokenEnc: encrypt("neu"), expiresAt: new Date(Date.now() + 86_400_000),
      externalId: `strecke-${process.pid}-${nr}`, meta: { weg: "offiziell", garminRechte: RECHTE, ...meta }, ...werte,
    });
  }
  return u.id;
}
const heute = todayIsoZurich();
const IN_VIER_WOCHEN = shiftIsoDate(heute, 28);
/** Ein Wettkampf mit Strecke. Vor dem 23.12.2026 fehlte die Linie: `spur: undefined`. */
async function wettkampf(userId, course = profil(linie(10, 20)), werte = {}) {
  const [r] = await db.insert(races).values({ userId, name: "Testlauf am See", date: IN_VIER_WOCHEN, priority: "B", sport: "laufsport", course, ...werte }).returning({ id: races.id });
  return r.id;
}
const kurs = async (id) => (await db.select({ course: races.course }).from(races).where(eq(races.id, id)))[0].course;

test("schicken, nochmals schicken, neue Datei schicken: in Garmin Connect liegt immer genau eine", async (t) => {
  const userId = await konto(t);
  const id = await wettkampf(userId);
  const g = garmin(t);
  const erst = await sendeRennstrecke(userId, id);
  assert.deepEqual(erst, { ok: true, text: "Liegt in Garmin Connect. Sie kommt beim nächsten Abgleich auf die Uhr." });
  assert.deepEqual(inGarmin(g), ["Testlauf am See"]);
  assert.equal((await kurs(id)).garminCourseId, "1001");

  await db.update(races).set({ name: "Seelauf" }).where(eq(races.id, id));
  assert.equal((await sendeRennstrecke(userId, id)).ok, true);
  assert.deepEqual(inGarmin(g), ["Seelauf"]);

  // Eine neue Datei zum selben Wettkampf uebernimmt die Kennung.
  assert.equal(await setRaceCourse(userId, id, profil(linie(21, 20))), true);
  assert.equal((await sendeRennstrecke(userId, id)).ok, true);
  assert.equal(g.strecken.size, 1);
  assert.ok([...g.strecken.values()][0].distance > 20_900);
  assert.deepEqual(g.log, [ANLEGEN, ERSETZEN, ERSETZEN]);
});

test("der Athlet hat sie in Garmin Connect geloescht: eine neue kommt, egal wie Garmin absagt", async (t) => {
  for (const wegStatus of [404, 410, 403, 400]) {
    const userId = await konto(t);
    const id = await wettkampf(userId);
    const g = garmin(t);
    g.wegStatus = wegStatus;
    await sendeRennstrecke(userId, id);
    g.strecken.clear();
    assert.equal((await sendeRennstrecke(userId, id)).ok, true, `bei ${wegStatus}`);
    assert.deepEqual(inGarmin(g), ["Testlauf am See"]);
    assert.equal((await kurs(id)).garminCourseId, "1002");
  }
});

test("lehnt Garmin das Ersetzen ab, obwohl die alte noch da ist, kommt keine zweite dazu", async (t) => {
  const userId = await konto(t);
  const id = await wettkampf(userId);
  const g = garmin(t, { stoere: (name) => (name === ERSETZEN ? new Response("", { status: 400 }) : null) });
  await sendeRennstrecke(userId, id);
  assert.deepEqual(await sendeRennstrecke(userId, id), { ok: false, text: "Garmin hat die Strecke abgelehnt (Fehler 400)." });
  assert.deepEqual(g.log, [ANLEGEN, ERSETZEN, LESEN]);
  assert.equal(g.strecken.size, 1);
});

test("die Antwort aufs Anlegen geht verloren: kein zweiter Versuch, der Athlet soll nachsehen", async (t) => {
  for (const stoerung of [
    async (tu) => (await tu(), new Response("", { status: 503 })),
    async (tu) => {
      await tu();
      throw new TypeError("fetch failed");
    },
    async (tu) => (await tu(), Response.json({})),
  ]) {
    const userId = await konto(t);
    const id = await wettkampf(userId);
    const g = garmin(t, { stoere: (name, mal, tu) => (name === ANLEGEN ? stoerung(tu) : null) });
    const a = await sendeRennstrecke(userId, id);
    assert.equal(a.ok, false);
    assert.match(a.text, /Schau in Garmin Connect bei den Strecken nach/);
    assert.deepEqual(g.log, [ANLEGEN]);
    assert.equal((await kurs(id)).garminCourseId, undefined);
  }
});

test("Garmin faellt beim Ersetzen kurz aus: der Athlet merkt nichts", async (t) => {
  const userId = await konto(t);
  const id = await wettkampf(userId);
  const g = garmin(t, { stoere: (name, mal) => (name === ERSETZEN && mal === 1 ? new Response("", { status: 503 }) : null) });
  await sendeRennstrecke(userId, id);
  assert.equal((await sendeRennstrecke(userId, id)).ok, true);
  assert.deepEqual(g.log, [ANLEGEN, ERSETZEN, ERSETZEN]);
});

test("zu viele Anfragen: kurz warten und weiter, bei langer Pause eine klare Antwort", async (t) => {
  const userId = await konto(t);
  const id = await wettkampf(userId);
  let warten = "600";
  const g = garmin(t, { stoere: (name, mal) => (name === ANLEGEN && mal <= 2 ? new Response("", { status: 429, headers: { "retry-after": warten } }) : null) });
  assert.match((await sendeRennstrecke(userId, id)).text, /in ein paar Minuten nochmals/);
  warten = "1";
  assert.equal((await sendeRennstrecke(userId, id)).ok, true);
  assert.equal(g.strecken.size, 1);
});

test("wer den Knopf haemmert, wird gebremst, damit er nicht alle blockiert", async (t) => {
  const userId = await konto(t);
  const id = await wettkampf(userId);
  const g = garmin(t);
  for (let i = 0; i < 10; i++) assert.equal((await sendeRennstrecke(userId, id)).ok, true);
  assert.match((await sendeRennstrecke(userId, id)).text, /^Zu viele Strecken hintereinander, in \d+ Min geht es weiter\.$/);
  assert.equal(g.log.length, 10);
});

test("Freigabe fehlt: neu verbinden, und nach dem Einschalten geht es von selbst", async (t) => {
  const ohne = RECHTE.filter((r) => r !== "COURSE_IMPORT");
  const userId = await konto(t, { garminRechte: ohne });
  const id = await wettkampf(userId);
  const g = garmin(t, { rechte: ohne });
  const a = await sendeRennstrecke(userId, id);
  assert.equal(a.ok, false);
  assert.match(a.text, /Verbinde Garmin unter «Verbindungen» neu/);
  assert.deepEqual(g.log, [], "es geht gar nichts erst hinaus");
  // Der gemerkte Stand ist alt: der Athlet hat neu verbunden.
  garmin(t);
  assert.equal((await sendeRennstrecke(userId, id)).ok, true);
  // Garmins eigene Absage sagt dasselbe.
  garmin(t, { stoere: () => new Response("", { status: 412 }) });
  assert.equal((await sendeRennstrecke(userId, id)).text, a.text);
  garmin(t, { stoere: () => new Response("", { status: 401 }) });
  assert.match((await sendeRennstrecke(userId, id)).text, /lehnt den Zugang ab\. Verbinde Garmin unter «Verbindungen» neu/);
});

test("nicht verbunden, alte Zeile, beendeter Zugang: jede Lage sagt, was zu tun ist", async (t) => {
  const g = garmin(t);
  const antwort = async (...k) => {
    const userId = await konto(t, ...k);
    return (await sendeRennstrecke(userId, await wettkampf(userId))).text;
  };
  assert.match(await antwort(null), /^Garmin ist nicht verbunden\..*«Verbindungen»/);
  assert.match(await antwort({ weg: undefined }), /^Die alte Garmin-Verbindung mit Passwort gilt nicht mehr\. .*neu verbinden/);
  assert.match(await antwort({ garminBeendetAm: "2026-12-01T10:00:00Z" }), /Garmin hat den Zugang beendet/);
  assert.deepEqual(g.log, []);
});

test("der fremde Wettkampf bleibt fremd", async (t) => {
  const g = garmin(t);
  const [ich, andere] = [await konto(t), await konto(t)];
  const id = await wettkampf(andere);
  assert.match((await sendeRennstrecke(ich, id)).text, /keine Strecke/);
  assert.equal((await entferneRennstrecke(ich, id)).ok, false);
  assert.ok((await kurs(id)).spur);
  assert.deepEqual(g.log, []);
});

test("alter Wettkampf ohne Linie: die gefundene Datei wird nochmals geholt, eine hochgeladene muss er neu bringen", async (t) => {
  const userId = await konto(t);
  const g = garmin(t);
  const punkte = linie(10, 40);
  const gpx = (p) => `<?xml version="1.0"?><gpx version="1.1"><trk><trkseg>${p.map((x) => `<trkpt lat="${x.lat}" lon="${x.lon}"><ele>${x.ele}</ele></trkpt>`).join("")}</trkseg></trk></gpx>`;
  const alt = (mehr) => ({ ...profil(punkte), spur: undefined, ...mehr });
  const fundort = { url: "https://lauf.test/strecke.gpx", seite: "https://lauf.test/", abgerufenAm: "2026-10-01T08:00:00Z", jahr: null, variante: null };
  const netz = (text, aufrufe = []) => ({
    aufrufe,
    anfrage: async (url) => {
      aufrufe.push(String(url));
      const da = text !== null && String(url) === fundort.url;
      return { status: da ? 200 : 404, headers: { "content-type": "application/gpx+xml" }, daten: Buffer.from(da ? text : "") };
    },
  });

  const id = await wettkampf(userId, alt({ fundort }));
  const n = netz(gpx(punkte));
  assert.equal((await sendeRennstrecke(userId, id, n)).ok, true);
  assert.deepEqual(n.aufrufe, ["https://lauf.test/robots.txt", fundort.url]);
  assert.equal(g.strecken.size, 1);
  const nachher = await kurs(id);
  assert.ok(nachher.spur && nachher.garminCourseId, "die Linie ist fuers naechste Mal da");
  assert.deepEqual(nachher.fundort, fundort);

  // Unter der Adresse liegt inzwischen eine andere Strecke, oder keine mehr.
  for (const text of [gpx(linie(12, 40)), null, "<html>weg</html>"]) {
    const anders = await wettkampf(userId, alt({ fundort }));
    assert.match((await sendeRennstrecke(userId, anders, netz(text))).text, /nur das Profil da.*einmal neu hoch/);
    assert.equal((await kurs(anders)).spur, undefined);
  }
  const vonHand = await wettkampf(userId, alt());
  const still = netz(gpx(punkte));
  assert.match((await sendeRennstrecke(userId, vonHand, still)).text, /einmal neu hoch/);
  assert.deepEqual(still.aufrufe, []);
  assert.equal(g.strecken.size, 1);
});

test("Strecke entfernen nimmt sie auch aus Garmin Connect, und wenn das nicht geht, steht es da", async (t) => {
  const userId = await konto(t);
  const id = await wettkampf(userId);
  const g = garmin(t);
  await sendeRennstrecke(userId, id);
  assert.deepEqual(await entferneRennstrecke(userId, id), { ok: true, hinweis: "" });
  assert.equal(g.strecken.size, 0);
  assert.equal(await kurs(id), null);
  // Nichts mehr da: auch bei Garmin fragt niemand mehr nach.
  assert.deepEqual(await entferneRennstrecke(userId, id), { ok: true, hinweis: "" });
  assert.deepEqual(g.log, [ANLEGEN, LOESCHEN]);

  // Bei Garmin schon weg ist kein Fehler, ein Ausfall schon.
  for (const [status, hinweis] of [[404, /^$/], [503, /In Garmin Connect liegt sie noch/]]) {
    await setRaceCourse(userId, id, profil(linie(10, 20)));
    garmin(t, { stoere: (name) => (name === LOESCHEN ? new Response("", { status }) : null) });
    await sendeRennstrecke(userId, id);
    const e = await entferneRennstrecke(userId, id);
    assert.equal(e.ok, true);
    assert.match(e.hinweis, hinweis);
    assert.equal(await kurs(id), null, "vom Wettkampf ist sie in jedem Fall weg");
  }
});

test("getRaces liefert die Linie nicht mit, alles andere schon; Zurueckschreiben verliert nichts", async (t) => {
  const userId = await konto(t);
  // Wie es aus der Datenbank kommt: dort gibt es kein -0.
  const ausDerDb = (x) => JSON.parse(JSON.stringify(x));
  const p = ausDerDb(profil(linie(10, 20)));
  const id = await wettkampf(userId, { ...p, garminCourseId: "77" });
  await wettkampf(userId, null, { name: "Ohne Strecke" });
  const { spur, ...rest } = p;
  const alle = await getRaces(userId);
  assert.deepEqual(alle.find((r) => r.id === id).course, { ...rest, garminCourseId: "77" });
  assert.equal(alle.find((r) => r.name === "Ohne Strecke").course ?? null, null);
  assert.equal(JSON.stringify(alle).includes(spur.polyline), false);
  assert.deepEqual((await getRennstrecke(userId, id)).course.spur, spur);

  // Wer den gelesenen Stand derselben Datei zurueckschreibt, verliert weder Linie noch Kennung.
  assert.equal(await setRaceCourse(userId, id, rest), true);
  assert.deepEqual(await kurs(id), { ...p, garminCourseId: "77" });
  // Eine andere Datei bringt ihre eigene Linie mit, nie die alte.
  const ohneLinie = ausDerDb(profil(linie(21, 20), { erstelltAm: "2026-12-24T09:00:00.000Z", spur: undefined }));
  await setRaceCourse(userId, id, ohneLinie);
  assert.deepEqual(await kurs(id), { ...ohneLinie, garminCourseId: "77" });
});

// ── Die Spur einer Einheit ──────────────────────────────────────────────────

async function einheit(userId, route, werte = {}) {
  const [a] = await db.insert(activities).values({
    userId, date: heute, title: "Musterdorf Laufen", type: "Lauf", distanceKm: 8, durationMin: 44, source: "Garmin", externalId: `strecke-${process.pid}-${++nr}`, route, ...werte,
  }).returning({ id: activities.id });
  return a.id;
}
const spurVon = async (id) => (await db.select({ route: activities.route }).from(activities).where(eq(activities.id, id)))[0].route;

test("Einheit: die Spur geht hinaus, ein zweites Mal ersetzt sie", async (t) => {
  const userId = await konto(t);
  const g = garmin(t);
  const id = await einheit(userId, baueRoute(linie(8, 5), "garmin"));
  assert.equal((await sendeEinheitStrecke(userId, id)).ok, true);
  assert.equal((await sendeEinheitStrecke(userId, id)).ok, true);
  assert.deepEqual(g.log, [ANLEGEN, ERSETZEN]);
  const [s] = g.strecken.values();
  assert.equal(s.courseName, `Musterdorf Laufen ${heute.split("-").reverse().join(".")}`);
  assert.ok(luecke(orte(s)) < 96);
  const nachher = await spurVon(id);
  assert.equal(nachher.garminCourseId, "1001");
  assert.equal(dekodierePolyline(nachher.polyline).length, nachher.punkte, "die Spur selbst bleibt, wie sie war");
});

test("Einheit: was von Strava kommt, geht nie weiter; die Spur der anderen Quelle schon", async (t) => {
  const userId = await konto(t);
  const g = garmin(t);
  const strava = await einheit(userId, baueRoute(linie(8, 5), "strava"), { source: "Strava" });
  // Dieselbe Einheit ohne eigene Spur: von der Strava-Kopie leiht sie sich nichts.
  const ohne = await einheit(userId, leereRoute("garmin"));
  for (const id of [strava, ohne]) assert.match((await sendeEinheitStrecke(userId, id)).text, /keine Strecke, die wir schicken können/);
  assert.deepEqual(g.log, []);
  // Von einer anderen Uhr aufgezeichnet: dann geht sie, und die Kennung steht an DEREN Zeile.
  const uhr = await einheit(userId, baueRoute(linie(8, 5), "coros"), { source: "COROS" });
  assert.equal((await sendeEinheitStrecke(userId, ohne)).ok, true);
  assert.equal((await spurVon(uhr)).garminCourseId, "1001");
  for (const id of [strava, ohne]) assert.equal((await spurVon(id)).garminCourseId, undefined);
  assert.equal((await sendeEinheitStrecke(userId, ohne)).ok, true);
  assert.deepEqual(g.log, [ANLEGEN, ERSETZEN]);
  // Ueber die Strava-Zeile geht es auch jetzt nicht.
  assert.equal((await sendeEinheitStrecke(userId, strava)).ok, false);
});

test("Einheit: haben zwei Quellen eine Spur, gilt die schon geschickte", async (t) => {
  for (const wieviel of [0, 1]) {
    const userId = await konto(t);
    const g = garmin(t);
    const ohne = await einheit(userId, leereRoute("garmin"));
    const andere = [];
    for (const [quelle, source] of [["coros", "COROS"], ["apple", "Apple Health"]]) andere.push(await einheit(userId, baueRoute(linie(8, 5), quelle), { source }));
    g.strecken.set("77", {});
    await db.update(activities).set({ route: { ...(await spurVon(andere[wieviel])), garminCourseId: "77" } }).where(eq(activities.id, andere[wieviel]));
    assert.equal((await sendeEinheitStrecke(userId, ohne)).ok, true);
    assert.deepEqual(g.log, [ERSETZEN], `die ${wieviel + 1}. Quelle war schon dort`);
  }
});

test("Einheit: was die App nach dem Ende des Zugangs nicht mehr zeigt, schickt sie auch nicht", async (t) => {
  const userId = await konto(t);
  const g = garmin(t);
  const id = await einheit(userId, baueRoute(linie(8, 5), "garmin"));
  await db.update(users).set({ createdAt: new Date("2026-08-20T08:00:00Z") }).where(eq(users.id, userId));
  await db.update(athleteProfiles).set({ setupCompletedAt: new Date(Date.now() - 90 * 86_400_000) }).where(eq(athleteProfiles.userId, userId));
  process.env.COACH_PROBEZEIT_AKTIV = "1";
  t.after(() => delete process.env.COACH_PROBEZEIT_AKTIV);
  assert.match((await sendeEinheitStrecke(userId, id)).text, /keine Strecke, die wir schicken können/);
  assert.deepEqual(g.log, []);
  delete process.env.COACH_PROBEZEIT_AKTIV;
  assert.equal((await sendeEinheitStrecke(userId, id)).ok, true);
});

test("Einheit: ohne Spur, von jemand anderem oder unbekannt gibt es eine Absage", async (t) => {
  const g = garmin(t);
  const [ich, andere] = [await konto(t), await konto(t)];
  for (const id of [
    await einheit(ich, null),
    await einheit(ich, leereRoute("garmin"), { date: shiftIsoDate(heute, -1) }),
    await einheit(andere, baueRoute(linie(8, 5), "garmin")),
    "11111111-1111-4111-8111-111111111111",
  ]) {
    assert.match((await sendeEinheitStrecke(ich, id)).text, /keine Strecke, die wir schicken können/);
  }
  assert.equal((await sendeEinheitStrecke(ich, "keine-id")).ok, false, "eine kaputte Kennung ist eine Absage, kein Absturz");
  assert.deepEqual(g.log, []);
});

// ── Der Coach ───────────────────────────────────────────────────────────────

test("manage_races strecke_auf_uhr: Erfolg nur nach Garmins Antwort, und jede Absage ist als solche erkennbar", async (t) => {
  const userId = await konto(t);
  const id = await wettkampf(userId);
  const sag = (mehr = {}) => executeRaceTool(userId, { action: "strecke_auf_uhr", id, ...mehr });
  const g = garmin(t);
  const ohneId = await sag({ id: undefined });
  assert.match(ohneId, /brauche ich die id/);
  assert.equal(istAblehnung(ohneId), true);
  const da = await sag();
  assert.match(da, /^Liegt in Garmin Connect/);
  assert.equal(istAblehnung(da), false);
  assert.equal(g.strecken.size, 1);

  const absagen = [];
  for (const status of [400, 401, 412, 429, 500]) {
    // Beim Ersetzen, damit auch 5xx nicht als "unbestaetigt" endet.
    garmin(t, { stoere: (name) => (name === ERSETZEN ? new Response("", { status, headers: { "retry-after": "600" } }) : name === LESEN ? Response.json({}) : null) });
    absagen.push(await sag());
  }
  const ohneStrecke = await wettkampf(userId, null);
  absagen.push(await sag({ id: ohneStrecke }), await sag({ id: await wettkampf(userId, { ...profil(linie(5, 50)), spur: undefined }) }));
  await db.update(races).set({ course: { ...profil(linie(5, 50)), garminCourseId: undefined } }).where(eq(races.id, id));
  garmin(t, { stoere: () => Response.json({}) });
  absagen.push(await sag());
  assert.equal(new Set(absagen).size, absagen.length, "jede Lage hat ihren eigenen Satz");
  for (const a of absagen) {
    assert.match(a, /^Senden fehlgeschlagen: /);
    assert.equal(istAblehnung(a), true, a);
  }
});
