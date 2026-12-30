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

import { ACWR_NICHT_TRAGFAEHIG } from "../injuryKriterien";
import { tempoMitLabel } from "../analyticsShaping";
import { sessionTypAusText, tsbTrend, type SessionTyp } from "../gating";
import { DECOUPLING_SCHWELLE_PCT, VI_AUFFAELLIG, VI_NORMAL_MAX, type ExecutionKennzahlen } from "../execution";
import { einheitenAmTag, einheitenText } from "../planner";
import type { AthleteState } from "./state";
import { wochenMontag } from "../time";
import { istGolf } from "../lastfrei";
import { nichtGezaehlt, zaehltZumUmfang } from "../pistentag";
import { disziplinNamen, disziplinReihenfolge, umfangJeSportart } from "../sportreihe";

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
  opts: {
    dauerFaktor?: number;
    distanzFaktor?: number;
    tsbStarkErmuedet?: number;
    langePauseTage?: number;
    /** Ab wann eine Einheit als "lang" gilt (5.12). */
    langeEinheitMin?: number;
    /** Gerechnete Ausfuehrungsqualitaet (5.7) — Ausloeser nach 5.12. */
    execution?: ExecutionKennzahlen | null;
    /** Session-Typ der Planeinheit, die zu DIESER Aufzeichnung gehoert (lib/doppeltagZuordnung.ts); ersatzweise aus dem Titel. */
    sessionTyp?: SessionTyp | null;
    /** Am Tag mit mehreren Einheiten: welche davon das war (zuordnungsFakt). */
    zuordnung?: string | null;
    /** Hoehenmeter der Einheit — entscheidet ueber die 5.7.1-Ausnahme. */
    hoehenmeter?: number | null;
  } = {},
): Decision {
  const BEMERKENSWERT_DAUER_FAKTOR = opts.dauerFaktor ?? 1.4;
  const BEMERKENSWERT_DISTANZ_FAKTOR = opts.distanzFaktor ?? 1.4;
  const TSB_STARK_ERMUEDET = opts.tsbStarkErmuedet ?? -30;
  const LANGE_PAUSE_TAGE = opts.langePauseTage ?? 7;
  // SPORTART GEHOERT IN DIE ZEILE, und das Tempo in der Einheit dieser
  // Sportart. Vorher stand hier nur der Titel plus zwei zeitfoermige Zahlen
  // ("55 Min" und "2:40/km") — bei einer Radfahrt war das zweite in
  // Wahrheit eine Geschwindigkeit, und das Modell hat daraus die vom
  // Athleten gemeldete Verwechslung gebaut. Siehe formatTempo.
  const tempo = activity.avgPaceMinPerKm ? tempoMitLabel(activity.avgPaceMinPerKm, activity.type) : "";
  const fakten: string[] = [
    `${activity.title} (${activity.type}) am ${activity.date}: ${activity.distanceKm} km in ${activity.durationMin} Min Gesamtzeit` +
      (activity.avgHr ? `, Ø Puls ${activity.avgHr} bpm` : "") +
      (tempo ? `, ${tempo}` : ""),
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

  // 8.4: alle Einheiten des Tages, nicht nur die erste.
  const geplantText = einheitenText(state.plan, activity.date);
  const tag = activity.date === state.today ? "heute" : `am ${activity.date}`;
  fakten.push(geplantText ? `Laut Plan war ${tag}: ${geplantText}` : `Für ${tag === "heute" ? "heute" : "diesen Tag"} stand nichts im Plan.`);
  if (opts.zuordnung) fakten.push(opts.zuordnung);

  // "Diese Woche" heisst Montag bis heute (Entscheid vom 07.11.2026, siehe
  // wochenMontag in lib/time.ts). Bis dahin standen hier die letzten sieben
  // Tage — nach Erichs Long Run am Samstag mit dem Long Run vom Sonntag davor.
  const wochenStart = wochenMontag(activity.date);
  const alle = state.activities.filter((a) => a.date >= wochenStart && a.date <= activity.date);
  if (alle.length > 0) {
    const woche = alle.filter(zaehltZumUmfang);
    const min = woche.reduce((sum, a) => sum + a.durationMin, 0);
    const profil = state.profile;
    const jeSportart = umfangJeSportart(woche, disziplinReihenfolge(profil?.sport, { zweitsportarten: profil?.secondarySports }), disziplinNamen(profil?.sport, profil?.secondarySports));
    fakten.push(
      `Diese Woche bisher (seit Mo ${wochenStart.slice(8, 10)}.${wochenStart.slice(5, 7)}.): ${woche.length} Einheiten, ${Math.round(min / 6) / 10} Std${jeSportart ? ` (${jeSportart})` : ""}${nichtGezaehlt(alle)}`,
    );
  }

  if (state.load) {
    fakten.push(`Fitness ${state.load.ctl}, Ermüdung ${state.load.atl}, Form ${state.load.tsb}` +
      (state.acwr != null ? `, Load Ratio ${state.acwr}${state.acwrTragfaehig === false ? ` (${ACWR_NICHT_TRAGFAEHIG})` : ""}` : ""));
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

  // 1. Überlastung schlägt alles andere, worüber er sonst schriebe. Den Plan ändert deswegen
  // die Lastprüfung (lib/lastpruefungAblauf.ts), nicht diese Nachricht.
  if (state.overload.level === "reduzieren") {
    return { kind: "ueberlastung", gewicht: 90, needsLlm: true, message: "", fakten };
  }

  // 2. Stark ermüdet nach einer weiteren Einheit — das gehört angesprochen.
  //
  // 16.1 VERBIETET AUSDRÜCKLICH, TSB ALLEIN ALS ÜBERLASTUNG ZU WERTEN: eine
  // negative Form ist im Aufbau der ERWARTETE Zustand — CTL steigt nur, wenn
  // ATL darüber liegt. Vorher stand hier eine reine Schwelle (< −30), und die
  // ist in einer normalen Blockwoche dauerhaft erfüllt. Der Athlet bekam damit
  // wochenlang "stark ermüdet" gemeldet, obwohl der Plan genau so gedacht war
  // — und die Warnung nutzte sich ab, bevor sie einmal wirklich nötig war.
  //
  // Jetzt zählt zusätzlich die RICHTUNG über 3–5 Tage (5.1). Eine tiefe, aber
  // stabile oder wieder steigende Form ist kein Anlass; eine tiefe UND weiter
  // fallende sehr wohl.
  const formTrend = tsbTrend(state.load ? [...state.tsbSeries].reverse() : []);
  if (state.load && state.load.tsb < TSB_STARK_ERMUEDET && formTrend.richtung === "fallend") {
    return {
      kind: "ueberlastung",
      gewicht: 80,
      needsLlm: true,
      message: "",
      fakten: [
        ...fakten,
        `Form (TSB) bei ${Math.round(state.load.tsb)} und weiter fallend (${formTrend.text})`,
      ],
    };
  }

  // Eine Runde Golf gilt wie ein Spaziergang (R-161): weder «lange Einheit» noch Training am Ruhetag noch
  // die erste Einheit nach einer Pause.
  if (istGolf(activity)) return { kind: "training-routine", gewicht: 10, needsLlm: false, message: "", fakten };

  // ── AUSFUEHRUNGSQUALITAET (5.7) — VOR allen Verzweigungen ────────────────
  //
  // Bewusst hier oben und nicht erst im eigenen Zweig: die Kennzahlen gehoeren
  // in die FAKTEN, egal was die Nachricht ausgeloest hat. Beim Testen fiel
  // genau das auf — eine 120-Minuten-Einheit mit 9 % Drift loeste ueber die
  // Dauer-Abweichung aus und kehrte zurueck, bevor die Drift ueberhaupt
  // notiert war. Die Nachricht kam also, nur ohne den interessantesten Wert.
  const exec = opts.execution ?? null;
  const langeEinheit = activity.durationMin >= (opts.langeEinheitMin ?? 90);
  const execAuffaellig: string[] = [];
  if (exec) {
    if (exec.variabilityIndex != null && exec.variabilityIndex >= VI_AUFFAELLIG) {
      // 5.7.1: am Berg ist ein unruhiges Wattbild NORMAL. Liegen Hoehenmeter
      // vor, wird es ausdruecklich NICHT als Fehler gemeldet — sonst
      // alarmiert die App genau den Athleten, der alles richtig gemacht hat.
      if ((opts.hoehenmeter ?? 0) >= 200) {
        fakten.push(
          `Wattbild unruhig (VI ${exec.variabilityIndex}) bei ${opts.hoehenmeter} Hm — am Berg normal, KEIN Ausfuehrungsfehler (5.7.1). Bestaetige das neutral, statt zu warnen.`,
        );
      } else {
        execAuffaellig.push(`Leistung ungewoehnlich unruhig (VI ${exec.variabilityIndex}, normal bis ${VI_NORMAL_MAX})`);
      }
    }
    // Decoupling nur bei LANGEN Einheiten — 5.12 nennt die Grenze woertlich
    // ("nur bei langen Einheiten >90min ... sonst weglassen, nicht jede
    // Session kommentieren").
    if (langeEinheit && exec.decouplingPct != null && exec.decouplingPct > DECOUPLING_SCHWELLE_PCT) {
      execAuffaellig.push(`Aerobe Drift ${exec.decouplingPct} % (ab ${DECOUPLING_SCHWELLE_PCT} % spuerbar)`);
    }
  }
  fakten.push(...execAuffaellig);

  // Harte Einheit? Der Session-Typ steht am Plan; ersatzweise entscheidet der
  // Titel. Kraft ist ausdruecklich KEIN Anlass (5.12: "TSS-Naeherung laeuft im
  // Hintergrund, keine gesonderte Athleten-Kommunikation noetig").
  const typ = opts.sessionTyp ?? sessionTypAusText(activity.title);
  const harteEinheit = typ === "hit" || typ === "schwelle" || typ === "wettkampf";

  // 3. Weicht die Einheit deutlich vom eigenen Normalmass ab?
  const gleicheSportart = state.activities.filter((a) => a.type === activity.type && a.durationMin > 0);
  const schnittDauer = gleicheSportart.length >= 5 ? mittel(gleicheSportart.map((a) => a.durationMin)) : null;
  const schnittDistanz = gleicheSportart.length >= 5 ? mittel(gleicheSportart.map((a) => a.distanceKm)) : null;
  const langUngewoehnlich = schnittDauer != null && activity.durationMin > schnittDauer * BEMERKENSWERT_DAUER_FAKTOR;
  const weitUngewoehnlich = schnittDistanz != null && activity.distanceKm > schnittDistanz * BEMERKENSWERT_DISTANZ_FAKTOR;

  // 4. Passt sie zum Plan? Eine Abweichung ist erklärungsbedürftig.
  // Ein Ruhetag ist nur dann einer, wenn ALLE Einheiten des Tages Ruhe sind —
  // bei einem AM/PM-Tag mit einer Ruhe- und einer echten Einheit waere die
  // Aussage "trotzdem trainiert" falsch.
  const geplantHeute = einheitenAmTag(state.plan, activity.date);
  const wichAbVomPlan =
    geplantHeute.length > 0 && geplantHeute.every((p) => p.title.toLowerCase().includes("ruhetag"));

  // 5. Erste Einheit nach längerer Pause.
  const vorherige = state.activities.filter((a) => a.date < activity.date).slice(0, 1)[0];
  const tagePause = vorherige ? tageZwischen(vorherige.date, activity.date) : null;
  const langePause = tagePause != null && tagePause >= LANGE_PAUSE_TAGE;

  if (langUngewoehnlich || weitUngewoehnlich || wichAbVomPlan || langePause) {
    const grund: string[] = [];
    if (langUngewoehnlich) grund.push(`deutlich länger als sein Schnitt (${Math.round(schnittDauer!)} Min)`);
    if (weitUngewoehnlich) grund.push(`deutlich weiter als sein Schnitt (${schnittDistanz!.toFixed(1)} km)`);
    if (wichAbVomPlan) grund.push(`obwohl ${activity.date === state.today ? "heute" : "an dem Tag"} Ruhetag geplant war`);
    if (langePause) grund.push(`erste Einheit nach ${tagePause} Tagen Pause`);
    return {
      kind: "training-bemerkenswert",
      gewicht: 60,
      needsLlm: true,
      message: "",
      fakten: [...fakten, `Bemerkenswert: ${grund.join(", ")}`],
    };
  }

  if (execAuffaellig.length > 0 || harteEinheit || langeEinheit) {
    const grund = [
      ...execAuffaellig,
      harteEinheit ? `harte Einheit (${typ})` : null,
      langeEinheit ? `lange Einheit (${Math.round(activity.durationMin)} Min)` : null,
    ].filter(Boolean);
    return {
      kind: "training-bemerkenswert",
      gewicht: execAuffaellig.length > 0 ? 50 : 30,
      needsLlm: true,
      message: "",
      fakten: [...fakten, `Anlass fuer die Nachricht (5.12): ${grund.join(", ")}`],
    };
  }

  // ── 7. UNAUFFAELLIGE Z1/Z2-EINHEIT: GAR KEINE NACHRICHT ──────────────────
  //
  // R-38 kehrt hier eine fruehere Entscheidung bewusst um. Bis v3 ging nach
  // JEDER synchronisierten Einheit eine Nachricht raus — auf ausdruecklichen
  // Wunsch, und immer vom Modell geschrieben. v4 sagt jetzt woertlich: "Bei
  // einer unauffaelligen Z1/Z2-Einheit reicht ggf. GAR KEINE proaktive
  // Nachricht (Execution im Band, kein Decoupling, Standard-Fueling reicht) —
  // Benachrichtigungsmuedigkeit vermeiden."
  //
  // Die Einheit wird trotzdem als behandelt markiert (siehe Aufrufer in
  // lib/sync.ts), sonst versuchte es der Hintergrund-Lauf alle zehn Minuten
  // erneut. Der Athlet verliert nichts: die Einheit steht im Dashboard, in
  // /analytics und im Coach-Kontext — nur das Handy klingelt nicht.
  return {
    kind: "training-routine",
    gewicht: 10,
    needsLlm: false,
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
  // NUR, was der Athlet selbst als ausgefallen gemeldet hat. Eine Einheit ohne
  // Aufzeichnung ist nicht ausgefallen (lib/plan.ts PlanAdherenceDay.ohneAufzeichnung):
  // bis zum 15.11.2026 zaehlte sie hier mit, und der Morgengruss hielt einem Athleten
  // ohne Uhr "drei ausgefallene Einheiten" vor, die er gelaufen war.
  const ausgefallen = state.adherence.filter((a) => a.outcome === "ausgefallen" && !a.ohneAufzeichnung);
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
        message: `Dein Plan reicht noch bis ${state.planCoverageUntil}. Ich stelle die nächsten Wochen zusammen — schau nachher unter «Plan».`,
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
 * Zwei Korrekturen gegenüber der ersten Fassung, beide an echten Daten belegt:
 * der Bedarf wird ZEITANTEILIG angesetzt (um 18 Uhr fehlt das Abendessen noch,
 * gegen den Ganztages-Bedarf ist praktisch jeder unter der Schwelle), und ohne
 * berechneten Bedarf wird NICHT mehr das Modell gerufen — es kann ohne
 * Vergleichswert nichts beurteilen und sagte in 7 von 7 Fällen "passt".
 */
export function entscheideErnaehrung(
  ist: { calories: number; carbs: number },
  ziel: { calories: number; carbs: number } | null,
  opts: { kalorienAnteil?: number; kohlenhydratAnteil?: number; stunde?: number } = {},
): Decision {
  const KALORIEN_ANTEIL = opts.kalorienAnteil ?? 0.75;
  const KOHLENHYDRAT_ANTEIL = opts.kohlenhydratAnteil ?? 0.7;

  // OHNE BERECHNETEN BEDARF: nicht mehr blind das Modell rufen.
  //
  // Bisher gab dieser Zweig bedingungslos `needsLlm: true` zurueck, begruendet
  // mit "sonst koennte niemand urteilen". An echten Daten gemessen urteilt aber
  // auch so niemand: das betroffene Konto hat 7 von 7 Tagen einen vollen
  // Sonnet-Aufruf bezahlt und NULL Nachrichten erzeugt (0.98 $/Monat fuer
  // nichts). Ohne Vergleichswert kann das Modell nur raten, ob eine Luecke
  // besteht — und tut dann das Naheliegende und sagt "passt".
  //
  // Der Bedarf ist kein Zufall, er wird berechnet (lib/nutritionStore.ts). Fehlt
  // er, ist das ein Einrichtungsproblem und gehoert auf /admin sichtbar, nicht
  // in eine taegliche Rechnung.
  if (!ziel || ziel.calories <= 0) {
    return {
      kind: "alles-normal",
      gewicht: 0,
      needsLlm: false,
      message: "Kein berechneter Tagesbedarf — ohne Vergleichswert gibt es nichts zu beurteilen.",
      fakten: [`Heute erfasst: ${ist.calories} kcal, ${ist.carbs} g Kohlenhydrate. Kein berechneter Tagesbedarf vorhanden.`],
    };
  }

  // ZEITANTEILIGER BEDARF statt Ganztages-Bedarf.
  //
  // Der Check laeuft ab 18 Uhr und verglich den Stand bis dahin gegen den
  // Bedarf des GANZEN Tages. Unter 75 % zu liegen ist um 18 Uhr aber der
  // Normalzustand — das Abendessen fehlt noch. Die Regel liess damit praktisch
  // alles durch: an echten Daten fuehrten 19 bezahlte Aufrufe in 7 Tagen zu
  // 2 Nachrichten. Das teure Urteil traf Sonnet, um "passt" zu sagen.
  //
  // Angesetzt wird der Anteil des Tages, der bis zur Pruefstunde verstrichen
  // ist — bezogen auf ein Essfenster von 07:00 bis 21:00. Um 18 Uhr sind das
  // 79 %, um 21 Uhr 100 %. Ohne Stundenangabe bleibt es beim vollen Bedarf,
  // damit bestehende Aufrufer unveraendert weiterlaufen.
  const ESSFENSTER_START = 7;
  const ESSFENSTER_ENDE = 21;
  const tagesanteil =
    opts.stunde == null
      ? 1
      : Math.min(1, Math.max(0, (opts.stunde - ESSFENSTER_START) / (ESSFENSTER_ENDE - ESSFENSTER_START)));
  const erwartetKcal = ziel.calories * tagesanteil;
  const erwartetKh = ziel.carbs * tagesanteil;

  const kalorienAnteil = erwartetKcal > 0 ? ist.calories / erwartetKcal : 1;
  const kohlenhydratAnteil = erwartetKh > 0 ? ist.carbs / erwartetKh : 1;
  const luecke = kalorienAnteil < KALORIEN_ANTEIL || kohlenhydratAnteil < KOHLENHYDRAT_ANTEIL;

  const bisJetzt =
    tagesanteil < 1 ? ` (erwartet bis jetzt: ${Math.round(erwartetKcal)} kcal, ${Math.round(erwartetKh)} g)` : "";
  const fakten = [
    `Heute erfasst: ${ist.calories} kcal (${Math.round(kalorienAnteil * 100)} % des bis jetzt Erwarteten), ${ist.carbs} g Kohlenhydrate (${Math.round(kohlenhydratAnteil * 100)} %).`,
    `Bedarf heute gesamt: ${ziel.calories} kcal, ${ziel.carbs} g Kohlenhydrate${bisJetzt}.`,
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
