import { cookies } from "next/headers";
import { requireExistingUser } from "@/lib/auth";
import { upsertConnection } from "@/lib/repo";
import { exchangePolarCode, PolarApiError, registerPolarUser } from "@/lib/polar";
import { encrypt } from "@/lib/vault";
import { oauthFehler, rueckwegUrl } from "@/lib/oauthReturn";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await requireExistingUser();
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error) {
    return oauthFehler("Polar hat die Freigabe nicht erteilt.");
  }

  const store = await cookies();
  const expectedState = store.get("polar_oauth_state")?.value;
  store.delete("polar_oauth_state");

  if (!code || !state || state !== expectedState) {
    return oauthFehler("Die Rückleitung liess sich nicht prüfen — bitte nochmal verbinden.");
  }

  let token;
  try {
    token = await exchangePolarCode(code);
  } catch (err) {
    console.error("polar callback:", err);
    return oauthFehler("Polar hat die Verbindung nicht bestätigt — bitte später nochmal versuchen.");
  }

  // ZWEITER PFLICHTSCHRITT, den Strava/WHOOP/Oura nicht kennen: ohne
  // Registrierung bei unserem Client liefert Polar für diesen Athleten
  // überhaupt keine Daten. Deshalb hier und nicht erst beim ersten Sync — ein
  // Fehler soll sofort sichtbar sein, nicht als leere Datenlage auftauchen.
  //
  // Die Polar-Nutzer-ID kommt bevorzugt aus der Token-Antwort (x_user_id);
  // fehlt sie dort, liefert sie die Registrierungs-Antwort (polar-user-id).
  // Sie wird gebraucht, um den Athleten bei einem späteren Trennen wieder
  // abzumelden.
  let polarUserId = token.x_user_id != null ? String(token.x_user_id) : null;
  try {
    const registrierung = await registerPolarUser(token.access_token, user.sub);
    if (registrierung.status === "registriert") polarUserId = polarUserId ?? registrierung.polarUserId;
    // "bereits-registriert" (409) trägt keine ID im Body, und es gibt keinen
    // Endpunkt, der sie ohne ID nachschlagen könnte. Bleibt sie deshalb leer,
    // lässt sich der Athlet beim Trennen nicht abmelden — und Polar sperrt
    // dann jede erneute Registrierung mit derselben member-id. Sichtbar
    // protokollieren statt stillschweigend hinnehmen.
    else if (!polarUserId) {
      console.warn(
        `Polar: Athlet ${user.sub} war schon registriert und die Token-Antwort enthielt kein x_user_id — ` +
          "ohne Polar-Nutzer-ID kann das Trennen ihn nicht abmelden.",
      );
    }
  } catch (err) {
    // Fehlende Einwilligungen (403) sind der häufigste Fall und nur vom
    // Athleten selbst zu beheben — der Text aus lib/polar.ts sagt genau das.
    const text =
      err instanceof PolarApiError
        ? err.message
        : "Polar-Registrierung fehlgeschlagen — bitte später erneut versuchen.";
    return oauthFehler(text);
  }

  await upsertConnection(user.sub, "polar", {
    accessTokenEnc: encrypt(token.access_token),
    // Bewusst KEIN refreshTokenEnc und KEIN expiresAt: Polar stellt kein
    // Refresh-Token aus, das Access-Token bleibt gültig bis zum Widerruf.
    // Ein gesetztes Ablaufdatum würde den Sync einen Refresh versuchen
    // lassen, den es hier gar nicht gibt.
    refreshTokenEnc: null,
    expiresAt: null,
    ...(polarUserId ? { externalId: polarUserId } : {}),
  });

  return Response.redirect(await rueckwegUrl({ connected: "polar" }));
}
