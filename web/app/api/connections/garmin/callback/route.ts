import { cookies } from "next/headers";
import { after } from "next/server";
import { requireExistingUser } from "@/lib/auth";
import { exchangeGarminCode } from "@/lib/garmin";
import { rechteText, starteVerlauf, verbindeOffiziell } from "@/lib/garminOffiziell";
import { oauthFehler, rueckwegUrl } from "@/lib/oauthReturn";

export const runtime = "nodejs";
// Beim Wechsel auf ein anderes Garmin-Konto wird hier noch die bisherige Uhr
// geraeumt (bis 20 s), danach der Verlauf angefordert.
export const maxDuration = 120;

export async function GET(req: Request) {
  const user = await requireExistingUser();
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  const store = await cookies();
  const expectedState = store.get("garmin_oauth_state")?.value;
  const verifier = store.get("garmin_pkce_verifier")?.value;
  store.delete("garmin_oauth_state");
  store.delete("garmin_pkce_verifier");

  if (error) return oauthFehler("Garmin hat die Freigabe nicht erteilt.");
  if (!code || !state || state !== expectedState || !verifier) {
    return oauthFehler("Die Rückleitung liess sich nicht prüfen — bitte nochmal verbinden.");
  }

  let ergebnis: Awaited<ReturnType<typeof verbindeOffiziell>>;
  try {
    ergebnis = await verbindeOffiziell(user.sub, await exchangeGarminCode(code, verifier));
  } catch (err) {
    console.error("garmin callback:", err instanceof Error ? err.message : err);
    return oauthFehler("Garmin hat die Verbindung nicht bestätigt — bitte später nochmal versuchen.");
  }

  after(() => starteVerlauf(user.sub));

  // Verbunden ist es in jedem Fall. Was der Athlet noch tun muss, steht dabei:
  // eine fehlende Freigabe und alte Trainings merkt er sonst erst an der Uhr.
  const hinweise: string[] = [];
  if (ergebnis.fehlendeRechte?.length) {
    hinweise.push(
      `Garmin ist verbunden, aber nicht freigegeben ist: ${rechteText(ergebnis.fehlendeRechte)}. Schalte es in Garmin Connect bei den verbundenen Apps ein.`,
    );
  }
  if (ergebnis.uhrReste > 0) {
    const n = ergebnis.uhrReste;
    hinweise.push(
      `${n} ältere${n === 1 ? "s" : ""} Training${n === 1 ? "" : "s"} liess${n === 1 ? "" : "en"} sich nicht von der Uhr entfernen — bitte in Garmin Connect löschen, sonst steht es dort doppelt.`,
    );
  }
  if (hinweise.length === 0) return Response.redirect(await rueckwegUrl({ connected: "garmin" }));
  return Response.redirect(await rueckwegUrl({ connected: "garmin", error: hinweise.join(" ") }));
}
