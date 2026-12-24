// Live-Werkzeuge fuer WHOOP (Phase 10).
//
// Der Sync legt pro Tag ab: Schlafdauer und -phasen, Ruhepuls, HRV und den
// Recovery-Score. Was er zusammenfasst und hier feiner zu haben ist:
//   - Die Bestandteile der Erholung (Atemfrequenz, SpO2, Hauttemperatur) —
//     genau die Werte, an denen ein beginnender Infekt zuerst sichtbar wird.
//   - Der Tages-Strain samt Durchschnittspuls und Energieumsatz. Der steht bei
//     uns nirgends; unsere Trainingslast rechnet aus den Aktivitaeten, WHOOP
//     rechnet den ganzen Tag.

import type { LiveWerkzeug } from "./hilfe";
import { block, vorTagen, z } from "./hilfe";
import { whoopRawGet } from "../whoop";

type Recovery = {
  cycle_id: number;
  created_at: string;
  score_state: string;
  score?: {
    recovery_score?: number;
    resting_heart_rate?: number;
    hrv_rmssd_milli?: number;
    spo2_percentage?: number;
    skin_temp_celsius?: number;
    user_calibrating?: boolean;
  };
};

type Cycle = {
  id: number;
  start: string;
  end?: string | null;
  score_state: string;
  score?: { strain?: number; average_heart_rate?: number; max_heart_rate?: number; kilojoule?: number };
};

/** Wie viele Tage ein Live-Abruf hoechstens zurueckschaut. */
const TAGE = 7;

const ERHOLUNG: LiveWerkzeug = {
  provider: "whoop",
  suchbegriffe:
    "WHOOP, Whoop, Recovery, Erholung, Erholungswert, HRV, Ruhepuls, SpO2, Sauerstoffsaettigung, Hauttemperatur, Koerpertemperatur, krank, Infekt, whoop recovery, resting heart rate",
  definition: {
    name: "get_whoop_recovery",
    description:
      "Messwerte der letzten Naechte von WHOOP: HRV, Ruhepuls, Sauerstoffsaettigung, Hauttemperatur. HRV und Ruhepuls stehen bereits in deinem Kontext — hol das hier fuer SpO2 und Temperatur oder wenn es um einen moeglichen Infekt geht. WHOOPs Recovery-Score kommt nur mit, wenn er danach fragt.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  async ausfuehren(_userId, token, _input, urteil) {
    const antwort = await whoopRawGet<{ records?: Recovery[] }>(
      `/recovery?limit=10&start=${vorTagen(TAGE)}T00:00:00.000Z`,
      token,
    );
    const records = (antwort.records ?? []).filter((r) => r.score_state === "SCORED");
    if (records.length === 0) return `WHOOP hat fuer die letzten ${TAGE} Tage keine gewertete Erholung.`;
    return block(
      urteil ? "WHOOP-Erholung" : "Messwerte von WHOOP",
      records.slice(0, 5).map((r) => {
        const s = r.score ?? {};
        const kalibriert = s.user_calibrating ? " (WHOOP kalibriert noch)" : "";
        const score = urteil ? `${z(s.recovery_score, 0, " %")}${kalibriert}, ` : "";
        return `- ${r.created_at.slice(0, 10)}: ${score}HRV ${z(s.hrv_rmssd_milli, 0, " ms")}, Ruhepuls ${z(s.resting_heart_rate, 0, " bpm")}, SpO2 ${z(s.spo2_percentage, 1, " %")}, Haut ${z(s.skin_temp_celsius, 1, " °C")}`;
      }),
    );
  },
};

const BELASTUNG: LiveWerkzeug = {
  provider: "whoop",
  suchbegriffe:
    "Strain, Tagesbelastung, WHOOP-Strain, wie belastet war der Tag, Durchschnittspuls Tag, Kalorien, Energieumsatz, Kilojoule, whoop strain, daily strain, cycle",
  definition: {
    name: "get_whoop_strain",
    description:
      "WHOOPs Tages-Strain samt Durchschnitts- und Maximalpuls und Energieumsatz. Steht NICHT in deinem Kontext: unsere Trainingslast rechnet aus den Einheiten, WHOOP rechnet den ganzen Tag — inklusive Arbeit, Stress und Schlafmangel.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  async ausfuehren(_userId, token) {
    const antwort = await whoopRawGet<{ records?: Cycle[] }>(
      `/cycle?limit=10&start=${vorTagen(TAGE)}T00:00:00.000Z`,
      token,
    );
    const records = (antwort.records ?? []).filter((c) => c.score_state === "SCORED");
    if (records.length === 0) return `WHOOP hat fuer die letzten ${TAGE} Tage keinen gewerteten Tag.`;
    return block(
      "WHOOP-Tagesbelastung (Strain 0-21)",
      records.slice(0, 5).map((c) => {
        const s = c.score ?? {};
        const kcal = typeof s.kilojoule === "number" ? Math.round(s.kilojoule / 4.184) : null;
        return `- ${c.start.slice(0, 10)}: Strain ${z(s.strain, 1)}, Puls Ø ${z(s.average_heart_rate, 0)}/max ${z(s.max_heart_rate, 0)} bpm, ${z(kcal, 0, " kcal")}`;
      }),
    );
  },
};

export const WHOOP_LIVE: LiveWerkzeug[] = [ERHOLUNG, BELASTUNG];
