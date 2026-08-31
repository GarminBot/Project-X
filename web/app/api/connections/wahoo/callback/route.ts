import { cookies } from "next/headers";
import { requireExistingUser } from "@/lib/auth";
import { upsertConnection } from "@/lib/repo";
import { encrypt } from "@/lib/vault";
import { exchangeWahooCode, fetchWahooUserId, wahooGueltigBis, WahooApiError } from "@/lib/wahoo";
import { oauthFehler, rueckwegUrl } from "@/lib/oauthReturn";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await requireExistingUser();
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error) return oauthFehler("Wahoo hat die Freigabe nicht erteilt.");

  const store = await cookies();
  const erwarteterState = store.get("wahoo_oauth_state")?.value;
  store.delete("wahoo_oauth_state");

  if (!code) {
    return oauthFehler("Wahoo hat keinen Autorisierungscode zurückgegeben — bitte nochmal verbinden.");
  }
  if (!erwarteterState || !state || state !== erwarteterState) {
    return oauthFehler("Die Rückleitung liess sich nicht prüfen — bitte nochmal verbinden.");
  }

  let token;
  try {
    token = await exchangeWahooCode(code);
  } catch (err) {
    return oauthFehler(
      err instanceof WahooApiError ? err.message : "Wahoo-Verbindung fehlgeschlagen — bitte später erneut versuchen.",
    );
  }

  // OHNE ERNEUERUNGS-TOKEN IST DIE VERBINDUNG NACH ZWEI STUNDEN TOT.
  //
  // Das ist bei Wahoo kein Randfall, sondern die Regel: das Zugriffs-Token
  // lebt laut Dokumentation 7200 Sekunden. Fehlt das Erneuerungs-Token, wurde
  // fast sicher der Scope `offline_data` nicht erteilt — und dann ist es
  // ehrlicher, das JETZT zu sagen, als den Athleten in eine Verbindung laufen
  // zu lassen, die am selben Nachmittag aufhoert zu liefern.
  if (!token.refresh_token) {
    return oauthFehler(
      "Wahoo hat kein Erneuerungs-Token ausgestellt. Der Zugriff würde nach zwei Stunden ablaufen, " +
        "deshalb wurde die Verbindung nicht angelegt. Bitte beim Verbinden alle angefragten Berechtigungen bestätigen.",
    );
  }

  // Wahoos Nutzerkennung ist die Zuordnung fuer den Webhook (er nennt
  // user.id). Scheitert der Abruf, ist das kein Grund, das Verbinden
  // abzubrechen — der Sync laeuft auch ohne, nur der Webhook nicht.
  let externalId: string | null = null;
  try {
    externalId = await fetchWahooUserId(token.access_token);
  } catch (err) {
    console.error("[wahoo] Nutzerkennung nicht lesbar:", err);
  }

  await upsertConnection(user.sub, "wahoo", {
    accessTokenEnc: encrypt(token.access_token),
    refreshTokenEnc: encrypt(token.refresh_token),
    expiresAt: wahooGueltigBis(token),
    ...(externalId ? { externalId } : {}),
  });

  return Response.redirect(await rueckwegUrl({ connected: "wahoo" }));
}
