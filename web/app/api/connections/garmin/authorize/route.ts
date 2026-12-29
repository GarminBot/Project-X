import { requireExistingUser } from "@/lib/auth";
import { garminAuthorizeUrl, garminOffiziellBereit } from "@/lib/garmin";
import { beginneGarminAnmeldung } from "@/lib/garminAnmeldung";
import { merkeRueckweg, oauthFehler } from "@/lib/oauthReturn";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await requireExistingUser();
  await merkeRueckweg(req);

  if (!garminOffiziellBereit()) {
    console.error("garmin authorize: GARMIN_CLIENT_ID/SECRET fehlen.");
    return oauthFehler("Die offizielle Garmin-Anbindung ist noch nicht eingerichtet.");
  }

  // Ohne Cookie: Garmin leitet auf dem Handy oft in einen anderen Browser zurueck
  // (lib/garminAnmeldung.ts).
  const { state, challenge } = beginneGarminAnmeldung(user.sub);
  return Response.redirect(garminAuthorizeUrl(state, challenge));
}
