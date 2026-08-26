// Live-Werkzeuge fuer Strava (Phase 10).
//
// Der Sync legt Aktivitaeten und Segment-Ergebnisse ab. Was er NICHT ablegt und
// wofuer es deshalb einen Live-Abruf braucht:
//   - Ausruestung samt Kilometerstand. Der haeufigste konkrete Coach-Anlass
//     ueberhaupt ("wann muss ich die Schuhe wechseln?") — und er steht
//     nirgends in unserer Datenbank.
//   - Die Zonen, die der Athlet in Strava selbst eingestellt hat. Wir rechnen
//     mit unseren eigenen Schwellen; weichen die beiden ab, erklaert das
//     Widersprueche, die sonst niemand aufloest.
//   - Die eigene Bestzeit auf einem Segment samt Rang.

import type { LiveWerkzeug } from "./hilfe";
import { block, z } from "./hilfe";
import { stravaRawGet } from "../strava";

type Gear = { id: string; name: string; distance?: number; primary?: boolean; retired?: boolean };
type Athlete = { id: number; shoes?: Gear[]; bikes?: Gear[] };

/** Ab hier ist ein Schuh laut Faustregel durch. Kein Messwert, ein Richtwert. */
const SCHUH_GRENZE_KM = 600;

function gearZeile(g: Gear, art: "Schuh" | "Rad"): string {
  const km = typeof g.distance === "number" ? g.distance / 1000 : null;
  const warnung = art === "Schuh" && km !== null && km >= SCHUH_GRENZE_KM ? "  ⚠️ ueber dem Richtwert" : "";
  return `- ${g.name}${g.primary ? " (Standard)" : ""}${g.retired ? " (ausgemustert)" : ""}: ${z(km, 0, " km")}${warnung}`;
}

const AUSRUESTUNG: LiveWerkzeug = {
  provider: "strava",
  suchbegriffe:
    "Schuhe, Laufschuhe, Schuhkilometer, Schuh wechseln, abgelaufen, Ausruestung, Material, Rad, Velo, Fahrrad, Bike, Kilometerstand, Laufleistung, gear, shoes, mileage, equipment",
  definition: {
    name: "get_strava_gear",
    description:
      "Ausruestung aus Strava mit Kilometerstand — Laufschuhe und Raeder. Steht NICHT in deinem Kontext; hol es, wenn es um Schuhwechsel oder Materialverschleiss geht.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  async ausfuehren(_userId, token) {
    const a = await stravaRawGet<Athlete>("/athlete", token, "Ausruestung");
    if (!a) return "Strava hat kein Profil geliefert.";
    const schuhe = (a.shoes ?? []).map((g) => gearZeile(g, "Schuh"));
    const raeder = (a.bikes ?? []).map((g) => gearZeile(g, "Rad"));
    if (schuhe.length === 0 && raeder.length === 0) {
      return "In Strava ist keine Ausruestung hinterlegt — dann gibt es dort auch keinen Kilometerstand.";
    }
    return block(`Ausruestung (Richtwert Schuhwechsel: ${SCHUH_GRENZE_KM} km)`, [...schuhe, ...raeder]);
  },
};

type Zonen = {
  heart_rate?: { custom_zones?: boolean; zones?: { min: number; max: number }[] };
  power?: { zones?: { min: number; max: number }[] };
};

const ZONEN: LiveWerkzeug = {
  provider: "strava",
  suchbegriffe:
    "Zonen in Strava, Strava-Zonen, Herzfrequenzzonen, Pulszonen, Wattzonen, Leistungszonen, eingestellte Zonen, zones, heart rate zones, power zones",
  definition: {
    name: "get_strava_zones",
    description:
      "Die Puls- und Wattzonen, die der Athlet IN STRAVA eingestellt hat. Nuetzlich, wenn seine Strava-Auswertung anders aussieht als unsere — dann rechnen beide mit verschiedenen Grenzen.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  async ausfuehren(_userId, token) {
    const zn = await stravaRawGet<Zonen>("/athlete/zones", token, "Zonen");
    if (!zn) return "Strava hat keine Zonen geliefert.";
    const hf = (zn.heart_rate?.zones ?? []).map((zone, i) => `- Z${i + 1}: ${zone.min}-${zone.max < 0 ? "max" : zone.max} bpm`);
    const watt = (zn.power?.zones ?? []).map((zone, i) => `- Z${i + 1}: ${zone.min}-${zone.max < 0 ? "max" : zone.max} W`);
    const teile = [
      hf.length ? block(`Pulszonen${zn.heart_rate?.custom_zones ? " (selbst gesetzt)" : ""}`, hf) : null,
      watt.length ? block("Wattzonen", watt) : null,
    ].filter(Boolean);
    return teile.length ? teile.join("\n\n") : "In Strava sind keine Zonen hinterlegt.";
  },
};

type Segment = {
  name: string;
  distance?: number;
  average_grade?: number;
  total_elevation_gain?: number;
  athlete_segment_stats?: { pr_elapsed_time?: number; effort_count?: number; pr_date?: string };
};
type StarredSegment = { id: number; name: string; distance?: number; average_grade?: number };

function zeitText(sekunden: number | undefined): string | null {
  if (typeof sekunden !== "number" || sekunden <= 0) return null;
  const m = Math.floor(sekunden / 60);
  const s = Math.round(sekunden % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

const SEGMENT: LiveWerkzeug = {
  provider: "strava",
  suchbegriffe:
    "Segment, Segmente, Bestzeit, persoenliche Bestzeit, PR, Anstieg, Berg, KOM, Strecke vergleichen, markierte Segmente, segment, personal record, best time",
  definition: {
    name: "get_strava_segment",
    description:
      "Ohne id: die vom Athleten markierten Segmente. Mit id: das Segment samt SEINER Bestzeit und Versuchszahl. Ein Segment schaltet Profil und Laenge aus — damit vergleicht er sich mit sich selbst.",
    input_schema: {
      type: "object",
      properties: { id: { type: "string", description: "Segment-id aus einer vorherigen Liste." } },
      additionalProperties: false,
    },
  },
  async ausfuehren(_userId, token, input) {
    const id = typeof input.id === "string" ? input.id.trim() : "";
    if (!id) {
      const liste = await stravaRawGet<StarredSegment[]>("/segments/starred?per_page=30", token, "Segmente");
      if (!liste || liste.length === 0) return "Der Athlet hat in Strava keine Segmente markiert.";
      return block(
        "Markierte Segmente",
        liste.map((s) => `- [${s.id}] ${s.name}: ${z((s.distance ?? 0) / 1000, 2, " km")}, ${z(s.average_grade, 1, " %")}`),
      );
    }
    if (!/^\d+$/.test(id)) return `"${id}" ist keine Segment-id.`;
    const s = await stravaRawGet<Segment>(`/segments/${id}`, token, "Segment");
    if (!s) return `Zu Segment ${id} findet Strava nichts.`;
    const st = s.athlete_segment_stats;
    return block(s.name, [
      `- ${z((s.distance ?? 0) / 1000, 2, " km")}, ${z(s.average_grade, 1, " % Steigung")}, ${z(s.total_elevation_gain, 0, " Hm")}`,
      st?.pr_elapsed_time ? `- Seine Bestzeit: ${zeitText(st.pr_elapsed_time)}${st.pr_date ? ` (${st.pr_date})` : ""}` : null,
      st?.effort_count ? `- Versuche: ${st.effort_count}` : null,
    ]);
  },
};

export const STRAVA_LIVE: LiveWerkzeug[] = [AUSRUESTUNG, ZONEN, SEGMENT];
