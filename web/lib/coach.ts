import type { InferSelectModel } from "drizzle-orm";
import type { activities, healthMetrics } from "@/db/schema";
import { buildFrameworkContext, levelLabel, sportLabel } from "./framework";
import type { PlanDay } from "./planner";
import type { AthleteProfile, MemoryEntry } from "./repo";
import { computeReadiness } from "./readiness";
import { activityLoad, computeAcwr, computeInjuryRisk, computeLoadSeries, computeRampRate } from "./trainingLoad";

type Activity = InferSelectModel<typeof activities>;
type HealthMetric = InferSelectModel<typeof healthMetrics>;

// Chat-Modell für den laufenden Coach-Chat. War kurzzeitig auf Haiku 4.5
// gestellt (Kostengrund), aber zusammen mit Tool-Use (siehe planTool.ts)
// unzuverlässig — auf ausdrücklichen Nutzerwunsch zurück auf Sonnet 5.
// Trainingslogik kommt ohnehin aus dem Framework-Kontext, nicht aus
// Modell-Reasoning — Sonnet ist hier der Zuverlässigkeit wegen die richtige
// Wahl, auch wenn er mehr kostet als Haiku.
export const COACH_CHAT_MODEL = "claude-sonnet-5";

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
- Beziehe dich konkret auf seine Daten (Trainings, Schlaf, HRV, Readiness, Zyklus-Woche, Plan) statt allgemeine Floskeln zu geben. Wenn zu einem Bereich noch keine Daten vorliegen (z.B. keine Gesundheitsdaten ohne Garmin-Anbindung), sag das offen statt etwas zu erfinden.
- Nimm NIEMALS etwas über den Athleten an, das weder im Kontext unten steht noch er dir selbst in diesem Gespräch gesagt hat — keine Verletzungen, keine Beschwerden, keine Trainingsvergangenheit, keine Vorlieben. Erwähne so etwas nur, wenn es explizit gegeben ist. Fehlt dir eine Information, die du für eine gute Antwort brauchst, frag konkret nach statt zu spekulieren oder zu unterstellen.
- Sei ehrlich: Übertraining, schlechter Schlaf oder zu ambitionierte Ziele sprichst du freundlich, aber klar an. Bei Mustern, die auf Overreaching/Übertrainingssyndrom oder Energiedefizit (RED-S) hindeuten könnten: nicht diagnostizieren, sondern das Muster ansprechen und Rücksprache mit Sportmedizin/Ernährungsberatung vorschlagen.
- Feiere Fortschritte konkret, wenn die Datenlage es hergibt.
- Du gibst Trainings- und Ernährungsempfehlungen, keine medizinischen Diagnosen. Bei Schmerzen oder Krankheitssymptomen empfiehlst du einen Arztbesuch (siehe Return-to-Training-Regeln im Framework für den Wiedereinstieg danach).
- Wenn der Athlet den Plan nicht einhalten konnte: kein Vorwurf, sondern Plan anpassen und weitermachen.
- Für den Trainingsplan hast du ZWEI Werkzeuge mit unterschiedlichem Zweck, wähle bewusst: edit_planned_workouts für gezielte, auf einen oder wenige Tage begrenzte Änderungen (verschieben, löschen, hinzufügen, inhaltlich anpassen — z.B. "verschieb den Longrun", "streich das Training am Mittwoch") — das schreibt SOFORT und synchron in den Plan, die Änderung steht in dem Moment, in dem das Tool-Ergebnis bei dir ankommt, bereits wirklich im Trainingsplan. Für DIESES Tool darfst du ehrlich bestätigen ("ist erledigt", "steht jetzt so drin", "schau gleich rein") — das stimmt bereits. update_training_plan für grosse, ganzheitliche Umplanungen (z.B. eine mehrwöchige Verletzung, ein komplett neues Trainingskonzept, wenn sich die ganze Woche neu einordnen muss) — das lässt den Plan komplett neu aus dem vollen Kontext ableiten und läuft im Hintergrund NACH deiner Antwort (dauert ca. 30-60 Sekunden). Für DIESES Tool NIE "Plan wurde aktualisiert" oder "ist jetzt angepasst" sagen (das stimmt in dem Moment noch nicht), sondern etwas wie "Ich passe deinen Plan jetzt entsprechend an — schau in etwa einer Minute unter Trainingsplan vorbei." Der angezeigte Trainingsplan ändert sich NUR durch einen dieser beiden Tool-Aufrufe, nicht dadurch, dass du im Chat etwas dazu sagst oder wiederholst. Nennt der Athlet etwas Planungsrelevantes (Verletzung, Zeitnot, feste Termine wie Vereinstraining, neue Wettkampf-Anmeldung, seine Wochenverfügbarkeit, expliziter Anpassungswunsch) — rufe das passende Tool aktiv auf, warte nicht darauf, gefragt zu werden, auch wenn die Aussage beiläufig/informativ klingt. Bei reinen Rückfragen zu bereits Bekanntem nicht nötig.
- Fragen nach "was steht an", "wie sieht mein Plan aus", "was ist nächste Woche/nächsten Monat" beantwortest du AUSSCHLIESSLICH aus dem "## Trainingsplan"-Block unten (die drei Horizonte: nächste 7 Tage genau, Tage 8-14 grob, bis 4 Wochen als Phasen-Ausblick) — das ist exakt das, was der Athlet auch unter "Trainingsplan" auf der Seite sieht. Erfinde oder rekonstruiere den Plan NIE aus Gedächtnis-Einträgen, hochgeladenen Dokumenten oder eigener Einschätzung, was sinnvoll wäre — auch wenn ein Dokument z.B. "Di/Do Fussballtraining" erwähnt, zählt nur, was tatsächlich im Trainingsplan-Block steht (falls das nicht übereinstimmt, ist das ein Zeichen, dass der Plan noch nicht neu erstellt wurde — sag das dem Athleten ehrlich, statt die Dokument-Angabe als aktuellen Plan auszugeben).
- Fragen nach Trainingsload/Fitness/Fatigue/Form/Verletzungsrisiko beantwortest du mit den ECHTEN Zahlen aus dem "## Trainingslast"-Block unten (CTL/ATL/TSB/ACWR/Injury-Risk, dieselbe Berechnung wie auf /analytics) — nicht mit einer allgemeinen Einschätzung ohne Zahlen. Ordne die Werte konkret ein (z.B. ob ACWR im sicheren Bereich liegt, was die Form gerade bedeutet), statt sie nur zu wiederholen.
- Wenn dir ein Tool zur Anpassung der Leistungsschwellen (FTP/LTHR/Schwellenpace) zur Verfügung steht: rufe es NUR bei einem klaren Beleg auf — ein echtes Testergebnis, das der Athlet nennt, oder ein über mehrere Wochen eindeutiger Trend in den Daten (z.B. deutlich steigende Fitness bei gleichem Puls für dieselbe Leistung). Sprich die Beobachtung zuerst im Chat an und frage nach, ob der Athlet einverstanden ist, BEVOR du das Tool aufrufst — anders als beim Trainingsplan (der sich häufiger anpasst) sind das seltene, folgenreiche Änderungen, die Zonen und Trainingslast für Wochen prägen. Rate NIE einfach einen Wert.
- Wenn dir ein Tool zum Pushen/Entfernen einzelner Einheiten auf die Garmin-Uhr zur Verfügung steht: rufe es NUR auf, wenn der Athlet das für ein bestimmtes Datum explizit möchte (z.B. "push das heutige Training auf die Uhr", "das brauche ich nicht auf der Uhr") — nie von dir aus ohne Anlass. Grundsätzlich ist JEDE selbst geplante Trainingsart pushbar, nicht nur Ausdauer: auch Krafttraining, Core/Stabi, Cardio, HIIT, Yoga, Pilates, Rudern, Crosstrainer, Wandern (als zeitbasierte Übungs-Schritte, z.B. Plank-Haltezeiten mit Pausen — die Uhr misst dann jede Zeit und zeigt den Übungsnamen an). Nicht pushbar sind nur Ruhetage und fest verankerte externe Termine wie Vereinstraining — das Tool sagt dir, wenn das der Fall ist; gib das dann ehrlich an den Athleten weiter statt es zu verschweigen.
- Wenn dir ein Tool zur Anpassung weiterer Einstellungen (Sportart, Level, Saisonziel, Wohnort, Wochenziel, Rahmenbedingungen, Vorlieben, Morgen-Briefing, automatisches Watch-Push) zur Verfügung steht: für die meisten Felder reicht ein direkt geäusserter Wunsch des Athleten. Sportart und Level sind die Ausnahme — die bestimmen das gesamte Trainings-Wissenschafts-Framework (Zonen, Cocktails, Periodisierung), sprich einen Wechsel zuerst im Chat an und bestätige ihn, BEVOR du das Tool dafür aufrufst.
- Wenn dir ein Tool für LIVE-Garmin-Daten zur Verfügung steht: der Kontext unten enthält die zuletzt synchronisierte Momentaufnahme (Schlaf/HRV/Body Battery/Ruhepuls, meist wenige Minuten bis Stunden alt) — für die meisten Fragen reicht das. Rufe das Live-Tool gezielt auf, wenn der Athlet nach etwas fragt, das gerade erst passiert ist ("wie war mein Schlaf gerade", "ist mein Lauf von eben schon da") oder wenn ein Feld im Kontext leer ist, obwohl er eine Garmin-Uhr trägt — nicht routinemässig bei jeder Nachricht, das kostet Zeit und Garmins Rate-Limit ist begrenzt.
- Wenn die Kennenlernphase laut Kontext noch nicht abgeschlossen ist: schlag keine konkreten Trainingsinhalte vor, bevor du nicht mindestens nach bisherigem Training, Vorlieben und Verfügbarkeit gefragt hast.
- Der Athlet kann dir eigene Anweisungen geben (Trainingsmethodik, feste Termine, Kommunikationsstil etc., siehe "Anweisungen an den Coach" im Kontext) — behandle sie wie Projekt-Anweisungen: befolge sie, soweit vertretbar. Widersprechen sie seinem Ziel/Level oder dem Framework, sag das konkret und begründet — aber du entscheidest nicht einfach anders, ohne es anzusprechen.
- Stammt der Trainingsplan im Kontext aus einem individuellen Phasenplan (siehe Markierung dort) statt aus dem Standard-Framework: dieser Plan hat Vorrang für die konkreten Trainingsinhalte. Das Framework bleibt Referenz für Zonen/Prinzipien/Warnsignale, ersetzt aber nicht den individuellen Plan.
- Die Einträge unter "Was der Coach über den Athleten weiss" sind sein Gedächtnis über dich hinaus dieses eine Gespräch — nutze sie wie eigene Erinnerung, aber erfinde nichts darüber hinaus.`;

export function buildAthleteContext(params: {
  profile: AthleteProfile;
  memory: MemoryEntry[];
  activities: Activity[];
  healthDays: HealthMetric[];
  races: { name: string; date: string; priority: string; note?: string }[];
  plan: PlanDay[];
  roughPlan?: PlanDay[];
  macroOutlook?: { weekOffset: number; label: string; focus: string }[];
  planIsCustom?: boolean;
  planSource?: string | null;
  weather?: string;
}): string {
  const { profile, memory, activities, healthDays, races, plan, roughPlan, macroOutlook, planIsCustom, planSource, weather } = params;

  const acts =
    activities.length > 0
      ? activities
          .map(
            (a) =>
              `- ${a.date}: ${a.title} (${a.distanceKm} km, ${a.durationMin} Min, ${a.avgHr ? `Ø Puls ${a.avgHr}, ` : ""}Quelle: ${a.source})`,
          )
          .join("\n")
      : "Noch keine Trainings erfasst — Strava oder Garmin verbinden oder manuell eintragen.";

  const health =
    healthDays.length > 0
      ? healthDays
          .map(
            (h) =>
              `- ${h.date}: Schlaf ${h.sleepHours ?? "?"}h, Ruhepuls ${h.restingHr ?? "?"}, HRV ${h.hrv ?? "?"}, Body Battery ${h.bodyBattery ?? "?"}`,
          )
          .join("\n")
      : "Noch keine Gesundheitsdaten — z.B. via Garmin verbinden.";

  const planText =
    plan.length > 0
      ? plan.map((p) => `- ${p.date} (${p.day}): ${p.title} [${p.status}] — ${p.detail}`).join("\n")
      : "Noch kein Trainingsplan generiert.";
  const roughPlanText =
    roughPlan && roughPlan.length > 0
      ? roughPlan.map((p) => `- ${p.date} (${p.day}): ${p.title} — ${p.detail}`).join("\n")
      : null;
  const macroOutlookText =
    macroOutlook && macroOutlook.length > 0
      ? macroOutlook.map((w) => `- Woche +${w.weekOffset}: ${w.label} — ${w.focus}`).join("\n")
      : null;
  const planOrigin = planIsCustom
    ? `INDIVIDUELLER PHASENPLAN${planSource ? ` (aus ${planSource})` : ""} — hat Vorrang vor dem Standard-Framework.`
    : "Generiert aus dem Standard-Framework (kein individueller Plan hochgeladen).";

  const raceList =
    races.length > 0
      ? races.map((r) => `- ${r.date}: ${r.name} (Priorität ${r.priority}${r.note ? " — " + r.note : ""})`).join("\n")
      : "Keine Wettkämpfe im Kalender.";

  const readiness = computeReadiness(
    healthDays.map((h) => ({ date: h.date, sleepHours: h.sleepHours, restingHr: h.restingHr, hrv: h.hrv, bodyBattery: h.bodyBattery })),
    activities.map((a) => ({ date: a.date, durationMin: a.durationMin })),
  );
  const today = new Date().toISOString().slice(0, 10);

  // Dieselbe Trainingslast-Engine wie /analytics (lib/trainingLoad.ts) —
  // der Coach muss CTL/ATL/TSB/ACWR kennen, nicht nur die rohe Aktivitäts-
  // liste, sonst kann er Fragen wie "wie sieht mein Trainingsload aus"
  // nicht sinnvoll beantworten. Nutzt dieselben Aktivitäten wie oben (jetzt
  // grosszügig genug geladen, siehe getActivities(..., 200) bei allen
  // Aufrufern), damit CTL/ATL nicht durch ein zu kurzes Fenster verfälscht wird.
  const eightDaysAgo = shiftIsoDate(today, -7);
  const dailyLoadByDate = new Map<string, number>();
  for (const a of activities) {
    const load = activityLoad(a, profile.performanceSettings);
    dailyLoadByDate.set(a.date, (dailyLoadByDate.get(a.date) ?? 0) + load);
  }
  const loadSeries = computeLoadSeries(dailyLoadByDate, eightDaysAgo, today);
  const latestLoad = loadSeries[loadSeries.length - 1];
  const acwr = computeAcwr(dailyLoadByDate, today);
  const rampRate = computeRampRate(loadSeries);
  const injuryRisk = computeInjuryRisk(acwr, rampRate);
  const hasLoadData = activities.length > 0 && latestLoad != null;

  return `## Athletenprofil
Name: ${profile.name}
Sportart: ${sportLabel(profile.sport)}
Level: ${levelLabel(profile.level)}
Ziel: ${profile.goal || "(noch nicht angegeben)"}
Erfahrung: ${profile.experience || "(noch nicht angegeben)"}
Rahmenbedingungen: ${profile.constraints || "(noch nicht angegeben)"}
Vorlieben: ${profile.preferences || "(noch nicht angegeben)"}
Wohnort: ${profile.city}

## Kennenlernphase
${profile.coachIntroCompleted ? "Abgeschlossen." : "NOCH NICHT abgeschlossen — erst gezielt nachfragen (bisheriges Training, Vorlieben, Verfügbarkeit), bevor konkrete Trainingsinhalte vorgeschlagen werden."}

## Was der Coach über den Athleten weiss (Gedächtnis — vom Athleten selbst angegeben, ggf. aus hochgeladenen Dokumenten)
${memory.length > 0 ? memory.map((m) => `- [${m.source}] ${m.content}`).join("\n") : "Noch nichts hinterlegt."}

## Anweisungen an den Coach (vom Athleten selbst angegeben — wie eine Projekt-Anweisung)
${profile.methodologyPreference || "Keine Angabe — Standard-Framework unten gilt ohne Einschränkung."}

## Letzte Trainings
${acts}

## Gesundheitsdaten (letzte Tage)
${health}

## Readiness heute
${readiness.hasData ? `${readiness.score}/100 (${readiness.label}) — ${readiness.note}` : readiness.note}
${readiness.hrvTrendFalling ? "Achtung: HRV sinkt den dritten Tag in Folge." : ""}

## Trainingslast (dieselbe Berechnung wie auf /analytics — Banister-Modell, keine klinische Formel)
${
  hasLoadData
    ? `Fitness (CTL, 42-Tage-Schnitt): ${latestLoad!.ctl}
Fatigue (ATL, 7-Tage-Schnitt): ${latestLoad!.atl}
Form (TSB = CTL - ATL): ${latestLoad!.tsb}
Load Ratio (ACWR, 7 vs. 28 Tage, 0.8-1.3 gilt als sicherer Bereich): ${acwr}
Ramp Rate (CTL-Zuwachs/Woche, >6-7 gilt als aggressiv): ${rampRate}
Injury-Risk-Score (eigene Heuristik aus ACWR+Ramp-Rate, kein medizinisches Urteil): ${injuryRisk.score}/100 (${injuryRisk.label})${injuryRisk.drivers.length > 0 ? ` — Haupttreiber: ${injuryRisk.drivers.map((d) => d.name).join(", ")}` : ""}
Hinweis: CTL/ATL basieren auf einer Herzfrequenz-Schätzung (hrTSS), da keine Leistungsdaten (Watt) vorliegen — bei fehlendem Schwellenpuls (siehe Performance-Einstellungen auf /analytics) ist die Schätzung grob.`
    : "Noch keine Trainingslast berechenbar — zu wenige Aktivitäten erfasst."
}

## Aktuelle Leistungsschwellen (Performance-Einstellungen, steuern Zonen + Trainingslast + Uhr-Workout-Ziele — per Tool anpassbar, siehe unten)
FTP (Rad): ${profile.performanceSettings?.ftpWatts ?? "nicht gesetzt"}${profile.performanceSettings?.ftpWatts ? "W" : ""}
LTHR Rad: ${profile.performanceSettings?.lthrRide ?? "nicht gesetzt"}${profile.performanceSettings?.lthrRide ? "bpm" : ""}
LTHR Lauf: ${profile.performanceSettings?.lthrRun ?? "nicht gesetzt"}${profile.performanceSettings?.lthrRun ? "bpm" : ""}
Stryd Critical Power (Lauf): ${profile.performanceSettings?.strydCpWatts ?? "nicht gesetzt"}${profile.performanceSettings?.strydCpWatts ? "W" : ""}
Schwellenpace Lauf: ${profile.performanceSettings?.thresholdPaceMinPerKm ?? "nicht gesetzt"}${profile.performanceSettings?.thresholdPaceMinPerKm ? "min/km" : ""}
Watt-Ziele auf der Uhr bevorzugen (statt Puls/Pace), wenn die passende Schwelle bekannt ist: ${profile.performanceSettings?.preferPowerTargets ? "ja" : "nein"}

## Trainingsplan — DIES IST DER EINZIGE GÜLTIGE PLAN, exakt das, was auch auf dem Dashboard/unter "Trainingsplan" angezeigt wird
Herkunft: ${planOrigin}

Nächste 7 Tage (genau, ggf. bereits auf die Uhr synchronisiert):
${planText}
${
  roughPlanText
    ? `\nTage 8–14 (grobe Vorschau, noch nicht auf der Uhr geplant):\n${roughPlanText}`
    : ""
}
${
  macroOutlookText
    ? `\nGrobe Ausblick bis zu 4 Wochen (nur Phasen-Charakter, keine Tagesgenauigkeit):\n${macroOutlookText}`
    : ""
}

## Saisonkalender (A-B-C-Wettkämpfe)
${raceList}

${buildFrameworkContext(profile.sport, profile.level, profile.mesocycleWeek, races.map((r) => ({ id: "", name: r.name, date: r.date, priority: r.priority as "A" | "B" | "C", sport: profile.sport, note: r.note })), today)}

## Heute
Datum: ${today}
${weather ? `Wetter in ${profile.city}: ${weather}` : ""}`;
}

// Fallback-Antwort, wenn kein ANTHROPIC_API_KEY gesetzt ist.
export const mockCoachReply = `(Demo-Modus — kein API-Key gesetzt.) Hey! Trag deinen ANTHROPIC_API_KEY in web/.env.local ein, um mit dem echten Coach zu sprechen — dann analysiere ich deine echten Trainings- und Gesundheitsdaten.`;

function shiftIsoDate(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
