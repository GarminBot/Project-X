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
import { GARMIN, quelleDerEinheit } from "@/lib/garminNennung";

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
  // Seine Bewertung (lib/bewertung.ts): Note, Text, Zustimmung, Freigabe.
  "bewertungen",
  "calendar_events",
  "calendars",
  "coach_messages",
  "connections",
  "deleted_activities",
  // Die Wochen-Ernaehrungsplaene (lib/essplan.ts) — seine Plaene, samt
  // gerechneter Grundlage.
  "ernaehrungsplaene",
  "garmin_metrics",
  // Was Garmin geschickt hat und noch nicht verarbeitet ist — meist leer, der
  // Inhalt steht Minuten spaeter in activities und health_metrics.
  "garmin_push_eingang",
  "health_metrics",
  // Der HealthKit-Tresor der iOS-Sync-App (AUFTRAG-IOS-SYNC-APP.md): Rohwerte,
  // Stundenwerte, Sync-Zustand — alles je Athlet, alles gehoert ihm.
  "healthkit_samples",
  "healthkit_series",
  "healthkit_sync_state",
  "link_codes",
  // Marketing-Zentrale (AUFTRAG-MARKETING-AGENTUR.md): woher das Konto kam
  // (Kampagne, Klick-Kennung, seine Antwort, die Einwilligung) und welche
  // Rueckmeldungen an Google/Meta vorgemerkt oder gesendet sind. Seine
  // Zahlungen stehen unter zahler_id und gehen ueber KontoExport.zahlungen.
  "marketing_herkunft",
  "marketing_rueckmeldungen",
  // MCP (lib/mcp/): welche KI-Apps er verbunden hat, mit welchen Rechten und
  // wann zuletzt, dazu sein MCP-Abo und die Probezeit. Die Tokens selbst
  // (mcp_tokens) haengen an der Verbindung, nicht am Konto, und sind ohnehin
  // nur Hashes. Offene Codes gehen mit, ihr Hash nicht (GEHEIM).
  "mcp_codes",
  "mcp_konten",
  "mcp_verbindungen",
  "meals",
  "memory_entries",
  // Messreihen ausserhalb von health_metrics (Magermasse, Umfang), lib/messreihen.ts.
  "messwerte",
  // Wann der Athlet fuer Trainingspartner Zeit haette (AUFTRAG-TRAININGSPARTNER.md).
  // partnerschaft_id zeigt auf die Freundschafts-Zeile, nicht auf eine Person.
  "partner_verfuegbarkeit",
  "password_reset_tokens",
  // Was sich am Plan geaendert hat, von wem und warum (lib/planProtokoll.ts).
  "plan_aenderungen",
  "planned_workouts",
  "races",
  // Runclubs: Mitgliedschaft, Teilnahme, eigene Absagen — alles seine Angaben.
  "runclub_absagen",
  "runclub_mitglieder",
  "runclub_teilnahmen",
  "scheduled_messages",
  "sent_notifications",
  "tagesbloecke",
  // Uebungsvideos (lib/uebungVideoWahl.ts): was er abgespielt, gesperrt und
  // gewaehlt hat. Die Videos selbst (uebung_videos) haben keinen
  // Personenbezug und gehoeren keinem Athleten.
  "uebung_video_urteile",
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
  // Der Autorisierungscode des MCP (lib/mcp/oauth.ts) — zehn Minuten gueltig,
  // aber ein Zugangsmittel wie die Tokens.
  "code_hash",
]);

/** Dasselbe, aber nur in dieser einen Tabelle. */
const GEHEIM_JE_TABELLE: Record<string, readonly string[]> = {
  // Der Inhalt traegt den Abrufschluessel fuer Garmins Datei, die Datei selbst
  // ist binaer. Beides steht nach der Verarbeitung lesbar in activities.
  garmin_push_eingang: ["inhalt", "datei"],
};
const istGeheim = (tabelle: string, spalte: string): boolean => GEHEIM.has(spalte) || (GEHEIM_JE_TABELLE[tabelle] ?? []).includes(spalte);

/**
 * Die Quelle als eigenes Feld in jeder Zeile mit Messwerten, beim Geraet genannt
 * (lib/garminNennung.ts).
 *
 * Der Export verlaesst die App: wer eine Zeile herauskopiert, soll die Quelle mit
 * in der Hand haben. In activities laege das Geraet sonst tief in garmin_detail,
 * und garmin_metrics sagt es nur im Tabellennamen.
 */
const QUELLE_JE_ZEILE: Record<string, (zeile: Record<string, unknown>) => string> = {
  activities: (z) => quelleDerEinheit({ source: String(z.source), garminDetail: z.garmin_detail }),
  health_metrics: (z) => String(z.source),
  garmin_metrics: () => GARMIN,
};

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
  /**
   * Trainingspartner — wie die Empfehlungen NICHT ueber EXPORT_TABELLEN.
   *
   * `trainingspartner` hat zwei Rollen (a_id, b_id) statt einer user_id, und
   * `partner_verabredungen` hat GAR KEINEN direkten users-Verweis, nur die
   * Freundschaft. In jeder Zeile steht eine zweite Person. Exportiert wird
   * die eigene Seite vollstaendig, der Freund als laufende Nummer — dieselbe
   * Grenze wie bei den Empfehlungen (Art. 15 Abs. 4 DSGVO).
   */
  trainingspartner: {
    /** Je Freundschaft: seit wann, wer eingeladen hat (ich/er), ob beendet. */
    freunde: unknown[];
    /** Alle Verabredungen dieser Freundschaften — Termindaten, Freund als Nummer. */
    verabredungen: unknown[];
  };
  /**
   * Seine Zahlungen in der Marketing-Bilanz — NICHT ueber EXPORT_TABELLEN,
   * weil die Spalte zahler_id heisst und nicht user_id: die Zeile bleibt bei
   * einer Kontoloeschung als Buchfuehrung stehen (ohne Person). Solange das
   * Konto besteht, sind es seine Angaben.
   */
  zahlungen: unknown[];
  /** Was absichtlich fehlt — damit niemand es fuer einen Fehler haelt. */
  ausgelassen: string[];
};

/** Spaltenliste einer Tabelle, ohne die geheimen. */
async function sichtbareSpalten(tabelle: string): Promise<string[]> {
  const rows = await db.execute<{ column_name: string }>(sql`
    select column_name from information_schema.columns
    where table_schema = 'public' and table_name = ${tabelle}
    order by ordinal_position`);
  return rows.rows.map((r) => r.column_name).filter((c) => !istGeheim(tabelle, c));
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
    const quelle = QUELLE_JE_ZEILE[t];
    tabellen[t] = quelle ? rows.rows.map((z) => ({ quelle: quelle(z), ...z })) : rows.rows;
    const versteckt = (await db.execute<{ column_name: string }>(sql`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = ${t}`)).rows
      .map((r) => r.column_name)
      .filter((c) => istGeheim(t, c));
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

  // ── TRAININGSPARTNER, JE ROLLE ────────────────────────────────────────────
  //
  // Der Freund wird durch eine laufende Nummer ersetzt (dieselbe Nummer in
  // beiden Listen, damit sich Verabredung und Freundschaft zuordnen lassen);
  // "von mir" statt einer id fuer eingeladen_von, erstellt_von, status_von.
  const freunde = await db.execute(sql`
    select
      row_number() over (order by seit) as nummer,
      id as partnerschaft_id, seit, (eingeladen_von = ${userId}) as von_mir_eingeladen, beendet_am,
      case when beendet_am is null then null else (beendet_von = ${userId}) end as von_mir_beendet
    from trainingspartner where a_id = ${userId} or b_id = ${userId} order by seit`);
  const verabredungen = await db.execute(sql`
    select
      f.nummer as freund_nummer,
      v.datum, v.weekdays, (v.regel_id is not null) as ausnahme, v.start_time, v.dauer_min, v.typ, v.status,
      (v.erstellt_von = ${userId}) as von_mir_erstellt,
      case when v.status_von is null then null else (v.status_von = ${userId}) end as status_von_mir,
      v.created_at
    from partner_verabredungen v
    join (
      select id, row_number() over (order by seit) as nummer
      from trainingspartner where a_id = ${userId} or b_id = ${userId}
    ) f on f.id = v.partnerschaft_id
    order by v.created_at`);
  ausgelassen.push(
    "trainingspartner.a_id / trainingspartner.b_id / eingeladen_von / beendet_von (die jeweils ANDERE Person — nur als laufende Nummer)",
    "partner_verabredungen.erstellt_von / status_von (die andere Person — nur als \"von mir\" ja/nein)",
  );

  // ── ZAHLUNGEN IN DER MARKETING-BILANZ ─────────────────────────────────────
  const zahlungen = await db.execute(sql`
    select id, kanal, kampagne, registriert_am, art, plan, betrag_rappen, waehrung, bezahlt_am
    from marketing_zahlungen where zahler_id = ${userId} order by bezahlt_am`);

  const konto = await db.execute<Record<string, unknown>>(sql`
    select id, email, name, created_at from users where id = ${userId}`);

  return {
    exportiertAm: new Date().toISOString(),
    hinweis:
      "Alle Daten dieses Kontos. Woher Trainings und Gesundheitswerte stammen, steht in jeder Zeile unter «quelle», bei Garmin mit Gerät, wo es bekannt ist. Zugangs-Tokens sind bewusst NICHT enthalten (einen Passwort-Hash gibt es seit Migration 0089 nicht mehr) — " +
      "sie sind ohne den Server-Schlüssel wertlos und gehören nicht in eine Datei, die weitergereicht wird. " +
      "Beim Empfehlungsprogramm fehlt bewusst die jeweils andere Person: wer wen geworben hat, sieht nur der Betreiber. " +
      "Bei Trainingspartnern steht der Freund nur als laufende Nummer — seine Daten sind seine.",
    konto: konto.rows[0] ?? null,
    tabellen,
    empfehlungen: { alsWerber: alsWerber.rows, alsGeworbener: alsGeworbener.rows },
    trainingspartner: {
      freunde: freunde.rows.map((r) => ({ ...r, partnerschaft_id: undefined })),
      verabredungen: verabredungen.rows,
    },
    zahlungen: zahlungen.rows,
    ausgelassen: [...new Set(ausgelassen)].sort(),
  };
}
