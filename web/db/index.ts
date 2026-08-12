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
    idleTimeoutMillis: 10_000,
    // Kommt gar keine Verbindung zustande, lieber schnell mit einem klaren
    // Fehler scheitern, als das Zeitbudget der Function zu verbrauchen.
    connectionTimeoutMillis: 10_000,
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
