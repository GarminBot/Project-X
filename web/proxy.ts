// Next.js 16: "Middleware" heisst jetzt "Proxy" (proxy.ts im Projekt-Root).
// Schützt alle Seiten/Routen ausser den öffentlichen (Login, Auth-APIs,
// Webhooks für Telegram/WhatsApp — die rufen externe Dienste auf, keine
// eingeloggten Nutzer). WICHTIG: Server Functions laufen NICHT zwingend durch
// den Proxy-Matcher (siehe Next-Doku) — sicherheitskritische Server Functions
// prüfen zusätzlich selbst mit requireUser() aus lib/auth.ts.

import { jwtVerify } from "jose";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";

const PUBLIC_PREFIXES = [
  "/login",
  "/api/auth/",
  // Wer einen Passwort-Link oeffnet, ist per Definition NICHT angemeldet —
  // ohne diese Ausnahme leitet der Proxy ihn auf /login um, und der Link ist
  // wertlos. Der Zugang ist das Token in der Adresse (eine Stunde, einmalig).
  "/passwort-neu",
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

  if (await hasValidSession(request)) return NextResponse.next();

  const loginUrl = new URL("/login", request.url);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
