import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { requireExistingUser } from "@/lib/auth";
import { wahooAuthorizeUrl, wahooConfigured } from "@/lib/wahoo";
import { merkeRueckweg } from "@/lib/oauthReturn";

export const runtime = "nodejs";

export async function GET(req: Request) {
  await requireExistingUser();
  await merkeRueckweg(req);

  // Vorher abfangen statt eine tote Verbindung anlegen zu lassen: ohne
  // Zugangsdaten laeuft der Athlet in Wahoos Fehlerseite und weiss nicht, dass
  // das an DIESER App liegt und nicht an seinem Konto.
  if (!wahooConfigured()) {
    return new Response("Wahoo ist nicht konfiguriert (WAHOO_CLIENT_ID / WAHOO_CLIENT_SECRET fehlen).", {
      status: 500,
    });
  }

  const state = randomBytes(16).toString("hex");
  const store = await cookies();
  store.set("wahoo_oauth_state", state, { httpOnly: true, maxAge: 600, path: "/" });

  return Response.redirect(wahooAuthorizeUrl(state));
}
