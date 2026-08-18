// Misst blockweise, was bei EINER Chat-Nachricht als Input mitgeht.
//
// Warum das bleibt: Die Kontextgrösse ist der bestimmende Kostenfaktor, und
// sie wächst schleichend — jede neue Regel im System-Prompt, jedes neue
// Werkzeug, jeder neue Kontext-Block. Ohne Messung merkt man das erst an der
// Abrechnung. Aufruf (als Admin): /api/internal/measure?u=<userId>
//
// Die Zahlen sind Zeichen/3.6, nicht count_tokens — für Vorher-Nachher-
// Vergleiche genau genug, für absolute Aussagen nicht. Bei defer_loading wird
// bewusst nur Name+Beschreibung gezählt: das Schema geht erst in den Kontext,
// wenn der Coach das Werkzeug tatsächlich anfordert.
import type { GarminSnapshot } from "@/lib/garminMetrics";
import { requireAdmin } from "@/lib/auth";
import { buildAthleteContext, coachSystemBlocks, HEALTH_CONTEXT_DAYS, jetztBlock } from "@/lib/coach";
import { COACH_TOOLS, coachTools } from "@/lib/coachTools";
import { ladeEngineSettings } from "@/lib/engines/settings";
import { routeFuerAthlet } from "@/lib/llm/modellWahl";
import { getExtendedPlan, getPlanAdherence } from "@/lib/plan";
import {
  getActivities,
  getAthleteProfile,
  getHealthMetrics,
  getMealsForDay,
  getMemoryEntries,
  getRaces,
  getLatestGarminSnapshot,
} from "@/lib/repo";
import { todayRangeZurich } from "@/lib/time";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: Request) {
  const user = await requireAdmin();
  const frage = new URL(req.url).searchParams.get("frage") ?? "Wie soll ich morgen laufen?";
  const userId = new URL(req.url).searchParams.get("u") ?? user.sub;

  const [profile, activities, healthDays, races, memory, garminRow] = await Promise.all([
    getAthleteProfile(userId),
    getActivities(userId, 200),
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS),
    getRaces(userId),
    getMemoryEntries(userId),
    getLatestGarminSnapshot(userId),
  ]);
  // Garmins eigene Trainingsanalyse (VO2max, Trainingsstatus, Readiness,
  // Prognosen) — als jsonb abgelegt, deshalb hier einmal typisiert.
  const garmin = (garminRow?.payload ?? null) as GarminSnapshot | null;
  const r = todayRangeZurich();
  const mealsToday = await getMealsForDay(userId, r.start, r.end);
  const ext = await getExtendedPlan(userId, profile);
  const adherence = await getPlanAdherence(userId, activities);
  const cfg = await ladeEngineSettings();
  // Die Tiefe haengt am Modell dieses Athleten — sonst misst die Route eine
  // Kontextgroesse, die so nie an ein Modell geht.
  const routing = await routeFuerAthlet(userId, "chat", undefined, {
    fremdErlaubt: true,
    werkzeugeNachladen: cfg.werkzeugeNachladen !== 0,
  });

  const kontext = buildAthleteContext({
    profile,
    garmin, memory, activities, healthDays, races,
    plan: ext.plan, roughPlan: ext.roughPlan, macroOutlook: ext.macroOutlook,
    planIsCustom: ext.isCustom, planSource: ext.source, planRoughIsCustom: ext.roughIsCustom,
    planCoverageUntil: ext.customCoverageUntil, currentPhase: ext.currentPhase, adherence,
    compact: true, tiefe: routing.kontextVoll ? "voll" : "knapp", mealsToday, frage, ohneJetzt: true, engineSettings: cfg,
  });

  // Der fluechtige Teil, der an die NEUESTE Nachricht gehaengt wird — also
  // hinter alle Cache-Breakpoints. Er gehoert zur Messung dazu: bis hierher
  // mass diese Route nur den gecachten Prefix und behauptete damit, ein Wert
  // sei "nicht im Kontext", obwohl er ueber diesen Block sehr wohl mitgeht
  // (genau der Fall bei den Tagesschritten).
  const jetzt = jetztBlock(profile, null, { memory, frage, engineSettings: cfg }, garmin, null, null, races, activities);

  // ?roh=1 gibt den Kontext im Klartext zurueck, so wie er ans Modell geht.
  // Die Blockgroessen sagen, WAS teuer ist — nur der Rohtext zeigt, ob ein
  // Wert ueberhaupt drinsteht. Genau daran haengt die Frage, ob der Coach ein
  // Werkzeug bemuehen muss (jeder Werkzeug-Aufruf kostet eine zweite Runde).
  if (new URL(req.url).searchParams.get("roh") === "1") {
    return new Response(
      `${kontext}\n\n===== FLUECHTIG (an der neuesten Nachricht, hinter dem Cache) =====\n${jetzt}`,
      { headers: { "content-type": "text/plain; charset=utf-8" } },
    );
  }

  const system = coachSystemBlocks().map((b) => b.text).join("\n");
  const cfgNachladen = cfg.werkzeugeNachladen !== 0;
  // Bei defer_loading geht das Schema NICHT in den Kontext — nur Name und
  // Beschreibung, damit das Modell das Werkzeug über die Suche findet. Die
  // reine JSON-Länge würde hier also das Gegenteil messen.
  const toolsGezaehlt = coachTools(cfgNachladen)
    .map((t) => {
      const r = t as unknown as Record<string, unknown>;
      if (r.defer_loading === true) return JSON.stringify({ name: r.name, description: r.description });
      return JSON.stringify(t);
    })
    .join("");
  const tools = toolsGezaehlt;
  const toolsVoll = JSON.stringify(COACH_TOOLS);

  // Kontext nach "## "-Überschriften aufteilen, um die Kostentreiber zu sehen.
  const bloecke: Record<string, number> = {};
  for (const teil of kontext.split(/^## /m)) {
    if (!teil.trim()) continue;
    const titel = teil.split("\n")[0].trim();
    bloecke[titel] = (bloecke[titel] ?? 0) + teil.length;
  }

  const zeichenProToken = 3.6; // deutsche Prosa, konservativ
  const tok = (z: number) => Math.round(z / zeichenProToken);

  return Response.json({
    gemessenFuer: userId,
    modell: routing.model,
    tiefe: routing.kontextVoll ? "voll" : "knapp",
    gedaechtnisEintraege: memory.length,
    aktivitaeten: activities.length,
    zeichen: {
      systemPrompt: system.length,
      werkzeugDefinitionen: tools.length,
      werkzeugDefinitionenVoll: toolsVoll.length,
      athletenkontext: kontext.length,
      fluechtig: jetzt.length,
      gesamt: system.length + tools.length + kontext.length + jetzt.length,
    },
    tokens: {
      systemPrompt: tok(system.length),
      werkzeugDefinitionen: tok(tools.length),
      werkzeugDefinitionenVoll: tok(toolsVoll.length),
      athletenkontext: tok(kontext.length),
      fluechtig: tok(jetzt.length),
      gesamt: tok(system.length + tools.length + kontext.length + jetzt.length),
    },
    // Was NUR im fluechtigen Block steht, geht trotzdem ans Modell — es ist
    // nur nicht Teil des gecachten Prefix. Ohne diese Zeile las man die
    // Blockliste falsch.
    fluechtigerBlock: jetzt,
    kontextBloecke: Object.fromEntries(
      Object.entries(bloecke).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, `${v} Zeichen (~${tok(v)} Tokens)`]),
    ),
    werkzeuge: Object.fromEntries(
      COACH_TOOLS.map((t) => {
        const beschreibung = ("description" in t ? String(t.description ?? "") : "").length;
        const schema = JSON.stringify("input_schema" in t ? t.input_schema : {}).length;
        return [t.name, { beschreibung, schema, tokens: tok(beschreibung + schema) }] as const;
      }).sort((a, b) => b[1].tokens - a[1].tokens),
    ),
  });
}
