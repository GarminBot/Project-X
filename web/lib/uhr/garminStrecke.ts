// Eine Strecke fuer Garmins offizielle Courses API.
//
// Der Netzteil steht in lib/garminStrecke.ts. REINE FUNKTIONEN: kein Netz, keine
// Datenbank.
//
// ── WAS WIR AUS DER LINIE MACHEN ───────────────────────────────────────────
//  - Sie wird in gleichen Schritten neu abgetastet. So ist sie ueberall gleich
//    dicht und bleibt begrenzt gross, ob die Datei des Veranstalters alle zwei
//    Kilometer einen Punkt hat oder die Radrunde 400 km lang ist.
//  - Hoehen gehen ganz oder gar nicht mit (baueStreckenspur, lib/gpx.ts). Sind
//    Auf- und Abstieg unbekannt, schicken wir 0.
//
// Garmins Dokumente sind vertraulich und gehoeren nicht ins Repo.
import type { WettkampfEckdaten } from "@/db/schema";
import { GELAENDE_HM_PRO_KM } from "../gelaendeRegeln";
import { kumulierteDistanz, leseStreckenspur, type GpxPunkt, type Streckenprofil, type Streckenspur } from "../gpx";
import { hmBereich, hoehenmeterAb, hoehenmeterAuf, type HmEinheit } from "../hoehenmeter";
import { dekodierePolyline, MIN_ABSTAND_M, type Route } from "../route";
import { classifySport } from "../trainingLoad";

type Streckenart = "RUNNING" | "TRAIL_RUNNING" | "HIKING" | "ROAD_CYCLING" | "GRAVEL_CYCLING" | "MOUNTAIN_BIKING" | "OTHER";

export type GarminStrecke = {
  courseName: string;
  description: string;
  activityType: Streckenart;
  distance: number;
  elevationGain: number;
  elevationLoss: number;
  coordinateSystem: "WGS84";
  geoPoints: { latitude: number; longitude: number; elevation?: number }[];
};

/** Duenner schicken wir keine Linie: sie schnitte sonst die Kurven. */
const MAX_ABSTAND_M = 95;
const MAX_PUNKTE = 10_000;
/** Auf der Uhr steht der Name in einer Zeile. */
const MAX_NAME = 50;

/** Diese Strecke kann nicht auf die Uhr — die Meldung ist der Text fuer den Athleten. */
export class StreckenFehler extends Error {}

const rund = (v: number, stellen: number) => Math.round(v * 10 ** stellen) / 10 ** stellen;
/** Nach Zeichen, nicht nach Einheiten: ein halbes Emoji waere kein gueltiger Text. */
const kurz = (t: string, max: number) => [...t.trim()].slice(0, max).join("").trim();
const datum = (iso: string) => iso.split("-").reverse().join(".");

function tasteAb(linie: GpxPunkt[]): GarminStrecke["geoPoints"] {
  const weg = kumulierteDistanz(linie);
  const laenge = weg[weg.length - 1];
  if (!(laenge > 0)) throw new StreckenFehler("Zu dieser Strecke fehlt die Linie.");
  // So dicht, wie wir die Linie speichern; bei sehr langen Strecken weiter.
  const schritte = Math.min(MAX_PUNKTE - 1, Math.ceil(laenge / MIN_ABSTAND_M));
  if (laenge / schritte > MAX_ABSTAND_M) throw new StreckenFehler(`Mit ${Math.round(laenge / 1000)} km ist die Strecke zu lang für die Uhr.`);

  const punkte: GarminStrecke["geoPoints"] = [];
  let j = 1;
  for (let k = 0; k <= schritte; k++) {
    const soll = (laenge * k) / schritte;
    while (j < linie.length - 1 && weg[j] < soll) j++;
    const [a, b] = [linie[j - 1], linie[j]];
    const t = weg[j] > weg[j - 1] ? Math.min(1, (soll - weg[j - 1]) / (weg[j] - weg[j - 1])) : 1;
    punkte.push({
      latitude: rund(a.lat + (b.lat - a.lat) * t, 6),
      longitude: rund(a.lon + (b.lon - a.lon) * t, 6),
      ...(a.ele !== null && b.ele !== null ? { elevation: rund(a.ele + (b.ele - a.ele) * t, 1) } : {}),
    });
  }
  return punkte;
}

export type RennenFuerUhr = {
  name: string;
  date: string;
  sport: string;
  eckdaten: Pick<WettkampfEckdaten, "hmAuf" | "hmAb"> | null;
  course: Pick<Streckenprofil, "distanzM" | "hmAuf" | "hmAb">;
};

function artDesRennens(sport: string, hmProKm: number): Streckenart {
  if (sport === "laufsport") return hmProKm >= GELAENDE_HM_PRO_KM ? "TRAIL_RUNNING" : "RUNNING";
  if (sport === "radsport") return "ROAD_CYCLING";
  if (sport === "mtb") return "MOUNTAIN_BIKING";
  // Triathlon: welches Teilstueck die Datei zeigt, wissen wir nicht.
  return "OTHER";
}

export function streckeAusRennen(r: RennenFuerUhr, spur: Streckenspur): GarminStrecke {
  const auf = r.course.hmAuf ?? r.eckdaten?.hmAuf ?? 0;
  return {
    courseName: kurz(r.name, MAX_NAME) || "Wettkampf",
    description: `Wettkampf am ${datum(r.date)} · Sniixx Coach`,
    activityType: artDesRennens(r.sport, auf / (r.course.distanzM / 1000)),
    distance: r.course.distanzM,
    elevationGain: auf,
    elevationLoss: r.course.hmAb ?? r.eckdaten?.hmAb ?? 0,
    coordinateSystem: "WGS84",
    geoPoints: tasteAb(leseStreckenspur(spur)),
  };
}

function artDerEinheit(type: string): Streckenart {
  // "mountaineering" ist Bergsteigen, nicht Mountainbike.
  if (/mountain(?!eer)|mtb/i.test(type)) return "MOUNTAIN_BIKING";
  if (/gravel/i.test(type)) return "GRAVEL_CYCLING";
  if (/trail/i.test(type)) return "TRAIL_RUNNING";
  const sport = classifySport(type);
  if (sport === "ride") return "ROAD_CYCLING";
  if (sport === "run") return "RUNNING";
  return hmBereich(type) === "fuss" ? "HIKING" : "OTHER";
}

export function streckeAusEinheit(e: HmEinheit, route: Route): GarminStrecke {
  const am = datum(e.date);
  return {
    // Das Datum gehoert in den Namen: "Zürich Laufen" gibt es jede Woche.
    courseName: `${kurz(e.title, MAX_NAME - am.length - 1) || "Strecke"} ${am}`,
    description: `Aufgezeichnet am ${am} · Sniixx Coach`,
    activityType: artDerEinheit(e.type),
    distance: route.laengeM,
    elevationGain: hoehenmeterAuf(e) ?? 0,
    elevationLoss: hoehenmeterAb(e) ?? 0,
    coordinateSystem: "WGS84",
    // Die Spur einer Einheit speichern wir ohne Hoehen (lib/route.ts).
    geoPoints: tasteAb(dekodierePolyline(route.polyline).map((p) => ({ ...p, ele: null }))),
  };
}
