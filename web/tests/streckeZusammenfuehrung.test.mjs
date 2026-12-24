// Die Strecke ueber die Duplikat-Gruppe: hat die fuehrende Zeile keine Spur,
// kommt sie von der zweiten Aufzeichnung derselben Einheit.
//
// ── DER ANLASS ─────────────────────────────────────────────────────────────
// Am 17.09.2026 fuehrte weder mergeDuplicateActivities (Anzeige) noch
// mergeGroupForCoaching (Post-Workout) die Spur ueber die Gruppe zusammen:
// 150 Einheiten in Produktion hatten eine Garmin-Zeile ohne Route und eine
// zweite Zeile mit einer.
//
// Bis zum 23.12.2026 hiess die Datei stravaStrecke.test.mjs und pruefte auch,
// wie die Spur aus Stravas Detailantwort kam. Von Strava holen wir keine
// Strecken mehr (lib/stravaGrenze.ts); die Regeln unten gelten fuer jede
// andere Zweitquelle.
//   1. Beide Merges ergaenzen die Strecke aus der Zweitquelle.
//   2. Eine LEERE Route ("geprueft, keine Spur") beendet die Suche NICHT.
//   3. Waechter: die Anzeige prueft auf eine Linie, nicht auf Vorhandensein.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { hatSpur, leereRoute, baueRoute } = await import("../lib/route.ts");
const { mergeDuplicateActivities } = await import("../lib/analyticsShaping.ts");
const { mergeGroupForCoaching } = await import("../lib/sync.ts");

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// ── Eine echte Runde, grob nachgebaut: Kuenten AG, rund 1.2 km ─────────────
//
// Zwoelf Punkte auf 47.42/8.28 mit je rund 100 m Abstand. Klein genug zum
// Nachrechnen, gross genug, dass baueRoute() nicht an der Mindestzahl
// scheitert.
const PUNKTE = Array.from({ length: 12 }, (_, i) => ({ lat: 47.42 + i * 0.0009, lon: 8.28 + i * 0.0004 }));

// ── 1./2. Die Zusammenfuehrung ueber die Quellen ───────────────────────────

const ECHT = baueRoute(PUNKTE, "polar");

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
  await t.test("Anzeige: Garmin fuehrt ohne Spur, die Zweitquelle hat eine — die Karte kommt an", () => {
    const [b] = mergeDuplicateActivities([zeile("Polar", { route: ECHT }), zeile("Garmin")], ["Garmin", "Polar"]);
    assert.equal(b.source, "Garmin", "die Geraetezeile bleibt die Basis");
    assert.ok(hatSpur(b.route), "ohne diese Ergaenzung bliebe die Karte leer");
    assert.equal(b.route.quelle, "polar");
  });

  await t.test("Anzeige: eine eigene Spur der Basis wird nicht ersetzt", () => {
    const eigene = baueRoute(PUNKTE.slice(0, 6), "garmin");
    const [b] = mergeDuplicateActivities(
      [zeile("Polar", { route: ECHT }), zeile("Garmin", { route: eigene })],
      ["Garmin", "Polar"],
    );
    assert.equal(b.route.quelle, "garmin");
  });

  await t.test("eine LEERE Route beendet die Suche nicht", () => {
    // "geprueft, keine Spur" ist ein gueltiger Wert. Wuerde er als Treffer
    // zaehlen, verdeckte ein Indoor-Befund der einen Quelle die echte Spur
    // der anderen — genau dafuer gibt es hatSpur().
    const [b] = mergeDuplicateActivities(
      [zeile("Polar", { route: ECHT }), zeile("Garmin", { route: leereRoute("garmin") })],
      ["Garmin", "Polar"],
    );
    assert.ok(hatSpur(b.route), "die leere Marke darf die echte Spur nicht verdecken");
    assert.equal(b.route.quelle, "polar");
  });

  await t.test("Post-Workout: die Strecke kommt an der Basis an", () => {
    const b = mergeGroupForCoaching(
      [zeile("Polar", { route: ECHT }), zeile("Garmin")],
      ["Garmin", "Polar"],
    );
    assert.equal(b.source, "Garmin");
    assert.ok(hatSpur(b.route), "ohne die Spur geht kein Streckenbild per Telegram raus");
  });

  await t.test("Post-Workout: auch Runden, Messreihe und Watt kommen von der zweiten Quelle", () => {
    const garminDetail = { trittfrequenz: 171, runden: [{ sekunden: 300 }, { sekunden: 290 }] };
    const workoutSeries = { schrittSek: 60, startAt: "2026-09-13T08:00:00Z", reihen: { heartRate: [120, 130] } };
    const mehr = { garminDetail, workoutSeries, avgWatts: 280, normalizedWatts: 291 };
    const b = mergeGroupForCoaching([zeile("Polar", mehr), zeile("Garmin", { garminDetail: { kalorien: 600, nurZusammenfassung: true } })], ["Garmin", "Polar"]);
    assert.equal(b.source, "Garmin");
    assert.deepEqual([b.garminDetail, b.workoutSeries, b.avgWatts, b.normalizedWatts], [garminDetail, workoutSeries, 280, 291]);
    // Hat die fuehrende Zeile die Aufzeichnung selbst, bleibt sie.
    const eigene = mergeGroupForCoaching([zeile("Polar", mehr), zeile("Garmin", { garminDetail: { ...garminDetail, trittfrequenz: 168 }, avgWatts: 275 })], ["Garmin", "Polar"]);
    assert.deepEqual([eigene.garminDetail.trittfrequenz, eigene.avgWatts], [168, 275]);
  });

  await t.test("Regression: eine einzelne Quelle bleibt unveraendert", () => {
    const nur = [zeile("Polar", { route: ECHT })];
    const [b] = mergeDuplicateActivities(nur, ["Garmin", "Polar"]);
    assert.equal(b.route, ECHT);
    assert.equal(b.source, "Polar");
    const c = mergeGroupForCoaching(nur, ["Garmin", "Polar"]);
    assert.equal(c.route, ECHT);
  });

  await t.test("Regression: zwei verschiedene Einheiten werden nicht vermischt", () => {
    const anders = { ...zeile("Garmin"), date: "2026-09-12", distanceKm: 21.1 };
    const gruppen = mergeDuplicateActivities([zeile("Polar", { route: ECHT }), anders], ["Garmin", "Polar"]);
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

// ── 3. Waechter ────────────────────────────────────────────────────────────

test("die Verdrahtung haelt (Waechter)", () => {
  // Die Anzeige muss auf eine LINIE pruefen, nicht auf Vorhandensein: sonst
  // steht ueber jeder Indoor-Einheit ein leerer grauer Rahmen.
  const panel = lies("../components/ActivitiesPanel.tsx");
  assert.match(panel, /\{hatSpur\(activity\.route\) \?/, "die Detailkarte prueft nicht auf eine tatsaechliche Spur");
  assert.match(
    lies("../lib/analyticsShaping.ts"),
    /if \(!hatSpur\(base\.route\) && hatSpur\(other\.route\)\) base\.route = other\.route;/,
    "die Anzeige-Zusammenfuehrung ergaenzt die Strecke nicht",
  );
});
