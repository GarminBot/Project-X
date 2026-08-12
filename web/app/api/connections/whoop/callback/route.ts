import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { upsertConnection } from "@/lib/repo";
import { exchangeWhoopCode, fetchWhoopProfile } from "@/lib/whoop";
import { encrypt } from "@/lib/vault";
import { rueckwegUrl } from "@/lib/oauthReturn";

export const runtime = "nodejs";

function appUrl(): string {
  return process.env.APP_URL ?? "http://localhost:3000";
}

export async function GET(req: Request) {
  const user = await requireUser();
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error) {
    return Response.redirect(await rueckwegUrl({ error: "whoop_denied" }));
  }

  const store = await cookies();
  const expectedState = store.get("whoop_oauth_state")?.value;
  store.delete("whoop_oauth_state");

  if (!code || !state || state !== expectedState) {
    return new Response("Ungültiger OAuth-State — bitte erneut versuchen.", { status: 400 });
  }

  const token = await exchangeWhoopCode(code);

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
