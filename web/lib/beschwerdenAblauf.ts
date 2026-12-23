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
import { sportFamilie, type SportFamilie } from "./sportFamilie";
import { mitPlanProtokoll } from "./planProtokoll";
import { STARTWERTE } from "./startwerte";
import { classifySport } from "./trainingLoad";
import { shiftIsoDate, todayIsoZurich, weekdayShortZurich, zonenTeile } from "./time";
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
  return (await sperrLageFuer(userId, profil, heute)).ersatz;
}

const FAMILIE_AUS_KLASSE: Partial<Record<string, SportFamilie>> = { run: "lauf", ride: "rad", swim: "schwimmen" };

/**
 * Was die Sperre ausser dem Profil wissen muss, aus EINER Abfrage: womit ersetzt wird,
 * und in welchen Sportarten heute schon eine Einheit aufgezeichnet ist (die heutige
 * Zeile bleibt dann stehen, SperrOptionen.heuteGemacht). Scheitert die Abfrage, gilt
 * die vorsichtige Antwort: heute nichts gemacht, Ersatz nur nach dem Profil.
 */
export async function sperrLageFuer(userId: string, profil: Profil, heute: string): Promise<{ ersatz: "rad" | "offen"; heuteGemacht: Map<SportFamilie, number> }> {
  const radImProfil = RAD_SPORTARTEN.has(profil.sport) || (profil.secondarySports ?? []).some((s) => RAD_SPORTARTEN.has(s));
  try {
    const ab = shiftIsoDate(heute, -RAD_FENSTER_TAGE);
    const einheiten = await getActivities(userId, 200);
    // Je Sportart, wie viele Einheiten heute aufgezeichnet sind. Garmin und Strava
    // liefern dieselbe Einheit oft zweimal; doppelt gezaehlt bliebe bei einem Doppeltag
    // auch die zweite Zeile stehen. Deshalb je Sportart und Startminute nur einmal.
    const gesehen = new Set<string>();
    const heuteGemacht = new Map<SportFamilie, number>();
    for (const a of einheiten) {
      if (a.date !== heute) continue;
      // Zuerst die Klasse, die jede Lastrechnung nimmt; der Titel nur, wo sie nichts sagt.
      const f = FAMILIE_AUS_KLASSE[classifySport(a.type)] ?? sportFamilie(a.type, a.title);
      if (!f || f === "sonst") continue;
      const start = (a as { startedAt?: string | null }).startedAt?.slice(0, 16) ?? "";
      const schluessel = start ? `${f}|${start}` : `${f}|${Math.round((a.durationMin ?? 0) / 10)}`;
      if (gesehen.has(schluessel)) continue;
      gesehen.add(schluessel);
      heuteGemacht.set(f, (heuteGemacht.get(f) ?? 0) + 1);
    }
    const rad = radImProfil || einheiten.some((a) => a.date >= ab && classifySport(a.type) === "ride");
    return { ersatz: rad ? "rad" : "offen", heuteGemacht };
  } catch {
    return { ersatz: radImProfil ? "rad" : "offen", heuteGemacht: new Map() };
  }
}

export type SperrLauf = {
  /** Je ersetzter Zeile ein Satz ("17.11. «VO2max …» → Locker aufs Rad statt Laufen — linke Wade"). */
  ersetzt: string[];
  /** Feste Termine und Wettkampftage in der Sperre — der Code fasst sie nicht an. */
  fest: { date: string; title: string; grund: string }[];
  /** Heutige Zeilen, die stehen bleiben, weil die Einheit heute schon aufgezeichnet ist. */
  heuteGemacht: { date: string; title: string }[];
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
  const leer: SperrLauf = { ersetzt: [], fest: [], heuteGemacht: [] };
  try {
    const profil = opts.profil ?? (await getAthleteProfile(userId));
    const heute = opts.heute ?? todayIsoZurich();
    const sperre = sperreAus(normalisiereBeschwerden(profil.beschwerden), heute);
    if (sperre.leer) return leer;
    const zeilen = (await getPlannedWorkouts(userId)).filter((w) => w.date >= heute);
    if (zeilen.length === 0) return leer;
    const sperrOpts: SperrOptionen = { heute, hauptsport: profil.sport, ...(await sperrLageFuer(userId, profil, heute)) };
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
    if (ergebnis.geaendert.length > 0) await mitPlanProtokoll(userId, { quelle: "beschwerde", grund: "Du hast eine Beschwerde gemeldet. Was sie belastet, fällt vorerst weg.", melden: true }, async () => {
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
          arbeitMin: a.ersatz.arbeitMin,
          // Eine lockere Ersatzfahrt braucht keine Struktur auf der Uhr; die alte
          // Einheit ist oben entfernt.
          watchPlan: a.ersatz.watchEligible ? watchPlan : null,
          // Der Ersatz ist keine Abmachung: endet die Beschwerde, plant der Coach
          // den Tag wieder frei. Fiel nur ein gesperrter Baustein weg, bleibt es seine Einheit.
          vereinbart: a.nurBaustein === true && alt.pinned,
          note: "Ersatz wegen gemeldeter Beschwerde",
        });
        if (alt.pinned && !a.nurBaustein) await loesePinDerZeile(userId, alt.id);
        ersetzt.push(a.text);
      } catch (err) {
        console.error(`Beschwerden-Sperre ${userId}: Zeile ${alt.date} (${alt.slot}) nicht ersetzbar:`, err);
      }
    }
    });
    if (ersetzt.length > 0) console.log(`Beschwerden-Sperre ${userId}: ${ersetzt.length} Planzeile(n) ersetzt — ${ersetzt.join(" | ")}`);
    return { ersetzt, fest: ergebnis.fest, heuteGemacht: ergebnis.heuteGemacht };
  } catch (err) {
    console.error(`Beschwerden-Sperre ${userId} fehlgeschlagen:`, err);
    return leer;
  }
}

/**
 * Der laengste Lauf in den Wochen vor einem Tag, in Minuten — der Stand vor der Verletzung, bis zu
 * dem der Wiederaufbau fuehrt (lib/beschwerdeRueckkehr.ts). Einmal geladen, fuer jeden Tag fragbar.
 * Scheitert die Abfrage, ist der Stand unbekannt, und es gelten die Grundstufen.
 */
export async function laengsterLaufVor(userId: string): Promise<(tag: string) => number | null> {
  try {
    const laeufe = (await getActivities(userId, 400)).filter((a) => classifySport(a.type) === "run" && (a.durationMin ?? 0) > 0);
    return (tag) => {
      const ab = shiftIsoDate(tag, -STARTWERTE.beschwerde.standVorTage);
      const min = laeufe.filter((a) => a.date >= ab && a.date < tag).map((a) => a.durationMin ?? 0);
      return min.length > 0 ? Math.max(...min) : null;
    };
  } catch {
    return () => null;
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
    const liste = normalisiereBeschwerden(profil.beschwerden);
    if (offeneBeschwerden(liste).length === 0 && !hatSperre(profil, heute)) return protokoll;
    const lauf = await setzeSperreDurch(userId, { profil, heute });
    if (lauf.ersetzt.length > 0) protokoll.push(`Beschwerde: ${lauf.ersetzt.length} Planzeile(n) ersetzt`);
    const faellig = abklaerungFaellig(liste, heute);
    if (faellig.length === 0) return protokoll;
    // Ein fester Text von sich aus: nur tagsueber. Der Planlauf kommt um 04:30, 12:30
    // und 20:30 (Winterzeit) — die Empfehlung kommt damit am Mittag.
    const minute = zonenTeile(Date.now(), "Europe/Zurich").minuten;
    if (minute < 8 * 60 || minute >= 20 * 60) {
      protokoll.push("Beschwerde: Empfehlung zur Abklärung wartet aufs Tagesfenster (8–20 Uhr)");
      return protokoll;
    }
    // Erst jetzt gefragt: die Frage kostet zwei Abfragen und zaehlt nur, wenn etwas zu sagen ist.
    if (opts.darfMelden && !(await opts.darfMelden())) {
      protokoll.push("Beschwerde: Empfehlung zur Abklärung ausgesetzt (Probezeit oder Pause)");
      return protokoll;
    }
    for (const b of faellig) {
      // Dynamisch: athletenMeldung zieht telegram und chatbot nach (Importkreis).
      const { meldeAthleten } = await import("./athletenMeldung");
      const r = await meldeAthleten(userId, { kind: "beschwerde-abklaerung", dedupKey: b.id, text: abklaerungText(b, liste) });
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
