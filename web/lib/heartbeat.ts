// Lebenszeichen des Hintergrund-Takts.
//
// Warum das ueberhaupt noetig ist: der 10-Minuten-Takt existiert NUR ausserhalb
// dieses Repos. Vercel Hobby erlaubt hoechstens einen Lauf pro Tag und Job
// (haeufigere Ausdruecke lassen das DEPLOYMENT scheitern, nicht nur den Job),
// deshalb kommt der eigentliche Takt von einem externen Cron-Dienst. Faellt der
// aus, laeuft die App weiter — nur eben ohne Rueckmeldung nach dem Training,
// ohne geplante Erinnerungen, ohne Alarme, ohne Uhr-Push und ohne das Abholen
// fertiger Plan-Batches. Von aussen sieht das aus wie ein ruhiger Tag.
//
// Diese Fehlerklasse ist hier zweimal eingetreten und beide Male erst durch eine
// Beschwerde aufgefallen (46 Minuten und einmal vier Stunden Luecke; am 08.08.
// bekamen zwei von drei Athleten tagelang keine Morgennachricht).
//
// Schreiben darf NIE werfen: ein Diagnose-Eintrag, der den Sync mitreisst, waere
// schlimmer als gar keiner.
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { systemPulse } from "@/db/schema";

// "watchdog-erwartet-seit" ist KEIN Lebenszeichen, sondern der Startpunkt der
// 36-Stunden-Uhr: der externe Tick setzt ihn einmalig, wenn es noch gar keine
// Watchdog-Zeile gibt. Ohne ihn waere "nie gelaufen" von "die Tabelle ist neu"
// nicht zu unterscheiden — und genau daraus entstand am 19.08. um 09:21 der
// erste, falsche ops-Alarm, keine zwoelf Stunden nach dem Deploy der Tabelle.
// Bewusst eine EIGENE Zeile: in die Watchdog-Zeile zu schreiben wuerde einen
// Lauf vortaeuschen, den es nie gab, und damit einen echten Ausfall verdecken.
export type PulsId = "tick-extern" | "tick-vercel" | "watchdog" | "watchdog-erwartet-seit";
export type Puls = { at: Date; note: string | null };

export async function merkePuls(id: PulsId, note?: string): Promise<void> {
  try {
    await db
      .insert(systemPulse)
      .values({ id, at: new Date(), note: note ?? null })
      .onConflictDoUpdate({ target: systemPulse.id, set: { at: new Date(), note: note ?? null } });
  } catch (err) {
    console.error(`merkePuls(${id}) fehlgeschlagen:`, err);
  }
}

export async function lesePuls(id: PulsId): Promise<Puls | null> {
  try {
    const [row] = await db.select().from(systemPulse).where(eq(systemPulse.id, id)).limit(1);
    return row ? { at: row.at, note: row.note } : null;
  } catch (err) {
    console.error(`lesePuls(${id}) fehlgeschlagen:`, err);
    return null;
  }
}

/**
 * Ab wann der externe Takt als tot gilt.
 *
 * Der Takt ist auf 10 Minuten ausgelegt. 60 Minuten lassen also fuenf
 * ausgelassene Laeufe zu, bevor Alarm ausgeloest wird — genug Luft fuer die
 * ueblichen Aussetzer eines Gratis-Cron-Dienstes, kurz genug, dass ein echter
 * Ausfall noch am selben Tag auffaellt.
 */
export const TAKT_GRENZE_MIN = 60;

/**
 * Ab wann der Watchdog selbst als tot gilt (geprueft vom externen Tick).
 *
 * Er laeuft einmal taeglich ueber Vercel Cron, und Vercel streut den Zeitpunkt
 * um bis zu 59 Minuten. 36 Stunden lassen einen ausgelassenen Tageslauf zu,
 * ohne dass die Streuung selbst schon Alarm ausloest.
 */
export const WATCHDOG_GRENZE_MIN = 36 * 60;

export function alterMinuten(puls: Puls | null, jetzt = Date.now()): number | null {
  return puls ? Math.round((jetzt - puls.at.getTime()) / 60_000) : null;
}
