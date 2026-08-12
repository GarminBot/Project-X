import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { upsertConnection } from "@/lib/repo";
import { exchangeOuraCode } from "@/lib/oura";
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
    return Response.redirect(await rueckwegUrl({ error: "oura_denied" }));
  }

  const store = await cookies();
  const expectedState = store.get("oura_oauth_state")?.value;
  store.delete("oura_oauth_state");

  if (!code || !state || state !== expectedState) {
    return new Response("Ungültiger OAuth-State — bitte erneut versuchen.", { status: 400 });
  }

  const token = await exchangeOuraCode(code);

  await upsertConnection(user.sub, "oura", {
    accessTokenEnc: encrypt(token.access_token),
    refreshTokenEnc: encrypt(token.refresh_token),
    expiresAt: new Date(Date.now() + token.expires_in * 1000),
  });

  return Response.redirect(await rueckwegUrl({ connected: "oura" }));
}
