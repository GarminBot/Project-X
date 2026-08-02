// Gibt dem Coach Zugriff auf LIVE-Garmin-Daten (statt nur der zuletzt
// synchronisierten Momentaufnahme in der DB) — auf ausdrücklichen
// Nutzerwunsch, in Anlehnung an sein früheres privates Garmin-MCP mit >120
// Einzel-Tools. Bewusst EIN Tool mit einer category statt vieler
// Einzel-Tools, wie auch die anderen Coach-Tools (siehe lib/coachTools.ts).
// Deckt die für Coaching relevanten Kategorien ab, die garmin-connect-sdk
// öffentlich/stabil unterstützt (kein Golf/Menstruations-/Ernährungs-
// Tracking o.ä. — nicht relevant und teils nur über undokumentierte
// Endpunkte erreichbar, siehe garminAuth.ts für die Risiken davon). Rein
// lesend, schreibt nichts — im Unterschied zu push_workout_to_watch/
// update_training_plan.
//
// Nutzt für Schlaf/HRV denselben Roh-Request-Bypass wie syncGarminForUser
// (garminRawGet in garminConnect.ts) — die SDK-eigenen Methoden werfen für
// diese beiden Felder bei praktisch jedem Tag eine GarminValidationError
// (siehe Kommentar dort).

import type Anthropic from "@anthropic-ai/sdk";
import { garminRawGet, restoreGarminSession } from "./garminConnect";
import { fetchGarminSnapshot, formatDauer, syncGarminSnapshot } from "./garminMetrics";
import { todayIsoZurich } from "./time";

export const LIVE_GARMIN_TOOL: Anthropic.Tool = {
  name: "get_live_garmin_data",
  description:
    "Aktuelle Garmin-Werte live abrufen: Trainingsstatus, VO2max, Training Readiness, Wettkampfprognosen, Schwellenwerte (FTP/Laktatschwelle), Endurance-/Hill-Score, Bestleistungen, Schlaf, HRV, Ruhepuls, Stress, Body Battery, Schritte, neueste Aktivitaeten.",
  input_schema: {
    type: "object",
    properties: {
      category: {
        type: "string",
        enum: ["training_status", "readiness", "race_predictions", "thresholds", "records", "sleep", "hrv", "resting_heart_rate", "stress", "body_battery", "recent_activities", "all"],
        description:
          "training_status: Garmins eigenes Urteil (produktiv/overreaching/...), VO2max, akute Last. readiness: Training Readiness inkl. Garmins Begruendung und Erholungszeit. race_predictions: Garmins Prognosen fuer 5k/10k/HM/Marathon. thresholds: Laktatschwelle (Puls und Pace) und FTP. records: persoenliche Bestleistungen. all: alles auf einmal, neu geholt. sleep/hrv/resting_heart_rate/stress/body_battery: Tageswert fuer ein Datum (Default heute). recent_activities: Liste der letzten Aktivitaeten direkt von Garmin.",
      },
      date: { type: "string", description: "YYYY-MM-DD, nur für die Tageswert-Kategorien. Default: heute." },
      days: { type: "number", description: "Nur für recent_activities: wie viele Tage zurück (Default 3, max 14)." },
    },
    required: ["category"],
  },
};

export type LiveGarminToolInput = {
  category:
    | "training_status"
    | "readiness"
    | "race_predictions"
    | "thresholds"
    | "records"
    | "all"
    | "sleep"
    | "hrv"
    | "resting_heart_rate"
    | "stress"
    | "body_battery"
    | "recent_activities";
  date?: string;
  days?: number;
};

function todayIso(): string {
  return todayIsoZurich();
}

export async function executeLiveGarminTool(userId: string, input: LiveGarminToolInput): Promise<string> {
  // Die Garmin-eigenen Trainingskennzahlen laufen ueber lib/garminMetrics.ts
  // (eigene Endpunkte, nicht im SDK enthalten) — deshalb VOR dem
  // Session-Restore des SDK behandelt.
  const kennzahlKategorien = ["training_status", "readiness", "race_predictions", "thresholds", "records", "all"];
  if (kennzahlKategorien.includes(input.category)) {
    return kennzahlen(userId, input);
  }

  const restored = await restoreGarminSession(userId);
  if ("error" in restored) return restored.error;
  const { sdk } = restored;
  const dateIso = input.date ?? todayIso();
  const date = new Date(`${dateIso}T00:00:00.000Z`);

  try {
    switch (input.category) {
      case "sleep": {
        const displayName = await sdk.user.getDisplayName();
        const payload = await garminRawGet(userId, `/wellness-service/wellness/dailySleepData/${displayName}`, {
          date: dateIso,
          nonSleepBufferMinutes: "60",
        });
        const dto = payload?.dailySleepDTO as Record<string, unknown> | undefined;
        const seconds = dto && typeof dto.sleepTimeSeconds === "number" ? dto.sleepTimeSeconds : null;
        return seconds != null
          ? `Schlaf ${dateIso}: ${Math.round((seconds / 3600) * 10) / 10} h (live von Garmin abgefragt).`
          : `Keine Schlafdaten von Garmin für ${dateIso} verfügbar (live abgefragt).`;
      }
      case "hrv": {
        const payload = await garminRawGet(userId, `/hrv-service/hrv/${dateIso}`);
        const summary = payload?.hrvSummary as Record<string, unknown> | undefined;
        const value = summary?.lastNightAvg ?? summary?.weeklyAvg;
        return typeof value === "number"
          ? `HRV ${dateIso}: ${Math.round(value)} ms (live von Garmin abgefragt).`
          : `Keine HRV-Daten von Garmin für ${dateIso} verfügbar (live abgefragt).`;
      }
      case "resting_heart_rate": {
        const hr = await sdk.health.getHeartRate(date);
        const values = (hr.heartRateValues ?? []).map(([, v]) => v).filter((v): v is number => v != null);
        return values.length > 0
          ? `Ruhepuls-Näherung (Tagesminimum) ${dateIso}: ${Math.min(...values)} bpm (live von Garmin abgefragt).`
          : `Keine Herzfrequenzdaten von Garmin für ${dateIso} verfügbar (live abgefragt).`;
      }
      case "stress": {
        const stress = await sdk.health.getStress(date);
        const values = (stress.stressValues ?? []).map(([, v]) => v).filter((v): v is number => v != null);
        if (values.length === 0) return `Keine Stressdaten von Garmin für ${dateIso} verfügbar (live abgefragt).`;
        const avg = Math.round(values.reduce((s, v) => s + v, 0) / values.length);
        return `Stress ${dateIso}: Ø ${avg}/100, aktuellster Wert ${values[values.length - 1]}/100 (live von Garmin abgefragt).`;
      }
      case "body_battery": {
        const bb = await sdk.health.getBodyBattery(date);
        const points = Array.isArray(bb) ? bb : [bb];
        const point = points.find((p) => p.calendarDate === dateIso) ?? points[0];
        const values = point?.bodyBatteryValuesArray ?? [];
        const last = [...values].reverse().find(([, v]) => v != null);
        return last
          ? `Body Battery ${dateIso}: aktuellster Wert ${last[1]}/100 (live von Garmin abgefragt).`
          : `Keine Body-Battery-Daten von Garmin für ${dateIso} verfügbar (live abgefragt).`;
      }
      case "recent_activities": {
        const days = Math.min(Math.max(input.days ?? 3, 1), 14);
        const since = new Date();
        since.setDate(since.getDate() - days);
        const activities = await sdk.activities.listAll({ startDate: since, endDate: new Date() });
        if (activities.length === 0) return `Keine Aktivitäten der letzten ${days} Tage direkt bei Garmin gefunden (live abgefragt).`;
        const lines = activities
          .slice(0, 10)
          .map(
            (a) =>
              `- ${a.startTimeLocal?.slice(0, 10) ?? "?"}: ${a.activityName ?? "Aktivität"} (${a.activityType?.typeKey ?? "?"}${
                a.distance ? `, ${Math.round((a.distance / 1000) * 10) / 10} km` : ""
              }${a.duration ? `, ${Math.round(a.duration / 60)} Min` : ""})`,
          );
        return `Aktivitäten der letzten ${days} Tage direkt von Garmin (live, evtl. noch nicht im regulären Sync):\n${lines.join("\n")}`;
      }
      default:
        return `Unbekannte Kategorie "${input.category}".`;
    }
  } catch (err) {
    console.error(`executeLiveGarminTool: fehlgeschlagen für User ${userId} (${input.category}):`, err);
    return `Live-Abfrage bei Garmin fehlgeschlagen: ${err instanceof Error ? err.message : "unbekannter Fehler"}`;
  }
}


/**
 * Garmins eigene Trainingsanalyse. Holt bei "all" bewusst frisch (force),
 * sonst reicht der zuletzt abgelegte Schnappschuss — der ist hoechstens 20
 * Minuten alt und schont Garmins Rate-Limit.
 */
async function kennzahlen(userId: string, input: LiveGarminToolInput): Promise<string> {
  const datum = input.date ?? todayIso();
  const snap = input.date
    ? await fetchGarminSnapshot(userId, datum)
    : await syncGarminSnapshot(userId, { force: input.category === "all" });
  if (!snap) return "Garmin hat aktuell keine Kennzahlen geliefert (Geraet moeglicherweise nicht synchronisiert).";

  const teile: string[] = [];
  const nimm = (bedingung: boolean, text: string | null) => {
    if (bedingung && text) teile.push(text);
  };
  const c = input.category;
  const alles = c === "all";

  nimm(
    alles || c === "training_status",
    [
      snap.trainingStatus && `Trainingsstatus: ${snap.trainingStatus}`,
      snap.vo2maxRunning != null && `VO2max Lauf ${snap.vo2maxRunning}`,
      snap.vo2maxCycling != null && `VO2max Rad ${snap.vo2maxCycling}`,
      snap.fitnessAge != null && `Fitnessalter ${snap.fitnessAge}`,
      snap.acuteLoad != null && `akute Last ${Math.round(snap.acuteLoad)}`,
      snap.loadRatio != null && `Last-Verhaeltnis ${snap.loadRatio.toFixed(2)}`,
      snap.enduranceScore != null && `Endurance Score ${snap.enduranceScore}`,
      snap.hillScore != null && `Hill Score ${snap.hillScore}`,
    ]
      .filter(Boolean)
      .join(", ") || null,
  );

  nimm(
    alles || c === "readiness",
    [
      snap.readinessScore != null && `Training Readiness ${snap.readinessScore}/100`,
      snap.readinessLevel && `Stufe ${snap.readinessLevel}`,
      snap.recoveryTimeHours != null && `Erholung noch ${snap.recoveryTimeHours} h`,
      snap.readinessFeedback && `Garmin sagt: ${snap.readinessFeedback}`,
    ]
      .filter(Boolean)
      .join(", ") || null,
  );

  const prognosen = ([
    ["5 km", snap.race5kSec],
    ["10 km", snap.race10kSec],
    ["Halbmarathon", snap.raceHalfSec],
    ["Marathon", snap.raceMarathonSec],
  ] as [string, number | null][])
    .map(([label, sek]) => {
      const t = formatDauer(sek);
      return t ? `${label} ${t}` : null;
    })
    .filter(Boolean);
  nimm(alles || c === "race_predictions", prognosen.length ? `Garmin-Prognose: ${prognosen.join(", ")}` : null);

  nimm(
    alles || c === "thresholds",
    [
      snap.lactateThresholdHr != null && `Schwellenpuls ${snap.lactateThresholdHr} bpm`,
      snap.lactateThresholdPace != null && `Schwellenpace ${snap.lactateThresholdPace.toFixed(2)} min/km`,
      snap.ftpWatts != null && `FTP ${snap.ftpWatts} W`,
    ]
      .filter(Boolean)
      .join(", ") || null,
  );

  const prs = Object.entries(snap.personalRecords);
  nimm(
    (alles || c === "records") && prs.length > 0,
    `Bestleistungen: ${prs.map(([k, v]) => `${k} ${formatDauer(v) ?? v}`).join(", ")}`,
  );

  if (alles) {
    nimm(
      true,
      [
        snap.steps != null && `${snap.steps} Schritte`,
        snap.intensityMinutes != null && `${snap.intensityMinutes} Intensitaetsminuten`,
        snap.averageStress != null && `Stress ${snap.averageStress}`,
        snap.respirationAvg != null && `Atmung ${snap.respirationAvg}/min`,
        snap.spo2Avg != null && `SpO2 ${snap.spo2Avg}%`,
      ]
        .filter(Boolean)
        .join(", ") || null,
    );
  }

  if (teile.length === 0) {
    // Ehrlich benennen, WARUM nichts kam — nicht jedes Garmin-Geraet rechnet
    // jede Kennzahl (Hill Score und Endurance Score z.B. nur auf neueren
    // Uhren), und ohne getragene Uhr gibt es an dem Tag schlicht nichts.
    const grund = snap.fehlgeschlagen.length > 0 ? ` (${snap.fehlgeschlagen.slice(0, 2).join("; ")})` : "";
    return `Fuer ${datum} liefert Garmin dazu keinen Wert${grund}. Abgefragt wurden: ${snap.erfolgreich.join(", ") || "nichts"}.`;
  }
  return `Garmin (${snap.date}): ${teile.join(" | ")}`;
}
