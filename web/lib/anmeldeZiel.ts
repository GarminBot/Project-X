/**
 * Wohin nach der Anmeldung: auf die Seite, die jemand ohne Sitzung aufgerufen hat.
 *
 * Der Knopf unter einer Telegram-Nachricht oeffnet oft den Browser von
 * Telegram, und dort ist man nicht angemeldet. Bis zum 24.12.2026 leitete der
 * Proxy auf ein nacktes /login, und nach der Anmeldung stand man auf der
 * Startseite statt bei der Verbindung, um die es in der Nachricht ging. Jetzt
 * traegt die Anmeldung das Ziel in der Adresse: /login?weiter=/verbindungen…
 *
 * ── IN DER ADRESSE, NICHT IN EINEM COOKIE ─────────────────────────────────
 * Die Datenschutzerklaerung zaehlt jedes Cookie einzeln auf. Und ein Ziel in
 * der Adresse kann nicht liegenbleiben und einen spaeteren Besuch umlenken.
 * Der Preis: Google nimmt es nicht mit, von dort geht es wie bisher auf die
 * Startseite.
 *
 * ── DIE EINE AUSNAHME: DIE RUECKKEHR VON GARMIN ───────────────────────────
 * Auf dem Handy schickt Garmin die Antwort oft in einen anderen Browser als den,
 * in dem jemand angefangen hat (lib/garminAnmeldung.ts). Ist dort niemand
 * angemeldet, ging sie bis zum 29.12.2026 verloren: nacktes /login, dann die
 * Startseite, und Garmin war nicht verbunden. Diese eine API-Route darf deshalb
 * ein Ziel sein, samt dem Code von Garmin in der Adresse. Der gilt einmal und nur
 * zusammen mit unserem Geheimnis und dem Konto, das angefangen hat.
 *
 * ── UEBER /einwilligung, NICHT DIREKT ─────────────────────────────────────
 * Ohne Ziel fuehrt jede Anmeldung auf die Startseite, und die fragt zuerst nach
 * der Einwilligung. Seiten wie /verbindungen fragen nicht: ein direkter Sprung
 * liesse sie aus. /einwilligung leitet sofort weiter, wenn sie schon da ist.
 *
 * Nur importfreie Module: proxy.ts laeuft vor jeder Seite, und der Test-Runner
 * loest dessen uebrige Importe nicht auf.
 */
import { einwilligungsZiel } from "./einwilligung";
import { istOeffentlich } from "./oeffentlichePfade";

/** Der Name in der Adresse der Anmeldeseite. */
export const ZIEL_PARAMETER = "weiter";

const MAX_ZEICHEN = 300;

/** Hierhin leitet Garmin nach der Freigabe zurueck (app/api/connections/garmin/callback). */
export const GARMIN_RUECKKEHR = "/api/connections/garmin/callback";
/** Wie lang Garmins Code ist, bestimmt Garmin. */
const MAX_ZEICHEN_RUECKKEHR = 1500;

/** Fuehrt dieses Ziel zurueck in die angefangene Verbindung mit Garmin? */
export function istGarminRueckkehr(ziel: string | null | undefined): boolean {
  return ziel?.split("?")[0] === GARMIN_RUECKKEHR;
}

/**
 * Nur eine Seite dieser App, die eine Sitzung braucht — sonst null.
 *
 * Der Wert steht in der Adresse, also kann ihn jeder schreiben. Ohne Pruefung
 * waere /login?weiter=https://… eine offene Weiterleitung: ein praeparierter
 * Link fuehrte nach der echten Anmeldung auf eine fremde Seite. Welche Zeichen
 * ein Pfad haben darf, entscheidet dieselbe Regel wie bei der Einwilligung
 * (einwilligungsZiel, "/" heisst dort: nicht erlaubt).
 */
export function erlaubtesZiel(roh: unknown): string | null {
  const pfad = einwilligungsZiel(roh);
  if (pfad === "/" || pfad.length > MAX_ZEICHEN_RUECKKEHR) return null;
  const url = new URL(pfad, "http://app.invalid");
  if (url.pathname === GARMIN_RUECKKEHR) return url.pathname + url.search;
  if (pfad.length > MAX_ZEICHEN) return null;
  // Erst der Parser macht aus "/.//fremd.example" ein "//fremd.example".
  if (url.pathname.includes("//")) return null;
  // Die Wurzel ist der Regelfall und braucht keine Angabe. Eine API-Route ist
  // keine Seite, und eine oeffentliche (allen voran /login) ist kein Ziel, fuer
  // das man sich anmeldet.
  if (url.pathname === "/" || url.pathname.startsWith("/api/") || istOeffentlich(url.pathname)) return null;
  return url.pathname + url.search;
}

/** Die Adresse, auf die der Proxy ohne Sitzung umleitet. */
export function anmeldeAdresse(methode: string, pathname: string, suche: URLSearchParams): string {
  // Ein POST laesst sich nach der Anmeldung nicht wiederholen.
  if (methode !== "GET") return "/login";
  const s = new URLSearchParams(suche);
  // Nexts Kennung beim Wechsel innerhalb der App, sie gehoert nicht zur Seite.
  s.delete("_rsc");
  // toString schreibt ein Leerzeichen als "+" und laesst den Stern stehen, beides
  // kennt einwilligungsZiel nicht. Ein echtes Plus steht hier schon als %2B.
  const q = s.toString().replaceAll("+", "%20").replaceAll("*", "%2A");
  const ziel = erlaubtesZiel(q ? `${pathname}?${q}` : pathname);
  return ziel ? `/login?${new URLSearchParams({ [ZIEL_PARAMETER]: ziel })}` : "/login";
}

/**
 * Die Adresse nach der Anmeldung, wenn der Server bloss auf die Startseite
 * schickt und es ein Ziel gibt. Sonst null: ein neues Konto geht in die
 * Einrichtung oder auf /ki, und das geht vor.
 *
 * Die Rueckkehr von Garmin geht als Einzige direkt. /einwilligung leitet erst im
 * Browser weiter (app/loading.tsx laesst jede Seite streamen), und Nexts Router
 * holt das Ziel dabei selbst: der Code von Garmin gilt nur einmal, ein zweiter
 * Aufruf scheiterte. Nach der Einwilligung fragt dafuer die Route.
 */
export function zielStattStartseite(vomServer: unknown, ziel: string | null): string | null {
  if (!ziel || (vomServer ?? "/") !== "/") return null;
  return istGarminRueckkehr(ziel) ? ziel : `/einwilligung?weiter=${encodeURIComponent(ziel)}`;
}
