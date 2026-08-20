import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { requireExistingUser } from "@/lib/auth";
import { whoopAuthorizeUrl } from "@/lib/whoop";
import { merkeRueckweg } from "@/lib/oauthReturn";

export const runtime = "nodejs";

export async function GET(req: Request) {
  await requireExistingUser();
  await merkeRueckweg(req);

  if (!process.env.WHOOP_CLIENT_ID || !process.env.WHOOP_CLIENT_SECRET) {
    return new Response("WHOOP ist nicht konfiguriert (WHOOP_CLIENT_ID/SECRET fehlen).", { status: 500 });
  }

  const state = randomBytes(16).toString("hex");
  const store = await cookies();
  store.set("whoop_oauth_state", state, { httpOnly: true, maxAge: 600, path: "/" });

  return Response.redirect(whoopAuthorizeUrl(state));
}
