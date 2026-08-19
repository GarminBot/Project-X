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
import { SCHWELLEN_GRENZEN, schwelleIstPlausibel, type SchwellenFeld } from "./thresholds";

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
  const abgelehnt: string[] = [];
  const patch: Partial<PerformanceSettings> = {};

  // ── UNSINN WIRD ABGELEHNT UND GEMELDET, NICHT GESPEICHERT ───────────────
  //
  // Dieser Weg und das Formular auf /analytics waren die zwei von vier
  // Schreibwegen OHNE Pruefung — ausgerechnet die zwei, an denen ein Mensch
  // oder das Modell eine Zahl setzt. In Produktion stand deswegen 50 min/km
  // als Laufschwelle. Ein abgelehnter Wert wird dem Coach zurueckgemeldet:
  // still zu verwerfen waere schlimmer als der falsche Wert selbst, weil er
  // dem Athleten dann bestaetigt, etwas geaendert zu haben, was nicht gilt.
  const setzeZahl = (feld: SchwellenFeld, wert: number | undefined, text: (v: number) => string) => {
    if (wert == null) return;
    if (!schwelleIstPlausibel(feld, wert)) {
      const [min, max] = SCHWELLEN_GRENZEN[feld];
      abgelehnt.push(`${feld}=${wert} (erlaubt ${min}–${max})`);
      return;
    }
    patch[feld] = wert;
    changed.push(text(wert));
  };

  setzeZahl("ftpWatts", input.ftpWatts, (v) => `FTP → ${v}W`);
  setzeZahl("lthrRide", input.lthrRide, (v) => `LTHR Rad → ${v}bpm`);
  setzeZahl("lthrRun", input.lthrRun, (v) => `LTHR Lauf → ${v}bpm`);
  setzeZahl("strydCpWatts", input.strydCpWatts, (v) => `Stryd CP → ${v}W`);
  setzeZahl("thresholdPaceMinPerKm", input.thresholdPaceMinPerKm, (v) => `Schwellenpace → ${v}min/km`);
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

  // Wird IMMER angehaengt, wenn etwas abgelehnt wurde — auch wenn daneben
  // etwas gespeichert werden konnte. Der Coach soll den Athleten fragen statt
  // die Zahl zu raten; genau eine geratene Zahl hat den Fehler erzeugt.
  const ablehnung =
    abgelehnt.length > 0
      ? ` NICHT uebernommen, weil ausserhalb des physiologisch Moeglichen: ${abgelehnt.join("; ")}. Sag dem Athleten, welcher Wert nicht gespeichert wurde, und frag nach dem richtigen — nicht schaetzen.`
      : "";

  if (changed.length === 0) {
    return abgelehnt.length > 0
      ? `Nichts geaendert.${ablehnung}`
      : "Keine konkreten Werte angegeben — nichts geändert.";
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
    return `Leistungsschwellen aktualisiert: ${changed.join(", ")}. Wirkt sich sofort auf Zonen und Trainingslast (/analytics) aus.${ablehnung}`;
  } catch (err) {
    console.error(`executePerformanceTool: fehlgeschlagen für User ${userId}:`, err);
    return `Leistungsschwellen konnten nicht gespeichert werden: ${err instanceof Error ? err.message : "unbekannter Fehler"}`;
  }
}
