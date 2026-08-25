// Nach einem Garmin-Rate-Limit lief der naechste Abruf sofort wieder los.
//
// ── WARUM DAS UEBERHAUPT EIN PROBLEM IST ───────────────────────────────────
//
// Garmins Schnittstelle ist INOFFIZIELL. Die tatsaechliche Ueberlast war klein
// — der SDK haelt selbst Backoff, Schnappschuss (45 Min) und Wochenblock
// (12 h) sind eigenstaendig gedrosselt. Gebaut ist die Sperre wegen der
// ASYMMETRIE: eine Garmin-Kontosperre kann kein Code zuruecknehmen.
//
// ── DIE EIGENTLICHE LUECKE ─────────────────────────────────────────────────
//
// Nicht "kein Riegel", sondern "der Riegel wird ausgerechnet im schlimmsten
// Fall nicht gesetzt": die 4-Minuten-Drossel haengt AUSSCHLIESSLICH an
// lastSyncedAt, und markConnectionSynced laeuft am ENDE von
// syncGarminForUser. Wirft ein Abruf davor, wird sie nie erreicht — die
// Drossel ist danach trivial erfuellt, und jeder Dashboard-Aufruf, jede
// Telegram-Nachricht und jeder Cron-Tick feuert sofort wieder los.
//
// Dazu zwei Pfade, die an JEDER bestehenden Drossel vorbeilaufen und zugleich
// die burst-staerksten sind: der Uhr-Push (10-20 sequenzielle Requests) und
// das Live-Werkzeug mit category "all" (~17). Beide gehen nicht ueber
// mitSyncSperre — aber alle drei gehen ueber restoreGarminSession.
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
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, connections } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const { merkeAnbieterSperre, leseAnbieterSperre, getConnection, upsertConnection, RATE_LIMIT_PAUSE_MS } =
  await import("../lib/repo.ts");

async function konto() {
  const email = `sperre-${randomUUID()}@example.invalid`;
  const [u] = await db.insert(users).values({ email, passwordHash: "x", name: "Sperre" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  await db.insert(connections).values({ userId: u.id, provider: "garmin", externalId: "test@example.invalid" });
  return u.id;
}
const meta = async (userId) => (await getConnection(userId, "garmin"))?.meta ?? null;

test("die Sperre wird gemerkt und laeuft von selbst ab", async (t) => {
  const userId = await konto();
  try {
    await t.test("ohne Sperre ist sie null", async () => {
      assert.equal(await leseAnbieterSperre(userId, "garmin"), null);
    });

    await merkeAnbieterSperre(userId, "garmin");
    await t.test("danach liegt sie in der Zukunft", async () => {
      const bis = await leseAnbieterSperre(userId, "garmin");
      assert.ok(bis instanceof Date);
      const min = (bis.getTime() - Date.now()) / 60000;
      assert.ok(min > 13 && min < 16, `${min} Min — erwartet ~15`);
    });

    await t.test("eine abgelaufene Sperre gilt wie keine", async () => {
      await merkeAnbieterSperre(userId, "garmin", -1); // wird auf die Untergrenze gehoben
      // Direkt einen alten Zeitstempel schreiben, um "abgelaufen" zu pruefen.
      const vorher = (await meta(userId)) ?? {};
      await db
        .update(connections)
        .set({ meta: { ...vorher, gesperrtBis: new Date(Date.now() - 60_000).toISOString() } })
        .where(and(eq(connections.userId, userId), eq(connections.provider, "garmin")));
      assert.equal(await leseAnbieterSperre(userId, "garmin"), null);
    });

    await t.test("Garmins retry-after gewinnt, aber gedeckelt", async () => {
      await merkeAnbieterSperre(userId, "garmin", 5 * 60 * 1000);
      let bis = await leseAnbieterSperre(userId, "garmin");
      assert.ok((bis.getTime() - Date.now()) / 60000 < 6);

      // Ein absurd langes retry-after darf uns nicht einen Tag lahmlegen.
      await merkeAnbieterSperre(userId, "garmin", 99 * 60 * 60 * 1000);
      bis = await leseAnbieterSperre(userId, "garmin");
      assert.ok((bis.getTime() - Date.now()) / 3600_000 <= 1.01, "Obergrenze 60 Min nicht eingehalten");
    });
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("die Sperre zerstoert keine anderen meta-Schluessel", async (t) => {
  // connections.meta traegt je nach Anbieter weitere Felder — autoPushWorkouts,
  // chatId, die Sync-Spur. Ein Read-Merge-Write waere hier ein Wettlauf,
  // deshalb schreibt merkeAnbieterSperre atomar per jsonb_set.
  const userId = await konto();
  try {
    await upsertConnection(userId, "garmin", { meta: { autoPushWorkouts: true, chatId: 4711 } });
    await merkeAnbieterSperre(userId, "garmin");
    const m = await meta(userId);

    await t.test("die Sperre ist da", () => assert.ok(m.gesperrtBis));
    await t.test("und die anderen Schluessel auch", () => {
      assert.equal(m.autoPushWorkouts, true);
      assert.equal(m.chatId, 4711);
    });
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("restoreGarminSession weist ab, bevor irgendetwas ans Netz geht", async (t) => {
  // STRUKTURELL, nicht ausgefuehrt — und das ist kein Ausweichen: lib/
  // garminConnect.ts wird im Testlauf durch einen Stub ersetzt
  // (tests/hook.mjs ERSATZ), weil es TypeScript-Parameter-Properties nutzt,
  // die Nodes Type-Stripping nicht kennt. Was sich pruefen laesst, ist die
  // Reihenfolge im Quelltext — und genau die macht hier den Unterschied.
  const gc = readFileSync(new URL("../lib/garminConnect.ts", import.meta.url), "utf8");
  const i = gc.indexOf("export async function restoreGarminSession");
  assert.ok(i > 0);
  const rumpf = gc.slice(i, i + 1200);

  await t.test("die Sperre wird zuerst gelesen", () => {
    assert.match(rumpf, /leseAnbieterSperre\(userId, "garmin"\)/);
  });

  await t.test("VOR dem Aufbau der Sitzung", () => {
    // Der Kern: gesperrt heisst gesperrt, nicht "einmal noch probieren".
    // Danach folgt der SDK-Bau und sdk.restoreSession(), also Netzverkehr.
    assert.ok(
      rumpf.indexOf("leseAnbieterSperre") < rumpf.indexOf("new GarminConnectSDK"),
      "die Pruefung steht hinter dem SDK-Bau",
    );
  });

  await t.test("zurueck kommt {error}, kein Wurf", () => {
    // Die 13 Aufrufer behandeln {error} bereits — ein Wurf haette an
    // mehreren Stellen anders behandelt werden muessen.
    const j = rumpf.indexOf("if (gesperrtBis)");
    assert.ok(j > 0);
    assert.match(rumpf.slice(j, j + 420), /return \{\s*error:/);
    assert.equal(/throw /.test(rumpf.slice(j, j + 420)), false);
  });

  await t.test("und der Text sagt, dass es Absicht ist und von selbst endet", () => {
    // Sonst liest der Athlet einen Defekt.
    assert.match(rumpf, /pausiere bis \$\{uhrzeit\} Uhr/);
    assert.match(rumpf, /von selbst weiter/);
    assert.match(rumpf, /nicht gesperrt wird/);
  });
});

test("alle drei Verbraucher gehen durch dieses Tor", async (t) => {
  const gc = readFileSync(new URL("../lib/garminConnect.ts", import.meta.url), "utf8");

  await t.test("die Pruefung steht ganz oben in restoreGarminSession", () => {
    const i = gc.indexOf("export async function restoreGarminSession");
    const rumpf = gc.slice(i, i + 900);
    assert.match(rumpf, /leseAnbieterSperre\(userId, "garmin"\)/);
    // Vor dem SDK-Bau: sonst wuerde eine Sitzung aufgebaut, die niemand nutzt.
    assert.ok(rumpf.indexOf("leseAnbieterSperre") < rumpf.indexOf("new GarminConnectSDK"));
  });

  for (const [name, datei] of [
    ["Sync", "../lib/garminConnect.ts"],
    ["Uhr-Push", "../lib/garminWorkouts.ts"],
    ["Live-Werkzeug", "../lib/liveGarminTool.ts"],
    ["Wochenblock", "../lib/garminWeekly.ts"],
    ["Aktivitaets-Details", "../lib/garminActivityDetail.ts"],
  ]) {
    await t.test(`${name} nutzt restoreGarminSession`, () => {
      const s = readFileSync(new URL(datei, import.meta.url), "utf8");
      assert.match(s, /restoreGarminSession\(userId\)/, `${name} umgeht das Tor`);
    });
  }

  await t.test("Uhr-Push und Live-Werkzeug laufen an mitSyncSperre vorbei", () => {
    // Deshalb waere eine Pruefung DORT wirkungslos gewesen — genau die zwei
    // burst-staerksten Pfade haette sie nicht erreicht.
    for (const datei of ["../lib/garminWorkouts.ts", "../lib/liveGarminTool.ts"]) {
      const s = readFileSync(new URL(datei, import.meta.url), "utf8");
      assert.equal(/mitSyncSperre/.test(s), false, `${datei} nutzt doch mitSyncSperre — Annahme pruefen`);
    }
  });
});

test("gesetzt wird an jeder Netzgrenze", async (t) => {
  const gc = readFileSync(new URL("../lib/garminConnect.ts", import.meta.url), "utf8");

  await t.test("drei Stellen: zwei Roh-Helfer und die SDK-fetch-Funktion", () => {
    // garminRawGet und garminRawGetAny sind unsere eigenen Abrufe; die dritte
    // ist die injizierte fetch-Funktion, durch die ALLES vom SDK laeuft.
    // Zusammen sind das jede Netzgrenze zu Garmin.
    const treffer = gc.split('merkeAnbieterSperre(userId, "garmin", pauseAus(res))').length - 1;
    assert.equal(treffer, 3, `${treffer} Stellen statt 3 — eine Netzgrenze fehlt oder ist doppelt`);
  });

  await t.test("und der SDK-Verkehr", () => {
    // Alles ueber das SDK — Aktivitaeten, Schlaf, Workouts, Kalender — geht
    // durch die injizierte fetch-Funktion. Ohne sie bliebe der Verkehr
    // ungesehen, der die meisten Requests macht.
    const i = gc.indexOf("fetch: async (url, init) =>");
    assert.ok(i > 0, "die injizierte fetch-Funktion prueft nicht mehr auf 429");
    assert.match(gc.slice(i, i + 500), /res\.status === 429/);
    assert.match(gc.slice(i, i + 500), /merkeAnbieterSperre/);
  });

  await t.test("Garmins retry-after wird gelesen", () => {
    assert.match(gc, /function pauseAus\(res: Response\)/);
    assert.match(gc, /res\.headers\.get\("retry-after"\)/);
  });

  await t.test("und die Notiz kippt nie den eigentlichen Fehler", () => {
    // Sie passiert mitten in einer Fehlerbehandlung. Ein Wurf dort wuerde die
    // echte Ursache verdecken.
    const repo = readFileSync(new URL("../lib/repo.ts", import.meta.url), "utf8");
    const i = repo.indexOf("export async function merkeAnbieterSperre");
    assert.match(repo.slice(i, i + 1200), /catch \(err\)/);
  });

  await t.test("ein Lesefehler sperrt NICHT", () => {
    // Eine Sperre, die aus einem Datenbankproblem entsteht, waere schlimmer
    // als der Fall, den sie verhindert.
    const repo = readFileSync(new URL("../lib/repo.ts", import.meta.url), "utf8");
    const i = repo.indexOf("export async function leseAnbieterSperre");
    const rumpf = repo.slice(i, i + 1200);
    assert.match(rumpf, /catch \(err\)/);
    assert.match(rumpf, /return null;/);
  });
});

test("die Pause ist auf /verbindungen sichtbar", async (t) => {
  // Pflicht, nicht Kuer: ohne sie ist die Pause von aussen nicht von einem
  // Defekt zu unterscheiden — der Sync meldet einen Fehler, die Daten
  // veralten, und niemand weiss, dass das Absicht ist.
  const s = readFileSync(new URL("../app/verbindungen/page.tsx", import.meta.url), "utf8");
  await t.test("es gibt eine eigene Anzeige", () => {
    assert.match(s, /function anbieterPause/);
    assert.match(s, /gesperrtBis/);
  });
  await t.test("mit Uhrzeit und Restdauer", () => {
    assert.match(s, /Pausiert bis \{pause\.uhrzeit\} Uhr/);
    assert.match(s, /\{pause\.min\} Min/);
  });
  await t.test("und der Hinweis, dass nichts zu tun ist", () => {
    assert.match(s, /du musst nichts tun/);
  });
  await t.test("eine abgelaufene Pause wird nicht angezeigt", () => {
    assert.match(s, /bis <= Date\.now\(\)/);
  });
});

test("Regression: ohne Sperre aendert sich nichts", async (t) => {
  const userId = await konto();
  try {
    await t.test("leseAnbieterSperre liefert null, der Zweig greift also nicht", async () => {
      assert.equal(await leseAnbieterSperre(userId, "garmin"), null);
    });
    await t.test("und die Vorgabe ist eine Viertelstunde", () => {
      assert.equal(RATE_LIMIT_PAUSE_MS, 15 * 60 * 1000);
    });
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});
