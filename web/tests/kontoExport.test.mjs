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

/**
 * Tabellen, die auf users zeigen, aber KEINE user_id-Spalte haben.
 *
 * Jede braucht hier eine Begruendung — sonst faellt die naechste stillschweigend
 * aus dem Export, so wie "empfehlungen" am 09.09.2026: der Abgleich darueber
 * sucht `column_name = 'user_id'`, und eine Tabelle mit ROLLEN statt einer
 * user_id ist fuer ihn unsichtbar. Der Waechter meldete brav eine ganz andere
 * Tabelle und uebersah die, die wirklich fehlte — die Diagnose mass das
 * Falsche.
 */
const EIGENER_WEG = {
  empfehlungen:
    "zwei Rollen (werber_id/geworbener_id), und in JEDER Zeile steht eine zweite Person. Exportiert wird rollenbasiert über KontoExport.empfehlungen, nicht roh.",
  engine_settings: "globale Einstellungen des Betreibers; updated_by ist eine Fussnote, die Zeile gehört keinem Athleten.",
  invite_codes: "Einladungscodes gehören dem Betreiber; created_by/used_by sind Fussnoten.",
  trainingspartner:
    "zwei Rollen (a_id/b_id) plus eingeladen_von/beendet_von, und in JEDER Zeile steht eine zweite Person. Exportiert wird rollenbasiert über KontoExport.trainingspartner.freunde (Freund als laufende Nummer).",
  partner_verabredungen:
    "gehört BEIDEN (partnerschaft_id statt user_id; erstellt_von/status_von sind Personen). Exportiert über KontoExport.trainingspartner.verabredungen — Termindaten, Freund als Nummer, Personen nur als \"von mir\" ja/nein.",
  marketing_zahlungen:
    "zahler_id statt user_id, weil die Zeile eine Kontolöschung als Buchführung ohne Person überlebt. Solange das Konto besteht, exportiert über KontoExport.zahlungen.",
};

test("auch rollenbasierte Verweise auf users sind geregelt", async () => {
  const rows = await db.execute(sql`
    select c.relname as tabelle, a.attname as spalte
    from pg_constraint con
    join pg_class c on c.oid = con.conrelid
    join pg_class f on f.oid = con.confrelid
    join pg_namespace n on n.oid = c.relnamespace
    join unnest(con.conkey) as k(attnum) on true
    join pg_attribute a on a.attrelid = c.oid and a.attnum = k.attnum
    where con.contype = 'f' and f.relname = 'users' and n.nspname = 'public'
    order by 1, 2`);
  const spalten = {};
  for (const r of rows.rows) (spalten[r.tabelle] ??= []).push(r.spalte);
  assert.ok(Object.keys(spalten).length >= 20, "die Abfrage findet kaum Verweise — das Muster passt nicht mehr");

  const ohneUserId = Object.entries(spalten)
    .filter(([, s]) => !s.includes("user_id"))
    .map(([t]) => t)
    .sort();
  const ungeregelt = ohneUserId.filter((t) => !EIGENER_WEG[t]);
  assert.deepEqual(
    ungeregelt,
    [],
    `zeigt auf users, hat aber keine user_id — der Export-Abgleich sieht das nicht: ${ungeregelt.join(", ")}. ` +
      "Entweder in den Export aufnehmen (eigener Weg wie bei empfehlungen) oder in EIGENER_WEG begründen.",
  );
  // Und umgekehrt: keine Begruendung fuer etwas, das es nicht mehr gibt.
  const veraltet = Object.keys(EIGENER_WEG).filter((t) => !ohneUserId.includes(t));
  assert.deepEqual(veraltet, [], `EIGENER_WEG begründet Tabellen, die es so nicht mehr gibt: ${veraltet.join(", ")}`);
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

// ── Das Empfehlungsprogramm: die eigene Seite, nie die andere ───────────────

test("Empfehlungen exportieren die eigene Rolle — nie die andere Person", async () => {
  // Die Datenschutzerklaerung sagt zu: "Diese Verknuepfung sieht nur der
  // Betreiber; die eingeladene Person erfaehrt nicht mehr, als dass die
  // Einladung von dir stammt." Ein Roh-Export der Tabelle wuerde genau das
  // brechen — und ein Export landet im Download-Ordner und wird weitergereicht.
  const { empfehlungen } = await import("../db/schema.ts");
  const werber = await konto("Werberin");
  const geworbener = await konto("Geworbener");
  await db.insert(empfehlungen).values({
    werberId: werber.id,
    geworbenerId: geworbener.id,
    code: "TESTCODE1",
    status: "ausgeschuettet",
    betragRappen: 3900,
    stripeReferenz: "cbtxn_geheim",
    grund: "Als Guthaben geparkt.",
  });
  try {
    const w = await baueKontoExport(werber.id);
    const g = await baueKontoExport(geworbener.id);

    // Die Werberin sieht IHRE Praemie, mit Betrag und Grund.
    assert.equal(w.empfehlungen.alsWerber.length, 1, "die eigene Empfehlung fehlt im Export");
    assert.equal(w.empfehlungen.alsWerber[0].betrag_rappen, 3900);
    assert.equal(w.empfehlungen.alsWerber[0].code, "TESTCODE1");
    assert.equal(w.empfehlungen.alsGeworbener.length, 0);

    // Der Geworbene sieht, DASS er ueber eine Einladung kam — mehr nicht.
    assert.equal(g.empfehlungen.alsGeworbener.length, 1);
    assert.equal(g.empfehlungen.alsWerber.length, 0);

    // Der Kern: in keinem der beiden Exporte steht die andere Person oder der
    // Betriebsbeleg. Geprueft am ganzen Dokument, nicht nur am Block — sonst
    // koennte die id ueber einen anderen Weg mitgehen.
    for (const [wessen, exp, fremd] of [["Werberin", w, geworbener.id], ["Geworbener", g, werber.id]]) {
      const alles = JSON.stringify(exp);
      assert.equal(alles.includes(fremd), false, `im Export der ${wessen} steht die id der anderen Person`);
      assert.equal(alles.includes("cbtxn_geheim"), false, `im Export der ${wessen} steht die Stripe-Referenz`);
      assert.ok(
        exp.ausgelassen.some((a) => a.startsWith("empfehlungen.")),
        `im Export der ${wessen} wird die Luecke nicht benannt — sie sieht aus wie ein Fehler`,
      );
    }
  } finally {
    await db.delete(users).where(eq(users.id, werber.id));
    await db.delete(users).where(eq(users.id, geworbener.id));
  }
});
