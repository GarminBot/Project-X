// POST /api/marketing/arbeiter/ende {laufId, zusammenfassung, fehler?} — der
// Lauf ist fertig; neue Vorschlaege gehen gleich als Freigabe an Telegram.
import { arbeiterAnfrage, leseJson } from "@/lib/marketing/arbeiterAnfrage";
import { beendeLauf } from "@/lib/marketing/arbeiter";

export const maxDuration = 60;

export async function POST(req: Request) {
  return arbeiterAnfrage(req, async () => {
    const b = await leseJson(req);
    return beendeLauf({ laufId: b.laufId, zusammenfassung: b.zusammenfassung, fehler: b.fehler });
  });
}
