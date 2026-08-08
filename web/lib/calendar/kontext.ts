// Kalenderdaten fuer den Coach-Kontext laden.
//
// Eine Funktion, damit alle Aufrufer dieselbe Sicht bekommen — und damit die
// Freigabe-Pruefung nirgends vergessen werden kann: `getCalendarEvents` liest
// per Konstruktion nur aus freigegebenen Kalendern (Join auf readEnabled).

import { getAllCalendars, getCalendarEvents } from "../repo";
import { shiftIsoDate, todayIsoIn, zeitzoneOderZurich } from "../time";
import { KALENDER_FENSTER_TAGE } from "./sync";
import type { RenderTermin } from "./render";
import { belastbar, erkenneAbwesenheiten, type Abwesenheit, type TerminEingabe } from "../engines/travel";

export type KalenderKontext = {
  termine: RenderTermin[];
  heute: string;
  tage: number;
  freigegeben: number;
  gesamt: number;
  /** Nur belastbare Funde — "unsicher" wird hier nicht weitergereicht. */
  abwesenheiten: Abwesenheit[];
};

/**
 * Gespeicherte Termine in die Eingabe der Reise-Erkennung uebersetzen.
 *
 * Die Datenbank haelt Datum und Uhrzeit als TEXT in LOKALER Zeit (bewusst:
 * ein Ganztags-Termin hat keine Uhrzeit und keine Zone). Die Erkennung
 * rechnet mit Date-Objekten, also wird hier auf Mittag verankert statt auf
 * Mitternacht — dadurch kann keine Zeitumstellung und keine Zonen-Rundung
 * den Tag um eins verschieben.
 */
function alsTerminEingabe(t: RenderTermin): TerminEingabe {
  const anker = (datum: string, zeit: string | null) =>
    new Date(`${datum}T${zeit ?? "12:00"}:00Z`);
  return {
    title: t.title ?? "",
    startAt: anker(t.startDate, t.startTime),
    endAt: anker(t.endDate, t.endTime),
    allDay: t.allDay,
    // "busy: false" heisst frei — das ist kein Abwesenheitssignal. Ein
    // eigenes "oof"-Feld speichern wir nicht; Microsofts showAs wird beim
    // Normalisieren bereits auf busy abgebildet.
    showAs: t.busy ? "busy" : "free",
  };
}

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

  const renderTermine: RenderTermin[] = termine.map((t) => ({
    startDate: t.startDate,
    startTime: t.startTime,
    endDate: t.endDate,
    endTime: t.endTime,
    allDay: t.allDay,
    busy: t.busy,
    title: t.title,
  }));

  return {
    termine: renderTermine,
    heute,
    tage: KALENDER_FENSTER_TAGE,
    freigegeben: alle.filter((k) => k.readEnabled).length,
    gesamt: alle.length,
    // Regelbasiert, kein Modellaufruf. "unsicher" wird hier weggefiltert:
    // eine falsche Reise-Erinnerung ist teurer als eine ausgebliebene — sie
    // untergraebt das Vertrauen in alle folgenden.
    abwesenheiten: belastbar(erkenneAbwesenheiten(renderTermine.map(alsTerminEingabe), { zeitzone: tz })),
  };
}
