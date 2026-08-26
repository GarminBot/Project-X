// Phase 10, zweite Haelfte: liefert jedes Live-Werkzeug tatsaechlich einen
// Wert, der NICHT in der Datenbank steht?
//
// Gestubbt wird global fetch, nicht eine unserer Funktionen — so laeuft der
// echte Pfad durch: Token entschluesseln, Kopfzeilen setzen, Antwort lesen,
// Zahlen formatieren. Die Nutzlasten sind den Antwortformen der Anbieter
// nachgebaut.
//
// Bei den Verweigerungsfaellen kommt es auf mehr an als auf den Text: ein
// Rate-Limit muss SAUBER ABBRECHEN. Bei Garmin hat das Gegenteil in diesem
// Projekt schon einmal zu einer Kontosperre nach zwei Versuchen gefuehrt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  const i = zeile.indexOf("=");
  if (i < 0) continue;
  const name = zeile.slice(0, i).trim();
  if (name === "DATABASE_URL" || name === "ENCRYPTION_KEY") {
    process.env[name] = zeile.slice(i + 1).trim().replace(/^"|"$/g, "");
  }
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, users, connections } = await import("../db/schema.ts");
const { encrypt } = await import("../lib/vault.ts");
const { fuehreLiveWerkzeugAus } = await import("../lib/live/index.ts");

const echtesFetch = globalThis.fetch;
let antworten = {};
let angefragt = [];

function stubbe() {
  angefragt = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    angefragt.push(u);
    for (const [teil, wert] of Object.entries(antworten)) {
      if (u.includes(teil)) {
        if (typeof wert === "number") return new Response("", { status: wert });
        return new Response(JSON.stringify(wert), { status: 200, headers: { "content-type": "application/json" } });
      }
    }
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  };
}

async function konto(provider) {
  const [u] = await db
    .insert(users)
    .values({ email: `abruf-${Date.now()}-${Math.floor(performance.now() * 1000)}@example.invalid`, passwordHash: "x", name: "A" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  await db.insert(connections).values({
    userId: u.id,
    provider,
    accessTokenEnc: encrypt("token"),
    refreshTokenEnc: encrypt("refresh"),
    // Weit in der Zukunft: sonst laeuft der Erneuerungs-Pfad an und der Test
    // prueft die Token-Logik statt des Abrufs.
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  return u.id;
}

test("Strava liefert Werte, die nirgends bei uns stehen", async (t) => {
  stubbe();
  const userId = await konto("strava");
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, userId));
  });

  await t.test("Schuhkilometer samt Warnung ueber dem Richtwert", async () => {
    antworten = {
      "/athlete": {
        id: 4711,
        shoes: [
          { id: "g1", name: "Nimbus 26", distance: 712_000, primary: true },
          { id: "g2", name: "Vaporfly", distance: 84_000 },
        ],
        bikes: [{ id: "b1", name: "Gravel", distance: 3_400_000 }],
      },
    };
    const a = await fuehreLiveWerkzeugAus(userId, "get_strava_gear", {});
    assert.match(a, /Nimbus 26/);
    assert.match(a, /712 km/);
    assert.match(a, /ueber dem Richtwert/, "der abgelaufene Schuh wird nicht markiert");
    assert.equal(/Vaporfly.*ueber dem Richtwert/.test(a), false, "der neue Schuh wird faelschlich markiert");
    assert.match(a, /3400 km/, "das Rad fehlt");
  });

  await t.test("Zonen aus Strava, offene Obergrenze als max", async () => {
    antworten = {
      "/athlete/zones": {
        heart_rate: { custom_zones: true, zones: [{ min: 0, max: 130 }, { min: 130, max: -1 }] },
        power: { zones: [{ min: 0, max: 180 }] },
      },
    };
    const a = await fuehreLiveWerkzeugAus(userId, "get_strava_zones", {});
    assert.match(a, /Z1: 0-130 bpm/);
    assert.match(a, /Z2: 130-max bpm/, "die offene Obergrenze wird als -1 ausgegeben");
    assert.match(a, /selbst gesetzt/);
    assert.match(a, /Z1: 0-180 W/);
  });

  await t.test("Segment mit eigener Bestzeit", async () => {
    antworten = {
      "/segments/123": {
        name: "Hausberg",
        distance: 2400,
        average_grade: 6.4,
        total_elevation_gain: 154,
        athlete_segment_stats: { pr_elapsed_time: 611, effort_count: 12, pr_date: "2026-06-02" },
      },
    };
    const a = await fuehreLiveWerkzeugAus(userId, "get_strava_segment", { id: "123" });
    assert.match(a, /Hausberg/);
    assert.match(a, /10:11/, "611 Sekunden sind 10:11");
    assert.match(a, /Versuche: 12/);
  });

  await t.test("eine unbrauchbare id geht gar nicht erst ans Netz", async () => {
    angefragt = [];
    const a = await fuehreLiveWerkzeugAus(userId, "get_strava_segment", { id: "nicht-numerisch" });
    assert.match(a, /keine Segment-id/);
    assert.equal(angefragt.length, 0);
  });

  await t.test("ein Rate-Limit bricht sauber ab", async () => {
    antworten = { "/athlete": 429 };
    const a = await fuehreLiveWerkzeugAus(userId, "get_strava_gear", {});
    assert.ok(typeof a === "string" && a.length > 10);
    assert.equal(a.includes("[object"), false);
    // Keine Ausnahme, kein englischer Rohtext — der Athlet bekommt einen Satz.
    assert.match(a, /abgelehnt|Limit|limit|fehlgeschlagen/);
  });
});

test("WHOOP liefert die Bestandteile, nicht nur den Score", async (t) => {
  stubbe();
  const userId = await konto("whoop");
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, userId));
  });

  antworten = {
    "/v2/recovery": {
      records: [
        {
          cycle_id: 1,
          created_at: "2026-08-25T06:00:00.000Z",
          score_state: "SCORED",
          score: { recovery_score: 41, resting_heart_rate: 52, hrv_rmssd_milli: 38, spo2_percentage: 95.4, skin_temp_celsius: 34.8 },
        },
        { cycle_id: 2, created_at: "2026-08-24T06:00:00.000Z", score_state: "PENDING_SCORE" },
      ],
    },
    "/v2/cycle": {
      records: [
        { id: 9, start: "2026-08-25T04:00:00.000Z", score_state: "SCORED", score: { strain: 14.7, average_heart_rate: 78, max_heart_rate: 171, kilojoule: 12552 } },
      ],
    },
  };

  await t.test("SpO2 und Hauttemperatur stehen drin", async () => {
    const a = await fuehreLiveWerkzeugAus(userId, "get_whoop_recovery", {});
    assert.match(a, /95.4 %/);
    assert.match(a, /34.8 °C/);
    assert.equal(a.includes("2026-08-24"), false, "eine ungewertete Nacht wird trotzdem gezeigt");
  });

  await t.test("Strain wird in kcal umgerechnet", async () => {
    const a = await fuehreLiveWerkzeugAus(userId, "get_whoop_strain", {});
    assert.match(a, /Strain 14.7/);
    // 12552 kJ / 4.184 = 3000 kcal
    assert.match(a, /3000 kcal/);
  });
});

test("Oura erklaert, WARUM der Wert niedrig ist", async (t) => {
  stubbe();
  const userId = await konto("oura");
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, userId));
  });

  antworten = {
    daily_readiness: {
      data: [
        {
          day: "2026-08-25",
          score: 61,
          temperature_deviation: 0.42,
          contributors: { body_temperature: 40, hrv_balance: 55, recovery_index: 88, previous_day_activity: 95 },
        },
      ],
    },
    daily_activity: {
      data: [{ day: "2026-08-25", score: 74, steps: 9843, active_calories: 612, high_activity_time: 1800, sedentary_time: 25200 }],
    },
    "/usercollection/session": { data: [{ day: "2026-08-25", type: "nap", start_datetime: "2026-08-25T13:00:00+02:00", end_datetime: "2026-08-25T13:35:00+02:00" }] },
    enhanced_tag: { data: [{ day: "2026-08-25", tags: ["alkohol"] }] },
  };

  await t.test("die schwaechsten Beitraege stehen zuerst", async () => {
    const a = await fuehreLiveWerkzeugAus(userId, "get_oura_readiness", {});
    assert.match(a, /Koerpertemperatur 40/);
    assert.ok(a.indexOf("Koerpertemperatur") < a.indexOf("HRV-Balance"), "40 muss vor 55 stehen");
    assert.match(a, /\+0.42 °C/);
  });

  await t.test("Schritte und Sitzzeit", async () => {
    const a = await fuehreLiveWerkzeugAus(userId, "get_oura_activity", {});
    assert.match(a, /9843 Schritte/);
    assert.match(a, /sitzend 7.0 h/, "25200 Sekunden sind 7 Stunden");
  });

  await t.test("Nickerchen und Notizen zusammen", async () => {
    const a = await fuehreLiveWerkzeugAus(userId, "get_oura_sessions", {});
    assert.match(a, /nap/);
    assert.match(a, /35 Min/);
    assert.match(a, /alkohol/);
  });
});

test("Polar: eigenes Lasturteil, ausdruecklich als seins", async (t) => {
  stubbe();
  const userId = await konto("polar");
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, userId));
  });

  antworten = {
    "nightly-recharge": { recharges: [{ date: "2026-08-25", nightly_recharge_status: 2, ans_charge: -1.4, heart_rate_avg: 54, heart_rate_variability_avg: 41, breathing_rate_avg: 14.2 }] },
    "physical-info": { weight: 74.5, maximum_heart_rate: 192, aerobic_threshold: 148, anaerobic_threshold: 172, vo2_max: 54 },
    "cardio-load": { "cardio-loads": [{ date: "2026-08-25", cardio_load: 128.4, strain: 61.2, tolerance: 55.8, cardio_load_ratio: 1.1, cardio_load_status: "PRODUCTIVE" }] },
  };

  await t.test("Recharge-Status im Klartext statt als Zahl allein", async () => {
    const a = await fuehreLiveWerkzeugAus(userId, "get_polar_recharge", {});
    assert.match(a, /schlecht \(2\/6\)/);
    assert.match(a, /Atmung 14.2/);
  });

  await t.test("Schwellen kommen als Auskunft, nicht als Uebernahme", async () => {
    const a = await fuehreLiveWerkzeugAus(userId, "get_polar_thresholds", {});
    assert.match(a, /VO2max: 54/);
    assert.match(a, /Aerobe Schwelle: 148 bpm/);
  });

  await t.test("Cardio Load auch mit Unterstrich-Schluessel", async () => {
    const a1 = await fuehreLiveWerkzeugAus(userId, "get_polar_cardio_load", {});
    assert.match(a1, /PRODUCTIVE/);
    antworten = { "cardio-load": { cardio_loads: [{ date: "2026-08-24", cardio_load: 99 }] } };
    const a2 = await fuehreLiveWerkzeugAus(userId, "get_polar_cardio_load", {});
    assert.match(a2, /Last 99.0/, "die zweite Schreibweise des Schluessels wird nicht gelesen");
  });
});

test("Suunto: Dauer in Millisekunden wird erkannt", async (t) => {
  stubbe();
  const userId = await konto("suunto");
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, userId));
  });

  antworten = {
    "v3/workouts": {
      payload: [
        { workoutId: 1, startTime: Date.UTC(2026, 7, 25, 6, 0), totalTime: 3600, totalDistance: 12000, totalAscent: 240, hrdata: { workoutAvgHR: 146 } },
        { workoutId: 2, startTime: Date.UTC(2026, 7, 24, 6, 0), totalTime: 5_400_000, totalDistance: 20000, totalAscent: 100 },
      ],
    },
  };
  const a = await fuehreLiveWerkzeugAus(userId, "get_suunto_workouts", {});
  assert.match(a, /60 Min/, "3600 Sekunden sind 60 Minuten");
  assert.match(a, /90 Min/, "5400000 Millisekunden sind 90 Minuten");
  assert.match(a, /240 Hm/);
});
