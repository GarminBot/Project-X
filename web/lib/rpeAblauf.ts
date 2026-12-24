// Ein RPE des Athleten eintragen: mit Herkunft (R-146) und mit der einen Rueckfrage, wenn die Zahl
// nicht zum Puls passt (R-130). Die Regeln stehen rein in lib/rpePruefung.ts, hier nur das Laden
// und Schreiben — fuer die Knoepfe (Telegram, WhatsApp, Web), die getippte Zahl und das Werkzeug.

import { getActivityById, getAthleteProfile, updateActivityFeedback } from "./repo";
import { neueRpeQuelle, rpeGegenPuls, rpeRueckfrage, type RpeQuelle, type RpeUnpassend } from "./rpePruefung";

type Weg = Exclude<RpeQuelle, "bestaetigt">;

/**
 * Was gilt fuer eine Zahl, die jetzt kommt? Faellt die Pruefung aus, wird trotzdem gespeichert:
 * die Angabe des Athleten ist mehr wert als unsere Rueckfrage.
 */
export async function pruefeNeuesRpe(
  userId: string,
  activityId: string,
  wert: number,
  weg: Weg,
): Promise<{ quelle: RpeQuelle; unpassend: RpeUnpassend | null }> {
  try {
    const [einheit, profil] = await Promise.all([getActivityById(userId, activityId), getAthleteProfile(userId)]);
    if (!einheit) return { quelle: weg, unpassend: null };
    const s = profil.performanceSettings;
    const quelle = neueRpeQuelle(einheit, wert, weg, s);
    return { quelle, unpassend: quelle === "bestaetigt" ? null : rpeGegenPuls({ ...einheit, rpe: wert, rpeSource: quelle }, s) };
  } catch (err) {
    console.error(`RPE ${activityId}: Abgleich mit dem Puls fehlgeschlagen, die Zahl wird ohne ihn gespeichert:`, err);
    return { quelle: weg, unpassend: null };
  }
}

/**
 * Eine Zahl eintragen. `ok: false` heisst: diese Einheit gibt es nicht (mehr). `rueckfrage` ist der
 * fertige Satz, wenn die Zahl nicht zum Puls passt und noch nicht bestaetigt ist.
 */
export async function bewerteEinheit(userId: string, activityId: string, wert: number, weg: "chat" | "knopf"): Promise<{ ok: boolean; rueckfrage: string | null }> {
  const { quelle, unpassend } = await pruefeNeuesRpe(userId, activityId, wert, weg);
  const ok = await updateActivityFeedback(userId, activityId, { rpe: wert, rpeSource: quelle });
  return { ok, rueckfrage: ok && unpassend ? rpeRueckfrage(unpassend) : null };
}

/** Rueckfrage samt Skala darunter — als eigene Nachricht in Telegram und WhatsApp. */
export function rueckfrageMitSkala(rueckfrage: string, activityId: string): string {
  return `${rueckfrage}\n\n[[rpe: ${activityId}]]`;
}
