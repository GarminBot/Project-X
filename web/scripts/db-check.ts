/**
 * Prueft eine Datenbank-Verbindung, BEVOR man auf sie umstellt.
 *
 *   npx tsx scripts/db-check.ts .env.supabase
 *
 * Findet genau die Dinge, die beim Wechsel schiefgehen und danach schwer zu
 * deuten sind: falscher Port (Direktverbindung statt Pooler — auf Vercel
 * unerreichbar, weil IPv6), Zertifikatsprobleme, fehlende Schreibrechte,
 * fehlendes Schema. Aendert nichts.
 */
import { Client } from "pg";
import { readFileSync } from "node:fs";

const ERWARTETE_TABELLEN = 18;

function ladeUrl(pfad: string): string {
  const m = readFileSync(pfad, "utf8").match(/^DATABASE_URL\s*=\s*(.*)$/m);
  if (!m) throw new Error(`${pfad} enthaelt keine DATABASE_URL.`);
  return m[1].trim().replace(/^["']|["']$/g, "");
}

let ok = 0;
let warn = 0;
let fehler = 0;
const gut = (t: string) => { ok++; console.log(`  OK      ${t}`); };
const achtung = (t: string) => { warn++; console.log(`  HINWEIS ${t}`); };
const schlecht = (t: string) => { fehler++; console.log(`  FEHLER  ${t}`); };

async function main() {
  const pfad = process.argv[2];
  if (!pfad) {
    console.error("Aufruf: npx tsx scripts/db-check.ts <datei.env>");
    process.exit(1);
  }
  const url = ladeUrl(pfad);
  const u = new URL(url);
  const port = u.port || "5432";
  const lokal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname);

  console.log(`Host: ${u.hostname}`);
  console.log(`Port: ${port}\n`);

  // --- Erreichbarkeit -------------------------------------------------------
  const c = new Client({
    connectionString: url,
    ...(lokal ? {} : { ssl: { rejectUnauthorized: false } }),
    connectionTimeoutMillis: 15_000,
  });
  try {
    const t0 = Date.now();
    await c.connect();
    gut(`Verbindung steht (${Date.now() - t0} ms)`);
  } catch (err) {
    schlecht(`Verbindung fehlgeschlagen: ${err instanceof Error ? err.message : err}`);
    if (/ENETUNREACH|EHOSTUNREACH/.test(String(err))) {
      console.log("\n  Das sieht nach IPv6 aus: die DIREKTE Supabase-Verbindung");
      console.log("  (db.<projekt>.supabase.co) ist IPv6-only. Fuer die App den");
      console.log("  Pooler nehmen: aws-<region>.pooler.supabase.com, Port 6543.");
    }
    process.exit(1);
  }

  try {
    // --- Wer und was ist das? ----------------------------------------------
    const info = (await c.query(
      `select current_database() db, current_user nutzer, version() v,
              current_setting('server_version_num')::int vnum, current_setting('TimeZone') tz`,
    )).rows[0];
    gut(`Postgres ${info.v.split(" ")[1]} als "${info.nutzer}" auf "${info.db}"`);
    if (info.vnum < 150000) achtung(`Postgres ist aelter als 15 — ungetestet fuer dieses Projekt.`);
    if (info.tz !== "UTC" && info.tz !== "GMT") {
      achtung(`Server-Zeitzone ist "${info.tz}". Unschaedlich (alle Spalten sind timestamptz), aber gut zu wissen.`);
    } else {
      gut(`Server-Zeitzone ${info.tz}`);
    }

    // --- Port: Pooler oder direkt? -----------------------------------------
    if (lokal) {
      gut("Lokale Datenbank — Pooler-Fragen entfallen");
    } else if (port === "6543") {
      gut("Port 6543 = Transaction-Pooler. Richtig fuer die App auf Vercel.");
      achtung("Fuer Migrationen und den Umzug die DIREKTE Verbindung nehmen (Port 5432).");
    } else if (u.hostname.includes("pooler.supabase.com")) {
      gut("Session-Pooler (Port 5432, IPv4). Fuer Migrationen und Umzug geeignet.");
      achtung("Fuer die App auf Vercel ist Port 6543 der empfohlene Weg.");
    } else if (u.hostname.includes("supabase.co")) {
      gut("Direkte Supabase-Verbindung. Fuer Migrationen und Umzug richtig.");
      achtung("NICHT fuer die App auf Vercel: diese Adresse ist IPv6-only.");
    }

    // --- Schreibrechte ------------------------------------------------------
    try {
      await c.query("create temp table _check_schreibtest (x int)");
      await c.query("insert into _check_schreibtest values (1)");
      await c.query("drop table _check_schreibtest");
      gut("Schreibrechte vorhanden");
    } catch (err) {
      schlecht(`Keine Schreibrechte: ${err instanceof Error ? err.message : err}`);
    }

    // --- gen_random_uuid: 16 Spalten haengen daran -------------------------
    try {
      await c.query("select gen_random_uuid()");
      gut("gen_random_uuid() verfuegbar (16 Spalten brauchen es als Standardwert)");
    } catch {
      schlecht('gen_random_uuid() fehlt — auf dem Ziel "create extension pgcrypto" ausfuehren.');
    }

    // --- Ist das Schema schon da? ------------------------------------------
    const tabellen = Number(
      (await c.query(`select count(*)::int n from pg_tables where schemaname='public'`)).rows[0].n,
    );
    const zeilen = Number(
      (await c.query(`select coalesce(sum(n_live_tup),0)::int n from pg_stat_user_tables where schemaname='public'`)).rows[0].n,
    );
    if (tabellen === 0) {
      achtung(`Noch kein Schema — als naechstes: npm run db:migrate -- ${pfad}`);
    } else if (tabellen < ERWARTETE_TABELLEN) {
      achtung(`Nur ${tabellen} von ${ERWARTETE_TABELLEN} Tabellen — Migrationen unvollstaendig? npm run db:migrate -- ${pfad}`);
    } else {
      gut(`${tabellen} Tabellen vorhanden, ${zeilen} Zeilen`);
      if (zeilen > 0) {
        achtung("Die Datenbank ist NICHT leer. Der Umzug schreibt nur in leere Tabellen.");
      }
    }

    // --- Migrationsstand ----------------------------------------------------
    try {
      const n = Number((await c.query(`select count(*)::int n from drizzle.__drizzle_migrations`)).rows[0].n);
      gut(`${n} Migrationen angewendet`);
    } catch {
      if (tabellen > 0) achtung("Kein drizzle-Migrationsstand gefunden — Schema von Hand angelegt?");
    }

    // --- Zugriffsriegel gegen die Data API ---------------------------------
    // Auf Supabase ist "public" ueber PostgREST oeffentlich erreichbar. RLS
    // allein genuegt dort NICHT: TRUNCATE laeuft an der RLS-Pruefung vorbei,
    // solange anon/authenticated noch Tabellenrechte haben (Migration 0075).
    if (tabellen > 0) {
      const ohneRls = (
        await c.query(
          `select c.relname from pg_class c
            where c.relnamespace = 'public'::regnamespace
              and c.relkind in ('r','p') and not c.relrowsecurity order by 1`,
        )
      ).rows.map((r) => String(r.relname));
      if (ohneRls.length === 0) gut("RLS auf allen Tabellen in public aktiv");
      else schlecht(`Ohne RLS: ${ohneRls.join(", ")} — npm run db:migrate -- ${pfad}`);

      const offen = (
        await c.query(
          `select table_name, grantee, string_agg(distinct privilege_type, ',' order by privilege_type) rechte
             from information_schema.role_table_grants
            where table_schema = 'public' and grantee in ('anon','authenticated','PUBLIC')
            group by 1, 2 order by 2, 1`,
        )
      ).rows;
      if (offen.length === 0) {
        gut("anon/authenticated haben keinerlei Rechte auf public");
      } else {
        const mitTruncate = offen.filter((r) => String(r.rechte).includes("TRUNCATE")).length;
        schlecht(
          `${offen.length} Tabellenrechte fuer anon/authenticated offen` +
            (mitTruncate > 0 ? `, davon ${mitTruncate} mit TRUNCATE (RLS schuetzt davor NICHT)` : "") +
            ` — npm run db:migrate -- ${pfad}`,
        );
      }

      const defaults = (
        await c.query(
          `select pg_get_userbyid(defaclrole) fuer, defaclacl::text acl
             from pg_default_acl where defaclnamespace = 'public'::regnamespace`,
        )
      ).rows.filter((r) => /(^|,)(anon|authenticated)=/.test(String(r.acl)));
      if (defaults.length === 0) gut("Neue Tabellen in public geben anon/authenticated nichts");
      else
        achtung(
          `Default-Privilegien von ${defaults.map((r) => r.fuer).join(", ")} geben NEUEN Objekten ` +
            `wieder Rechte an anon/authenticated. Nach einem Supabase-Eingriff erneut migrieren.`,
        );
    }

  } finally {
    await c.end().catch(() => {});
  }

  console.log(`\n${ok} in Ordnung, ${warn} Hinweise, ${fehler} Fehler.`);
  process.exit(fehler > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("\nAbgebrochen:", err instanceof Error ? err.message : err);
  process.exit(1);
});
