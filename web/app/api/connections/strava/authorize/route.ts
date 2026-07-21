import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { stravaAuthorizeUrl } from "@/lib/strava";

export const runtime = "nodejs";

export async function GET() {
  await requireUser();

  if (!process.env.STRAVA_CLIENT_ID || !process.env.STRAVA_CLIENT_SECRET) {
    return new Response("Strava ist nicht konfiguriert (STRAVA_CLIENT_ID/SECRET fehlen).", { status: 500 });
  }

  const state = randomBytes(16).toString("hex");
  const store = await cookies();
  store.set("strava_oauth_state", state, { httpOnly: true, maxAge: 600, path: "/" });

  return Response.redirect(stravaAuthorizeUrl(state));
}
