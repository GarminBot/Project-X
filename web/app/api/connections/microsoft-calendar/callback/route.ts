import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { publicAppUrl } from "@/lib/appUrl";
import { exchangeMicrosoftCode, listMicrosoftCalendars, MicrosoftCalendarError } from "@/lib/calendar/microsoft";
import { getConnection, upsertCalendars, upsertConnection } from "@/lib/repo";
import { encrypt } from "@/lib/vault";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await requireUser();
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const fehler = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (fehler) {
    // AADSTS65004/65001: der Nutzer oder seine IT hat nicht zugestimmt. Das ist
    // kein Fehler dieser App und soll auch nicht so aussehen.
    return Response.redirect(
      `${publicAppUrl()}/verbindungen?error=${encodeURIComponent(
        "Microsoft hat die Freigabe nicht erteilt. Bei einem Geschäftskonto muss ggf. die IT zustimmen.",
      )}`,
    );
  }

  const store = await cookies();
  const erwartet = store.get("ms_cal_state")?.value;
  store.delete("ms_cal_state");
  if (!code || !state || state !== erwartet) {
    return new Response("Ungültiger OAuth-State — bitte erneut versuchen.", { status: 400 });
  }

  try {
    const token = await exchangeMicrosoftCode(code, `${publicAppUrl()}/api/connections/microsoft-calendar/callback`);
    await upsertConnection(user.sub, "microsoft_calendar", {
      accessTokenEnc: encrypt(token.access_token),
      ...(token.refresh_token ? { refreshTokenEnc: encrypt(token.refresh_token) } : {}),
      expiresAt: new Date(Date.now() + token.expires_in * 1000),
    });
    const conn = await getConnection(user.sub, "microsoft_calendar");
    if (conn) {
      await upsertCalendars(user.sub, "microsoft_calendar", conn.id, await listMicrosoftCalendars(token.access_token));
    }
    return Response.redirect(`${publicAppUrl()}/verbindungen?verbunden=microsoft_calendar`);
  } catch (err) {
    const text = err instanceof MicrosoftCalendarError ? err.message : "Outlook-Anbindung fehlgeschlagen.";
    return Response.redirect(`${publicAppUrl()}/verbindungen?error=${encodeURIComponent(text)}`);
  }
}
