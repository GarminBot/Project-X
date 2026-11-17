// Die gelernte Erholungsfaehigkeit (lib/erholungsfaehigkeit.ts) aus dem Planlauf
// (app/api/cron/plan-review): hoechstens einmal am Tag je Konto. Liest 120 Tage Gesundheit
// (28 Tage Basis vor 90 Tagen harter Tage), die Aufzeichnungen, die vergangenen Planzeilen und die
// Wettkaempfe; schreibt die Stufe ins Profil (athlete_profiles.erholung). Ohne Modell, ohne
// Nachricht, wirft nie. Zu wenige Faelle: es bleibt beim alten Stand, der nach 14 Tagen von selbst
// nicht mehr gilt (erholungWirksam).
//
// Bei Athletinnen lernt sie nichts: HRV und Ruhepuls sinken bzw. steigen in der Lutealphase von
// selbst, und allein steuern sie dort nichts (RF-01.3, zweitsignalPflicht in lib/overload.ts).
// Ein frueher gespeicherter Stand verfaellt dann nach 14 Tagen.

import type { AthleteProfile } from "./repo";
import { getErholungsAufzeichnungen, getHealthMetrics, getPastPlannedWorkouts, getPrimaryHealthSource, getRaces, updateAthleteProfile } from "./repo";
import { erholungAus, harteTageAus } from "./erholungsfaehigkeit";
import { istAthletin } from "./geschlecht";
import { shiftIsoDate, todayIsoZurich } from "./time";

export const ERHOLUNG_RUECKBLICK_TAGE = 90;

export async function pflegeErholung(userId: string, profile: Pick<AthleteProfile, "erholung" | "sex">, opt: { heute?: string } = {}): Promise<string | null> {
  try {
    const heute = opt.heute ?? todayIsoZurich();
    if (profile.erholung?.am === heute || istAthletin(profile.sex)) return null;
    const seit = shiftIsoDate(heute, -ERHOLUNG_RUECKBLICK_TAGE);
    // EINE Quelle: HRV von Garmin und Oura liegen auf verschiedenen Skalen, ein Band aus beiden
    // misst den Wechsel der Quelle statt der Erholung. Es ist die Quelle, die das Dashboard zeigt.
    const quelle = await getPrimaryHealthSource(userId);
    if (!quelle) return null;
    const [gesundheit, aufzeichnungen, vergangen, races] = await Promise.all([
      getHealthMetrics(userId, ERHOLUNG_RUECKBLICK_TAGE + 30, quelle),
      getErholungsAufzeichnungen(userId, seit),
      getPastPlannedWorkouts(userId, seit, shiftIsoDate(heute, -1)),
      getRaces(userId),
    ]);
    const harteTage = harteTageAus({
      aufzeichnungen,
      vergangen,
      wettkaempfe: races.filter((r) => r.date >= seit && r.date < heute && r.kind !== "trainingslager" && r.kind !== "rennserie").map((r) => r.date),
    });
    const neu = erholungAus({
      vorher: profile.erholung ?? null,
      tage: gesundheit.map((t) => ({ date: t.date, hrv: t.hrv ?? null, ruhepuls: t.restingHr ?? null, ruhepulsMethode: t.restingHrMethod ?? null })),
      harteTage,
      heute,
    });
    if (!neu) return null;
    await updateAthleteProfile(userId, { erholung: neu });
    return `Erholung gelernt: ${neu.stufe} (${neu.faelle} Fälle, Median ${neu.tageBisZurueck} Morgen unter dem Band)`;
  } catch (err) {
    console.error(`Erholung ${userId}:`, err);
    return null;
  }
}
