// Gibt dem Coach Zugriff auf die restlichen Athleten-Einstellungen, die
// bisher NUR über Formulare (/profil, /verbindungen) änderbar waren —
// "Vault-Prinzip" konsequent zu Ende gedacht: die App ist nur die
// Schnittstelle auf die zentralen Daten, der Coach soll überall lesen UND
// schreiben können, nicht nur beim Trainingsplan (lib/planTool.ts) und den
// Leistungsschwellen (lib/performanceTool.ts). Analog zu diesen beiden — von
// app/api/coach/route.ts und lib/chatbot.ts gemeinsam über lib/coachTools.ts
// genutzt.

import type Anthropic from "@anthropic-ai/sdk";
import { zeitzoneOderZurich } from "./time";
import { LEVELS, SPORTS, type Level, type Sport } from "./framework";
import { addMemoryEntry, getAthleteProfile, setGarminAutoPush, updateAthleteProfile } from "./repo";
import { WOCHENTAGE, type TrainingSkeleton, type Wochentag } from "@/db/schema";
import { mergeSkelett, normalisiereSkelett } from "./skeleton";
import { DEFAULT_SOURCE_PRIORITY, resolveSourceOrder } from "./sourcePriority";
import { deferPlanRegeneration } from "./plan";

const SPORT_IDS = SPORTS.map((s) => s.id);
const LEVEL_IDS = LEVELS.map((l) => l.id);

export const SETTINGS_TOOL: Anthropic.Tool = {
  name: "update_athlete_settings",
  description:
    "Einstellungen aendern: Sportart, Level, Saisonziel, Wohnort, Wochenziel, Rahmenbedingungen, Vorlieben, Anweisungen, Morgen-Briefing, Uhr-Auto-Push.",
  input_schema: {
    type: "object",
    properties: {
      sport: { type: "string", enum: SPORT_IDS, description: "Neue Sportart, nur falls sich das ändert — vorher im Chat bestätigen." },
      level: { type: "string", enum: LEVEL_IDS, description: "Neues Level, nur falls sich das ändert — vorher im Chat bestätigen." },
      goal: { type: "string", description: "Neues Saisonziel (Freitext), nur falls sich das ändert." },
      city: { type: "string", description: "Neuer Wohnort für die Wetter-Einschätzung, nur falls sich das ändert." },
      timezone: { type: "string", description: "IANA-Zeitzone des Athleten (z.B. Europe/Zurich, America/New_York) — setzen, wenn er sagt, dass er verreist ist oder die Uhrzeiten nicht stimmen." },
      birthYear: { type: "integer", description: "Geburtsjahr (vierstellig). Wird für den Grundumsatz gebraucht (6.5) — ohne Alter, Grösse und Gewicht lässt sich kein Kalorienbedarf berechnen." },
      heightCm: { type: "integer", description: "Körpergrösse in cm. Wie birthYear: Pflichtangabe für den Grundumsatz." },
      sex: { type: "string", enum: ["m", "w"], description: "Nur für die Mifflin-Formel (die Konstante unterscheidet sich um 166 kcal). Ohne Angabe wird mit dem Mittel beider Varianten gerechnet — nie annehmen, immer nachfragen." },
      weeklyGoalHours: { type: "number", description: "Wochenbudget in STUNDEN. 0 = bewusst offen lassen, dann bestimmt der Coach das Volumen selbst." },
      secondarySports: { type: "array", items: { type: "string", enum: SPORT_IDS }, description: "Hybrid-Training: weitere Sportarten NEBEN der Hauptsportart (z.B. Laufen + Rad). Leeres Array = kein Hybrid." },
      introCompleted: { type: "boolean", description: "NUR am Ende der Kennenlernphase auf true setzen, wenn Sportart/Level, Ziel und Wochenstunden geklärt sind — schaltet Dashboard und Trainingsplan frei." },
      constraints: { type: "string", description: "Neue Rahmenbedingungen (Freitext, z.B. verfügbare Tage/Zeiten), nur falls sich das ändert." },
      preferences: { type: "string", description: "Neue Vorlieben (Freitext), nur falls sich das ändert." },
      methodologyPreference: {
        type: "string",
        description:
          "Die dauerhaften 'Anweisungen an den Coach' (wie eine Projekt-Anweisung): Methodik, feste Termine, gewünschter Kommunikationsstil. Setzen, wenn der Athlet sagt, wie er künftig betreut werden will ('schreib mir kürzer', 'ich will immer sonntags den langen Lauf'). Ersetzt den bisherigen Text vollständig — vorhandene Anweisungen also mit übernehmen, statt sie zu überschreiben.",
      },
      trainingSkeleton: {
        type: "array",
        description:
          "R-35 — dauerhaftes Wochenskelett: welcher Wochentag welche ROLLE traegt. Setzen, sobald der Athlet eine feste Struktur nennt ('Di/Do: Lauf morgens, Athletik abends', 'Sa ist immer der lange Lauf', 'Mo ist frei'). Gilt dauerhaft fuer JEDE Wochenplanung, bis er es aendert. Nur die genannten Tage angeben — die uebrigen bleiben unveraendert.",
        items: {
          type: "object",
          properties: {
            tag: { type: "string", enum: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] },
            slot: { type: "string", enum: ["am", "pm"], description: "NUR wenn an diesem Tag zwei Einheiten stehen." },
            rolle: {
              type: "string",
              enum: ["schluessel", "grundlage", "athletik", "ruhe", "fix"],
              description:
                "schluessel = die harte Einheit (welche Intensitaet, entscheidet die Zykluswoche — NICHT hier festlegen), grundlage = locker, athletik = Kraft, ruhe = fester freier Tag, fix = externer Termin (Verein/Match), nicht verschiebbar.",
            },
            sport: { type: "string", description: "Nur bei Hybrid-Athleten: welche Sportart in diesem Slot." },
            hinweis: { type: "string", description: "Kurz, z.B. 'Vereinstraining 19:30'." },
          },
          required: ["tag", "rolle"],
          additionalProperties: false,
        },
      },
      trainingSkeletonEntfernen: {
        type: "array",
        description: "Wochentage, die aus dem Skelett wieder verschwinden sollen (z.B. ['Do']).",
        items: { type: "string", enum: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] },
      },
      trainingSkeletonAufheben: {
        type: "boolean",
        description: "true = das gesamte Skelett aufheben, der Coach plant die Struktur wieder frei.",
      },
      morningBriefingEnabled: { type: "boolean", description: "Proaktives Morgen-Briefing per Telegram/WhatsApp an/aus." },
      morningBriefingTime: { type: "string", description: "Frühester Versandzeitpunkt fürs Morgen-Briefing, Format HH:MM." },
      garminAutoPush: {
        type: "boolean",
        description: "Watch-eligible Einheiten nach jeder Plan-Regenerierung automatisch auf die Garmin-Uhr pushen (statt auf manuelle Freigabe auf /plan zu warten).",
      },
      indexFingerCm: {
        type: "number",
        description:
          "Länge des Zeigefingers in cm — dient als Referenzmass, um Portionsgrössen auf Essensfotos einzuschätzen. Setzen, sobald der Athlet die Zahl nennt.",
      },
      sourcePriority: {
        type: "array",
        items: { type: "string", enum: DEFAULT_SOURCE_PRIORITY },
        description:
          "Reihenfolge der Datenquellen, wichtigste zuerst. Liefern zwei Geräte dasselbe, gewinnt das vordere; fehlt dort ein einzelner Wert, ergänzt ihn das nächste. Setzen, wenn der Athlet sagt, welchem Gerät er mehr traut ('nimm lieber die Polar-Werte'). Nicht genannte Quellen rutschen ans Ende — am besten die ganze Wunschliste angeben.",
      },
      reasoning: {
        type: "string",
        description: "Was der Athlet gesagt hat und was sich ändert — KURZ, 1-2 Sätze. Wird als Gedächtnis-Eintrag gespeichert und bei Überlänge gekürzt.",
      },
    },
    required: ["reasoning"],
  },
};

export type SettingsToolInput = {
  sport?: string;
  level?: string;
  goal?: string;
  city?: string;
  timezone?: string;
  birthYear?: number;
  heightCm?: number;
  sex?: string;
  weeklyGoalHours?: number;
  secondarySports?: string[];
  introCompleted?: boolean;
  constraints?: string;
  preferences?: string;
  methodologyPreference?: string;
  morningBriefingEnabled?: boolean;
  morningBriefingTime?: string;
  trainingSkeleton?: unknown[];
  trainingSkeletonEntfernen?: string[];
  trainingSkeletonAufheben?: boolean;
  garminAutoPush?: boolean;
  indexFingerCm?: number;
  sourcePriority?: string[];
  reasoning?: string;
};

export async function executeSettingsTool(userId: string, input: SettingsToolInput): Promise<string> {
  const reasoning = input.reasoning?.trim();
  if (reasoning) {
    await addMemoryEntry(userId, `Einstellungsänderung: ${reasoning}`, "chat");
  }

  const changed: string[] = [];
  // Sport/Level/Saisonziel/Wochenziel/Rahmenbedingungen/Vorlieben wirken
  // direkt auf den Trainingsinhalt — eine Änderung braucht danach eine
  // Neuplanung, damit der angezeigte Plan nicht von der neuen Einstellung
  // abweicht (dasselbe Prinzip wie update_training_plan).
  let needsReplan = false;
  const patch: Partial<{
    sport: Sport;
    level: Level;
    goal: string;
    city: string;
    timezone: string;
    birthYear: number | null;
    heightCm: number | null;
    sex: string | null;
    weeklyGoalHours: number | null;
    secondarySports: string[];
    coachIntroCompleted: boolean;
    constraints: string;
    preferences: string;
    methodologyPreference: string;
    morningBriefingEnabled: boolean;
    morningBriefingTime: string;
    indexFingerCm: number | null;
    sourcePriority: string[] | null;
    trainingSkeleton: TrainingSkeleton | null;
  }> = {};

  if (input.sport && SPORT_IDS.includes(input.sport as Sport)) {
    patch.sport = input.sport as Sport;
    changed.push(`Sportart → ${input.sport}`);
    needsReplan = true;
  }
  if (input.level && LEVEL_IDS.includes(input.level as Level)) {
    patch.level = input.level as Level;
    changed.push(`Level → ${input.level}`);
    needsReplan = true;
  }
  if (input.goal != null) {
    patch.goal = input.goal;
    changed.push("Saisonziel aktualisiert");
    needsReplan = true;
  }
  if (input.city != null) {
    patch.city = input.city;
    changed.push(`Wohnort → ${input.city}`);
  }
  if (input.timezone != null) {
    const zone = zeitzoneOderZurich(input.timezone);
    if (zone !== input.timezone.trim()) {
      return `"${input.timezone}" ist keine gültige IANA-Zeitzone (z.B. Europe/Zurich, America/New_York) — nichts geändert.`;
    }
    patch.timezone = zone;
    changed.push(`Zeitzone → ${zone}`);
  }
  // Koerperdaten fuer den Grundumsatz (6.5). Plausibilitaetsgrenzen, damit ein
  // Tippfehler ("180" als Geburtsjahr) nicht in eine Kalorienrechnung laeuft.
  if (input.birthYear != null) {
    const jahr = new Date().getFullYear();
    if (input.birthYear < jahr - 100 || input.birthYear > jahr - 10) {
      return `${input.birthYear} ist als Geburtsjahr nicht plausibel — nichts geändert.`;
    }
    patch.birthYear = input.birthYear;
    changed.push(`Geburtsjahr → ${input.birthYear}`);
  }
  if (input.heightCm != null) {
    if (input.heightCm < 100 || input.heightCm > 250) {
      return `${input.heightCm} cm ist als Körpergrösse nicht plausibel — nichts geändert.`;
    }
    patch.heightCm = input.heightCm;
    changed.push(`Körpergrösse → ${input.heightCm} cm`);
  }
  if (input.sex != null) {
    const s = input.sex.trim().toLowerCase();
    if (s !== "m" && s !== "w") return `"${input.sex}" muss "m" oder "w" sein — nichts geändert.`;
    patch.sex = s;
    changed.push(`Geschlecht → ${s === "m" ? "männlich" : "weiblich"} (nur für die Grundumsatz-Formel)`);
  }
  if (input.weeklyGoalHours != null) {
    // 0 = "offen lassen, Coach bestimmt" — als null gespeichert.
    patch.weeklyGoalHours = input.weeklyGoalHours > 0 ? input.weeklyGoalHours : null;
    changed.push(
      input.weeklyGoalHours > 0 ? `Wochenbudget → ${input.weeklyGoalHours} h` : "Wochenbudget → bestimmt der Coach",
    );
    needsReplan = true;
  }
  if (input.secondarySports != null) {
    const gueltig = input.secondarySports.filter((sp): sp is Sport => (SPORT_IDS as readonly string[]).includes(sp));
    patch.secondarySports = gueltig;
    changed.push(gueltig.length > 0 ? `Hybrid-Sportarten → ${gueltig.join(", ")}` : "Hybrid-Sportarten → keine");
    needsReplan = true;
  }
  if (input.introCompleted === true) {
    patch.coachIntroCompleted = true;
    changed.push("Kennenlernphase abgeschlossen");
    needsReplan = true;
  }
  if (input.constraints != null) {
    patch.constraints = input.constraints;
    changed.push("Rahmenbedingungen aktualisiert");
    needsReplan = true;
  }
  if (input.preferences != null) {
    patch.preferences = input.preferences;
    changed.push("Vorlieben aktualisiert");
    needsReplan = true;
  }
  if (input.methodologyPreference != null) {
    patch.methodologyPreference = input.methodologyPreference;
    changed.push("Anweisungen an den Coach aktualisiert");
    needsReplan = true;
  }
  if (input.morningBriefingEnabled != null) {
    patch.morningBriefingEnabled = input.morningBriefingEnabled;
    changed.push(`Morgen-Briefing → ${input.morningBriefingEnabled ? "an" : "aus"}`);
  }
  if (input.morningBriefingTime != null) {
    patch.morningBriefingTime = input.morningBriefingTime;
    changed.push(`Morgen-Briefing-Zeit → ${input.morningBriefingTime}`);
  }
  // Plausibilitätsgrenze wie beim früheren Telegram-Dialog: ein Zeigefinger
  // ausserhalb dieser Spanne ist ein Tipp- oder Einheitenfehler.
  if (input.indexFingerCm != null && input.indexFingerCm > 0 && input.indexFingerCm <= 30) {
    patch.indexFingerCm = input.indexFingerCm;
    changed.push(`Zeigefinger-Referenzmass → ${input.indexFingerCm} cm`);
  }
  if (input.sourcePriority != null) {
    // Über resolveSourceOrder: unbekannte Namen fliegen raus, nicht genannte
    // Quellen hängen hinten an. So kann ein unvollständiger Werkzeug-Aufruf
    // keine Quelle aus der Liste kippen — sie würde sonst stillschweigend
    // unsichtbar, und der Athlet fände seine Daten nicht wieder.
    const neu = resolveSourceOrder(input.sourcePriority);
    patch.sourcePriority = neu;
    changed.push(`Quellen-Reihenfolge → ${neu.join(" vor ")}`);
  }

  // R-35: Skelett setzen, teilweise entfernen oder ganz aufheben.
  //
  // MERGE STATT ERSETZEN: eine Struktur wird im Gespräch über mehrere Züge
  // ausgehandelt ("Di und Do" … "ach ja, Sa ist der Longrun"). Ein voll
  // ersetzendes Feld würde beim zweiten Zug alles verlieren, was im ersten
  // vereinbart wurde — und das Modell müsste den kompletten Stand jedes Mal
  // fehlerfrei wiederholen.
  if (input.trainingSkeletonAufheben) {
    patch.trainingSkeleton = null;
    changed.push("Wochenskelett aufgehoben");
    needsReplan = true;
  } else if (
    (Array.isArray(input.trainingSkeleton) && input.trainingSkeleton.length > 0) ||
    (Array.isArray(input.trainingSkeletonEntfernen) && input.trainingSkeletonEntfernen.length > 0)
  ) {
    const profil = await getAthleteProfile(userId);
    const patchEintraege = normalisiereSkelett({ eintraege: input.trainingSkeleton ?? [] })?.eintraege ?? [];
    const entfernen = (input.trainingSkeletonEntfernen ?? [])
      .filter((t): t is Wochentag => (WOCHENTAGE as readonly string[]).includes(t))
      .map((tag) => ({ tag }));
    const neu = mergeSkelett(profil.trainingSkeleton, patchEintraege, entfernen, { quelle: "chat" });
    // NUR bei echter Änderung neu planen — sonst löst jeder Zug einer
    // Aushandlung eine eigene Neuplanung aus, und die Läufe überholen sich.
    const gleich =
      JSON.stringify(neu?.eintraege ?? null) === JSON.stringify(profil.trainingSkeleton?.eintraege ?? null);
    if (!gleich) {
      patch.trainingSkeleton = neu;
      const liste = neu ? neu.eintraege.map((e) => e.tag + (e.slot ? " " + e.slot : "") + " " + e.rolle).join(", ") : "";
      changed.push(neu ? "Wochenskelett: " + liste : "Wochenskelett aufgehoben");
      needsReplan = true;
    }
  }
  try {
    if (Object.keys(patch).length > 0) {
      await updateAthleteProfile(userId, patch);
    }
    if (input.garminAutoPush != null) {
      await setGarminAutoPush(userId, input.garminAutoPush);
      changed.push(`Watch-Auto-Push → ${input.garminAutoPush ? "an" : "aus"}`);
    }
  } catch (err) {
    console.error(`executeSettingsTool: fehlgeschlagen für User ${userId}:`, err);
    return `Einstellungen konnten nicht gespeichert werden: ${err instanceof Error ? err.message : "unbekannter Fehler"}`;
  }


  if (changed.length === 0) {
    return "Keine konkreten Einstellungen angegeben — nichts geändert.";
  }

  if (needsReplan) {
    deferPlanRegeneration(userId, "vom Coach im Gespräch angepasst (Einstellungen)", true);
  }

  return `Einstellungen aktualisiert: ${changed.join(", ")}.${needsReplan ? " Der Plan wird passend dazu im Hintergrund neu erstellt — schau in ca. einer Minute unter Trainingsplan vorbei." : ""}`;
}
