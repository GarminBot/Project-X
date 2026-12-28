// Google Ads verbinden (lib/marketing/plattformen/google.ts): Werbekosten fuer
// /admin/finanzen und Rueckmeldungen an Google.
//
// GET ohne code  → weiter zu Googles Zustimmung (offline, mit Refresh-Token)
// GET mit code   → Rueckweg: Code gegen Token tauschen, Refresh-Token
//                  verschluesselt ablegen (lib/marketing/zugaenge.ts)
//
// Beides nur fuer den Admin mit zweitem Faktor (requireAdmin). Der state
// steckt in einem kurzlebigen, httpOnly Cookie — ohne Uebereinstimmung kein
// Tausch (CSRF beim OAuth-Rueckweg).
//
// Die Rueckadresse ist im Google-Cloud-Projekt eingetragen, deshalb bleibt
// dieser Pfad, auch wenn die Seite heute /admin/einstellungen heisst:
//   <APP_URL>/api/admin/marketing/google

import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { requireAdmin } from "@/lib/auth";
import { publicAppUrl } from "@/lib/appUrl";
import { GOOGLE_SCOPES, googleClient, vergissGoogleToken } from "@/lib/marketing/plattformen/google";
import { speichereGeheimnis } from "@/lib/marketing/zugaenge";

export const runtime = "nodejs";

const STATE_COOKIE = "mk_google_state";
const ZIEL = "/admin/einstellungen";

function zurueck(meldung: string, fehler = false): Response {
  return Response.redirect(new URL(`${ZIEL}?${fehler ? "fehler" : "meldung"}=${encodeURIComponent(meldung)}`, publicAppUrl()), 303);
}

export async function GET(req: Request): Promise<Response> {
  const admin = await requireAdmin();
  const client = googleClient();
  if (!client) return zurueck("MARKETING_GOOGLE_CLIENT_ID und MARKETING_GOOGLE_CLIENT_SECRET sind nicht gesetzt (Vercel → Environment Variables).", true);
  const rueck = `${publicAppUrl()}/api/admin/marketing/google`;
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const jar = await cookies();

  if (!code) {
    if (url.searchParams.get("error")) return zurueck(`Google hat abgebrochen: ${url.searchParams.get("error")}`, true);
    const state = randomBytes(24).toString("base64url");
    jar.set(STATE_COOKIE, state, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/admin/marketing/google", maxAge: 600 });
    const ziel = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    ziel.searchParams.set("client_id", client.id);
    ziel.searchParams.set("redirect_uri", rueck);
    ziel.searchParams.set("response_type", "code");
    ziel.searchParams.set("scope", GOOGLE_SCOPES.join(" "));
    ziel.searchParams.set("access_type", "offline");
    ziel.searchParams.set("prompt", "consent");
    ziel.searchParams.set("state", state);
    return Response.redirect(ziel.toString(), 303);
  }

  const erwartet = jar.get(STATE_COOKIE)?.value;
  jar.delete(STATE_COOKIE);
  if (!erwartet || erwartet !== url.searchParams.get("state")) return zurueck("Der Rückweg von Google passt nicht zu diesem Browser — bitte neu verbinden.", true);

  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: client.id, client_secret: client.secret, redirect_uri: rueck, grant_type: "authorization_code" }).toString(),
  });
  const daten = (await r.json().catch(() => ({}))) as { refresh_token?: string; scope?: string; error_description?: string; error?: string };
  if (!r.ok || !daten.refresh_token) {
    return zurueck(`Kein Zugang erhalten: ${daten.error_description ?? daten.error ?? `HTTP ${r.status}`}. Bei einer früheren Freigabe: unter myaccount.google.com → Sicherheit → Drittanbieter-Zugriff entfernen und neu verbinden.`, true);
  }
  const fehlt = GOOGLE_SCOPES.filter((s) => !(daten.scope ?? "").includes(s));
  await speichereGeheimnis("google", daten.refresh_token, admin.sub, fehlt.length ? `ohne ${fehlt.map((s) => s.split("/").pop()).join(", ")}` : "Ads");
  vergissGoogleToken();
  return zurueck(fehlt.length ? `Verbunden, aber ohne ${fehlt.map((s) => s.split("/").pop()).join(", ")} — beim Verbinden das Häkchen setzen.` : "Google Ads verbunden.");
}
