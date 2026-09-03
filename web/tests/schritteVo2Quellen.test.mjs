// Schritte und VO2max von Oura und Polar — gegen die echten Parser, mit
// gestubbtem fetch und den Antwortformen aus den Spezifikationen (Oura
// OpenAPI 1.37: daily_activity.steps / vO2_max.vo2_max mit `day`; Polar
// AccessLink: /v3/users/activities als Liste mit start_time + steps,
// physical-info mit vo2_max).
import test from "node:test";
import assert from "node:assert/strict";
import { fetchOuraDailyMetrics } from "../lib/oura.ts";
import { fetchPolarActivities, fetchPolarPhysical } from "../lib/polar.ts";

const originalFetch = globalThis.fetch;

/** fetch-Stub: erste passende Route gewinnt; alles andere 404. */
function stubFetch(routen) {
  const aufrufe = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    aufrufe.push(u);
    for (const [teil, body, status] of routen) {
      if (u.includes(teil)) {
        return new Response(JSON.stringify(body), { status: status ?? 200, headers: { "content-type": "application/json" } });
      }
    }
    return new Response("{}", { status: 404 });
  };
  return aufrufe;
}

test.afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("Oura: Schritte je Tag und VO2max am Tag der Schaetzung landen in den Tageszeilen", async () => {
  const aufrufe = stubFetch([
    ["daily_readiness", { data: [{ day: "2026-09-02", score: 80 }] }],
    [
      "/sleep?",
      {
        data: [
          {
            day: "2026-09-02",
            type: "long_sleep",
            total_sleep_duration: 27000,
            lowest_heart_rate: 48,
            average_hrv: 60,
            bedtime_end: "2026-09-02T06:30:00+02:00",
          },
        ],
      },
    ],
    ["personal_info", { weight: 72 }],
    [
      "daily_activity",
      { data: [{ day: "2026-09-02", steps: 8123 }, { day: "2026-09-03", steps: 2500 }, { day: "2026-09-03", steps: 2600 }] },
    ],
    ["vO2_max", { data: [{ day: "2026-09-01", vo2_max: 47 }] }],
  ]);
  const zeilen = await fetchOuraDailyMetrics("token", "2026-08-30");
  const by = Object.fromEntries(zeilen.map((z) => [z.date, z]));

  assert.deepEqual(Object.keys(by).sort(), ["2026-09-01", "2026-09-02", "2026-09-03"], "auch Tage nur mit Schritten oder VO2max");
  assert.equal(by["2026-09-02"].steps, 8123);
  assert.equal(by["2026-09-02"].sleepHours, 7.5, "die Nacht bleibt unveraendert");
  assert.equal(by["2026-09-03"].steps, 2600, "mehrere Dokumente am Tag: der hoechste Stand");
  assert.equal(by["2026-09-01"].vo2max, 47);
  assert.equal(by["2026-09-02"].vo2max, null, "die VO2max steht nur am Tag der Schaetzung");
  assert.ok(aufrufe.some((u) => u.includes("/usercollection/daily_activity?start_date=2026-08-30&end_date=")));
  assert.ok(aufrufe.some((u) => u.includes("/usercollection/vO2_max?start_date=2026-08-30&end_date=")));
});

test("Oura: ein 403 auf daily_activity oder vO2_max reisst Schlaf und Erholung nicht mit", async () => {
  stubFetch([
    ["daily_readiness", { data: [{ day: "2026-09-02", score: 80 }] }],
    ["/sleep?", { data: [{ day: "2026-09-02", type: "long_sleep", total_sleep_duration: 27000 }] }],
    ["personal_info", { weight: 72 }],
    ["daily_activity", { detail: "scope" }, 403],
    ["vO2_max", { detail: "scope" }, 403],
  ]);
  const warnungen = [];
  const warn = console.warn;
  console.warn = (...a) => warnungen.push(a.join(" "));
  try {
    const zeilen = await fetchOuraDailyMetrics("token", "2026-08-30");
    assert.equal(zeilen.length, 1);
    assert.equal(zeilen[0].sleepHours, 7.5);
    assert.equal(zeilen[0].steps, null);
    assert.equal(zeilen[0].vo2max, null);
    // NICHT stumm: der Ausfall steht im Log, sonst saehe er aus wie ein Leerbefund.
    assert.ok(warnungen.some((w) => w.includes("daily_activity")));
    assert.ok(warnungen.some((w) => w.includes("vO2_max")));
  } finally {
    console.warn = warn;
  }
});

test("Polar: Schritte aus der Tagesaktivitaet, der Tag ist der Datumsteil von start_time", async () => {
  const aufrufe = stubFetch([
    [
      "/v3/users/activities?",
      [
        { start_time: "2026-09-02T08:15:30", steps: 8823, calories: 2500 },
        { start_time: "2026-09-03T00:00:00", steps: 1200 },
        { start_time: "2026-09-03T12:00:00", steps: 4100 },
        { start_time: "kaputt", steps: 99 },
        { start_time: "2026-09-01T00:00:00" },
      ],
    ],
  ]);
  const schritte = await fetchPolarActivities("token");
  assert.deepEqual(schritte, [
    { date: "2026-09-02", steps: 8823 },
    { date: "2026-09-03", steps: 4100 },
  ]);
  const u = aufrufe.find((x) => x.includes("/v3/users/activities?"));
  assert.match(u, /from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}$/);
});

test("Polar: die Liste darf auch unter einem Schluessel liegen; ohne Daten (204/404) kommt eine leere Liste", async () => {
  stubFetch([["/v3/users/activities?", { activities: [{ start_time: "2026-09-02T00:00:00", steps: 500 }] }]]);
  assert.deepEqual(await fetchPolarActivities("token"), [{ date: "2026-09-02", steps: 500 }]);
  stubFetch([]);
  assert.deepEqual(await fetchPolarActivities("token"), []);
});

test("Polar: physical-info liefert Gewicht und VO2max in einem Abruf, mit denselben Regeln wie bisher", async () => {
  stubFetch([["physical-info", { weight: 70.5, weight_source: "SOURCE_USER", vo2_max: 50 }]]);
  assert.deepEqual(await fetchPolarPhysical("token"), { weightKg: 70.5, vo2max: 50 });

  // Ein geschaetztes Gewicht bleibt draussen, die VO2max nicht.
  stubFetch([["physical-info", { weight: 70.5, weight_source: "SOURCE_ESTIMATE", vo2_max: 44.26 }]]);
  assert.deepEqual(await fetchPolarPhysical("token"), { weightKg: null, vo2max: 44.3 });

  // Unplausible VO2max (Einheiten-Verwechslung) wird verworfen, fehlende ist null.
  stubFetch([["physical-info", { weight: 80, weight_source: "SOURCE_MEASURED", vo2_max: 150 }]]);
  assert.deepEqual(await fetchPolarPhysical("token"), { weightKg: 80, vo2max: null });
  stubFetch([["physical-info", { weight: 80, weight_source: "SOURCE_MEASURED" }]]);
  assert.deepEqual(await fetchPolarPhysical("token"), { weightKg: 80, vo2max: null });
});
