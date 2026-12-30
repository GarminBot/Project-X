// Was am gelieferten Plan noch gegen die Pruefung steht (Messgroessen «Verstoesse im ausgelieferten Plan»
// und «Zielwerte ausserhalb der Baender», Auftrag vom 22.12.2026, Abschnitt 11).
//
// GEZAEHLT AM GESPEICHERTEN PLAN, mit pruefePlan, derselben Pruefung wie /plan und der Coach. Der
// Vorschlag des Modells waere der falsche Ort: danach greifen noch die Netze, und was sie beheben,
// bekommt der Athlet nie zu sehen. Spaeter nachrechnen geht auch nicht: Training, Schwellen und
// Abmachungen von damals sind dann andere.
//
// WARUM IN sent_notifications: dort liegt schon der Vermerk anderer Laeufe ("merk-lauf"), je Konto und
// mit dem Konto geloescht. Je Konto braucht es der Modelltest, der zwei Konten mit den uebrigen
// vergleicht; der Zaehler in system_pulse kennt nur die Woche. Der Schluessel ist "<Zeit>|v3|z1".

import { berechneTrainingsRealitaet } from "./trainingsRealitaet";
import { mergeDuplicateActivities } from "./analyticsShaping";
import type { Befund } from "./planSanity";
import { planFenster, type PlanFenster } from "./planFenster";
import { todayIsoZurich } from "./time";

export const PLANZAHL_ART = "plan-zahlen";

/** Hinweise zaehlen nicht: das sind Auffaelligkeiten, keine Verstoesse. Zielwerte stehen fuer sich. */
export function planZahlen(befunde: readonly Pick<Befund, "art" | "stufe">[]): { verstoesse: number; zielwerte: number } {
  const zielwerte = befunde.filter((b) => b.art === "zielwert").length;
  return { verstoesse: befunde.filter((b) => b.art !== "zielwert" && b.stufe !== "hinweis").length, zielwerte };
}

export const planZahlSchluessel = (am: Date, z: { verstoesse: number; zielwerte: number }): string => `${am.toISOString()}|v${z.verstoesse}|z${z.zielwerte}`;

export function planZahlAus(schluessel: string): { am: Date; verstoesse: number; zielwerte: number } | null {
  const m = /^(.+)\|v(\d+)\|z(\d+)$/.exec(schluessel);
  return m ? { am: new Date(m[1]), verstoesse: Number(m[2]), zielwerte: Number(m[3]) } : null;
}

/** Wirft nie: eine Messung haelt keinen Plan auf. */
export async function zaehleGeliefertenPlan(userId: string, fenster: PlanFenster = planFenster(new Date())): Promise<void> {
  try {
    const heute = todayIsoZurich();
    const [{ ladeBilanzen }, { pruefePlan }, { vermerkeVersand }] = await Promise.all([import("./wochenvertragNetz"), import("./planSanity"), import("./repo")]);
    const { g, rows, pruef } = await ladeBilanzen(userId, heute);
    const zeilen = rows
      .filter((w) => w.date >= fenster.von && w.date <= fenster.bis && w.herkunft !== "standard")
      .map((w) => ({ ...w, detail: w.detail ?? "", watchSport: w.watchPlan?.sport ?? null }));
    const realitaet = berechneTrainingsRealitaet(mergeDuplicateActivities(g.activities, g.profile.sourcePriority), g.profile.performanceSettings, heute);
    await vermerkeVersand(userId, PLANZAHL_ART, [planZahlSchluessel(new Date(), planZahlen(pruefePlan(zeilen, realitaet, pruef.kontext)))]);
  } catch (err) {
    console.error(`zaehleGeliefertenPlan ${userId}:`, err);
  }
}
