// Der Autorisierungs-Endpunkt des MCP: hierher schickt Claude (oder ChatGPT,
// Cursor …) den Browser des Athleten. Eine Route, damit jede Weiche eine
// echte HTTP-Umleitung ist (lib/mcp/autorisieren.ts). Oeffentlich
// (lib/oeffentlichePfade.ts, Praefix /api/mcp/oauth/): hier gibt es oft noch
// keine Sitzung. Athletendaten liest die Route keine — nur, OB jemand
// angemeldet ist und eingewilligt hat.
import { publicAppUrl } from "@/lib/appUrl";
import { getCurrentUser } from "@/lib/auth";
import { autorisierungsAntwort } from "@/lib/mcp/autorisieren";
import { getAthleteProfile } from "@/lib/repo";

export const runtime = "nodejs";

export function GET(req: Request) {
  return autorisierungsAntwort(req, {
    basis: publicAppUrl(),
    sitzung: getCurrentUser,
    eingewilligt: async (userId) => {
      try {
        return Boolean((await getAthleteProfile(userId)).einwilligungAm);
      } catch {
        // Kein Profil (Google-Neuling ohne Konto): die Seite fuehrt ueber /willkommen.
        return true;
      }
    },
    sicher: process.env.NODE_ENV === "production",
  });
}
