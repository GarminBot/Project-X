// Die Android-Sync-App gegen die ECHTE lokale Datenbank — ueber den
// tatsaechlichen Verarbeitungspfad (lib/healthConnect/verarbeite.ts) und den
// Route-Handler selbst.
//
// Was hier festgehalten wird:
//   Idempotenz   derselbe Batch zweimal = einmal (Einheiten, Tage)
//   Fenster      was Health Connect nicht mehr hat, verschwindet — aber NUR,
//                wenn die App die Einheiten vollstaendig gelesen hat
//   Stub         eine als unveraendert gemeldete Einheit, die hier fehlt,
//                wird angefordert (fehlend), statt still zu fehlen
//   D3           ist Garmin direkt verbunden, kommt Garmins Kopie aus Health
//                Connect nicht doppelt
//   Auth         nur das health_connect-Token oeffnet; ein Apple-Token nicht
//   Spur         letzter Lauf und Lieferung an der Verbindung
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { gzipSync } from "node:zlib";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
// Ohne CRON_SECRET stoesst dispatchProactiveCheck nichts an.
delete process.env.CRON_SECRET;

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, healthMetrics, activities, connections } = await import("../db/schema.ts");
const { and, eq } = await import("drizzle-orm");
const { upsertConnection } = await import("../lib/repo.ts");
const { parseHcBatch } = await import("../lib/healthConnect/format.ts");
const { verarbeiteHcBatch, HC_PROVIDER } = await import("../lib/healthConnect/verarbeite.ts");
const { POST, GET } = await import("../app/api/connections/health-connect/sync/route.ts");
const { RHR_DEVICE } = await import("../lib/restingHrMethod.ts");
const { istOeffentlich } = await import("../lib/oeffentlichePfade.ts");

test("der Proxy laesst den Empfaenger ohne Sitzung durch — die Route prueft ihr Token selbst", () => {
  // Nach dem Deploy am 04.11.2026 gemessen: ohne den Eintrag leitete der
  // Proxy jeden Upload der App mit 307 auf /login um. Der Test oben ruft die
  // Route direkt auf und sah das nicht.
  assert.equal(istOeffentlich("/api/connections/health-connect/sync"), true);
  assert.equal(istOeffentlich("/api/connections/health-connect"), false, "nur der Ordner, nicht mehr");
});

const TOKEN = "hc-token-" + randomUUID();
const APPLE_TOKEN = "apple-token-" + randomUUID();
const hash = (t) => createHash("sha256").update(t).digest("hex");

async function konto() {
  const [u] = await db.insert(users).values({ email: `hc-${randomUUID()}@example.invalid`, name: "Health Connect" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  await upsertConnection(u.id, HC_PROVIDER, { externalId: hash(TOKEN) });
  await upsertConnection(u.id, "apple_health", { externalId: hash(APPLE_TOKEN) });
  return u.id;
}
const weg = (userId) => db.delete(users).where(eq(users.id, userId));

const FENSTER = { von: "2026-10-24", bis: "2026-10-31" };
const VOLL = { einheiten: true, naechte: true, messungen: true, tage: true };
const lauf = (id, tag, over = {}) => ({
  id,
  herkunft: "com.sec.android.app.shealth",
  start: `${tag}T16:00:00Z`,
  ende: `${tag}T16:45:00Z`,
  startOffsetMin: 60,
  typ: "RUNNING",
  distanzM: 8000,
  pulsMittel: 150,
  ...over,
});
function rumpf(over = {}) {
  return {
    format: "hc1",
    app: { version: "0.2.0", build: "1", android: "34" },
    device: { tzOffsetMin: 60, model: "SM-S918B", hersteller: "samsung" },
    trigger: "test",
    fenster: FENSTER,
    vollstaendig: VOLL,
    einheiten: [],
    naechte: [],
    messungen: [],
    tage: [],
    protokoll: [],
    ...over,
  };
}
function batch(over = {}) {
  const r = parseHcBatch(rumpf(over));
  assert.equal(r.ok, true, r.fehler);
  return r;
}
const einheitenVon = (userId) =>
  db
    .select({ externalId: activities.externalId, date: activities.date, title: activities.title, source: activities.source, garminDetail: activities.garminDetail, workoutSeries: activities.workoutSeries })
    .from(activities)
    .where(eq(activities.userId, userId));

test("Einheiten und Tage landen unter 'Health Connect' — derselbe Batch zweimal ist einmal", async () => {
  const userId = await konto();
  globalThis.__nachAntwort = [];
  try {
    const verlauf = { schrittSek: 5, startAt: "2026-10-30T16:00:00Z", reihen: { heartRate: Array.from({ length: 540 }, () => 150) } };
    const b = batch({
      einheiten: [lauf("e-1", "2026-10-30", { verlauf })],
      naechte: [{ id: "n-1", herkunft: "com.sec.android.app.shealth", start: "2026-10-30T22:00:00Z", ende: "2026-10-31T05:30:00Z" }],
      messungen: [{ id: "r-1", art: "ruhepuls", zeit: "2026-10-31T06:00:00Z", wert: 49 }],
      tage: [{ datum: "2026-10-31", schritte: 8123, aktivKcal: 420, herkunft: ["com.sec.android.app.shealth"] }],
    });
    const a1 = await verarbeiteHcBatch(userId, b.batch, b.abgelehnt);
    assert.equal(a1.einheiten.geschrieben, 1);
    const a2 = await verarbeiteHcBatch(userId, b.batch, b.abgelehnt);
    assert.equal(a2.einheiten.geschrieben, 0, "zweimal derselbe Batch aendert nichts");

    const e = await einheitenVon(userId);
    assert.equal(e.length, 1);
    assert.equal(e[0].externalId, "hc-e-1");
    assert.equal(e[0].source, "Health Connect");
    assert.equal(e[0].title, "Lauf (Samsung Health)");
    assert.equal(e[0].garminDetail?.quelle, "Health Connect", "Detail wie bei Apple Health");
    assert.equal(e[0].workoutSeries?.reihen?.heartRate?.length, 540, "Pulskurve gespeichert");

    const tage = await db.select().from(healthMetrics).where(and(eq(healthMetrics.userId, userId), eq(healthMetrics.source, "Health Connect")));
    assert.equal(tage.length, 1, "nur der Tag mit Werten");
    assert.equal(tage[0].date, "2026-10-31");
    assert.equal(tage[0].sleepHours, 7.5);
    assert.equal(tage[0].restingHr, 49);
    assert.equal(tage[0].restingHrMethod, RHR_DEVICE, "Geraetewert, keine Schaetzung");
    assert.equal(tage[0].steps, 8123);
    assert.equal(tage[0].activeKcal, 420);
    assert.equal(tage[0].origin, "Samsung Health");

    const [conn] = await db.select().from(connections).where(and(eq(connections.userId, userId), eq(connections.provider, HC_PROVIDER)));
    assert.equal(conn.meta.syncApp.letzterLauf.trigger, "test");
    assert.equal(conn.meta.syncApp.letzterLauf.android, "34");
    assert.ok(conn.meta.letzteLieferung?.at, "Lieferung vermerkt — der Beleg fuer 'verfuegbar'");
    assert.equal(conn.meta.syncApp.builds, undefined, "keine TestFlight-Frist auf Android");
    assert.ok(globalThis.__nachAntwort.length >= 1, "Rueckmeldung nach dem Training angestossen");
  } finally {
    delete globalThis.__nachAntwort;
    await weg(userId);
  }
});

test("Fenster: eine in Health Connect geloeschte Einheit verschwindet — aber nur, wenn die Einheiten vollstaendig gelesen sind", async () => {
  const userId = await konto();
  try {
    const b1 = batch({ einheiten: [lauf("a", "2026-10-29"), lauf("b", "2026-10-30")] });
    await verarbeiteHcBatch(userId, b1.batch, b1.abgelehnt);
    assert.equal((await einheitenVon(userId)).length, 2);

    // "b" fehlt, aber die App meldet die Einheiten als UNVOLLSTAENDIG
    // (z.B. Freigabe entzogen): nichts darf verschwinden.
    const halb = batch({ einheiten: [lauf("a", "2026-10-29")], vollstaendig: { ...VOLL, einheiten: false } });
    const r1 = await verarbeiteHcBatch(userId, halb.batch, halb.abgelehnt);
    assert.equal(r1.einheiten.geloescht, 0);
    assert.equal((await einheitenVon(userId)).length, 2);

    // Vollstaendig gelesen, "b" ist weg: dann ist es hier auch weg.
    const voll = batch({ einheiten: [lauf("a", "2026-10-29", { stub: true })] });
    const r2 = await verarbeiteHcBatch(userId, voll.batch, voll.abgelehnt);
    assert.equal(r2.einheiten.geloescht, 1);
    assert.deepEqual((await einheitenVon(userId)).map((x) => x.externalId), ["hc-a"], "der Stub haelt 'a' am Leben");

    // Eine Einheit AUSSERHALB des Fensters bleibt, auch wenn sie nicht mitkommt.
    const alt = batch({ fenster: { von: "2026-10-20", bis: "2026-10-31" }, einheiten: [lauf("alt", "2026-10-21"), lauf("a", "2026-10-29", { stub: true })] });
    await verarbeiteHcBatch(userId, alt.batch, alt.abgelehnt);
    const spaeter = batch({ einheiten: [lauf("a", "2026-10-29", { stub: true })] });
    await verarbeiteHcBatch(userId, spaeter.batch, spaeter.abgelehnt);
    assert.deepEqual((await einheitenVon(userId)).map((x) => x.externalId).sort(), ["hc-a", "hc-alt"]);
  } finally {
    await weg(userId);
  }
});

test("Stub, den es hier nicht gibt (neu gekoppelt): wird angefordert statt still zu fehlen", async () => {
  const userId = await konto();
  try {
    const b = batch({ einheiten: [lauf("x", "2026-10-30", { stub: true })] });
    const r = await verarbeiteHcBatch(userId, b.batch, b.abgelehnt);
    assert.deepEqual(r.einheiten.fehlend, ["x"]);
    assert.equal((await einheitenVon(userId)).length, 0);
  } finally {
    await weg(userId);
  }
});

test("D3: ist Garmin direkt verbunden, kommt Garmins Kopie aus Health Connect nicht doppelt", async () => {
  const userId = await konto();
  try {
    await upsertConnection(userId, "garmin", { externalId: "g-" + randomUUID() });
    const b = batch({
      einheiten: [lauf("g", "2026-10-30", { herkunft: "com.garmin.android.apps.connectmobile" }), lauf("s", "2026-10-30")],
      messungen: [{ id: "r", art: "ruhepuls", herkunft: "com.garmin.android.apps.connectmobile", zeit: "2026-10-31T06:00:00Z", wert: 44 }],
    });
    const r = await verarbeiteHcBatch(userId, b.batch, b.abgelehnt);
    assert.equal(r.einheiten.uebersprungen, 1);
    assert.deepEqual((await einheitenVon(userId)).map((x) => x.externalId), ["hc-s"]);
    const tage = await db.select().from(healthMetrics).where(and(eq(healthMetrics.userId, userId), eq(healthMetrics.source, "Health Connect")));
    assert.equal(tage.length, 0, "Garmins Ruhepuls kommt ueber Garmin, nicht ein zweites Mal");
  } finally {
    await weg(userId);
  }
});

test("Route: nur das Health-Connect-Token oeffnet; Apple-Token 401, gzip geht, GET 405, kaputt 400", async () => {
  const userId = await konto();
  try {
    const req = (token, body, gzip = false) =>
      new Request("http://localhost/api/connections/health-connect/sync", {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: gzip ? gzipSync(Buffer.from(JSON.stringify(body))) : typeof body === "string" ? body : JSON.stringify(body),
      });
    const ok = await POST(req(TOKEN, rumpf({ einheiten: [lauf("r", "2026-10-30")] })));
    assert.equal(ok.status, 200);
    const j = await ok.json();
    assert.equal(j.ok, true);
    assert.equal(j.einheiten.geschrieben, 1);
    assert.equal((await POST(req(TOKEN, rumpf(), true))).status, 200, "gzip-gepackt");
    const apple = await POST(req(APPLE_TOKEN, rumpf()));
    assert.equal(apple.status, 401, "ein iPhone-Token oeffnet den Android-Weg nicht");
    assert.match((await apple.json()).error, /Health Connect/);
    assert.equal((await POST(req(null, rumpf()))).status, 401);
    assert.equal((await POST(req(TOKEN, "{kaputt"))).status, 400);
    assert.equal((await POST(req(TOKEN, { ...rumpf(), format: "v1" }))).status, 400);
    assert.equal(GET().status, 405);
  } finally {
    await weg(userId);
  }
});
