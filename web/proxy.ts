// Next.js 16: "Middleware" heisst jetzt "Proxy" (proxy.ts im Projekt-Root).
// Schützt alle Seiten/Routen ausser den öffentlichen (Login, Auth-APIs,
// Webhooks für Telegram/WhatsApp — die rufen externe Dienste auf, keine
// eingeloggten Nutzer). WICHTIG: Server Functions laufen NICHT zwingend durch
// den Proxy-Matcher (siehe Next-Doku) — sicherheitskritische Server Functions
// prüfen zusätzlich selbst mit requireUser() aus lib/auth.ts.
//
// ── ZWEI ANMELDEWEGE NEBENEINANDER ─────────────────────────────────────────
// Waehrend der Umstellung auf Supabase Auth gilt beides: eine Supabase-Sitzung
// (neu) oder das alte, selbst signierte Cookie. Wer angemeldet ist, bleibt es
// also — die Umstellung wirft niemanden hinaus. Faellt der alte Weg spaeter
// weg, verschwindet hier ein Block, sonst nichts.
//
// Der Proxy laeuft in Next 16 in der Node.js-Runtime (die `runtime`-Option ist
// hier nicht setzbar), deshalb sind beide Wege ohne Edge-Einschraenkungen
// nutzbar.
//
// Er macht bewusst nur die schnelle Vorabsicht. Die Next-Doku dazu: Proxy
// "should not be used as a full session management or authorization solution".
// Die eigentliche Pruefung steht in den 127 requireExistingUser()-Aufrufen.

import { createServerClient } from "@supabase/ssr";
import { jwtVerify } from "jose";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";
import { COOKIE_EINSTELLUNGEN } from "@/lib/supabase/cookies";

const PUBLIC_PREFIXES = [
  "/login",
  "/api/auth/",
  // Wer einen Passwort-Link oeffnet, ist per Definition NICHT angemeldet —
  // ohne diese Ausnahme leitet der Proxy ihn auf /login um, und der Link ist
  // wertlos. Der Zugang ist das Token in der Adresse (eine Stunde, einmalig).
  "/passwort-neu",
  // Der Rueckweg aus einer Google-Anmeldung: dort besteht eine Sitzung, aber
  // noch kein Konto bei uns. Ohne diese Ausnahme fuehrte der Weg auf /login,
  // und die Einladungsschranke waere nie erreichbar.
  "/willkommen",
  "/api/telegram/webhook",
  "/api/whatsapp/webhook",
  // Beide haben eine EIGENE, vom Session-Cookie unabhängige Auth (Bearer-
  // Token) für externe, nicht-eingeloggte Aufrufer (iOS-Kurzbefehl bzw.
  // Cron-Dienst) — ohne diese Ausnahme leitet der Proxy sie fälschlich auf
  // /login um, bevor die Route ihre eigene Prüfung überhaupt sieht.
  "/api/connections/apple-health/ingest",
  "/api/cron/",
  // Server-zu-Server-Aufrufe (Plan-Neuerstellung, Nachhol-Lauf für die
  // proaktiven Nachrichten) ohne Browser/Session dahinter. JEDE Route unter
  // diesem Präfix prüft selbst den CRON_SECRET-Bearer — das ist kein offener
  // Endpoint. Bewusst als Präfix statt einzeln: eine neu angelegte interne
  // Route wäre sonst still unerreichbar, weil der Proxy sie auf /login
  // umleitet, bevor ihre eigene Prüfung überhaupt läuft (genau so waren die
  // Cron-Routen und der Apple-Health-Ingest monatelang tot).
  "/api/internal/",
  // Strava schickt Push-Events ohne Session-Cookie; der Handshake prüft
  // stattdessen das verify_token (siehe lib/stravaWebhook.ts).
  "/api/webhooks/strava",
  // WHOOP-Events sind mit HMAC über den Client-Secret signiert — die Route
  // prüft jede Signatur selbst (lib/whoopWebhook.ts), kein offener Endpoint.
  "/api/webhooks/whoop",
];

function isPublic(pathname: string): boolean {
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p));
}

/** Der alte, selbst signierte Weg. Faellt mit Phase 5 weg. */
async function hasValidSession(request: NextRequest): Promise<boolean> {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return false;
  const secret = process.env.SESSION_SECRET;
  if (!secret) return false;
  try {
    await jwtVerify(token, new TextEncoder().encode(secret));
    return true;
  } catch {
    return false;
  }
}

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isPublic(pathname)) return NextResponse.next();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (url && key) {
    // Diese Antwort wird von setAll unten NEU ZUGEWIESEN, sobald Supabase
    // Cookies auffrischt. Zurueckgegeben werden muss genau dieses Objekt —
    // wer stattdessen ein frisches NextResponse.next() liefert, verwirft die
    // erneuerten Tokens, und Athleten fliegen scheinbar zufaellig heraus.
    let response = NextResponse.next({ request });

    const supabase = createServerClient(url, key, {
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
    const { data } = await supabase.auth.getClaims();

    if (data?.claims) return response;
  }

  // Rueckfall auf den alten Weg, solange es ihn gibt.
  if (await hasValidSession(request)) return NextResponse.next();

  const loginUrl = new URL("/login", request.url);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
