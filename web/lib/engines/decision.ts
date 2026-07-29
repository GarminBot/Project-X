// ── EBENE 2: DECISION ENGINE ────────────────────────────────────────────────
//
// Regeln entscheiden. Das Modell erklärt höchstens noch.
//
// DER KERN DES UMBAUS: Vorher rief jeder proaktive Kanal bedingungslos das
// Modell auf — nach JEDEM Training eine Rückmeldung, JEDEN Morgen ein
// Briefing, JEDEN Abend ein Nährstoff-Check. Das sind drei bis vier bezahlte
// Aufrufe pro Athlet und Tag, auch wenn schlicht nichts passiert ist. Bei
// 1'000 Athleten ist das der Punkt, an dem das Geschäftsmodell kippt.
//
// Jetzt: Diese Datei bewertet den (kostenlos berechneten) Zustand und liefert
// pro Ereignis eine Entscheidung. Nur wenn `needsLlm` true ist, lohnt sich ein
// Modellaufruf. Sonst steht in `message` ein fertiger, deterministischer Text
// — kurz, korrekt, ohne einen einzigen Token.
//
// Die Schwellen stammen aus Abschnitt 5 des Referenzdokuments (Adaptive
// Steuerung) und aus lib/overload.ts / lib/alerts.ts, nicht aus dem Bauch.

import { formatPace } from "../analyticsShaping";
import type { AthleteState } from "./state";

export type DecisionKind =
  | "gesundheits-alarm"
  | "ueberlastung"
  | "einheit-ausgefallen"
  | "training-bemerkenswert"
  | "training-routine"
  | "ernaehrungs-luecke"
  | "plan-laeuft-aus"
  | "alles-normal";

export type Decision = {
  kind: DecisionKind;
  /** Höher = dringender. Steuert, welche Entscheidung eine Nachricht bekommt. */
  gewicht: number;
  /** Nur bei true lohnt ein Modellaufruf. */
  needsLlm: boolean;
  /** Fertiger Text für den Fall ohne Modell. Leer = gar keine Nachricht. */
  message: string;
  /** Bereits gerechnete Fakten — gehen als kurzer Block ins Modell, falls nötig. */
  fakten: string[];
};

// Ein Training gilt als bemerkenswert (und damit als Modellaufruf wert), wenn
// es deutlich von dem abweicht, was der Athlet sonst tut. Reine Routine
// bekommt eine kurze, deterministische Rückmeldung.


// Form (TSB) unter diesem Wert gilt als stark ermüdet (Abschnitt 5.4).


export type CompletedActivity = {
  title: string;
  date: string;
  type: string;
  distanceKm: number;
  durationMin: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
};

/**
 * Bewertet ein gerade abgeschlossenes Training.
 * Gibt zurück, ob es eine echte Einordnung durch das Modell verdient.
 */
export function entscheideNachTraining(
  state: AthleteState,
  activity: CompletedActivity,
  opts: { dauerFaktor?: number; distanzFaktor?: number; tsbStarkErmuedet?: number; langePauseTage?: number } = {},
): Decision {
  const BEMERKENSWERT_DAUER_FAKTOR = opts.dauerFaktor ?? 1.4;
  const BEMERKENSWERT_DISTANZ_FAKTOR = opts.distanzFaktor ?? 1.4;
  const TSB_STARK_ERMUEDET = opts.tsbStarkErmuedet ?? -30;
  const LANGE_PAUSE_TAGE = opts.langePauseTage ?? 7;
  const fakten: string[] = [
    `${activity.title} am ${activity.date}: ${activity.distanceKm} km in ${activity.durationMin} Min` +
      (activity.avgHr ? `, Ø Puls ${activity.avgHr}` : "") +
      (activity.avgPaceMinPerKm ? `, Ø Pace ${formatPace(activity.avgPaceMinPerKm)}` : ""),
  ];

  // ── Gerechnete Vergleichswerte ───────────────────────────────────────────
  // Ohne die schreibt das Modell allgemein ("schöne Einheit"). Mit ihnen kann
  // es konkret werden, ohne selbst rechnen zu müssen — Vorbild ist die vom
  // Athleten gezeigte Referenznachricht ("75 statt 28 TSS", "Z2 120-155 bpm").
  const gleicheArt = state.activities.filter((a) => a.type === activity.type && a.durationMin > 0 && a.date !== activity.date);
  if (gleicheArt.length >= 3) {
    const dSchnitt = Math.round(mittel(gleicheArt.slice(0, 10).map((a) => a.durationMin)));
    const kmSchnitt = mittel(gleicheArt.slice(0, 10).map((a) => a.distanceKm));
    fakten.push(`Sein Schnitt bei dieser Trainingsart: ${dSchnitt} Min / ${kmSchnitt.toFixed(1)} km`);
  }

  const geplant = state.plan.find((p) => p.date === activity.date);
  fakten.push(geplant ? `Laut Plan war heute: ${geplant.title} — ${geplant.detail}` : "Für heute stand nichts im Plan.");

  const wochenStart = new Date(Date.parse(`${activity.date}T00:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10);
  const woche = state.activities.filter((a) => a.date >= wochenStart && a.date <= activity.date);
  if (woche.length > 0) {
    const km = woche.reduce((sum, a) => sum + a.distanceKm, 0);
    const min = woche.reduce((sum, a) => sum + a.durationMin, 0);
    fakten.push(`Diese Woche bisher: ${woche.length} Einheiten, ${km.toFixed(1)} km, ${Math.round(min / 6) / 10} Std`);
  }

  if (state.load) {
    fakten.push(`Fitness ${state.load.ctl}, Ermüdung ${state.load.atl}, Form ${state.load.tsb}` +
      (state.acwr != null ? `, Load Ratio ${state.acwr}` : ""));
  }
  const heute = state.healthDays.find((h) => h.date === activity.date);
  if (heute?.sleepHours != null || heute?.restingHr != null || heute?.hrv != null) {
    fakten.push(
      "Heute: " +
        [heute.sleepHours != null ? `${heute.sleepHours} h Schlaf` : null,
         heute.restingHr != null ? `Ruhepuls ${heute.restingHr}` : null,
         heute.hrv != null ? `HRV ${heute.hrv}` : null].filter(Boolean).join(", "),
    );
  }
  if (state.overload.level !== "ok") {
    fakten.push(`Überlastungs-Prüfung: ${state.overload.level.toUpperCase()}${state.overload.action ? ` — ${state.overload.action}` : ""}`);
  }

  // 1. Überlastung schlägt alles — hier MUSS jemand eingreifen.
  if (state.overload.level === "reduzieren") {
    return {
      kind: "ueberlastung",
      gewicht: 90,
      needsLlm: true,
      message: "",
      fakten: [...fakten, `Überlastungs-Prüfung: REDUZIEREN — ${state.overload.action ?? ""}`],
    };
  }

  // 2. Stark ermüdet nach einer weiteren Einheit — das gehört angesprochen.
  if (state.load && state.load.tsb < TSB_STARK_ERMUEDET) {
    return {
      kind: "ueberlastung",
      gewicht: 80,
      needsLlm: true,
      message: "",
      fakten: [...fakten, `Form (TSB) bei ${Math.round(state.load.tsb)} — stark ermüdet`],
    };
  }

  // 3. Weicht die Einheit deutlich vom eigenen Normalmass ab?
  const gleicheSportart = state.activities.filter((a) => a.type === activity.type && a.durationMin > 0);
  const schnittDauer = gleicheSportart.length >= 5 ? mittel(gleicheSportart.map((a) => a.durationMin)) : null;
  const schnittDistanz = gleicheSportart.length >= 5 ? mittel(gleicheSportart.map((a) => a.distanceKm)) : null;
  const langUngewoehnlich = schnittDauer != null && activity.durationMin > schnittDauer * BEMERKENSWERT_DAUER_FAKTOR;
  const weitUngewoehnlich = schnittDistanz != null && activity.distanceKm > schnittDistanz * BEMERKENSWERT_DISTANZ_FAKTOR;

  // 4. Passt sie zum Plan? Eine Abweichung ist erklärungsbedürftig.
  const geplantHeute = state.plan.find((p) => p.date === activity.date);
  const wichAbVomPlan = Boolean(geplantHeute && geplantHeute.title.toLowerCase().includes("ruhetag"));

  // 5. Erste Einheit nach längerer Pause.
  const vorherige = state.activities.filter((a) => a.date < activity.date).slice(0, 1)[0];
  const tagePause = vorherige ? tageZwischen(vorherige.date, activity.date) : null;
  const langePause = tagePause != null && tagePause >= LANGE_PAUSE_TAGE;

  if (langUngewoehnlich || weitUngewoehnlich || wichAbVomPlan || langePause) {
    const grund: string[] = [];
    if (langUngewoehnlich) grund.push(`deutlich länger als sein Schnitt (${Math.round(schnittDauer!)} Min)`);
    if (weitUngewoehnlich) grund.push(`deutlich weiter als sein Schnitt (${schnittDistanz!.toFixed(1)} km)`);
    if (wichAbVomPlan) grund.push("obwohl heute Ruhetag geplant war");
    if (langePause) grund.push(`erste Einheit nach ${tagePause} Tagen Pause`);
    return {
      kind: "training-bemerkenswert",
      gewicht: 60,
      needsLlm: true,
      message: "",
      fakten: [...fakten, `Bemerkenswert: ${grund.join(", ")}`],
    };
  }

  // 6. Routine. Auch hier schreibt das Modell — der Athlet hat ausdrücklich
  //    verlangt, dass die Nachricht nach dem Training von der AI kommt und
  //    mehr Fakten enthält. Gespart wird stattdessen am KONTEXT: die Fakten
  //    oben sind gerechnet, der Prompt bleibt kurz.
  return {
    kind: "training-routine",
    gewicht: 10,
    needsLlm: true,
    message: "",
    fakten,
  };
}


/**
 * Bewertet den Tageszustand — Grundlage für die Morgennachricht und den
 * Hintergrund-Lauf.
 */
export function entscheideTageslage(state: AthleteState): Decision[] {
  const out: Decision[] = [];

  const alarme = state.alerts.filter((a) => a.level === "alarm");
  if (alarme.length > 0) {
    out.push({
      kind: "gesundheits-alarm",
      gewicht: 100,
      needsLlm: true,
      message: "",
      fakten: alarme.map((a) => `${a.titel}: ${a.detail}`),
    });
  }

  if (state.overload.level === "reduzieren") {
    out.push({
      kind: "ueberlastung",
      gewicht: 90,
      needsLlm: true,
      message: "",
      fakten: [
        `Überlastungs-Prüfung: REDUZIEREN (${state.overload.activeCount} Signal(e))`,
        ...state.overload.signals.filter((s) => s.active).map((s) => `${s.label}: ${s.detail}`),
      ],
    });
  }

  // Dieselbe Einheit fällt wiederholt aus — der Plan passt nicht zum Alltag.
  const ausgefallen = state.adherence.filter((a) => a.outcome === "ausgefallen");
  if (ausgefallen.length >= 2) {
    out.push({
      kind: "einheit-ausgefallen",
      gewicht: 50,
      needsLlm: true,
      message: "",
      fakten: [`${ausgefallen.length} geplante Einheiten ausgefallen: ${ausgefallen.map((a) => `${a.day} ${a.planned}`).join(", ")}`],
    });
  }

  // Der Plan läuft aus — reine Terminfrage, dafür braucht es kein Modell.
  if (state.planIsCustom && state.planCoverageUntil) {
    const tage = tageZwischen(state.today, state.planCoverageUntil);
    if (tage <= 2) {
      out.push({
        kind: "plan-laeuft-aus",
        gewicht: 30,
        needsLlm: false,
        message: `Dein Plan reicht noch bis ${state.planCoverageUntil}. Ich stelle die nächsten Wochen zusammen — schau nachher unter Trainingsplan.`,
        fakten: [],
      });
    }
  }

  if (out.length === 0) {
    out.push({ kind: "alles-normal", gewicht: 0, needsLlm: false, message: "", fakten: [] });
  }
  return out.sort((a, b) => b.gewicht - a.gewicht);
}

/**
 * Reicht das heute Gegessene für das heutige Training?
 *
 * WARUM ALS REGEL: Der Abend-Check rief bisher jeden Tag das Modell auf, auch
 * wenn die geloggten Werte den berechneten Tagesbedarf offensichtlich decken —
 * ein bezahlter Aufruf pro Athlet und Tag für die Antwort „passt". Der
 * Bedarf steht dank lib/nutritionStore.ts ohnehin als Zahl fest; ihn mit der
 * Summe zu vergleichen braucht kein Sprachmodell.
 *
 * Das Modell wird nur noch für die LÜCKE gerufen — dort, wo es tatsächlich
 * etwas beizutragen hat (was konkret fehlt, wann es nachzuholen ist).
 *
 * Ohne berechneten Tagesbedarf gibt es nichts zu vergleichen; dann urteilt
 * weiterhin das Modell, weil sonst gar niemand urteilen könnte.
 */
export function entscheideErnaehrung(
  ist: { calories: number; carbs: number },
  ziel: { calories: number; carbs: number } | null,
  opts: { kalorienAnteil?: number; kohlenhydratAnteil?: number } = {},
): Decision {
  const KALORIEN_ANTEIL = opts.kalorienAnteil ?? 0.75;
  const KOHLENHYDRAT_ANTEIL = opts.kohlenhydratAnteil ?? 0.7;

  if (!ziel || ziel.calories <= 0) {
    return {
      kind: "ernaehrungs-luecke",
      gewicht: 40,
      needsLlm: true,
      message: "",
      fakten: [`Heute erfasst: ${ist.calories} kcal, ${ist.carbs} g Kohlenhydrate. Kein berechneter Tagesbedarf vorhanden.`],
    };
  }

  const kalorienAnteil = ist.calories / ziel.calories;
  const kohlenhydratAnteil = ziel.carbs > 0 ? ist.carbs / ziel.carbs : 1;
  const luecke = kalorienAnteil < KALORIEN_ANTEIL || kohlenhydratAnteil < KOHLENHYDRAT_ANTEIL;

  const fakten = [
    `Heute erfasst: ${ist.calories} kcal (${Math.round(kalorienAnteil * 100)} % des Bedarfs), ${ist.carbs} g Kohlenhydrate (${Math.round(kohlenhydratAnteil * 100)} %).`,
    `Bedarf heute: ${ziel.calories} kcal, ${ziel.carbs} g Kohlenhydrate.`,
  ];

  return luecke
    ? { kind: "ernaehrungs-luecke", gewicht: 40, needsLlm: true, message: "", fakten }
    : { kind: "alles-normal", gewicht: 0, needsLlm: false, message: "", fakten };
}

/** true, sobald irgendeine Entscheidung einen Modellaufruf rechtfertigt. */
export function brauchtModell(decisions: Decision[]): boolean {
  return decisions.some((d) => d.needsLlm);
}

function mittel(werte: number[]): number {
  return werte.reduce((s, v) => s + v, 0) / werte.length;
}

function tageZwischen(von: string, bis: string): number {
  const a = Date.parse(`${von}T00:00:00Z`);
  const b = Date.parse(`${bis}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}
