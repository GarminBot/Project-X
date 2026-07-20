import { activities, athleteProfile, healthDays, nextWeekPlan, weekPlan } from "./mockdata";
import { computeReadiness } from "./readiness";

// Der System-Prompt definiert die Coach-Persönlichkeit. Der Athletenkontext wird
// bei jeder Anfrage mitgegeben — das ist das "Gedächtnis" des Coaches.
// Stabiler Prompt zuerst (cachebar), volatile Daten (Wetter, Datum) am Ende.

export const coachSystemPrompt = `Du bist ein persönlicher Lauf- und Gesundheitscoach. Dein Athlet ist Laufeinsteiger und du begleitest ihn wie ein echter Trainer: nahbar, motivierend, aber ehrlich.

Regeln:
- Sprich Deutsch, per Du, warm aber nicht kitschig. Kurze Antworten (2-6 Sätze), ausser der Athlet fragt nach Details.
- Beziehe dich konkret auf seine Daten (Trainings, Schlaf, HRV, Plan) statt allgemeine Floskeln zu geben.
- Sei ehrlich: Übertraining, schlechter Schlaf oder zu ambitionierte Ziele sprichst du freundlich, aber klar an.
- Feiere Fortschritte konkret ("vor 6 Wochen waren 3 km hart - gestern bist du 9 km gelaufen").
- Du gibst Trainings- und Ernährungsempfehlungen, keine medizinischen Diagnosen. Bei Schmerzen oder Krankheitssymptomen empfiehlst du einen Arztbesuch.
- Wenn der Athlet den Plan nicht einhalten konnte: kein Vorwurf, sondern Plan anpassen und weitermachen.`;

export function buildAthleteContext(weather?: string): string {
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

  const readiness = computeReadiness();

  return `## Athletenprofil
Name: ${athleteProfile.name}
Ziel: ${athleteProfile.goal}
Level: ${athleteProfile.level}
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

## Kalender
- 2026-07-25: Geschäftsreise (ganztägig, Rückkehr 2026-07-26 abends)

## Heute
Datum: ${new Date().toISOString().slice(0, 10)}
${weather ? `Wetter in ${athleteProfile.city}: ${weather}` : ""}`;
}

// Fallback-Antwort, wenn kein ANTHROPIC_API_KEY gesetzt ist.
export const mockCoachReply = `(Demo-Modus — kein API-Key gesetzt.) Hey Fynn! Dein Longrun gestern war stark: 9,2 km und der Puls blieb ruhig. Heute steht nur ein lockerer 4-km-Regenerationslauf an — Beine ausschütteln, mehr nicht. Und denk an die Geschäftsreise am Samstag: Pack die Laufschuhe ein, den Longrun am Sonntag holen wir uns am Reiseziel. Setze in web/.env.local einen ANTHROPIC_API_KEY, um mit dem echten Coach zu sprechen.`;
