// Jeder Schreibweg in die Leistungsschwellen geht ueber EINE Sperre (17.10.2026).
//
// repo.aendereLeistungsschwellen liest und schreibt performance_settings unter
// FOR NO KEY UPDATE. Am 17.10. bekamen das Coach-Werkzeug
// (tests/schwellenRiegel.test.mjs) und der Garmin-Abgleich diesen Weg. Vier
// Wege lasen danach weiter zuerst das Profil und schrieben spaeter die ganzen
// performance_settings zurueck — was ein anderer Weg dazwischen setzte,
// verschwand still:
//  1. die Schaetzung im Sync (lib/sync.ts fuelleSchwellenAuf),
//  2. das Formular auf /analytics (lib/schwellenFormular.ts),
//  3. die FTP aus Apple Health (lib/healthkit/stammdaten.ts),
//  4. das Trennen von Garmin (lib/verbindungTrennen.ts) — das laeuft auch im
//     Chat (update_athlete_settings verbindungTrennen), also im selben
//     Promise.all wie update_performance_settings.
//
// Jeder Test ERZWINGT die Reihenfolge, statt sie dem Zufall zu ueberlassen —
// ein Paralleltest ohne Sperre blieb am 17.10. zufaellig gruen. Eine zweite
// Verbindung haelt die Profilzeile mit einer fremden, noch offenen Aenderung
// (Coach, Garmin-Abgleich, Athlet). Committet wird erst, wenn der gepruefte Weg
// nachweislich an dieser Sperre wartet (pg_blocking_pids). Der alte Code hatte
// da schon gelesen, ohne die fremde Aenderung, und schrieb sie danach weg; der
// neue liest erst nach dem Commit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { garminServer, garminVerbindung, testUmgebung } from "./garminServer.mjs";

testUmgebung();

// Alle Importe VOR dem ersten test().
const { syncAllProviders } = await import("../lib/sync.ts");
const { uebernehmeSchwellenwerte } = await import("../lib/garminMetrics.ts");
const { aendereLeistungsschwellen } = await import("../lib/repo.ts");
const { speichereSchwellenFormular } = await import("../lib/schwellenFormular.ts");
const { ergaenzeStammdaten } = await import("../lib/healthkit/stammdaten.ts");
const { trenneVerbindung } = await import("../lib/verbindungTrennen.ts");
const { db } = await import("../db/index.ts");
const { users, activities, athleteProfiles, connections, garminMetrics } = await import("../db/schema.ts");
const { eq, sql } = await import("drizzle-orm");

async function konto(profilWerte) {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `schreibwege-${id}@test.invalid`, name: "Schreibwege-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "radsport", level: "amateur", ...profilWerte });
  return id;
}
const profil = async (id) => (await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, id)))[0];
const stand = async (id) => (await profil(id))?.performanceSettings;
const weg = (id) => db.delete(users).where(eq(users.id, id));

function formular(felder) {
  const f = new FormData();
  for (const [k, v] of Object.entries(felder)) f.set(k, v);
  return f;
}

const Q = "HKQuantityTypeIdentifier";
const probe = (type, over = {}) => ({
  uuid: randomUUID(),
  type,
  familie: "quantity",
  start: new Date("2026-10-17T06:00:00Z"),
  end: new Date("2026-10-17T06:00:00Z"),
  value: null,
  unit: null,
  categoryValue: null,
  sourceBundle: "com.apple.Health",
  sourceName: "Health",
  device: null,
  metadata: null,
  workout: null,
  ...over,
});

/**
 * Eine zweite Verbindung mit offener Transaktion: `anweisung` laeuft darin,
 * committet wird erst mit frei(). Steht fuer einen anderen Weg, der genau
 * jetzt schreibt — oder, mit FOR UPDATE auf einer anderen Tabelle, fuer einen
 * Haltepunkt mitten in einem Ablauf.
 */
async function halte(anweisung, werte) {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  let pid;
  try {
    await c.query("begin");
    pid = (await c.query("select pg_backend_pid() as pid")).rows[0].pid;
    await c.query(anweisung, werte);
  } catch (err) {
    // Sonst haelt die offene Verbindung den Testprozess am Leben.
    await c.end();
    throw err;
  }
  let offen = true;
  return {
    /** Wartet, bis ein anderer Prozess an dieser Transaktion haengt. */
    async bisJemandWartet() {
      const bis = Date.now() + 15_000;
      while (Date.now() < bis) {
        const { rows } = await db.execute(sql`select count(*)::int as n from pg_stat_activity where ${pid} = any(pg_blocking_pids(pid))`);
        if (rows[0].n > 0) return;
        await new Promise((r) => setTimeout(r, 5));
      }
      throw new Error("Niemand hat an der gehaltenen Zeile gewartet — der gepruefte Weg kam gar nicht bis dorthin.");
    },
    async frei() {
      if (!offen) return;
      offen = false;
      try {
        await c.query("commit");
      } finally {
        await c.end();
      }
    },
  };
}

// Die fremde Aenderung: ein flacher Merge in die Leistungsschwellen — so, wie
// das Werkzeug oder der Garmin-Abgleich unter der Sperre schreiben.
const FREMDE_AENDERUNG =
  "update athlete_profiles set performance_settings = coalesce(performance_settings, '{}'::jsonb) || $2::jsonb where user_id = $1";

/**
 * `lauf` gegen eine offene fremde Aenderung: committet wird sie erst, wenn
 * `lauf` an der Profilzeile wartet.
 */
async function gegenOffeneAenderung(id, aenderung, lauf) {
  const fremd = await halte(FREMDE_AENDERUNG, [id, JSON.stringify(aenderung)]);
  const laeuft = lauf();
  let fehler = null;
  try {
    await fremd.bisJemandWartet();
  } catch (err) {
    fehler = err;
  }
  await fremd.frei();
  const ergebnis = await laeuft;
  if (fehler) throw fehler;
  return ergebnis;
}

test("Sync: die Schaetzung fuellt den Stand beim Schreiben auf — eine Schwelle, die der Coach waehrenddessen setzt, bleibt", async (t) => {
  const id = await konto({ performanceSettings: {} });
  garminServer(t);
  await db.insert(connections).values(await garminVerbindung(id));
  const einheit = (tag, type, avgHr, pace = null) => ({ userId: id, date: `2026-10-${tag}`, title: "Einheit", type, source: "Garmin", externalId: `garmin-${id}-${tag}`, durationMin: 45, distanceKm: 10, avgHr, avgPaceMinPerKm: pace });
  await db.insert(activities).values([
    einheit("01", "running", 150, 5.2),
    einheit("03", "running", 161, 4.8),
    einheit("05", "running", 169, 4.37),
    einheit("02", "cycling", 140),
    einheit("04", "cycling", 145),
    einheit("06", "cycling", 150),
  ]);
  try {
    // Der Athlet meldet im Chat seinen Rad-Test, waehrend der Sync schaetzt.
    await gegenOffeneAenderung(id, { ftpWatts: 247, lthrRide: 157 }, () => syncAllProviders(id, { force: true }));
    const s = await stand(id);
    assert.equal(s?.ftpWatts, 247, "die FTP des Coachs ist nicht weg");
    assert.equal(s?.lthrRide, 157, "der Rad-Schwellenpuls des Coachs bleibt, die Schaetzung (153) ersetzt ihn nicht");
    assert.equal(s?.lthrRun, 172, "die Luecken fuellt die Schaetzung trotzdem");
    assert.equal(s?.thresholdPaceMinPerKm, 4.5);
  } finally {
    await weg(id);
  }
});

test("Garmin meldet eine neue FTP, waehrend der Coach seine setzt: die des Coachs bleibt", async () => {
  const id = await konto({ performanceSettings: { ftpWatts: 240, __garmin: { ftpWatts: 240 } } });
  try {
    await gegenOffeneAenderung(id, { ftpWatts: 247, lthrRide: 157 }, () =>
      uebernehmeSchwellenwerte(id, { ftpWatts: 245, lactateThresholdHr: null, lactateThresholdPace: null }, aendereLeistungsschwellen),
    );
    const s = await stand(id);
    assert.equal(s?.ftpWatts, 247, "Garmins 245 ueberschreibt den Wert des Coachs nicht");
    assert.equal(s?.lthrRide, 157, "und der Schwellenpuls daneben ist nicht weg");
    assert.equal(s?.__garmin?.ftpWatts, 245, "Garmins Wert ist vermerkt, damit der naechste Vergleich nicht blind ist");
  } finally {
    await weg(id);
  }
});

test("Formular /analytics: was es nicht kennt, bleibt — auch wenn der Coach es waehrend des Speicherns setzt", async () => {
  const id = await konto({ performanceSettings: { ftpWatts: 230, lthrRun: 168 } });
  try {
    await gegenOffeneAenderung(id, { hyroxDivision: "pro" }, () =>
      speichereSchwellenFormular(id, formular({ ftpWatts: "240", lthrRun: "168", preferPowerTargets: "on" })),
    );
    const s = await stand(id);
    assert.equal(s?.hyroxDivision, "pro", "die Hyrox-Division des Coachs ist nicht weg");
    assert.equal(s?.ftpWatts, 240, "das Formular hat geschrieben");
    assert.equal(s?.lthrRun, 168);
    assert.equal(s?.preferPowerTargets, true);
  } finally {
    await weg(id);
  }
});

test("Formular /analytics: eine vertippte Pace behaelt den Wert beim Schreiben, nicht den beim Laden", async () => {
  const id = await konto({ performanceSettings: { thresholdPaceMinPerKm: 4.8, __garmin: { thresholdPaceMinPerKm: 4.8 } } });
  try {
    // Der Garmin-Abgleich zieht die Schwellenpace gerade auf 4:30 nach;
    // im Formular steht "4:75" (75 Sekunden gibt es nicht).
    await gegenOffeneAenderung(id, { thresholdPaceMinPerKm: 4.5, __garmin: { thresholdPaceMinPerKm: 4.5 } }, () =>
      speichereSchwellenFormular(id, formular({ thresholdPaceMinPerKm: "4:75" })),
    );
    const s = await stand(id);
    assert.equal(s?.thresholdPaceMinPerKm, 4.5, "der Tippfehler faellt auf Garmins neue 4:30 zurueck, nicht auf die alten 4:48");
    assert.deepEqual(s?.__garmin, { thresholdPaceMinPerKm: 4.5 }, "und die Garmin-Notiz passt dazu");
  } finally {
    await weg(id);
  }
});

test("Formular /analytics: ohne Profil gilt das Speichern als gescheitert, nicht als gelungen", async () => {
  await assert.rejects(speichereSchwellenFormular(randomUUID(), formular({ ftpWatts: "240" })), /Athletenprofil nicht gefunden/);
});

test("Apple Health: die FTP zieht nach, ersetzt aber keinen Wert, den der Athlet waehrend des Batches eintraegt — der Rest wie bisher", async () => {
  const id = await konto({ birthYear: 1990, sex: "m", performanceSettings: {} });
  try {
    // Ohne Gegenverkehr: die Groesse ueber updateAthleteProfile, die FTP
    // unter der Sperre — und beides gemeldet.
    const erst = await ergaenzeStammdaten(id, [
      probe(Q + "Height", { value: 178, unit: "cm" }),
      probe(Q + "CyclingFunctionalThresholdPower", { value: 244, unit: "W" }),
    ]);
    assert.deepEqual(erst, ["Groesse 178 cm", "FTP 244 W"]);
    let p = await profil(id);
    assert.equal(p.heightCm, 178, "der Rest geht wie bisher ins Profil");
    assert.deepEqual(p.performanceSettings, { ftpWatts: 244, __apple: { ftpWatts: 244 } });

    // Apple meldet 250, waehrend der Athlet auf /analytics 262 eintraegt.
    const dann = await gegenOffeneAenderung(id, { ftpWatts: 262 }, () =>
      ergaenzeStammdaten(id, [probe(Q + "CyclingFunctionalThresholdPower", { value: 250, unit: "W" })]),
    );
    p = await profil(id);
    assert.equal(p.performanceSettings?.ftpWatts, 262, "Apples 250 ersetzt nicht, was der Athlet gerade selbst eingetragen hat");
    assert.deepEqual(dann, [], "und gemeldet wird keine uebernommene FTP");
  } finally {
    await weg(id);
  }
});

test("Trennen: die Garmin-Werte gehen, eine FTP, die der Coach in derselben Antwort setzt, bleibt", async () => {
  const id = await konto({
    performanceSettings: {
      ftpWatts: 245,
      lthrRun: 172,
      thresholdPaceMinPerKm: 4.5,
      lthrRide: 150,
      __garmin: { ftpWatts: 245, lthrRun: 172, thresholdPaceMinPerKm: 4.5 },
    },
  });
  await db.insert(connections).values({ userId: id, provider: "garmin", externalId: `schreibwege-${id}`, accessTokenEnc: "stub" });
  await db.insert(garminMetrics).values({ userId: id, date: "2026-10-17", payload: { version: 5 } });
  const gehalten = [];
  let laeuft = null;
  try {
    // Haltepunkt: der Garmin-Zweig schreibt erst watch_orphans ins Profil,
    // loescht dann die Schnappschuesse und raeumt zuletzt die Schwellen ab.
    // Haelt eine zweite Verbindung die Schnappschuss-Zeile, steht
    // trenneVerbindung genau dazwischen. Dort setzt der Coach seine FTP
    // (update_performance_settings, im selben Promise.all wie das Trennen),
    // und erst danach geht es weiter. Ohne Haltepunkt wartete schon das
    // watch_orphans-Update an der gehaltenen Profilzeile — und der alte Code
    // laese die Schwellen erst NACH dem Commit, der Test bewiese nichts.
    const haltepunkt = await halte("select 1 from garmin_metrics where user_id = $1 for update", [id]);
    gehalten.push(haltepunkt);
    laeuft = trenneVerbindung(id, "garmin");
    await haltepunkt.bisJemandWartet();
    const coach = await halte(FREMDE_AENDERUNG, [id, JSON.stringify({ ftpWatts: 250 })]);
    gehalten.push(coach);
    await haltepunkt.frei();
    await coach.bisJemandWartet();
    await coach.frei();
    await laeuft;

    assert.deepEqual(
      await stand(id),
      { ftpWatts: 250, lthrRide: 150 },
      "Garmins Werte und die Notiz sind weg, die FTP des Coachs und der eigene Rad-Schwellenpuls bleiben",
    );
    const reste = await db.select({ id: connections.id }).from(connections).where(eq(connections.userId, id));
    assert.equal(reste.length, 0, "die Verbindung ist getrennt");
    const schnappschuesse = await db.select({ id: garminMetrics.id }).from(garminMetrics).where(eq(garminMetrics.userId, id));
    assert.equal(schnappschuesse.length, 0, "die Schnappschuesse sind geloescht");
  } finally {
    for (const h of gehalten) await h.frei();
    await laeuft?.catch(() => {});
    await weg(id);
  }
});
