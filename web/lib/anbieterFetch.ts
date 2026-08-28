// Zeitlimit fuer Abrufe bei fremden Anbietern.
//
// ── DAS PROBLEM ────────────────────────────────────────────────────────────
// Kein einziger Anbieter-Abruf hatte eines: Strava, WHOOP, Oura, Polar, Suunto,
// Garmin, Telegram, WhatsApp, Wetter und die beiden Kalender-Anbieter riefen
// alle das blanke `fetch` ohne `signal`. Undici wartet dann bis zu 300
// Sekunden — praktisch wird das aber nie die wirksame Grenze, weil auf Vercel
// vorher `maxDuration` zuschlaegt (60 s in allen Cron-Routen).
//
// Und genau das macht es gefaehrlich: das ist kein Langsamkeits-, sondern ein
// Hart-Kill-Problem. Vercel schneidet die Function ab, das umgeht JEDES catch
// und finally — keine Antwort, kein Fehlereintrag, kein Zeitstempel. Bei
// Garmin haengen an EINEM Sync Dutzende sequenzielle Abrufe (Kennzahlen ~17,
// Wochenblock ~14, Schlaf und HRV je Tag), von denen jeder haengen kann.
//
// Der Verstaerker, der daraus einen Dauerzustand macht: `lastBackgroundCheckAt`
// wird erst NACH dem Sync gesetzt, und die Athletenliste ist danach sortiert.
// Wird die Function im Sync abgeschnitten, bleibt der Zeitstempel alt — der
// Athlet ist beim naechsten Tick wieder der aelteste, wird wieder zuerst
// genommen und haengt wieder. Ein einziger haengender Endpunkt kann so den
// GESAMTEN Hintergrundbetrieb stillstellen: Morgengruss, Alarm,
// Naehrstoff-Hinweis, geplante Erinnerungen, Plan-Batch-Abholung und Uhr-Push
// haengen alle an derselben Route.
//
// ── WARUM ZWEI FRISTEN, UND WARUM DIE TOKEN-FRIST DIE LAENGERE IST ─────────
// Das ist die wichtigste Entscheidung hier, und sie ist kontraintuitiv.
// Strava, WHOOP, Oura und Suunto geben beim Erneuern ein NEUES Refresh-Token
// zurueck und entwerten das alte (steht so in lib/sync.ts). Ein abgebrochener
// Refresh-POST ist beim Anbieter trotzdem angekommen: das alte Token ist
// verbrannt, das neue haben wir nie gesehen — die Verbindung ist DAUERHAFT
// tot und der Athlet muss neu verbinden. Genau diese Fehlerklasse wurde
// gerade erst fuer den Nebenlaeufigkeitsfall behoben.
//
// Auf Token-Endpunkten ist die Frist deshalb nur noch der Schutz gegen einen
// wirklich toten Socket, keine Optimierung. Sie zu KUERZEN waere die
// gefaehrlichste einzelne Zeile dieser Aenderung.

/** Datenabrufe: Aktivitaeten, Schlaf, Kennzahlen. Duerfen abgebrochen werden. */
export const ANBIETER_FRIST_MS = 15_000;

/**
 * Token- und Login-Endpunkte. LAENGER, nicht kuerzer — siehe Kopfkommentar:
 * ein Abbruch nach dem Eintreffen beim Anbieter verbrennt ein Einweg-Token
 * und toetet die Verbindung dauerhaft.
 */
export const TOKEN_FRIST_MS = 30_000;

export class AnbieterTimeoutError extends Error {}

/**
 * Wie `fetch`, aber mit Frist. Gibt eine ganz normale `Response` zurueck —
 * kein Aufrufer aendert sich ausser dem Funktionsnamen.
 *
 * Eigener AbortController statt `AbortSignal.timeout()`, aus derselben
 * Begruendung, die in lib/phasePlan.ts und lib/watchStepGen.ts schon steht:
 * nur so laesst sich im catch "WIR haben abgebrochen" von "der Anbieter hat
 * einen Fehler geliefert" unterscheiden, ohne auf `err.name` zu raten (das ist
 * in diesem Projekt schon einmal schiefgegangen — die Fehlerklasse heisst
 * anders als ihr `name`).
 *
 * Bei Zeitablauf wird IMMER geworfen, nie `null` zurueckgegeben: sonst waere
 * ein Haenger in `garminRawGetAny` (das 404/204 bewusst auf `null` abbildet)
 * nicht mehr von "Garmin hat fuer diesen Tag nichts" zu unterscheiden.
 */
/**
 * Basis-URL und Pfad zusammensetzen — mit genau einem Schraegstrich dazwischen.
 *
 * WARUM ES DIESE FUNKTION GIBT: Vier Anbieter-Module verketteten roh
 * (Basis + Pfad, ohne Pruefung), und in lib/live/suunto.ts fehlte dem Pfad der
 * fuehrende Schraegstrich. Daraus wurde `https://cloudapi.suunto.comv3/workouts`
 * — ein Host, den es nicht gibt (per DNS bestaetigt: ENOTFOUND).
 *
 * Das Tueckische daran: `new URL()` wirft dabei NICHT. Der Hostname wird still
 * ein anderer, und der Athlet sah nur "suunto hat den Abruf abgelehnt". Das
 * einzige Suunto-Werkzeug konnte deshalb per Konstruktion nie funktionieren,
 * auch mit gueltigem Zugang.
 *
 * Ein Test haette den Fehler nur GEMELDET. Diese Funktion macht ihn unmoeglich:
 * wer sie benutzt, kann den Schraegstrich weder vergessen noch verdoppeln.
 */
export function apiUrl(basis: string, pfad: string): string {
  return `${basis.replace(/\/+$/, "")}/${pfad.replace(/^\/+/, "")}`;
}

export async function anbieterFetch(
  url: string | URL,
  init: RequestInit = {},
  fristMs = ANBIETER_FRIST_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), fristMs);
  try {
    return await fetch(url, {
      ...init,
      // Ein vom Aufrufer mitgegebenes Signal bleibt erhalten — sonst wuerde
      // dieser Wrapper eine bestehende Abbruchmoeglichkeit still entfernen.
      signal: init.signal ? AbortSignal.any([init.signal, controller.signal]) : controller.signal,
    });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new AnbieterTimeoutError(
        `${hostVon(url)} hat innerhalb von ${Math.round(fristMs / 1000)}s nicht geantwortet. Der nächste automatische Abruf versucht es erneut.`,
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function hostVon(url: string | URL): string {
  try {
    return new URL(String(url)).host;
  } catch {
    return "Der Anbieter";
  }
}

/**
 * Fuer Token- und Login-Endpunkte. Nur ein anderer Name statt eines dritten
 * Arguments — so ist der Austausch an den Aufrufstellen ein reiner
 * Namenstausch und niemand kann beim Nachziehen einer mehrzeiligen
 * `fetch`-Signatur die Frist versehentlich weglassen.
 */
export function tokenFetch(url: string | URL, init: RequestInit = {}): Promise<Response> {
  return anbieterFetch(url, init, TOKEN_FRIST_MS);
}
