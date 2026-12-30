// Die Rad-Bestwerte (lib/leistungskurve.ts) aus dem Planlauf (app/api/cron/plan-review): je Lauf
// und Konto hoechstens zwei Fahrten mit Leistung der letzten 90 Tage, deren Kurve noch fehlt. Der
// Watt-Verlauf liegt bei Garmin, Apple Health und Health Connect in der Datenbank
// (activities.workout_series). Strava-Fahrten zaehlen nicht (lib/stravaGrenze.ts).
//
// Ohne brauchbaren Verlauf steht eine leere Kurve da: die Fahrt gilt als gerechnet. Scheitert das
// Lesen, bleibt sie offen fuer den naechsten Lauf. Ohne Modell, wirft nie.

import type { Leistungskurve, WorkoutVerlauf } from "@/db/schema";
import { getBildDetails, getEinheitenMitLeistung, setzeLeistungskurve } from "./repo";
import { classifySport } from "./trainingLoad";
import { BESTWERTE_TAGE, leistungskurveAus } from "./leistungskurve";
import { verlaufAusReihen, type Verlauf } from "./einheitVerlauf";
import { shiftIsoDate, todayIsoZurich } from "./time";

export const KURVEN_JE_LAUF = 2;

type Einheit = Awaited<ReturnType<typeof getEinheitenMitLeistung>>[number];

export function quelleDerKurve(source: string): Leistungskurve["quelle"] | null {
  if (source === "Garmin") return "garmin";
  if (source === "Apple Health" || source === "Health Connect") return "apple";
  return null;
}

/** Welche Einheiten die Pflege holt: Fahrten mit Leistung, deren Kurve noch fehlt, die neueste zuerst. */
export function kandidatenFuerKurve(einheiten: readonly Einheit[]): Einheit[] {
  return einheiten
    .filter((e) => !e.hatKurve && classifySport(e.type) === "ride" && quelleDerKurve(e.source) != null)
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Der Verlauf — null ohne Daten, undefined, wenn das Lesen scheiterte (dann spaeter nochmal). */
async function leseVerlauf(userId: string, e: Einheit): Promise<Verlauf | null | undefined> {
  try {
    const serie: WorkoutVerlauf | null = (await getBildDetails(userId, [e.id])).get(e.id)?.workoutSeries ?? null;
    return verlaufAusReihen(serie);
  } catch (err) {
    console.warn(`[leistungskurve] ${e.source} ${e.id}: Verlauf nicht gelesen: ${err instanceof Error ? err.message : String(err)}`);
    return undefined;
  }
}

export async function pflegeLeistungskurven(userId: string, opt: { heute?: string; max?: number; bisMs?: number } = {}): Promise<string | null> {
  try {
    const heute = opt.heute ?? todayIsoZurich();
    const kandidaten = kandidatenFuerKurve(await getEinheitenMitLeistung(userId, shiftIsoDate(heute, -BESTWERTE_TAGE)));
    if (kandidaten.length === 0) return null;
    let mit = 0;
    let ohne = 0;
    let offen = 0;
    for (const e of kandidaten.slice(0, opt.max ?? KURVEN_JE_LAUF)) {
      if (opt.bisMs != null && Date.now() > opt.bisMs) break;
      const verlauf = await leseVerlauf(userId, e);
      if (verlauf === undefined) {
        offen++;
        continue;
      }
      const kurve = leistungskurveAus(verlauf, quelleDerKurve(e.source)!);
      await setzeLeistungskurve(userId, e.id, kurve);
      if (Object.keys(kurve.bestwerte).length > 0) mit++;
      else ohne++;
    }
    const rest = kandidaten.length - mit - ohne;
    return `Leistungskurven: ${mit} gerechnet, ${ohne} ohne brauchbaren Verlauf${offen ? `, ${offen} nicht gelesen` : ""}, ${rest} offen`;
  } catch (err) {
    console.error(`Leistungskurve ${userId}:`, err);
    return null;
  }
}
