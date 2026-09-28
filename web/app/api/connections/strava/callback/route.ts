import { cookies } from "next/headers";
import { requireExistingUser } from "@/lib/auth";
import { upsertConnection } from "@/lib/repo";
import { exchangeStravaCode } from "@/lib/strava";
import { scopeAusRueckleitung } from "@/lib/stravaBeschreibung";
import { encrypt } from "@/lib/vault";
import { oauthFehler, rueckwegUrl } from "@/lib/oauthReturn";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await requireExistingUser();
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error) {
    return oauthFehler("Strava hat die Freigabe nicht erteilt.");
  }

  const store = await cookies();
  const expectedState = store.get("strava_oauth_state")?.value;
  store.delete("strava_oauth_state");

  if (!code || !state || state !== expectedState) {
    return oauthFehler("Die Rückleitung liess sich nicht prüfen — bitte nochmal verbinden.");
  }

  let token;
  try {
    token = await exchangeStravaCode(code);
  } catch (err) {
    console.error("strava callback:", err);
    return oauthFehler("Strava hat die Verbindung nicht bestätigt — bitte später nochmal versuchen.");
  }
  const athleteName = token.athlete ? `${token.athlete.firstname} ${token.athlete.lastname}`.trim() : null;
  // Was Strava WIRKLICH erteilt hat: der Athlet kann einzelne Haken abwaehlen
  // (etwa das Schreibrecht fuer die Beschreibung nach dem Training, siehe
  // lib/stravaBeschreibung.ts hatSchreibrecht). Strava haengt die erteilten
  // Rechte an die Rueckleitung, ein zweiter Abruf ist nicht noetig.
  const scope = scopeAusRueckleitung(url.searchParams.get("scope"));

  await upsertConnection(user.sub, "strava", {
    accessTokenEnc: encrypt(token.access_token),
    refreshTokenEnc: encrypt(token.refresh_token),
    expiresAt: new Date(token.expires_at * 1000),
    externalId: token.athlete ? String(token.athlete.id) : null,
    meta: athleteName || scope ? { ...(athleteName ? { name: athleteName } : {}), ...(scope ? { scope } : {}) } : null,
  });

  return Response.redirect(await rueckwegUrl({ connected: "strava" }));
}
