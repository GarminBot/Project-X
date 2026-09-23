// Hoehenmeter je Einheit und pro Woche (AUFTRAG-STRECKE-UND-HOEHENMETER.md,
// Phase 1).
//
// ── DER BEFUND ──────────────────────────────────────────────────────────────
// Strava lieferte `total_elevation_gain` in jeder Liste, die wir abrufen, und
// der Wert wurde weggeworfen. In Produktion hatte am 23.09.2026 ein Athlet mit
// reinem Strava-Konto 28 Laeufe und Wanderungen in acht Wochen, alle ohne
// Hoehenmeter — neun Tage vor einem Trailrennen. Und auch bei Garmin, wo der
// Wert im Detail lag, ging er nie in den Kontext.
//
// Diese Tests halten fest:
//   1. Die Zuordnung zu Fuss/Rad (E-Bike zaehlt nicht, Bergsteigen ist kein Rad).
//   2. Der Wochenschnitt: Fenster, fehlende Historie, fehlende Werte.
//   3. Die Zusammenfuehrung: eine an Strava weitergeleitete Garmin-Einheit zaehlt
//      einmal, und ein Wert, der nur auf der Zweitquelle liegt, kommt mit.
//   4. Strava: der Wert aus der Liste landet in der Spalte, und das volle
//      Fenster wird genau EINMAL nachgeladen.
//   5. Die Spalte: Sync (setWhere + coalesce), Garmin-Spiegel, Nachtrag aus 0106.
//   6. Der Kontext: Zeile je Einheit, Wochenschnitt nur fuer Strecken-Sportarten.
//   7. Die 5.7.1-Ausnahme am Berg liest die Spalte, nicht nur das Detail.
import { test } from "node:test";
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

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities, connections } = await import("../db/schema.ts");
const { eq, and, sql } = await import("drizzle-orm");
const { upsertActivities, setActivityGarminDetail, getActivities, getAthleteProfile, upsertConnection, updateAthleteProfile } =
  await import("../lib/repo.ts");
const { hmBereich, hoehenmeterAuf, hoehenmeterLage, renderHoehenmeter } = await import("../lib/hoehenmeter.ts");
const { mergeDuplicateActivities } = await import("../lib/analyticsShaping.ts");
const { mergeGroupForCoaching, syncStravaForUser } = await import("../lib/sync.ts");
const { fetchStravaActivities } = await import("../lib/strava.ts");
const { encrypt } = await import("../lib/vault.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { berechneExecution } = await import("../lib/execution.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");

const HEUTE = todayIsoZurich();
const vor = (tage) => shiftIsoDate(HEUTE, -tage);

async function konto(sport = "laufsport") {
  const [u] = await db
    .insert(users)
    .values({ email: `hm-${randomUUID()}@example.invalid`, name: "Hoehe" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport, level: "amateur" });
  return u.id;
}
const weg = (uid) => db.delete(users).where(eq(users.id, uid));
const zeile = async (uid, externalId) =>
  (await db.select().from(activities).where(and(eq(activities.userId, uid), eq(activities.externalId, externalId))))[0];

/** Eine Einheit, wie sie nach getActivities aussieht (nur was die Rechnung liest). */
const einheit = (x) => ({
  id: randomUUID(),
  title: "Einheit",
  distanceKm: 10,
  durationMin: 60,
  avgHr: null,
  avgPaceMinPerKm: null,
  source: "Garmin",
  ...x,
});

// ── 1. Wohin die Hoehenmeter zaehlen ───────────────────────────────────────

test("hmBereich: zu Fuss, Rad — und was gar nicht zaehlt", () => {
  const faelle = {
    Lauf: "fuss",
    running: "fuss",
    trail_running: "fuss",
    treadmill_running: "fuss",
    Wandern: "fuss",
    Gehen: "fuss",
    hiking: "fuss",
    // classifySport kennt "mountain" fuer Mountainbike — Bergsteigen ist trotzdem zu Fuss.
    mountaineering: "fuss",
    Rad: "rad",
    cycling: "rad",
    mountain_biking: "rad",
    virtual_ride: "rad",
    // Der Motor hilft bergauf: das ist kein Training der Beine.
    "E-Bike": null,
    e_bike_mountain: null,
    Kraft: null,
    Fussball: null,
    Schwimmen: null,
  };
  for (const [typ, erwartet] of Object.entries(faelle)) assert.equal(hmBereich(typ), erwartet, typ);
});

test("hoehenmeterAuf: die Spalte zuerst, das Detail als Rueckfall, Unsinn faellt weg", () => {
  assert.equal(hoehenmeterAuf({ elevationGainM: 812, garminDetail: { hoehenmeter: 790 } }), 812);
  assert.equal(hoehenmeterAuf({ elevationGainM: null, garminDetail: { hoehenmeter: 790 } }), 790);
  assert.equal(hoehenmeterAuf({ elevationGainM: 0 }), 0, "0 ist ein echter Wert (Bahn, Laufband)");
  assert.equal(hoehenmeterAuf({ elevationGainM: null, garminDetail: null }), null);
  assert.equal(hoehenmeterAuf({ elevationGainM: 12000 }), null, "ueber 9000 m ist ein Messfehler, kein Berg");
});

// ── 2. Der Wochenschnitt ────────────────────────────────────────────────────

test("hoehenmeterLage: Fenster von 4 und 8 Wochen, groesste Einheit, fehlende Werte", () => {
  const lagen = hoehenmeterLage(
    [
      einheit({ date: vor(2), type: "trail_running", title: "Pilatus", elevationGainM: 1200 }),
      einheit({ date: vor(27), type: "Lauf", elevationGainM: 400 }), // letzter Tag der 4 Wochen
      einheit({ date: vor(28), type: "Lauf", elevationGainM: 300 }), // schon ausserhalb der 4 Wochen
      einheit({ date: vor(55), type: "Wandern", elevationGainM: 500 }), // letzter Tag der 8 Wochen
      einheit({ date: vor(56), type: "Lauf", elevationGainM: 9000 }), // ausserhalb — zaehlt nicht
      einheit({ date: vor(10), type: "Lauf", elevationGainM: null }), // ohne Wert
      einheit({ date: vor(5), type: "Rad", elevationGainM: 800 }),
      einheit({ date: vor(6), type: "E-Bike", elevationGainM: 1500 }), // zaehlt nirgends
      einheit({ date: vor(60), type: "Kraft" }), // nur die Historie: 60 Tage zurueck
    ],
    HEUTE,
  );
  const fuss = lagen.find((l) => l.bereich === "fuss");
  const rad = lagen.find((l) => l.bereich === "rad");
  assert.ok(fuss && rad);
  assert.equal(fuss.schnitt4, Math.round((1200 + 400) / 4));
  assert.equal(fuss.schnitt8, Math.round((1200 + 400 + 300 + 500) / 8));
  assert.deepEqual(fuss.groesste, { hm: 1200, date: vor(2), title: "Pilatus" });
  assert.equal(fuss.einheiten, 5, "vier mit Wert, eine ohne — die 56 Tage alte zaehlt nicht");
  assert.equal(fuss.ohneWert, 1);
  assert.equal(rad.schnitt4, 200, "das E-Bike zaehlt nicht zum Rad");
  assert.equal(lagen.length, 2);
});

test("hoehenmeterLage: ohne 8 Wochen Historie gibt es keinen 8-Wochen-Schnitt", () => {
  const lagen = hoehenmeterLage(
    [einheit({ date: vor(1), type: "Lauf", elevationGainM: 300 }), einheit({ date: vor(30), type: "Lauf", elevationGainM: 100 })],
    HEUTE,
  );
  assert.equal(lagen[0].schnitt4, 75);
  assert.equal(lagen[0].schnitt8, null, "die Wochen davor waren nicht trainingsfrei, sie sind nur nicht da");
  const neu = hoehenmeterLage([einheit({ date: vor(3), type: "Lauf", elevationGainM: 300 })], HEUTE);
  assert.equal(neu[0].schnitt4, null);
  assert.match(renderHoehenmeter(neu), /noch keine 4 Wochen Historie/);
});

test("hoehenmeterLage: ein Bereich nur mit fehlenden Werten sagt nichts — auch keine 0", () => {
  const lagen = hoehenmeterLage([einheit({ date: vor(1), type: "Lauf", elevationGainM: null }), einheit({ date: vor(70), type: "Kraft" })], HEUTE);
  assert.deepEqual(lagen, []);
  assert.equal(renderHoehenmeter(lagen), "");
});

// ── 3. Die Zusammenfuehrung ─────────────────────────────────────────────────

test("Zusammenfuehrung: der Wert der Zweitquelle kommt mit, die Einheit zaehlt einmal", () => {
  // Garmin fuehrt (Werkseinstellung), hat die Hoehenmeter aber noch nicht —
  // der Detailabruf kommt erst spaeter. Die Strava-Kopie traegt sie.
  const garmin = einheit({ date: vor(1), type: "trail_running", source: "Garmin", elevationGainM: null, elevationLossM: null });
  const strava = einheit({ date: vor(1), type: "Lauf", source: "Strava", elevationGainM: 812, elevationLossM: null });
  const zusammen = mergeDuplicateActivities([garmin, strava]);
  assert.equal(zusammen.length, 1, "dieselbe reale Einheit");
  assert.equal(zusammen[0].source, "Garmin");
  assert.equal(zusammen[0].elevationGainM, 812);
  assert.equal(hoehenmeterLage([...zusammen, einheit({ date: vor(60), type: "Kraft" })], HEUTE)[0].schnitt4, 203);

  const fuerCoaching = mergeGroupForCoaching([garmin, strava]);
  assert.equal(fuerCoaching.source, "Garmin");
  assert.equal(fuerCoaching.elevationGainM, 812, "auch die Rueckmeldung nach dem Training sieht den Wert");
});

// ── 4. Strava ───────────────────────────────────────────────────────────────

/** Ein Strava-Listeneintrag, so wie die API ihn liefert (Auszug). */
const stravaLauf = (id, hm, datum = vor(1)) => ({
  id,
  name: "Lauf",
  type: "Run",
  start_date_local: `${datum}T07:00:00Z`,
  distance: 10000,
  moving_time: 3600,
  ...(hm === undefined ? {} : { total_elevation_gain: hm }),
});

async function mitFetch(antwort, fn) {
  const echt = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    const r = antwort(String(url));
    return new Response(r === null ? "" : JSON.stringify(r), { status: r === null ? 404 : 200, headers: { "content-type": "application/json" } });
  };
  try {
    return { wert: await fn(), urls };
  } finally {
    globalThis.fetch = echt;
  }
}

test("Strava: total_elevation_gain aus der Liste landet als Hoehenmeter in der Zeile", async () => {
  const { wert } = await mitFetch(
    () => [stravaLauf(1, 812.4), stravaLauf(2, 0), stravaLauf(3, undefined), stravaLauf(4, 12000), stravaLauf(5, -3)],
    () => fetchStravaActivities("tok", 0),
  );
  assert.deepEqual(
    wert.map((a) => a.elevationGainM),
    [812, 0, null, null, null],
    "gerundet; 0 bleibt 0; fehlend, ueber 9000 m und negativ werden null",
  );
});

test("Strava: das volle Fenster wird genau EINMAL nachgeladen, danach wieder 14 Tage", async (t) => {
  const uid = await konto();
  t.after(() => weg(uid));
  await upsertConnection(uid, "strava", { accessTokenEnc: encrypt("tok"), externalId: "1" });
  // Eine Strava-Einheit liegt schon da: es ist KEIN Erst-Sync.
  await upsertActivities(uid, [
    { externalId: "900", date: vor(40), title: "Alt", type: "Lauf", distanceKm: 8, durationMin: 45, avgHr: null, avgPaceMinPerKm: null, source: "Strava" },
  ]);

  const antwort = (url) => (url.includes("/athlete/activities") ? [stravaLauf(900, 350, vor(40)), stravaLauf(901, 523.6)] : null);
  const tageZurueck = (urls) => {
    const after = Number(new URL(urls.find((u) => u.includes("/athlete/activities"))).searchParams.get("after"));
    return Math.round((Date.now() / 1000 - after) / 86_400);
  };

  const erster = await mitFetch(antwort, () => syncStravaForUser(uid));
  assert.equal(tageZurueck(erster.urls), 90, "der erste Lauf nach dem Umbau holt das volle Fenster");
  assert.equal((await zeile(uid, "900")).elevationGainM, 350, "die 40 Tage alte Einheit bekommt ihren Wert nach");
  assert.equal((await zeile(uid, "901")).elevationGainM, 524);
  const [conn] = await db.select().from(connections).where(and(eq(connections.userId, uid), eq(connections.provider, "strava")));
  assert.ok(conn.meta?.hoehenmeterNachtrag, "der Nachtrag ist vermerkt");

  const zweiter = await mitFetch(antwort, () => syncStravaForUser(uid));
  assert.equal(tageZurueck(zweiter.urls), 14, "danach wieder das schmale Fenster — sonst ginge jeder Tick tief");
});

// ── 5. Die Spalte ───────────────────────────────────────────────────────────

test("activities.elevation_gain_m — Sync, Garmin-Spiegel, Nachtrag", async (t) => {
  const uid = await konto();
  t.after(() => weg(uid));
  const basis = { date: vor(3), title: "Lauf", type: "Lauf", distanceKm: 12, durationMin: 70, avgHr: 150, avgPaceMinPerKm: 5.8, startedAt: null };

  await t.test("ein Wert fuer eine bestehende Zeile wird nachgetragen (setWhere zaehlt ihn als Aenderung)", async () => {
    assert.equal(await upsertActivities(uid, [{ ...basis, externalId: "s-1", source: "Strava" }]), 1);
    assert.equal((await zeile(uid, "s-1")).elevationGainM, null);
    const geschrieben = await upsertActivities(uid, [{ ...basis, externalId: "s-1", source: "Strava", elevationGainM: 640 }]);
    assert.equal(geschrieben, 1, "ohne die Spalte in setWhere gaelte die Zeile als unveraendert — der Nachtrag fiele aus");
    assert.equal((await zeile(uid, "s-1")).elevationGainM, 640);
  });

  await t.test("ein fehlender Wert loescht nichts und zaehlt nicht als Aenderung", async () => {
    assert.equal(await upsertActivities(uid, [{ ...basis, externalId: "s-1", source: "Strava", elevationGainM: null }]), 0);
    assert.equal((await zeile(uid, "s-1")).elevationGainM, 640);
  });

  await t.test("Garmins Detailabruf spiegelt Auf- und Abstieg in die Spalten", async () => {
    await upsertActivities(uid, [{ ...basis, externalId: "g-1", source: "Garmin" }]);
    assert.equal(await setActivityGarminDetail(uid, "g-1", { maxHr: 175, hoehenmeter: 655, hoehenmeterAb: 648 }), true);
    const z = await zeile(uid, "g-1");
    assert.equal(z.elevationGainM, 655);
    assert.equal(z.elevationLossM, 648);
    assert.equal(z.garminDetail?.hoehenmeter, 655, "das jsonb bleibt");
  });

  await t.test("ein bestehender Wert wird nicht ueberschrieben, ein Detail ohne Hoehe laesst ihn stehen", async () => {
    await setActivityGarminDetail(uid, "g-1", { hoehenmeter: 999 });
    assert.equal((await zeile(uid, "g-1")).elevationGainM, 655);
    await setActivityGarminDetail(uid, "g-1", { versuche: 2 }, { erledigt: false });
    assert.equal((await zeile(uid, "g-1")).elevationGainM, 655);
  });

  await t.test("Apple Health schreibt ueber denselben Weg", async () => {
    await upsertActivities(uid, [{ ...basis, externalId: "a-1", source: "Apple Health" }]);
    await setActivityGarminDetail(uid, "a-1", { quelle: "Apple Health", hoehenmeter: 210 }, { source: "Apple Health" });
    assert.equal((await zeile(uid, "a-1")).elevationGainM, 210);
  });

  await t.test("Migration 0106 traegt den Altbestand aus dem jsonb nach — Unsinn nicht", async () => {
    await db.insert(activities).values([
      { userId: uid, ...basis, externalId: "alt-1", source: "Garmin", garminDetail: { hoehenmeter: 430 } },
      { userId: uid, ...basis, externalId: "alt-2", source: "Garmin", garminDetail: { hoehenmeter: 12000 } },
    ]);
    const datei = readFileSync(new URL("../db/migrations/0106_aktivitaeten_hoehenmeter.sql", import.meta.url), "utf8");
    const nachtrag = datei
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .find((s) => /UPDATE "activities"/.test(s));
    assert.ok(nachtrag, "der Nachtrag steht in der Migration");
    await db.execute(sql.raw(nachtrag));
    assert.equal((await zeile(uid, "alt-1")).elevationGainM, 430);
    assert.equal((await zeile(uid, "alt-2")).elevationGainM, null, "ueber 9000 m waere ein Phantom-Berg in jeder Wochensumme");
  });

  await t.test("die schlanke Liste traegt die Spalten — dort liest der Kontext", async () => {
    const liste = await getActivities(uid, 20);
    assert.equal(liste.find((a) => a.externalId === "g-1")?.elevationGainM, 655);
    assert.equal(liste.find((a) => a.externalId === "g-1")?.elevationLossM, 648);
    assert.equal(liste.find((a) => a.externalId === "s-1")?.elevationGainM, 640);
  });
});

// ── 6. Der Kontext ──────────────────────────────────────────────────────────

async function kontextFuer(uid, races = []) {
  const profile = await getAthleteProfile(uid);
  const acts = await getActivities(uid, 500);
  return buildAthleteContext({
    profile,
    memory: [],
    activities: acts,
    healthDays: [],
    zyklusTage: [],
    races,
    plan: [],
    compact: true,
    mahlzeitenFenster: [],
  });
}

test("Kontext: Hoehenmeter je Einheit und pro Woche, aus den ZUSAMMENGEFUEHRTEN Einheiten", async (t) => {
  const uid = await konto("laufsport");
  t.after(() => weg(uid));
  const lauf = (externalId, source, date, type, extra = {}) => ({
    externalId,
    date,
    title: `Trail ${externalId}`,
    type,
    distanceKm: 14,
    durationMin: 95,
    avgHr: 150,
    avgPaceMinPerKm: 6.8,
    source,
    ...extra,
  });
  await upsertActivities(uid, [
    // Dieselbe reale Einheit zweimal: Garmin zeichnet auf, Strava bekommt sie weitergereicht.
    lauf("g-1", "Garmin", vor(3), "trail_running"),
    lauf("s-1", "Strava", vor(3), "Lauf", { elevationGainM: 812 }),
    lauf("s-2", "Strava", vor(20), "Lauf", { elevationGainM: 400 }),
    // Nur fuer die Historie: 60 Tage zurueck, ausserhalb beider Fenster.
    lauf("s-3", "Strava", vor(60), "Lauf", { elevationGainM: 100 }),
  ]);
  // Garmins Detailabruf bringt seinen eigenen, leicht anderen Wert.
  await setActivityGarminDetail(uid, "g-1", { hoehenmeter: 805 });

  const text = await kontextFuer(uid);
  // Zusammengefuehrt fuehrt Garmin: 805 + 400. Roh gezaehlt waeren es
  // 805 + 812 + 400 — der Berg vom Dienstag zweimal.
  assert.match(text, /Hoehenmeter zu Fuss: Ø 301\/Woche \(4 Wochen\), Ø 151\/Woche \(8 Wochen\), groesste Einheit 805 Hm/);
  assert.match(text, /Trail g-1 \[trail_running\][^\n]*805 Hm/, "die Einheit selbst traegt ihre Hoehenmeter");

  await t.test("fuer einen Fussballer ohne Lauf im Kalender keine Zeile", async () => {
    await updateAthleteProfile(uid, { sport: "fussball" });
    const ohne = await kontextFuer(uid);
    assert.doesNotMatch(ohne, /Hoehenmeter zu Fuss/);
    // Die Zeile der Einheit bleibt — sie beschreibt, was war.
    assert.match(ohne, /805 Hm/);
  });

  await t.test("… aber mit einem kuenftigen Laufwettkampf schon", async () => {
    const mit = await kontextFuer(uid, [
      { id: "r1", date: shiftIsoDate(HEUTE, 30), name: "Stauseelauf", priority: "A", sport: "laufsport", kind: "wettkampf" },
    ]);
    assert.match(mit, /Hoehenmeter zu Fuss: Ø 301\/Woche/);
  });
});

// ── 7. Die 5.7.1-Ausnahme am Berg ──────────────────────────────────────────

test("5.7.1: unruhige Watt am Berg sind plausibel — auch ohne Garmin-Detail, ueber die Spalte", () => {
  const fahrt = { type: "Rad", durationMin: 90, distanceKm: 40, avgHr: 140, avgWatts: 200, normalizedWatts: 250, garminDetail: null };
  const mitSpalte = berechneExecution({ ...fahrt, hoehenmeter: 1450 }, null).hinweise.join(" ");
  assert.match(mitSpalte, /bei 1450 Hoehenmetern aber plausibel/);
  const ohne = berechneExecution(fahrt, null).hinweise.join(" ");
  assert.doesNotMatch(ohne, /plausibel/, "ohne Hoehenmeter bleibt es beim Hinweis auf das zweite Signal");
});
