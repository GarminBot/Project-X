import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { publicAppUrl } from "@/lib/appUrl";
import { exchangeGoogleCode, listGoogleCalendars, GoogleCalendarError } from "@/lib/calendar/google";
import { getConnection, upsertCalendars, upsertConnection } from "@/lib/repo";
import { encrypt } from "@/lib/vault";
import { rueckwegUrl } from "@/lib/oauthReturn";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await requireUser();
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (url.searchParams.get("error")) {
    return Response.redirect(await rueckwegUrl({ error: "google_cal_denied" }));
  }

  const store = await cookies();
  const erwartet = store.get("google_cal_state")?.value;
  store.delete("google_cal_state");
  if (!code || !state || state !== erwartet) {
    return new Response("Ungültiger OAuth-State — bitte erneut versuchen.", { status: 400 });
  }

  const redirectUri = `${publicAppUrl()}/api/connections/google-calendar/callback`;
  try {
    const token = await exchangeGoogleCode(code, redirectUri);
    await upsertConnection(user.sub, "google_calendar", {
      accessTokenEnc: encrypt(token.access_token),
      ...(token.refresh_token ? { refreshTokenEnc: encrypt(token.refresh_token) } : {}),
      expiresAt: new Date(Date.now() + token.expires_in * 1000),
    });

    // SOFORT die Kalenderliste holen, nicht erst beim ersten Sync: der Athlet
    // landet direkt auf der Freigabe-Auswahl. Ohne das saehe er eine
    // verbundene, aber leere Karte und wuesste nicht, dass er noch etwas tun
    // muss — und weil alles standardmaessig gesperrt ist, kaeme nie ein Termin.
    const conn = await getConnection(user.sub, "google_calendar");
    if (conn) {
      const kalender = await listGoogleCalendars(token.access_token);
      await upsertCalendars(user.sub, "google_calendar", conn.id, kalender);
    }
    return Response.redirect(await rueckwegUrl({ verbunden: "google_calendar" }));
  } catch (err) {
    const text = err instanceof GoogleCalendarError ? err.message : "Google-Anbindung fehlgeschlagen.";
    return Response.redirect(await rueckwegUrl({ error: encodeURIComponent(text) }));
  }
}
