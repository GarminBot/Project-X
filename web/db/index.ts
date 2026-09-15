import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// Ein Pool pro Prozess, über Next.js Hot-Reload hinweg wiederverwendet
// (sonst laufen bei jedem Speichern im Dev-Modus neue Verbindungen auf).
const globalForDb = globalThis as unknown as { pgPool?: Pool };

const url = process.env.DATABASE_URL ?? "";

/**
 * ZUM TRANSACTION-POOLER (Supabase/Supavisor Port 6543, PgBouncer):
 *
 * Dort gehört eine Verbindung dem Client nur für die Dauer EINER Transaktion.
 * Prepared Statements überleben das nicht, weil sie an der Session hängen —
 * die übliche Fehlerquelle beim Wechsel auf einen solchen Pooler.
 *
 * Wir sind davon nicht betroffen, und zwar nachweislich statt vermutet:
 * node-postgres bereitet nur BENANNTE Queries vor (pg/lib/query.js: "named
 * queries must always be prepared", `if (this.name)`), und Drizzles
 * node-postgres-Treiber vergibt keine Namen. Eine Abschalt-Option gibt es hier
 * folgerichtig auch nicht — die `prepare: false`-Einstellung, die man in
 * Anleitungen findet, gehört zu postgres-js und wäre hier wirkungslos.
 *
 * Was bleibt: kein `.prepare()` im Projektcode einführen, ohne diesen Absatz
 * zu lesen.
 */

/** Lokale Datenbanken sprechen kein SSL, gehostete verlangen es. */
const lokal = /(?:@|\/\/)(?:localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);

const pool =
  globalForDb.pgPool ??
  new Pool({
    connectionString: url,
    // Jede Vercel-Invocation hält ihren EIGENEN Pool. Der Standardwert 10
    // heisst also: 20 gleichzeitige Funktionsaufrufe könnten 200 Verbindungen
    // öffnen wollen. Ein gehosteter Pooler hat deutlich weniger (Supabase:
    // zweistellig), und ist er ausgeschöpft, scheitern Anfragen mit
    // "max client connections reached" — ausgerechnet unter Last. Drei
    // Verbindungen reichen einer einzelnen Invocation reichlich; lokal darf
    // es mehr sein, dort teilen sich alle Anfragen einen Prozess.
    max: lokal ? 10 : 3,
    // Verbindungen nicht ewig offen halten: eine Invocation, die fertig ist,
    // soll ihren Platz im Pooler freigeben statt ihn zu blockieren.
    // 30 s statt 10 s. Gemessen (05.09.2026): 4'712 Neuverbindungen am Tag
    // (pgbouncer.get_auth), und die TLS-Zertifikatkette des Poolers ist
    // 4'137 Byte — rund 0.6 GB Egress im Monat NUR fuer Handshakes. Ein
    // Cron-Tick dauert 20-40 s (Sync, proaktiver Lauf, Uhr-Push in eigener
    // Invocation); mit 10 s Leerlauf starb die Verbindung ZWISCHEN diesen
    // Phasen und wurde auf derselben warmen Instanz neu aufgebaut. 30 s
    // ueberbrueckt den Tick und gibt den Platz trotzdem lange vor dem
    // naechsten (10 Min) frei. Nachmessen: get_auth-Aufrufe je Stunde in
    // pg_stat_statements, vorher ~196.
    idleTimeoutMillis: 30_000,
    // Kommt gar keine Verbindung zustande, lieber schnell mit einem klaren
    // Fehler scheitern, als das Zeitbudget der Function zu verbrauchen.
    connectionTimeoutMillis: 10_000,
    // Dasselbe fuer eine EINZELNE Abfrage: ohne Frist haelt ein haengender
    // Pooler oder eine Sperre die Function bis zu Vercels Deckel fest — und
    // der harte Abbruch dort umgeht jedes catch, protokolliert nichts und
    // gibt die Reservierung nie frei (die Fehlerklasse aus Session 20).
    // Clientseitig (query_timeout), nicht statement_timeout: das waere ein
    // SET auf der Session und landet beim Transaction-Pooler auf irgendeinem
    // Backend. 30 s ist das Zehnfache der laengsten gemessenen Abfrage
    // (Verdichtung eines HealthKit-Batches, Export ueber 19 Tabellen).
    query_timeout: 30_000,
    ...(lokal ? {} : { ssl: { rejectUnauthorized: false } }),
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.pgPool = pool;
}

// Ein Verbindungsfehler auf einer LEERLAUFENDEN Verbindung (Pooler startet
// neu, Netz bricht weg) wird von pg als 'error' auf dem Pool gemeldet. Ohne
// Zuhörer beendet Node den Prozess mit einem unbehandelten Fehler — mitten in
// einer laufenden Anfrage. Loggen reicht: pg wirft die kaputte Verbindung
// selbst weg und stellt beim nächsten Zugriff eine neue her.
pool.on("error", (err) => {
  console.error("Postgres-Pool: Fehler auf einer leerlaufenden Verbindung:", err.message);
});

export const db = drizzle(pool, { schema });

// ── WELCHE VERBINDUNG NUTZT DIESE INSTANZ? ────────────────────────────────
//
// Die Frage entscheidet, wie viele gleichzeitige Invocations moeglich sind —
// und sie war bisher nur durch Nachsehen in Vercels Umgebungsvariablen zu
// beantworten. Der lokal hinterlegte Produktions-String muss NICHT derselbe
// sein wie der in Vercel, das Nachsehen fuehrte also regelmaessig zur
// falschen Antwort.
//
// Die Zahlen dahinter (Supabase, Compute Nano/Micro mit max_connections 60):
//   Transaction-Pooler (6543): ~200 gleichzeitige Client-Verbindungen.
//     Bei max 3 pro Invocation also rund 66 gleichzeitige Invocations.
//   Session-Pooler (5432): begrenzt durch die Pool Size, Vorgabe 15 — jede
//     Client-Verbindung haelt ihr Backend fuer die ganze Sitzung. Also rund
//     5 gleichzeitige Invocations.
//   Direktverbindung (db.<ref>.supabase.co): IPv6-only ohne den IPv4-Zusatz,
//     von Vercel damit praktisch nicht erreichbar.
//
// OHNE ZUGANGSDATEN: nur Host und Port, nie Benutzer oder Passwort. Diese
// Angabe wird auf /admin angezeigt.
export type DbVerbindung = {
  host: string;
  port: string;
  art: "transaction-pooler" | "session-pooler" | "direkt" | "lokal" | "unbekannt";
  /** Grobe Obergrenze gleichzeitiger Invocations bei 3 Verbindungen je Pool. */
  maxInvocations: number | null;
};

export function verbindungsArt(): DbVerbindung {
  try {
    const u = new URL(url);
    const host = u.hostname;
    const port = u.port || "5432";
    if (lokal) return { host, port, art: "lokal", maxInvocations: null };
    if (host.includes("pooler.supabase.com")) {
      return port === "6543"
        ? { host, port, art: "transaction-pooler", maxInvocations: 66 }
        : { host, port, art: "session-pooler", maxInvocations: 5 };
    }
    if (/^db\..*\.supabase\.co$/.test(host)) return { host, port, art: "direkt", maxInvocations: 19 };
    return { host, port, art: "unbekannt", maxInvocations: null };
  } catch {
    return { host: "(nicht lesbar)", port: "?", art: "unbekannt", maxInvocations: null };
  }
}
