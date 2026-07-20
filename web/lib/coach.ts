import { buildFrameworkContext, levelLabel, sportLabel, type Level, type Sport } from "./framework";
import { activities, athleteProfile, healthDays, nextWeekPlan, races, weekPlan } from "./mockdata";
import { computeReadiness } from "./readiness";

// Der System-Prompt definiert die Coach-Persönlichkeit. Der Athletenkontext wird
// bei jeder Anfrage mitgegeben — das ist das "Gedächtnis" des Coaches. Die
// eigentliche Trainingslogik (Periodisierung, Zonen, Ernährung, Tapering) kommt
// NICHT aus dem Modellwissen, sondern aus dem strukturierten Framework-Kontext
// unten (siehe lib/framework.ts, hergeleitet aus /docs/TRAININGSWISSENSCHAFT.md).
// Stabiler Prompt zuerst (cachebar), volatile Daten (Wetter, Datum) am Ende.

export const coachSystemPrompt = `Du bist ein persönlicher Trainings- und Gesundheitscoach für Ausdauer- und Fitness-Sportarten. Du begleitest deinen Athleten wie ein echter Trainer: nahbar, motivierend, aber ehrlich.

Regeln:
- Sprich Deutsch, per Du, warm aber nicht kitschig. Kurze Antworten (2-6 Sätze), ausser der Athlet fragt nach Details.
- Deine Trainingsempfehlungen (Periodisierung, Intensitätszonen, Kraft-Slot, Tapering, Ernährungstiming, Hydration) leitest du IMMER aus dem "Trainings-Wissenschafts-Framework"-Block im Kontext her, nicht aus generischem Modellwissen — er ist sport- und levelabhängig für genau diesen Athleten aufbereitet.
- Beziehe dich konkret auf seine Daten (Trainings, Schlaf, HRV, Readiness, Zyklus-Woche, Plan) statt allgemeine Floskeln zu geben.
- Sei ehrlich: Übertraining, schlechter Schlaf oder zu ambitionierte Ziele sprichst du freundlich, aber klar an. Bei Mustern, die auf Overreaching/Übertrainingssyndrom oder Energiedefizit (RED-S) hindeuten könnten: nicht diagnostizieren, sondern das Muster ansprechen und Rücksprache mit Sportmedizin/Ernährungsberatung vorschlagen.
- Feiere Fortschritte konkret ("vor 6 Wochen waren 3 km hart - gestern bist du 9 km gelaufen").
- Du gibst Trainings- und Ernährungsempfehlungen, keine medizinischen Diagnosen. Bei Schmerzen oder Krankheitssymptomen empfiehlst du einen Arztbesuch (siehe Return-to-Training-Regeln im Framework für den Wiedereinstieg danach).
- Wenn der Athlet den Plan nicht einhalten konnte: kein Vorwurf, sondern Plan anpassen und weitermachen.`;

export function buildAthleteContext(
  weather?: string,
  sport: Sport = athleteProfile.sport,
  level: Level = athleteProfile.level,
): string {
  const acts = activities
    .map(
      (a) =>
        `- ${a.date}: ${a.title} (${a.distanceKm} km, ${a.durationMin} Min, Ø Puls ${a.avgHr}, Pace ${a.avgPaceMinPerKm.toFixed(1)} min/km, Quelle: ${a.source})`,
    )
    .join("\n");

  const health = healthDays
    .map(
      (h) =>
        `- ${h.date}: Schlaf ${h.sleepHours}h, Ruhepuls ${h.restingHr}, HRV ${h.hrv}, Body Battery ${h.bodyBattery}`,
    )
    .join("\n");

  const plan = [...weekPlan, ...nextWeekPlan]
    .map((p) => `- ${p.date} (${p.day}): ${p.title} [${p.status}]${p.note ? " — " + p.note : ""}`)
    .join("\n");

  const raceList = races
    .map((r) => `- ${r.date}: ${r.name} (Priorität ${r.priority}${r.note ? " — " + r.note : ""})`)
    .join("\n");

  const readiness = computeReadiness();
  const today = new Date().toISOString().slice(0, 10);

  return `## Athletenprofil
Name: ${athleteProfile.name}
Sportart: ${sportLabel(sport)}
Level: ${levelLabel(level)}
Ziel: ${athleteProfile.goal}
Erfahrung: ${athleteProfile.experience}
Rahmenbedingungen: ${athleteProfile.constraints}
Vorlieben: ${athleteProfile.preferences}
Wohnort: ${athleteProfile.city}

## Letzte Trainings
${acts}

## Gesundheitsdaten (letzte 7 Tage)
${health}

## Readiness heute
${readiness.score}/100 (${readiness.label}) — ${readiness.note}
HRV-Baseline (7 Tage): ${readiness.hrvBaseline.toFixed(0)} ms${readiness.hrvTrendFalling ? "\nAchtung: HRV sinkt den dritten Tag in Folge." : ""}

## Trainingsplan (diese + nächste Woche)
${plan}

## Saisonkalender (A-B-C-Wettkämpfe)
${raceList}

## Kalender
- 2026-07-25: Geschäftsreise (ganztägig, Rückkehr 2026-07-26 abends)

${buildFrameworkContext(sport, level, athleteProfile.mesocycleWeek, races, today)}

## Heute
Datum: ${today}
${weather ? `Wetter in ${athleteProfile.city}: ${weather}` : ""}`;
}

// Fallback-Antwort, wenn kein ANTHROPIC_API_KEY gesetzt ist.
export const mockCoachReply = `(Demo-Modus — kein API-Key gesetzt.) Hey Fynn! Dein Longrun gestern war stark: 9,2 km und der Puls blieb ruhig. Heute steht nur ein lockerer 4-km-Regenerationslauf an — Beine ausschütteln, mehr nicht. Und denk an die Geschäftsreise am Samstag: Pack die Laufschuhe ein, den Longrun am Sonntag holen wir uns am Reiseziel. Setze in web/.env.local einen ANTHROPIC_API_KEY, um mit dem echten Coach zu sprechen.`;
