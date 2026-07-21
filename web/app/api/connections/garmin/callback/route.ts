import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { exchangeGarminCode } from "@/lib/garmin";
import { upsertConnection } from "@/lib/repo";
import { encrypt } from "@/lib/vault";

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
    return Response.redirect(`${appUrl()}/verbindungen?error=garmin_denied`);
  }

  const store = await cookies();
  const expectedState = store.get("garmin_oauth_state")?.value;
  const verifier = store.get("garmin_pkce_verifier")?.value;
  store.delete("garmin_oauth_state");
  store.delete("garmin_pkce_verifier");

  if (!code || !state || state !== expectedState || !verifier) {
    return new Response("Ungültiger OAuth-State — bitte erneut versuchen.", { status: 400 });
  }

  const token = await exchangeGarminCode(code, verifier);

  await upsertConnection(user.sub, "garmin", {
    accessTokenEnc: encrypt(token.access_token),
    refreshTokenEnc: encrypt(token.refresh_token),
    expiresAt: new Date(Date.now() + token.expires_in * 1000),
  });

  return Response.redirect(`${appUrl()}/verbindungen?connected=garmin`);
}
