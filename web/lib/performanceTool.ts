// Gibt dem Coach ein Werkzeug, die Leistungsschwellen des Athleten
// (FTP, LTHR pro Sportart, Schwellenpace — siehe /analytics "Performance
// thresholds") direkt anzupassen, wenn er aus den Daten oder dem Gespräch
// erkennt, dass sich die Form verändert hat (z.B. steigende Fitness/CTL bei
// gleichbleibendem Puls, ein neuer Schwellentest, spürbar leichteres
// Tempo). Analog zu lib/planTool.ts (update_training_plan) — von
// app/api/coach/route.ts und lib/chatbot.ts gemeinsam genutzt.

import type Anthropic from "@anthropic-ai/sdk";
import type { PerformanceSettings, ZoneCeilings } from "@/db/schema";
import { addMemoryEntry, getAthleteProfile, updateAthleteProfile } from "./repo";

export const PERFORMANCE_TOOL: Anthropic.Tool = {
  name: "update_performance_settings",
  description:
    "Leistungsschwellen aendern: FTP, LTHR, Schwellenpuls, Schwellenpace, Stryd-CP, Watt-Praeferenz fuer die Uhr.",
  input_schema: {
    type: "object",
    properties: {
      ftpWatts: { type: "number", description: "Neue FTP in Watt (Rad), nur falls sich das ändert." },
      lthrRide: { type: "number", description: "Neuer Schwellenpuls Rad (bpm), nur falls sich das ändert." },
      lthrRun: { type: "number", description: "Neuer Schwellenpuls Lauf (bpm), nur falls sich das ändert." },
      strydCpWatts: { type: "number", description: "Neue Laufleistung/Critical Power in Watt (Stryd), nur falls sich das ändert." },
      thresholdPaceMinPerKm: { type: "number", description: "Neue Schwellenpace in Minuten/km (Lauf), nur falls sich das ändert." },
      preferPowerTargets: {
        type: "boolean",
        description: "Uhr-Workouts nach Watt statt Puls/Pace planen, wo eine Watt-Schwelle bekannt ist. Auf direkten Wunsch des Athleten änderbar, kein Testbeleg nötig.",
      },
      // Eigene Zonen-Obergrenzen. Sie ueberstimmen die aus %LTHR abgeleiteten
      // und entscheiden damit, welche Einheit als locker gilt — waren aber
      // ausschliesslich ueber das Formular auf /analytics aenderbar. "Meine
      // Zone 2 geht bis 155, nicht bis 148" konnte der Coach nicht umsetzen.
      customZones: {
        type: "object",
        description:
          "Eigene Zonen-Obergrenzen in bpm; sie ueberstimmen die aus dem Schwellenpuls abgeleiteten. Nur die genannten Werte werden geaendert.",
        properties: {
          ride: {
            type: "object",
            properties: {
              z1Max: { type: "number" },
              z2Max: { type: "number" },
              z3Max: { type: "number" },
              z4Max: { type: "number" },
            },
            additionalProperties: false,
          },
          run: {
            type: "object",
            properties: {
              z1Max: { type: "number" },
              z2Max: { type: "number" },
              z3Max: { type: "number" },
              z4Max: { type: "number" },
            },
            additionalProperties: false,
          },
        },
        additionalProperties: false,
      },
      reasoning: {
        type: "string",
        description: "Konkrete Begründung (welcher Test, welcher Trend, welche Aussage) — KURZ, 1-2 Sätze. Wird als Gedächtnis-Eintrag gespeichert und bei Überlänge gekürzt.",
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
  preferPowerTargets?: boolean;
  customZones?: { ride?: ZoneCeilings; run?: ZoneCeilings };
  reasoning?: string;
};

// Merged nur die mitgegebenen Felder in die bestehenden Einstellungen — kein
// Tool-Aufruf überschreibt versehentlich Felder, die er gar nicht meinte.
// customZones werden dabei eine Ebene tiefer gemergt (siehe unten).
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
  if (input.customZones) {
    const zonenText = (sport: string, z: Record<string, number | undefined>) =>
      Object.entries(z)
        .filter(([, v]) => v != null)
        .map(([k, v]) => `${sport} ${k.replace("Max", "")} bis ${v}`);
    const z = [
      ...zonenText("Rad", input.customZones.ride ?? {}),
      ...zonenText("Lauf", input.customZones.run ?? {}),
    ];
    if (z.length > 0) changed.push(`Eigene Zonen: ${z.join(", ")}`);
  }
  if (input.preferPowerTargets != null) {
    patch.preferPowerTargets = input.preferPowerTargets;
    changed.push(`Watt-Ziele auf der Uhr bevorzugen → ${input.preferPowerTargets ? "ja" : "nein"}`);
  }

  if (changed.length === 0) {
    return "Keine konkreten Werte angegeben — nichts geändert.";
  }

  try {
    const profile = await getAthleteProfile(userId);
    const merged: PerformanceSettings = { ...profile.performanceSettings, ...patch };
    // ── ZONEN VERSCHACHTELT MERGEN, NICHT ERSETZEN ────────────────────────
    //
    // Der flache Spread oben wuerde beim Setzen einer einzigen Rad-Zone die
    // gesamten Laufzonen loeschen — und der Athlet merkte es erst, wenn eine
    // Einheit plotzlich anders eingestuft wird. Deshalb Ebene fuer Ebene:
    // nur die genannten Obergrenzen aendern, alles andere bleibt.
    if (input.customZones) {
      const alt = profile.performanceSettings?.customZones ?? {};
      merged.customZones = {
        ...alt,
        ...(input.customZones.ride ? { ride: { ...alt.ride, ...input.customZones.ride } } : {}),
        ...(input.customZones.run ? { run: { ...alt.run, ...input.customZones.run } } : {}),
      };
    }
    await updateAthleteProfile(userId, { performanceSettings: merged });
    return `Leistungsschwellen aktualisiert: ${changed.join(", ")}. Wirkt sich sofort auf Zonen und Trainingslast (/analytics) aus.`;
  } catch (err) {
    console.error(`executePerformanceTool: fehlgeschlagen für User ${userId}:`, err);
    return `Leistungsschwellen konnten nicht gespeichert werden: ${err instanceof Error ? err.message : "unbekannter Fehler"}`;
  }
}
