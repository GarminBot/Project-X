// Next.js 16: "Middleware" heisst jetzt "Proxy" (proxy.ts im Projekt-Root).
// Schützt alle Seiten/Routen ausser den öffentlichen (Login, Auth-APIs,
// Webhooks für Telegram/WhatsApp — die rufen externe Dienste auf, keine
// eingeloggten Nutzer). WICHTIG: Server Functions laufen NICHT zwingend durch
// den Proxy-Matcher (siehe Next-Doku) — sicherheitskritische Server Functions
// prüfen zusätzlich selbst mit requireUser() aus lib/auth.ts.
//
// Der Proxy laeuft in Next 16 in der Node.js-Runtime (die `runtime`-Option ist
// hier nicht setzbar).
//
// Er macht bewusst nur die schnelle Vorabsicht. Die Next-Doku dazu: Proxy
// "should not be used as a full session management or authorization solution".
// Die eigentliche Pruefung steht in den 127 requireExistingUser()-Aufrufen.

import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { AUTH_EINSTELLUNGEN, COOKIE_EINSTELLUNGEN } from "@/lib/supabase/cookies";
import { fetchMitFrist } from "@/lib/supabase/fetchMitFrist";
// Die Listen liegen in einem eigenen, importfreien Modul, damit ein
// Waechter-Test sie pruefen kann — diese Datei zieht next/server mit,
// das der Test-Runner nicht aufloest.
import { istOeffentlich, istOeffentlicheSeite } from "@/lib/oeffentlichePfade";
import { anmeldeAdresse } from "@/lib/anmeldeZiel";
import { publicAppUrl } from "@/lib/appUrl";
import { robotsKopf } from "@/lib/indexierung";
import { wurzelOhneSitzung } from "@/lib/wechsel";
import {
  HERKUNFT_COOKIE,
  HERKUNFT_COOKIE_SEKUNDEN,
  codiereHerkunft,
  dekodiereHerkunft,
  fuehreZusammen,
  kontaktAus,
} from "@/lib/marketing/herkunft";

export default async function proxy(request: NextRequest) {
  const antwort = await vorabsicht(request);
  // ── WAS EINE SUCHMASCHINE AUFNEHMEN DARF ────────────────────────────────
  //
  // An EINER Stelle fuer jede Antwort des Proxys, statt an jedem der
  // Rueckgabewege unten: dort sind es sieben, und genau eine vergessene
  // Stelle haette eine Seite im Index gelassen. Die Regel steht in
  // lib/indexierung.ts: heute nur /start und die Rechtstexte, nach dem
  // Wechsel auf app.sniixx.com gar nichts mehr. Gesetzt wird der Kopf auf
  // dem Objekt, das vorabsicht() liefert — ein neues NextResponse wuerde
  // die dort erneuerten Sitzungs-Cookies verwerfen.
  const robots = robotsKopf(request.nextUrl.pathname, publicAppUrl());
  if (robots) antwort.headers.set("X-Robots-Tag", robots);
  merkeHerkunft(request, antwort);
  return antwort;
}

// ── WOHER JEMAND KAM (AUFTRAG-MARKETING-AGENTUR.md, Abschnitt 7) ──────────
//
// Traegt die Adresse Kampagnen-Parameter (die Website reicht sie an jeden
// Knopf in die App weiter), merkt sich das Cookie den ersten und den letzten
// Kontakt — 30 Tage, nur diese Parameter, keine Person. Gelesen wird es bei
// der Registrierung (lib/marketing/herkunftRepo.ts). Ebenfalls an EINER
// Stelle fuer alle Rueckgabewege: ein Werbeklick landet oft auf einer
// Umleitung (/ → /login), und auch die muss das Cookie tragen.
function merkeHerkunft(request: NextRequest, antwort: NextResponse): void {
  if (request.method !== "GET") return;
  const kontakt = kontaktAus(request.nextUrl.searchParams, new Date());
  if (!kontakt) return;
  const alt = dekodiereHerkunft(request.cookies.get(HERKUNFT_COOKIE)?.value);
  antwort.cookies.set(HERKUNFT_COOKIE, codiereHerkunft(fuehreZusammen(alt, kontakt)), {
    httpOnly: true,
    secure: request.nextUrl.protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge: HERKUNFT_COOKIE_SEKUNDEN,
  });
}

async function vorabsicht(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  // ── OEFFENTLICHE SEITEN WERDEN AUFGEFRISCHT, NUR NICHT UMGELEITET ──────
  //
  // Bis zum 10.09.2026 kehrte der Proxy hier fuer JEDEN oeffentlichen Pfad
  // sofort zurueck. Fuer API-Routen ist das richtig; fuer SEITEN war es die
  // Stelle, an der eine gesunde Sitzung sterben konnte: das Layout laeuft auch
  // dort und frischt notfalls selbst auf — in einer Server Component, die das
  // Ergebnis nicht speichern darf. Siehe istOeffentlicheSeite fuer die
  // vollstaendige Kette.
  //
  // Unten wird deshalb NICHT umgeleitet, wenn die Seite oeffentlich ist: wer
  // ohne Sitzung auf /login kommt, gehoert genau dorthin.
  const oeffentlicheSeite = istOeffentlicheSeite(pathname);
  if (istOeffentlich(pathname) && !oeffentlicheSeite) return NextResponse.next();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (url && key) {
    // Diese Antwort wird von setAll unten NEU ZUGEWIESEN, sobald Supabase
    // Cookies auffrischt. Zurueckgegeben werden muss genau dieses Objekt —
    // wer stattdessen ein frisches NextResponse.next() liefert, verwirft die
    // erneuerten Tokens, und Athleten fliegen scheinbar zufaellig heraus.
    let response = NextResponse.next({ request });

    const supabase = createServerClient(url, key, {
      // Frist je Auth-Aufruf (lib/supabase/fetchMitFrist.ts): dieser Client
      // laeuft VOR jeder Seite — ein haengender Supabase-Endpunkt hielt bis
      // zum 15.09.2026 jede Anfrage bis zum Vercel-Deckel fest.
      global: { fetch: fetchMitFrist() },
      auth: AUTH_EINSTELLUNGEN,
      cookieOptions: COOKIE_EINSTELLUNGEN,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
          // Antworten, die Auth-Cookies setzen, duerfen nicht zwischen-
          // gespeichert werden — sonst bekaeme der naechste Abrufer die
          // Sitzung des vorigen. Die Bibliothek liefert die noetigen Header
          // hier mit; sie zu ignorieren waere ein stiller Fehler.
          for (const [k, v] of Object.entries(headers)) {
            response.headers.set(k, v);
          }
        },
      },
    });

    // ZWISCHEN createServerClient UND getClaims DARF NICHTS STEHEN.
    // Die Supabase-Doku ist hier ausdruecklich: "Do not run code between
    // createServerClient and supabase.auth.getClaims(). A simple mistake could
    // make it very hard to debug issues with users being randomly logged out."
    let data: { claims?: unknown } | null = null;
    try {
      data = (await supabase.auth.getClaims()).data;
    } catch (err) {
      // Supabase nicht erreichbar oder die Frist abgelaufen: ohne Sitzung
      // weiter, statt JEDE Seite mit einem 500 zu beantworten. Oeffentliche
      // Seiten bleiben erreichbar, alles andere landet auf der Anmeldung —
      // die dann zwar auch nicht geht, aber sagt, woran es liegt.
      console.error("proxy: getClaims fehlgeschlagen:", err instanceof Error ? err.message : err);
    }

    // Auf einer oeffentlichen Seite zaehlt allein, dass die Cookies jetzt
    // frisch sind — ob jemand angemeldet ist, entscheidet die Seite selbst.
    if (oeffentlicheSeite || data?.claims) return response;
  }

  // ── DIE WURZEL ZEIGT DIE STARTSEITE, NICHT DIE ANMELDEMASKE ─────────────
  //
  // Bis hierher landete JEDER ohne Sitzung auf /login — auch, wer schlicht
  // "sniixx.com" eintippt. Die oeffentliche Startseite lag unter /start und
  // war nur ueber das Logo erreichbar.
  //
  // Das ist nicht nur eine Frage des ersten Eindrucks: TWINT verlangt fuer die
  // Freigabe woertlich "eine funktionsfaehige Website, die erreichbar ist und
  // nicht passwortgeschuetzt" ist. Eine Domain, die Besuchern ein
  // Anmeldeformular zeigt, sieht fuer den Pruefer genau danach aus.
  //
  // NUR die Wurzel. Wer /plan oder /coach aufruft, will dorthin und gehoert
  // weiterhin auf die Anmeldung — nach dem Anmelden ist er am Ziel, statt sich
  // von der Startseite aus erneut durchzuklicken. Das Ziel steht dafuer in der
  // Adresse der Anmeldung (lib/anmeldeZiel.ts).
  // Ohne Supabase-Konfiguration gibt es nichts aufzufrischen; die
  // oeffentliche Seite wird trotzdem ausgeliefert.
  if (oeffentlicheSeite) return NextResponse.next();

  if (pathname === "/") {
    // ── EIN GESCHEITERTER OAUTH-RUECKWEG LANDET HIER, NICHT AM CALLBACK ───
    //
    // Kann Supabase die mitgegebene Rueckadresse nicht verwenden (sie steht
    // nicht in der Redirect-Allowlist des Projekts), faellt es auf die dort
    // eingestellte Site URL zurueck — also auf die WURZEL, mit ?error=… und
    // ?error_code=… in der Adresse. Der Rueckruf unter /api/auth/callback
    // sieht davon nie etwas.
    //
    // Ohne diese Weiche warf die Weiterleitung auf /start beides weg, und der
    // Athlet sah die Startseite: kein Fehler, keine Erklaerung, als haette
    // sein Klick nichts getan. Genau so blieb am 09.09.2026 eine falsch
    // eingestellte Site URL stundenlang unsichtbar.
    //
    // Nur diese zwei Parameter, und nur ohne Sitzung: eine Wurzel mit
    // beliebiger Query (Kampagnen-Parameter, utm_…) gehoert weiterhin auf die
    // Startseite.
    const oauthFehler =
      request.nextUrl.searchParams.get("error") ?? request.nextUrl.searchParams.get("error_code");
    if (oauthFehler) {
      console.error("OAuth-Rueckweg auf der Wurzel gescheitert:", request.nextUrl.search);
      return NextResponse.redirect(new URL("/login?fehler=google", request.url));
    }
    // Der Regelfall haengt an APP_URL (lib/wechsel.ts): solange die App auf
    // sniixx.com liegt, die Startseite; nach dem Wechsel auf app.sniixx.com
    // die Anmeldung, weil die Startseite dann die Website ist.
    return NextResponse.redirect(new URL(wurzelOhneSitzung(publicAppUrl()), request.url));
  }

  const loginUrl = new URL(anmeldeAdresse(request.method, pathname, request.nextUrl.searchParams), request.url);
  return NextResponse.redirect(loginUrl);
}

// Was gar nicht erst durch den Proxy laeuft: statische Dateien aus public/.
// Sie sind per Definition oeffentlich und lesen keine Athletendaten.
//
// Video gehoert dazu, und das war lange nicht so: eine .mp4 unter sniixx.com
// antwortete mit 307 auf /login. Aufgefallen am 11.09.2026, als Apple die
// TestFlight-Review mit Guideline 2.1 ablehnte — der offizielle Weg fuer eine
// App, deren Umgebung sich schwer nachstellen laesst, ist laut App-Review-Seite
// ein Demo-Video, und Apple verlangt dafuer ausdruecklich einen DIREKTEN Link
// auf eine Videodatei (kein Drive, kein YouTube). Ohne diese Endungen waere
// genau dieser Link eine Anmeldeseite gewesen.
//
// Die drei Dateien der installierbaren App (manifest.webmanifest, sw.js,
// offline.html) gehoeren aus demselben Grund dazu: der Browser holt das
// Manifest OHNE Cookies, und ein Service Worker darf nur von einer Adresse
// kommen, die 200 antwortet — mit 307 auf /login gaebe es keine Installation
// und keinen Worker. Sie lesen keine Athletendaten (tests/pwa.test.mjs).
//
// robots.txt und /.well-known/security.txt aus demselben Grund: beide werden
// ohne Cookies abgerufen und leiteten bis zum 24.09.2026 auf /login — eine
// Suchmaschine las dort die Anmeldeseite als robots.txt, und wer eine
// Sicherheitsluecke melden wollte, fand keine Adresse (tests/indexierung.test.mjs).
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest\\.webmanifest|sw\\.js|offline\\.html|robots\\.txt$|\\.well-known/security\\.txt$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|mp4|mov|webm)$).*)"],
};
