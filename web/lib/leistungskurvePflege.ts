// Die Rad-Bestwerte (lib/leistungskurve.ts) aus dem Planlauf (app/api/cron/plan-review): je Lauf
// und Konto hoechstens zwei Fahrten mit Leistung der letzten 90 Tage, deren Kurve noch fehlt. Der
// Watt-Verlauf kommt von dort, wo die Fahrt herkommt: Garmin (details, verdichtet auf
// GARMIN_PUNKTE), Strava (Streams, nur mit Leistungsmesser, `device_watts`), Apple Health und
// Health Connect aus der Datenbank (activities.workout_series). Der Verlauf wird nicht gespeichert,
// nur die Bestwerte (siehe lib/einheitVerlauf.ts, warum). Eine Strava-Fahrt, die eine Kopie einer
// Fahrt aus einer anderen Quelle ist (gleicher Tag, aehnliche Dauer), holt sie nicht.
//
// Ohne brauchbaren Verlauf steht eine leere Kurve da: die Fahrt gilt als geholt und kostet keinen
// Abruf mehr. Scheitert der Abruf, bleibt sie offen fuer den naechsten Lauf. Ohne Modell, wirft nie.

import type { Leistungskurve, WorkoutVerlauf } from "@/db/schema";
import { istOffiziell } from "./garminWeg";
import { getBildDetails, getConnectionOhneToken, getEinheitenMitLeistung, setzeLeistungskurve } from "./repo";
import { classifySport } from "./trainingLoad";
import { BESTWERTE_TAGE, leistungskurveAus } from "./leistungskurve";
import { verlaufAusApple, verlaufAusGarmin, verlaufAusStrava, type Verlauf } from "./einheitVerlauf";
import { shiftIsoDate, todayIsoZurich } from "./time";

export const KURVEN_JE_LAUF = 2;
/** Garmin verdichtet den Verlauf: 2000 Punkte sind bei drei Stunden rund alle 5 Sekunden einer. */
export const GARMIN_PUNKTE = 2000;
const ABRUF_FRIST_MS = 8000;

type Einheit = Awaited<ReturnType<typeof getEinheitenMitLeistung>>[number];

/** Wie weit die Dauer einer Strava-Kopie abweichen darf: Strava zaehlt die Bewegungszeit. */
export const KOPIE_DAUER_ANTEIL = 0.25;

export function quelleDerKurve(source: string): Leistungskurve["quelle"] | null {
  if (source === "Garmin") return "garmin";
  if (source === "Strava") return "strava";
  if (source === "Apple Health" || source === "Health Connect") return "apple";
  return null;
}

/**
 * Ist diese Strava-Fahrt die Kopie einer Fahrt aus einer anderen Quelle (Garmin laedt zu Strava
 * hoch)? Gleicher Tag und aehnliche Dauer. Am 17.11.2026 waren 105 der 190 offenen Fahrten
 * solche Kopien: jede haette Stravas Kontingent fuer die ganze App belastet, fuer dieselben Werte.
 */
function istStravaKopie(e: Einheit, andere: readonly Einheit[]): boolean {
  const d = e.durationMin ?? 0;
  return andere.some((o) => {
    const od = o.durationMin ?? 0;
    return o.date === e.date && d > 0 && od > 0 && Math.abs(d - od) <= KOPIE_DAUER_ANTEIL * Math.max(d, od);
  });
}

/** Welche Einheiten die Pflege holt: Fahrten mit Leistungsmesser ohne Kurve, Garmin und Apple vor Strava, keine Strava-Kopie. */
export function kandidatenFuerKurve(einheiten: readonly Einheit[]): Einheit[] {
  const fahrten = einheiten.filter((e) => classifySport(e.type) === "ride" && quelleDerKurve(e.source) != null);
  const nichtStrava = fahrten.filter((e) => e.source !== "Strava");
  return fahrten
    .filter((e) => !e.hatKurve && (e.source !== "Strava" || (e.deviceWatts === true && !istStravaKopie(e, nichtStrava))))
    // Dieselbe Fahrt kommt oft aus zwei Quellen, und Strava zaehlt gegen das Kontingent der ganzen App.
    .sort((a, b) => Number(a.source === "Strava") - Number(b.source === "Strava") || b.date.localeCompare(a.date));
}

function mitFrist<T>(versprechen: Promise<T>): Promise<T | undefined> {
  let uhr: ReturnType<typeof setTimeout> | undefined;
  const frist = new Promise<undefined>((fertig) => {
    uhr = setTimeout(() => fertig(undefined), ABRUF_FRIST_MS);
  });
  return Promise.race([versprechen, frist]).finally(() => clearTimeout(uhr));
}

/** Der Verlauf — null ohne Daten, undefined, wenn der Abruf scheiterte (dann spaeter nochmal). */
async function holeVerlauf(userId: string, e: Einheit): Promise<Verlauf | null | undefined> {
  try {
    if (e.source === "Apple Health" || e.source === "Health Connect") {
      const serie: WorkoutVerlauf | null = (await getBildDetails(userId, [e.id])).get(e.id)?.workoutSeries ?? null;
      return verlaufAusApple(serie);
    }
    if (e.source === "Garmin") {
      const serie: WorkoutVerlauf | null = (await getBildDetails(userId, [e.id])).get(e.id)?.workoutSeries ?? null;
      if (serie) return verlaufAusApple(serie);
      if (istOffiziell(await getConnectionOhneToken(userId, "garmin"))) return null;
      const { garminAktivitaetsId } = await import("./garminActivityDetail");
      const id = garminAktivitaetsId(e.externalId);
      if (!id) return null;
      const { garminRawGetAny } = await import("./garminConnect");
      const antwort = await mitFrist(
        garminRawGetAny(userId, `/activity-service/activity/${id}/details`, { maxChartSize: String(GARMIN_PUNKTE), maxPolylineSize: "0" }),
      );
      return antwort === undefined ? undefined : verlaufAusGarmin(antwort, (e.durationMin ?? 0) * 60);
    }
    if (e.source === "Strava") {
      if (!e.externalId || !/^\d+$/.test(e.externalId)) return null;
      const { frischesToken } = await import("./anbieterZugang");
      const { stravaRawGet } = await import("./strava");
      const token = await frischesToken(userId, "strava");
      const antwort = await mitFrist(stravaRawGet<unknown>(`/activities/${e.externalId}/streams?keys=time,watts&key_by_type=true`, token, "Leistungskurve"));
      return antwort === undefined ? undefined : verlaufAusStrava(antwort);
    }
    return null;
  } catch (err) {
    console.warn(`[leistungskurve] ${e.source} ${e.id}: Verlauf nicht geholt: ${err instanceof Error ? err.message : String(err)}`);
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
      const verlauf = await holeVerlauf(userId, e);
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
    return `Leistungskurven: ${mit} gerechnet, ${ohne} ohne brauchbaren Verlauf${offen ? `, ${offen} Abruf gescheitert` : ""}, ${rest} offen`;
  } catch (err) {
    console.error(`Leistungskurve ${userId}:`, err);
    return null;
  }
}
