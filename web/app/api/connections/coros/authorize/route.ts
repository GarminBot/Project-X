import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { requireExistingUser } from "@/lib/auth";
import { corosAuthorizeUrl, corosConfigured } from "@/lib/coros";
import { merkeRueckweg } from "@/lib/oauthReturn";

export const runtime = "nodejs";

export async function GET(req: Request) {
  await requireExistingUser();
  await merkeRueckweg(req);

  // Vorher abfangen statt eine tote Verbindung anlegen zu lassen: ohne
  // Zugangsdaten landet der Athlet auf COROS' Fehlerseite und weiss nicht,
  // dass das an DIESER App liegt und nicht an seinem Konto.
  if (!corosConfigured()) {
    return new Response("COROS ist nicht konfiguriert (COROS_CLIENT_ID / COROS_CLIENT_SECRET fehlen).", { status: 500 });
  }

  // COROS: state "a-z A-Z 0-9, up to 128 bytes" — Hex passt.
  const state = randomBytes(16).toString("hex");
  const store = await cookies();
  store.set("coros_oauth_state", state, { httpOnly: true, maxAge: 600, path: "/" });

  return Response.redirect(corosAuthorizeUrl(state));
}
