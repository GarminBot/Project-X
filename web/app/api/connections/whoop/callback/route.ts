import { cookies } from "next/headers";
import { requireExistingUser } from "@/lib/auth";
import { upsertConnection } from "@/lib/repo";
import { exchangeWhoopCode, fetchWhoopProfile } from "@/lib/whoop";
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
    return oauthFehler("WHOOP hat die Freigabe nicht erteilt.");
  }

  const store = await cookies();
  const expectedState = store.get("whoop_oauth_state")?.value;
  store.delete("whoop_oauth_state");

  if (!code || !state || state !== expectedState) {
    return oauthFehler("Die Rückleitung liess sich nicht prüfen — bitte nochmal verbinden.");
  }

  let token;
  try {
    token = await exchangeWhoopCode(code);
  } catch (err) {
    console.error("whoop callback:", err);
    return oauthFehler("WHOOP hat die Verbindung nicht bestätigt — bitte später nochmal versuchen.");
  }

  // WHOOP-User-ID gleich mitspeichern: der Webhook (app/api/webhooks/whoop)
  // ordnet Events darüber dem Athleten zu. Best-effort — scheitert der
  // Profil-Abruf, trägt der nächste Sync sie nach (lib/sync.ts).
  let externalId: string | undefined;
  try {
    externalId = (await fetchWhoopProfile(token.access_token)).userId;
  } catch (err) {
    console.warn("WHOOP-Callback: Profil-Abruf fehlgeschlagen:", err);
  }

  await upsertConnection(user.sub, "whoop", {
    accessTokenEnc: encrypt(token.access_token),
    refreshTokenEnc: encrypt(token.refresh_token),
    expiresAt: new Date(Date.now() + token.expires_in * 1000),
    ...(externalId ? { externalId } : {}),
  });

  return Response.redirect(await rueckwegUrl({ connected: "whoop" }));
}
