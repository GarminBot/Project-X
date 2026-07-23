// Gibt dem Coach ein Werkzeug, die Leistungsschwellen des Athleten
// (FTP, LTHR pro Sportart, Schwellenpace — siehe /analytics "Performance
// thresholds") direkt anzupassen, wenn er aus den Daten oder dem Gespräch
// erkennt, dass sich die Form verändert hat (z.B. steigende Fitness/CTL bei
// gleichbleibendem Puls, ein neuer Schwellentest, spürbar leichteres
// Tempo). Analog zu lib/planTool.ts (update_training_plan) — von
// app/api/coach/route.ts und lib/chatbot.ts gemeinsam genutzt.

import type Anthropic from "@anthropic-ai/sdk";
import type { PerformanceSettings } from "@/db/schema";
import { addMemoryEntry, getAthleteProfile, updateAthleteProfile } from "./repo";

export const PERFORMANCE_TOOL: Anthropic.Tool = {
  name: "update_performance_settings",
  description:
    "Aktualisiert die Leistungsschwellen des Athleten (FTP, LTHR pro Sportart, Schwellenpace) in der Datenbank — dieselben Werte, die auch auf /analytics unter \"Performance thresholds\" stehen und die Trainingszonen sowie die Trainingslast-Berechnung (CTL/ATL/TSB) beeinflussen. Rufe es NUR bei klarer Begründung auf: der Athlet berichtet ein echtes Testergebnis (z.B. \"mein FTP-Test ergab 250 Watt\", \"neuer Schwellenpuls beim Laktattest: 175\"), ODER die Daten zeigen über mehrere Wochen einen eindeutigen Trend (z.B. deutlich steigende Fitness/CTL bei gleichem oder sinkendem Puls für dieselbe Pace/Leistung — sprich mit dem Athleten darüber, BEVOR du das Tool aufrufst, und nenne das im instruction-Feld). Rufe es NICHT beiläufig oder ohne Beleg auf — falsche Schwellenwerte verzerren Zonen und Trainingslast für Wochen. Nur die Felder angeben, die sich ändern sollen; alle anderen bleiben unverändert.",
  input_schema: {
    type: "object",
    properties: {
      ftpWatts: { type: "number", description: "Neue FTP in Watt (Rad), nur falls sich das ändert." },
      lthrRide: { type: "number", description: "Neuer Schwellenpuls Rad (bpm), nur falls sich das ändert." },
      lthrRun: { type: "number", description: "Neuer Schwellenpuls Lauf (bpm), nur falls sich das ändert." },
      strydCpWatts: { type: "number", description: "Neue Laufleistung/Critical Power in Watt (Stryd), nur falls sich das ändert." },
      thresholdPaceMinPerKm: { type: "number", description: "Neue Schwellenpace in Minuten/km (Lauf), nur falls sich das ändert." },
      reasoning: {
        type: "string",
        description: "Konkrete Begründung: welcher Test, welcher Trend, welche Aussage des Athleten — wird als Gedächtnis-Eintrag gespeichert.",
      },
    },
    required: ["reasoning"],
  },
};

export type PerformanceToolInput = {
  ftpWatts?: number;
  lthrRide?: number;
  lthrRun?: number;
  strydCpWatts?: number;
  thresholdPaceMinPerKm?: number;
  reasoning?: string;
};

// Merged nur die mitgegebenen Felder in die bestehenden Einstellungen
// (inkl. customZones, die hier nie angefasst werden) — kein Tool-Aufruf
// überschreibt versehentlich Felder, die er gar nicht meinte.
export async function executePerformanceTool(userId: string, input: PerformanceToolInput): Promise<string> {
  const reasoning = input.reasoning?.trim();
  if (reasoning) {
    await addMemoryEntry(userId, `Anpassung der Leistungsschwellen: ${reasoning}`, "chat");
  }

  const changed: string[] = [];
  const patch: Partial<PerformanceSettings> = {};
  if (input.ftpWatts != null) { patch.ftpWatts = input.ftpWatts; changed.push(`FTP → ${input.ftpWatts}W`); }
  if (input.lthrRide != null) { patch.lthrRide = input.lthrRide; changed.push(`LTHR Rad → ${input.lthrRide}bpm`); }
  if (input.lthrRun != null) { patch.lthrRun = input.lthrRun; changed.push(`LTHR Lauf → ${input.lthrRun}bpm`); }
  if (input.strydCpWatts != null) { patch.strydCpWatts = input.strydCpWatts; changed.push(`Stryd CP → ${input.strydCpWatts}W`); }
  if (input.thresholdPaceMinPerKm != null) {
    patch.thresholdPaceMinPerKm = input.thresholdPaceMinPerKm;
    changed.push(`Schwellenpace → ${input.thresholdPaceMinPerKm}min/km`);
  }

  if (changed.length === 0) {
    return "Keine konkreten Werte angegeben — nichts geändert.";
  }

  try {
    const profile = await getAthleteProfile(userId);
    const merged: PerformanceSettings = { ...profile.performanceSettings, ...patch };
    await updateAthleteProfile(userId, { performanceSettings: merged });
    return `Leistungsschwellen aktualisiert: ${changed.join(", ")}. Wirkt sich sofort auf Zonen und Trainingslast (/analytics) aus.`;
  } catch (err) {
    console.error(`executePerformanceTool: fehlgeschlagen für User ${userId}:`, err);
    return `Leistungsschwellen konnten nicht gespeichert werden: ${err instanceof Error ? err.message : "unbekannter Fehler"}`;
  }
}
