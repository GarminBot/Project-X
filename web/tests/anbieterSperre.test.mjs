// Bittet ein Anbieter um eine Pause (429), lief der naechste Abruf frueher sofort wieder los.
//
// ── DIE EIGENTLICHE LUECKE ─────────────────────────────────────────────────
//
// Nicht "kein Riegel", sondern "der Riegel wird ausgerechnet im schlimmsten
// Fall nicht gesetzt": die 4-Minuten-Drossel haengt AUSSCHLIESSLICH an
// lastSyncedAt, und das wird erst am ENDE eines Laufs gesetzt. Wirft ein Abruf
// davor, wird sie nie erreicht — jeder Dashboard-Aufruf, jede
// Telegram-Nachricht und jeder Cron-Tick feuert sofort wieder los. Darum hat
// die Pause ihren eigenen Zeitstempel in connections.meta.
import { after, test } from "node:test";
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
process.env.GARMIN_CLIENT_ID = "unsere-id";
process.env.GARMIN_CLIENT_SECRET = "s";

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, connections } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const { merkeAnbieterSperre, leseAnbieterSperre, getConnection, upsertConnection, RATE_LIMIT_PAUSE_MS } =
  await import("../lib/repo.ts");
const { syncGarminOffiziell } = await import("../lib/garminOffiziell.ts");
const { garminVerbindung, RECHTE } = await import("./garminServer.mjs");
after(() => db.$client.end?.());

async function konto() {
  const email = `sperre-${randomUUID()}@example.invalid`;
  const [u] = await db.insert(users).values({ email, name: "Sperre" }).returning({ id: users.id });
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

/** Eine Verbindung ueber Garmins eigene Schnittstelle, dazu ein Garmin, das zaehlt und immer dasselbe antwortet. */
async function offiziellesKonto(t, werte, antwort) {
  const userId = await konto();
  await db.delete(connections).where(eq(connections.userId, userId));
  await db.insert(connections).values(await garminVerbindung(userId, { meta: { autoPushWorkouts: true, ...werte } }));
  const echt = globalThis.fetch;
  const rufe = [];
  globalThis.fetch = async (url) => {
    rufe.push(String(url));
    return antwort();
  };
  t.after(async () => {
    globalThis.fetch = echt;
    await db.delete(users).where(eq(users.id, userId));
  });
  return { userId, rufe };
}

test("Garmin: gesperrt heisst gesperrt, kein einziger Abruf", async (t) => {
  // Nicht «einmal noch probieren»: der Lauf endet sauber, fragt aber nichts.
  const { userId, rufe } = await offiziellesKonto(t, { gesperrtBis: new Date(Date.now() + 600_000).toISOString() }, () => Response.json({ permissions: RECHTE }));
  await syncGarminOffiziell(userId);
  assert.deepEqual(rufe, []);
});

test("Garmin: ein 429 setzt die Pause, und der naechste Lauf fragt nicht mehr", async (t) => {
  const { userId, rufe } = await offiziellesKonto(t, {}, () => new Response("", { status: 429, headers: { "retry-after": "1200" } }));
  await syncGarminOffiziell(userId);
  const gefragt = rufe.length;
  assert.ok(gefragt >= 1, "ohne Abruf misst der Test nichts");

  await t.test("so lange, wie Garmin bittet", async () => {
    const min = ((await leseAnbieterSperre(userId, "garmin")).getTime() - Date.now()) / 60_000;
    assert.ok(min > 18 && min <= 20, `${min} Min statt rund 20`);
  });
  await t.test("der Athlet liest eine Pause, keinen Fehler", async () => {
    const m = await meta(userId);
    assert.match(JSON.stringify(m.letzterSync.teile), /Garmin bittet um eine Pause/);
    assert.equal(m.fehlerSeit, undefined);
    assert.equal(m.autoPushWorkouts, true);
  });
  await t.test("und danach ist Ruhe", async () => {
    await syncGarminOffiziell(userId);
    assert.equal(rufe.length, gefragt);
  });
});

test("die Notiz kippt nie den eigentlichen Fehler", async (t) => {
  const repo = readFileSync(new URL("../lib/repo.ts", import.meta.url), "utf8");
  await t.test("das Merken wirft nicht", () => {
    // Es passiert mitten in einer Fehlerbehandlung. Ein Wurf dort wuerde die
    // echte Ursache verdecken.
    const i = repo.indexOf("export async function merkeAnbieterSperre");
    assert.match(repo.slice(i, i + 1200), /catch \(err\)/);
  });

  await t.test("ein Lesefehler sperrt NICHT", () => {
    // Eine Sperre, die aus einem Datenbankproblem entsteht, waere schlimmer
    // als der Fall, den sie verhindert.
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
