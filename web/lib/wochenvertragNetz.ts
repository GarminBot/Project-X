// Das letzte Netz des Wochenvertrags: fehlt einer ausgeplanten Woche die Kraft,
// traegt der Code eine Erhaltungseinheit ein.
//
// ── WARUM CODE UND NICHT NOCH EIN PROMPT-SATZ ───────────────────────────────
// Der Audit vom 10.11.2026 zaehlte es: Kraft ist bei Coach-Plaenen eine Bitte an
// drei Modellaufrufe. Mit einer Skelett-Rolle "athletik" fehlte sie in 15 von 15
// Wochen nie, ohne in 9 von 28 Wochen (32 %). Der Prompt allein reichte nicht —
// ein Satz in einem Kontext von 107'000 Tokens ist keine Zusage. Der Coach
// entscheidet weiter, WO und WIE die Kraft liegt (er bekommt die Zahl, die ihm
// fehlte, in Kontext und Zweitversuch); das Netz greift erst, wenn nach allen
// Versuchen null Einheiten in einer ausgeplanten Woche stehen. "Kraft nie auf
// null" ist nach dem Framework (R-66, R-68, Evidenzgrad A) eine Sicherheits-
// grenze, keine Abwaegung.
//
// EINE Auswahl, zwei Wege des Eintragens — damit sie nicht auseinanderlaufen:
//   - der Neuaufbau rechnet vor dem Schreiben auf der Zeilenliste (netzFuerNeuaufbau),
//   - der Nachtlauf schreibt danach einzelne Zeilen (ergaenzeKraftNetz).
// Beide lesen dieselbe Bilanz (lib/planSanity.ts wochenBilanzenFuer) und denselben
// Inhalt (lib/wochenvertrag.ts kraftNetzInhalt).
//
// Was das Netz NICHT tut: einen Tag anfassen, den der Athlet vereinbart hat (Pin),
// einen festen Termin, einen Tag mit einer Verabredung oder einem Clublauf, eine
// harte oder lange Einheit, einen Doppeltag. Und es
// greift nicht, wenn die Woche eine Ausnahme hat (Krankheit, Lager) oder der
// Athlet "keine Kraft" vereinbart hat (SkelettWochenregel mit min 0).

import { getActivities, getAthleteProfile, getHealthMetrics, getPlannedWorkouts, getRaces, setPlannedWorkout } from "./repo";
import { ladeGemeinsameTermine } from "./partnerRepo";
import { istAktiv, type GemeinsamerTermin } from "./partnerTermine";
import { krankheitAus } from "./krankheit";
import { baueWochenKontext } from "./planPruefKontext";
import { wochenBilanzenFuer, type PruefbarerTag } from "./planSanity";
import { istSprintPivotSport } from "./kraftphase";
import { LAST_ZEILEN } from "./trainingLoad";
import { shiftIsoDate, weekdayShortZurich, wochenMontag } from "./time";
import { kraftBefund, kraftNetzInhalt, kraftNetzTag, type NetzKandidat } from "./wochenvertrag";
import type { NormalisierbarerTag } from "./planNormalize";

type Geladen = Awaited<ReturnType<typeof ladeNetzKontext>>;

/** Die Eingaben, die das Netz neben dem Plan braucht — eine Stelle fuer beide Wege. */
async function ladeNetzKontext(userId: string, heute: string) {
  const [profile, races, activities, gesundheit] = await Promise.all([
    getAthleteProfile(userId),
    getRaces(userId),
    getActivities(userId, LAST_ZEILEN),
    getHealthMetrics(userId, 3),
  ]);
  return { profile, races, activities, krank: krankheitAus(gesundheit, heute).lage !== "keine" };
}

const alsPruefbar = (w: {
  date: string;
  title: string;
  detail?: string | null;
  durationMin?: number | null;
  sessionTyp?: string | null;
  slot?: string | null;
  startTime?: string | null;
  pinned?: boolean | null;
  outcome?: string | null;
}): PruefbarerTag => ({
  date: w.date,
  title: w.title,
  detail: w.detail ?? "",
  durationMin: w.durationMin,
  sessionTyp: w.sessionTyp,
  slot: w.slot,
  startTime: w.startTime,
  pinned: w.pinned,
  outcome: w.outcome,
});

/**
 * Der Inhalt folgt der Kraftphase, die der Pruef-Kontext gerechnet hat: in der
 * Wettkampfphase heisst die Einheit Erhaltung, fuer Einsteiger und in der
 * anatomischen Anpassung (erste Wochen, Wiedereinstieg) sind es leichte Lasten.
 * Vorher stand hier immer "Basis" mit schweren Saetzen.
 */
function inhaltFuer(g: Geladen, phase: string | null | undefined) {
  const sport = g.profile.sport ?? null;
  return kraftNetzInhalt({
    sprintPivot: sport != null && istSprintPivotSport(sport),
    erhalt: phase === "erhalt",
    leicht: g.profile.level === "einsteiger" || phase === "anatomisch",
  });
}

/** Tage mit einem anstehenden Termin mit anderen Menschen — dort greift das Netz nicht. */
export const terminTageAus = (termine: readonly GemeinsamerTermin[]): string[] => [
  ...new Set(termine.filter(istAktiv).map((t) => t.datum)),
];

/**
 * Neuaufbau: das Netz auf die fertige, normalisierte Zeilenliste anwenden, BEVOR
 * geschrieben wird. Zeilen mit `id` sind vereinbart (gepinnt) und bleiben stehen.
 *
 * Wirft nie: ein Fehler hier darf den bezahlten Plan nicht verlieren, dann
 * kommt die Liste unveraendert zurueck.
 */
export async function netzFuerNeuaufbau<T extends NormalisierbarerTag>(
  userId: string,
  normalisiert: T[],
  heute: string,
  /** Die vergangenen Planzeilen (bis 21 Tage) — fuer den Anfang der laufenden Woche. */
  vergangen: Parameters<typeof alsPruefbar>[0][],
  /** Die gemeinsamen Termine im Fenster, wie der Neuaufbau sie fuer die Normalisierung geladen hat. */
  termine: readonly GemeinsamerTermin[] = [],
): Promise<{ zeilen: T[]; eingetragen: string[] }> {
  try {
    const g = await ladeNetzKontext(userId, heute);
    const pruef = baueWochenKontext({
      profile: g.profile,
      races: g.races,
      heute,
      vergangen: vergangen.filter((w) => w.date < heute).map((w) => ({ ...w, detail: w.detail ?? "" })),
      aktivitaeten: g.activities,
      krank: g.krank,
      terminTage: terminTageAus(termine),
    });
    const bilanzen = wochenBilanzenFuer(
      normalisiert.map((w) => alsPruefbar({ ...w, pinned: w.id != null })),
      pruef.kontext,
    );
    const inhalt = inhaltFuer(g, pruef.kontext.kraftphase);
    let zeilen = [...normalisiert];
    const eingetragen: string[] = [];
    for (const b of bilanzen) {
      // Nur eine ausgeplante Woche: ihr Ende ist sonst Sache des Nachtlaufs, der die
      // Bilanz in seinem Auftrag liest und die Kraft auf seine Tage legen kann.
      if (b.sonntag < heute || !b.vollstaendig) continue;
      const kand = kraftNetzTag(b);
      if (!kand) continue;
      zeilen = ersetzeZeile(zeilen, kand, inhalt);
      eingetragen.push(`${kand.datum} (${kand.modus})`);
    }
    return { zeilen, eingetragen };
  } catch (err) {
    console.error(`Wochenvertrag-Netz (Neuaufbau) ${userId}:`, err);
    return { zeilen: normalisiert, eingetragen: [] };
  }
}

function ersetzeZeile<T extends NormalisierbarerTag>(
  zeilen: T[],
  kand: NetzKandidat,
  inhalt: ReturnType<typeof kraftNetzInhalt>,
): T[] {
  // Nur ungepinnte Zeilen (ohne id) des Tages gehen weg — der Kandidat ist so gewaehlt,
  // dass das genau die Ruhe- bzw. die lockere Einheit ist.
  const rest = kand.modus === "leer" ? zeilen : zeilen.filter((z) => !(z.date === kand.datum && z.id == null));
  const neu: NormalisierbarerTag = {
    date: kand.datum,
    day: weekdayShortZurich(kand.datum),
    title: inhalt.title,
    detail: inhalt.detail,
    watchEligible: false,
    slot: "ganztags",
    sessionTyp: inhalt.sessionTyp,
    durationMin: inhalt.durationMin,
  };
  return [...rest, neu as T];
}

/** Der Stand in der Datenbank als Wochenbilanz — eine Stelle fuer den Nachtlauf und das Edit-Werkzeug. */
async function ladeBilanzen(userId: string, heute: string) {
  const g = await ladeNetzKontext(userId, heute);
  const [rows, termine] = await Promise.all([
    getPlannedWorkouts(userId),
    // Ohne die Termine kein Netz: lieber eine Nacht spaeter als eine Kraft auf dem Tag
    // einer Verabredung. Der Aufrufer faengt den Fehler ab.
    ladeGemeinsameTermine(userId, heute, shiftIsoDate(heute, 20)),
  ]);
  const pruef = baueWochenKontext({
    profile: g.profile,
    races: g.races,
    heute,
    vergangen: rows.filter((w) => w.date < heute).map((w) => ({ ...w, detail: w.detail ?? "" })),
    aktivitaeten: g.activities,
    krank: g.krank,
    terminTage: terminTageAus(termine),
  });
  const bilanzen = wochenBilanzenFuer(rows.filter((w) => w.date >= heute).map(alsPruefbar), pruef.kontext);
  return { g, rows, pruef, bilanzen };
}

/**
 * Fuer das Edit-Werkzeug: fehlt NACH einer Aenderung in einer beruehrten,
 * ausgeplanten Woche die Kraft?
 *
 * Das Werkzeug pruefte nach einer Aenderung nur die Vereinbarungen des Skeletts
 * (Audit 10.11.2026, S-3): strich oder ueberschrieb der Coach die einzige
 * Krafteinheit einer Woche, erfuhr er es nicht. Dieselbe Bilanz wie /plan und
 * der Nachtlauf, gelesen aus der Datenbank nach dem Schreiben. Nur ausgeplante
 * Wochen — den Rest plant der Nachtlauf noch.
 */
export async function kraftLueckenInWochen(userId: string, heute: string, daten: readonly string[]): Promise<string[]> {
  const montage = new Set(daten.filter((d) => d >= wochenMontag(heute)).map((d) => wochenMontag(d)));
  if (montage.size === 0) return [];
  const { pruef, bilanzen } = await ladeBilanzen(userId, heute);
  return bilanzen
    .filter((b) => montage.has(b.montag) && b.sonntag >= heute && b.vollstaendig)
    .map((b) => kraftBefund(b, { erhalt: pruef.kontext.kraftphase === "erhalt" })?.text)
    .filter((t): t is string => typeof t === "string");
}

/**
 * Nachtlauf: nach dem Schreiben der Tage nachsehen, ob eine ausgeplante Woche
 * ohne Kraft dasteht — und die Erhaltungseinheit eintragen. Gibt eine Zeile je
 * Eintrag fuer das Protokoll zurueck.
 */
export async function ergaenzeKraftNetz(userId: string, heute: string): Promise<string[]> {
  const { g, rows, pruef, bilanzen } = await ladeBilanzen(userId, heute);
  const inhalt = inhaltFuer(g, pruef.kontext.kraftphase);
  const hinweise: string[] = [];
  for (const b of bilanzen) {
    if (b.sonntag < heute || !b.vollstaendig) continue;
    const kand = kraftNetzTag(b);
    if (!kand) continue;
    if (kand.modus === "ersetzt") {
      const alt = rows.find((w) => w.date === kand.datum && !w.pinned && w.sessionTyp === "z1z2");
      // Eine lockere Einheit, die schon auf der Uhr liegt, wird dort vorher entfernt —
      // setPlannedWorkout setzt nur die Zeile zurueck (dieselbe Reihenfolge wie im
      // Edit-Werkzeug). Dynamisch geladen: planEditTool haengt an der Werkzeug-Kette.
      if (alt) {
        const { bestEffortRemoveFromWatch } = await import("./planEditTool");
        await bestEffortRemoveFromWatch(userId, alt);
      }
    }
    await setPlannedWorkout(userId, kand.datum, {
      day: weekdayShortZurich(kand.datum),
      title: inhalt.title,
      detail: inhalt.detail,
      slot: "ganztags",
      watchPlan: null,
      sessionTyp: inhalt.sessionTyp,
      durationMin: inhalt.durationMin,
      // BEWUSST NICHT vereinbart: das ergaenzt eine Regel, nicht der Athlet. Ein Pin
      // wuerde den Tag einfrieren, und der Coach soll die Einheit verschieben koennen.
      vereinbart: false,
      note: "Rollend ergaenzt (Kraft-Untergrenze)",
    });
    hinweise.push(`${kand.datum}: Kraft ergaenzt (${kand.modus === "ersetzt" ? "an Stelle einer lockeren Einheit" : kand.modus === "ruhetag" ? "an einem zweiten Ruhetag" : "freier Tag"}).`);
  }
  return hinweise;
}
