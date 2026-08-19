// Betriebsmeldung an den Betreiber.
//
// Bis hierher gab es KEINEN einzigen Alarm an irgendjemanden: ein Ausfall wurde
// nur bemerkt, wenn jemand /admin oeffnete oder sich ein Athlet beschwerte.
//
// Bewusst OHNE Modellaufruf und OHNE lib/deliver.ts. Der Text steht fest, und
// deliver.ts wuerde bei fehlendem Messenger auf den Web-Chat zurueckfallen und
// die Meldung als Coach-Nachricht in `coach_messages` schreiben — der Coach, der
// dem Athleten "der Hintergrund-Takt ist tot" erzaehlt, ist die falsche Stimme.
import { claimNotification, confirmNotification, getAdminTelegramZiele, releaseNotification } from "./repo";
import { sendMessage } from "./telegram";
import { todayIsoZurich } from "./time";

/**
 * Schickt eine Betriebsmeldung an jedes Admin-Konto mit verknuepftem Telegram.
 *
 * Hoechstens EINE pro Art und Tag — ueber dieselbe atomare Reservierung wie die
 * ungefragten Coach-Nachrichten. Ohne sie wuerden beide Ausloeser (Watchdog und
 * externer Tick) am selben Tag doppelt melden, und ein Dauerausfall wuerde
 * stuendlich schreiben, bis niemand mehr hinsieht.
 *
 * Gibt zurueck, ob tatsaechlich zugestellt wurde — der Aufrufer soll nicht
 * behaupten koennen, gemeldet zu haben, wenn kein Admin erreichbar war.
 */
export async function sendeOpsAlarm(art: string, text: string): Promise<boolean> {
  const ziele = await getAdminTelegramZiele();
  if (ziele.length === 0) {
    // Kein Admin mit Telegram (oder kein Bot-Token): die Meldung bleibt im
    // /admin-Banner sichtbar, statt lautlos zu verpuffen.
    console.warn(`Ops-Alarm "${art}" konnte niemandem zugestellt werden — kein Admin-Konto mit Telegram.`);
    return false;
  }

  let zugestellt = false;
  for (const ziel of ziele) {
    const schluessel = `${art}-${todayIsoZurich()}`;
    if (!(await claimNotification(ziel.userId, "ops", schluessel))) continue;
    try {
      await sendMessage(ziel.chatId, text);
      await confirmNotification(ziel.userId, "ops", schluessel);
      zugestellt = true;
    } catch (err) {
      // Reservierung zurueckgeben: ein Zustellfehler darf den Tag nicht
      // verbrennen, sonst bleibt es beim einzigen gescheiterten Versuch.
      await releaseNotification(ziel.userId, "ops", schluessel);
      console.error(`Ops-Alarm "${art}" an ${ziel.userId} fehlgeschlagen:`, err);
    }
  }
  return zugestellt;
}

/** Fester Text — was tot ist, seit wann, was dadurch ausfaellt, wie man prueft. */
export function taktAlarmText(alterMin: number | null, letzterIso: string | null, pruefUrl: string): string {
  const wann = letzterIso ? `Letzter Tick: ${letzterIso} (vor ${alterMin} Min).` : "Es ist noch NIE ein Tick angekommen.";
  return [
    "⚠️ Der Hintergrund-Takt liefert nicht mehr.",
    "",
    wann,
    "",
    "Das faellt dadurch aus:",
    "• Rückmeldung nach dem Training",
    "• geplante Erinnerungen",
    "• Gesundheits-Alarme",
    "• Trainings auf die Uhr schieben",
    "• Abholen fertiger Trainingsplan-Aufträge",
    "",
    "Die Morgennachricht kommt weiterhin, aber nur über den Vercel-Tageslauf.",
    "",
    `Prüfen: ${pruefUrl}`,
    "Meist ist es der externe Cron-Dienst — Gratis-Tarife deaktivieren einen Job nach wiederholten Fehlschlägen von selbst.",
  ].join("\n");
}
