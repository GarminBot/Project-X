import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { requireExistingUser } from "@/lib/auth";
import { garminAuthorizeUrl, generatePkcePair } from "@/lib/garmin";

export const runtime = "nodejs";

export async function GET() {
  await requireExistingUser();

  if (!process.env.GARMIN_CLIENT_ID || !process.env.GARMIN_CLIENT_SECRET) {
    return new Response(
      "Garmin ist nicht konfiguriert oder deine Entwickler-Bewerbung ist noch nicht genehmigt (GARMIN_CLIENT_ID/SECRET fehlen).",
      { status: 500 },
    );
  }

  const state = randomBytes(16).toString("hex");
  const { verifier, challenge } = generatePkcePair();

  const store = await cookies();
  store.set("garmin_oauth_state", state, { httpOnly: true, maxAge: 600, path: "/" });
  store.set("garmin_pkce_verifier", verifier, { httpOnly: true, maxAge: 600, path: "/" });

  return Response.redirect(garminAuthorizeUrl(state, challenge));
}
