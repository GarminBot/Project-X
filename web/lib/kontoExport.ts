// Alle eigenen Daten als JSON — bevor man sie loescht.
//
// ── WARUM ──────────────────────────────────────────────────────────────────
//
// Der Loeschknopf auf /profil ist unwiderruflich (lib/actions.ts
// loescheEigenesKontoAction -> deleteUserCompletely, alles per Kaskade weg).
// Bis hierher gab es KEINEN Weg, vorher etwas zu sichern — und das trifft im
// schlechtesten Moment: wer loeschen will, hat sich meist schon entschieden
// und merkt erst danach, dass Jahre an Trainingshistorie mit weg sind.
//
// Was NICHT nachholbar ist, wenn es einmal weg ist: der Erst-Sync holt nur 90
// Tage, Garmins Tages-Schnappschuesse gibt es nur fuer HEUTE, und alles von
// Hand Erfasste (RPE, Empfinden, manuelle Einheiten, Gedaechtnis-Eintraege)
// existiert nirgends sonst.
//
// ── WARUM EINE AUSDRUECKLICHE LISTE ────────────────────────────────────────
//
// Das Umzugsskript (scripts/db-umzug.ts) findet seine Tabellen zur Laufzeit
// ueber pg_tables. Fuer einen Export ist das falsch herum: eine neue Tabelle
// waere automatisch dabei, auch wenn sie Daten anderer Athleten enthaelt.
// Hier steht deshalb, WAS exportiert wird — und ein Test haelt die Liste
// gegen die Datenbank, damit eine neue user_id-Tabelle nicht stillschweigend
// fehlt.

import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Jede Tabelle mit einer user_id-Spalte.
 *
 * Bewusst inklusive der technischen (api_usage, sent_notifications,
 * link_codes): es sind seine Daten, und beim Loeschen verschwinden sie
 * ebenfalls. Was hier fehlt, fehlt im Export.
 */
export const EXPORT_TABELLEN = [
  "activities",
  "api_usage",
  "athlete_profiles",
  "calendar_events",
  "calendars",
  "coach_messages",
  "connections",
  "deleted_activities",
  "garmin_metrics",
  "health_metrics",
  // Der HealthKit-Tresor der iOS-Sync-App (AUFTRAG-IOS-SYNC-APP.md): Rohwerte,
  // Stundenwerte, Sync-Zustand — alles je Athlet, alles gehoert ihm.
  "healthkit_samples",
  "healthkit_series",
  "healthkit_sync_state",
  "link_codes",
  "meals",
  "memory_entries",
  "password_reset_tokens",
  "planned_workouts",
  "races",
  "scheduled_messages",
  "sent_notifications",
  "tagesbloecke",
  "user_model_settings",
  // Welche geplante Einheit auf welchem Geraet liegt, samt der Kennung, unter
  // der sie dort steht. Gehoert dem Athleten wie der Plan selbst.
  "watch_ziele",
] as const;

/**
 * Spalten, die NICHT mitgehen.
 *
 * Verschluesselte Zugangs-Tokens (Strava, Garmin, WHOOP, Oura, Polar, Suunto)
 * und Token-Hashes — der alte Passwort-Hash ist seit Migration 0089 keine
 * Spalte mehr. Sie sind ohne den Server-Schluessel wertlos, aber ein
 * Export landet in einem Download-Ordner, geht per Mail weiter und liegt in
 * Sicherungen — Zugangsmittel gehoeren da nicht hinein. Wer die Verbindung
 * behalten will, verbindet neu; das ist ein Klick.
 */
const GEHEIM = new Set([
  "access_token_enc",
  "refresh_token_enc",
  "token_hash",
]);

export type KontoExport = {
  exportiertAm: string;
  hinweis: string;
  konto: Record<string, unknown> | null;
  tabellen: Record<string, unknown[]>;
  /**
   * Das Empfehlungsprogramm — bewusst NICHT ueber EXPORT_TABELLEN.
   *
   * Die Tabelle hat keine user_id, sondern zwei ROLLEN (werber_id,
   * geworbener_id), und in jeder Zeile steht eine ZWEITE Person. Ein
   * Roh-Export wuerde die Verknuepfung offenlegen, die die
   * Datenschutzerklaerung ausdruecklich nur dem Betreiber zugesteht: "die
   * eingeladene Person erfaehrt nicht mehr, als dass die Einladung von dir
   * stammt". Art. 15 Abs. 4 DSGVO nennt genau das als Grenze der Auskunft.
   *
   * Deshalb je Rolle nur die eigene Seite. Was der Athlet trotzdem bekommt,
   * ist alles, was IHN betrifft: Status, Betrag, Zeitpunkte, der Code.
   */
  empfehlungen: {
    /** Empfehlungen, bei denen er geworben hat — ohne wen. */
    alsWerber: unknown[];
    /** Die eine Empfehlung, ueber die er selbst kam — ohne von wem. */
    alsGeworbener: unknown[];
  };
  /** Was absichtlich fehlt — damit niemand es fuer einen Fehler haelt. */
  ausgelassen: string[];
};

/** Spaltenliste einer Tabelle, ohne die geheimen. */
async function sichtbareSpalten(tabelle: string): Promise<string[]> {
  const rows = await db.execute<{ column_name: string }>(sql`
    select column_name from information_schema.columns
    where table_schema = 'public' and table_name = ${tabelle}
    order by ordinal_position`);
  return rows.rows.map((r) => r.column_name).filter((c) => !GEHEIM.has(c));
}

export async function baueKontoExport(userId: string): Promise<KontoExport> {
  const tabellen: Record<string, unknown[]> = {};
  const ausgelassen: string[] = [];

  for (const t of EXPORT_TABELLEN) {
    const spalten = await sichtbareSpalten(t);
    if (spalten.length === 0) continue;
    // Bezeichner koennen nicht parametrisiert werden — sie stammen aber
    // ausschliesslich aus EXPORT_TABELLEN bzw. aus
    // information_schema.columns, also nie aus einer Eingabe.
    //
    // Die userId dagegen SEHR WOHL: sie kommt zwar aus der Sitzung und ist
    // eine UUID, aber sie in den Text zu kleben waere die Gewohnheit, die
    // beim naechsten Aufrufer zum Loch wird. Sie bleibt ein Parameter.
    const liste = spalten.map((c) => `"${c}"`).join(", ");
    const rows = await db.execute(
      sql`select ${sql.raw(liste)} from ${sql.identifier(t)} where user_id = ${userId}`,
    );
    tabellen[t] = rows.rows;
    const versteckt = (await db.execute<{ column_name: string }>(sql`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = ${t}`)).rows
      .map((r) => r.column_name)
      .filter((c) => GEHEIM.has(c));
    for (const v of versteckt) ausgelassen.push(`${t}.${v}`);
  }

  // ── EMPFEHLUNGEN, JE ROLLE ────────────────────────────────────────────────
  //
  // Als WERBER: seine eigene Praemie mit Grund — die Gruende sind feste
  // Formulierungen aus dem Code ("Konto geloescht.", "Obergrenze ... erreicht")
  // und nennen niemanden. Die geworbene Person wird durch eine laufende Nummer
  // ersetzt, damit erkennbar bleibt, dass es mehrere waren, aber nicht wer.
  //
  // Als GEWORBENER: nur, DASS er ueber eine Einladung kam, mit Status und
  // Datum. Der Grund bleibt hier draussen — er beschreibt die Praemie des
  // Werbers, nicht seine eigene Sache.
  const alsWerber = await db.execute(sql`
    select
      row_number() over (order by created_at) as nummer,
      code, status, betrag_rappen, erste_zahlung_am, faellig_am, ausgeschuettet_am, grund, created_at
    from empfehlungen where werber_id = ${userId} order by created_at`);
  const alsGeworbener = await db.execute(sql`
    select code, status, erste_zahlung_am, created_at
    from empfehlungen where geworbener_id = ${userId} order by created_at`);
  // Benannt statt still: sonst haelt jemand die Luecke fuer einen Fehler.
  ausgelassen.push(
    "empfehlungen.werber_id / empfehlungen.geworbener_id (die jeweils ANDERE Person — siehe Datenschutzerklärung)",
    "empfehlungen.stripe_referenz (Betriebsbeleg der Gutschrift)",
  );

  const konto = await db.execute<Record<string, unknown>>(sql`
    select id, email, name, created_at from users where id = ${userId}`);

  return {
    exportiertAm: new Date().toISOString(),
    hinweis:
      "Alle Daten dieses Kontos. Zugangs-Tokens sind bewusst NICHT enthalten (einen Passwort-Hash gibt es seit Migration 0089 nicht mehr) — " +
      "sie sind ohne den Server-Schlüssel wertlos und gehören nicht in eine Datei, die weitergereicht wird. " +
      "Beim Empfehlungsprogramm fehlt bewusst die jeweils andere Person: wer wen geworben hat, sieht nur der Betreiber.",
    konto: konto.rows[0] ?? null,
    tabellen,
    empfehlungen: { alsWerber: alsWerber.rows, alsGeworbener: alsGeworbener.rows },
    ausgelassen: [...new Set(ausgelassen)].sort(),
  };
}
