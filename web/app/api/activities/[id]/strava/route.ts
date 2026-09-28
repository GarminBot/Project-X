// Die Strava-Beschreibung EINER Einheit — fuer die Karte auf dem Dashboard.
//
// GET  was von uns auf Strava steht (und ob wir schreiben duerfen)
// POST { aktion: "schreiben" | "entfernen", zusatz?: string }
//
// Die Einheit darf die Garmin-Zeile sein: auf dem Dashboard steht die
// zusammengefuehrte Einheit, die Strava-Kopie sucht findeStravaZeile selbst.
// Alles Weitere (reservieren, frisch lesen, nur unseren Block tauschen) steht
// in lib/stravaBeschreibungAblauf.ts — dieselbe Stelle, die auch der Chat und
// der automatische Lauf benutzen.
//
// Kein Eintrag in proxy.ts PUBLIC_PREFIXES: die Route haengt am Session-Cookie.
import { requireExistingUser } from "@/lib/auth";
import { pruefeUndZaehle, STRAVA_TEXT_REGEL } from "@/lib/rateLimit";
import { beschreibeVonHand, stravaSicht } from "@/lib/stravaBeschreibungAblauf";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireExistingUser();
  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ lage: "keine-strava" });
  return Response.json(await stravaSicht(user.sub, id));
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireExistingUser();
  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ ok: false, meldung: "Einheit nicht gefunden." }, { status: 404 });

  let body: { aktion?: unknown; zusatz?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ ok: false, meldung: "Ungültige Anfrage." }, { status: 400 });
  }
  if (body.aktion !== "schreiben" && body.aktion !== "entfernen") {
    return Response.json({ ok: false, meldung: "Unbekannte Aktion." }, { status: 400 });
  }

  const drossel = await pruefeUndZaehle("strava-text", user.sub, STRAVA_TEXT_REGEL);
  if (!drossel.erlaubt) {
    return Response.json(
      { ok: false, meldung: `Zu viele Änderungen hintereinander — in ${Math.ceil(drossel.sperreSekunden / 60)} Minuten wieder.` },
      { status: 429 },
    );
  }

  const r = await beschreibeVonHand(
    user.sub,
    id,
    body.aktion === "entfernen"
      ? { art: "entfernen" }
      : { art: "setzen", zusatz: typeof body.zusatz === "string" ? body.zusatz : null },
  );
  return Response.json({ ...r, sicht: await stravaSicht(user.sub, id) });
}
