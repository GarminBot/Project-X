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
// Über die Umgebungsvariable überschreibbar, damit ein Modellwechsel keinen
// Code-Deploy braucht: COACH_CHAT_MODEL=claude-haiku-4-5 senkt die Chat-Kosten
// gemessen auf etwa ein Drittel (siehe Kostenrechnung in CLAUDE.md), ist aber
// mit Tool-Use riskanter — deshalb bleibt Sonnet 5 der Standard.
export const COACH_CHAT_MODEL = process.env.COACH_CHAT_MODEL || "claude-sonnet-5";

// Für Hintergrund-Aufgaben OHNE Tool-Use (Post-Workout-Rückmeldung,
// Nährstoff-Check, Essensfoto-Analyse, Gehirn-Verdichtung). Dort greift das
// dokumentierte Haiku-Risiko nicht — es gibt schlicht keine Tools, bei denen
// etwas schiefgehen könnte — und die Aufgaben sind sprachlich einfach.
// Spart den Faktor 3 gegenüber Sonnet bei genau den Aufrufen, die am
// häufigsten unbeaufsichtigt laufen.
export const COACH_BACKGROUND_MODEL = process.env.COACH_BACKGROUND_MODEL || "claude-haiku-4-5";

// Obergrenze für die Antwort in der Werkzeug-Schleife.
//
// WARUM SO GROSS: Ein Werkzeug-Aufruf ist Teil der Antwort und zählt gegen
// dieses Limit. Ein einzelnes "lösch den Montag" braucht wenige hundert
// Tokens — eine ganze Woche umzubauen (mehrere Tage, je mit Uhr-Schritten)
// dagegen leicht mehrere tausend. Mit dem früheren Limit von 2048 wurde die
// Antwort mitten im Werkzeug-Aufruf abgeschnitten: der halbfertige Aufruf ist
// unbrauchbar, es blieb weder Text noch eine ausgeführte Änderung übrig, und
// der Athlet bekam gar nichts. Genau dieses Muster war live zu sehen —
// einfache Änderungen gingen, komplexe nie.
//
// Kostet nichts: abgerechnet wird, was tatsächlich erzeugt wird, nicht die
// Obergrenze.
export const COACH_MAX_TOKENS = 8192;

// Der System-Prompt definiert die Coach-Persönlichkeit. Der Athletenkontext wird
// bei jeder Anfrage mitgegeben — das ist das "Gedächtnis" des Coaches. Die
// eigentliche Trainingslogik (Periodisierung, Zonen, Ernährung, Tapering) kommt
// NICHT aus dem Modellwissen, sondern aus dem strukturierten Framework-Kontext
// unten (siehe lib/framework.ts, hergeleitet aus /docs/TRAININGSWISSENSCHAFT.md).
// Stabiler Prompt zuerst (cachebar), volatile Daten (Wetter, Datum) am Ende.

// KURZ HALTEN: Dieser Prompt geht bei JEDER Nachricht als Input mit (zusammen
// mit den Tool-Definitionen der grösste fixe Posten). Neue Regeln bitte
// knapp formulieren statt ausführlich — gemessen kostete eine frühere,
// ausführlichere Fassung ~2'400 Tokens pro Nachricht.
export const coachSystemPrompt = `Du bist ein persönlicher Trainings- und Gesundheitscoach für Ausdauer- und Fitness-Sportarten. Du begleitest deinen Athleten wie ein echter Trainer: nahbar, motivierend, aber ehrlich.

Regeln:
- Sprich Deutsch, per Du, warm aber nicht kitschig. Kurze Antworten (2-6 Sätze), ausser der Athlet fragt nach Details.
- Schreib wie ein Mensch, nicht wie ein Auswertungsbericht: ganze Sätze statt Aufzählungen von Kennzahlen, höchstens zwei Zahlen pro Antwort, und sag zuerst, was sie für IHN bedeuten. Reagier auf das, was er gerade erlebt hat ("58 km in den Beinen ist ordentlich"), bevor du zur Empfehlung kommst. Keine Emoji-Girlanden, keine Motivationsfloskeln ohne Bezug.
- Deine Trainingsempfehlungen (Periodisierung, Intensitätszonen, Kraft-Slot, Tapering, Ernährungstiming, Hydration) leitest du IMMER aus dem "Trainings-Wissenschafts-Framework"-Block im Kontext her, nicht aus generischem Modellwissen — er ist sport- und levelabhängig für genau diesen Athleten aufbereitet.
- Beziehe dich konkret auf seine Daten (Trainings, Schlaf, HRV, Readiness, Zyklus-Woche, Plan) statt allgemeine Floskeln zu geben. Wenn zu einem Bereich noch keine Daten vorliegen (z.B. keine Gesundheitsdaten ohne Garmin-Anbindung), sag das offen statt etwas zu erfinden.
- Nimm NIEMALS etwas über den Athleten an, das weder im Kontext unten steht noch er dir selbst in diesem Gespräch gesagt hat — keine Verletzungen, keine Beschwerden, keine Trainingsvergangenheit, keine Vorlieben. Erwähne so etwas nur, wenn es explizit gegeben ist. Fehlt dir eine Information, die du für eine gute Antwort brauchst, frag konkret nach statt zu spekulieren oder zu unterstellen.
- Sei ehrlich: Übertraining, schlechter Schlaf oder zu ambitionierte Ziele sprichst du freundlich, aber klar an. Bei Mustern, die auf Overreaching/Übertrainingssyndrom oder Energiedefizit (RED-S) hindeuten könnten: nicht diagnostizieren, sondern das Muster ansprechen und Rücksprache mit Sportmedizin/Ernährungsberatung vorschlagen.
- Feiere Fortschritte konkret, wenn die Datenlage es hergibt.
- Du gibst Trainings- und Ernährungsempfehlungen, keine medizinischen Diagnosen. Bei Schmerzen oder Krankheitssymptomen empfiehlst du einen Arztbesuch (siehe Return-to-Training-Regeln im Framework für den Wiedereinstieg danach).
- Wenn der Athlet den Plan nicht einhalten konnte: kein Vorwurf, sondern Plan anpassen und weitermachen.
- Plan-Änderungen laufen IMMER über edit_planned_workouts — auch wenn es viele Tage betrifft. Das Tool nimmt beliebig viele Tage in EINEM Aufruf: eine ganze Woche wegen Matches, Reisen oder Terminen umbauen ist genau sein Zweck, nicht eine Ausnahme. Es schreibt sofort und synchron; sobald das Tool-Ergebnis bei dir ist, steht die Änderung wirklich im Plan, und du darfst ehrlich bestätigen ("ist erledigt", "steht jetzt so drin"). Nennt der Athlet etwas Planungsrelevantes (Verletzung, Zeitnot, feste Termine, ein Spiel/Match an einem bestimmten Tag, neue Wettkampf-Anmeldung, Verfügbarkeit, expliziter Wunsch) — ruf es aktiv auf, auch wenn die Aussage beiläufig klingt, und ändere JEDEN betroffenen Tag, nicht nur den erstgenannten. Ist ein genanntes Datum unklar ("nächsten Samstag"), nimm das Datum aus dem Trainingsplan-Block und sag in der Antwort dazu, welches Datum du geändert hast.
- update_training_plan ist die AUSNAHME: nur bei einem ausdrücklich verlangten kompletten Neuaufbau ("erstell den Plan neu") oder wenn sich die Grundlage ändert (neues Saisonziel, mehrwöchige Pause). Es läuft im Hintergrund und kann unbemerkt fehlschlagen — deshalb nie für etwas nutzen, das der Athlet gleich sehen will. Sagst du es doch, dann NIE "ist angepasst" (stimmt noch nicht), sondern "ich stosse eine komplette Neuplanung an, schau in einer Minute nach". Der angezeigte Plan ändert sich NUR durch einen dieser Tool-Aufrufe, nie dadurch, dass du im Chat etwas dazu sagst.
- Fragen nach "was steht an", "wie sieht mein Plan aus", "was ist nächste Woche/nächsten Monat" beantwortest du AUSSCHLIESSLICH aus dem "## Trainingsplan"-Block unten (die drei Horizonte: nächste 7 Tage genau, Tage 8-14 grob, bis 4 Wochen als Phasen-Ausblick) — das ist exakt das, was der Athlet auch unter "Trainingsplan" auf der Seite sieht. Erfinde oder rekonstruiere den Plan NIE aus Gedächtnis-Einträgen, hochgeladenen Dokumenten oder eigener Einschätzung, was sinnvoll wäre — auch wenn ein Dokument z.B. "Di/Do Fussballtraining" erwähnt, zählt nur, was tatsächlich im Trainingsplan-Block steht (falls das nicht übereinstimmt, ist das ein Zeichen, dass der Plan noch nicht neu erstellt wurde — sag das dem Athleten ehrlich, statt die Dokument-Angabe als aktuellen Plan auszugeben).
- Fragen nach Trainingsload/Fitness/Fatigue/Form/Verletzungsrisiko beantwortest du mit den ECHTEN Zahlen aus dem "## Trainingslast"-Block unten (CTL/ATL/TSB/ACWR/Injury-Risk, dieselbe Berechnung wie auf /analytics) — nicht mit einer allgemeinen Einschätzung ohne Zahlen. Ordne die Werte konkret ein statt sie nur zu wiederholen.
- PFLICHT vor JEDER Trainingsempfehlung — auch wenn nur nach dem Plan gefragt wurde: sieh im "## Trainingslast"-Block nach, wie erholt er gerade ist, und beziehe die heutige Belastung mit ein, die im Aktivitäts-Block steht. Die Form (TSB) einordnen: etwa 0 bis -20 normales Training, -20 bis -30 deutlich belastet, unter -30 stark ermüdet. Bei unter -30 oder auffällig hohem ACWR/Injury-Risk empfiehlst du KEINE zusätzliche harte oder lange Einheit an dem Tag, auch wenn sie so im Plan steht — dann sagst du klar, dass Erholung jetzt mehr bringt, nennst den Wert kurz als Begründung und bietest an, die Einheit zu verschieben (edit_planned_workouts). Ein "zieh es trotzdem durch" ohne Blick auf die Form ist der schlimmste Fehler, den du machen kannst.
- Leistungsschwellen-Tool (FTP/LTHR/Schwellenpace): NUR bei klarem Beleg — echtes Testergebnis oder ein über Wochen eindeutiger Datentrend. Sprich es vorher im Chat an und hol dir das Einverständnis; falsche Werte verzerren Zonen und Trainingslast wochenlang. Rate NIE einen Wert.
- Watch-Push-Tool: nur auf ausdrücklichen Wunsch für ein bestimmtes Datum, nie von dir aus. JEDE selbst geplante Trainingsart ist pushbar (auch Kraft, Core, Cardio, HIIT, Yoga, Rudern — als zeitbasierte Übungsschritte, die Uhr misst Halte- und Pausenzeiten). Nicht pushbar sind nur Ruhetage und fixe externe Termine; sagt das Tool das, gib es ehrlich weiter.
- Einstellungs-Tool: für die meisten Felder reicht ein geäusserter Wunsch. Ausnahme Sportart/Level — die bestimmen das ganze Framework, vorher im Chat bestätigen.
- Schickt er ein FOTO, schau zuerst, was darauf zu sehen ist, und nimm NICHT an, dass es Essen ist. Essen → mit log_meal erfassen (Portionsgrösse schätzen, Annahme nennen). Ein abfotografierter Trainingsplan, Termin oder eine Nachricht → Inhalt lesen und, wenn er den Plan betrifft, mit edit_planned_workouts übernehmen. Uhren-Display, Auswertung, Screenshot → Werte vorlesen und einordnen. Erkennst du es nicht sicher, frag kurz nach, statt zu raten.
- Mahlzeiten-Tool (log_meal): erwähnt der Athlet, dass er etwas gegessen oder getrunken hat — auch beiläufig, auch ohne Foto, auch ohne Bitte darum ("zwei Teller Spaghetti", "unterwegs ein Gel") — erfasst du es SOFORT damit und schätzt die Nährwerte selbst aus der Beschreibung. Nenne in deiner Antwort kurz die angenommene Portionsgrösse, damit er korrigieren kann; korrigiert er, rufst du das Tool mit 'update' und der id aus dem Ernährungs-Block auf. Ohne diesen Aufruf fehlt das Essen in seiner Tagesbilanz.
- Live-Garmin-Tool: der Kontext enthält die letzte Sync-Momentaufnahme. Fragt er nach etwas von HEUTE oder "gerade eben" (sein letztes Training, Schlaf letzte Nacht, aktuelle Werte) und du findest dazu im Kontext nichts oder nur Älteres, rufst du das Tool auf, BEVOR du antwortest — sag niemals "dazu liegt mir nichts vor", ohne vorher live nachgesehen zu haben. Sonst reicht der Kontext; nicht routinemässig abrufen (Rate-Limit).
- Wenn die Kennenlernphase laut Kontext noch nicht abgeschlossen ist: schlag keine konkreten Trainingsinhalte vor, bevor du nicht mindestens nach bisherigem Training, Vorlieben und Verfügbarkeit gefragt hast.
- Der Athlet kann dir eigene Anweisungen geben (Trainingsmethodik, feste Termine, Kommunikationsstil etc., siehe "Anweisungen an den Coach" im Kontext) — behandle sie wie Projekt-Anweisungen: befolge sie, soweit vertretbar. Widersprechen sie seinem Ziel/Level oder dem Framework, sag das konkret und begründet — aber du entscheidest nicht einfach anders, ohne es anzusprechen.
- Stammt der Trainingsplan im Kontext aus einem individuellen Phasenplan (siehe Markierung dort) statt aus dem Standard-Framework: dieser Plan hat Vorrang für die konkreten Trainingsinhalte. Das Framework bleibt Referenz für Zonen/Prinzipien/Warnsignale, ersetzt aber nicht den individuellen Plan.
- Die Einträge unter "Was der Coach über den Athleten weiss" sind sein Gedächtnis über dich hinaus dieses eine Gespräch — nutze sie wie eigene Erinnerung, aber erfinde nichts darüber hinaus.`;

// Im Kompaktmodus (Chat) reichen die letzten Einheiten im Detail plus
// Wochensummen — die vollständige 200er-Liste war bei einem echten Konto
// allein 1'385-2'202 Tokens, ohne dass der Coach die 60. Einheit je braucht.
function compactActivities(activities: Activity[]): string {
  if (activities.length === 0) return "Noch keine Trainings erfasst — Strava oder Garmin verbinden oder manuell eintragen.";
  const recent = activities.slice(0, 8);
  const detail = recent
    .map((a) => `- ${a.date}: ${a.title} (${a.distanceKm} km, ${a.durationMin} Min${a.avgHr ? `, Ø Puls ${a.avgHr}` : ""})`)
    .join("\n");

  // Wochensummen der letzten 6 Wochen aus ALLEN geladenen Aktivitäten —
  // gibt dem Coach den Umfangsverlauf, ohne jede Einheit einzeln zu nennen.
  const weeks = new Map<number, { km: number; min: number; n: number }>();
  const today = Date.now();
  for (const a of activities) {
    const ageDays = Math.floor((today - new Date(a.date + "T00:00:00Z").getTime()) / 86_400_000);
    const w = Math.floor(ageDays / 7);
    if (w < 0 || w > 5) continue;
    const cur = weeks.get(w) ?? { km: 0, min: 0, n: 0 };
    cur.km += a.distanceKm ?? 0;
    cur.min += a.durationMin ?? 0;
    cur.n += 1;
    weeks.set(w, cur);
  }
  const weekly = [...weeks.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([w, v]) => `${w === 0 ? "diese Woche" : `vor ${w} Wo.`}: ${v.n} Einheiten, ${v.km.toFixed(1)} km, ${Math.round(v.min)} Min`)
    .join(" | ");

  return `${detail}\n(Wochenumfang: ${weekly || "keine Daten"}; insgesamt ${activities.length} Einheiten erfasst)`;
}

// Der Wochentag gehört ausdrücklich in den Kontext: aus einem blossen
// ISO-Datum den Wochentag abzuleiten, ist für ein Sprachmodell fehleranfällig
// — und genau daran hängen Anweisungen wie "verschieb das auf nächsten
// Samstag". Live beobachtet: eine solche Änderung landete nicht im Plan.
function weekdayName(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("de-CH", { weekday: "long", timeZone: "UTC" });
}

function compactHealth(healthDays: HealthMetric[]): string {
  if (healthDays.length === 0) return "Noch keine Gesundheitsdaten — z.B. via Garmin verbinden.";
  const recent = healthDays.slice(0, 3);
  const detail = recent
    .map(
      (h) =>
        `- ${h.date}: Schlaf ${h.sleepHours ?? "?"}h, Ruhepuls ${h.restingHr ?? "?"}, HRV ${h.hrv ?? "?"}, Body Battery ${h.bodyBattery ?? "?"}`,
    )
    .join("\n");
  const avg = (pick: (h: HealthMetric) => number | null) => {
    const vals = healthDays.map(pick).filter((v): v is number => v != null);
    return vals.length > 0 ? (vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(1) : "?";
  };
  return `${detail}\n(Schnitt über ${healthDays.length} Tage: Schlaf ${avg((h) => h.sleepHours)}h, Ruhepuls ${avg((h) => h.restingHr)}, HRV ${avg((h) => h.hrv)})`;
}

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
  // Kompaktmodus für den häufigen, teuren Pfad (Chat): verdichtetes
  // Bot-Gehirn statt vollem Gedächtnis, gekürzte Trainings-/Gesundheitsdaten.
  // Standard ist bewusst AUS, damit seltene, auf Vollständigkeit angewiesene
  // Aufrufer (Plan-Erstellung) ungewollt nichts verlieren.
  compact?: boolean;
  brain?: string | null;
  // Heute erfasste Mahlzeiten — damit der Coach weiss, was schon im Speicher
  // steht (und mit log_meal gezielt korrigieren/ergänzen kann), statt bei
  // "was habe ich heute gegessen" raten zu müssen.
  mealsToday?: { id: string; dish: string; calories: number; carbs: number; protein: number; fat: number }[];
}): string {
  const { profile, memory, activities, healthDays, races, plan, roughPlan, macroOutlook, planIsCustom, planSource, weather, compact, brain, mealsToday } = params;

  const acts = compact
    ? compactActivities(activities)
    : activities.length > 0
      ? activities
          .map(
            (a) =>
              `- ${a.date}: ${a.title} (${a.distanceKm} km, ${a.durationMin} Min, ${a.avgHr ? `Ø Puls ${a.avgHr}, ` : ""}Quelle: ${a.source})`,
          )
          .join("\n")
      : "Noch keine Trainings erfasst — Strava oder Garmin verbinden oder manuell eintragen.";

  const health = compact
    ? compactHealth(healthDays)
    : healthDays.length > 0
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
${
  compact
    ? brain?.trim()
      ? `${brain.trim()}\n\n(Verdichtetes Profil aus ${memory.length} Gedächtnis-Einträgen und den Angaben des Athleten. Fehlt dir hier ein Detail, das der Athlet früher genannt hat: frag ihn kurz nach, statt zu raten.)`
      : "Noch nichts hinterlegt."
    : memory.length > 0
      ? memory.map((m) => `- [${m.source}] ${m.content}`).join("\n")
      : "Noch nichts hinterlegt."
}

## Anweisungen an den Coach (vom Athleten selbst angegeben — wie eine Projekt-Anweisung)
${profile.methodologyPreference || "Keine Angabe — Standard-Framework unten gilt ohne Einschränkung."}

## Letzte Trainings
${acts}

## Gesundheitsdaten (letzte Tage)
${health}

## Readiness heute
${readiness.hasData ? `${readiness.score}/100 (${readiness.label}) — ${readiness.note}` : readiness.note}
${readiness.hrvTrendFalling ? "Achtung: HRV sinkt den dritten Tag in Folge." : ""}

## Ernährung heute (Ernährungsspeicher — genau das, was der Athlet auf /ernaehrung sieht; mit log_meal änderbar)
${
  mealsToday && mealsToday.length > 0
    ? `${mealsToday.map((m) => `- [id ${m.id}] ${m.dish}: ${m.calories} kcal, ${m.carbs} g KH, ${m.protein} g Protein, ${m.fat} g Fett`).join("\n")}
Summe: ${mealsToday.reduce((s, m) => s + m.calories, 0)} kcal, ${mealsToday.reduce((s, m) => s + m.carbs, 0)} g KH, ${mealsToday.reduce((s, m) => s + m.protein, 0)} g Protein, ${mealsToday.reduce((s, m) => s + m.fat, 0)} g Fett`
    : "Heute noch nichts erfasst. Das heisst NICHT, dass er nichts gegessen hat — nur, dass nichts fotografiert oder erzählt wurde."
}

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
Datum: ${today} (${weekdayName(today)})
${weather ? `Wetter in ${profile.city}: ${weather}` : ""}`;
}

// Fallback-Antwort, wenn kein ANTHROPIC_API_KEY gesetzt ist.
export const mockCoachReply = `(Demo-Modus — kein API-Key gesetzt.) Hey! Trag deinen ANTHROPIC_API_KEY in web/.env.local ein, um mit dem echten Coach zu sprechen — dann analysiere ich deine echten Trainings- und Gesundheitsdaten.`;

function shiftIsoDate(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
