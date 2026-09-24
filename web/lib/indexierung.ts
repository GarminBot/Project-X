/**
 * Was eine Suchmaschine von der App aufnehmen darf.
 *
 * Gemessen am 24.09.2026: die App setzte nirgends ein noindex, und ihr
 * /robots.txt leitete auf die Anmeldung. Aufnehmen durfte eine Suchmaschine
 * also alles, was sie ohne Konto erreicht: /login, /passwort-neu, die
 * Einladungsseite mit dem Vornamen des Einladenden.
 *
 * ── DIE REGEL ─────────────────────────────────────────────────────────────
 *
 * Solange die App auf der Hauptdomain laeuft, ist sie das oeffentliche
 * Gesicht von Sniixx: die Startseite und die drei Rechtstexte duerfen in den
 * Index, alles andere nicht. Nach dem Wechsel (WECHSEL-CHECKLISTE.md) liegt
 * dort die Website, die App zieht auf app.sniixx.com — dann darf NICHTS von
 * ihr in den Index, sonst stuenden /start und die Rechtstexte zweimal darin,
 * einmal von der Website und einmal von der App.
 *
 * Abgelesen an APP_URL (lib/appUrl.ts), die beim Wechsel ohnehin umgestellt
 * wird: kein zweiter Schalter, den man am Wechselabend vergessen kann.
 *
 * ── WARUM EIN KOPF UND KEIN "Disallow" ────────────────────────────────────
 *
 * Eine Suchmaschine liest ein noindex nur auf einer Seite, die sie abrufen
 * darf. robots.txt erlaubt deshalb alles (app/robots.ts), und dieser Kopf
 * entscheidet, was bleibt. Ein "Disallow: /" haette bereits bekannte Adressen
 * als blosse URL im Index stehen lassen.
 *
 * Importfrei, damit der Test die Regel direkt ausfuehrt (proxy.ts zieht
 * next/server mit, das der Test-Runner nicht laedt).
 */

/** Die Domain, unter der die App heute das oeffentliche Gesicht ist. */
export const HAUPTDOMAIN = "sniixx.com";

/** Die Seiten, die unter der Hauptdomain in den Index duerfen. */
export const GESICHT: readonly string[] = ["/start", "/datenschutz", "/impressum", "/agb"];

/** Laeuft die App dort, wo heute die Suchmaschinen hinschauen? */
export function appIstGesicht(appUrl: string): boolean {
  try {
    return new URL(appUrl).hostname === HAUPTDOMAIN;
  } catch {
    return false;
  }
}

/**
 * Der Wert fuer den Kopf X-Robots-Tag, oder null, wenn die Seite in den
 * Index darf. Der Schraegstrich am Ende zaehlt nicht: der Proxy laeuft vor
 * Nexts Umleitung von "/start/" auf "/start".
 */
export function robotsKopf(pathname: string, appUrl: string): string | null {
  const pfad = pathname.replace(/\/+$/, "") || "/";
  if (appIstGesicht(appUrl) && GESICHT.includes(pfad)) return null;
  return "noindex";
}
