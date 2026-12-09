// Die Antwort auf die Frage vor dem naechsten Essplan (lib/essplanFrage.ts) ohne
// Modell — derselbe Weg wie die Fahrtag-Rueckfrage (lib/fahrtagAntwort.ts),
// aufgerufen vom Messenger (lib/chatbot.ts) und vom Web-Chat
// (app/api/coach/route.ts) vor allem anderen.
//
// Nur die zwei Knoepfe («Vorkochen», «Jeden Tag frisch», auch getippt), nur
// solange die Frage die juengste Frage ist (danach gehoert die Antwort zum
// Coach, lib/engines/quickReply.ts fragtNach) und nur bis zum Starttag des
// Plans, nach dem sie fragt. Jede andere Antwort («Vorkochen, und am Samstag
// kommen Gaeste») geht an den Coach: er stellt die Kochweise mit
// manage_meal_plan (einstellen) ein und merkt den Rest (wunsch).

import { addCoachMessage, getAthleteProfile, getCoachMessages } from "./repo";
import { fragtNach } from "./engines/quickReply";
import { ohneSprachMarker } from "./telegramDatei";
import { todayIsoIn } from "./time";
import { kochweiseVon, mergeVorlieben, type Kochweise } from "./essplan";
import { essplanFrageMarkerStart, kochweiseAntwortText, leseKochweiseAntwort } from "./essplanFrage";
import { ladeEssplanFuerStart, speichereEssplanEinstellung } from "./essplanRepo";

export type EssplanFrageAntwort = { text: string; art: Kochweise };

/** So weit zurueck wird nach der Frage gesucht — sie kommt am Vortag, eine Woche reicht. */
const SUCHE_TAGE = 8;

/**
 * Nimmt diese Nachricht als Antwort auf die Frage vor dem naechsten Plan —
 * oder gibt null zurueck, dann laeuft alles wie bisher. Speichert Frage und
 * Antwort selbst.
 */
export async function beantworteEssplanFrage(userId: string, eingang: string): Promise<EssplanFrageAntwort | null> {
  const gewaehlt = leseKochweiseAntwort(ohneSprachMarker(eingang));
  if (gewaehlt == null) return null;

  const coach = (await getCoachMessages(userId, SUCHE_TAGE, 40)).filter((m) => m.role === "assistant");
  let i = -1;
  let start: string | null = null;
  coach.forEach((m, k) => {
    const s = essplanFrageMarkerStart(m.content);
    if (s) {
      i = k;
      start = s;
    }
  });
  if (i < 0 || start == null) return null;
  // Fragt eine spaetere Nachricht etwas, gehoert die Antwort zu ihr.
  if (coach.slice(i + 1).some((m) => fragtNach(m.content))) return null;

  const profil = await getAthleteProfile(userId);
  const heute = todayIsoIn(profil.timezone);
  const tag: string = start;
  // Nach dem Starttag ist der Plan laengst da — dann kennt der Coach die Lage besser.
  if (tag < heute) return null;

  const vorher = kochweiseVon(profil.ernaehrungVorlieben);
  await speichereEssplanEinstellung(userId, { vorlieben: mergeVorlieben(profil.ernaehrungVorlieben, { kochweise: gewaehlt }) });
  const planDa = (await ladeEssplanFuerStart(userId, tag)) != null;

  const text = kochweiseAntwortText({ gewaehlt, unveraendert: vorher === gewaehlt, start: tag, heute, planDa });
  await addCoachMessage(userId, "user", eingang);
  await addCoachMessage(userId, "assistant", text);
  try {
    const { revalidatePath } = await import("next/cache");
    revalidatePath("/ernaehrung");
  } catch {
    // Ausserhalb eines Requests (Tests) gibt es nichts zu erneuern.
  }
  return { text, art: gewaehlt };
}
