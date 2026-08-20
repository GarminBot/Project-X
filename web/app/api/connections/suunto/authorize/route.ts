import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { requireExistingUser } from "@/lib/auth";
import { suuntoAuthorizeUrl, suuntoConfigured } from "@/lib/suunto";
import { merkeRueckweg } from "@/lib/oauthReturn";

export const runtime = "nodejs";

export async function GET(req: Request) {
  await requireExistingUser();
  await merkeRueckweg(req);

  // Drei Werte, nicht zwei: Suunto verlangt zusaetzlich zum OAuth-Paar einen
  // Abonnement-Schluessel fuer das Azure-Gateway. Fehlt der, laeuft das
  // Verbinden zwar durch, aber JEDER spaetere Datenabruf endet in einem 403 —
  // deshalb hier abfangen statt den Athleten in eine tote Verbindung laufen zu
  // lassen.
  if (!suuntoConfigured()) {
    return new Response(
      "Suunto ist nicht konfiguriert (SUUNTO_CLIENT_ID / SUUNTO_CLIENT_SECRET / SUUNTO_SUBSCRIPTION_KEY fehlen).",
      { status: 500 },
    );
  }

  const state = randomBytes(16).toString("hex");
  const store = await cookies();
  store.set("suunto_oauth_state", state, { httpOnly: true, maxAge: 600, path: "/" });

  return Response.redirect(suuntoAuthorizeUrl(state));
}
