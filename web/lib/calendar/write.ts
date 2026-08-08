// Trainings in den Kalender schreiben.
//
// Der Athlet waehlt auf /verbindungen GENAU EINEN Schreibkalender. Danach
// spiegelt jede Plan-Aenderung die naechsten Tage dorthin — automatisch, ohne
// dass er etwas anstoessen muss.
//
// IDEMPOTENZ ist hier die ganze Schwierigkeit. Ein Sync, der beim zweiten Lauf
// Duplikate erzeugt, ist schlimmer als keiner: der Athlet haette nach einer
// Woche vierzehn "Longrun"-Eintraege am selben Tag. Deshalb traegt jeder
// Termin eine aus userId und Datum ABGELEITETE Kennung — derselbe Tag ergibt
// immer dieselbe Kennung, und ein zweiter Schreibvorgang ueberschreibt statt
// anzulegen. Kein Zaehler, kein Zufall, keine gespeicherte Zuordnung, die
// auseinanderlaufen koennte.
//
// GESCHRIEBEN WIRD NUR, WAS DER ATHLET SELBST GEPLANT HAT — und bewusst OHNE
// Trainingsdetails im Titel, falls der Zielkalender ein geteilter
// Firmenkalender ist. "Training: Longrun 90 Min" reicht; Puls- und Watt-Ziele
// stehen in der App, nicht im Kalender der Kollegen.

import { createHash } from "node:crypto";
import { caldavLoeschen, caldavSchreiben } from "./caldav";
import { caldavZugang } from "./sync";
import { getPlannedWorkouts, getWriteTargetCalendar } from "../repo";
import { shiftIsoDate, todayIsoIn, zeitzoneOderZurich } from "../time";
import { getAthleteProfile } from "../repo";

/** Wie weit im Voraus gespiegelt wird. Deckt den genauen Teil des Plans ab. */
const SCHREIB_FENSTER_TAGE = 14;

/**
 * Stabile Kennung fuer den Termin eines Tages.
 *
 * Aus userId und Datum abgeleitet — nicht gespeichert. Dadurch ist sie nach
 * einem Neustart, einem Datenbank-Restore oder einem Codewechsel dieselbe, und
 * der Abgleich funktioniert auch dann noch, wenn eine Zwischentabelle fehlt.
 */
export function terminKennung(userId: string, datum: string): string {
  const h = createHash("sha256").update(`aicoach:${userId}:${datum}`).digest("hex").slice(0, 24);
  return `aicoach-${h}`;
}

export type SchreibErgebnis = { geschrieben: number; geloescht: number; fehler: string | null };

/**
 * Plan in den gewaehlten Kalender spiegeln.
 *
 * Wirft nie — ein Kalender-Problem darf weder die Planung noch eine
 * Chat-Antwort kippen. Das Ergebnis wandert in die Sync-Spur.
 */
export async function schreibePlanInKalender(userId: string): Promise<SchreibErgebnis> {
  const ziel = await getWriteTargetCalendar(userId);
  if (!ziel) return { geschrieben: 0, geloescht: 0, fehler: null };

  // Schreiben koennen derzeit nur die CalDAV-Anbieter. Bei Google und
  // Microsoft ist der Lese-Scope bewusst der kleinstmoegliche; ein
  // Schreibrecht dort zu verlangen wuerde den Zustimmungsbildschirm fuer ALLE
  // Athleten aufblaehen, auch fuer die, die gar nicht schreiben lassen wollen.
  if (ziel.provider !== "apple_calendar" && ziel.provider !== "caldav") {
    return {
      geschrieben: 0,
      geloescht: 0,
      fehler: `In ${ziel.name} kann noch nicht geschrieben werden — derzeit geht das über Apple/iCloud und CalDAV.`,
    };
  }

  try {
    const profil = await getAthleteProfile(userId);
    const zeitzone = zeitzoneOderZurich(profil.timezone);
    const heute = todayIsoIn(zeitzone);
    const bis = shiftIsoDate(heute, SCHREIB_FENSTER_TAGE);
    const z = await caldavZugang(userId, ziel.provider);
    // getPlannedWorkouts liefert den ganzen hinterlegten Plan; hier wird auf
    // das Schreibfenster gefiltert.
    const alle = await getPlannedWorkouts(userId);
    const geplant = alle.filter((g) => g.date >= heute && g.date <= bis);

    let geschrieben = 0;
    let geloescht = 0;
    // Sequenziell: ein CalDAV-Server ist kein Google-Rechenzentrum, und 14
    // parallele PUTs auf iCloud sind ein unnoetiges Risiko.
    for (let i = 0; i <= SCHREIB_FENSTER_TAGE; i++) {
      const tag = shiftIsoDate(heute, i);
      const einheit = geplant.find((g) => g.date === tag);
      const uid = terminKennung(userId, tag);

      // Ruhetag oder gar nichts geplant: einen frueher geschriebenen Termin
      // wieder entfernen. Sonst bliebe ein verschobenes Training als Leiche
      // stehen — genau der Fall, den der Athlet bei der Uhr schon gemeldet hat.
      if (!einheit || /ruhetag|frei/i.test(einheit.title)) {
        await caldavLoeschen(z, ziel.externalId, uid);
        geloescht++;
        continue;
      }

      await caldavSchreiben(z, ziel.externalId, {
        uid,
        // Ganztaegig statt zu einer erfundenen Uhrzeit: WANN der Athlet
        // trainiert, weiss die App nicht — eine geratene Zeit wuerde seinen
        // Kalender blockieren und waere schlimmer als keine Angabe.
        startDate: tag,
        startTime: null,
        // Ganztags-Ende ist EXKLUSIV (RFC 5545) — deshalb der Folgetag.
        endDate: shiftIsoDate(tag, 1),
        endTime: null,
        titel: `Training: ${einheit.title}`,
        beschreibung: einheit.detail ?? undefined,
      });
      geschrieben++;
    }
    return { geschrieben, geloescht, fehler: null };
  } catch (err) {
    return { geschrieben: 0, geloescht: 0, fehler: err instanceof Error ? err.message : "Schreiben fehlgeschlagen." };
  }
}

/** Beim Trennen oder Abwaehlen: alle von uns geschriebenen Termine entfernen. */
export async function entferneGeschriebeneTermine(userId: string): Promise<void> {
  const ziel = await getWriteTargetCalendar(userId);
  if (!ziel || (ziel.provider !== "apple_calendar" && ziel.provider !== "caldav")) return;
  try {
    const profil = await getAthleteProfile(userId);
    const heute = todayIsoIn(zeitzoneOderZurich(profil.timezone));
    const z = await caldavZugang(userId, ziel.provider);
    // Grosszuegiges Fenster: auch was vor einer Planaenderung geschrieben
    // wurde, soll verschwinden.
    for (let i = -7; i <= SCHREIB_FENSTER_TAGE + 7; i++) {
      await caldavLoeschen(z, ziel.externalId, terminKennung(userId, shiftIsoDate(heute, i)));
    }
  } catch (err) {
    // Best effort — beim Trennen ist das Token gleich ohnehin weg.
    console.error(`Kalender-Aufräumen für ${userId} fehlgeschlagen:`, err);
  }
}
