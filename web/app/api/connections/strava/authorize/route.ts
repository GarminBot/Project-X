import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { requireExistingUser } from "@/lib/auth";
import { stravaAuthorizeUrl } from "@/lib/strava";
import { merkeRueckweg, oauthFehler } from "@/lib/oauthReturn";
import { STRAVA_VOLL_TEXT, stravaPlaetzeFrei } from "@/lib/stravaKapazitaet";

export const runtime = "nodejs";

export async function GET(req: Request) {
  await requireExistingUser();
  await merkeRueckweg(req);

  if (!process.env.STRAVA_CLIENT_ID || !process.env.STRAVA_CLIENT_SECRET) {
    return new Response("Strava ist nicht konfiguriert (STRAVA_CLIENT_ID/SECRET fehlen).", { status: 500 });
  }

  // Kein Platz mehr: sagen, statt den Athleten durch Stravas Zustimmung zu
  // schicken, an deren Ende die Ablehnung steht. Ein Datenbankfehler sperrt
  // nicht — dann entscheidet Strava, und der Rueckweg fängt die Ablehnung.
  if ((await stravaPlaetzeFrei().catch(() => null)) === 0) return oauthFehler(STRAVA_VOLL_TEXT);

  const state = randomBytes(16).toString("hex");
  const store = await cookies();
  store.set("strava_oauth_state", state, { httpOnly: true, maxAge: 600, path: "/" });

  return Response.redirect(stravaAuthorizeUrl(state));
}
