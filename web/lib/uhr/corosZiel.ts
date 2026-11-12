// COROS als Push-Ziel — geplante Einheiten im COROS-Kalender, von dort auf
// die Uhr. Dritter Adapter auf dem zielunabhaengigen Ablauf (lib/uhr/zielPush.ts).
//
// Anders als Wahoo (zwei Kennungen, kein Upsert) und Intervals (Loeschen und
// neu Anlegen, weil eine Aenderung den Uhr-Export nicht ausloest) ist COROS
// einstufig: 6.3 "can be used to create or update", adressiert ueber unsere
// eigene, aus der Planzeile abgeleitete Id. Ein zweiter Push trifft denselben
// Eintrag — auch wenn er auf einen anderen Tag gewandert ist.
//
// Was NICHT geht, sagt COROS selbst: Einheiten in der Vergangenheit ("The
// date is not earlier than today", 6.1) und das Loeschen ausgefuehrter
// Einheiten (6.2). Beides wird hier vorab abgefangen bzw. als erledigt
// gewertet, statt gegen einen Fehlercode zu laufen.

import type { UhrZielKennungen } from "@/db/schema";
import { corosZugangFuer, type CorosZugang } from "../coros";
import { CorosSchreibFehler, loescheCorosWorkouts, pusheCorosWorkout } from "../corosSchreiben";
import { getAthleteProfile } from "../repo";
import { todayIsoIn, zeitzoneOderZurich } from "../time";
import { COROS, baueCorosWorkout, corosWorkoutId } from "./corosPlan";
import type { SchreibErgebnis, ZielAdapter } from "./zielPush";

export type CorosZielZugang = CorosZugang & { zone: string; heute: string };

export const corosZiel: ZielAdapter<CorosZielZugang> = {
  kennung: "coros",
  faehigkeiten: COROS,
  /**
   * Vierzehn Tage wie Intervals: COROS nimmt bis zu einem Jahr an, zeigt den
   * Plan im eigenen Kalender, und die Uhr holt sich daraus die naechsten
   * Einheiten. Mehr im Voraus zu schreiben hiesse, jede Neuplanung in bis zu
   * 30 Aufrufe zu verwandeln — bei 1000 Aufrufen je Minute kein Kontingent-,
   * aber ein Zeitbudget-Problem im Cron. Seit dem 12.11.2026 endet es am genau
   * geplanten Teil (zielFensterBis): die Uhr holt sich daraus ihre Einheiten.
   */
  fensterTage: 14,

  async zugang(userId) {
    try {
      const zugang = await corosZugangFuer(userId);
      const profil = await getAthleteProfile(userId);
      const zone = zeitzoneOderZurich(profil.timezone);
      return { ok: true, zugang: { ...zugang, zone, heute: todayIsoIn(zone) } };
    } catch (err) {
      return { ok: false, grund: err instanceof Error ? err.message : "COROS ist nicht verbunden." };
    }
  },

  async schreibe(zugang, auftrag, alt): Promise<SchreibErgebnis> {
    // COROS nimmt nichts an, was vor heute liegt — vorab abfangen statt 5001.
    if (auftrag.zeile.date < zugang.heute) {
      return { ok: false, error: "COROS nimmt nur heutige und kommende Tage an — diese Einheit liegt in der Vergangenheit." };
    }
    const gebaut = baueCorosWorkout(auftrag.plan, {
      plannedWorkoutId: auftrag.zeile.id,
      title: auftrag.zeile.title,
      beschreibung: auftrag.zeile.detail,
      datum: auftrag.zeile.date,
      startTime: auftrag.zeile.startTime,
      schwellen: auftrag.schwellen,
    });
    if (!gebaut.ok) return { ok: false, error: gebaut.error };

    const corosId = gebaut.workout.Id;
    // Hat ein frueherer Lauf eine ANDERE Id hinterlassen (kann nur bei einer
    // geaenderten Ableitung passieren), raeumen wir sie — sonst staenden zwei
    // Eintraege da. Bei gleicher Id ist der Push selbst das Update.
    if (alt?.corosId && alt.corosId !== corosId) {
      try {
        await entferne(zugang, alt);
      } catch (err) {
        return { ...fehler(err), kennungen: alt };
      }
    }

    try {
      await pusheCorosWorkout(zugang, gebaut.workout);
      // `datum` mitspeichern: beim Entfernen entscheidet es, ob ein
      // failIdList-Eintrag "schon vorbei" (erledigt) oder "kaputt" heisst.
      return { ok: true, kennungen: { corosId, datum: auftrag.zeile.date }, verluste: gebaut.verluste };
    } catch (err) {
      // Die Id ist abgeleitet, also auch ohne Antwort bekannt — sie geht mit,
      // damit ein halb angekommener Eintrag beim naechsten Lauf getroffen wird.
      return { ...fehler(err), kennungen: { corosId, datum: auftrag.zeile.date } };
    }
  },

  async entferne(zugang, kennungen) {
    try {
      await entferne(zugang, kennungen);
      return { ok: true };
    } catch (err) {
      return fehler(err);
    }
  },
};

async function entferne(zugang: CorosZielZugang, k: UhrZielKennungen): Promise<void> {
  const id = k.corosId;
  if (!id) return;
  const r = await loescheCorosWorkouts(zugang, [id]);
  if (r.erfolg.includes(id) || (r.erfolg.length === 0 && r.fehl.length === 0)) return;
  // COROS loescht nur, was heute oder spaeter liegt und nicht ausgefuehrt ist.
  // Ein Fehlschlag fuer einen VERGANGENEN Tag ist damit der Endzustand — der
  // Eintrag bleibt in COROS' Historie, und wir haben nichts mehr zu tun.
  if (k.datum && k.datum < zugang.heute) return;
  throw new CorosSchreibFehler(`COROS hat die Einheit ${id} nicht gelöscht (steht in failIdList).`, 200);
}

function fehler(err: unknown): { ok: false; error: string; gedrosselt?: boolean } {
  if (err instanceof CorosSchreibFehler) return { ok: false, error: err.message, gedrosselt: err.gedrosselt };
  return { ok: false, error: err instanceof Error ? err.message : "Unbekannter Fehler bei COROS." };
}

/** Fuer Anzeige und Tests: welche Id eine Planzeile bei COROS traegt. */
export { corosWorkoutId };
