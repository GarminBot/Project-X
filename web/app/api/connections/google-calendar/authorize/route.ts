import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { requireExistingUser } from "@/lib/auth";
import { googleAuthorizeUrl } from "@/lib/calendar/google";
import { publicAppUrl } from "@/lib/appUrl";
import { merkeRueckweg } from "@/lib/oauthReturn";

export const runtime = "nodejs";

export function googleRedirectUri(): string {
  return `${publicAppUrl()}/api/connections/google-calendar/callback`;
}

export async function GET(req: Request) {
  await requireExistingUser();
  await merkeRueckweg(req);
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return new Response("Google Kalender ist nicht konfiguriert (GOOGLE_CLIENT_ID/SECRET fehlen).", { status: 500 });
  }
  const state = randomBytes(16).toString("hex");
  const store = await cookies();
  store.set("google_cal_state", state, { httpOnly: true, maxAge: 600, path: "/" });
  return Response.redirect(googleAuthorizeUrl(state, googleRedirectUri()));
}
