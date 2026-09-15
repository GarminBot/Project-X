import { cookies } from "next/headers";
import { requireExistingUser } from "@/lib/auth";
import { CorosApiError, exchangeCorosCode } from "@/lib/coros";
import { oauthFehler, rueckwegUrl } from "@/lib/oauthReturn";
import { upsertConnection } from "@/lib/repo";
import { encrypt } from "@/lib/vault";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await requireExistingUser();
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  const store = await cookies();
  const erwarteterState = store.get("coros_oauth_state")?.value;
  store.delete("coros_oauth_state");

  // Lehnt der Athlet ab, kommt COROS OHNE code zurueck, nur mit state (3.1.1).
  if (!code) return oauthFehler("COROS hat die Freigabe nicht erteilt oder keinen Code zurückgegeben — bitte nochmal verbinden.");
  if (!erwarteterState || !state || state !== erwarteterState) {
    return oauthFehler("Die Rückleitung liess sich nicht prüfen — bitte nochmal verbinden.");
  }

  let token;
  try {
    token = await exchangeCorosCode(code);
  } catch (err) {
    return oauthFehler(
      err instanceof CorosApiError ? err.message : "COROS-Verbindung fehlgeschlagen — bitte später erneut versuchen.",
    );
  }

  // Die openId ist bei COROS Pflicht in JEDEM Datenaufruf und zugleich die
  // Zuordnung fuer den Push (sportDataList[].openId) — sie kommt mit dem
  // Token und liegt in externalId, wie die Nutzerkennung bei WHOOP und Wahoo.
  await upsertConnection(user.sub, "coros", {
    accessTokenEnc: encrypt(token.accessToken),
    refreshTokenEnc: encrypt(token.refreshToken),
    expiresAt: new Date(Date.now() + token.expiresIn * 1000),
    externalId: token.openId,
  });

  return Response.redirect(await rueckwegUrl({ connected: "coros" }));
}
