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
import { kurvenAusVerlauf, stimmeTempoAb, verlaufAusReihen, type Verlauf } from "./einheitVerlauf";
import { nennungDerEinheit } from "./garminNennung";
import type { Route } from "./route";
import { mitQuellenzeile, routeAlsPng } from "./routeBild";
import { belastungDerEinheit, classifySport } from "./trainingLoad";

export type Bild = { bild: Buffer; art: "einheit" | "strecke" };

/**
 * Der Verlauf der Einheit: zuerst von der Zeile, deren Zahlen im Bild stehen,
 * dann von ihren Zwillingen (dieselbe Einheit aus einer zweiten Quelle).
 *
 * Garmin (lib/garminPush.ts), Apple Health und Health Connect legen ihn in
 * derselben Form ab (activities.workout_series; die Reihen stehen bei
 * WorkoutVerlauf in db/schema.ts). Andere Quellen haben keinen, dann kommt das
 * Bild ohne Kurven.
 */
export function waehleVerlauf(einheit: BildEinheit, gruppe: BildEinheit[], serien: Map<string, WorkoutVerlauf | null>): Verlauf | null {
  for (const e of [einheit, ...gruppe.filter((g) => g.id !== einheit.id)]) {
    if (e.source !== "Garmin" && e.source !== "Apple Health" && e.source !== "Health Connect") continue;
    const v = verlaufAusReihen(serien.get(e.id) ?? null);
    if (v) return v;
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
    // Das Detail der Zeile, deren Zahlen oben stehen; fehlt es,
    // das ihres Zwillings — Runden und Zonen sind dieselben.
    // Steht an der Zeile erst die Meldung der Uhr, geht eine Aufzeichnung vor.
    const details = ids.map((id) => frisch.get(id)?.garminDetail ?? null);
    const detail: GarminActivityDetail | null = details.find(hatAufzeichnung) ?? details.find((d) => d != null) ?? null;
    const serien = new Map(ids.map((id) => [id, frisch.get(id)?.workoutSeries ?? null]));

    const e = p.einheit;
    const sollMs = e.distanceKm > 0 && e.durationMin > 0 ? (e.distanceKm * 1000) / (e.durationMin * 60) : null;
    const verlauf = stimmeTempoAb(waehleVerlauf(e, p.gruppe, serien), sollMs);
    const { kurven, dauerSek } = kurvenAusVerlauf(verlauf, classifySport(e.type));
    const daten = bildDaten({
      einheit: e,
      nennung,
      detail,
      route: p.route,
      kurven,
      dauerSek,
      belastung: belastungDerEinheit({ ...e, garminDetail: detail }, p.einstellungen),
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
