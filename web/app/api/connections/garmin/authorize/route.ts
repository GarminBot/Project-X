import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { requireExistingUser } from "@/lib/auth";
import { garminAuthorizeUrl, garminOffiziellBereit, generatePkcePair } from "@/lib/garmin";
import { merkeRueckweg, oauthFehler } from "@/lib/oauthReturn";

export const runtime = "nodejs";

export async function GET(req: Request) {
  await requireExistingUser();
  await merkeRueckweg(req);

  if (!garminOffiziellBereit()) {
    console.error("garmin authorize: GARMIN_CLIENT_ID/SECRET fehlen.");
    return oauthFehler("Die offizielle Garmin-Anbindung ist noch nicht eingerichtet.");
  }

  const state = randomBytes(16).toString("hex");
  const { verifier, challenge } = generatePkcePair();

  const store = await cookies();
  // "lax" ausdruecklich: Garmin leitet mit einem gewoehnlichen Seitenaufruf
  // zurueck, dabei kommt das Cookie mit — bei einem fremden Formular nicht.
  const kopf = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 600, path: "/" } as const;
  store.set("garmin_oauth_state", state, kopf);
  store.set("garmin_pkce_verifier", verifier, kopf);

  return Response.redirect(garminAuthorizeUrl(state, challenge));
}
