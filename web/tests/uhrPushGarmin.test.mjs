// Charakterisierung des Garmin-Uhr-Pfads — der VORHER-Beleg fuer den Umbau
// hinter eine Geraete-Abstraktion.
//
// Bis zu dieser Datei gab es keinen einzigen Test, der lib/garminWorkouts.ts
// ausfuehrt: die Wächter prueften nur, dass die Datei restoreGarminSession
// nutzt und keine mitSyncSperre. Payload-Bau, Idempotenz (erst raeumen, dann
// anlegen), Zustandsuebergaenge der Zeile und die Fehlerpfade waren untestet.
// Weil der Pfad von echten Athleten benutzt wird, darf der Umbau sein
// Verhalten nicht aendern — und "nicht aendern" ist nur pruefbar, wenn das
// heutige Verhalten festgehalten ist. Das tut diese Datei.
//
// Der Garmin-SDK wird durch eine AUFZEICHNENDE Attrappe ersetzt (ueber
// globalThis.__garminSitzung, siehe tests/hook.mjs). Alles andere ist echt:
// die Datenbank (lokal), die Zeilen, die Reservierung, der Payload-Bau.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GarminRateLimitError } from "garmin-connect-sdk";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, connections, plannedWorkouts, users } = await import("../db/schema.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
const { resetGarminSportTypeCache } = await import("../lib/garminSportTypes.ts");
const gw = await import("../lib/garminWorkouts.ts");

// ── SDK-Attrappe: zeichnet auf, was der Pfad an Garmin schicken wuerde ──────
function attrappe(opts = {}) {
  const log = [];
  let naechsteId = 100;
  const sdk = {
    log,
    workouts: {
      async getTypes() {
        log.push(["getTypes"]);
        return {
          workoutSportTypes: [
            { sportTypeId: 1, sportTypeKey: "running" },
            { sportTypeId: 2, sportTypeKey: "cycling" },
            { sportTypeId: 3, sportTypeKey: "other" },
            { sportTypeId: 5, sportTypeKey: "strength_training" },
          ],
        };
      },
      async create(input) {
        log.push(["create", input]);
        if (opts.create) return opts.create(input);
        if (opts.langsam) await new Promise((r) => setTimeout(r, opts.langsam));
        naechsteId++;
        return { workoutId: naechsteId };
      },
      async schedule(o) {
        log.push(["schedule", o]);
        if (opts.schedule) return opts.schedule(o);
        return { workoutScheduleId: 9000 + Number(o.workoutId) };
      },
      async unschedule(id) {
        log.push(["unschedule", String(id)]);
        if (opts.unschedule) return opts.unschedule(id);
      },
      async delete(id) {
        log.push(["delete", String(id)]);
        if (opts.delete) return opts.delete(id);
      },
    },
  };
  return sdk;
}
const netz = (log) => log.filter((e) => e[0] !== "getTypes").map((e) => e[0]);
const rateLimit = () => new GarminRateLimitError({ message: "Garmin rate limit exceeded.", statusCode: 429, endpoint: "/test" });
const nichtGefunden = () => {
  throw new Error("Garmin request failed (404 Not Found)");
};

const LAUF_PLAN = {
  sport: "running",
  steps: [
    { kind: "single", stepType: "warmup", durationMinutes: 10, target: { type: "heart_rate", min: 120, max: 140 } },
    {
      kind: "repeat",
      iterations: 4,
      description: "Hauptsatz",
      steps: [
        { kind: "single", stepType: "interval", distanceMeters: 800, target: { type: "pace", min: 4, max: 4.5 } },
        { kind: "single", stepType: "recovery", durationMinutes: 2 },
      ],
    },
    { kind: "single", stepType: "cooldown", durationMinutes: 0.5, target: { type: "power", min: 200, max: 250 } },
  ],
};
const KRAFT_PLAN = {
  sport: "strength",
  steps: [
    {
      kind: "repeat",
      iterations: 3,
      steps: [
        { kind: "single", stepType: "interval", durationMinutes: 1, description: "Plank" },
        { kind: "single", stepType: "rest", durationMinutes: 1, description: "Pause" },
      ],
    },
  ],
};

async function testkonto() {
  const [u] = await db
    .insert(users)
    .values({ email: `uhrpush-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.invalid`, name: "Uhrtest" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id });
  // Ein verbundenes Garmin-Konto: ohne Verbindung gibt es seit dem 29.10.2026 gar
  // keinen Push (ohneGarminVerbindung). Die Sitzung selbst kommt aus der Attrappe.
  await db.insert(connections).values({ userId: u.id, provider: "garmin", accessTokenEnc: "test-zugang" });
  return u.id;
}
async function zeile(userId, werte) {
  const [r] = await db
    .insert(plannedWorkouts)
    .values({
      userId,
      day: "Mo",
      detail: "Testeinheit",
      watchEligible: true,
      watchPlan: LAUF_PLAN,
      watchStatus: "pending_approval",
      ...werte,
    })
    .returning();
  return r;
}
const lies = async (id) => (await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.id, id)))[0];
const alsPush = (r) => ({
  id: r.id,
  title: r.title,
  detail: r.detail,
  date: r.date,
  watchEligible: r.watchEligible,
  watchPlan: r.watchPlan,
  garminWorkoutId: r.garminWorkoutId,
  garminScheduleId: r.garminScheduleId,
});

test("Garmin-Uhr-Pfad, Charakterisierung", async (t) => {
  const userId = await testkonto();
  const heute = todayIsoZurich();
  t.after(async () => {
    delete globalThis.__garminSitzung;
    await db.delete(users).where(eq(users.id, userId));
  });
  t.beforeEach(() => {
    resetGarminSportTypeCache();
    delete globalThis.__garminSitzung;
  });

  await t.test("Payload fuer eine SDK-native Sportart: Ablauf, Schritte, Ziele, Pace-Umkehr, Dauer-Schaetzung", async () => {
    const sdk = attrappe();
    const p = await gw.buildCreateWorkoutInput(sdk, "Intervalle 4x800", LAUF_PLAN, "11111111-1111-4111-8111-111111111111");
    const mps = (minKm) => 1000 / (minKm * 60);
    assert.deepEqual(p, {
      name: "Intervalle 4x800",
      description: [
        "A  Einlaufen — 10 Min · Puls 120-140",
        "B  Hauptsatz — 4 ×",
        "     · Belastung: 800 m · Pace 4:00-4:30",
        "     · Erholung: 2 Min",
        "C  Auslaufen — 30 Sek · Watt 200-250",
        "",
        "Von deinem AI-Coach geplant. [ref:11111111-1111-4111-8111-111111111111]",
      ].join("\n"),
      sport: "running",
      steps: [
        { type: "warmup", durationSeconds: 600, target: { type: "heart_rate", min: 120, max: 140 } },
        {
          type: "repeat",
          description: "Hauptsatz",
          iterations: 4,
          steps: [
            // Pace: die SCHNELLERE Pace (4:00) ist die HOEHERE Geschwindigkeit.
            { type: "interval", description: "Belastung", distanceMeters: 800, target: { type: "pace", minMetersPerSecond: mps(4.5), maxMetersPerSecond: mps(4) } },
            { type: "recovery", durationSeconds: 120, target: { type: "no_target" } },
          ],
        },
        { type: "cooldown", durationSeconds: 30, target: { type: "power", min: 200, max: 250 } },
      ],
      // 10 + 4x2 + 0.5 Minuten — distanzbasierte Schritte zaehlen nicht mit.
      estimatedDurationSeconds: 1110,
    });
    assert.deepEqual(netz(sdk.log), [], "der Payload-Bau darf fuer native Sportarten nichts an Garmin schicken");
  });

  await t.test("Payload fuer Kraft laeuft ueber den Roh-Weg mit Garmins eigener Sportarten-ID", async () => {
    const sdk = attrappe();
    const p = await gw.buildCreateWorkoutInput(sdk, "Core", KRAFT_PLAN);
    assert.deepEqual(sdk.log, [["getTypes"]], "die Sportarten-Liste kommt von Garmin, nicht geraten");
    assert.deepEqual(p.sportType, { sportTypeId: 5, sportTypeKey: "strength_training" });
    assert.ok(Array.isArray(p.workoutSegments) && p.workoutSegments.length > 0);
    for (const seg of p.workoutSegments) assert.deepEqual(seg.sportType, p.sportType);
    assert.ok(JSON.stringify(p).includes('"Plank"'), "die Uebungsnamen muessen im Roh-Payload stehen");
    assert.equal(p.description, "A  Plank — 3 Sätze · 1 Min\n     1 Min Pause zwischen den Sätzen\n\nVon deinem AI-Coach geplant.");
  });

  await t.test("der Text aus den Feldern uebung und hinweis kommt im Abschnitt an", async () => {
    const p = await gw.buildCreateWorkoutInput(attrappe(), "Rad", {
      sport: "cycling",
      steps: [
        { kind: "single", stepType: "warmup", durationMinutes: 10 },
        { kind: "repeat", iterations: 2, steps: [
          { kind: "single", stepType: "interval", durationMinutes: 5, uebung: "Kadenz-Block", hinweis: "95-105 U/min" },
          { kind: "single", stepType: "recovery", durationMinutes: 3 },
        ] },
        { kind: "single", stepType: "interval", durationMinutes: 20 },
      ],
    });
    assert.deepEqual([p.steps[0], ...p.steps[1].steps, p.steps[2]].map((s) => s.description), [undefined, "Kadenz-Block: 95-105 U/min", undefined, "Hauptteil"]);
  });

  await t.test("Marker: Rueckbezug auf die Planzeile ist lesbar", () => {
    const id = "22222222-2222-4222-8222-222222222222";
    assert.equal(gw.markerRef(gw.workoutMarker(id)), id);
    assert.equal(gw.markerRef("irgendein Text"), null);
    assert.equal(gw.markerRef(null), null);
  });

  await t.test("erster Push: create, dann schedule auf den Kalendertag; Zeile wird 'pushed'", async () => {
    const sdk = attrappe();
    globalThis.__garminSitzung = async () => ({ sdk });
    const r = await zeile(userId, { date: heute, title: "Lauf A" });
    const erg = await gw.pushWorkoutToWatch(userId, alsPush(r));
    assert.deepEqual(erg, { ok: true });
    assert.deepEqual(netz(sdk.log), ["create", "schedule"]);
    const sched = sdk.log.find((e) => e[0] === "schedule")[1];
    assert.equal(sched.date, heute, "terminiert wird auf den Kalendertag der Zeile (YYYY-MM-DD, keine Zeitzone)");
    const n = await lies(r.id);
    assert.equal(n.watchStatus, "pushed");
    assert.equal(n.garminWorkoutId, "101");
    assert.equal(n.garminScheduleId, "9101");
    assert.equal(n.watchPushError, null);
    assert.equal(n.watchPushAttempts, 0);
    assert.equal(n.watchPushClaimedAt, null, "die Reservierung wird nach dem Push freigegeben");
  });

  // DER TEST, DER GEFEHLT HAT (Befund vom 17.09.2026):
  //
  // Der Payload-Test weiter oben ruft buildCreateWorkoutInput SELBST auf und
  // uebergibt dabei eine Planzeilen-ID. Er war also gruen, waehrend der
  // einzige Produktions-Aufrufer den Parameter wegliess — er bestaetigte
  // einen Pfad, den Produktion nie nimmt. Folge: jedes real angelegte Workout
  // trug nur den Sammel-Marker, markerRef() lieferte immer null, und
  // `gehoertZuZeile` in lib/garminKalender.ts war per Konstruktion immer
  // false. Der dort dokumentierte Schutz — ein gerade entstandenes Training
  // darf kein Loeschkandidat sein — lief damit ins Leere.
  //
  // Dieser Test geht ueber pushWorkoutToWatch, also den echten Weg, und
  // prueft, was TATSAECHLICH an Garmin geht.
  await t.test("der echte Push schickt den Rueckbezug auf die Planzeile mit", async () => {
    const sdk = attrappe();
    globalThis.__garminSitzung = async () => ({ sdk });
    const r = await zeile(userId, { date: heute, title: "Lauf mit Rueckbezug" });
    await gw.pushWorkoutToWatch(userId, alsPush(r));

    const erstellt = sdk.log.find((e) => e[0] === "create")[1];
    assert.equal(
      gw.markerRef(erstellt.description),
      r.id,
      `die Beschreibung muss auf die Planzeile zeigen, war: ${JSON.stringify(erstellt.description)}`,
    );
    // Und der Sammel-Marker bleibt drin — an ihm haengt die zweite Erkennung
    // (vonUnsErzeugt), wenn die Zeile selbst geloescht wurde.
    assert.ok(erstellt.description.includes(gw.WORKOUT_MARKER));
  });

  await t.test("beim Rahmen (Motocross) schickt der echte Push den Text der Einheit mit", async () => {
    const sdk = attrappe();
    globalThis.__garminSitzung = async () => ({ sdk });
    const detail = "10 Min einfahren, dann 4×12 Min auf der Strecke. Griffe locker halten.";
    const r = await zeile(userId, { date: heute, title: "Motocross-Training", detail, watchPlan: { sport: "other", nurRahmen: true, steps: [{ kind: "single", stepType: "interval", durationMinutes: 80, description: "Motocross-Training" }] } });
    await gw.pushWorkoutToWatch(userId, alsPush(r));
    const erstellt = sdk.log.find((e) => e[0] === "create")[1];
    assert.ok(erstellt.description.startsWith(detail), JSON.stringify(erstellt.description));
    assert.equal(gw.markerRef(erstellt.description), r.id);
  });

  await t.test("zweiter Push derselben Zeile: ERST raeumen (unschedule, delete), DANN neu anlegen", async () => {
    const sdk = attrappe();
    globalThis.__garminSitzung = async () => ({ sdk });
    const r = await zeile(userId, { date: heute, title: "Lauf B", watchStatus: "pushed", garminWorkoutId: "77", garminScheduleId: "78" });
    const erg = await gw.pushWorkoutToWatch(userId, alsPush(r));
    assert.deepEqual(erg, { ok: true });
    assert.deepEqual(sdk.log.filter((e) => e[0] !== "getTypes").map((e) => (e[0] === "create" ? "create" : e[0] === "schedule" ? "schedule" : `${e[0]}:${e[1]}`)), [
      "unschedule:78",
      "delete:77",
      "create",
      "schedule",
    ]);
    const n = await lies(r.id);
    assert.equal(n.garminWorkoutId, "101");
    assert.equal(n.garminScheduleId, "9101");
  });

  await t.test("die IDs kommen aus der Reservierung, nicht vom Aufrufer", async () => {
    const sdk = attrappe();
    globalThis.__garminSitzung = async () => ({ sdk });
    const r = await zeile(userId, { date: heute, title: "Lauf C", watchStatus: "pushed", garminWorkoutId: "500", garminScheduleId: "501" });
    // Der Aufrufer bringt einen ALTEN Stand mit — geraeumt wird trotzdem, was
    // in der Zeile steht.
    await gw.pushWorkoutToWatch(userId, { ...alsPush(r), garminWorkoutId: "1", garminScheduleId: "2" });
    assert.deepEqual(sdk.log.filter((e) => e[0] === "unschedule" || e[0] === "delete"), [
      ["unschedule", "501"],
      ["delete", "500"],
    ]);
  });

  await t.test("404 beim Raeumen gilt als 'schon weg' — es wird trotzdem neu angelegt", async () => {
    const sdk = attrappe({ unschedule: nichtGefunden, delete: nichtGefunden });
    globalThis.__garminSitzung = async () => ({ sdk });
    const r = await zeile(userId, { date: heute, title: "Lauf D", watchStatus: "pushed", garminWorkoutId: "60", garminScheduleId: "61" });
    const erg = await gw.pushWorkoutToWatch(userId, alsPush(r));
    assert.deepEqual(erg, { ok: true });
    assert.deepEqual(netz(sdk.log), ["unschedule", "delete", "create", "schedule"]);
    assert.equal((await lies(r.id)).watchStatus, "pushed");
  });

  await t.test("anderer Fehler beim Raeumen: es wird BEWUSST nichts angelegt", async () => {
    const sdk = attrappe({
      delete: () => {
        throw new Error("Garmin request failed (500 Internal Server Error)");
      },
    });
    globalThis.__garminSitzung = async () => ({ sdk });
    const r = await zeile(userId, { date: heute, title: "Lauf E", watchStatus: "pushed", garminWorkoutId: "70", garminScheduleId: "71" });
    const erg = await gw.pushWorkoutToWatch(userId, alsPush(r));
    assert.equal(erg.ok, false);
    assert.match(erg.error, /kein zweiter angelegt/);
    assert.deepEqual(netz(sdk.log), ["unschedule", "delete"], "kein create nach gescheitertem Raeumen");
    const n = await lies(r.id);
    assert.equal(n.watchStatus, "push_failed");
    assert.equal(n.garminWorkoutId, "70", "die alte ID bleibt an der Zeile");
    assert.equal(n.watchPushAttempts, 1);
  });

  await t.test("Rate-Limit beim schedule: Zeile scheitert, die halb angelegte ID bleibt haengen", async () => {
    const sdk = attrappe({
      schedule: () => {
        throw rateLimit();
      },
    });
    globalThis.__garminSitzung = async () => ({ sdk });
    const r = await zeile(userId, { date: heute, title: "Lauf F" });
    const erg = await gw.pushWorkoutToWatch(userId, alsPush(r));
    assert.equal(erg.ok, false);
    assert.equal(erg.rateLimited, true);
    assert.match(erg.error, /zu viele Anfragen/);
    const n = await lies(r.id);
    assert.equal(n.watchStatus, "push_failed");
    assert.equal(n.garminWorkoutId, "101", "das angelegte Workout ist bekannt — der naechste Versuch raeumt es");
    assert.equal(n.garminScheduleId, null);
    assert.equal(n.watchPushAttempts, 1);
  });

  await t.test("abgelaufene Sitzung: Klartext an der Zeile, kein Garmin-Aufruf", async () => {
    globalThis.__garminSitzung = async () => ({ error: "Garmin-Sitzung abgelaufen — Test" });
    const r = await zeile(userId, { date: heute, title: "Lauf G" });
    const erg = await gw.pushWorkoutToWatch(userId, alsPush(r));
    assert.deepEqual(erg, { ok: false, error: "Garmin-Sitzung abgelaufen — Test" });
    const n = await lies(r.id);
    assert.equal(n.watchStatus, "push_failed");
    assert.equal(n.watchPushError, "Garmin-Sitzung abgelaufen — Test");
    assert.equal(n.watchPushAttempts, 1);
  });

  await t.test("nicht uhr-tauglich: Absage OHNE Sitzungsaufbau, Zeile auf push_failed", async () => {
    let sitzungen = 0;
    globalThis.__garminSitzung = async () => {
      sitzungen++;
      return { sdk: attrappe() };
    };
    const r = await zeile(userId, { date: heute, title: "Fussball (fix)", watchEligible: false, watchPlan: null, watchStatus: "none" });
    const erg = await gw.pushWorkoutToWatch(userId, alsPush(r));
    assert.equal(erg.ok, false);
    assert.match(erg.error, /nicht für die Uhr vorgesehen/);
    assert.equal(sitzungen, 0);
    assert.equal((await lies(r.id)).watchStatus, "push_failed");
  });

  await t.test("von der Uhr entfernen: unschedule, delete, Zeile zurueck auf 'bereit'", async () => {
    const sdk = attrappe();
    globalThis.__garminSitzung = async () => ({ sdk });
    const r = await zeile(userId, { date: heute, title: "Lauf H", watchStatus: "pushed", garminWorkoutId: "80", garminScheduleId: "81" });
    const erg = await gw.removeWorkoutFromWatch(userId, { id: r.id, garminWorkoutId: "80", garminScheduleId: "81" });
    assert.deepEqual(erg, { ok: true });
    assert.deepEqual(sdk.log, [
      ["unschedule", "81"],
      ["delete", "80"],
    ]);
    const n = await lies(r.id);
    assert.equal(n.watchStatus, "pending_approval");
    assert.equal(n.garminWorkoutId, null);
    assert.equal(n.garminScheduleId, null);
    assert.equal(n.watchPushError, null);
  });

  await t.test("entfernen, wenn Garmin den Eintrag nicht mehr kennt (404): trotzdem Erfolg", async () => {
    const sdk = attrappe({ unschedule: nichtGefunden });
    globalThis.__garminSitzung = async () => ({ sdk });
    const r = await zeile(userId, { date: heute, title: "Lauf I", watchStatus: "pushed", garminWorkoutId: "90", garminScheduleId: "91" });
    const erg = await gw.removeWorkoutFromWatch(userId, { id: r.id, garminWorkoutId: "90", garminScheduleId: "91" });
    assert.deepEqual(erg, { ok: true });
    assert.equal((await lies(r.id)).watchStatus, "pending_approval");
  });

  await t.test("entfernen scheitert: Status bleibt ehrlich 'pushed', Fehler steht an der Zeile", async () => {
    globalThis.__garminSitzung = async () => ({ error: "keine Sitzung" });
    const r = await zeile(userId, { date: heute, title: "Lauf J", watchStatus: "pushed", garminWorkoutId: "95", garminScheduleId: "96" });
    const erg = await gw.removeWorkoutFromWatch(userId, { id: r.id, garminWorkoutId: "95", garminScheduleId: "96" });
    assert.equal(erg.ok, false);
    const n = await lies(r.id);
    assert.equal(n.watchStatus, "pushed");
    assert.equal(n.garminWorkoutId, "95");
    assert.equal(n.watchPushError, "keine Sitzung");
  });

  await t.test("zwei gleichzeitige Pushes derselben Zeile legen genau EIN Workout an", async () => {
    const sdk = attrappe({ langsam: 300 });
    globalThis.__garminSitzung = async () => ({ sdk });
    const r = await zeile(userId, { date: heute, title: "Lauf K" });
    const [a, b] = await Promise.all([gw.pushWorkoutToWatch(userId, alsPush(r)), gw.pushWorkoutToWatch(userId, alsPush(r))]);
    // DIE INVARIANTE ist "genau ein Workout", nicht "genau ein Verlierer".
    // Ueberholen sich die beiden Aufrufe nicht (unter Last der Gesamtsuite
    // liegen zwischen ihnen mehr als die 300 ms der Attrappe), kommt der
    // zweite erst nach dem ersten an die Reservierung, sieht die Zeile bereits
    // auf "pushed" und meldet ok, OHNE anzulegen — auch das ist richtig.
    const creates = sdk.log.filter((e) => e[0] === "create").length;
    assert.equal(creates, 1, `${creates} create-Aufrufe statt 1`);
    for (const e of [a, b]) if (!e.ok) assert.match(e.error, /gerade schon auf die Uhr/);
    const n = await lies(r.id);
    assert.equal(n.watchStatus, "pushed");
    assert.equal(n.garminWorkoutId, "101");
  });

  await t.test("Bulk-Push: nur das 7-Tage-Fenster, 'pushed' ueberspringen, Fehlversuche bis zur Grenze wiederholen", async () => {
    const sdk = attrappe();
    globalThis.__garminSitzung = async () => ({ sdk });
    const konto = await testkonto();
    // Seit dem 12.11.2026 endet das Fenster auch am genau geplanten Teil (lib/planFenster.ts).
    // Hier reicht der bis zum naechsten Sonntag — der Anker liegt nach Sonntag 18 Uhr,
    // wie nach der Wochenplanung —, damit an jedem Wochentag die sieben Tage die Grenze sind.
    const { wochenplanungAb, sonntagDerWoche } = await import("../lib/planFenster.ts");
    await db
      .update(athleteProfiles)
      .set({ planLastRegeneratedAt: wochenplanungAb(shiftIsoDate(sonntagDerWoche(heute), 1)) })
      .where(eq(athleteProfiles.userId, konto));
    const f = (d) => shiftIsoDate(heute, d);
    const a = await zeile(konto, { date: f(0), title: "Tag0" });
    const b = await zeile(konto, { date: f(1), title: "Tag1 schon oben", watchStatus: "pushed", garminWorkoutId: "1", garminScheduleId: "2" });
    const c = await zeile(konto, { date: f(2), title: "Tag2 ausgeschoepft", watchStatus: "push_failed", watchPushAttempts: 5 });
    const d = await zeile(konto, { date: f(3), title: "Tag3 nochmal", watchStatus: "push_failed", watchPushAttempts: 1, garminWorkoutId: "33", garminScheduleId: null });
    const e = await zeile(konto, { date: f(6), title: "Tag6 Rand" });
    const g = await zeile(konto, { date: f(7), title: "Tag7 draussen" });
    const h = await zeile(konto, { date: f(-1), title: "gestern" });
    await gw.pushEligibleWorkoutsToWatch(konto);
    const angelegt = sdk.log.filter((x) => x[0] === "create").map((x) => x[1].name);
    assert.deepEqual(angelegt.sort(), ["Tag0", "Tag3 nochmal", "Tag6 Rand"].sort());
    // Der Wiederholungs-Fall raeumt seine halb angelegte ID zuerst ab.
    assert.ok(sdk.log.some((x) => x[0] === "delete" && x[1] === "33"), "die alte ID von Tag3 wurde nicht abgeraeumt");
    for (const z of [a, d, e]) assert.equal((await lies(z.id)).watchStatus, "pushed", `${z.title} nicht gepusht`);
    assert.equal((await lies(b.id)).garminWorkoutId, "1", "eine gepushte Zeile wird nicht angefasst");
    assert.equal((await lies(c.id)).watchStatus, "push_failed");
    assert.equal((await lies(c.id)).watchPushAttempts, 5);
    for (const z of [g, h]) assert.equal((await lies(z.id)).watchStatus, "pending_approval", `${z.title} liegt ausserhalb des Fensters`);
    await db.delete(users).where(eq(users.id, konto));
  });

  await t.test("Bulk-Push: die Vorschau-Woche geht nie auf die Uhr, auch innerhalb der sieben Tage", async () => {
    // Ohne Wochenplanung (kein Anker) ist der Plan genau bis zu DIESEM Sonntag; ab
    // Montag steht nur die Vorschau, die am Sonntagabend neu geplant wird.
    const sdk = attrappe();
    globalThis.__garminSitzung = async () => ({ sdk });
    const konto = await testkonto();
    const { sonntagDerWoche } = await import("../lib/planFenster.ts");
    const sonntag = sonntagDerWoche(heute);
    const heuteZeile = await zeile(konto, { date: heute, title: "Heute" });
    const sonntagZeile = sonntag === heute ? null : await zeile(konto, { date: sonntag, title: "Sonntag" });
    const montag = await zeile(konto, { date: shiftIsoDate(sonntag, 1), title: "Vorschau Montag" });
    await gw.pushEligibleWorkoutsToWatch(konto);
    const angelegt = sdk.log.filter((x) => x[0] === "create").map((x) => x[1].name).sort();
    assert.deepEqual(angelegt, ["Heute", ...(sonntagZeile ? ["Sonntag"] : [])].sort());
    assert.equal((await lies(heuteZeile.id)).watchStatus, "pushed");
    if (sonntagZeile) assert.equal((await lies(sonntagZeile.id)).watchStatus, "pushed");
    assert.equal((await lies(montag.id)).watchStatus, "pending_approval", "die Vorschau liegt auf der Uhr");
    await db.delete(users).where(eq(users.id, konto));
  });

  await t.test("Bulk-Push bricht beim ersten Rate-Limit ab", async () => {
    const sdk = attrappe({
      schedule: () => {
        throw rateLimit();
      },
    });
    globalThis.__garminSitzung = async () => ({ sdk });
    const konto = await testkonto();
    await zeile(konto, { date: heute, title: "Erste" });
    await zeile(konto, { date: shiftIsoDate(heute, 1), title: "Zweite" });
    await gw.pushEligibleWorkoutsToWatch(konto);
    assert.equal(sdk.log.filter((x) => x[0] === "create").length, 1, "nach einem 429 darf kein weiteres Workout angelegt werden");
    await db.delete(users).where(eq(users.id, konto));
  });

  await t.test("Bulk-Push ohne Sitzung: jede faellige Zeile bekommt den Grund", async () => {
    globalThis.__garminSitzung = async () => ({ error: "Sitzung tot" });
    const konto = await testkonto();
    const a = await zeile(konto, { date: heute, title: "Erste" });
    await gw.pushEligibleWorkoutsToWatch(konto);
    const n = await lies(a.id);
    assert.equal(n.watchStatus, "push_failed");
    assert.equal(n.watchPushError, "Sitzung tot");
    await db.delete(users).where(eq(users.id, konto));
  });

  await t.test("Aufraeumen vor der Neuplanung: jede Zeile mit IDs wird abgeraeumt", async () => {
    const sdk = attrappe();
    globalThis.__garminSitzung = async () => ({ sdk });
    await gw.removeStaleWatchEntries(userId, [
      { garminWorkoutId: "10", garminScheduleId: "11" },
      { garminWorkoutId: null, garminScheduleId: null },
      { garminWorkoutId: "12", garminScheduleId: null },
    ]);
    assert.deepEqual(sdk.log, [
      ["unschedule", "11"],
      ["delete", "10"],
      ["delete", "12"],
    ]);
  });

  await t.test("Aufraeumen ohne Sitzung: die IDs landen in der Waisen-Warteschlange", async () => {
    globalThis.__garminSitzung = async () => ({ error: "weg" });
    await gw.removeStaleWatchEntries(userId, [{ garminWorkoutId: "20", garminScheduleId: "21" }]);
    const [p] = await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId));
    assert.ok((p.watchOrphans ?? []).some((w) => w.workoutId === "20" && w.scheduleId === "21"), "Waise fehlt");
  });

  await t.test("Waisen raeumen: erledigte verschwinden, 404 zaehlt als erledigt", async () => {
    const sdk = attrappe({ delete: (id) => (String(id) === "20" ? nichtGefunden() : undefined) });
    globalThis.__garminSitzung = async () => ({ sdk });
    const n = await gw.raeumeWatchWaisen(userId);
    assert.ok(n >= 1, "nichts geraeumt");
    const [p] = await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId));
    assert.equal((p.watchOrphans ?? []).some((w) => w.workoutId === "20"), false, "die 404-Waise haette als erledigt gelten muessen");
  });
});
