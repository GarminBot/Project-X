// Kalenderdaten fuer den Coach-Kontext laden.
//
// Eine Funktion, damit alle Aufrufer dieselbe Sicht bekommen — und damit die
// Freigabe-Pruefung nirgends vergessen werden kann: `getCalendarEvents` liest
// per Konstruktion nur aus freigegebenen Kalendern (Join auf readEnabled).

import { getAllCalendars, getCalendarEvents } from "../repo";
import { shiftIsoDate, todayIsoIn, zeitzoneOderZurich } from "../time";
import { KALENDER_FENSTER_TAGE } from "./sync";
import type { RenderTermin } from "./render";

export type KalenderKontext = {
  termine: RenderTermin[];
  heute: string;
  tage: number;
  freigegeben: number;
  gesamt: number;
};

/**
 * Gibt `null` zurueck, wenn der Athlet ueberhaupt keinen Kalender verbunden hat
 * — dann entsteht auch kein Block und es kostet keine Tokens.
 */
export async function ladeKalenderFuerKontext(
  userId: string,
  zeitzone?: string | null,
): Promise<KalenderKontext | null> {
  const alle = await getAllCalendars(userId);
  if (alle.length === 0) return null;

  const tz = zeitzoneOderZurich(zeitzone);
  const heute = todayIsoIn(tz);
  const bis = shiftIsoDate(heute, KALENDER_FENSTER_TAGE);
  const termine = await getCalendarEvents(userId, heute, bis);

  return {
    termine: termine.map((t) => ({
      startDate: t.startDate,
      startTime: t.startTime,
      endDate: t.endDate,
      endTime: t.endTime,
      allDay: t.allDay,
      busy: t.busy,
      title: t.title,
    })),
    heute,
    tage: KALENDER_FENSTER_TAGE,
    freigegeben: alle.filter((k) => k.readEnabled).length,
    gesamt: alle.length,
  };
}
