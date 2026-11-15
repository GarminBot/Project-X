// Gemeldete Beschwerden: was die Regeln (lib/beschwerden.ts) in der Datenbank tun.
//
// Zwei Aufgaben, beide ohne Modell:
//   - setzeSperreDurch: die Planzeilen ab heute gegen die offenen Beschwerden pruefen
//     und ersetzen, was sie sperren. Gerufen vom Werkzeug (sofort nach einer Meldung),
//     von der Planpflege (plan-review, als Netz) und vom proaktiven Lauf.
//   - pflegeBeschwerden: die Empfehlung zur Abklaerung nach zwei Wochen, einmal je
//     Beschwerde, als fester Text ueber meldeAthleten.
//
// Der Neuaufbau selbst sperrt VOR dem Schreiben auf seiner Zeilenliste
// (lib/plan.ts wendePlanAn) — hier geht es um Zeilen, die schon dastehen.

import { aendereBeschwerden, getActivities, getAthleteProfile, getPlannedWorkouts, loesePinDerZeile, setPlannedWorkout } from "./repo";
import {
  abklaerungFaellig,
  abklaerungText,
  normalisiereBeschwerden,
  offeneBeschwerden,
  sperreAus,
  wendeSperreAn,
  type SperrOptionen,
} from "./beschwerden";
import { classifySport } from "./trainingLoad";
import { shiftIsoDate, todayIsoZurich, weekdayShortZurich } from "./time";
import type { WatchPlan } from "@/db/schema";

type Profil = Awaited<ReturnType<typeof getAthleteProfile>>;

const RAD_SPORTARTEN = new Set(["radsport", "mtb", "triathlon"]);
/** So weit zurueck zaehlt eine Radfahrt als "er hat ein Rad". */
const RAD_FENSTER_TAGE = 90;

/**
 * Womit eine pausierte Einheit ersetzt wird. "rad" nur, wenn der Athlet nachweislich
 * faehrt: Rad als Sportart im Profil oder eine aufgezeichnete Fahrt in den letzten
 * 90 Tagen. Sonst bleibt der Ersatz offen ("was du hast") — einem Laeufer ohne Rad
 * eine Radfahrt in den Plan zu schreiben, waere die naechste falsche Planzeile.
 */
export async function ersatzFuerAthlet(userId: string, profil: Profil, heute: string): Promise<"rad" | "offen"> {
  if (RAD_SPORTARTEN.has(profil.sport) || (profil.secondarySports ?? []).some((s) => RAD_SPORTARTEN.has(s))) return "rad";
  try {
    const ab = shiftIsoDate(heute, -RAD_FENSTER_TAGE);
    const einheiten = await getActivities(userId, 200);
    return einheiten.some((a) => a.date >= ab && classifySport(a.type) === "ride") ? "rad" : "offen";
  } catch {
    return "offen";
  }
}

export type SperrLauf = {
  /** Je ersetzter Zeile ein Satz ("17.11. «VO2max …» → Locker aufs Rad statt Laufen — linke Wade"). */
  ersetzt: string[];
  /** Feste Termine und Wettkampftage in der Sperre — der Code fasst sie nicht an. */
  fest: { date: string; title: string; grund: string }[];
};

/**
 * Die Sperre auf den gespeicherten Plan anwenden. Wirft nie: ein Fehler hier darf
 * weder das Werkzeug noch einen Hintergrundlauf mitreissen — er steht im Log, und
 * die Planpflege versucht es beim naechsten Lauf wieder.
 *
 * `ohneUhr`: fuer Aufrufer ohne Zugang zu den Geraeten (ein Skript). Im Betrieb wird
 * die ersetzte Einheit zuerst von der Uhr genommen, wie im Chat-Werkzeug.
 */
export async function setzeSperreDurch(userId: string, opts: { profil?: Profil; heute?: string; ohneUhr?: boolean } = {}): Promise<SperrLauf> {
  const leer: SperrLauf = { ersetzt: [], fest: [] };
  try {
    const profil = opts.profil ?? (await getAthleteProfile(userId));
    const heute = opts.heute ?? todayIsoZurich();
    const sperre = sperreAus(normalisiereBeschwerden(profil.beschwerden), heute);
    if (sperre.leer) return leer;
    const zeilen = (await getPlannedWorkouts(userId)).filter((w) => w.date >= heute);
    if (zeilen.length === 0) return leer;
    const sperrOpts: SperrOptionen = { heute, hauptsport: profil.sport, ersatz: await ersatzFuerAthlet(userId, profil, heute) };
    const ergebnis = wendeSperreAn(
      zeilen.map((w) => ({
        id: w.id,
        date: w.date,
        slot: w.slot,
        title: w.title,
        detail: w.detail,
        sessionTyp: w.sessionTyp,
        durationMin: w.durationMin,
        arbeitMin: w.arbeitMin,
        watchSport: w.watchPlan?.sport ?? null,
        outcome: w.outcome,
        pinned: w.pinned,
        garminWorkoutId: w.garminWorkoutId,
        garminScheduleId: w.garminScheduleId,
      })),
      sperre,
      sperrOpts,
    );
    const ersetzt: string[] = [];
    for (const a of ergebnis.geaendert) {
      const alt = a.zeile;
      try {
        if (!opts.ohneUhr && (alt.garminWorkoutId || alt.garminScheduleId)) {
          // Dynamisch geladen: planEditTool haengt an der Werkzeug-Kette
          // (tests/werkzeugImportKreis.test.mjs).
          const { bestEffortRemoveFromWatch } = await import("./planEditTool");
          await bestEffortRemoveFromWatch(userId, { id: alt.id, garminWorkoutId: alt.garminWorkoutId, garminScheduleId: alt.garminScheduleId });
        }
        const watchPlan: WatchPlan | null = a.ersatz.watchSport === "cycling" ? { sport: "cycling", steps: [] } : null;
        await setPlannedWorkout(userId, alt.date, {
          day: weekdayShortZurich(alt.date),
          title: a.ersatz.title,
          detail: a.ersatz.detail,
          slot: alt.slot,
          sessionTyp: a.ersatz.sessionTyp,
          durationMin: a.ersatz.durationMin,
          arbeitMin: null,
          // Eine lockere Ersatzfahrt braucht keine Struktur auf der Uhr; die alte
          // Einheit ist oben entfernt.
          watchPlan: a.ersatz.watchEligible ? watchPlan : null,
          // Der Ersatz ist keine Abmachung: endet die Beschwerde, plant der Coach
          // den Tag wieder frei.
          vereinbart: false,
          note: "Ersatz wegen gemeldeter Beschwerde",
        });
        if (alt.pinned) await loesePinDerZeile(userId, alt.id);
        ersetzt.push(a.text);
      } catch (err) {
        console.error(`Beschwerden-Sperre ${userId}: Zeile ${alt.date} (${alt.slot}) nicht ersetzbar:`, err);
      }
    }
    if (ersetzt.length > 0) console.log(`Beschwerden-Sperre ${userId}: ${ersetzt.length} Planzeile(n) ersetzt — ${ersetzt.join(" | ")}`);
    return { ersetzt, fest: ergebnis.fest };
  } catch (err) {
    console.error(`Beschwerden-Sperre ${userId} fehlgeschlagen:`, err);
    return leer;
  }
}

/** Hat dieses Profil ueberhaupt etwas, das die Sperre pruefen muesste? Billig, ohne Datenbank. */
export function hatSperre(profil: Pick<Profil, "beschwerden">, heute: string): boolean {
  return !sperreAus(normalisiereBeschwerden(profil.beschwerden), heute).leer;
}

/**
 * Die Pflege aus dem Planlauf (app/api/cron/plan-review): die Sperre als Netz
 * durchsetzen und nach zwei Wochen die Abklaerung empfehlen — fester Text, einmal je
 * Beschwerde. Gibt Protokollzeilen zurueck. Wirft nie.
 *
 * `darfMelden` (Probezeit abgelaufen, Abo-Pause): sagt es nein, gilt die Sperre
 * weiter, die Nachricht entfaellt und kommt, sobald wieder gemeldet werden darf.
 */
export async function pflegeBeschwerden(userId: string, opts: { profil?: Profil; heute?: string; darfMelden?: () => Promise<boolean> } = {}): Promise<string[]> {
  const protokoll: string[] = [];
  try {
    const profil = opts.profil ?? (await getAthleteProfile(userId));
    const heute = opts.heute ?? todayIsoZurich();
    if (offeneBeschwerden(normalisiereBeschwerden(profil.beschwerden)).length === 0 && !hatSperre(profil, heute)) return protokoll;
    const lauf = await setzeSperreDurch(userId, { profil, heute });
    if (lauf.ersetzt.length > 0) protokoll.push(`Beschwerde: ${lauf.ersetzt.length} Planzeile(n) ersetzt`);
    const faellig = abklaerungFaellig(profil.beschwerden, heute);
    if (faellig.length === 0) return protokoll;
    // Erst jetzt gefragt: die Frage kostet zwei Abfragen und zaehlt nur, wenn etwas zu sagen ist.
    if (opts.darfMelden && !(await opts.darfMelden())) {
      protokoll.push("Beschwerde: Empfehlung zur Abklärung ausgesetzt (Probezeit oder Pause)");
      return protokoll;
    }
    for (const b of faellig) {
      // Dynamisch: athletenMeldung zieht telegram und chatbot nach (Importkreis).
      const { meldeAthleten } = await import("./athletenMeldung");
      const r = await meldeAthleten(userId, { kind: "beschwerde-abklaerung", dedupKey: b.id, text: abklaerungText(b) });
      // "nur-chat": kein Messenger und keine Mail, aber die Meldung steht im Chat.
      if (r.status === "gesendet" || r.status === "schon-gesendet" || r.status === "nur-chat") {
        await aendereBeschwerden(userId, (alt) => {
          const liste = normalisiereBeschwerden(alt).map((x) => (x.id === b.id && !x.abklaerungEmpfohlenAm ? { ...x, abklaerungEmpfohlenAm: heute } : x));
          return { liste, ergebnis: null };
        });
        protokoll.push(`Beschwerde ${b.id}: Abklärung empfohlen (${r.status})`);
      } else {
        protokoll.push(`Beschwerde ${b.id}: Empfehlung nicht zugestellt (${r.status})`);
      }
    }
  } catch (err) {
    console.error(`Beschwerden-Pflege ${userId} fehlgeschlagen:`, err);
  }
  return protokoll;
}
