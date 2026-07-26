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
import { todayIsoZurich } from "./time";

export const LIVE_GARMIN_TOOL: Anthropic.Tool = {
  name: "get_live_garmin_data",
  description:
    'Ruft AKTUELLE Daten direkt von Garmin ab (nicht die zuletzt synchronisierte Momentaufnahme aus dem Athletenkontext) — nutze das, wenn der Athlet nach etwas fragt, das gerade erst passiert ist ("wie war mein Schlaf letzte Nacht", "was zeigt meine Uhr gerade an Body Battery", "ist meine Aktivität von eben schon da") oder wenn der Kontext für dieses Feld leer ist, obwohl der Athlet eine Garmin-Uhr trägt. Für alles, was bereits im Athletenkontext steht (Trainingsplan, ältere Aktivitäten, Trainingslast), NICHT aufrufen — das verzögert die Antwort unnötig und riskiert Garmins Rate-Limit. Funktioniert nur, wenn Garmin verbunden ist.',
  input_schema: {
    type: "object",
    properties: {
      category: {
        type: "string",
        enum: ["sleep", "hrv", "resting_heart_rate", "stress", "body_battery", "recent_activities"],
        description:
          "sleep/hrv/resting_heart_rate/stress/body_battery: Tageswert für ein Datum (Default heute). recent_activities: Liste der letzten Aktivitäten direkt von Garmin, auch wenn der reguläre Sync sie noch nicht erfasst hat.",
      },
      date: { type: "string", description: "YYYY-MM-DD, nur für die Tageswert-Kategorien. Default: heute." },
      days: { type: "number", description: "Nur für recent_activities: wie viele Tage zurück (Default 3, max 14)." },
    },
    required: ["category"],
  },
};

export type LiveGarminToolInput = {
  category: "sleep" | "hrv" | "resting_heart_rate" | "stress" | "body_battery" | "recent_activities";
  date?: string;
  days?: number;
};

function todayIso(): string {
  return todayIsoZurich();
}

export async function executeLiveGarminTool(userId: string, input: LiveGarminToolInput): Promise<string> {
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
