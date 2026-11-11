// Rollende Tagesplanung: der Horizont waechst taeglich um einen Tag, statt
// dass alle 14 Tage in einem Zug neu entstehen.
//
// ── WARUM ES DAS GIBT ──────────────────────────────────────────────────────
// Der vollstaendige Neuaufbau ist die Fehlerklasse, an der die Planung
// dreimal gestorben ist (Vercels Zeitdeckel, die eigene 38-Sekunden-Frist,
// abgeschnittenes JSON) — und mit gemessenen 100'349 Input- und 3'453
// Output-Tokens der groesste Kostenposten des Projekts.
//
// ── WAS DIESER LAUF NICHT IST ──────────────────────────────────────────────
// Er plant WEIT VORN. Die nahe Steuerung — heute und morgen nach Schlaf, HRV
// und Form zurueckzunehmen — ist ein anderer Mechanismus (lib/gating.ts,
// R-14, R-46, die Ueberlastungspruefung) und bleibt unangetastet. Wer hier
// anfaengt, auf die Erholungswerte von heute zu reagieren, baut die zweite
// Steuerung ein zweites Mal, und dann widersprechen sie sich.
//
// ── DIE RECHNUNG DAHINTER (gemessen am 18.08.) ─────────────────────────────
// Der Output faellt von 3'453 auf rund 650 Tokens. Der INPUT faellt NICHT:
// 77 % davon sind das Referenzdokument, und ein einzelner Tag braucht die
// Wochenregeln genauso (3:1-Periodisierung, Wochenvolumen, 48 h nach hart,
// Mehrsport-Kontingent R-41, Wochenskelett R-35). Der Hebel ist deshalb der
// CACHE: alle Athleten laufen in EINEM Durchgang, der erste schreibt den
// Rahmen, die uebrigen lesen ihn. Deshalb steht der Rahmen als eigener Block
// (planSystemRahmen) und deshalb laeuft dieser Job ueber alle Athleten
// nacheinander statt einmal pro Athlet irgendwann.
//   Sonnet, 14 Tage, kein Cache   0.118 $/Lauf   4.02 $/Monat  (heute)
//   Pro,    rollend, mit Cache    0.062 $/Lauf   1.85 $/Monat
import { buildAthleteContext, HEALTH_CONTEXT_DAYS } from "./coach";
import type { GarminSnapshot } from "./garminMetrics";
import { frageModell } from "./llm/aufruf";
import { routeFuerAthlet } from "./llm/modellWahl";
import { planSystemRahmen } from "./phasePlan";
import { getFundamentEinhaltung, ladePlanSicht } from "./plan";
import { fundamentAuftrag } from "./fundament";
import { bestEffortRemoveFromWatch, ergaenzeFixenTermin } from "./planEditTool";
import { bereinigeVormittag } from "./planNormalize";
import { hatAusschluss, istWeicherVerstoss, liegtVormittags, vereinbarungenAuftrag, wettkampfDaten } from "./skeleton";
import type { Level } from "./framework";
import { aktiveTerminTage, decktTerminAb, istAktiv, terminAuftragZeile } from "./partnerTermine";
import { pruefePlan, wochenBilanzenFuer } from "./planSanity";
import { baueWochenKontext } from "./planPruefKontext";
import { krankheitAus } from "./krankheit";
import { bilanzBlock } from "./wochenvertrag";
import { ergaenzeKraftNetz } from "./wochenvertragNetz";
import { berechneTrainingsRealitaet } from "./trainingsRealitaet";
import { bestimmeRollTage, GENAUE_TAGE } from "./planRollTage";
import {
  deletePlannedWorkoutByDate,
  getActivities,
  getAthleteProfile,
  getHealthMetrics,
  getLatestGarminSnapshot,
  getMemoryEntries,
  getPlannedWorkouts,
  getPlannedWorkoutsByDate,
  getRaces,
  getRennserien,
  getZyklusTage,
  korrigierePlanStruktur,
  setPlannedWorkout,
} from "./repo";
import { rennserieAuftrag, rennserieBefunde } from "./rennserie";
import { shiftIsoDate, todayIsoZurich, weekdayShortZurich } from "./time";
import { ladeEigenePrognoseKontext } from "./eigenePrognoseLaden";
import { ladeReizDaten } from "./reizDatenLaden";
import { WATCH_SPORTS, type TrainingSkeleton, type WatchPlan, type WatchSport } from "@/db/schema";
import { SESSION_TYPEN } from "./gating";
import { ARBEIT_MIN_SCHEMA, arbeitMinFuer, ohneArbeitszeit } from "./reiz";
import { LAST_ZEILEN } from "./trainingLoad";
import { darfProaktiv } from "./budget";
import { ladeKalenderFuerKontext } from "./calendar/kontext";
import { ladeMahlzeitenFenster } from "./mahlzeitenFenster";

/**
 * Der Uhr-Plan aus einem Modell-Vorschlag — oder null.
 *
 * ── WARUM DAS EINE EIGENE FUNKTION IST ────────────────────────────────────
 * Hier stand `...(w.watchEligible === true && typeof w.watchSport === "string"
 * ? { watchEligible: true, watchSport: w.watchSport } : {})`. Beide Namen
 * kennt setPlannedWorkout NICHT — sein Parametertyp hat nur `watchPlan`. Die
 * Felder wurden also stillschweigend verworfen, und weil sie ueber einen
 * BEDINGTEN SPREAD hineinkamen, meldet TypeScript das nicht: die Pruefung auf
 * ueberzaehlige Eigenschaften greift bei Objektliteralen, nicht bei
 * gespreadeten Ausdruecken. Nachgestellt und bestaetigt.
 *
 * Folge, seit der rollende Lauf der taegliche Regelweg ist: JEDER angehaengte
 * Tag kam als nicht uhr-tauglich in die Datenbank, und der ausgebaute Tag
 * VERLOR die Uhr-Tauglichkeit, die er aus dem vollstaendigen Neuaufbau hatte
 * (setPlannedWorkout leitet `watchEligible` aus `watchPlan` ab, und ein
 * fehlendes watchPlan heisst dort null).
 *
 * Die Sportart wird GEPRUEFT statt gecastet: das Schema schraenkt sie zwar auf
 * WATCH_SPORTS ein, aber ob ein Anbieter das durchsetzt, haengt an `strict` —
 * und die Ausweichanbieter sind damit nicht geprueft.
 */
function watchPlanAus(w: Record<string, unknown>): WatchPlan | null {
  if (w.watchEligible !== true) return null;
  const sport = w.watchSport;
  if (typeof sport !== "string" || !(WATCH_SPORTS as readonly string[]).includes(sport)) {
    if (sport != null) console.warn(`plan-roll: unbekannte Sportart "${String(sport)}" — Tag bleibt ohne Uhr-Plan.`);
    return null;
  }
  // Schritte bleiben leer: die Schrittfolge entsteht erst beim Push
  // (lib/watchStepGen.ts) aus dem detail-Text. Uhr-tauglich ist eine Einheit
  // schon, sobald die Sportart feststeht.
  return { sport: sport as WatchSport, steps: [] };
}

/** Eine schreibbare Zeile eines gerollten Tages. */
export type RollZeile = {
  title: string;
  detail: string;
  durationMin: number | null;
  /** Echte Arbeitszeit im Zielband, nur hit/schwelle (lib/reiz.ts). */
  arbeitMin: number | null;
  sessionTyp: string | null;
  slot: "am" | "pm" | "ganztags";
  startTime: string | null;
  watchPlan: WatchPlan | null;
};

/**
 * Die Antwort des Modells je Tag in schreibbare Zeilen (8.4): EINE
 * Ganztags-Einheit oder EIN am/pm-Paar, nie mehr.
 *
 * Bewusst rein, damit die Regeln ohne Datenbank pruefbar sind:
 *   - nicht angeforderte Tage fallen weg (ein Roll-Lauf ueberschreibt nie den
 *     halben Plan);
 *   - zwei Eintraege werden ein Paar, auch wenn das Modell beiden denselben
 *     oder gar keinen slot gab — der erste ist der Morgen, der zweite der
 *     Abend; ein dritter faellt weg;
 *   - ein einzelner Eintrag ist die Einheit des Tages, ohne slot;
 *   - "nie vormittags" wie in der Normalisierung (bereinigeVormittag).
 */
export function rollZeilenJeTag(
  liste: Record<string, unknown>[],
  erlaubt: Set<string>,
  skelett: TrainingSkeleton | null | undefined,
): Map<string, RollZeile[]> {
  const roh = new Map<string, Record<string, unknown>[]>();
  for (const w of liste) {
    const date = String(w.date ?? "");
    if (!erlaubt.has(date)) {
      console.warn(`plan-roll: Tag ${date} war nicht angefordert, verworfen.`);
      continue;
    }
    (roh.get(date) ?? roh.set(date, []).get(date)!).push(w);
  }
  const raus = new Map<string, RollZeile[]>();
  for (const [date, eintraege] of roh) {
    if (eintraege.length > 2) console.warn(`plan-roll: ${date} mit ${eintraege.length} Einheiten — nur die ersten zwei bleiben (8.4).`);
    const zwei = eintraege.slice(0, 2);
    const slots = zwei.map((w) => (w.slot === "am" || w.slot === "pm" ? w.slot : null));
    const paarSlots: ("am" | "pm")[] = zwei.length === 2 && slots[0] && slots[1] && slots[0] !== slots[1] ? [slots[0], slots[1]] : ["am", "pm"];
    const zeilen: (RollZeile & { date: string })[] = zwei.map((w, i) => ({
      date,
      title: String(w.title ?? "Training"),
      detail: String(w.detail ?? ""),
      durationMin: Number.isFinite(Number(w.durationMin)) ? Number(w.durationMin) : null,
      arbeitMin: arbeitMinFuer({ sessionTyp: typeof w.sessionTyp === "string" ? w.sessionTyp : null, arbeitMin: w.arbeitMin }),
      sessionTyp: typeof w.sessionTyp === "string" ? w.sessionTyp : null,
      slot: zwei.length === 2 ? paarSlots[i] : "ganztags",
      startTime: typeof w.startTime === "string" && /^\d{1,2}:\d{2}$/.test(w.startTime.trim()) ? w.startTime.trim() : null,
      watchPlan: watchPlanAus(w),
    }));
    bereinigeVormittag(zeilen, skelett);
    zeilen.sort((a, b) => (a.slot === b.slot ? 0 : a.slot === "am" ? -1 : 1));
    raus.set(
      date,
      zeilen.map(({ date: _d, ...z }) => {
        void _d;
        return z;
      }),
    );
  }
  return raus;
}

/** Ist diese Zeile ein fester Termin (Skelett-Fixtermin, gemeinsame Verabredung)? */
export type IstFest = (w: { title: string; detail?: string | null; startTime?: string | null; sessionTyp?: string | null }) => boolean;

/**
 * Was beim Schreiben eines gerollten Tages mit den vorhandenen Zeilen passiert
 * — rein, damit es ohne Datenbank pruefbar ist.
 *
 * Ohne festen Termin ersetzt die Antwort den GANZEN Tag: was unter einem
 * anderen slot steht, faellt weg. So wird aus einer groben Ganztags-Vorschau
 * sauber ein Paar und aus einem Paar eine Einheit; vorher blieb neben dem
 * neuen Paar die alte Vorschau stehen, oder — der Fall vom 29.10. — die
 * Abend-Einheit landete auf der Morgenzeile.
 *
 * MIT festem Termin bleibt der Termin stehen (Pruefer-Befund 26.10.2026): die
 * Normalisierung hatte ihn als Paarhaelfte neben die Einheit gesetzt, und eine
 * Antwort mit nur der eigenen Einheit haette ihn geloescht, ohne dass
 * ergaenzeFixenTermin ihn zurueckholen kann (eine Ganztags-Einheit belegt
 * beide Haelften). Die eigene Einheit bekommt den anderen Tagesabschnitt; was
 * den Termin nur wiederholt, faellt weg; neben zwei Terminen ist kein Platz.
 */
export function rollTagPlan(
  vorhanden: { id: string; slot: string; title: string; detail?: string | null; startTime?: string | null; sessionTyp?: string | null }[],
  zeilen: RollZeile[],
  istFest: IstFest,
): { loeschen: string[]; umslotten: { id: string; slot: "am" | "pm" }[]; schreiben: RollZeile[] } {
  const fest = vorhanden.filter(istFest);
  if (fest.length === 0) {
    const bleibt = new Set<string>(zeilen.map((z) => z.slot));
    return { loeschen: vorhanden.filter((w) => !bleibt.has(w.slot)).map((w) => w.slot), umslotten: [], schreiben: zeilen };
  }
  const festSlots = new Set(fest.map((f) => f.slot));
  const eigeneAlt = vorhanden.filter((w) => !istFest(w) && !festSlots.has(w.slot)).map((w) => w.slot);
  // Ein "Ruhetag" des Modells ist keine eigene Einheit neben dem festen
  // Termin: der Termin ist dann der Tag. Sonst baute der Nachtlauf das Paar
  // "morgens Ruhetag, abends Matchli" wieder, das der Neuaufbau gerade
  // aufgeloest hat (lib/planNormalize.ts, Regel 2; Pruefer-Befund 30.10.2026).
  const eigene = zeilen.filter((z) => !istFest(z) && !(z.sessionTyp === "ruhe" || (z.durationMin === 0 && /\bruhe/i.test(z.title))));
  if (fest.length >= 2 || eigene.length === 0) return { loeschen: eigeneAlt, umslotten: [], schreiben: [] };
  const f = fest[0];
  const festSlot: "am" | "pm" = f.slot === "am" || f.slot === "pm" ? f.slot : liegtVormittags(f) ? "am" : "pm";
  const eigenSlot: "am" | "pm" = festSlot === "am" ? "pm" : "am";
  return {
    loeschen: eigeneAlt.filter((s) => s !== eigenSlot),
    umslotten: f.slot === festSlot ? [] : [{ id: f.id, slot: festSlot }],
    schreiben: [{ ...eigene[0], slot: eigenSlot }],
  };
}

/**
 * Einen gerollten Tag schreiben — nach rollTagPlan. Was wegfaellt, geht vorher
 * von der Uhr. Ein vereinbarter (gepinnter) Tag wird nie angefasst;
 * bestimmeRollTage waehlt ihn ohnehin nicht, das hier ist die zweite Sicherung.
 */
async function schreibeRollTag(
  userId: string,
  date: string,
  antwort: RollZeile[],
  note: string,
  skelett: TrainingSkeleton | null | undefined,
  istFest: IstFest,
): Promise<boolean> {
  const vorhanden = await getPlannedWorkoutsByDate(userId, date);
  if (vorhanden.some((w) => w.pinned)) {
    console.warn(`plan-roll: ${date} ist vereinbart — nicht ueberschrieben.`);
    return false;
  }
  const { loeschen, umslotten, schreiben: zeilen } = rollTagPlan(vorhanden, antwort, istFest);
  for (const w of vorhanden.filter((x) => loeschen.includes(x.slot))) {
    await bestEffortRemoveFromWatch(userId, w);
    await deletePlannedWorkoutByDate(userId, date, w.slot);
  }
  if (umslotten.length > 0) await korrigierePlanStruktur(userId, umslotten.map((u) => ({ ...u, day: weekdayShortZurich(date) })));
  const vormittagGesperrt = hatAusschluss(skelett, weekdayShortZurich(date), "vormittag");
  for (const z of zeilen) {
    // Nennt das Modell keine Uhrzeit, bleibt die der Zeile im selben slot
    // stehen (eine ausgebaute Vorschau behaelt "12:00 Feldtest") — ausser sie
    // laege an einem "nie vormittags"-Tag vor 12 Uhr.
    const alt = vorhanden.find((w) => w.slot === z.slot)?.startTime ?? null;
    const startTime = z.startTime ?? (alt && !(vormittagGesperrt && liegtVormittags({ startTime: alt })) ? alt : null);
    await setPlannedWorkout(userId, date, {
      day: weekdayShortZurich(date),
      title: z.title,
      detail: z.detail,
      durationMin: z.durationMin,
      arbeitMin: z.arbeitMin,
      sessionTyp: z.sessionTyp,
      slot: z.slot,
      startTime,
      note,
      // Uhr-tauglich ueber watchPlan — den einzigen Namen, den
      // setPlannedWorkout kennt. Siehe watchPlanAus.
      watchPlan: z.watchPlan,
      // vereinbart bleibt aus: der Athlet hat diesem Tag nicht zugestimmt, ein
      // spaeterer vollstaendiger Neuaufbau darf ihn ersetzen.
    });
  }
  return antwort.length > 0;
}

/**
 * Was beim Ausbau eines Vorschau-Tages STEHEN BLEIBT: Typ und Dauer der Einheit.
 *
 * Die Woche ist mit der Vorschau geplant — Kraft, Qualitaet, langer Lauf sind
 * darauf verteilt. Der Auftrag sagte nur "braucht die volle Ausfuehrung", und der
 * Typ kam ungeprueft aus der Antwort: ein Kraft-Tag wurde so bis zu dreimal
 * unabhaengig entschieden (Neuaufbau, Anhaengen, Ausbau), und beim dritten Mal
 * konnte er verschwinden (Audit 10.11.2026, K-3). Der Ausbau schreibt die
 * Ausfuehrung, er plant die Woche nicht neu.
 */
export function ausbauVorgabe(vorschau: readonly { title: string; sessionTyp?: string | null; durationMin?: number | null; slot?: string | null }[]): string {
  if (vorschau.length === 0) return "";
  const was = vorschau
    .map((w) => {
      const angaben = [w.sessionTyp ? `sessionTyp ${w.sessionTyp}` : null, w.durationMin ? `${w.durationMin} Min` : null].filter(Boolean).join(", ");
      return `«${w.title}»${angaben ? ` (${angaben})` : ""}`;
    })
    .join(" und ");
  return (
    ` Die Vorschau lautet: ${was}. Die Woche ist mit dieser Einheit geplant: behalte sessionTyp und Dauer und schreibe die Ausfuehrung dazu.` +
    ` Eine andere Einheit nur, wenn eine feste Vereinbarung, der Wochenvertrag oder die Gesundheitslage es verlangt — dann steht der Grund im detail.`
  );
}

/** Nur die Tage, die dieser Lauf erzeugt: im Regelbetrieb zwei, beim Aufholen bis zu vier. */
const ROLL_SCHEMA = {
  type: "object",
  properties: {
    workouts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          date: { type: "string", description: "ISO-Datum YYYY-MM-DD, genau eines der angeforderten" },
          title: { type: "string" },
          detail: { type: "string" },
          durationMin: { type: "integer", description: "Minuten inkl. Ein- und Auslaufen, Ruhetag 0" },
          arbeitMin: ARBEIT_MIN_SCHEMA,
          watchEligible: { type: "boolean" },
          // NULLABLE UND IN required, nicht optional: `strict: true`
          // (lib/llm/aufruf.ts) folgt OpenAIs Regel, nach der unter
          // additionalProperties:false JEDE Eigenschaft in required stehen
          // muss. together und cloudflare nehmen die optionale Fassung
          // nachweislich an (vier Aufrufe in Produktion), fireworks und phala
          // wurden nie beobachtet — und genau dorthin leitet allow_fallbacks,
          // sobald die ersten beiden ausfallen. Ein 400 dort liesse den
          // Rolltag ausfallen und in den teuren Haiku-Rueckfall laufen.
          // watchPlanAus() verwirft null ohnehin geraeuschlos.
          watchSport: { type: ["string", "null"], enum: [...WATCH_SPORTS, null] },
          // DER ROLLENDE TAG KANNTE KEINEN DOPPELTAG (26.10.2026). Ohne slot
          // schrieb setPlannedWorkout jede Antwort als "die Einheit des
          // Tages": ein angehaengter Doppeltag kam als EINE Einheit, und beim
          // Ausbauen eines am/pm-Tages traf es die Morgenzeile. Bei Erich
          // stand am 29.10. danach zweimal Kraft und kein Lauf — die
          // Abend-Kraft hatte den Morgenlauf ueberschrieben. Nullable und in
          // required wie in lib/phasePlan.ts (strict: true).
          slot: {
            type: ["string", "null"],
            enum: ["am", "pm", null],
            description: "NUR an einem Tag mit zwei Einheiten: zwei Eintraege mit demselben date, einer am, einer pm. Sonst null.",
          },
          startTime: {
            type: ["string", "null"],
            description: 'Startzeit "HH:MM" nur, wenn sie feststeht (Abmachung, fester Termin). Sonst null.',
          },
          sessionTyp: { type: "string", enum: [...SESSION_TYPEN] },
        },
        required: ["date", "title", "detail", "durationMin", "arbeitMin", "watchEligible", "watchSport", "slot", "startTime", "sessionTyp"],
        additionalProperties: false,
      },
    },
  },
  required: ["workouts"],
  additionalProperties: false,
};

export type RollErgebnis =
  | { ok: true; angehaengt: string[]; ausgebaut: string[]; modell: string; hinweise: string[] }
  | {
      ok: false;
      error: string;
      uebersprungen?: boolean;
      /** Das Kraft-Netz darf hier nicht laufen: kein Plan des Coachs, Kennenlernen, ausgesetzt (Probezeit, Pause, Notbremse). */
      netzEntfaellt?: boolean;
      /** Was das Kraft-Netz eingetragen hat, obwohl nicht gerollt wurde. */
      hinweise?: string[];
    };

/**
 * Einen Tag weiterrollen.
 *
 * Faellt bewusst NICHT auf einen vollstaendigen Neuaufbau zurueck, wenn etwas
 * schiefgeht: der Neuaufbau ist die teure, benannte Ausnahme und wird von
 * planRefreshNeed ausgeloest, nicht von einem fehlgeschlagenen Rollen.
 */
export async function rollePlanWeiter(userId: string, heute?: string): Promise<RollErgebnis> {
  const ergebnis = await rolleIntern(userId, heute);
  // ── DAS KRAFT-NETZ HAENGT NICHT AM MODELL (Pruefer-Befund 11.11.2026) ─────
  //
  // Es lief nur am Ende einer GELUNGENEN Modellrunde. Fiel der Anbieter mehrere
  // Naechte aus, kam nichts zurueck oder gab es schlicht nichts zu rollen (das
  // Fenster ist voll, und im Chat wurde gerade die einzige Kraft der Woche
  // gestrichen), blieb die Woche ohne Kraft — "Kraft nie auf null" galt nur, wenn
  // ein Modell geantwortet hatte. Das Netz braucht keines.
  if (ergebnis.ok || ergebnis.netzEntfaellt) return ergebnis;
  try {
    // Dieselbe Frage wie vor dem Rollen: in der Abo-Pause, nach der Probezeit und bei
    // gezogener Notbremse fasst auch das Netz den Plan nicht an.
    if (!(await darfProaktiv(userId, "plan-roll")).erlaubt) return ergebnis;
    const netz = await ergaenzeKraftNetz(userId, heute ?? todayIsoZurich());
    return netz.length > 0 ? { ...ergebnis, hinweise: netz } : ergebnis;
  } catch (err) {
    console.error("plan-roll: Kraft-Netz (ohne Rollen) fehlgeschlagen:", err);
    return ergebnis;
  }
}

async function rolleIntern(
  userId: string,
  /**
   * Abweichendes Bezugsdatum — NUR fuer den Vorher-Nachher-Vergleich
   * (14 Rolltage am Stueck simulieren). Der Athletenkontext bleibt dabei auf
   * dem echten Heute; fuer den Strukturvergleich der erzeugten Tage ist das
   * unerheblich, fuer eine Aussage ueber die Tagesform waere es das nicht.
   */
  heute?: string,
): Promise<RollErgebnis> {
  const [profile, activities, healthDays, races, memory, workouts, garminRow, zyklusTage, rennserien] = await Promise.all([
    getAthleteProfile(userId),
    getActivities(userId, LAST_ZEILEN),
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS),
    getRaces(userId),
    getMemoryEntries(userId),
    getPlannedWorkouts(userId),
    getLatestGarminSnapshot(userId),
    getZyklusTage(userId),
    // R-85: die Marker der MX-Rennserien — getRaces liefert sie bewusst nicht.
    getRennserien(userId),
  ]);
  if (!profile.coachIntroCompleted) {
    return { ok: false, error: "Kennenlernen laeuft noch.", uebersprungen: true, netzEntfaellt: true };
  }

  const today = heute ?? todayIsoZurich();
  const tage = bestimmeRollTage({
    today,
    vorhanden: workouts.map((w) => ({ date: w.date, pinned: Boolean(w.pinned), herkunft: w.herkunft })),
    planVomCoach: Boolean(profile.planPhaseLabel),
  });
  const ziele = [...tage.anhaengen, ...(tage.ausbauen ? [tage.ausbauen] : [])];
  if (ziele.length === 0) {
    // Ohne Plan des Coachs (Standardplan) ist auch das Netz nicht zustaendig — der
    // Standardplan traegt seine Kraft selbst. Ist nur das Fenster voll, laeuft es.
    return { ok: false, error: tage.grund ?? "Nichts zu rollen.", uebersprungen: true, netzEntfaellt: !profile.planPhaseLabel };
  }

  const garmin = (garminRow?.payload ?? null) as GarminSnapshot | null;
  const ext = await ladePlanSicht(userId, profile, undefined, workouts);
  const { fenster: mahlzeitenFenster } = await ladeMahlzeitenFenster(userId);
  // Die Prognose gehoert in die Planung: sie sagt, ob Tempo oder Umfang fehlt.
  const eigenePrognose = await ladeEigenePrognoseKontext(userId, { heute: today, geburtsjahr: profile.birthYear ?? null });
  const reizDaten = await ladeReizDaten(userId, profile.performanceSettings, today, profile.sourcePriority);
  const fundamentEinhaltung = await getFundamentEinhaltung(userId, activities, today);
  const kontext = buildAthleteContext({
    reizDaten,
    fundamentEinhaltung,
    eigenePrognose,
    // Ohne das Fenster ist die Domaene "energie" des REDs-Screenings blind,
    // und genau dieses Urteil traegt die Progressionssperre (6.1-6.3).
    mahlzeitenFenster,
    profile,
    garmin,
    memory,
    activities,
    healthDays,
    zyklusTage,
    races,
    rennserien,
    plan: ext.plan,
    roughPlan: ext.roughPlan,
    macroOutlook: ext.macroOutlook,
    planIsCustom: ext.isCustom,
    planSource: ext.source,
    planRoughIsCustom: ext.roughIsCustom,
    planCoverageUntil: ext.customCoverageUntil,
    currentPhase: ext.currentPhase,
    compact: false,
    vergangenePlanzeilen: workouts,
    // Der neue Tag hat noch keine Planzeile — ohne die ganze Liste stuende
    // seine Verabredung nicht im Kontext, und ergaenzeFixenTermin haengte sie
    // hinterher als zweite Einheit an.
    gemeinsameTermine: ext.gemeinsameTermine,
    // DER TAEGLICHE PFAD PLANTE BLIND GEGEN DEN KALENDER.
    //
    // Genau der Fehler, der fuer den vollstaendigen Neuaufbau schon behoben
    // wurde (lib/plan.ts) — hier aber nicht, obwohl DIESER Lauf im Normalbetrieb
    // jeden Tag den neuen Tag anhaengt und den nachrueckenden ausbaut. Er ist
    // also der haeufigere von beiden.
    //
    // Zweite Wirkung, subtiler: ohne dieses Feld meldete die Pre-Generation-
    // Checkliste Schritt 6 bei JEDEM Athleten als unerfuellt — auch bei denen
    // mit freigegebenem Kalender.
    kalender: await ladeKalenderFuerKontext(userId, profile.timezone).catch((err) => {
      console.error(`Rollender Plantag ${userId}: Kalender-Kontext nicht ladbar:`, err);
      return null;
    }),
  });

  const grob = tage.anhaengen.filter((d) => !tage.genau.includes(d));
  // Tage, an denen bisher nur die Saat stand. Der Kontext zeigt sie als Teil
  // des Plans — ohne diesen Satz nimmt das Modell "Schwelleneinheit" vom
  // Standard-Rhythmus als Vorgabe des Coachs und schreibt sie aus.
  const platzhalter = ziele.filter((d) => workouts.some((w) => w.date === d && w.herkunft === "standard"));
  const auftrag = [
    grob.length > 0
      ? `ANHAENGEN (grob, hoechstens ein Satz im detail — diese Tage liegen in der zweiten Woche und werden dem Athleten ausdruecklich als Vorschau angezeigt): ${grob
          .map((d) => `${d} (${weekdayShortZurich(d)})`)
          .join(", ")}`
      : null,
    tage.genau.length > 0
      ? `NACHHOLEN (vollstaendiges detail mit Umfang, Intensitaet und Struktur): ${tage.genau
          .map((d) => `${d} (${weekdayShortZurich(d)})`)
          .join(", ")}. Diese Tage liegen schon in den genauen naechsten ${GENAUE_TAGE} Tagen, haben aber noch keine Planung des Coachs — sie brauchen die volle Ausfuehrung, aus der spaeter auch die Uhr-Struktur entsteht.`
      : null,
    platzhalter.length > 0
      ? `Auf ${platzhalter.join(", ")} steht im Plan oben bisher nur ein Platzhalter aus dem Standard-Rhythmus. Er ist KEINE Vorgabe des Coachs: plane diese Tage neu, als stuende dort nichts.`
      : null,
    tage.ausbauen
      ? `AUSBAUEN (vollstaendiges detail mit Umfang, Intensitaet und Struktur): ${tage.ausbauen} (${weekdayShortZurich(
          tage.ausbauen,
        )}). Dieser Tag stand bisher nur als grobe Vorschau im Plan und rueckt jetzt in die genauen Tage — er braucht die volle Ausfuehrung, aus der spaeter auch die Uhr-Struktur entsteht.` +
        ausbauVorgabe(workouts.filter((w) => w.date === tage.ausbauen && w.herkunft !== "standard"))
      : null,
    // Gemeinsame Termine GENAU dieser Tage ausdruecklich in den Auftrag: der
    // Block im Kontext ist lang, und der Zieltag ist der eine, an dem es zaehlt.
    // Dieselbe Zeile wie im Neuaufbau (terminAuftragZeile) — zwei Fassungen
    // derselben Regel waeren zwei Stellen, die auseinanderlaufen.
    ...ziele.flatMap((d) =>
      ext.gemeinsameTermine
        .filter((t) => t.datum === d && istAktiv(t))
        .map(
          (t) =>
            `FESTER GEMEINSAMER TERMIN ${terminAuftragZeile(t).replace(/^- /, "")} Zu dieser Uhrzeit IST die Einheit des Athleten diese gemeinsame Einheit; eine zweite am selben Tag (Doppeltag, slot am/pm) ist erlaubt, wenn sie zur Woche passt, aber nie an einem Tag mit "hoechstens EINE Einheit".`,
        ),
    ),
    // R-85: in der MX-Rennserie die Rolle jedes dieser Tage aus der Schablone, in der
    // Bike-Pause "keine Motos" — dieselbe Funktion wie im Neuaufbau, nur fuer diese Tage.
    rennserieAuftrag({ sport: profile.sport, serien: rennserien, races, tage: ziele }).trim() || null,
  ]
    .filter(Boolean)
    .join("\n");

  // Die festen Vereinbarungen fuer GENAU diese Tage — dieselbe Funktion wie
  // im Neuaufbau (lib/plan.ts), nur fuer die angeforderten Daten.
  const level = (profile.level ?? "amateur") as Level;
  const vereinbart = vereinbarungenAuftrag(profile.trainingSkeleton, ziele, level, { ohnePaar: wettkampfDaten(races) });

  // ── DIE WOCHE, IN DIE DER TAG FAELLT, IST BEKANNT — DAS MODELL SOLL SIE KENNEN ──
  //
  // Der Nachtlauf plante einen Tag ohne Wochenbild: sein Auftrag nannte
  // Wochenvolumen, Abwechslung und Skelett, aber nicht die Kraft — und niemand
  // zaehlte sie pro Kalenderwoche (Audit 10.11.2026, K-3). Jetzt steht je Woche
  // ein Satz im Auftrag: wieviel Kraft schon dasteht, wieviel verlangt ist und
  // welche Tage passen. Der Platzhalter-Plan aus der Saat zaehlt nicht mit — er ist
  // laut Auftrag keine Vorgabe des Coachs und wird ersetzt.
  const vorabKontext = baueWochenKontext({
    profile,
    races,
    heute: today,
    vergangen: workouts.filter((w) => w.date < today),
    aktivitaeten: activities,
    krank: krankheitAus(healthDays, today).lage !== "keine",
    terminTage: aktiveTerminTage(ext.gemeinsameTermine),
    rennserien,
  });
  const wochenbilanz = bilanzBlock(
    wochenBilanzenFuer(
      workouts
        .filter((w) => w.date >= today && w.herkunft !== "standard")
        .map((w) => ({ date: w.date, title: w.title, detail: w.detail ?? "", durationMin: w.durationMin, arbeitMin: w.arbeitMin, sessionTyp: w.sessionTyp, pinned: w.pinned, slot: w.slot, startTime: w.startTime, outcome: w.outcome })),
      vorabKontext.kontext,
    ).filter((b) => ziele.some((d) => d >= b.montag && d <= b.sonntag)),
    today,
  );
  // Die Fundamentphase gilt fuer die Woche wie der Wochenvertrag und steht deshalb
  // neben der Bilanz — nicht dahinter: das Ende der Frage gehoert den Vereinbarungen
  // (26.10.2026, tests/vereinbarungen.test.mjs). Laeuft keine, steht nichts.
  const fundament = fundamentAuftrag(vorabKontext.fundament).trim();

  const frage =
    `<athleten_kontext>\n${kontext}\n</athleten_kontext>\n\n` +
    `Der Plan oben steht bereits. Aendere daran NICHTS — erzeuge ausschliesslich diese Tage:\n${auftrag}\n\n` +
    (wochenbilanz ? `${wochenbilanz}\n\n` : "") +
    (fundament ? `${fundament}\n\n` : "") +
    `Sie muessen sich in die bestehende Woche einfuegen: Wochenvolumen, harte/lockere Abwechslung, 48 h Abstand nach einer harten Einheit, die Krafteinheit der Woche, das Wochenskelett und das Mehrsport-Kontingent gelten weiter. ` +
    `Ein Tag mit zwei Einheiten sind zwei Eintraege mit demselben date (slot "am" und "pm"); sonst ein Eintrag je Tag mit slot null. ` +
    `Der genaue Teil des Plans sind die naechsten ${GENAUE_TAGE} Tage ab ${today}.` +
    vereinbart;

  // ── DIE NOTBREMSE GILT AUCH HIER ──────────────────────────────────────
  //
  // Dieser Pfad lief als einziger ohne jeden Budget-Bezug: er las weder die
  // Lage noch fragte er, ob er darf. Solange die Stufen aktiv waren, war das
  // sogar folgenreich in die falsche Richtung — gedrosselt wurde der Chat,
  // waehrend Plan und Fortschreibung zusammen 88 % der Kosten trugen und
  // unangetastet weiterliefen.
  //
  // Die Stufen sind inzwischen ausgebaut (lib/budget.ts), aber die NOTBREMSE
  // bleibt — und die soll greifen, wenn etwas weglaeuft. Ein Pfad, der sie
  // nicht prueft, ist genau die Luecke, durch die das Geld dann abfliesst.
  //
  // Bei erreichter Grenze faellt der rollende Tag aus; der Plan verliert
  // seinen Nachschub, bleibt aber stehen. Das ist bei einem Zehnfachen des
  // Budgets die richtige Reihenfolge: erst anhalten, dann nachsehen.
  const entscheid = await darfProaktiv(userId, "plan-roll");
  if (!entscheid.erlaubt) {
    console.warn(`Rollender Plantag fuer ${userId} ausgesetzt: ${entscheid.nachricht}`);
    // `uebersprungen` wie bei den anderen Nicht-Laeufen: das ist kein Fehler,
    // ueber den jemand stolpern soll, sondern eine bewusste Entscheidung.
    return { ok: false, error: entscheid.nachricht ?? "Budget aufgebraucht.", uebersprungen: true, netzEntfaellt: true };
  }

  const routing = await routeFuerAthlet(userId, "plan-roll", entscheid.budget, { fremdErlaubt: true });
  let roh: string;
  let stop: string | null = null;
  try {
    const antwort = await frageModell({
      userId,
      label: "plan-roll",
      model: routing.model,
      herkunft: routing.grund,
      // Derselbe Block wie beim vollstaendigen Neuaufbau — byte-identisch,
      // sonst trifft der Cache nicht.
      // KEIN cache_control, mit derselben Rechnung wie in lib/phasePlan.ts.
      //
      // plan-roll laeuft als Vorgabe auf GLM (OpenRouter), und der OpenRouter-Pfad
      // wirft die Bloecke samt cache_control weg (lib/llm/aufruf.ts, alsText).
      // Der Anthropic-Block greift also nur im Rueckfall — und dort kann der
      // Eintrag nie zurueckkommen, weil der naechste Aufruf wieder an GLM
      // geht. In Produktion gemessen (20.08. 03:53, Haiku-Rueckfall):
      // cache_write 55'771, cache_read 0, davon 0.1115 $ allein fuers
      // Schreiben — 82 % der Aufrufkosten ohne jeden Gegenwert. Mit ttl 1h
      // ist der Aufschlag 2.0-fach; Break-even waeren drei Lesevorgaenge.
      system: [{ type: "text", text: planSystemRahmen() }],
      frage,
      // Aus dem Routing statt als Literal (Review-Befund 27.08.): die
      // Anhebung auf 8000 fuer Pflicht-Reasoning-Modelle (GLM) stand sonst
      // nur in modelRouting.ts, waehrend hier weiter 4000 rausgingen — der
      // Puffer existierte als Zahl ohne Leser. tests/maxTokensLeser.test.mjs
      // haelt das jetzt fest.
      maxTokens: routing.maxTokens,
      thinking: routing.thinking,
      // Ebenfalls aus dem Routing: ohne diese Zeile kaeme der dort gesetzte
      // Effort ("medium") nie an und GLM liefe auf dem Default "low".
      // false heisst "ausdruecklich aus" und wird zu undefined — die Form
      // kennt nur die drei Stufen, und "aus" regelt openrouterGrundgeruest
      // am Modell.
      ...(routing.reasoning ? { reasoningEffort: routing.reasoning } : {}),
      schema: ROLL_SCHEMA,
      schemaName: "rollende_tage",
    });
    roh = antwort.text;
    stop = antwort.stopReason ?? null;
  } catch (err) {
    return { ok: false, error: `Modellaufruf fehlgeschlagen: ${String(err).slice(0, 200)}` };
  }

  let geparst: { workouts?: unknown };
  try {
    geparst = JSON.parse(roh) as { workouts?: unknown };
  } catch {
    // Review-Befund Phase 2: ohne diese Unterscheidung sah ein am Token-
    // Limit abgeschnittenes JSON aus wie eine Format-Laune des Modells
    // ("kein JSON") — und die naechste Fehlersuche haette am Schema
    // angesetzt statt am Budget. stopReason ist ueber beide Anbieter
    // normalisiert (lib/llm/aufruf.ts: OpenRouters "length" wird zu
    // "max_tokens").
    if (stop === "max_tokens") {
      return {
        ok: false,
        error: `Antwort am Token-Limit abgeschnitten (${roh.length} Zeichen bei max_tokens ${routing.maxTokens}) — kein vollstaendiges JSON.`,
      };
    }
    return { ok: false, error: `Antwort war kein JSON (${roh.length} Zeichen).` };
  }
  const liste = Array.isArray(geparst.workouts) ? (geparst.workouts as Record<string, unknown>[]) : [];
  if (liste.length === 0) return { ok: false, error: "Das Modell hat keine Tage geliefert." };

  const erlaubt = new Set(ziele);
  // Feste Termine bleiben beim Ersetzen eines Tages stehen (rollTagPlan):
  // ein Fixtermin aus dem Skelett traegt sessionTyp "fix", die eigene Einheit
  // an einer Verabredung erkennt dieselbe Pruefung wie die Normalisierung.
  const istFestAm =
    (datum: string): IstFest =>
    (w) =>
      w.sessionTyp === "fix" || ext.gemeinsameTermine.some((t) => t.datum === datum && istAktiv(t) && decktTerminAb(w, t));
  const angehaengt: string[] = [];
  const ausgebaut: string[] = [];
  for (const [date, zeilen] of rollZeilenJeTag(liste, erlaubt, profile.trainingSkeleton)) {
    if (!(await schreibeRollTag(userId, date, zeilen, "Rollend ergaenzt", profile.trainingSkeleton, istFestAm(date)))) continue;
    (date === tage.ausbauen || tage.genau.includes(date) ? ausgebaut : angehaengt).push(date);
  }
  if (angehaengt.length === 0 && ausgebaut.length === 0) {
    return { ok: false, error: "Kein einziger angeforderter Tag kam zurueck." };
  }
  // ── RUECKKOPPLUNG: STIMMT DIE WOCHE ALS GANZES NOCH? ────────────────────
  //
  // DER BEFUND, DER DAS NOETIG MACHT. Im Vergleichslauf am 18.08. (14 echte
  // Rolltage, Daten eines echten Athleten) war jeder einzelne Tag fuer sich
  // plausibel — die dritte Woche als Ganzes aber nicht: 445 statt ~320 Minuten
  // (+37 % gegenueber der Vorwoche, erlaubt sind +10 %), Samstag 85 Min und
  // Sonntag 90 Min Longrun direkt hintereinander, fuenf lockere Tage in Folge
  // und keine einzige harte Einheit.
  //
  // Genau die Drift, vor der der Auftrag gewarnt hat. Der Grund ist
  // strukturell: der Lauf SIEHT die bestehende Woche, aber niemand prueft sein
  // Ergebnis. pruefePlan meldete es zwar — aber nur auf /plan, also erst wenn
  // der Athlet hinschaut, und dann steht der Tag schon.
  //
  // GENAU EIN zweiter Versuch. Nicht mehr: ein Modell, das den Befund zweimal
  // nicht aufloest, loest ihn auch beim dritten Mal nicht, und jede weitere
  // Runde kostet einen vollen Aufruf. Bleibt der Befund bestehen, wird der
  // zweite Vorschlag trotzdem genommen und der Befund mitgemeldet — er steht
  // dann auf /plan, wo er hingehoert.
  // Getrennt gefuehrt, damit "nachgebessert" nur dann im Protokoll steht,
  // wenn wirklich Tage geschrieben wurden — siehe unten.
  let befund = "";
  let geschrieben = 0;
  let gescheitert = false;
  try {
    const alle = await getPlannedWorkouts(userId);
    const fenster = alle.filter((w) => w.date >= today);
    const realitaet = berechneTrainingsRealitaet(activities, profile.performanceSettings, today);
    // EIN Pruef-Kontext fuer /plan, Nachtlauf und Chat (lib/planPruefKontext.ts):
    // Soll je Kalenderwoche, Ausnahmen aus Struktur (Zyklus, Taper, Lager, Krankheit)
    // statt aus dem Wortlaut des Phasen-Labels, Masters, Varianten. Hier stand eine
    // eigene Nachbildung, die vom wechselGrund der Seite abwich und das Zyklus-
    // Budget fuer die zweite Woche mit dem Datum von HEUTE rechnete.
    const pruef = baueWochenKontext({
      profile,
      races,
      heute: today,
      // title/detail/pinned bewusst mit: Check 5 (Tonalitaet) vergleicht den Text
      // gegen die Vorwoche; die vergangenen Zeilen tragen auch den Anfang der
      // laufenden Woche fuer den Wochenvertrag.
      vergangen: alle.filter((w) => w.date < today),
      aktivitaeten: activities,
      krank: krankheitAus(healthDays, today).lage !== "keine",
      terminTage: aktiveTerminTage(ext.gemeinsameTermine),
      rennserien,
    });
    const befunde = pruefePlan(
      fenster.map((w) => ({
        date: w.date,
        title: w.title,
        detail: w.detail ?? "",
        durationMin: w.durationMin,
        arbeitMin: w.arbeitMin,
        sessionTyp: w.sessionTyp,
        watchSport: w.watchPlan?.sport ?? null,
        pinned: w.pinned,
        slot: w.slot,
        startTime: w.startTime,
      })),
      realitaet,
      pruef.kontext,
    );
    // Nur was die WOCHE betrifft — ein Tempo-Hinweis zu einem einzelnen Tag
    // rechtfertigt keinen zweiten Aufruf.
    // TONALITAET STEHT HIER BEWUSST NICHT DRIN, obwohl sie eine Warnung
    // erzeugen kann (Abschnitt 7, lib/tonalitaet.ts).
    //
    // Der Befund wird ueber das GANZE Fenster gerechnet, der Zweitversuch darf
    // aber nur die angeforderten Tage schreiben (`erlaubt` weiter unten) — im
    // Regelbetrieb ein grober Anhaenge-Tag plus ein Ausbau-Tag. Von rund sieben
    // messbaren Tagen sind sechs aus frueheren Laeufen und unantastbar; der
    // grobe Tag faellt ohnehin unter die Mindestlaenge. Nachgestellt: der
    // Median bewegt sich nach der Nachbesserung nicht (1.000 vorher wie
    // nachher).
    //
    // Das heisst: der Befund koennte hier JEDEN TAG einen vollen zweiten
    // Aufruf ausloesen, ohne dass irgendein Tag ihn aufloesen kann — genau die
    // Fehlerklasse, die dieses Projekt schon mehrfach getroffen hat (bezahlter
    // Aufruf ohne Wirkung, unbemerkt). Der Deckel "genau ein Zweitversuch"
    // wirkt nur INNERHALB eines Laufs, nicht ueber Tage.
    //
    // Aufgehoben ist der Befund auf /plan, wo er den Athleten erreicht, und im
    // vollstaendigen Neuaufbau, der tatsaechlich alle Texte neu schreibt.
    //
    // STRUKTUR NUR AN DEN ANGEFORDERTEN TAGEN (26.10.2026). Ein Befund zur
    // Struktur (fehlender Fixtermin, Doppeltag, "hoechstens eine Einheit",
    // "nie vormittags") gehoert zu genau einem Datum — liegt das nicht unter
    // den Tagen dieses Laufs, kann der Zweitversuch ihn nicht beheben und
    // waere jede Nacht ein bezahlter Aufruf ohne Wirkung. Auf den eigenen
    // Tagen dagegen zaehlt auch die Warnung: ein fehlendes Paar an einem
    // vereinbarten Doppeltag ist genau der gemeldete Fall.
    const zielTage = new Set(ziele);
    // Ein fehlendes Paar ist in Taper und Deload die Absicht (dieselbe Liste
    // wie wechselGrund) — dort kostet es keinen zweiten Aufruf.
    const kritisch = befunde.filter((b) =>
      b.art === "struktur"
        ? (b.stufe === "fehler" || b.stufe === "warnung") &&
          b.datum != null &&
          // R-85 (Frische, Bike-Pause) zaehlt unten mit den Zeilen, die dieser Lauf aendern darf.
          b.rennserie == null &&
          zielTage.has(b.datum) &&
          !(b.vereinbarung != null && istWeicherVerstoss(b.vereinbarung) && pruef.wenigerBegruendetAm(b.datum))
        : b.stufe === "fehler" ||
          ((b.art === "kontinuitaet" || b.art === "volumen") && b.stufe === "warnung") ||
          // Eine ausgeplante Woche ohne Kraft — aber NUR, wenn einer der Tage dieses
          // Laufs in ihr liegt: sonst koennte der Zweitversuch sie nicht beheben, und
          // jede Nacht kostete ein bezahlter Aufruf ohne Wirkung (die Warnung steht
          // weiter oben bei den Strukturbefunden). Alles, was ein einzelner Tag nicht
          // loest, faengt das Netz unten.
          // Ebenso eine unterschrittene VEREINBARTE Qualitaetszahl ("zwei Reize pro Woche",
          // Wochenregel im Skelett) und ein vereinbarter VO2max-Entwicklungsblock ohne sein
          // Format (R-83): fuer sie gibt es kein Netz, also bleibt nur dieser eine Versuch
          // auf den eigenen Tagen.
          ((b.art === "kraft" || b.wochenregel === "qualitaet" || b.wochenregel === "vo2max") &&
            b.stufe === "warnung" &&
            b.woche != null &&
            ziele.some((d) => d >= b.woche! && d <= shiftIsoDate(b.woche!, 6))),
    );
    // Eine harte Einheit dieses Laufs ohne Arbeitszeit (Pflichtfeld, 6.4; lib/reiz.ts
    // ohneArbeitszeit): nur an den Tagen dieses Laufs und nur, was er geschrieben hat —
    // eine vereinbarte Zeile und ein fester Termin bleiben stehen, die kann kein zweiter
    // Versuch aendern.
    const ohneZahl = ohneArbeitszeit(fenster.filter((w) => zielTage.has(w.date) && !w.pinned && !istFestAm(w.date)(w)));
    // R-85 (Frische-Hierarchie, Dirt-Bike-Pause): die Frische laesst sich am Fahrtag UND am
    // Vortag beheben — aber nur an einer Zeile dieses Laufs, die weder vereinbart noch ein
    // fester Termin ist. Ein fester MX-Termin neben einer vereinbarten Rad-Einheit kostete
    // sonst jede Nacht einen Aufruf ohne Wirkung; er steht auf /plan.
    kritisch.push(
      ...rennserieBefunde(
        fenster.map((w) => ({
          date: w.date,
          title: w.title,
          detail: w.detail ?? "",
          sessionTyp: w.sessionTyp,
          fest: !zielTage.has(w.date) || Boolean(w.pinned) || istFestAm(w.date)(w),
        })),
        { sport: profile.sport, serien: rennserien, ab: today },
      )
        .filter((b) => b.behebbar)
        .map((b) => ({ datum: b.datum, art: "struktur" as const, stufe: "warnung" as const, text: b.text, rennserie: b.art })),
    );
    if (kritisch.length > 0 || ohneZahl.length > 0) {
      befund = [...kritisch.map((b) => `- ${b.text}`), ...ohneZahl.map((t) => `- ${t}`)].join("\n");
      console.warn(`plan-roll: Woche driftet, ein zweiter Versuch. ${befund.replace(/\n/g, " ")}`);
      const zweite = await frageModell({
        userId,
        label: "plan-roll",
        model: routing.model,
        herkunft: routing.grund,
        // KEIN cache_control, mit derselben Rechnung wie in lib/phasePlan.ts.
      //
      // plan-roll laeuft als Vorgabe auf GLM (OpenRouter), und der OpenRouter-Pfad
      // wirft die Bloecke samt cache_control weg (lib/llm/aufruf.ts, alsText).
      // Der Anthropic-Block greift also nur im Rueckfall — und dort kann der
      // Eintrag nie zurueckkommen, weil der naechste Aufruf wieder an GLM
      // geht. In Produktion gemessen (20.08. 03:53, Haiku-Rueckfall):
      // cache_write 55'771, cache_read 0, davon 0.1115 $ allein fuers
      // Schreiben — 82 % der Aufrufkosten ohne jeden Gegenwert. Mit ttl 1h
      // ist der Aufschlag 2.0-fach; Break-even waeren drei Lesevorgaenge.
      system: [{ type: "text", text: planSystemRahmen() }],
        frage:
          frage +
          `\n\nDEIN ERSTER VORSCHLAG PASST NICHT ZUR WOCHE. Die Pruefung meldet:\n${befund}\n\n` +
          `Erzeuge dieselben Tage noch einmal so, dass die Woche stimmt: Wochenvolumen hoechstens 10 % ueber der Vorwoche, ` +
          `keine zwei langen oder harten Einheiten an aufeinanderfolgenden Tagen, die vom Zyklus vorgesehene harte Einheit muss vorkommen, ` +
          `und jede feste Vereinbarung (Doppeltag, hoechstens eine Einheit, nie vormittags) ist eingehalten. ` +
          `Fehlt einer Woche die Kraft (Befund oben), lege die Krafteinheit auf einen deiner Tage, der nicht direkt vor einer harten Einheit liegt. ` +
          `Fehlt einer Woche eine VEREINBARTE harte Einheit (Befund oben), mach einen deiner Tage dazu, wenn der Abstand zu den anderen harten Einheiten stimmt. ` +
          `Jede harte Einheit (hit, schwelle) traegt arbeitMin, die echte Arbeitszeit im Zielband.`,
        // Wie beim Erstlauf: aus dem Routing, nicht als Literal.
        maxTokens: routing.maxTokens,
        thinking: routing.thinking,
        ...(routing.reasoning ? { reasoningEffort: routing.reasoning } : {}),
        schema: ROLL_SCHEMA,
        schemaName: "rollende_tage",
      });
      // Dieselbe Unterscheidung wie am Erstaufruf (Review-Befund Phase 2,
      // Runde 2): der Zweitversuch hat dieselbe Ausgangslage — gleiches
      // maxTokens, gleiches Schema, Pflicht-Reasoning gegen dieselbe Grenze.
      // Ohne die Pruefung landete ein abgeschnittenes JSON im Sammel-catch
      // als "SyntaxError" und saehe aus wie ein Formatfehler statt eines
      // Budgetproblems. Der Wurf laeuft bewusst in den bestehenden catch
      // (gescheitert = true, Tag bleibt stehen) — nur das Etikett stimmt jetzt.
      if (zweite.stopReason === "max_tokens") {
        throw new Error(
          `Zweitversuch am Token-Limit abgeschnitten (${zweite.text.length} Zeichen bei max_tokens ${routing.maxTokens}) — kein vollstaendiges JSON.`,
        );
      }
      const k = JSON.parse(zweite.text) as { workouts?: Record<string, unknown>[] };
      // schreibeRollTag ersetzt den ganzen Tag (Paar oder Ganztags-Einheit) —
      // der zweite Vorschlag ueberschreibt den ersten, es bleibt nichts liegen,
      // auch nicht, wenn aus einer Einheit ein Paar wird oder umgekehrt.
      for (const [d, zeilen] of rollZeilenJeTag(k.workouts ?? [], erlaubt, profile.trainingSkeleton)) {
        // NACH dem Schreiben zaehlen, nicht davor: wirft setPlannedWorkout
        // mitten in der Schleife, waere ein vorher gezaehlter Tag als
        // erledigt verbucht, obwohl er nicht in der Datenbank steht.
        if (await schreibeRollTag(userId, d, zeilen, "Rollend ergaenzt (nachgebessert)", profile.trainingSkeleton, istFestAm(d))) geschrieben++;
      }
    }
  } catch (err) {
    // Die Rueckkopplung darf den bereits geschriebenen Tag nicht zurueckdrehen:
    // er ist plausibel, nur vielleicht nicht optimal eingepasst.
    console.error("plan-roll: Wochenpruefung fehlgeschlagen:", err);
    gescheitert = true;
  }

  // ── DAS WOCHENSKELETT GILT AUCH FUER EINEN GEROLLTEN TAG (R-35) ──────────
  //
  // Der vollstaendige Neuaufbau laeuft durch normalisierePlan und traegt
  // fehlende Fixtermine dort nach. Dieser Lauf schreibt einen Tag DIREKT aus
  // der Modellantwort — ohne diese Pruefung koennte ein gerollter Mittwoch das
  // Vereinstraining schlicht auslassen, und der Athlet haette einen Termin
  // verloren, den er ausdruecklich vereinbart hat.
  //
  // Bewusst dieselbe Funktion wie im Edit-Werkzeug statt einer Kopie: sie
  // kennt die Slot-Belegung (8.4) und meldet ehrlich, wenn kein Platz mehr
  // frei ist, statt etwas zu ueberschreiben.
  const hinweise: string[] = [];
  for (const datum of [...angehaengt, ...ausgebaut]) {
    try {
      const hinweis = await ergaenzeFixenTermin(userId, datum, profile.trainingSkeleton ?? null);
      if (hinweis) hinweise.push(hinweis);
    } catch (err) {
      // Ein Fehler hier darf den gerollten Tag nicht zurueckdrehen: er steht
      // bereits richtig in der Datenbank, es fehlt nur die Ergaenzung.
      console.error("plan-roll: Fixtermin-Pruefung fehlgeschlagen fuer " + datum, err);
    }
  }

  // ── DAS LETZTE NETZ: KRAFT NIE AUF NULL (R-66, R-68) ─────────────────────
  //
  // Nach allen Versuchen: steht in einer AUSGEPLANTEN Woche keine Krafteinheit,
  // traegt der Code eine Erhaltungseinheit ein (lib/wochenvertragNetz.ts) —
  // dieselbe Auswahl wie im Neuaufbau. Der Coach entscheidet weiter, wo die Kraft
  // liegt; das hier greift nur, wenn er sie nirgends hingelegt hat. Ein Fehler
  // darf den gerollten Tag nicht entwerten: er steht bereits richtig in der
  // Datenbank.
  try {
    for (const h of await ergaenzeKraftNetz(userId, today)) hinweise.push(h);
  } catch (err) {
    console.error("plan-roll: Kraft-Netz fehlgeschlagen:", err);
  }

  // EHRLICH UNTERSCHEIDEN. Frueher stand "Woche nachgebessert" im Protokoll,
  // sobald ein Befund vorlag — auch wenn der zweite Aufruf warf, das JSON
  // unlesbar war oder jeder Tag durch den erlaubt-Filter fiel. Es ist das
  // EINZIGE Signal, dass die Drift-Korrektur lief, und es log genau dann,
  // wenn sie scheiterte.
  if (befund) {
    const kopf =
      geschrieben === 0
        ? gescheitert
          ? "Nachbesserung fehlgeschlagen: "
          : "Nachbesserung ohne Wirkung: "
        : gescheitert
          ? `Nachbesserung nur teilweise (${geschrieben} Tage): `
          : `Woche nachgebessert (${geschrieben} Tage): `;
    hinweise.push(kopf + befund.split("\n").join(" "));
  }
  return { ok: true, angehaengt, ausgebaut, modell: routing.model, hinweise };
}
