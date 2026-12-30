/**
 * Woran wir eine schon ausgewertete Einheit wiedererkennen, wenn ihre Zeile weg
 * ist (R-153, 23.12.2026).
 *
 * ── DER ANLASS ──────────────────────────────────────────────────────────────
 * Ob es zu einer Einheit schon eine Rueckmeldung gab, stand bisher nur an ihrer
 * Zeile (activities.coach_note). Trennt ein Athlet eine Quelle, loeschen wir ihre
 * Einheiten; verbindet er sie neu, kommen sie als neue Zeilen ohne Notiz zurueck,
 * und der Coach wertete die Ausfahrt von gestern ein zweites Mal aus. Dasselbe,
 * wenn eine Quelle fuer dieselbe Einheit eine neue Kennung vergibt.
 *
 * ── DIE LOESUNG ─────────────────────────────────────────────────────────────
 * Beim Auswerten bleibt je Aufzeichnung ein Beleg in `sent_notifications`. Er
 * ueberlebt das Loeschen, und genau deshalb steht darin nichts Lesbares, sondern
 * ein Hash: Strava verlangt, dass nach dem Trennen keine Trainingsdaten bleiben.
 *
 * Mit Startzeit zaehlt der Start (auf wenige Minuten genau, wie bei den
 * Dubletten), ohne muessen Tag, Dauer, Distanz und Puls alle uebereinstimmen.
 * Traegt eine Zeile weder Startzeit noch Distanz noch Puls, gibt es keinen Beleg:
 * zwei Einheiten von 20 Minuten am selben Tag sind nicht dieselbe.
 */
import { createHash } from "node:crypto";

/** Unter dieser Art stehen die Belege in `sent_notifications`. */
export const BELEG_ART = "post-workout";

/** So weit duerfen zwei Starts auseinanderliegen (wie GLEICHER_START_SEKUNDEN in lib/analyticsShaping.ts). */
const START_TOLERANZ_MIN = 3;

export type BelegEinheit = {
  date: string;
  startedAt: string | null;
  durationMin: number;
  distanceKm: number;
  avgHr: number | null;
};

const TAG_UND_ZEIT = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/;

function hash(userId: string, inhalt: string): string {
  return createHash("sha256").update(`${userId}|${inhalt}`).digest("base64url").slice(0, 24);
}

/** Minuten seit 1970 in Ortszeit — nur zum Vergleichen, deshalb ohne Zeitzone. */
function startMinute(startedAt: string | null): number | null {
  const m = startedAt ? TAG_UND_ZEIT.exec(startedAt) : null;
  return m ? Date.parse(`${m[1]}T${m[2]}:${m[3]}:00Z`) / 60_000 : null;
}

/** Der Beleg ueber den Start. null: die Aufzeichnung traegt keine Startzeit. */
export function startBeleg(userId: string, a: Pick<BelegEinheit, "startedAt">): string | null {
  const start = startMinute(a.startedAt);
  return start == null ? null : hash(userId, `start|${start}`);
}

/** Der Beleg, der beim Auswerten geschrieben wird. null: diese Zeile ist nicht wiedererkennbar. */
export function belegSchluessel(userId: string, a: BelegEinheit): string | null {
  const ueberStart = startBeleg(userId, a);
  if (ueberStart) return ueberStart;
  if (!(a.distanceKm > 0) && !(a.avgHr != null && a.avgHr > 0)) return null;
  return hash(userId, `werte|${a.date}|${Math.round(a.durationMin)}|${a.distanceKm.toFixed(2)}|${a.avgHr ?? "-"}`);
}

/** Alle Belege, die zu dieser Einheit passen wuerden. */
export function passendeBelege(userId: string, a: BelegEinheit): string[] {
  const start = startMinute(a.startedAt);
  if (start == null) {
    const schluessel = belegSchluessel(userId, a);
    return schluessel ? [schluessel] : [];
  }
  const alle: string[] = [];
  for (let d = -START_TOLERANZ_MIN; d <= START_TOLERANZ_MIN; d++) alle.push(hash(userId, `start|${start + d}`));
  return alle;
}
