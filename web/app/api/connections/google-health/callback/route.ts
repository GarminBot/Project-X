import { cookies } from "next/headers";
import { requireExistingUser } from "@/lib/auth";
import { exchangeGoogleHealthCode, fetchGoogleHealthIdentity, GoogleHealthApiError, GOOGLE_HEALTH_SCOPES } from "@/lib/googleHealth";
import { upsertConnection } from "@/lib/repo";
import { encrypt } from "@/lib/vault";
import { oauthFehler, rueckwegUrl } from "@/lib/oauthReturn";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await requireExistingUser();
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  if (url.searchParams.get("error")) {
    return oauthFehler("Google hat die Freigabe nicht erteilt.");
  }

  const store = await cookies();
  const erwartet = store.get("google_health_oauth_state")?.value;
  store.delete("google_health_oauth_state");
  if (!code || !state || state !== erwartet) {
    return oauthFehler("Die Rückleitung liess sich nicht prüfen — bitte nochmal verbinden.");
  }

  let token;
  try {
    token = await exchangeGoogleHealthCode(code);
  } catch (err) {
    console.error("google-health callback:", err);
    const text = err instanceof GoogleHealthApiError ? err.message : "Google hat die Verbindung nicht bestätigt — bitte später nochmal versuchen.";
    return oauthFehler(text);
  }

  // Google laesst den Athleten einzelne Haken abwaehlen. Fehlt einer, liefe
  // der Sync in 403-Fehler, die auf /verbindungen wie ein Defekt aussehen —
  // deshalb hier pruefen und die fehlenden Bereiche beim Namen nennen.
  const erteilt = new Set((token.scope ?? "").split(/\s+/).filter(Boolean));
  const fehlend = GOOGLE_HEALTH_SCOPES.filter((s) => erteilt.size > 0 && !erteilt.has(s));
  if (fehlend.length > 0) {
    const namen = fehlend.map((s) => s.split("googlehealth.")[1]?.replace(".readonly", "") ?? s);
    return oauthFehler(`Google Health: bitte beim Verbinden ALLE Haken setzen — es fehlten ${namen.join(", ")}.`);
  }

  // Die healthUserId: Zuordnung der Webhook-Nachrichten. Best-effort — fehlt
  // sie, traegt der erste Sync sie nach.
  let healthUserId: string | null = null;
  try {
    healthUserId = (await fetchGoogleHealthIdentity(token.access_token)).healthUserId;
  } catch (err) {
    console.warn("google-health callback: Identitaet nicht abrufbar:", err);
  }

  // Ohne Refresh-Token waere die Verbindung nach einer Stunde tot. Google
  // gibt eines nur mit access_type=offline&prompt=consent — beides steht in
  // der Autorisierungs-URL; kommt trotzdem keines, ist das ein Fehler, den
  // der Athlet sehen muss, nicht eine Verbindung, die stumm stirbt.
  if (!token.refresh_token) {
    return oauthFehler("Google hat kein dauerhaftes Zugriffsrecht ausgestellt — bitte nochmal verbinden und die Freigabe bestätigen.");
  }

  await upsertConnection(user.sub, "google_health", {
    accessTokenEnc: encrypt(token.access_token),
    refreshTokenEnc: encrypt(token.refresh_token),
    expiresAt: new Date(Date.now() + token.expires_in * 1000),
    ...(healthUserId ? { externalId: healthUserId } : {}),
  });

  return Response.redirect(await rueckwegUrl({ connected: "google_health" }));
}
