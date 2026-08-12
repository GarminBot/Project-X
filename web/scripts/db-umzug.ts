/**
 * Kopiert alle Daten von einer Postgres-Datenbank in eine andere.
 *
 * WARUM NICHT pg_dump: die Quelle laeuft auf Postgres 18, Supabase auf 15/17.
 * Ein Dump abwaerts ist von PostgreSQL nicht unterstuetzt und kann an
 * Kleinigkeiten scheitern, die erst beim Einspielen auffallen. Dieses Projekt
 * braucht ihn auch gar nicht: das Schema entsteht vollstaendig aus den
 * Migrationen (db/migrations), und die Datenmenge ist mit rund 1'400 Zeilen
 * winzig. Also: Schema per `npm run db:migrate` auf dem Ziel bauen, danach
 * hier NUR die Daten kopieren.
 *
 * Ablauf:
 *   1. npm run db:migrate -- .env.supabase     (Schema auf dem Ziel anlegen)
 *   2. npx tsx scripts/db-umzug.ts .env.production.local .env.supabase --pruefen
 *   3. npx tsx scripts/db-umzug.ts .env.production.local .env.supabase
 *
 * Ohne --schreiben passiert NICHTS am Ziel: der Lauf zeigt nur, was er tun
 * wuerde. Ein Umzug ist schwer rueckgaengig zu machen, deshalb ist die
 * Trockenuebung der Standard und das Schreiben die Ausnahme.
 */
import { Client, types } from "pg";
import { readFileSync } from "node:fs";

// ZEIT- UND DATUMSWERTE UNVERAENDERT DURCHREICHEN.
//
// Standardmaessig wandelt node-postgres sie in ein JavaScript-Date um, und das
// kostet auf zwei Arten: Date kennt nur Millisekunden (Postgres speichert
// Mikrosekunden — im Probelauf wurde aus ...285.022398 ein ...285.022), und
// eine reine DATE-Spalte bekommt beim Umweg ueber Date eine Zeitzone
// angehaengt, die bei ungluecklichem Versatz einen ganzen Tag verschiebt.
// Als Zeichenkette gelesen und geschrieben bleibt der Wert exakt der, der in
// der Quelle stand — Postgres parst ihn beim Einfuegen selbst.
const roh = (v: string) => v;
types.setTypeParser(types.builtins.TIMESTAMPTZ, roh);
types.setTypeParser(types.builtins.TIMESTAMP, roh);
types.setTypeParser(types.builtins.DATE, roh);

function ladeEnv(pfad: string): Record<string, string> {
  const werte: Record<string, string> = {};
  for (const zeile of readFileSync(pfad, "utf8").split(/\r?\n/)) {
    const m = zeile.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) werte[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return werte;
}

function verbindung(pfad: string): string {
  const url = ladeEnv(pfad).DATABASE_URL;
  if (!url) throw new Error(`${pfad} enthaelt keine DATABASE_URL.`);
  return url;
}

/** Nur der Host — Zugangsdaten gehoeren nie in die Ausgabe. */
function host(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "(unlesbare URL)";
  }
}

/**
 * Eine lokale Datenbank spricht in der Regel kein SSL, eine gehostete
 * verlangt es. Wird SSL pauschal gesetzt, scheitert der lokale Lauf mit
 * "The server does not support SSL connections" — und genau lokal will man
 * den Umzug vorher ueben.
 *
 * `rejectUnauthorized: false` fuer gehostete Ziele ist bewusst: node-postgres
 * behandelt `sslmode=require` inzwischen wie `verify-full`, und sowohl Neon
 * als auch Supabase liefern Zertifikate, die dabei je nach Zwischenzertifikat
 * abgelehnt werden. Die Verbindung ist verschluesselt; geprueft wird die
 * Gegenstelle nicht. Fuer einen einmaligen, von Hand angestossenen Umzug ist
 * das vertretbar — in der App selbst steht diese Lockerung NICHT.
 */
function verbinde(url: string): Client {
  const lokal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(url).hostname);
  return new Client({ connectionString: url, ...(lokal ? {} : { ssl: { rejectUnauthorized: false } }) });
}

/**
 * Tabellen in der Reihenfolge, in der sie befuellt werden duerfen.
 *
 * Fremdschluessel abzuschalten waere kuerzer, braucht auf Supabase aber
 * Rechte, die der normale Datenbank-Benutzer nicht sicher hat. Die Reihenfolge
 * aus den echten Constraints abzuleiten funktioniert immer und deckt
 * nebenbei auf, wenn eine Tabelle vergessen wurde.
 */
async function reihenfolge(c: Client): Promise<string[]> {
  const tabellen = (
    await c.query<{ t: string }>(
      `select tablename t from pg_tables where schemaname = 'public' order by tablename`,
    )
  ).rows.map((r) => r.t);

  const abhaengig = new Map<string, Set<string>>(tabellen.map((t) => [t, new Set()]));
  const fks = await c.query<{ kind: string; eltern: string }>(`
    select c.conrelid::regclass::text kind, c.confrelid::regclass::text eltern
    from pg_constraint c
    join pg_class k on k.oid = c.conrelid
    join pg_namespace n on n.oid = k.relnamespace
    where c.contype = 'f' and n.nspname = 'public'`);
  for (const { kind, eltern } of fks.rows) {
    // Selbstbezuege (eine Zeile zeigt auf eine andere derselben Tabelle)
    // erzeugen keine Reihenfolge zwischen TABELLEN.
    if (kind === eltern) continue;
    abhaengig.get(kind)?.add(eltern);
  }

  const sortiert: string[] = [];
  const offen = new Set(tabellen);
  while (offen.size > 0) {
    const bereit = [...offen].filter((t) => [...(abhaengig.get(t) ?? [])].every((e) => !offen.has(e)));
    if (bereit.length === 0) {
      throw new Error(`Zyklische Fremdschluessel zwischen: ${[...offen].join(", ")} — bitte von Hand kopieren.`);
    }
    for (const t of bereit.sort()) {
      sortiert.push(t);
      offen.delete(t);
    }
  }
  return sortiert;
}

type Spalte = { name: string; json: boolean };

async function spalten(c: Client, tabelle: string): Promise<Spalte[]> {
  const rows = (
    await c.query<{ c: string; t: string }>(
      `select column_name c, data_type t from information_schema.columns
       where table_schema = 'public' and table_name = $1
         and is_generated = 'NEVER'
       order by ordinal_position`,
      [tabelle],
    )
  ).rows;
  return rows.map((r) => ({ name: r.c, json: r.t === "json" || r.t === "jsonb" }));
}

/**
 * Ein Wert, so wie ihn die Zielspalte braucht.
 *
 * DER FALLSTRICK, an dem der erste Probelauf gescheitert ist: node-postgres
 * liest eine jsonb-Spalte als fertiges JavaScript-Objekt zurueck. Steckt darin
 * ein ARRAY (bei uns z.B. watch_orphans, macro_outlook, secondary_sports),
 * macht der Treiber beim Zurueckschreiben daraus ein Postgres-ARRAY-Literal
 * ({"a","b"}) statt JSON ([\"a\",\"b\"]) — Postgres lehnt das mit
 * "ungueltige Eingabesyntax fuer Typ json" ab. Objekte gehen zufaellig durch,
 * Arrays nicht; ohne den Probelauf waere das erst am echten Ziel aufgefallen.
 */
function fuerSpalte(wert: unknown, spalte: Spalte): unknown {
  if (!spalte.json || wert === null || wert === undefined) return wert;
  return JSON.stringify(wert);
}

async function main() {
  const [vonPfad, nachPfad, ...flags] = process.argv.slice(2);
  if (!vonPfad || !nachPfad) {
    console.error("Aufruf: npx tsx scripts/db-umzug.ts <quelle.env> <ziel.env> [--schreiben]");
    process.exit(1);
  }
  const schreiben = flags.includes("--schreiben");

  const quelleUrl = verbindung(vonPfad);
  const zielUrl = verbindung(nachPfad);
  if (quelleUrl === zielUrl) throw new Error("Quelle und Ziel sind dieselbe Datenbank.");

  const quelle = verbinde(quelleUrl);
  const ziel = verbinde(zielUrl);
  await quelle.connect();
  await ziel.connect();

  console.log(`Quelle: ${host(quelleUrl)}`);
  console.log(`Ziel:   ${host(zielUrl)}`);
  console.log(schreiben ? "Modus:  SCHREIBEN\n" : "Modus:  Trockenuebung (nichts wird geschrieben)\n");

  try {
    // Das Ziel bestimmt die Reihenfolge: dort muss das Schema stehen, und ein
    // Unterschied zur Quelle faellt sofort auf.
    const tabellen = await reihenfolge(ziel);
    const quellTabellen = new Set(
      (await quelle.query<{ t: string }>(`select tablename t from pg_tables where schemaname='public'`)).rows.map((r) => r.t),
    );

    const fehlend = tabellen.filter((t) => !quellTabellen.has(t));
    if (fehlend.length > 0) console.log(`Nur im Ziel (bleiben leer): ${fehlend.join(", ")}\n`);
    const ueberzaehlig = [...quellTabellen].filter((t) => !tabellen.includes(t));
    if (ueberzaehlig.length > 0) {
      console.log(`WARNUNG — nur in der Quelle, wird NICHT kopiert: ${ueberzaehlig.join(", ")}`);
      console.log("  (fehlt eine Migration auf dem Ziel? Erst db:migrate laufen lassen.)\n");
    }

    let gesamt = 0;
    for (const tabelle of tabellen) {
      if (!quellTabellen.has(tabelle)) continue;

      // Nur Spalten nehmen, die es in BEIDEN gibt: so laeuft der Umzug auch,
      // wenn das Ziel eine Migration mehr kennt als die Quelle.
      const zielSpalten = await spalten(ziel, tabelle);
      const quellSpalten = new Set((await spalten(quelle, tabelle)).map((s) => s.name));
      const gemeinsam = zielSpalten.filter((s) => quellSpalten.has(s.name));
      const nurZiel = zielSpalten.filter((s) => !quellSpalten.has(s.name)).map((s) => s.name);
      if (gemeinsam.length === 0) {
        console.log(`${tabelle}: keine gemeinsamen Spalten — uebersprungen.`);
        continue;
      }

      const liste = gemeinsam.map((s) => `"${s.name}"`).join(", ");
      const daten = await quelle.query(`select ${liste} from public."${tabelle}"`);
      if (daten.rows.length === 0) {
        console.log(`${tabelle.padEnd(24)} leer`);
        continue;
      }

      const vorher = Number((await ziel.query(`select count(*)::int n from public."${tabelle}"`)).rows[0].n);
      if (vorher > 0 && schreiben) {
        throw new Error(
          `${tabelle} enthaelt im Ziel bereits ${vorher} Zeilen. Der Umzug schreibt nur in eine LEERE Tabelle — ` +
            `sonst entstuenden Duplikate oder Konflikte. Ziel zuruecksetzen und erneut migrieren.`,
        );
      }

      if (schreiben) {
        // Ein INSERT pro Tabelle, in Bloecken: bei dieser Datenmenge schnell
        // genug und deutlich einfacher als COPY ueber einen Stream.
        const BLOCK = 200;
        for (let i = 0; i < daten.rows.length; i += BLOCK) {
          const block = daten.rows.slice(i, i + BLOCK);
          const werte: unknown[] = [];
          const platzhalter = block
            .map((zeile) => {
              const p = gemeinsam.map((s) => {
                werte.push(fuerSpalte((zeile as Record<string, unknown>)[s.name], s));
                return `$${werte.length}`;
              });
              return `(${p.join(", ")})`;
            })
            .join(", ");
          await ziel.query(`insert into public."${tabelle}" (${liste}) values ${platzhalter}`, werte);
        }
      }

      gesamt += daten.rows.length;
      const zusatz = nurZiel.length > 0 ? `  (Standardwert im Ziel: ${nurZiel.join(", ")})` : "";
      console.log(`${tabelle.padEnd(24)} ${String(daten.rows.length).padStart(5)} Zeilen${schreiben ? " kopiert" : ""}${zusatz}`);
    }

    console.log(`\n${gesamt} Zeilen ${schreiben ? "kopiert" : "waeren zu kopieren"}.`);

    if (schreiben) {
      console.log("\nGegenprobe:");
      let abweichung = 0;
      for (const tabelle of tabellen) {
        if (!quellTabellen.has(tabelle)) continue;
        const a = Number((await quelle.query(`select count(*)::int n from public."${tabelle}"`)).rows[0].n);
        const b = Number((await ziel.query(`select count(*)::int n from public."${tabelle}"`)).rows[0].n);
        if (a !== b) {
          console.log(`  ABWEICHUNG ${tabelle}: Quelle ${a}, Ziel ${b}`);
          abweichung++;
        }
      }
      console.log(abweichung === 0 ? "  Alle Tabellen stimmen ueberein." : `  ${abweichung} Tabelle(n) weichen ab.`);
      process.exitCode = abweichung === 0 ? 0 : 1;
    }
  } finally {
    await quelle.end().catch(() => {});
    await ziel.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error("\nFehlgeschlagen:", err instanceof Error ? err.message : err);
  process.exit(1);
});
