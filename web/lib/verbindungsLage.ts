/**
 * Ist eine Verbindung fertig — oder steht die Einrichtung noch aus?
 *
 * Bis zum 11.09.2026 entschied das auf /verbindungen allein die EXISTENZ einer
 * `connections`-Zeile: `byProvider.has(p.id)` hiess "oben bei den aktiven
 * Geraeten". Fuer vierzehn der fuenfzehn Anbieter stimmt das auch, denn ihre
 * Zeile entsteht erst NACH einem erfolgreichen Vorgang — nach dem
 * OAuth-Callback (Strava, Whoop, Oura, Polar, Suunto, Wahoo, Google-, Microsoft-
 * Kalender), nach einem geglueckten Login (Garmin, Zwift, MyWhoosh), nach einem
 * geprueften Schluessel (Intervals), nach einem gelesenen Kalender (ICS,
 * CalDAV) oder nach dem Einloesen des Codes im Messenger (Telegram, WhatsApp).
 *
 * APPLE HEALTH IST DIE AUSNAHME, und zwar aus einem sachlichen Grund: der
 * Kopplungs-Token muss existieren, BEVOR die App ihn scannen kann. Der Klick
 * auf "Verbinden" stellt also nur einen Schluessel aus — verbunden ist danach
 * gar nichts. Die Seite behauptete es trotzdem: die Zeile sprang nach oben, die
 * Schlagzeile sagte "Garmin Connect und Apple Health liefern deine Daten", und
 * die Quellen-Priorität zaehlte Apple Health mit. (Gemeldet am 11.09.2026:
 * "nimmt es dieses geraet direkt und setzt es oben, ohne richtig verbunden zu
 * haben".)
 *
 * Die Regel dahinter ist allgemeiner als "Apple ist ein Sonderfall":
 *
 *   Eine Verbindung ist AKTIV, wenn ihre blosse Existenz einen erfolgreichen
 *   Vorgang beweist. Beweist sie ihn nicht, braucht es ein zweites Signal.
 *
 * Bei Apple Health ist dieses zweite Signal das erste Datenpaket — entweder von
 * der iOS-Sync-App (`meta.syncApp.letzterLauf`) oder vom alten Kurzbefehl-Weg
 * (`meta.letzterErfolg`, den ein Bestandsathlet noch laufen haben kann). Kein
 * neues Feld, keine Migration: beides schreibt der Eingang ohnehin schon.
 *
 * Importfrei und rein, damit es ohne Datenbank pruefbar ist — dasselbe Muster
 * wie lib/verbindungenKlartext.ts und lib/syncAppStand.ts.
 */

/** Anbieter, deren Zeile schon beim Ausstellen des Zugangs entsteht. */
const BEWEIST_NICHT = new Set<string>(["apple_health", "health_connect"]);

export type Verbindungslage = {
  /** Zaehlt als verbundene Quelle: oben, in der Schlagzeile, in der Reihenfolge. */
  aktiv: boolean;
  /**
   * Kurzform fuer die Zeile, solange die Einrichtung laeuft. `null`, sobald
   * aktiv — dann sagt der uebliche Kurzstand (Lieferung, Fehler, Pause), woran
   * der Athlet ist.
   */
  hinweis: string | null;
};

/**
 * @param provider  Anbieter-Kennung wie in `connections.provider`.
 * @param meta      `connections.meta` derselben Zeile (null, wenn leer).
 */
export function verbindungsLage(provider: string, meta: Record<string, unknown> | null): Verbindungslage {
  if (!BEWEIST_NICHT.has(provider)) return { aktiv: true, hinweis: null };

  if (appleHealthHatGeliefert(meta)) return { aktiv: true, hinweis: null };
  return { aktiv: false, hinweis: "Einrichtung läuft — warte auf die App" };
}

/**
 * Hat Apple Health je ein Datenpaket geliefert?
 *
 * Bewusst der ERFOLG, nicht der blosse Eingang: `meta.letzterEingang` steht
 * auch dann, wenn eine Anfrage ankam und nichts Verwertbares enthielt (ein
 * Testlauf mit unersetzten Platzhaltern etwa). Das waere derselbe Fehler eine
 * Ebene tiefer — "es hat geklingelt" ist nicht "es sind Daten da".
 */
export function appleHealthHatGeliefert(meta: Record<string, unknown> | null): boolean {
  if (!meta) return false;
  const lauf = (meta.syncApp as { letzterLauf?: { at?: unknown } } | undefined)?.letzterLauf;
  if (typeof lauf?.at === "string" && lauf.at.length > 0) return true;
  const erfolg = meta.letzterErfolg as { at?: unknown } | undefined;
  return typeof erfolg?.at === "string" && erfolg.at.length > 0;
}
