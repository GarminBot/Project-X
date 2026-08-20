import { cookies } from "next/headers";
import { requireExistingUser } from "@/lib/auth";
import { exchangeGarminCode } from "@/lib/garmin";
import { upsertConnection } from "@/lib/repo";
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
    return oauthFehler("Garmin hat die Freigabe nicht erteilt.");
  }

  const store = await cookies();
  const expectedState = store.get("garmin_oauth_state")?.value;
  const verifier = store.get("garmin_pkce_verifier")?.value;
  store.delete("garmin_oauth_state");
  store.delete("garmin_pkce_verifier");

  if (!code || !state || state !== expectedState || !verifier) {
    return oauthFehler("Die Rückleitung liess sich nicht prüfen — bitte nochmal verbinden.");
  }

  let token;
  try {
    token = await exchangeGarminCode(code, verifier);
  } catch (err) {
    console.error("garmin callback:", err);
    return oauthFehler("Garmin hat die Verbindung nicht bestätigt — bitte später nochmal versuchen.");
  }

  await upsertConnection(user.sub, "garmin", {
    accessTokenEnc: encrypt(token.access_token),
    refreshTokenEnc: encrypt(token.refresh_token),
    expiresAt: new Date(Date.now() + token.expires_in * 1000),
  });

  return Response.redirect(await rueckwegUrl({ connected: "garmin" }));
}
