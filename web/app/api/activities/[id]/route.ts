// EINE Einheit fuer die Detailkarte im Dashboard, mit allem, was die Karte zeigt.
//
// Die Liste, die das Dashboard bekommt, ist seit dem Egress-Umbau schlank
// (siehe getActivities in lib/repo.ts): Runden, Kraftsaetze, Segmente und die
// Coach-Einordnung tragen nur die DETAIL_ZEILEN neuesten Zeilen. Klickt der
// Athlet eine aeltere an, holt die Karte sie hier nach. Dieselbe Zeile aus
// derselben Tabelle — der Tresor bleibt die eine Wahrheit, nur der Zeitpunkt
// des Ladens ist ein anderer.
//
// Kein Eintrag in proxy.ts PUBLIC_PREFIXES: die Route haengt am Session-Cookie
// wie jede Seite; ein fremder Aufruf landet auf /login.
import { requireExistingUser } from "@/lib/auth";
import { getEinheitFuerKarte } from "@/lib/repo";
import { imSichtfenster, ladeSicht } from "@/lib/sichtgrenze";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireExistingUser();
  const { id } = await params;
  const row = await getEinheitFuerKarte(user.sub, id);
  // Hinter der Sichtgrenze (lib/sichtgrenze.ts) gibt es die Einheit in der App nicht.
  if (!row || !imSichtfenster(row.date, await ladeSicht(user.sub))) return Response.json({ error: "Einheit nicht gefunden." }, { status: 404 });
  return Response.json(row);
}
