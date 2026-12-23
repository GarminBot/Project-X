// Krankheit und Wiedereinstieg: was die Regeln (lib/krankheitSperre.ts) im GESPEICHERTEN Plan tun.
//
// Ohne Modell. Der Neuaufbau sperrt vor dem Schreiben auf seiner Zeilenliste (lib/plan.ts
// wendePlanAn); hier geht es um Zeilen, die schon dastehen: gerufen sofort nach einer Meldung
// (lib/healthLogTool.ts), nach einem Neuaufbau (abgemachte Zeilen) und als Netz von der
// Planpflege und vom proaktiven Lauf. Auch Symptome aus Apple Health kommen nur so in den Plan.
//
// ABGEMACHTE ZEILEN WEICHEN HIER AUCH. Gesundheit steht in der Rangfolge ueber jeder Abmachung
// (Auftrag «Stabilisierung», 22.12.2026, R-120). Feste Termine und Wettkaempfe
// bleiben: die sagt der Athlet selbst ab.

import { deletePlannedWorkoutByDate, getActivities, getAthleteProfile, getPlannedWorkouts, loesePinDerZeile, setPlannedWorkout } from "./repo";
import { gemachteSlots } from "./beschwerden";
import { heuteGemachtAus } from "./heuteGemacht";
import type { KrankheitsLage } from "./krankheit";
import { ladeKrankheitsLage } from "./krankheitLaden";
import { folgeText, krankheitsErsatz, krankheitsFenster } from "./krankheitSperre";
import type { NormalisierbarerTag } from "./planNormalize";
import { mitPlanProtokoll } from "./planProtokoll";
import { todayIsoZurich, weekdayShortZurich } from "./time";

type Zeile = Awaited<ReturnType<typeof getPlannedWorkouts>>[number];

const alsTag = (w: Zeile): NormalisierbarerTag & { outcome: string | null } => ({
  date: w.date,
  day: weekdayShortZurich(w.date),
  title: w.title,
  detail: w.detail ?? "",
  watchEligible: w.watchEligible ?? false,
  watchSport: w.watchPlan?.sport,
  slot: (w.slot ?? "ganztags") as "am" | "pm" | "ganztags",
  sessionTyp: w.sessionTyp ?? undefined,
  durationMin: w.durationMin ?? undefined,
  arbeitMin: w.arbeitMin ?? null,
  outcome: w.outcome ?? null,
});

const NOTIZ = "Angepasst: krank gemeldet oder Wiedereinstieg danach";
/** Fuers Protokoll und die Nachricht (lib/planMeldung.ts). */
const VORGANG_GRUND = "Du bist krank gemeldet oder steigst nach der Krankheit gerade wieder ein.";

/** Hat er mit diesem Eintrag freigegeben (oder die Abklaerung bestaetigt)? Dann plant der Coach neu. */
export function freigegeben(vorher: KrankheitsLage, nachher: KrankheitsLage): boolean {
  const gesperrt = (k: KrankheitsLage) => k.zustand === "krank" || k.zustand === "freigabeOffen";
  return (gesperrt(vorher) && !gesperrt(nachher)) || (vorher.abklaerung != null && nachher.abklaerung == null && !gesperrt(nachher));
}

/** Ersetzt, was Krankheit oder Wiedereinstieg sperren. Wirft nie; gibt die ersetzten Zeilen als Text zurueck. */
export async function setzeKrankheitDurch(
  userId: string,
  opts: { heute?: string; lage?: KrankheitsLage; ohneUhr?: boolean } = {},
): Promise<string[]> {
  try {
    const heute = opts.heute ?? todayIsoZurich();
    const lage = opts.lage ?? (await ladeKrankheitsLage(userId, heute));
    if (!krankheitsFenster(lage, heute)) return [];
    const zeilen = (await getPlannedWorkouts(userId)).filter((w) => w.date >= heute);
    if (zeilen.length === 0) return [];
    const tage = zeilen.map(alsTag);
    const profil = await getAthleteProfile(userId);
    const gemacht = gemachteSlots(tage, { heute, hauptsport: profil.sport, heuteGemacht: heuteGemachtAus(await getActivities(userId, 10), heute) });
    const faelle = zeilen.map((w, i) => ({ w, e: krankheitsErsatz(tage[i], lage, { heute, gemacht }) }));
    // Ein Tag mit einer Einheit, die stehen bleibt (Vereinstraining), bekommt keinen Ruhetag daneben.
    const belegt = new Set(faelle.filter((f) => f.e?.was !== "ruhe").map((f) => f.w.date));
    const ersetzt: string[] = [];
    const ruhetage = new Set<string>();
    if (!faelle.some((f) => f.e)) return [];
    await mitPlanProtokoll(userId, { quelle: "krankheit", grund: VORGANG_GRUND, melden: true }, async () => {
    for (const { w, e } of faelle) {
      if (!e) continue;
      try {
        if (!opts.ohneUhr && (w.garminWorkoutId || w.garminScheduleId)) {
          // Dynamisch: planEditTool haengt an der Werkzeug-Kette (tests/werkzeugImportKreis.test.mjs).
          const { bestEffortRemoveFromWatch } = await import("./planEditTool");
          await bestEffortRemoveFromWatch(userId, w);
        }
        const basis = { day: weekdayShortZurich(w.date), vereinbart: false, note: NOTIZ };
        if (e.neu) {
          await setPlannedWorkout(userId, w.date, {
            ...basis,
            slot: w.slot,
            title: e.neu.title,
            detail: e.neu.detail,
            sessionTyp: e.neu.sessionTyp ?? w.sessionTyp,
            durationMin: e.neu.durationMin ?? null,
            arbeitMin: e.neu.arbeitMin ?? null,
            // Die alte Schrittfolge gehoert zur alten Einheit.
            watchPlan: w.watchPlan ? { sport: w.watchPlan.sport, steps: [] } : null,
          });
          if (w.pinned) await loesePinDerZeile(userId, w.id);
        } else {
          await deletePlannedWorkoutByDate(userId, w.date, w.slot);
          if (!belegt.has(w.date)) ruhetage.add(w.date);
        }
        ersetzt.push(folgeText(w, e.was));
      } catch (err) {
        console.error(`Krankheits-Sperre ${userId}: Zeile ${w.date} (${w.slot}) nicht ersetzbar:`, err);
      }
    }
    // Erst wenn alle Zeilen des Tages weg sind: eine Ganztags-Zeile schreibt sonst die noch
    // stehende Abendeinheit fort (setPlannedWorkout), und deren Loeschung naehme den Ruhetag mit.
    for (const datum of ruhetage) {
      await setPlannedWorkout(userId, datum, {
        day: weekdayShortZurich(datum),
        vereinbart: false,
        note: NOTIZ,
        slot: "ganztags",
        title: "Ruhetag",
        detail: "Kein Training an diesem Tag.",
        sessionTyp: "ruhe",
        durationMin: 0,
        arbeitMin: null,
        watchPlan: null,
      });
    }
    });
    if (ersetzt.length > 0) {
      console.log(`Krankheits-Sperre ${userId}: ${ersetzt.length} Planzeile(n) ersetzt — ${ersetzt.join(" | ")}`);
      // Wer krank UND verletzt ist: die lockere Einheit von eben darf nicht auf die pausierte Stelle gehen.
      // Dynamisch, weil beschwerdenAblauf an der Werkzeug-Kette haengt.
      const { setzeSperreDurch } = await import("./beschwerdenAblauf");
      await setzeSperreDurch(userId, { profil, heute, ohneUhr: opts.ohneUhr });
    }
    return ersetzt;
  } catch (err) {
    console.error(`Krankheits-Sperre ${userId} fehlgeschlagen:`, err);
    return [];
  }
}
