/**
 * Sicherung der Produktions-Datenbank — und die Probe, ob sie sich
 * zurueckspielen laesst.
 *
 *   npm run db:sicherung                         Dump nach ~/AI-Coach-Sicherung/
 *   npm run db:sicherung -- --probe              dazu Restore in die lokale DB
 *                                                "aicoach_restore" und Zeilenvergleich
 *   npm run db:sicherung -- .env.production.local D:/Sicherungen --probe
 *
 * ── WARUM ES DAS BRAUCHT, OBWOHL SUPABASE SICHERT ──────────────────────────
 *
 * Supabase Pro legt taeglich eine Sicherung an (Wiederherstellung ueber das
 * Dashboard, ganzes Projekt, Stand des Vortags). Was das NICHT abdeckt:
 *   - den Moment VOR einer Migration oder einem Datenbank-Eingriff — dafuer
 *     braucht es einen Stand von JETZT, nicht von gestern;
 *   - den Beweis, dass eine Sicherung ueberhaupt zurueckspielbar ist. Eine
 *     Sicherung, die nie zurueckgespielt wurde, ist eine Vermutung. Die
 *     `--probe` macht daraus eine Messung: Dump, Restore in eine frische
 *     lokale Datenbank, Zeilen je Tabelle vergleichen.
 * Gemessen am 15.09.2026: 32 Tabellen, 205'890 Zeilen, 13 MB, Dump 13.5 s,
 * Restore 24.7 s, 0 Abweichungen.
 *
 * ── WAS DRIN IST UND WAS NICHT ──────────────────────────────────────────────
 *
 * Schemas `public` (alle Athletendaten) und `drizzle` (Migrationsstand).
 * NICHT drin: `auth` (die Supabase-Logins) — das Schema gehoert
 * supabase_auth_admin, und die Passwort-Hashes gehoeren nicht auf einen
 * Laptop. Bei einem Totalverlust kommen die Logins aus Supabases eigener
 * Sicherung; die Athletendaten aus dieser. Ein Konto ohne Login laesst sich
 * ueber "Passwort vergessen" wieder erreichen, weil users.email erhalten ist.
 *
 * ── DIE DATEI IST EIN GESUNDHEITSDATEN-EXPORT ───────────────────────────────
 *
 * Alles, was die App ueber jeden Athleten weiss, liegt darin im Klartext
 * (die Geraete-Tokens verschluesselt, alles andere nicht). Deshalb:
 *   - Vorgabe-Ordner ist ~/AI-Coach-Sicherung, ausserhalb des Repos und
 *     ausserhalb von OneDrive/Dokumente — nichts davon darf in eine
 *     Cloud-Synchronisation oder in git geraten;
 *   - alte Dumps loeschen, sobald sie nicht mehr gebraucht werden;
 *   - der Laptop selbst braucht Festplattenverschluesselung (BitLocker).
 *
 * Braucht pg_dump/pg_restore 17 (gleiche Hauptversion wie die Produktion):
 * PG_BIN=<Pfad zu bin>, sonst C:/Program Files/PostgreSQL/17/bin, sonst PATH.
 * Das Passwort geht ausschliesslich ueber PGPASSWORD an die Werkzeuge — nie
 * als Argument (Argumente stehen in der Prozessliste).
 */
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { Client } from "pg";

const args = process.argv.slice(2);
const probe = args.includes("--probe");
const rest = args.filter((a) => a !== "--probe");
const envDatei = rest[0] ?? ".env.production.local";
const ordner = rest[1] ?? join(homedir(), "AI-Coach-Sicherung");
const PROBE_DB = "aicoach_restore";

function ladeUrl(pfad: string): URL {
  if (!existsSync(pfad)) {
    console.error(`Datei nicht gefunden: ${pfad}`);
    process.exit(1);
  }
  const m = readFileSync(pfad, "utf8").match(/^\s*DATABASE_URL\s*=\s*(.+?)\s*$/m);
  if (!m) {
    console.error(`DATABASE_URL fehlt in ${pfad}`);
    process.exit(1);
  }
  return new URL(m[1].replace(/^["']|["']$/g, ""));
}

type Zugang = { host: string; port: string; user: string; pass: string; db: string; ssl: boolean };
function zugang(u: URL): Zugang {
  const lokal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname);
  return {
    host: u.hostname,
    // Supabases Transaction-Pooler (6543) ist fuer pg_dump ungeeignet: ein
    // Dump braucht EINE Sitzung mit einem Snapshot. Der Session-Pooler haengt
    // auf 5432 am selben Host.
    port: u.hostname.includes("pooler.supabase.com") ? "5432" : u.port || "5432",
    user: decodeURIComponent(u.username),
    pass: decodeURIComponent(u.password),
    db: u.pathname.slice(1) || "postgres",
    ssl: !lokal,
  };
}

function pgBin(werkzeug: "pg_dump" | "pg_restore"): string {
  const kandidaten = [process.env.PG_BIN, "C:/Program Files/PostgreSQL/17/bin"].filter(Boolean) as string[];
  for (const k of kandidaten) {
    const exe = join(k, process.platform === "win32" ? `${werkzeug}.exe` : werkzeug);
    if (existsSync(exe)) return exe;
  }
  return werkzeug; // aus dem PATH
}

function lauf(exe: string, argv: string[], z: Zugang): { status: number | null; stderr: string } {
  const r = spawnSync(exe, argv, {
    env: { ...process.env, PGPASSWORD: z.pass, ...(z.ssl ? { PGSSLMODE: "require" } : {}) },
    encoding: "utf8",
    windowsHide: true,
  });
  if (r.error) return { status: null, stderr: r.error.message };
  return { status: r.status, stderr: r.stderr ?? "" };
}

async function zaehle(z: Zugang, db: string): Promise<Record<string, number>> {
  const c = new Client({ host: z.host, port: Number(z.port), user: z.user, password: z.pass, database: db, ...(z.ssl ? { ssl: { rejectUnauthorized: false } } : {}) });
  await c.connect();
  try {
    const tabs = (await c.query("select tablename from pg_tables where schemaname='public' order by 1")).rows.map((r) => r.tablename as string);
    const out: Record<string, number> = {};
    for (const t of tabs) out[t] = Number((await c.query(`select count(*) from public."${t}"`)).rows[0].count);
    return out;
  } finally {
    await c.end();
  }
}

async function main() {
  const quelle = zugang(ladeUrl(envDatei));
  mkdirSync(ordner, { recursive: true });
  const stempel = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const datei = join(ordner, `aicoach-${stempel}.dump`);

  console.log(`Sicherung von ${quelle.host}:${quelle.port}/${quelle.db} (aus ${envDatei})`);
  const t0 = Date.now();
  const d = lauf(pgBin("pg_dump"), [
    "-h", quelle.host, "-p", quelle.port, "-U", quelle.user, "-d", quelle.db,
    "-n", "public", "-n", "drizzle",
    "--no-owner", "--no-privileges",
    "-Fc", "-f", datei,
  ], quelle);
  if (d.status !== 0) {
    console.error(`pg_dump fehlgeschlagen (${d.status}):\n${d.stderr}`);
    process.exit(1);
  }
  console.log(`  ok: ${datei} (${(statSync(datei).size / 1024 / 1024).toFixed(1)} MB, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);

  if (!probe) {
    console.log("Fertig. Restore-Probe: npm run db:sicherung -- --probe");
    return;
  }

  // ── PROBE: in eine frische lokale Datenbank zurueckspielen ────────────────
  const lokal = zugang(ladeUrl(".env.local"));
  if (lokal.ssl) {
    console.error("Die Probe spielt NUR in eine lokale Datenbank zurueck (.env.local zeigt nicht auf localhost).");
    process.exit(1);
  }
  console.log(`Probe: Restore in lokale Datenbank "${PROBE_DB}"`);
  const admin = new Client({ host: lokal.host, port: Number(lokal.port), user: lokal.user, password: lokal.pass, database: "postgres" });
  await admin.connect();
  await admin.query(`drop database if exists ${PROBE_DB} with (force)`);
  await admin.query(`create database ${PROBE_DB}`);
  await admin.end();
  const ziel = new Client({ host: lokal.host, port: Number(lokal.port), user: lokal.user, password: lokal.pass, database: PROBE_DB });
  await ziel.connect();
  await ziel.query("create extension if not exists pgcrypto");
  await ziel.query('create extension if not exists "uuid-ossp"');
  await ziel.end();

  const t1 = Date.now();
  const r = lauf(pgBin("pg_restore"), [
    "-h", lokal.host, "-p", lokal.port, "-U", lokal.user, "-d", PROBE_DB,
    "--no-owner", "--no-privileges", "-j", "4", datei,
  ], lokal);
  // pg_restore meldet "Schema public existiert bereits" als Fehler und zaehlt
  // ihn — das ist der einzige erwartete; alles andere ist echt.
  const echt = r.stderr.split("\n").filter((z) => z.trim() && !/existiert bereits|already exists|ignorierte Fehler|errors ignored/.test(z));
  console.log(`  pg_restore exit ${r.status}, ${((Date.now() - t1) / 1000).toFixed(1)} s${echt.length ? "\n  " + echt.slice(0, 10).join("\n  ") : ""}`);

  const [zp, zl] = await Promise.all([zaehle(quelle, quelle.db), zaehle(lokal, PROBE_DB)]);
  let abweichungen = 0;
  let zeilen = 0;
  for (const t of Object.keys(zp)) {
    zeilen += zp[t];
    if (zp[t] !== zl[t]) {
      abweichungen++;
      console.log(`  !! ${t}: Produktion ${zp[t]}, Restore ${zl[t] ?? "FEHLT"}`);
    }
  }
  console.log(`Ergebnis: ${Object.keys(zp).length} Tabellen, ${zeilen} Zeilen, ${abweichungen} Abweichungen, ${((Date.now() - t0) / 1000).toFixed(1)} s gesamt`);
  if (abweichungen > 0) process.exit(2);
}

main().catch((err) => {
  console.error("Sicherung fehlgeschlagen:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
