// Google Health API (lib/googleHealth.ts, lib/googleHealthWebhook.ts) —
// reine Pruefungen der Abbildung, ohne Datenbank und ohne Google.
//
// Was hier steht, ist gegen Googles REST-Referenz gebaut (Feldnamen, Einheiten,
// Filter-Syntax), nicht gegen eine echte Antwort: bis zum ersten Verbinden gab
// es keinen Zugang. Deshalb pruefen die Faelle genau die Stellen, an denen eine
// Referenz-Lektuere daneben liegen kann — Millimeter, Gramm, int64 als String,
// Dauern als "123s", zivile Zeit vor UTC.

import test from "node:test";
import assert from "node:assert/strict";

process.env.GOOGLE_HEALTH_CLIENT_ID ??= "test-client";
process.env.GOOGLE_HEALTH_CLIENT_SECRET ??= "test-secret";

const gh = await import("../lib/googleHealth.ts");
const {
  dauerSekunden,
  fetchGoogleHealthDaily,
  fetchGoogleHealthExercises,
  fetchGoogleHealthSleep,
  googleHealthAuthorizeUrl,
  GOOGLE_HEALTH_SCOPES,
  GOOGLE_HEALTH_SOURCE,
  herkunftAus,
  leseExercise,
  leseSleep,
  ortszeit,
  probenFilter,
  sportAusTyp,
  tagesFilter,
  zivilFilter,
} = gh;
const { healthUserIdsAus, pruefeGeheimnis } = await import("../lib/googleHealthWebhook.ts");

const ZONE = "Europe/Zurich";
const echtesFetch = globalThis.fetch;

/** Antworten je Pfadstueck; alles andere ist leer. Merkt sich jede Anfrage. */
function stubbe(antworten, anfragen = []) {
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    anfragen.push({ url: u, init });
    for (const [teil, body] of Object.entries(antworten)) {
      if (u.includes(teil)) {
        const b = typeof body === "function" ? body(u, init) : body;
        return new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
      }
    }
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  };
  return anfragen;
}

// ── Grundbausteine ──────────────────────────────────────────────────────────

test("Protobuf-Dauern: '1234.5s' sind Sekunden, Zahlen bleiben Zahlen, Unsinn wird null", () => {
  assert.equal(dauerSekunden("1234.5s"), 1234.5);
  assert.equal(dauerSekunden("-7200s"), -7200);
  assert.equal(dauerSekunden(90), 90);
  assert.equal(dauerSekunden("90"), 90);
  assert.equal(dauerSekunden("abc"), null);
  assert.equal(dauerSekunden(undefined), null);
});

test("Ortszeit: zivile Zeit schlaegt Stempel+Offset schlaegt Zone", () => {
  // Zivil: 23:40 am 10.03. — egal, was der UTC-Stempel sagt. Der Offset ist
  // hier ABSICHTLICH so gewaehlt, dass Stempel+Offset auf den 11.03. fiele:
  // die Gegenprobe (zivile Zeit ignoriert) hat gezeigt, dass ein stimmiger
  // Offset denselben Wert liefert und der Vorrang damit ungemessen bleibt.
  assert.deepEqual(
    ortszeit("2026-03-10T22:40:00Z", "7200s", { date: { year: 2026, month: 3, day: 10 }, time: { hours: 23, minutes: 40 } }, ZONE),
    { datum: "2026-03-10", uhrzeit: "23:40:00" },
  );
  // Offset: 23:40 UTC in Zone +1 ist 00:40 am Folgetag.
  assert.deepEqual(ortszeit("2026-03-10T23:40:00Z", "3600s", undefined, ZONE), { datum: "2026-03-11", uhrzeit: "00:40:00" });
  // Negativer Offset (New York): 03:00 UTC ist 22:00 am Vortag.
  assert.deepEqual(ortszeit("2026-03-11T03:00:00Z", "-18000s", undefined, ZONE), { datum: "2026-03-10", uhrzeit: "22:00:00" });
  // Ohne Offset: Zone des Athleten (Zuerich im Maerz = +1).
  assert.equal(ortszeit("2026-03-10T23:40:00Z", undefined, undefined, ZONE)?.datum, "2026-03-11");
  assert.equal(ortszeit(undefined, undefined, undefined, ZONE), null);
});

test("Sportarten: exakte Treffer, Schluesselwoerter, Lesbares fuer Unbekanntes", () => {
  assert.deepEqual(sportAusTyp("RUNNING"), { title: "Lauf", type: "Lauf" });
  assert.deepEqual(sportAusTyp("TREADMILL"), { title: "Laufband", type: "Lauf" });
  assert.deepEqual(sportAusTyp("BIKING"), { title: "Radfahrt", type: "Rad" });
  assert.equal(sportAusTyp("E_BIKE").type, "E-Bike");
  assert.equal(sportAusTyp("SWIMMING_OPEN_WATER").type, "Schwimmen");
  assert.equal(sportAusTyp("STRENGTH_TRAINING").type, "Kraft");
  // Schluesselwort-Regel, mit Reihenfolge: Gehen vor Lauf, Wandern vor Lauf.
  assert.equal(sportAusTyp("TREADMILL_WALKING").type, "Gehen");
  assert.equal(sportAusTyp("NORDIC_HIKING_RUN").type, "Wandern");
  assert.equal(sportAusTyp("ULTRA_RUN").type, "Lauf");
  assert.equal(sportAusTyp("INDOOR_CYCLING_CLASS").type, "Rad");
  // Unbekannt: lesbar gemacht, nicht verworfen.
  assert.deepEqual(sportAusTyp("PADDLE_TENNIS"), { title: "Paddle Tennis", type: "Sonstiges" });
  assert.deepEqual(sportAusTyp("OTHER"), { title: "Training", type: "Sonstiges" });
  // Ein eigener Name gewinnt vor dem Typ-Namen.
  assert.equal(sportAusTyp("RUNNING", "Longrun Kuenten").title, "Longrun Kuenten");
});

test("Herkunft: Geraetename > Hersteller/Modell > App-Name > bekanntes Paket > Paket", () => {
  assert.equal(herkunftAus({ device: { displayName: "Fitbit Charge 6" } }), "Fitbit Charge 6");
  assert.equal(herkunftAus({ device: { manufacturer: "Google", model: "Pixel Watch 3" } }), "Google Pixel Watch 3");
  assert.equal(herkunftAus({ application: { name: "Zepp", packageName: "com.huami.watch.hmwatchmanager" } }), "Zepp");
  assert.equal(herkunftAus({ application: { packageName: "com.huami.watch.hmwatchmanager" } }), "Zepp");
  assert.equal(herkunftAus({ application: { packageName: "com.sec.android.app.shealth" } }), "Samsung Health");
  assert.equal(herkunftAus({ application: { packageName: "com.example.unbekannt" } }), "com.example.unbekannt");
  assert.equal(herkunftAus(undefined), null);
  assert.equal(herkunftAus({}), null);
});

test("Filter: Sessions ueber zivile Tage, Tageswerte ueber date, Proben ueber civil_time — Ende offen", () => {
  assert.equal(
    zivilFilter("exercise", "2026-09-01", "2026-09-21"),
    'exercise.interval.civil_start_time >= "2026-09-01" AND exercise.interval.civil_start_time < "2026-09-22"',
  );
  assert.equal(tagesFilter("dailyRestingHeartRate", "2026-09-20", "2026-09-21"), 'dailyRestingHeartRate.date >= "2026-09-20" AND dailyRestingHeartRate.date < "2026-09-22"');
  assert.equal(probenFilter("weight", "2026-09-21", "2026-09-21"), 'weight.sample_time.civil_time >= "2026-09-21" AND weight.sample_time.civil_time < "2026-09-22"');
});

test("Autorisierungs-URL: offline + consent (sonst kein Refresh-Token) und alle Scopes nur lesend", () => {
  const u = new URL(googleHealthAuthorizeUrl("abc"));
  assert.equal(u.searchParams.get("access_type"), "offline");
  assert.equal(u.searchParams.get("prompt"), "consent");
  assert.equal(u.searchParams.get("state"), "abc");
  assert.ok(u.searchParams.get("redirect_uri")?.endsWith("/api/connections/google-health/callback"));
  const scopes = u.searchParams.get("scope")?.split(" ") ?? [];
  assert.deepEqual(scopes, GOOGLE_HEALTH_SCOPES);
  // Genau die vier, deren Daten der Code benutzt — jeder weitere ist bei der
  // Google-Verifizierung ein Scope ohne Verwendung im Demovideo.
  assert.deepEqual(
    GOOGLE_HEALTH_SCOPES.map((s) => s.split("googlehealth.")[1]),
    ["activity_and_fitness.readonly", "health_metrics_and_measurements.readonly", "sleep.readonly", "settings.readonly"],
  );
  for (const s of GOOGLE_HEALTH_SCOPES) assert.match(s, /\.readonly$/, `${s} ist nicht nur lesend`);
});

// ── Trainings ───────────────────────────────────────────────────────────────

const EXERCISE = {
  name: "users/abc/dataTypes/exercise/dataPoints/2026443605080188808",
  dataSource: { device: { displayName: "Fitbit Charge 6" }, recordingMethod: "ACTIVELY_RECORDED" },
  exercise: {
    exerciseType: "RUNNING",
    interval: {
      startTime: "2026-09-20T05:30:00Z",
      endTime: "2026-09-20T06:35:00Z",
      // Absichtlich unstimmig zur zivilen Zeit (Stempel+Offset waere 08:30):
      // nur so misst der Test, dass die zivile Zeit den Vorrang hat.
      startUtcOffset: "10800s",
      civilStartTime: { date: { year: 2026, month: 9, day: 20 }, time: { hours: 7, minutes: 30 } },
    },
    activeDuration: "3600s",
    metricsSummary: {
      distanceMillimeters: 12_345_000,
      caloriesKcal: 812.4,
      averageHeartRateBeatsPerMinute: "152",
      elevationGainMillimeters: 210_000,
    },
  },
};

test("Exercise: Millimeter -> km, kcal gerundet, Puls aus String, activeDuration vor Spanne, Ortszeit zivil", () => {
  const a = leseExercise(EXERCISE, ZONE);
  assert.ok(a);
  assert.equal(a.externalId, "google-health-2026443605080188808");
  assert.equal(a.date, "2026-09-20");
  assert.equal(a.startedAt, "2026-09-20 07:30:00");
  assert.equal(a.type, "Lauf");
  assert.equal(a.title, "Lauf");
  assert.equal(a.distanceKm, 12.35);
  // activeDuration 60 Min, die Spanne waere 65 — die Pause zaehlt nicht.
  assert.equal(a.durationMin, 60);
  assert.equal(a.avgHr, 152);
  assert.equal(a.calories, 812);
  assert.equal(a.avgPaceMinPerKm, 4.86);
  assert.equal(a.source, GOOGLE_HEALTH_SOURCE);
  assert.equal(a.herkunft, "Fitbit Charge 6");
});

test("Exercise ohne activeDuration nimmt die Spanne; ohne Distanz keine Pace; ohne Intervall nichts", () => {
  const ohneAktiv = structuredClone(EXERCISE);
  delete ohneAktiv.exercise.activeDuration;
  delete ohneAktiv.exercise.metricsSummary.distanceMillimeters;
  const a = leseExercise(ohneAktiv, ZONE);
  assert.equal(a.durationMin, 65);
  assert.equal(a.distanceKm, 0);
  assert.equal(a.avgPaceMinPerKm, null);

  const ohneIntervall = structuredClone(EXERCISE);
  delete ohneIntervall.exercise.interval;
  assert.equal(leseExercise(ohneIntervall, ZONE), null);
  assert.equal(leseExercise({ name: "x" }, ZONE), null);
});

test("Exercise-Abruf: blaettert ueber pageToken, dedupliziert, filtert ueber zivile Tage", async (t) => {
  const anfragen = stubbe({
    "/dataTypes/exercise/dataPoints": (u) => {
      const url = new URL(u);
      if (!url.searchParams.get("pageToken")) return { dataPoints: [EXERCISE], nextPageToken: "seite2" };
      // Zweite Seite: dieselbe Einheit nochmal (Dedup) plus eine Radfahrt.
      const rad = structuredClone(EXERCISE);
      rad.name = "users/abc/dataTypes/exercise/dataPoints/2";
      rad.exercise.exerciseType = "BIKING";
      return { dataPoints: [EXERCISE, rad] };
    },
  });
  t.after(() => (globalThis.fetch = echtesFetch));
  const out = await fetchGoogleHealthExercises("tok", "2026-09-01", "2026-09-21", ZONE);
  assert.equal(out.length, 2);
  assert.deepEqual(out.map((a) => a.type), ["Lauf", "Rad"]);
  assert.equal(anfragen.length, 2);
  const erste = new URL(anfragen[0].url);
  assert.equal(erste.searchParams.get("pageSize"), "25");
  assert.match(erste.searchParams.get("filter"), /exercise\.interval\.civil_start_time >= "2026-09-01"/);
  assert.equal(anfragen[0].init.headers.Authorization, "Bearer tok");
});

// ── Schlaf ──────────────────────────────────────────────────────────────────

const SLEEP = {
  name: "users/abc/dataTypes/sleep/dataPoints/77",
  dataSource: { device: { displayName: "Pixel Watch 3" } },
  sleep: {
    type: "STAGES",
    interval: {
      startTime: "2026-09-19T21:10:00Z",
      endTime: "2026-09-20T04:50:00Z",
      endUtcOffset: "7200s",
      civilEndTime: { date: { year: 2026, month: 9, day: 20 }, time: { hours: 6, minutes: 50 } },
    },
    summary: {
      minutesInSleepPeriod: "460",
      minutesAsleep: "425",
      minutesAwake: "35",
      stagesSummary: [
        { type: "DEEP", minutes: "80", count: "4" },
        { type: "LIGHT", minutes: "245", count: "20" },
        { type: "REM", minutes: "100", count: "5" },
        { type: "AWAKE", minutes: "35", count: "9" },
      ],
    },
  },
};

test("Sleep: Tag des Aufwachens, Stunden aus minutesAsleep, Phasen aus der Zusammenfassung", () => {
  const n = leseSleep(SLEEP, ZONE);
  assert.ok(n);
  assert.equal(n.date, "2026-09-20");
  assert.equal(n.sleepHours, 7.1);
  assert.equal(n.sleepEndAt?.toISOString(), "2026-09-20T04:50:00.000Z");
  assert.deepEqual(n.sleepDetail, { tiefMin: 80, leichtMin: 245, remMin: 100, wachMin: 35 });
  assert.equal(n.herkunft, "Pixel Watch 3");
});

test("Sleep ohne Zusammenfassung: Phasen aus den Abschnitten gerechnet; CLASSIC laesst Tief/Leicht/REM leer", () => {
  const ausAbschnitten = {
    sleep: {
      interval: { endTime: "2026-09-20T04:50:00Z", endUtcOffset: "7200s" },
      stages: [
        { type: "LIGHT", startTime: "2026-09-19T21:10:00Z", endTime: "2026-09-20T00:10:00Z" },
        { type: "DEEP", startTime: "2026-09-20T00:10:00Z", endTime: "2026-09-20T01:10:00Z" },
        { type: "REM", startTime: "2026-09-20T01:10:00Z", endTime: "2026-09-20T02:10:00Z" },
        { type: "AWAKE", startTime: "2026-09-20T02:10:00Z", endTime: "2026-09-20T02:20:00Z" },
        { type: "LIGHT", startTime: "2026-09-20T02:20:00Z", endTime: "2026-09-20T04:50:00Z" },
      ],
    },
  };
  const n = leseSleep(ausAbschnitten, ZONE);
  assert.equal(n.date, "2026-09-20");
  assert.deepEqual(n.sleepDetail, { leichtMin: 330, tiefMin: 60, remMin: 60, wachMin: 10 });
  assert.equal(n.sleepHours, 7.5);

  const classic = {
    sleep: {
      type: "CLASSIC",
      interval: { endTime: "2026-09-20T04:50:00Z", endUtcOffset: "7200s" },
      summary: { minutesAsleep: "400", stagesSummary: [{ type: "ASLEEP", minutes: "400" }, { type: "RESTLESS", minutes: "20" }] },
    },
  };
  const c = leseSleep(classic, ZONE);
  assert.equal(c.sleepHours, 6.7);
  assert.deepEqual(c.sleepDetail, { wachMin: 20 });

  assert.equal(leseSleep({ sleep: { interval: { endTime: "2026-09-20T04:50:00Z" }, summary: {} } }, ZONE), null);
});

test("Schlaf-Abruf: je Aufwach-Tag die laengste Session, Filter ueber das Ende", async (t) => {
  const nickerchen = structuredClone(SLEEP);
  nickerchen.name = "users/abc/dataTypes/sleep/dataPoints/78";
  nickerchen.sleep.interval = { endTime: "2026-09-20T13:00:00Z", endUtcOffset: "7200s" };
  nickerchen.sleep.summary = { minutesAsleep: "40" };
  // Das Nickerchen kommt NACH der Hauptnacht: stand es davor, gewann bei einem
  // "die letzte Session gewinnt"-Defekt zufaellig trotzdem die Nacht, und die
  // Gegenprobe blieb gruen. Google liefert absteigend nach Startzeit — das
  // Nickerchen (Mittag) kaeme also auch in Wirklichkeit zuerst; geprueft werden
  // beide Reihenfolgen.
  const anfragen = stubbe({ "/dataTypes/sleep/dataPoints": { dataPoints: [SLEEP, nickerchen] } });
  t.after(() => (globalThis.fetch = echtesFetch));
  const naechte = await fetchGoogleHealthSleep("tok", "2026-09-15", "2026-09-21", ZONE);
  assert.equal(naechte.size, 1);
  assert.equal(naechte.get("2026-09-20")?.sleepHours, 7.1);
  stubbe({ "/dataTypes/sleep/dataPoints": { dataPoints: [nickerchen, SLEEP] } });
  assert.equal((await fetchGoogleHealthSleep("tok", "2026-09-15", "2026-09-21", ZONE)).get("2026-09-20")?.sleepHours, 7.1);
  assert.match(new URL(anfragen[0].url).searchParams.get("filter"), /sleep\.interval\.end_time >= "2026-09-14T00:00:00Z"/);
});

// ── Tageswerte ──────────────────────────────────────────────────────────────

const tag = (d) => ({ year: 2026, month: 9, day: d });

test("Tageswerte: Ruhepuls als Geraetewert, HRV in ms, SpO2/Atmung ins Schlafdetail, Gramm -> kg, Schritte aus dem Rollup, Herkunft = Mehrheit", async (t) => {
  stubbe({
    "/dataTypes/sleep/": { dataPoints: [SLEEP] },
    "/dataTypes/daily-resting-heart-rate/": {
      dataPoints: [
        { dataSource: { device: { displayName: "Fitbit Charge 6" } }, dailyRestingHeartRate: { date: tag(20), beatsPerMinute: "48" } },
        { dataSource: { device: { displayName: "Fitbit Charge 6" } }, dailyRestingHeartRate: { date: tag(21), beatsPerMinute: "50" } },
      ],
    },
    "/dataTypes/daily-heart-rate-variability/": {
      dataPoints: [{ dataSource: { device: { displayName: "Fitbit Charge 6" } }, dailyHeartRateVariability: { date: tag(20), averageHeartRateVariabilityMilliseconds: 61.25 } }],
    },
    "/dataTypes/daily-oxygen-saturation/": {
      dataPoints: [{ dailyOxygenSaturation: { date: tag(20), averagePercentage: 96.44 } }],
    },
    "/dataTypes/daily-respiratory-rate/": {
      dataPoints: [{ dailyRespiratoryRate: { date: tag(20), breathsPerMinute: "14" } }],
    },
    "/dataTypes/daily-vo2-max/": {
      dataPoints: [{ dailyVo2Max: { date: tag(20), vo2Max: 51.7, estimated: true } }, { dailyVo2Max: { date: tag(21), vo2Max: 3 } }],
    },
    "/dataTypes/weight/": {
      dataPoints: [
        { dataSource: { application: { name: "Withings" } }, weight: { sampleTime: { physicalTime: "2026-09-20T05:00:00Z", civilTime: { date: tag(20) } }, weightGrams: 71250 } },
      ],
    },
    "/dataTypes/body-fat/": {
      dataPoints: [{ bodyFat: { sampleTime: { civilTime: { date: tag(20) } }, percentage: 14.55 } }],
    },
    "dataPoints:dailyRollUp": {
      rollupDataPoints: [
        { civilStartTime: { date: tag(20) }, steps: { count_sum: "9876" } },
        { civilStartTime: { date: tag(21) }, steps: { count_sum: "1200" } },
      ],
    },
  });
  t.after(() => (globalThis.fetch = echtesFetch));

  const { tage, teile } = await fetchGoogleHealthDaily("tok", "2026-09-15", "2026-09-21", ZONE);
  assert.deepEqual(tage.map((x) => x.date), ["2026-09-20", "2026-09-21"]);
  const t20 = tage[0];
  assert.equal(t20.sleepHours, 7.1);
  assert.equal(t20.restingHr, 48);
  assert.equal(t20.restingHrMethod, "device");
  assert.equal(t20.hrv, 61.3);
  assert.equal(t20.sleepDetail.spo2Prozent, 96.4);
  assert.equal(t20.sleepDetail.atmungProMin, 14);
  assert.equal(t20.sleepDetail.tiefMin, 80, "das Schlafdetail der Nacht darf von SpO2/Atmung nicht ueberschrieben werden");
  assert.equal(t20.vo2max, 51.7);
  assert.equal(t20.weightKg, 71.3);
  assert.equal(t20.bodyFatPct, 14.6);
  assert.equal(t20.steps, 9876);
  // Zwei Werte von Fitbit, einer von Pixel Watch, einer von Withings -> Fitbit.
  assert.equal(t20.herkunft, "Fitbit Charge 6");
  const t21 = tage[1];
  assert.equal(t21.restingHr, 50);
  assert.equal(t21.vo2max, undefined, "ein VO2max von 3 ist kein Messwert");
  assert.equal(t21.steps, 1200);
  assert.equal(teile.some((x) => x.fehler), false, JSON.stringify(teile));
  assert.ok(teile.find((x) => x.name === "Schlaf")?.ergebnis.includes("1 Nächte"));
});

test("Tageswerte: ein Teilabruf darf die anderen nicht mitreissen — und ein unbekanntes Rollup ergibt keine 0", async (t) => {
  stubbe({
    "/dataTypes/daily-resting-heart-rate/": { dataPoints: [{ dailyRestingHeartRate: { date: tag(20), beatsPerMinute: "52" } }] },
    "/dataTypes/sleep/": () => {
      throw new Error("Netz weg");
    },
    "dataPoints:dailyRollUp": { rollupDataPoints: [{ civilStartTime: { date: tag(20) }, steps: { irgendwas_neues: "5" } }] },
  });
  t.after(() => (globalThis.fetch = echtesFetch));
  const { tage, teile } = await fetchGoogleHealthDaily("tok", "2026-09-15", "2026-09-21", ZONE);
  assert.equal(tage.length, 1);
  assert.equal(tage[0].restingHr, 52);
  assert.equal(tage[0].steps, undefined);
  const schlaf = teile.find((x) => x.name === "Schlaf");
  assert.equal(schlaf.fehler, true);
  assert.match(schlaf.ergebnis, /Netz weg/);
});

test("Fehlertexte: 401, 403 mit Scope, 403 ohne API, 429 — deutsch und auf /verbindungen lesbar", async (t) => {
  const faelle = [
    [401, "", /neu verbinden/],
    [403, '{"error":{"status":"PERMISSION_DENIED","message":"Request had insufficient authentication scopes."}}', /Berechtigung fehlt/],
    [403, '{"error":{"message":"Google Health API has not been used in project 123 before or it is disabled."}}', /nicht aktiviert/],
    [403, "{}", /100-Nutzer-Deckel/],
    [429, "", /bremst/],
    [500, "", /Fehler 500\.$/],
    // Googles Begruendung muss mit: ein nacktes "Fehler 400" war in Produktion nicht zu deuten.
    [400, '{"error":{"code":400,"status":"INVALID_ARGUMENT","message":"Invalid filter: unknown field."}}', /Fehler 400 \(INVALID_ARGUMENT: Invalid filter: unknown field\.\)\.$/],
    // Gekuerzt auf 240 Zeichen: "FAILED_PRECONDITION: " (21) plus genau 219 x.
    [400, '{"error":{"status":"FAILED_PRECONDITION","message":"' + "x".repeat(400) + '"}}', /Fehler 400 \(FAILED_PRECONDITION: x{219}\)\.$/],
    [400, "<html>kaputt</html>", /Fehler 400\.$/],
    // Wortgleich die Antwort aus Produktion (24.09.2026), und die Form aus Googles Fehlerkatalog.
    [400, '{"error":{"code":400,"message":"The account is not linked to Google Health.","status":"FAILED_PRECONDITION"}}', /mit keinem Fitbit- bzw\. Google-Health-Konto verknüpft/],
    [400, '{"error":{"status":"FAILED_PRECONDITION","details":[{"reason":"ACCOUNT_NOT_LINKED"}],"message":"The Google account is not linked to a Fitbit account."}}', /mit genau diesem Google-Konto anmelden/],
  ];
  t.after(() => (globalThis.fetch = echtesFetch));
  for (const [status, rumpf, muster] of faelle) {
    globalThis.fetch = async () => new Response(rumpf, { status });
    await assert.rejects(() => fetchGoogleHealthExercises("tok", "2026-09-01", "2026-09-21", ZONE), (err) => {
      assert.match(err.message, muster, `Status ${status}: ${err.message}`);
      assert.equal(err.name, "GoogleHealthApiError");
      return true;
    });
  }
  // 404 heisst "nichts da", kein Fehler.
  globalThis.fetch = async () => new Response("", { status: 404 });
  assert.deepEqual(await fetchGoogleHealthExercises("tok", "2026-09-01", "2026-09-21", ZONE), []);
});

// ── Webhook ─────────────────────────────────────────────────────────────────

test("Webhook-Geheimnis: ohne Einrichtung 503, ohne Header 401, nackt oder als Bearer, konstante Zeit auch bei Laengenunterschied", () => {
  assert.deepEqual(pruefeGeheimnis("abc", undefined), { ok: false, status: 503, grund: "GOOGLE_HEALTH_WEBHOOK_SECRET ist nicht gesetzt" });
  assert.equal(pruefeGeheimnis(null, "geheim").status, 401);
  assert.deepEqual(pruefeGeheimnis("geheim", "geheim"), { ok: true });
  assert.deepEqual(pruefeGeheimnis("Bearer geheim", "geheim"), { ok: true });
  assert.equal(pruefeGeheimnis("geheim-laenger", "geheim").status, 401);
  assert.equal(pruefeGeheimnis("falsch", "geheim").status, 401);
});

test("healthUserIds aus unbekannter Nutzlast: bekannte Felder auf jeder Ebene, users/-Praefix weg, dedupliziert, 'me' nie", () => {
  assert.deepEqual(healthUserIdsAus({ healthUserId: "abc-123" }), ["abc-123"]);
  assert.deepEqual(healthUserIdsAus({ notifications: [{ user: "users/xyz" }, { user: "users/xyz" }, { subscription: { healthUserId: "q_9" } }] }), ["xyz", "q_9"]);
  assert.deepEqual(healthUserIdsAus({ user: "users/me" }), []);
  assert.deepEqual(healthUserIdsAus({ user: "users/abc/dataTypes/steps" }), ["abc"]);
  assert.deepEqual(healthUserIdsAus("abc"), []);
  assert.deepEqual(healthUserIdsAus(null), []);
  // Nichts, was wie eine ID aussieht, aber keine ist.
  assert.deepEqual(healthUserIdsAus({ healthUserId: "hat leerzeichen" }), []);
});
