// Wohin nach einem OAuth-Durchlauf zurueck?
//
// Bisher zeigten alle Callbacks fest auf /verbindungen. Seit der Athlet seine
// Geraete auch aus dem Chat heraus verbinden kann, muss er dort wieder
// ankommen, wo er gestartet ist — sonst reisst der Verbindungs-Schritt das
// laufende Kennenlernen auseinander.
//
// UEBER EIN EIGENES COOKIE, NICHT UEBER DEN state-PARAMETER: state wird von
// jedem Anbieter einzeln erzeugt und beim Rueckweg gegen sein eigenes Cookie
// geprueft (CSRF). Da noch eine Nutzlast hineinzupacken hiesse, diese Pruefung
// in sieben Callbacks anzufassen — mehr Risiko als Nutzen fuer eine reine
// Navigationsangabe.

import { cookies } from "next/headers";
import { publicAppUrl } from "./appUrl";

const COOKIE = "oauth_zurueck";
const STANDARD = "/verbindungen";

/**
 * Erlaubt ist nur ein Pfad auf dieser Seite. Alles andere waere eine offene
 * Weiterleitung: ein praeparierter Link koennte den Athleten sonst nach dem
 * Anmelden auf eine fremde Seite schicken, die wie unsere aussieht.
 *
 * "//host" und "/\host" sind protokollrelative Adressen und damit extern —
 * die Pruefung auf das erste Zeichen allein reicht nicht.
 */
export function istErlaubterRueckweg(pfad: string | null | undefined): pfad is string {
  if (!pfad) return false;
  if (pfad.length > 200) return false;

  // Steuerzeichen zuerst: der URL-Parser ENTFERNT Tab, CR und LF an jeder
  // Stelle, statt sie abzulehnen. Aus "/<TAB>/boese.example" wird beim Parsen
  // "//boese.example" — protokollrelativ und damit extern. Eine Pruefung auf
  // die Zeichenkette allein reicht deshalb nicht.
  if (/[\u0000-\u001F\u007F]/.test(pfad)) return false;

  // Und dann das Ergebnis pruefen, nicht die Eingabe: was der Parser am Ende
  // daraus macht, muss auf dieser Seite liegen. Das faengt auch kuenftige
  // Parser-Eigenheiten ab, an die hier niemand gedacht hat.
  try {
    const basis = publicAppUrl();
    return new URL(pfad, basis).origin === new URL(basis).origin;
  } catch {
    return false;
  }
}

/** Der Link zur Anmeldung beim Anbieter; er nimmt den Rueckweg mit, den merkeRueckweg liest. */
export function anmeldeWeg(pfad: string, zurueck: string | null): string {
  return zurueck ? `${pfad}?zurueck=${encodeURIComponent(zurueck)}` : pfad;
}

/** In der authorize-Route aufrufen: merkt sich `?zurueck=` fuer den Callback. */
export async function merkeRueckweg(req: Request): Promise<void> {
  const zurueck = new URL(req.url).searchParams.get("zurueck");
  const store = await cookies();
  if (istErlaubterRueckweg(zurueck)) {
    // Dieselbe kurze Lebensdauer wie die state-Cookies: der Umweg ueber den
    // Anbieter dauert Sekunden, nicht Stunden.
    store.set(COOKIE, zurueck, { httpOnly: true, maxAge: 600, path: "/" });
  } else {
    // Ohne Angabe einen alten Wert wegraeumen, sonst landet ein spaeterer
    // Aufruf von /verbindungen aus unerwartet wieder im Chat.
    store.delete(COOKIE);
  }
}

/**
 * In der callback-Route aufrufen. Liefert die vollstaendige Zieladresse samt
 * Statusparametern und verbraucht das Cookie. `standard` gilt, wenn es keins
 * gibt: abgelaufen, oder der Anbieter kam in einem anderen Browser zurueck.
 */
export async function rueckwegUrl(params: Record<string, string> = {}, standard = STANDARD): Promise<string> {
  const store = await cookies();
  const gemerkt = store.get(COOKIE)?.value;
  store.delete(COOKIE);

  const pfad = istErlaubterRueckweg(gemerkt) ? gemerkt : standard;
  const url = new URL(pfad, publicAppUrl());
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
}

/**
 * Abbruch im OAuth-Rueckweg: zurueck dorthin, wo der Athlet hergekommen ist,
 * mit einer lesbaren Meldung.
 *
 * WARUM ES DEN HELFER BRAUCHT: acht Callbacks beantworteten einen
 * State-Fehler mit `new Response(text, { status: 400 })` — einer nackten
 * Textseite ohne einen einzigen Link zurueck. Wer aus dem Chat heraus
 * verbindet (components/ChatVerbindungen.tsx), verliert damit mitten im
 * Kennenlernen den Faden und muss selbst zurueckklicken.
 *
 * KODIERT WIRD GENAU EINMAL. rueckwegUrl setzt den Wert ueber
 * searchParams.set, das kodiert bereits. Vier Callbacks riefen zusaetzlich
 * encodeURIComponent auf und lieferten dem Athleten Prozent-Kauderwelsch
 * ("Google%20hat%20den%20Zugriff%20verweigert."). Der Text geht hier roh
 * hinein.
 */
export async function oauthFehler(text: string): Promise<Response> {
  return Response.redirect(await rueckwegUrl({ error: text }));
}
