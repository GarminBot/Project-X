// Die Strecke aus Stravas Detailantwort — und der Weg, auf dem sie sichtbar wird.
//
// ── DER ANLASS ─────────────────────────────────────────────────────────────
// Am 17.09.2026 trugen 178 Garmin-Einheiten eine Karte und 0 von 449
// Strava-Einheiten. Fuer Athleten MIT Garmin war das folgenlos (ihre
// Strava-Zeilen sind Kopien, angezeigt wird die Garmin-Zeile), aber zwei
// Athleten haben gar kein Garmin — fuer die gab es keine einzige Strecke.
// Stravas Detailantwort, die wir fuer die Segmente ohnehin holen, traegt sie
// als fertige Polyline im selben Format, in dem wir sie ablegen.
//
// ── UND DER GROESSERE FUND DANEBEN ─────────────────────────────────────────
// Weder mergeDuplicateActivities (Anzeige) noch mergeGroupForCoaching
// (Post-Workout) fuehrten `route` oder `stravaSegments` ueber die Gruppe
// zusammen. Fuer die Segmente heisst das: sie liegen per Konstruktion NUR auf
// der Strava-Zeile, die Basis ist aber die Garmin-Zeile — gemessen erreichten
// 253 von 276 Auswertungen niemanden. Fuer die Strecke waere nach diesem
// Umbau genau dasselbe passiert: 150 Einheiten in Produktion haben eine
// Garmin-Zeile ohne Route und ein Strava-Pendant.
//
// Diese Tests halten beides fest:
//   1. Der Leser holt die Spur aus derselben Antwort und verwirft Unsinn.
//   2. Bei der ausgeduennten Fassung kommt die Laenge aus der Messung.
//   3. Beide Merges ergaenzen Strecke und Segmente aus der Zweitquelle.
//   4. Eine LEERE Route ("geprueft, keine Spur") beendet die Suche NICHT.
//   5. Der Nachlauf findet genau die Zeilen, die eine Spur bekommen koennen.
//   6. Waechter: die Anzeige prueft auf eine Linie, nicht auf Vorhandensein.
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
  throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { kodierePolyline, hatSpur, leereRoute, baueRoute } = await import("../lib/route.ts");
const { fetchStravaDetail } = await import("../lib/stravaSegments.ts");
const { mergeDuplicateActivities } = await import("../lib/analyticsShaping.ts");
const { mergeGroupForCoaching } = await import("../lib/sync.ts");

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// ── Eine echte Runde, grob nachgebaut: Kuenten AG, rund 1.2 km ─────────────
//
// Zwoelf Punkte auf 47.42/8.28 mit je rund 100 m Abstand. Klein genug zum
// Nachrechnen, gross genug, dass baueRoute() nicht an der Mindestzahl
// scheitert.
const PUNKTE = Array.from({ length: 12 }, (_, i) => ({ lat: 47.42 + i * 0.0009, lon: 8.28 + i * 0.0004 }));
const VOLL = kodierePolyline(PUNKTE);
// Die "ausgeduennte" Fassung: nur jeder vierte Punkt. Genau so liefert Strava
// summary_polyline — dieselbe Runde, weniger Stuetzstellen.
const KURZ = kodierePolyline(PUNKTE.filter((_, i) => i % 4 === 0));

function stravaAntwort(zusatz = {}) {
  return {
    id: 123,
    name: "Lunch Run",
    distance: 1180.5,
    calories: 612,
    segment_efforts: [],
    map: { id: "a123", polyline: VOLL, summary_polyline: KURZ },
    ...zusatz,
  };
}

async function mitFetch(body, status, fn) {
  const echt = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(status === 404 ? "" : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  try {
    return await fn();
  } finally {
    globalThis.fetch = echt;
  }
}

// ── 1./2. Der Leser ────────────────────────────────────────────────────────

test("fetchStravaDetail liest die Strecke aus derselben Antwort", async (t) => {
  await t.test("die volle Polyline ergibt eine Route mit gerechneter Laenge", async () => {
    const r = await mitFetch(stravaAntwort(), 200, () => fetchStravaDetail("tok", "123"));
    assert.ok(r.route, "keine Route gelesen");
    assert.equal(r.route.quelle, "strava");
    assert.ok(r.route.punkte >= 2, "die Spur muss Stuetzstellen haben");
    // Aus denselben Punkten gerechnet wie baueRoute es tut — kein Rueckfall
    // auf die gemessene Distanz, weil die volle Spur vorliegt.
    assert.equal(r.route.laengeM, baueRoute(PUNKTE, "strava").laengeM);
    assert.notEqual(r.route.laengeM, 1181, "hier darf NICHT die gemessene Distanz stehen");
  });

  await t.test("das Begrenzungsrechteck passt zu den Punkten", async () => {
    const r = await mitFetch(stravaAntwort(), 200, () => fetchStravaDetail("tok", "123"));
    assert.ok(Math.abs(r.route.minLat - 47.42) < 0.001);
    assert.ok(r.route.maxLat > r.route.minLat);
    assert.ok(r.route.maxLon > r.route.minLon);
  });

  await t.test("ohne volle Polyline zaehlt die GEMESSENE Distanz, nicht die gerechnete", async () => {
    // Das ist der Kern: aus einer ausgeduennten Spur gerechnet waere die
    // Laenge systematisch zu kurz, weil jede weggelassene Kurve abschneidet.
    const nurKurz = stravaAntwort({ map: { id: "a", summary_polyline: KURZ } });
    const r = await mitFetch(nurKurz, 200, () => fetchStravaDetail("tok", "123"));
    assert.ok(r.route, "auch die ausgeduennte Fassung ergibt eine Karte");
    assert.equal(r.route.laengeM, 1181, "die Laenge muss aus daten.distance kommen");
  });

  await t.test("ausgeduennt UND ohne Distanz: lieber die gerechnete Laenge als keine Karte", async () => {
    const ohne = stravaAntwort({ map: { id: "a", summary_polyline: KURZ } });
    delete ohne.distance;
    const r = await mitFetch(ohne, 200, () => fetchStravaDetail("tok", "123"));
    assert.ok(r.route, "die Karte ist der Zweck — sie darf daran nicht scheitern");
    assert.ok(r.route.laengeM > 0);
  });

  await t.test("kein map-Feld, leere Strings oder Unsinn ergeben null", async () => {
    const faelle = [
      stravaAntwort({ map: null }),
      stravaAntwort({ map: {} }),
      stravaAntwort({ map: { polyline: "", summary_polyline: "" } }),
      stravaAntwort({ map: { polyline: 42 } }),
    ];
    for (const f of faelle) {
      const r = await mitFetch(f, 200, () => fetchStravaDetail("tok", "1"));
      assert.equal(r.route, null, `sollte null sein: ${JSON.stringify(f.map)}`);
    }
    const ohne = stravaAntwort();
    delete ohne.map;
    assert.equal((await mitFetch(ohne, 200, () => fetchStravaDetail("tok", "1"))).route, null);
  });

  await t.test("ein einzelner Punkt ist keine Strecke", async () => {
    const einer = stravaAntwort({ map: { polyline: kodierePolyline([{ lat: 47.42, lon: 8.28 }]) } });
    const r = await mitFetch(einer, 200, () => fetchStravaDetail("tok", "1"));
    assert.equal(r.route, null);
  });

  await t.test("Segmente und Kalorien kommen unveraendert mit (Regression)", async () => {
    const r = await mitFetch(
      stravaAntwort({
        segment_efforts: [
          {
            name: "Anstieg",
            elapsed_time: 210,
            distance: 800,
            pr_rank: 1,
            segment: { name: "Anstieg", distance: 800, average_grade: 5.2 },
          },
        ],
      }),
      200,
      () => fetchStravaDetail("tok", "1"),
    );
    assert.equal(r.kalorien, 612);
    assert.equal(r.segmente.length, 1);
    assert.equal(r.segmente[0].prRang, 1);
  });
});

// ── 3./4. Die Zusammenfuehrung ueber die Quellen ───────────────────────────

const ECHT = baueRoute(PUNKTE, "strava");

function zeile(quelle, extra = {}) {
  return {
    id: `${quelle}-1`,
    date: "2026-09-13",
    title: quelle === "Garmin" ? "Kuenten - Longrun" : "Lunch Run",
    type: quelle === "Garmin" ? "running" : "Lauf",
    distanceKm: 9.02,
    durationMin: 52,
    avgHr: null,
    avgPaceMinPerKm: null,
    source: quelle,
    ...extra,
  };
}

test("die Strecke wird ueber die Duplikat-Gruppe hinweg ergaenzt", async (t) => {
  await t.test("Anzeige: Garmin fuehrt ohne Spur, Strava hat eine — die Karte kommt an", () => {
    const [b] = mergeDuplicateActivities([zeile("Strava", { route: ECHT }), zeile("Garmin")], ["Garmin", "Strava"]);
    assert.equal(b.source, "Garmin", "die Geraetezeile bleibt die Basis");
    assert.ok(hatSpur(b.route), "ohne diese Ergaenzung bliebe die Karte leer");
    assert.equal(b.route.quelle, "strava");
  });

  await t.test("Anzeige: eine eigene Spur der Basis wird nicht ersetzt", () => {
    const eigene = baueRoute(PUNKTE.slice(0, 6), "garmin");
    const [b] = mergeDuplicateActivities(
      [zeile("Strava", { route: ECHT }), zeile("Garmin", { route: eigene })],
      ["Garmin", "Strava"],
    );
    assert.equal(b.route.quelle, "garmin");
  });

  await t.test("eine LEERE Route beendet die Suche nicht", () => {
    // "geprueft, keine Spur" ist ein gueltiger Wert. Wuerde er als Treffer
    // zaehlen, verdeckte ein Indoor-Befund der einen Quelle die echte Spur
    // der anderen — genau dafuer gibt es hatSpur().
    const [b] = mergeDuplicateActivities(
      [zeile("Strava", { route: ECHT }), zeile("Garmin", { route: leereRoute("garmin") })],
      ["Garmin", "Strava"],
    );
    assert.ok(hatSpur(b.route), "die leere Marke darf die echte Spur nicht verdecken");
    assert.equal(b.route.quelle, "strava");
  });

  await t.test("Post-Workout: Strecke UND Segmente kommen an der Basis an", () => {
    const segmente = [{ name: "Anstieg", sekunden: 210, distanzM: 800, prRang: 1 }];
    const b = mergeGroupForCoaching(
      [zeile("Strava", { route: ECHT, stravaSegments: segmente }), zeile("Garmin")],
      ["Garmin", "Strava"],
    );
    assert.equal(b.source, "Garmin");
    assert.ok(hatSpur(b.route), "ohne die Spur geht kein Streckenbild per Telegram raus");
    assert.equal(b.stravaSegments?.length, 1, "die Segment-Auswertung erreichte bis dahin niemanden");
  });

  await t.test("Regression: eine einzelne Quelle bleibt unveraendert", () => {
    const nur = [zeile("Strava", { route: ECHT })];
    const [b] = mergeDuplicateActivities(nur, ["Garmin", "Strava"]);
    assert.equal(b.route, ECHT);
    assert.equal(b.source, "Strava");
    const c = mergeGroupForCoaching(nur, ["Garmin", "Strava"]);
    assert.equal(c.route, ECHT);
  });

  await t.test("Regression: zwei verschiedene Einheiten werden nicht vermischt", () => {
    const anders = { ...zeile("Garmin"), date: "2026-09-12", distanceKm: 21.1 };
    const gruppen = mergeDuplicateActivities([zeile("Strava", { route: ECHT }), anders], ["Garmin", "Strava"]);
    assert.equal(gruppen.length, 2, "anderer Tag, andere Distanz — keine Gruppe");
    const garmin = gruppen.find((g) => g.source === "Garmin");
    assert.ok(!hatSpur(garmin.route), "die fremde Spur darf nicht wandern");
  });
});

test("hatSpur unterscheidet 'keine Route' von 'geprueft, keine Spur'", () => {
  assert.equal(hatSpur(ECHT), true);
  assert.equal(hatSpur(leereRoute("garmin")), false, "die Marke traegt keine Linie");
  assert.equal(hatSpur(null), false);
  assert.equal(hatSpur(undefined), false);
  assert.equal(hatSpur({}), false);
  assert.equal(hatSpur("garmin"), false);
});

// ── 5. Der Nachlauf gegen die echte Datenbank ──────────────────────────────

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const { getActivitiesOhneRouteStrava, setActivityStravaSegments, setActivityRoute, upsertActivities } =
  await import("../lib/repo.ts");

const heute = new Date().toISOString().slice(0, 10);

test("getActivitiesOhneRouteStrava findet genau die Zeilen, die eine Spur bekommen koennen", async (t) => {
  const [u] = await db
    .insert(users)
    .values({ email: `spur-${randomUUID()}@test.local`, name: "Spur" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  t.after(async () => {
    await db.delete(users).where(eq(users.id, u.id));
  });

  const basis = { date: heute, title: "Lauf", type: "Lauf", durationMin: 50, avgHr: null, avgPaceMinPerKm: null, startedAt: null };
  await upsertActivities(u.id, [
    { ...basis, externalId: "s-offen", source: "Strava", distanceKm: 9 },
    { ...basis, externalId: "s-indoor", source: "Strava", distanceKm: 0 },
    { ...basis, externalId: "s-neu", source: "Strava", distanceKm: 9 },
    { ...basis, externalId: "g-1", source: "Garmin", distanceKm: 9 },
  ]);
  const hole = async (ext) =>
    (await db.select().from(activities).where(and(eq(activities.userId, u.id), eq(activities.externalId, ext))))[0];

  // Zwei Zeilen gelten als "Detail geholt", eine bleibt frisch.
  await setActivityStravaSegments((await hole("s-offen")).id, null);
  await setActivityStravaSegments((await hole("s-indoor")).id, null);

  await t.test("nur bearbeitete Strava-Zeilen mit Distanz und ohne Route", async () => {
    const offen = await getActivitiesOhneRouteStrava(u.id, 10, 120);
    const ids = offen.map((a) => a.externalId);
    assert.deepEqual(ids, ["s-offen"], `unerwartete Auswahl: ${ids.join(", ")}`);
  });

  await t.test("eine gesetzte Spur nimmt die Zeile aus der Warteschlange", async () => {
    await setActivityRoute(u.id, "s-offen", ECHT);
    assert.equal((await getActivitiesOhneRouteStrava(u.id, 10, 120)).length, 0);
    const z = await hole("s-offen");
    assert.ok(hatSpur(z.route));
    assert.equal(z.route.quelle, "strava");
  });

  await t.test("auch der leere Befund nimmt sie heraus — sonst laeuft sie ewig mit", async () => {
    await setActivityStravaSegments((await hole("s-neu")).id, null);
    assert.equal((await getActivitiesOhneRouteStrava(u.id, 10, 120)).length, 1);
    await setActivityRoute(u.id, "s-neu", leereRoute("strava"));
    assert.equal((await getActivitiesOhneRouteStrava(u.id, 10, 120)).length, 0);
  });

  await t.test("der Detailabruf schreibt Segmente, Kalorien UND Spur in EINEM Update", async () => {
    await upsertActivities(u.id, [{ ...basis, externalId: "s-alles", source: "Strava", distanceKm: 9 }]);
    const z = await hole("s-alles");
    await setActivityStravaSegments(z.id, [{ name: "A", sekunden: 100, distanzM: 400 }], 612, ECHT);
    const nach = await hole("s-alles");
    assert.equal(nach.calories, 612);
    assert.equal(nach.stravaSegments.length, 1);
    assert.ok(hatSpur(nach.route));
    assert.ok(nach.stravaSegmentsAt instanceof Date);
  });

  await t.test("eine bestehende Spur wird nicht ueberschrieben (COALESCE wie bei den Kalorien)", async () => {
    const andere = baueRoute(PUNKTE.slice(0, 5), "strava");
    await setActivityStravaSegments((await hole("s-alles")).id, null, null, andere);
    assert.equal((await hole("s-alles")).route.punkte, ECHT.punkte, "die erste Spur muss bleiben");
  });
});

// ── 6. Waechter ────────────────────────────────────────────────────────────

test("die Verdrahtung haelt (Waechter)", () => {
  const sync = lies("../lib/sync.ts");
  assert.match(
    sync,
    /const \{ segmente, kalorien, route \} = await fetchStravaDetail/,
    "der Segment-Abruf nimmt die Spur nicht entgegen — sie wuerde geholt und verworfen",
  );
  assert.match(sync, /holeStravaStreckenNach\(userId, accessToken\)/, "der Nachlauf hat keinen Aufrufer");
  assert.match(
    sync,
    /getActivitiesOhneRouteStrava\(userId, MAX_ROUTEN_NACHLAUF_PRO_LAUF, ROUTEN_NACHLAUF_TAGE\)/,
    "der Nachlauf laeuft nicht gegen die gedeckelte Auswahl",
  );

  // Die Anzeige muss auf eine LINIE pruefen, nicht auf Vorhandensein: sonst
  // steht ueber jeder Indoor-Einheit ein leerer grauer Rahmen.
  const panel = lies("../components/ActivitiesPanel.tsx");
  assert.match(panel, /\{hatSpur\(activity\.route\) \?/, "die Detailkarte prueft nicht auf eine tatsaechliche Spur");

  // Und beide Merges muessen die zwei Felder fuehren.
  assert.match(
    lies("../lib/analyticsShaping.ts"),
    /if \(!hatSpur\(base\.route\) && hatSpur\(other\.route\)\) base\.route = other\.route;/,
    "die Anzeige-Zusammenfuehrung ergaenzt die Strecke nicht",
  );
  assert.match(
    sync,
    /if \(base\.stravaSegments == null && other\.stravaSegments != null\) base\.stravaSegments = other\.stravaSegments;/,
    "die Post-Workout-Zusammenfuehrung ergaenzt die Segmente nicht",
  );
});
