// Die Antwort auf die Fahrtag-Rueckfrage (lib/fahrtagPlanB.ts) ohne Modell — derselbe Weg wie
// die Bewertung (lib/bewertungAntwort.ts), aufgerufen vom Messenger (lib/chatbot.ts) und vom
// Web-Chat (app/api/coach/route.ts) vor allem anderen.
//
// Nur die zwei Knoepfe («Klappt», «Klappt nicht», auch getippt), nur solange die Frage die
// juengste Frage ist (danach gehoert die Antwort zum Coach, lib/engines/quickReply.ts fragtNach)
// und nur fuer einen Fahrtag, der noch kommt. Gespeichert wird in der Struktur
// (lib/verfuegbarkeit.ts); eine Absage legt den Fahrtag um: ein fester MX-Termin faellt an dem
// Datum aus, und seine Woche wird umgeplant. Jede andere Antwort («klappt leider nur am Morgen»)
// geht an den Coach, der sie mit update_athlete_settings (fahrtagVerfuegbarkeit) festhaelt.

import { addCoachMessage, getAthleteProfile, getCoachMessages, updateAthleteProfile } from "./repo";
import { fragtNach } from "./engines/quickReply";
import { imGespraech } from "./planProtokoll";
import { ohneSprachMarker } from "./telegramDatei";
import { FAHRTAG_FRAGE_TAGE_VORHER, fahrtagMarkerDatum } from "./fahrtagPlanB";
import { mxFixAusfall, mxFixZurueck, setzeVerfuegbarkeit, verfuegbarkeitAm } from "./verfuegbarkeit";
import { weekdayShortZurich, zurichDayKey } from "./time";

export type FahrtagAntwort = { text: string; art: "klappt" | "klappt-nicht" };

/** «Klappt» → true, «Klappt nicht» → false, sonst null. Satzzeichen und Emoji am Rand zaehlen nicht. */
export function leseFahrtagAntwort(eingang: string): boolean | null {
  const t = eingang
    .trim()
    .toLowerCase()
    .replace(/^[^a-zäöü]+|[^a-zäöü]+$/gu, "")
    .replace(/\s+/g, " ");
  if (t === "klappt") return true;
  if (t === "klappt nicht") return false;
  return null;
}

const kurz = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

export function fahrtagAntwortText(datum: string, moeglich: boolean): string {
  return moeglich
    ? `Gut, dann bleibt der Fahrtag am ${kurz(datum)} im Plan.`
    : `Danke. Dann fällt der Fahrtag am ${kurz(datum)} aus, und ich plane die Woche neu: Den Reiz holst du auf dem Rad oder auf dem Ergometer, die Technik kommt beim nächsten Fahrtag zuerst. In ein paar Minuten steht der neue Plan unter «Plan».`;
}

/**
 * Nimmt diese Nachricht als Antwort auf die Fahrtag-Rueckfrage — oder gibt null zurueck, dann
 * laeuft alles wie bisher. Speichert Frage und Antwort selbst.
 */
export async function beantworteFahrtagFrage(userId: string, eingang: string, jetzt = new Date()): Promise<FahrtagAntwort | null> {
  const moeglich = leseFahrtagAntwort(ohneSprachMarker(eingang));
  if (moeglich == null) return null;

  const coach = (await getCoachMessages(userId, FAHRTAG_FRAGE_TAGE_VORHER + 1, 40)).filter((m) => m.role === "assistant");
  let i = -1;
  let datum: string | null = null;
  coach.forEach((m, k) => {
    const d = fahrtagMarkerDatum(m.content);
    if (d) {
      i = k;
      datum = d;
    }
  });
  if (i < 0 || datum == null) return null;
  // Fragt eine spaetere Nachricht etwas, gehoert die Antwort zu ihr.
  if (coach.slice(i + 1).some((m) => fragtNach(m.content))) return null;
  const heute = zurichDayKey(jetzt);
  const tag: string = datum;
  if (tag < heute) return null;

  const profil = await getAthleteProfile(userId);
  const vorher = verfuegbarkeitAm(profil.verfuegbarkeit, tag);
  const verfuegbarkeit = setzeVerfuegbarkeit(profil.verfuegbarkeit, [{ datum: tag, sport: "mx", moeglich, grund: null, am: jetzt.toISOString(), quelle: "frage" }], heute);
  const skelett = moeglich ? mxFixZurueck(profil.trainingSkeleton, tag) : mxFixAusfall(profil.trainingSkeleton, tag);
  await updateAthleteProfile(userId, { verfuegbarkeit, ...(skelett ? { trainingSkeleton: skelett } : {}) });

  const text = fahrtagAntwortText(tag, moeglich);
  await addCoachMessage(userId, "user", eingang);
  await addCoachMessage(userId, "assistant", text);

  // Neu planen bei einer Absage, und wenn eine Absage zurueckgenommen wird. Scheitert der
  // Anstoss, holt ihn die Planpflege nach (planRefreshNeed, verfuegbarkeitGeaendertAm).
  if (!moeglich || vorher?.moeglich === false) {
    try {
      const { deferPlanRegeneration, deferUmplanung } = await import("./plan");
      await imGespraech(async () => {
        // Eine Absage betrifft ihre Woche. Eine zurueckgenommene laesst keine Spur, an der die Umplanung sie faende.
        if (moeglich) deferPlanRegeneration(userId, "Fahrtag doch möglich");
        else deferUmplanung(userId, "Fahrtag abgesagt");
      });
    } catch (err) {
      console.error(`Fahrtag-Antwort ${userId}: Neuaufbau nicht angestossen — die Planpflege holt ihn nach:`, err);
    }
  }
  return { text, art: moeglich ? "klappt" : "klappt-nicht" };
}
