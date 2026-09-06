// Vor dem unwiderruflichen Loeschknopf liess sich nichts sichern.
//
// /profil kann das Konto endgueltig loeschen (deleteUserCompletely, alles per
// Kaskade weg) — einen Export gab es nicht. Das trifft im schlechtesten
// Moment: wer loeschen will, hat sich meist schon entschieden und merkt erst
// danach, dass Jahre an Historie mit weg sind.
//
// Nicht nachholbar ist dabei fast alles: der Erst-Sync holt nur 90 Tage,
// Garmins Tages-Schnappschuesse gibt es nur fuer HEUTE, und alles von Hand
// Erfasste (RPE, Empfinden, manuelle Einheiten, Gedaechtnis) existiert
// nirgends sonst.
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

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, memoryEntries, connections } = await import("../db/schema.ts");
const { eq, sql } = await import("drizzle-orm");
const { baueKontoExport, EXPORT_TABELLEN } = await import("../lib/kontoExport.ts");

async function konto(name) {
  const email = `export-${randomUUID()}@example.invalid`;
  const [u] = await db.insert(users).values({ email, name }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", goal: `Ziel von ${name}` });
  await db.insert(memoryEntries).values({ userId: u.id, content: `Geheimnis von ${name}`, source: "manual" });
  return { id: u.id, email };
}

test("die Tabellenliste stimmt mit der Datenbank ueberein", async (t) => {
  // Der wichtigste Test: eine NEUE Tabelle mit user_id darf nicht
  // stillschweigend im Export fehlen. Das Umzugsskript findet seine Tabellen
  // zur Laufzeit — hier ist die Liste bewusst ausdruecklich, damit nichts
  // Fremdes mitgeht. Der Preis dafuer ist genau dieser Abgleich.
  const rows = await db.execute(sql`
    select table_name from information_schema.columns
    where table_schema = 'public' and column_name = 'user_id'
    order by table_name`);
  const inDatenbank = rows.rows.map((r) => r.table_name).sort();
  const inListe = [...EXPORT_TABELLEN].sort();

  await t.test("keine Tabelle fehlt", () => {
    const fehlt = inDatenbank.filter((x) => !inListe.includes(x));
    assert.deepEqual(fehlt, [], `im Export fehlen: ${fehlt.join(", ")} — EXPORT_TABELLEN ergaenzen`);
  });

  await t.test("und keine steht drin, die es nicht gibt", () => {
    const zuviel = inListe.filter((x) => !inDatenbank.includes(x));
    assert.deepEqual(zuviel, [], `EXPORT_TABELLEN nennt unbekannte Tabellen: ${zuviel.join(", ")}`);
  });
});

test("exportiert werden NUR die eigenen Daten", async (t) => {
  const a = await konto("Athlet A");
  const b = await konto("Athlet B");
  try {
    const exp = await baueKontoExport(a.id);
    const alles = JSON.stringify(exp);

    await t.test("die eigenen sind drin", () => {
      assert.match(alles, /Geheimnis von Athlet A/);
      assert.match(alles, /Ziel von Athlet A/);
      assert.equal(exp.konto.email, a.email);
    });

    await t.test("die des anderen NICHT", () => {
      // Der Kern: die userId kommt aus der Sitzung, nie aus der Anfrage.
      assert.equal(/Geheimnis von Athlet B/.test(alles), false);
      assert.equal(/Ziel von Athlet B/.test(alles), false);
      assert.equal(alles.includes(b.id), false, "fremde userId im Export");
    });

    await t.test("jede Tabelle ist vertreten, auch die leeren", () => {
      // Eine fehlende Tabelle waere von "leer" nicht unterscheidbar.
      for (const t of EXPORT_TABELLEN) {
        assert.ok(Array.isArray(exp.tabellen[t]), `${t} fehlt im Export`);
      }
    });
  } finally {
    await db.delete(users).where(eq(users.id, a.id));
    await db.delete(users).where(eq(users.id, b.id));
  }
});

test("Zugangsmittel gehen NICHT mit", async (t) => {
  const a = await konto("Athlet Token");
  try {
    // Eine Verbindung mit einem (Test-)Token, wie sie ein echter Sync anlegt.
    await db.insert(connections).values({
      userId: a.id,
      provider: "strava",
      accessTokenEnc: "GEHEIMES-ZUGANGS-TOKEN",
      refreshTokenEnc: "GEHEIMES-REFRESH-TOKEN",
      externalId: "12345",
    });

    const exp = await baueKontoExport(a.id);
    const alles = JSON.stringify(exp);

    await t.test("kein Token im Export", () => {
      // Ein Export landet im Download-Ordner, geht per Mail weiter und liegt
      // in Sicherungen. Zugangsmittel gehoeren da nicht hinein.
      assert.equal(/GEHEIMES-ZUGANGS-TOKEN/.test(alles), false);
      assert.equal(/GEHEIMES-REFRESH-TOKEN/.test(alles), false);
    });

    await t.test("kein Passwort-Hash", () => {
      // Seit der Umstellung auf Supabase Auth fuehrt public.users gar keinen
      // Hash mehr — der Waechter bleibt trotzdem: er faellt auf, falls die
      // Spalte je wieder ins Schema kaeme.
      assert.equal("password_hash" in (exp.konto ?? {}), false);
      assert.equal(/\$2[aby]\$/.test(alles), false, "irgendwo steht ein bcrypt-Hash im Export");
    });

    await t.test("aber die Verbindung selbst ist sichtbar", () => {
      // Sonst saehe der Athlet nicht, dass Strava ueberhaupt verbunden war.
      assert.equal(exp.tabellen.connections.length, 1);
      assert.equal(exp.tabellen.connections[0].provider, "strava");
      assert.equal(exp.tabellen.connections[0].external_id, "12345");
    });

    await t.test("und es steht dabei, WAS fehlt", () => {
      // Sonst haelt jemand die Luecke fuer einen Fehler.
      assert.ok(exp.ausgelassen.includes("connections.access_token_enc"));
      assert.ok(exp.ausgelassen.includes("connections.refresh_token_enc"));
      assert.match(exp.hinweis, /Zugangs-Tokens/);
    });
  } finally {
    await db.delete(users).where(eq(users.id, a.id));
  }
});

test("die Route ist nicht oeffentlich", async (t) => {
  const route = readFileSync(new URL("../app/api/konto/export/route.ts", import.meta.url), "utf8");

  await t.test("der Proxy laesst den Export nicht durch", async () => {
    // Frueher las dieser Test proxy.ts als TEXT und suchte nach "konto".
    // Seit die Pfadlisten in lib/oeffentlichePfade.ts liegen, haette er
    // trivial bestanden, ohne noch irgendetwas zu pruefen. Jetzt wird die
    // Entscheidung selbst befragt.
    const { istOeffentlich } = await import("../lib/oeffentlichePfade.ts");
    assert.equal(istOeffentlich("/api/konto/export"), false, "der Export steht in den oeffentlichen Pfaden");
  });

  await t.test("und die Route prueft zusaetzlich selbst", () => {
    // Zwei Riegel, wie ueberall sonst: der Proxy kann umgangen werden, wenn
    // jemand einen Pfad ergaenzt, die Route nicht.
    assert.match(route, /requireExistingUser\(\)/);
    assert.match(route, /baueKontoExport\(user\.sub\)/);
  });

  await t.test("als Download, nicht im Browserfenster", () => {
    assert.match(route, /content-disposition.*attachment/);
    assert.match(route, /cache-control.*no-store/);
  });
});
