import { after } from "next/server";
import { requireExistingUser } from "@/lib/auth";
import { einwilligungsAdresse } from "@/lib/einwilligung";
import { exchangeGarminCode } from "@/lib/garmin";
import { pruefeGarminAnmeldung } from "@/lib/garminAnmeldung";
import { rechteText, starteVerlauf, verbindeOffiziell } from "@/lib/garminOffiziell";
import { zielOhneEinrichtung } from "@/lib/mcp/einstieg";
import { oauthFehler, rueckwegUrl } from "@/lib/oauthReturn";
import { getAthleteProfile } from "@/lib/repo";

export const runtime = "nodejs";
// Beim Wechsel vom Passwort-Weg wird hier noch die Uhr geraeumt (bis 20 s),
// danach der Verlauf angefordert.
export const maxDuration = 120;

// «Kam nicht zustande» stimmt immer. «Ist nicht verbunden» waere falsch, wenn eine
// frueher eingerichtete Verbindung (alter Weg oder schon offiziell) weiterlaeuft.
const ABGEBROCHEN = {
  unlesbar: "Die Antwort von Garmin liess sich nicht prüfen, die Verbindung kam nicht zustande. Bitte versuch es noch einmal.",
  "anderes Konto":
    "Hier ist ein anderes Sniixx-Konto angemeldet als beim Start, die Verbindung mit Garmin kam nicht zustande. Melde dich mit dem richtigen Konto an und verbinde Garmin dort noch einmal.",
  abgelaufen: "Das hat zu lange gedauert, die Verbindung mit Garmin kam nicht zustande. Bitte versuch es noch einmal.",
  "ohne Freigabe": "Garmin hat die Freigabe nicht erteilt, die Verbindung kam nicht zustande. Zum Verbinden musst du bei Garmin zustimmen.",
} as const;

/**
 * Jeder Abbruch steht im Protokoll. Bis zum 29.12.2026 schrieb diese Route keine
 * Zeile, und warum eine Umstellung scheiterte, liess sich nur erraten. Von der
 * Adresse steht nur da, welche dieser Angaben sie trug, nie ein Wert (Code von Garmin).
 */
function abbruch(grund: keyof typeof ABGEBROCHEN, url: URL): Promise<Response> {
  const angaben = ["code", "state", "error", "error_description"].filter((k) => url.searchParams.has(k));
  console.warn(`garmin callback: abgebrochen (${grund}), Angaben: ${angaben.join(", ") || "keine"}`);
  return oauthFehler(ABGEBROCHEN[grund]);
}

/** Wohin nach dem Verbinden: ohne gemerkten Rueckweg zurueck in die Einrichtung, falls sie noch laeuft. */
async function zurueck(userId: string, params: Record<string, string>): Promise<Response> {
  const profil = await getAthleteProfile(userId);
  const inEinrichtung = !profil.coachIntroCompleted && (await zielOhneEinrichtung(userId, profil)) === "/einrichten";
  const ziel = new URL(await rueckwegUrl(params, inEinrichtung ? "/einrichten?schritt=geraete" : undefined));
  // Wer sich fuer diese Rueckkehr erst anmelden musste, kam an der Einwilligung
  // vorbei (zielStattStartseite, lib/anmeldeZiel.ts). Das "+" kennt ihr Ziel nicht.
  const einwilligung = einwilligungsAdresse(profil, ziel.pathname + ziel.search.replaceAll("+", "%20"));
  return Response.redirect(einwilligung ? new URL(einwilligung, ziel) : ziel);
}

export async function GET(req: Request) {
  const user = await requireExistingUser();
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  if (!code || url.searchParams.has("error")) return abbruch("ohne Freigabe", url);

  const anmeldung = pruefeGarminAnmeldung(user.sub, url.searchParams.get("state"));
  if ("grund" in anmeldung) return abbruch(anmeldung.grund, url);

  let ergebnis: Awaited<ReturnType<typeof verbindeOffiziell>>;
  try {
    ergebnis = await verbindeOffiziell(user.sub, await exchangeGarminCode(code, anmeldung.verifier));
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
  return zurueck(user.sub, hinweise.length === 0 ? { connected: "garmin" } : { connected: "garmin", error: hinweise.join(" ") });
}
