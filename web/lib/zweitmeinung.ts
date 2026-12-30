// ── KI-Zweitmeinung zur Belastung ───────────────────────────────────────────
//
// Einmal taeglich analysiert das guenstige Modell die ROHE 60-Tage-Serie
// (Schlaf, Ruhepuls, HRV, Stress, RPE, Einheiten) und sucht Muster, die die
// Schwellenregeln in lib/overload.ts prinzipiell nicht kodieren: schleichende
// Trends unterhalb der Schwellen, ungewoehnliche Signal-Kombinationen,
// Widersprueche zwischen subjektiven und objektiven Werten.
//
// WAS DAS AUSDRUECKLICH NICHT IST: ein Ersatz fuer die gerechneten Engines.
// Die stehen nicht aus Kostengruenden in Code, sondern weil (a) dieselben
// Daten dasselbe Urteil ergeben muessen (App und Coach duerfen sich nicht
// widersprechen — die Divergenz-Saga), (b) 1900+ Tests sie ohne Modell
// beweisen, und (c) genau diese Architektur schon einmal am Modell gescheitert
// ist (Session 23: TSB -58 stand im Kontext, der Longrun wurde trotzdem
// empfohlen). Die Zweitmeinung steht DANEBEN: der Coach sieht beide, fuer
// harte Einheiten gilt die strengere, und das Gate (lib/gating.ts) kennt
// diese Meinung gar nicht — es bleibt der harte Boden.
//
// Bezahlbar wurde das erst mit GLM: ein Aufruf mit der vollen Rohserie kostet
// rund einen Rappen — auf Sonnet waere derselbe Aufruf ein Mehrfaches des
// gesamten Tagesbudgets gewesen.
import { ACWR_NICHT_TRAGFAEHIG, RAMPE_NICHT_TRAGFAEHIG } from "./injuryKriterien";
import type { KiZweitmeinung, PerformanceSettings } from "@/db/schema";
import { darfProaktiv } from "./budget";
import { kappeAmSatzende, merkeTokenSpur } from "./coach";
import type { AthleteState } from "./engines/state";
import { istGolf } from "./lastfrei";
import { schluesselVorhanden } from "./llm/aufruf";
import { BudgetUeberschritten } from "./llm/kontext";
import { routeFuerAthlet } from "./llm/modellWahl";
import { strukturierterAufruf } from "./llm/strukturiert";
import { leseVerbrauch } from "./pricing";
import { rpeImKontext, rpeOffen } from "./rpePruefung";
import {
  claimNotification,
  confirmNotification,
  releaseNotification,
  updateAthleteProfile,
} from "./repo";

/**
 * Untergrenzen, ab denen eine Zweitmeinung ueberhaupt Sinn ergibt.
 *
 * Unter 10 Gesundheitstagen gibt es keine eigene Baseline, gegen die ein
 * Muster auffallen koennte — das Modell wuerde zwangslaeufig aus allgemeinem
 * Modellwissen urteilen, und genau das ist hier verboten (die Grenze verlaeuft
 * zwischen Daten und Modellwissen, nicht zwischen Code und Modell).
 */
const MIN_GESUNDHEITSTAGE = 10;
const MIN_EINHEITEN = 3;

/** Wie viele Tage Einheiten-Rohzeilen mitgehen (die Serie selbst geht voll mit). */
const EINHEITEN_FENSTER_TAGE = 35;

/**
 * Kein maxItems/maxLength im Schema: strict-Modus vieler Anbieter lehnt diese
 * Schluessel ab (dieselbe Klasse wie F-04 beim Plan-Schema). Die Grenzen zieht
 * istBrauchbar() unten in Code.
 */
const ZWEITMEINUNG_SCHEMA = {
  type: "object",
  properties: {
    risiko: {
      type: "string",
      enum: ["ok", "beobachten", "reduzieren"],
      description:
        "Deine Gesamteinschaetzung des Ueberlastungs-/Uebertrainingsrisikos fuer die naechsten Tage — dieselben Stufen wie das gerechnete Urteil.",
    },
    befunde: {
      type: "array",
      items: {
        type: "object",
        properties: {
          titel: { type: "string", description: "3-6 Woerter, benennt das Muster." },
          begruendung: {
            type: "string",
            description: "1-2 Saetze mit KONKRETEN Zahlen und Daten aus den Rohdaten (Datum + Wert).",
          },
        },
        required: ["titel", "begruendung"],
        additionalProperties: false,
      },
      description:
        "Hoechstens 4. Nur Muster, die die aktiven Signale des gerechneten Urteils NICHT schon nennen. Leer, wenn nichts Belastbares auffaellt.",
    },
    kurztext: {
      type: "string",
      description:
        "1-2 Saetze auf Deutsch (Schweiz, 'ss' statt 'ß'), direkt an den Coach gerichtet, ohne Anrede. Die Essenz der Analyse.",
    },
  },
  required: ["risiko", "befunde", "kurztext"],
  additionalProperties: false,
} as const;

const SYSTEM_PROMPT =
  "Du bist die unabhaengige Zweitmeinung eines Trainings-Coaching-Systems fuer Ausdauersport. " +
  "Die Schwellenregeln des Systems (HRV-Baseline -1.5 SD, Ruhepuls-Baseline +5 bpm, ACWR, 2-von-3-Regel nach Abschnitt 5 des Referenzdokuments) haben bereits geurteilt — " +
  "ihr Ergebnis steht unter 'Gerechnete Urteile' und bleibt verbindlich.\n\n" +
  "Deine Aufgabe ist NICHT, diese Zahlen nachzurechnen, sondern MUSTER in den Rohdaten zu finden, die Schwellenregeln prinzipiell nicht abdecken: " +
  "schleichende Trends unterhalb der Schwellen, ungewoehnliche Kombinationen mehrerer Signale, " +
  "Widersprueche zwischen subjektiven Angaben (RPE, Empfinden, Stress) und objektiven Werten (HRV, Ruhepuls, Schlaf), " +
  "auffaellige Aenderungen im Trainingsmuster relativ zur eigenen Historie.\n\n" +
  "Regeln:\n" +
  "- Urteile NUR aus den gelieferten Daten DIESES Athleten. Ein Wert ist nur auffaellig relativ zur eigenen Baseline in den Daten — nie relativ zu 'typischen' Werten aus deinem Modellwissen.\n" +
  "- Weiche vom gerechneten Urteil nur ab, wenn du es an konkreten Datenpunkten festmachen kannst (Datum + Wert). Ohne belastbaren Befund uebernimmst du das gerechnete Urteil als risiko.\n" +
  "- Fehlende Werte sind fehlende Werte, keine Aussage. Unterstelle nichts ('hat schlecht geschlafen', wenn schlicht kein Wert vorliegt).\n" +
  "- Wiederhole nicht, was die aktiven Signale des gerechneten Urteils schon sagen — dein Wert ist das, was die Regeln NICHT sehen.";

/** Zahl oder Strich — der Prompt soll fehlende Werte als fehlend zeigen. */
function z(v: number | null | undefined, einheit = ""): string {
  return v == null ? "-" : `${Math.round(v * 10) / 10}${einheit}`;
}

/** Ein RPE, das nicht zum Puls passt (R-130), steht als unbestaetigt da: sonst wird daraus ein Befund. */
function rpeText(a: { type: string | null; rpe?: number | null }, s: PerformanceSettings | null | undefined): string {
  const e = { ...a, type: a.type ?? "" };
  return rpeOffen(e, s) ? rpeImKontext(e, s) : `RPE ${a.rpe}`;
}

/**
 * Der Datenblock, den das Modell bekommt — als eigene Funktion, damit die
 * Tests ihn ohne Modell pruefen koennen. Bewusst kompakt (eine Zeile pro Tag),
 * aber ROH: genau die Serie, die der Chat-Kontext aus Kostengruenden nie in
 * dieser Tiefe traegt.
 */
export function baueDatenpaket(state: {
  today: string;
  /** Fuer die Schwelle, an der ein RPE gegen den Puls geprueft wird (R-130). Fehlt sie, gilt der Wert. */
  profile?: { performanceSettings?: PerformanceSettings | null };
  healthDays: {
    date: string;
    sleepHours: number | null;
    sleepStatus?: string | null;
    restingHr: number | null;
    hrv: number | null;
    bodyBattery: number | null;
    stressScore?: number | null;
  }[];
  activities: {
    date: string;
    type: string | null;
    title?: string | null;
    durationMin: number;
    distanceKm: number | null;
    avgHr: number | null;
    rpe?: number | null;
    feeling?: string | null;
  }[];
  load: { ctl: number; atl: number; tsb: number } | null;
  tsbSeries: number[];
  acwr: number | null;
  /** Fehlt es (aeltere Aufrufer), gilt die Load Ratio als tragend. */
  acwrTragfaehig?: boolean;
  rampRate: number | null;
  /** Fehlt es, gilt die Rampe als tragend. */
  rampTraegt?: boolean;
  injuryRisk: { score: number; label: string };
  readiness: { score: number; label: string; hasData: boolean };
  overload: {
    level: string;
    activeCount: number;
    action: string | null;
    nfor: boolean;
    signals: { label: string; detail: string; active: boolean }[];
  };
  plan: { date: string; title: string; durationMin?: number | null }[];
  races: { name: string; date: string; priority: string }[];
}): string {
  const gesundheit = state.healthDays
    .map(
      (h) =>
        `${h.date}: Schlaf ${z(h.sleepHours, "h")}${h.sleepStatus && /TENTATIVE|PENDING/i.test(h.sleepStatus) ? " (vorlaeufig)" : ""}, RHR ${z(h.restingHr)}, HRV ${z(h.hrv)}, BB ${z(h.bodyBattery)}, Stress ${z(h.stressScore)}`,
    )
    .join("\n");

  const grenze = shiftIso(state.today, -EINHEITEN_FENSTER_TAGE);
  // Ohne Golf (R-161): die Rohzeile einer Runde las das Modell als Belastungsspitze von vier Stunden.
  const einheiten = state.activities
    .filter((a) => a.date >= grenze && !istGolf(a))
    .map(
      (a) =>
        `${a.date}: ${a.title || a.type || "Einheit"} [${a.type ?? "?"}] ${Math.round(a.durationMin)} Min` +
        (a.distanceKm != null ? `, ${z(a.distanceKm)} km` : "") +
        (a.avgHr != null ? `, Puls ${Math.round(a.avgHr)}` : "") +
        (a.rpe != null ? `, ${rpeText(a, state.profile?.performanceSettings)}` : "") +
        (a.feeling ? `, Empfinden: ${a.feeling}` : ""),
    )
    .join("\n");

  const tsb = state.tsbSeries
    .slice(-14)
    .map((v) => Math.round(v))
    .join(", ");
  const aktiveSignale = state.overload.signals.filter((s) => s.active);

  const planZeilen = state.plan
    .filter((p) => !istGolf(p))
    .slice(0, 7)
    .map((p) => `${p.date}: ${p.title}${p.durationMin ? ` (${p.durationMin} Min)` : ""}`)
    .join("\n");
  const rennen = state.races
    .filter((r) => r.date >= state.today && r.date <= shiftIso(state.today, 42))
    .map((r) => `${r.date}: ${r.name} (Prio ${r.priority})`)
    .join("\n");

  return (
    `Heute: ${state.today}\n\n` +
    `## Gesundheits-Rohdaten (neuester Tag zuerst, '-' = kein Wert)\n${gesundheit || "keine"}\n\n` +
    `## Einheiten der letzten ${EINHEITEN_FENSTER_TAGE} Tage (neueste zuerst)\n${einheiten || "keine"}\n\n` +
    `## Gerechnete Urteile (verbindliche Referenz)\n` +
    `- Trainingslast heute: ${state.load ? `CTL ${Math.round(state.load.ctl)}, ATL ${Math.round(state.load.atl)}, TSB ${Math.round(state.load.tsb)}` : "keine Daten"}\n` +
    `- TSB-Verlauf 14 Tage (alt -> heute): ${tsb || "-"}\n` +
    `- ACWR: ${z(state.acwr)}${state.acwrTragfaehig === false ? ` (${ACWR_NICHT_TRAGFAEHIG})` : ""} | Ramp-Rate: ${z(state.rampRate)}${state.rampTraegt === false ? ` (${RAMPE_NICHT_TRAGFAEHIG})` : ""} | Verletzungsrisiko: ${state.injuryRisk.label} (${Math.round(state.injuryRisk.score)}/100)\n` +
    `- Erholung (berechnet): ${state.readiness.hasData ? `${Math.round(state.readiness.score)}/100 (${state.readiness.label})` : "keine Daten"}\n` +
    `- Ueberlastung nach Abschnitt 5: ${state.overload.level.toUpperCase()}` +
    (aktiveSignale.length > 0 ? ` — aktive Signale: ${aktiveSignale.map((s) => `${s.label} (${s.detail})`).join("; ")}` : " — kein Signal aktiv") +
    (state.overload.action ? ` | Massnahme: ${state.overload.action}` : "") +
    `\n- NFOR-Verdacht (12.2): ${state.overload.nfor ? "JA" : "nein"}\n\n` +
    `## Plan der naechsten Tage\n${planZeilen || "keiner"}\n\n` +
    `## Wettkaempfe der naechsten 6 Wochen\n${rennen || "keine"}`
  );
}

/**
 * Validierung der Modellantwort — die Grenzen, die das strict-Schema nicht
 * ziehen kann. Gibt die BEREINIGTE Fassung zurueck oder null.
 */
export function pruefeAntwort(roh: unknown): Pick<KiZweitmeinung, "risiko" | "befunde" | "kurztext"> | null {
  if (!roh || typeof roh !== "object") return null;
  const r = roh as Record<string, unknown>;
  const risiko = r.risiko;
  if (risiko !== "ok" && risiko !== "beobachten" && risiko !== "reduzieren") return null;
  // Am Satzende kappen statt mitten im Wort: im E2E hat GLM trotz
  // "1-2 Saetze"-Anweisung laenger geschrieben, und ein hart bei 400
  // abgeschnittenes "wae" stuende sonst woertlich so im Prompt.
  const kurztext = typeof r.kurztext === "string" ? kappeAmSatzende(r.kurztext.trim().slice(0, 400)) : "";
  if (!kurztext) return null;
  const befunde = Array.isArray(r.befunde)
    ? r.befunde
        .filter(
          (b): b is { titel: string; begruendung: string } =>
            Boolean(b) &&
            typeof (b as Record<string, unknown>).titel === "string" &&
            typeof (b as Record<string, unknown>).begruendung === "string" &&
            ((b as Record<string, unknown>).titel as string).trim().length > 0 &&
            ((b as Record<string, unknown>).begruendung as string).trim().length > 0,
        )
        .slice(0, 4)
        .map((b) => ({
          titel: b.titel.trim().slice(0, 120),
          begruendung: kappeAmSatzende(b.begruendung.trim().slice(0, 400)),
        }))
    : [];
  return { risiko, befunde, kurztext };
}

export type ZweitmeinungErgebnis = {
  status: "erstellt" | "schon-da" | "zu-wenig-daten" | "budget" | "uebersprungen" | "fehler";
  meinung?: KiZweitmeinung;
  grund?: string;
};

/**
 * Rechnet die heutige Zweitmeinung, falls faellig, und legt sie am Profil ab.
 *
 * Wird vom proaktiven Lauf aufgerufen, NACH der Aufwach-Pruefung (eine Analyse
 * ueber eine halb geschriebene Nacht waere dieselbe Fehlerklasse wie der
 * 05:04-Alarm) und VOR dem Morgengruss (der laedt sein Profil frisch und
 * bekommt die Analyse damit im selben Lauf in seinen Kontext).
 */
export async function pruefeZweitmeinung(userId: string, state: AthleteState): Promise<ZweitmeinungErgebnis> {
  if (state.profile.kiZweitmeinung?.date === state.today) return { status: "schon-da" };

  const tageMitWert = state.healthDays.filter((h) => h.sleepHours != null || h.restingHr != null || h.hrv != null).length;
  if (tageMitWert < MIN_GESUNDHEITSTAGE || state.activities.length < MIN_EINHEITEN) {
    return {
      status: "zu-wenig-daten",
      grund: `${tageMitWert} Gesundheitstage, ${state.activities.length} Einheiten — zu wenig fuer eine eigene Baseline.`,
    };
  }

  // Budget VOR der Reservierung — eine Absage darf den Tag nicht verbrennen.
  const budget = await darfProaktiv(userId, "zweitmeinung");
  if (!budget.erlaubt) return { status: "budget", grund: budget.nachricht };

  const routing = await routeFuerAthlet(userId, "profile_update", undefined, { fremdErlaubt: true });
  if (!schluesselVorhanden(routing.model)) {
    return { status: "uebersprungen", grund: `Kein API-Schluessel fuer ${routing.model}.` };
  }

  // Atomare Tages-Reservierung ueber Invocations hinweg — zwei gleichzeitige
  // Ticks zahlen sonst beide denselben Aufruf.
  if (!(await claimNotification(userId, "zweitmeinung", state.today))) return { status: "schon-da" };

  let response;
  try {
    response = await strukturierterAufruf({
      userId,
      label: "zweitmeinung",
      // Darf bei knappem Invocation-Budget abgebrochen werden — der Morgengruss
      // danach ist wichtiger als diese Analyse.
      notwendig: false,
      herkunft: routing.grund,
      model: routing.model,
      maxTokens: routing.maxTokens,
      thinking: routing.thinking,
      // "medium" statt des intern-Defaults "low": das hier ist die eine
      // interne Aufgabe, die echte Analyse ist statt Umformung nach Schema —
      // dieselbe Abwaegung wie beim Plan (modelRouting.ts, plan-Zweig).
      reasoningEffort: "medium",
      // Kein cache_control: ein Aufruf pro Athlet und Tag, der naechste kommt
      // fruehestens morgen — ein Breakpoint wuerde nur schreiben, nie lesen
      // (dieselbe Rechnung wie beim Plan-Aufruf, Session 40).
      system: SYSTEM_PROMPT,
      schema: ZWEITMEINUNG_SCHEMA as unknown as Record<string, unknown>,
      inhalt: [{ art: "text", text: baueDatenpaket(state) }],
    });
  } catch (err) {
    // Vor oder waehrend des Transports gescheitert — nichts Verwertbares
    // bezahlt, der naechste Tick darf es erneut versuchen.
    await releaseNotification(userId, "zweitmeinung", state.today).catch(() => {});
    if (err instanceof BudgetUeberschritten) return { status: "uebersprungen", grund: "Call-Budget der Invocation erschoepft." };
    return { status: "fehler", grund: err instanceof Error ? err.message : String(err) };
  }

  merkeTokenSpur(userId, "zweitmeinung", leseVerbrauch(response.usage));

  let geparst: unknown;
  try {
    geparst = JSON.parse(response.text || "{}");
  } catch {
    geparst = null;
  }
  const sauber = pruefeAntwort(geparst);
  if (!sauber) {
    // Bezahlt, aber unbrauchbar: Tag BESTAETIGEN statt freigeben, sonst zahlt
    // jeder weitere Tick denselben Aufruf erneut (die Kostenschleife aus
    // Session 19). Morgen ist ein neuer Schluessel.
    await confirmNotification(userId, "zweitmeinung", state.today).catch(() => {});
    return { status: "fehler", grund: "Antwort des Modells nicht verwertbar." };
  }

  const meinung: KiZweitmeinung = {
    date: state.today,
    // Abgeleitet statt erfragt: Einverstaendnis IST risiko === gerechnetes
    // Level — ein eigenes Modell-Feld koennte dem nur widersprechen.
    einverstanden: sauber.risiko === state.overload.level,
    risiko: sauber.risiko,
    befunde: sauber.befunde,
    kurztext: sauber.kurztext,
    modell: response.model,
    erstelltAm: new Date().toISOString(),
  };

  try {
    await updateAthleteProfile(userId, { kiZweitmeinung: meinung });
    await confirmNotification(userId, "zweitmeinung", state.today);
  } catch (err) {
    await releaseNotification(userId, "zweitmeinung", state.today).catch(() => {});
    return { status: "fehler", grund: err instanceof Error ? err.message : String(err) };
  }

  return { status: "erstellt", meinung };
}

function shiftIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
