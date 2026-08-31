// Der Rueckruf von Google — und die Stelle, an der die Einladungsschranke
// auch fuer OAuth greift.
//
// ── WARUM DAS HIER ENTSCHEIDEND IST ────────────────────────────────────────
// Bei der Anmeldung mit Passwort steht der Einladungscode vor dem Anlegen, in
// unserer eigenen Registrierungs-Route. Bei OAuth gibt es diese Route nicht:
// Supabase legt den Eintrag in auth.users an, sobald Google zurueckmeldet.
// Ohne die Weiche unten koennte sich jeder mit einem Google-Konto
// registrieren, und die Einladungscodes waeren wertlos.
//
// Die Sitzung entsteht hier zwar — sie ist aber wertlos, solange keine Zeile
// in public.users existiert: requireExistingUser findet nichts und laesst
// niemanden durch. Erst /willkommen kann daraus ein Konto machen, und nur
// gegen einen gueltigen Code.
import { publicAppUrl } from "@/lib/appUrl";
import { googleRueckruf } from "@/lib/supabase/oauth";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const fehler = url.searchParams.get("error");
  const basis = publicAppUrl();

  // Wer bei Google abbricht, kommt mit ?error zurueck. Das ist kein Fehler
  // unsererseits und braucht keine Fehlermeldung, nur den Weg zurueck.
  if (fehler || !code) {
    return Response.redirect(new URL("/login", basis), 303);
  }

  const lage = await googleRueckruf(code);
  if (lage.art === "fehler") {
    return Response.redirect(new URL("/login?fehler=google", basis), 303);
  }
  if (lage.art === "bekannt") {
    return Response.redirect(new URL("/", basis), 303);
  }
  // Neu: erst die Einladungsschranke, dann ein Konto.
  return Response.redirect(new URL("/willkommen", basis), 303);
}
