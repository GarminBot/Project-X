import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { upsertConnection } from "@/lib/repo";
import { exchangeSuuntoCode, SuuntoApiError } from "@/lib/suunto";
import { publicAppUrl } from "@/lib/appUrl";
import { encrypt } from "@/lib/vault";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await requireUser();
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error) {
    return Response.redirect(`${publicAppUrl()}/verbindungen?error=suunto_denied`);
  }

  const store = await cookies();
  const erwarteterState = store.get("suunto_oauth_state")?.value;
  store.delete("suunto_oauth_state");

  if (!code) {
    return new Response("Suunto hat keinen Autorisierungscode zurückgegeben.", { status: 400 });
  }

  // Zwei Faelle bewusst UNTERSCHIEDLICH behandelt, weil sie verschiedene
  // Ursachen haben und sonst als ein und derselbe Fehler erscheinen:
  //
  //  - state fehlt VOELLIG: Suunto spiegelt den Parameter nicht zurueck. Das
  //    waere kein Angriff, sondern eine Eigenheit ihrer Umsetzung (ihre
  //    Beispiel-URL fuehrt `state` nicht auf). Dann ist das Verbinden hier
  //    strukturell blockiert und der Text muss genau das sagen — sonst sucht
  //    man den Fehler stundenlang bei den Zugangsdaten.
  //  - state ist DA, passt aber nicht: genau der Fall, gegen den die Pruefung
  //    gedacht ist. Hier wird abgebrochen.
  if (!state) {
    return new Response(
      "Suunto hat den Sicherheits-Parameter (state) nicht zurückgegeben. " +
        "Damit lässt sich die Rückleitung nicht als echt prüfen, und das Verbinden wird abgebrochen. " +
        "Falls das reproduzierbar auftritt, muss der Ablauf in lib/suunto.ts angepasst werden.",
      { status: 400 },
    );
  }
  if (!erwarteterState || state !== erwarteterState) {
    return new Response("Ungültiger OAuth-State — bitte erneut versuchen.", { status: 400 });
  }

  let token;
  try {
    token = await exchangeSuuntoCode(code);
  } catch (err) {
    const text =
      err instanceof SuuntoApiError
        ? err.message
        : "Suunto-Verbindung fehlgeschlagen — bitte später erneut versuchen.";
    return Response.redirect(`${publicAppUrl()}/verbindungen?error=${encodeURIComponent(text)}`);
  }

  await upsertConnection(user.sub, "suunto", {
    accessTokenEnc: encrypt(token.access_token),
    // Anders als bei Polar gibt es hier BEIDES: Ablauf (laut Dokumentation
    // 86400 Sekunden) und ein Refresh-Token. Ohne beides waere die Verbindung
    // nach einem Tag tot, ohne dass jemand etwas falsch gemacht hat.
    refreshTokenEnc: token.refresh_token ? encrypt(token.refresh_token) : null,
    expiresAt: new Date(Date.now() + (token.expires_in ?? 86_400) * 1000),
    ...(token.user ? { externalId: String(token.user) } : {}),
  });

  return Response.redirect(`${publicAppUrl()}/verbindungen?connected=suunto`);
}
