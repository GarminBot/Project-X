// Traegt diese Garmin-Verbindung einen Zugang, der noch gilt?
//
// Verbunden wird ueber das Garmin Connect Developer Program (lib/garmin.ts):
// OAuth, Garmin schickt die Daten per Push, Trainings gehen ueber die Training
// API auf die Uhr. external_id ist Garmins Nutzer-ID.
//
// ── WARUM ES EINE MARKE GIBT ───────────────────────────────────────────────
// Bis Januar 2027 gab es daneben einen Login mit Benutzername und Passwort.
// Seine Zeilen (connections, provider "garmin") bleiben stehen, bis der Athlet
// neu verbindet: "getrennt" hiesse, seine Garmin-Daten zu loeschen
// (lib/verbindungTrennen.ts). Nur der Zugang darin taugt nichts mehr, und
// external_id ist dort eine E-Mail-Adresse. Unterschieden wird an
// connections.meta.weg, gesetzt allein beim Verbinden (lib/garminOffiziell.ts).
//
// Bewusst OHNE Importe: die Frage stellen Seiten, Sync und Tests.

type MitMeta = { meta?: unknown } | null | undefined;

/** Laeuft diese Garmin-Verbindung ueber das Developer Program? Sonst ist sie eine alte Zeile. */
export function istOffiziell(conn: MitMeta): boolean {
  return (conn?.meta as { weg?: unknown } | null | undefined)?.weg === "offiziell";
}

/**
 * Muss der Athlet Garmin neu verbinden? Entweder stammt die Zeile aus der Zeit
 * des Passwort-Logins, oder Garmin hat den Zugang beendet (lib/garminPush.ts).
 * An ihr haengen seine Daten, liefern tut sie nichts mehr: sie zaehlt nirgends
 * als «verbunden».
 */
export function garminNeuVerbinden(conn: { provider: string; meta?: unknown } | null | undefined): boolean {
  if (conn?.provider !== "garmin") return false;
  return !istOffiziell(conn) || Boolean((conn.meta as { garminBeendetAm?: unknown } | null | undefined)?.garminBeendetAm);
}

/** Was der Athlet (und der Coach) bei einer alten Zeile liest. */
export const GARMIN_NEU_VERBINDEN =
  "Die alte Garmin-Verbindung mit Passwort gilt nicht mehr. Bitte unter Verbindungen einmal neu verbinden, deine Daten bleiben.";

/** Die Freigaben, die der Athlet bei Garmin einzeln an- und ausschalten kann. */
export type GarminRecht =
  | "ACTIVITY_EXPORT"
  | "HEALTH_EXPORT"
  | "WORKOUT_IMPORT"
  | "COURSE_IMPORT"
  | "MCT_EXPORT"
  | "HISTORICAL_DATA_EXPORT";

/**
 * Die gemerkten Freigaben — null, solange wir sie nicht kennen. Unbekannt ist
 * nicht "verweigert": wer null wie eine leere Liste behandelt, sperrt einen
 * Athleten aus, nur weil eine Nachfrage bei Garmin gerade nicht ging.
 */
export function garminRechte(conn: MitMeta): GarminRecht[] | null {
  const r = (conn?.meta as { garminRechte?: unknown } | null | undefined)?.garminRechte;
  return Array.isArray(r) ? r.filter((x): x is GarminRecht => typeof x === "string") : null;
}

/** true NUR, wenn die Freigabe nachweislich fehlt. */
export function garminRechtFehlt(conn: MitMeta, recht: GarminRecht): boolean {
  const r = garminRechte(conn);
  return r != null && !r.includes(recht);
}

/**
 * Kennung der Eintraege, die Garmin in den Tresor der Sync-App legt
 * (healthkit_samples, heute nur eine Schwangerschaft). Am Praefix trennt sich,
 * was beim Trennen von Garmin und was beim Trennen von Apple Health geht.
 */
export const GARMIN_TRESOR_PRAEFIX = "garmin-";

/** Bietet die App «Strecke auf die Uhr» an (lib/garminStrecke.ts)? */
export function streckenMoeglich(conn: MitMeta): boolean {
  return istOffiziell(conn) && !garminRechtFehlt(conn, "COURSE_IMPORT");
}
