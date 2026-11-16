// Das Bild nach einer EIGENEN Einheit — dasselbe, das nach dem Training im
// Messenger ankommt (lib/einheitBildAblauf.ts).
//
// Wozu: das Bild entsteht sonst nur im Hintergrund, direkt nach dem Training,
// und den Verlauf holt es live bei Garmin oder Strava. Diese Adresse zeigt es
// fuer jede eigene Einheit, ohne auf das naechste Training zu warten — auch
// zum Nachpruefen, was die Rueckmeldung geschickt haette.
//
// Wie bei /api/karte/[id]: die Einheit kommt aus der Datenbank und gehoert
// nachweislich dem Angemeldeten; die Adresse sagt nur, welche.
import { requireExistingUser } from "@/lib/auth";
import { groupLikelyDuplicateActivities } from "@/lib/analyticsShaping";
import { bildNachEinheit } from "@/lib/einheitBildAblauf";
import { EINHEIT_BILD_REGEL, pruefeUndZaehle, retryAfter, sperrText } from "@/lib/rateLimit";
import { getActivityById, getAktivitaetenAmTag, getAthleteProfile, getRoutenFuerAktivitaeten, getSourceOrder } from "@/lib/repo";
import { bildTyp } from "@/lib/bildTyp";
import { imSichtfenster, ladeSicht } from "@/lib/sichtgrenze";
import { mergeGroupForCoaching, waehleSpurFuerBild } from "@/lib/sync";

export const runtime = "nodejs";
// Verlauf, Karte und Rendern brauchen zusammen einige Sekunden.
export const maxDuration = 30;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireExistingUser();

  const drossel = await pruefeUndZaehle("einheit-bild", user.sub, EINHEIT_BILD_REGEL);
  if (!drossel.erlaubt) {
    return new Response(sperrText(drossel.sperreSekunden), {
      status: 429,
      headers: { "content-type": "text/plain; charset=utf-8", ...retryAfter(drossel.sperreSekunden) },
    });
  }

  const { id } = await params;
  const row = await getActivityById(user.sub, id);
  // Hinter der Sichtgrenze (lib/sichtgrenze.ts) gibt es die Einheit in der App nicht.
  if (!row || !imSichtfenster(row.date, await ladeSicht(user.sub))) return new Response(null, { status: 404 });

  // Dieselbe Einheit aus zwei Quellen (Garmin und die Strava-Kopie) wird
  // zusammengefuehrt wie in der Rueckmeldung — sonst zeigte die Vorschau
  // andere Zahlen als das Bild im Messenger.
  const [amTag, reihenfolge, profil] = await Promise.all([
    getAktivitaetenAmTag(user.sub, row.date),
    getSourceOrder(user.sub),
    getAthleteProfile(user.sub),
  ]);
  const gruppe = groupLikelyDuplicateActivities(amTag).find((g) => g.activities.some((a) => a.id === row.id))?.activities ?? [row];
  const einheit = mergeGroupForCoaching(gruppe, reihenfolge);
  const ids = gruppe.map((a) => a.id);
  const route = waehleSpurFuerBild(einheit.id, ids, await getRoutenFuerAktivitaeten(user.sub, ids));

  const ergebnis = await bildNachEinheit({
    userId: user.sub,
    einheit,
    gruppe,
    route: route ?? null,
    einstellungen: profil.performanceSettings,
  });
  if (!ergebnis) return new Response(null, { status: 204 });

  return new Response(new Uint8Array(ergebnis.bild), {
    headers: {
      "content-type": bildTyp(ergebnis.bild).mime,
      // Privat: Gesundheitsdaten und der Ort, an dem trainiert wurde.
      "cache-control": "private, no-store",
    },
  });
}
