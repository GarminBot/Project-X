// Ueber welchen Weg ist ein Konto mit Garmin verbunden?
//
// Es gibt zwei, und beide stehen in DERSELBEN Zeile (connections, provider
// "garmin"), weil sie dieselben Daten liefern und ein Athlet nie beide zugleich
// haben soll:
//
//   passwort   der alte Weg (lib/garminConnect.ts): Login mit Benutzername und
//              Passwort, in access_token_enc liegt ein JSON-Paket des SDK.
//   offiziell  das Garmin Connect Developer Program (lib/garmin.ts): OAuth,
//              Garmin schickt die Daten per Push, Trainings gehen ueber die
//              Training API auf die Uhr. external_id ist Garmins Nutzer-ID.
//
// ── WARUM EINE MARKE UND KEIN RATEN ────────────────────────────────────────
// Am Token laesst sich der Weg nicht sicher ablesen. Verwechselt man ihn, geht
// es in beide Richtungen schief: das SDK ruft bei einem Token, das es nicht
// versteht, storage.clear() und loescht damit die offizielle Verbindung.
// Deshalb steht der Weg in connections.meta.weg, gesetzt allein beim
// offiziellen Verbinden (lib/garminOffiziell.ts). Ohne die Marke gilt
// "passwort": so sind alle Zeilen, die es vor dem 22.12.2026 gab.
//
// Bewusst OHNE Importe: die Frage stellen Seiten, Sync und Tests.

export type GarminWeg = "offiziell" | "passwort";

type MitMeta = { meta?: unknown } | null | undefined;

export function garminWeg(conn: MitMeta): GarminWeg {
  const meta = conn?.meta as { weg?: unknown } | null | undefined;
  return meta?.weg === "offiziell" ? "offiziell" : "passwort";
}

/** Laeuft diese Garmin-Verbindung ueber das Developer Program? */
export function istOffiziell(conn: MitMeta): boolean {
  return garminWeg(conn) === "offiziell";
}

/**
 * Zusatz in getVerbundeneApps (lib/repo.ts), neben "garmin": laeuft dieses Konto
 * noch ueber das Passwort oder schon offiziell? Der Coach braucht das, solange
 * die Umstellung laeuft. Am 28.12.2026 schrieb ein Athlet «Gemacht», die
 * Umstellung war gescheitert, und der Coach bestaetigte sie, weil er nur wusste,
 * DASS Garmin verbunden ist. Hat Garmin den Zugang beendet, steht keines da.
 */
export const GARMIN_PER_PASSWORT = "garmin-passwort";
export const GARMIN_UMGESTELLT = "garmin-umgestellt";

export function garminZusatz(meta: Record<string, unknown> | null | undefined): string | null {
  if (!istOffiziell({ meta })) return GARMIN_PER_PASSWORT;
  return meta?.garminBeendetAm ? null : GARMIN_UMGESTELLT;
}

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

/** Bietet die App «Strecke auf die Uhr» an (lib/garminStrecke.ts)? Der Passwort-Weg kann es nicht. */
export function streckenMoeglich(conn: MitMeta): boolean {
  return istOffiziell(conn) && !garminRechtFehlt(conn, "COURSE_IMPORT");
}
