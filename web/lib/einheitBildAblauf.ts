/**
 * Das Bild nach der Einheit, von der Zeile bis zum fertigen JPEG — mit dem
 * bisherigen Streckenbild als Rueckfall.
 *
 * Zwei Aufrufer: die Rueckmeldung nach dem Training (lib/sync.ts) und die
 * Vorschau einer eigenen Einheit (app/api/einheit-bild/[id]). Beide bekommen
 * so dasselbe Bild — eine zweite Zusammenstellung waere die Stelle, an der
 * Vorschau und Telegram auseinanderlaufen.
 *
 * WIRFT NIE. Jeder Fehler endet beim Streckenbild oder bei null: das Bild
 * kommt NACH der Nachricht, und eine Nachricht darf an ihm nie scheitern.
 */
import type { GarminActivityDetail, PerformanceSettings, WorkoutVerlauf } from "@/db/schema";
import { einheitAlsBild } from "./einheitBild";
import { bildDaten, hatBildInhalt, type BildEinheit } from "./einheitBildDaten";
import { hatAufzeichnung } from "./einheitDetail";
import { kurvenAusVerlauf, stimmeTempoAb, verlaufAusApple, verlaufAusGarmin, verlaufAusStrava, type Verlauf } from "./einheitVerlauf";
import { nennungDerEinheit } from "./garminNennung";
import type { Route } from "./route";
import { mitQuellenzeile, routeAlsPng } from "./routeBild";
import { belastungDerEinheit, classifySport } from "./trainingLoad";

export type Bild = { bild: Buffer; art: "einheit" | "strecke" };

/**
 * Wie lange ein Anbieter fuer den Verlauf Zeit hat. Danach kommt das Bild
 * ohne Kurven — es haengt im selben Hintergrundlauf wie die Nachricht
 * (app/api/cron/activity-check, 50 s Zeitbudget).
 */
const VERLAUF_FRIST_MS = 8000;

/**
 * Wie viele Messpunkte Garmin schicken soll. 400 auf 180 Scheiben Raster
 * (lib/einheitVerlauf.ts RASTER) sind gut zwei je Scheibe; die Antwort bleibt
 * dabei klein (das Live-Werkzeug holt 200).
 */
const GARMIN_PUNKTE = 400;

function mitFrist<T>(versprechen: Promise<T>): Promise<T | null> {
  let uhr: ReturnType<typeof setTimeout> | undefined;
  const frist = new Promise<null>((fertig) => {
    uhr = setTimeout(() => fertig(null), VERLAUF_FRIST_MS);
  });
  return Promise.race([versprechen, frist]).finally(() => clearTimeout(uhr));
}

/** Der Verlauf EINER Zeile — je nach Quelle aus der Datenbank, von Garmin oder von Strava. */
async function verlaufDerZeile(userId: string, e: BildEinheit, serie: WorkoutVerlauf | null): Promise<Verlauf | null> {
  // Health Connect speichert seinen Verlauf in derselben Form wie die
  // iOS-App (activities.workout_series, Reihen heartRate/power/speed/distance).
  if (e.source === "Apple Health" || e.source === "Health Connect") return verlaufAusApple(serie);
  if (e.source === "Garmin") {
    // Offiziell verbunden liegt der Verlauf schon hier (lib/garminPush.ts).
    // Aeltere Einheiten haben keinen; der Abruf unten lehnt ein offizielles
    // Konto selbst ab (restoreGarminSession), eine zweite Abfrage braucht es nicht.
    if (serie) return verlaufAusApple(serie);
    const { garminAktivitaetsId } = await import("./garminActivityDetail");
    const id = garminAktivitaetsId(e.externalId);
    if (!id) return null;
    const { garminRawGetAny } = await import("./garminConnect");
    const antwort = await garminRawGetAny(userId, `/activity-service/activity/${id}/details`, {
      maxChartSize: String(GARMIN_PUNKTE),
      maxPolylineSize: "0",
    });
    return verlaufAusGarmin(antwort, e.durationMin * 60);
  }
  if (e.source === "Strava") {
    if (!e.externalId || !/^\d+$/.test(e.externalId)) return null;
    const { frischesToken } = await import("./anbieterZugang");
    const { stravaRawGet } = await import("./strava");
    const token = await frischesToken(userId, "strava");
    const antwort = await stravaRawGet<unknown>(
      `/activities/${e.externalId}/streams?keys=time,heartrate,velocity_smooth,watts,altitude&key_by_type=true`,
      token,
      "Verlauf fürs Bild",
    );
    return verlaufAusStrava(antwort);
  }
  return null;
}

/**
 * Der Verlauf der Einheit: zuerst von der Zeile, deren Zahlen im Bild stehen,
 * dann von ihren Zwillingen (dieselbe Einheit aus einer zweiten Quelle).
 * Faellt Garmin aus, traegt die Strava-Kopie dieselbe Kurve.
 */
export async function holeVerlauf(
  userId: string,
  einheit: BildEinheit,
  gruppe: BildEinheit[],
  serien: Map<string, WorkoutVerlauf | null>,
): Promise<Verlauf | null> {
  const reihenfolge = [einheit, ...gruppe.filter((g) => g.id !== einheit.id)];
  for (const e of reihenfolge) {
    try {
      const v = await mitFrist(verlaufDerZeile(userId, e, serien.get(e.id) ?? null));
      if (v) return v;
    } catch (err) {
      console.warn(`[einheitBild] Verlauf von ${e.source} nicht geholt: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return null;
}

/**
 * Das Bild — oder das Streckenbild, wenn es scheitert, oder null, wenn es
 * nichts zu zeigen gibt (eine von Hand erfasste Einheit ohne Messwerte).
 *
 * `route` kommt vom Aufrufer, frisch gelesen und nach waehleSpurFuerBild
 * gewaehlt (lib/sync.ts) — die Regel steht dort und hat ihre Tests.
 */
export async function bildNachEinheit(p: {
  userId: string;
  einheit: BildEinheit & { rpe?: number | null };
  gruppe: BildEinheit[];
  route: Route | null;
  einstellungen: PerformanceSettings | null | undefined;
}): Promise<Bild | null> {
  // Garmin als Quelle steht auf JEDEM dieser Bilder, auch auf dem Rueckfall: sie
  // werden weitergeleitet und tragen dann nichts ausser sich selbst. Das Geraet
  // kennt erst das frisch gelesene Detail; bis dahin steht hier "Garmin".
  const nennungMit = (detail: (id: string) => unknown) => {
    const [fuehrend, ...weitere] = [p.einheit, ...p.gruppe].map((z) => ({ source: z.source, garminDetail: detail(z.id) }));
    return nennungDerEinheit(fuehrend, weitere);
  };
  let nennung = nennungMit(() => null);
  try {
    const ids = [p.einheit.id, ...p.gruppe.map((g) => g.id).filter((id) => id !== p.einheit.id)];
    const { getBildDetails } = await import("./repo");
    const frisch = await getBildDetails(p.userId, ids);
    nennung = nennungMit((id) => frisch.get(id)?.garminDetail);
    // Das Detail der Zeile, deren Zahlen oben stehen; fehlt es (Strava zuerst
    // gewaehlt), das ihres Zwillings — Runden und Zonen sind dieselben.
    // Steht an der Zeile erst die Meldung der Uhr, geht eine Aufzeichnung vor.
    const details = ids.map((id) => frisch.get(id)?.garminDetail ?? null);
    const detail: GarminActivityDetail | null = details.find(hatAufzeichnung) ?? details.find((d) => d != null) ?? null;
    const serien = new Map(ids.map((id) => [id, frisch.get(id)?.workoutSeries ?? null]));

    const e = p.einheit;
    const sollMs = e.distanceKm > 0 && e.durationMin > 0 ? (e.distanceKm * 1000) / (e.durationMin * 60) : null;
    const verlauf = stimmeTempoAb(await holeVerlauf(p.userId, e, p.gruppe, serien), sollMs);
    const { kurven, dauerSek } = kurvenAusVerlauf(verlauf, classifySport(e.type));
    const daten = bildDaten({
      einheit: e,
      nennung,
      detail,
      route: p.route,
      kurven,
      dauerSek,
      belastung: belastungDerEinheit(e, p.einstellungen),
    });
    if (!hatBildInhalt(daten)) return null;
    const jpeg = await einheitAlsBild(daten);
    if (jpeg) return { bild: jpeg, art: "einheit" };
  } catch (err) {
    console.warn(`[einheitBild] Bild nach der Einheit gescheitert: ${err instanceof Error ? err.message : String(err)}`);
  }
  // Rueckfall: das Streckenbild wie bis zum 24.10.2026.
  const strecke = p.route ? await routeAlsPng(p.route) : null;
  const bild = strecke && nennung ? await mitQuellenzeile(strecke, nennung) : strecke;
  return bild ? { bild, art: "strecke" } : null;
}
