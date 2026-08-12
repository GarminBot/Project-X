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
 * Statusparametern und verbraucht das Cookie.
 */
export async function rueckwegUrl(params: Record<string, string> = {}): Promise<string> {
  const store = await cookies();
  const gemerkt = store.get(COOKIE)?.value;
  store.delete(COOKIE);

  const pfad = istErlaubterRueckweg(gemerkt) ? gemerkt : STANDARD;
  const url = new URL(pfad, publicAppUrl());
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
}
