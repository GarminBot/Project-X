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
import { stilFuer, stilSuffix } from "@/lib/coachStil";
import { routeFuerAthlet } from "@/lib/llm/modellWahl";
import { ladePlanSicht, getPlanAdherence } from "@/lib/plan";
import { bauePlanRequest } from "@/lib/phasePlan";
import { planFenster } from "@/lib/planFenster";
import {
  getActivities,
  getAthleteProfile,
  getHealthMetrics,
  getMealsForDay,
  getMemoryEntries,
  getMesswerte,
  getRaces,
  getRennserien,
  getLatestGarminSnapshot, getVerbundeneApps, getZyklusTage } from "@/lib/repo";
import { todayIsoZurich, todayRangeZurich } from "@/lib/time";
import { ladeKrankheitsVorgeschichte } from "@/lib/krankheitLaden";
import { ladeBestaetigteWochen } from "@/lib/planProtokoll";
import { ladeEigenePrognoseKontext } from "@/lib/eigenePrognoseLaden";
import { LAST_ZEILEN } from "@/lib/trainingLoad";
import { ladeMahlzeitenFenster } from "@/lib/mahlzeitenFenster";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: Request) {
  const user = await requireAdmin();
  const frage = new URL(req.url).searchParams.get("frage") ?? "Wie soll ich morgen laufen?";
  const userId = new URL(req.url).searchParams.get("u") ?? user.sub;

  const [profile, activities, healthDays, races, memory, garminRow, zyklusTage, rennserien, krankheitsVorher, messwerte, bestaetigteWochen] = await Promise.all([
    getAthleteProfile(userId),
    getActivities(userId, LAST_ZEILEN),
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS),
    getRaces(userId),
    getMemoryEntries(userId),
    getLatestGarminSnapshot(userId),
    getZyklusTage(userId),
    getRennserien(userId),
    ladeKrankheitsVorgeschichte(userId),
    getMesswerte(userId),
    ladeBestaetigteWochen(userId, todayIsoZurich()),
  ]);
  // Garmins eigene Trainingsanalyse (VO2max, Trainingsstatus, Readiness,
  // Prognosen) — als jsonb abgelegt, deshalb hier einmal typisiert.
  const garmin = (garminRow?.payload ?? null) as GarminSnapshot | null;
  // Ueber denselben Weg wie die echten Chat-Pfade — sonst misst die Route
  // einen Kontext, den kein Athlet bekommt (in diesem Projekt schon einmal
  // passiert: measure sah nur den Prefix und "bewies" damit, dass Schritte
  // fehlen).
  const { fenster: mahlzeitenFenster, heute: mealsToday } = await ladeMahlzeitenFenster(userId);
  const ext = await ladePlanSicht(userId, profile);
  const adherence = await getPlanAdherence(userId, activities);
  const eigenePrognose = await ladeEigenePrognoseKontext(userId, { heute: todayIsoZurich(), geburtsjahr: profile.birthYear ?? null });
  // Die Tiefe haengt am Modell dieses Athleten — sonst misst die Route eine
  // Kontextgroesse, die so nie an ein Modell geht.
  const routing = await routeFuerAthlet(userId, "chat", undefined, {
    fremdErlaubt: true,
  });

  const kontext = buildAthleteContext({
    // Muss der Chat-Pfad Zeichen fuer Zeichen sein: misst die Route einen
    // anderen Kontext als den, den ein Athlet bekommt, belegt sie das Falsche.
    // In diesem Projekt schon einmal passiert — measure sah nur den Prefix und
    // "bewies" damit, dass Schritte fehlen.
    mahlzeitenFenster,
    profile,
    garmin, eigenePrognose, memory, messwerte, activities, healthDays, krankheitsVorher, zyklusTage, races, rennserien, bestaetigteWochen,
    plan: ext.plan, roughPlan: ext.roughPlan, macroOutlook: ext.macroOutlook,
    planIsCustom: ext.isCustom, planSource: ext.source, planRoughIsCustom: ext.roughIsCustom,
    planCoverageUntil: ext.customCoverageUntil, currentPhase: ext.currentPhase, adherence,
    compact: true, tiefe: routing.kontextVoll ? "voll" : "knapp", mealsToday, ohneJetzt: true,
  });

  // Der fluechtige Teil, der an die NEUESTE Nachricht gehaengt wird — also
  // hinter alle Cache-Breakpoints. Er gehoert zur Messung dazu: bis hierher
  // mass diese Route nur den gecachten Prefix und behauptete damit, ein Wert
  // sei "nicht im Kontext", obwohl er ueber diesen Block sehr wohl mitgeht
  // (genau der Fall bei den Tagesschritten).
  const jetzt = jetztBlock(profile, null, { memory, messwerte, frage }, garmin, null, null, races, activities, healthDays);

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

  // MIT dem Stil-Suffix dieses Athleten, aus demselben Grund wie gleich
  // darunter bei den Werkzeugen: ohne ihn wiese die Messung einen Prefix aus,
  // den kein Athlet bekommt — und diese Route ist genau das Werkzeug, mit dem
  // man solche Abweichungen finden will.
  const system = coachSystemBlocks(stilSuffix(stilFuer(profile)))
    .map((b) => b.text)
    .join("\n");
  // Seit dem 26.08. gehen alle Werkzeuge voll mit — die frühere
  // Sonderbehandlung für `defer_loading` ist damit hinfällig.
  //
  // MIT DEN VERBINDUNGEN DIESES ATHLETEN, nicht der Gesamtliste: seit dem
  // 28.08. lässt coachTools() Werkzeuge für nicht verbundene Apps weg. Die
  // Gesamtliste zu messen würde einen Prefix ausweisen, den kein Athlet
  // bekommt — und genau das soll diese Route ja verhindern.
  const verbundeneApps = await getVerbundeneApps(userId);
  const toolsGezaehlt = coachTools(verbundeneApps).map((t) => JSON.stringify(t)).join("");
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

  // Denselben Kontext noch einmal in der Fassung, die die Plan-Erstellung
  // bekommt (compact=false) — plus die beiden System-Bloecke des Plan-Requests.
  const planKontext = buildAthleteContext({
    mahlzeitenFenster,
    profile,
    garmin, eigenePrognose, memory, activities, healthDays, krankheitsVorher, zyklusTage, races, rennserien, bestaetigteWochen,
    plan: ext.plan, roughPlan: ext.roughPlan, macroOutlook: ext.macroOutlook,
    planIsCustom: ext.isCustom, planSource: ext.source, planRoughIsCustom: ext.roughIsCustom,
    planCoverageUntil: ext.customCoverageUntil, currentPhase: ext.currentPhase, adherence,
    compact: false, mealsToday,
  });
  // Das Fenster eines Neuaufbaus von jetzt (lib/planFenster.ts) — Zuercher Tage,
  // nie die Serverzeit: zwischen 00:00 und 02:00 stuende sonst das Vortagsdatum
  // im Prompt. Fuer die gemessenen Zeichenlaengen ist das folgenlos, aber ein
  // falsches Datum gehoert in keinen Prompt.
  const planReq = bauePlanRequest(planKontext, planFenster(new Date()));
  const planSystem = (planReq.system as { text: string }[]).map((b) => b.text);
  // Zwei feste Bloecke werden hier erwartet (Rahmenwerk, Auftrag) und heute
  // auch immer geliefert. Trotzdem abgesichert: eine Messseite darf nicht
  // abstuerzen, wenn sich der Zuschnitt der System-Bloecke aendert — sie ist
  // ausgerechnet das Werkzeug, mit dem man so etwas untersucht.
  const rahmen = planSystem[0] ?? "";
  const auftrag = planSystem[1] ?? "";
  const planMessung = {
    ...(planSystem.length !== 2
      ? { warnung: `Erwartet wurden 2 System-Bloecke, geliefert ${planSystem.length} — die Zahlen unten sind unvollstaendig.` }
      : {}),
    systemRahmenwerk: `${rahmen.length} Zeichen (~${tok(rahmen.length)} Tokens)`,
    systemAuftrag: `${auftrag.length} Zeichen (~${tok(auftrag.length)} Tokens)`,
    athletenkontextVoll: `${planKontext.length} Zeichen (~${tok(planKontext.length)} Tokens)`,
    gesamtTokens: tok(rahmen.length + auftrag.length + planKontext.length),
    bloeckeVoll: Object.fromEntries(
      planKontext
        .split(/\n(?=## )/)
        .map((t) => [t.split("\n")[0].replace(/^## /, "").slice(0, 60), tok(t.length)] as const)
        .sort((a, b) => b[1] - a[1]),
    ),
  };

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
    // ── PLANUNGS-MODUS ────────────────────────────────────────────────────
    // Der Chat und die Plan-Erstellung sehen NICHT dasselbe: die Planung laeuft
    // mit compact=false (voller Athletenkontext plus Trainingsrealitaet und
    // Vollstaendigkeits-Checkliste) und schickt zusaetzlich das komplette
    // Referenzdokument im System-Prompt mit. Ohne diese Zahlen laesst sich
    // nicht beurteilen, was eine Planung kostet.
    plan: planMessung,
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
