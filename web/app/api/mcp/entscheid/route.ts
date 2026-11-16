// Der Klick auf „Erlauben“ oder „Ablehnen“ auf /mcp/verbinden.
//
// Hinter der Anmeldung (der Proxy schickt ohne Sitzung auf /login). Eine
// Route statt einer Server Action, weil das Ziel eine fremde Adresse ist —
// claude.ai, chatgpt.com, oder ein Programm auf diesem Computer
// (http://localhost:…, cursor://…). Ein 303 fuehrt jeder Browser aus, auch
// zu einem eigenen Schema einer App. Regeln in lib/mcp/zustimmung.ts.
import { publicAppUrl } from "@/lib/appUrl";
import { requireExistingUser } from "@/lib/auth";
import { auftragLoeschenKopf } from "@/lib/mcp/autorisieren";
import { mcpTabellenFehlen } from "@/lib/mcp/oauthRepo";
import { entscheideZustimmung, vonUnsererSeite } from "@/lib/mcp/zustimmung";

export const runtime = "nodejs";

export async function POST(req: Request): Promise<Response> {
  if (!vonUnsererSeite(req)) return new Response("Anfrage nicht von Sniixx.", { status: 403 });
  const user = await requireExistingUser();
  const form = await req.formData();
  const felder = { get: (n: string) => (typeof form.get(n) === "string" ? (form.get(n) as string) : null) };
  try {
    const r = await entscheideZustimmung({
      userId: user.sub,
      felder,
      erlauben: form.get("entscheid") === "erlauben",
      schreiben: form.get("schreiben") === "on",
    });
    // Der Auftrag ist erledigt — das Cookie geht mit (lib/mcp/autorisieren.ts),
    // sonst fuehrte das Dashboard noch einmal hierher zurueck.
    const loeschen = auftragLoeschenKopf(process.env.NODE_ENV === "production");
    if (r.art === "fehler") {
      return new Response(null, { status: 303, headers: { Location: new URL(`/ki?fehler=${encodeURIComponent(r.text)}`, publicAppUrl()).toString(), "Set-Cookie": loeschen } });
    }
    return new Response(null, { status: 303, headers: { Location: r.ziel, "Cache-Control": "no-store", "Set-Cookie": loeschen } });
  } catch (err) {
    console.error("[MCP] Zustimmung fehlgeschlagen:", err);
    const text = mcpTabellenFehlen(err) ? "Der MCP wird gerade eingerichtet. Versuch es später noch einmal." : "Das hat nicht geklappt. Starte die Verbindung in der App noch einmal.";
    return Response.redirect(new URL(`/ki?fehler=${encodeURIComponent(text)}`, publicAppUrl()), 303);
  }
}
