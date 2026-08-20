import { cookies } from "next/headers";
import { requireExistingUser } from "@/lib/auth";
import { upsertConnection } from "@/lib/repo";
import { exchangeOuraCode } from "@/lib/oura";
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
    return oauthFehler("Oura hat die Freigabe nicht erteilt.");
  }

  const store = await cookies();
  const expectedState = store.get("oura_oauth_state")?.value;
  store.delete("oura_oauth_state");

  if (!code || !state || state !== expectedState) {
    return oauthFehler("Die Rückleitung liess sich nicht prüfen — bitte nochmal verbinden.");
  }

  let token;
  try {
    token = await exchangeOuraCode(code);
  } catch (err) {
    console.error("oura callback:", err);
    return oauthFehler("Oura hat die Verbindung nicht bestätigt — bitte später nochmal versuchen.");
  }

  await upsertConnection(user.sub, "oura", {
    accessTokenEnc: encrypt(token.access_token),
    refreshTokenEnc: encrypt(token.refresh_token),
    expiresAt: new Date(Date.now() + token.expires_in * 1000),
  });

  return Response.redirect(await rueckwegUrl({ connected: "oura" }));
}
