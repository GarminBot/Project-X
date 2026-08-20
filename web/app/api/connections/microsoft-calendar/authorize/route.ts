import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { requireExistingUser } from "@/lib/auth";
import { microsoftAuthorizeUrl } from "@/lib/calendar/microsoft";
import { publicAppUrl } from "@/lib/appUrl";
import { merkeRueckweg } from "@/lib/oauthReturn";

export const runtime = "nodejs";

export async function GET(req: Request) {
  await requireExistingUser();
  await merkeRueckweg(req);
  if (!process.env.MICROSOFT_CLIENT_ID || !process.env.MICROSOFT_CLIENT_SECRET) {
    return new Response("Outlook ist nicht konfiguriert (MICROSOFT_CLIENT_ID/SECRET fehlen).", { status: 500 });
  }
  const state = randomBytes(16).toString("hex");
  const store = await cookies();
  store.set("ms_cal_state", state, { httpOnly: true, maxAge: 600, path: "/" });
  return Response.redirect(microsoftAuthorizeUrl(state, `${publicAppUrl()}/api/connections/microsoft-calendar/callback`));
}
