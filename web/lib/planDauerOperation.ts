// Eine Aenderung aus dem Chat bekommt die Dauer, die ihr Ablauf braucht (R-135, 29.12.2026, lib/planDauer.ts).
//
// Der Coach schrieb «10 Min einrollen, 3 Serien à 13×30/15 s, …, 8 Min ausrollen» und daneben 33 Minuten. Es sind 53.
// Zwei Faelle:
//   - Die Einheit ist neu, oder ihr Text aendert sich: die Dauer kommt aus dem Text, und der Coach erfaehrt die
//     richtige Zahl, damit er sie dem Athleten nennt.
//   - Nur die Dauer aendert sich («mach 40 Min daraus»): ein einfacher Text geht mit. Beschreibt er einen Ablauf, der
//     laenger oder kuerzer dauert, wird nichts geschrieben, und der Coach schickt den angepassten Ablauf mit. Sonst
//     staende die neue Zahl neben den alten Teilen, und auf die Uhr kaemen die alten Teile.
//
// Rein, ohne Datenbank. Gebraucht vom Werkzeug, bevor es prueft und rechnet (lib/planEditTool.ts).

import { mitStimmigerDauer, nurDauerGeaendert } from "./planDauer";
import { aufgeloest, dauerOhneText, type Bestand } from "./planTausch";
import type { PlanOperation } from "./planAenderung";

export type MitDauer<T> = {
  op: T;
  /** So lange dauert der Ablauf in detail, `statt` der genannten Dauer (null: es stand keine da). */
  korrigiert?: { min: number; statt: number | null };
  /** Nur die Dauer sollte sich aendern, und der Text macht es nicht mit. */
  passtNicht?: { title: string; ablaufMin: number; gewuenscht: number; hart: boolean };
};

export function mitDauerAusAblauf<T extends PlanOperation>(op: T, amTag: readonly Bestand[]): MitDauer<T> {
  if (op.action !== "set" && op.action !== "edit") return { op };
  const a = aufgeloest(op, amTag);
  // Ein Tag, den erst eine andere Operation desselben Aufrufs freiraeumt: dann zaehlt, was die Operation selbst sagt.
  const voll = "fehlt" in a ? op : a.op;
  const [title, detail] = [voll.title?.trim(), voll.detail?.trim()];
  if (voll.action === "move" || !title || !detail) return { op };
  const zeile = { title, detail, durationMin: voll.durationMin ?? null, arbeitMin: voll.arbeitMin, sessionTyp: voll.sessionTyp, watchSport: voll.watchSport };
  /**
   * Nur, was sich wirklich aendert: ein Titel, den niemand genannt hat, kaeme sonst als Wunsch daher. Im Text ist nur
   * die Gesamtdauer neu: die Arbeitszeit einer harten Einheit gilt weiter, sonst fragte das Werkzeug danach (R-84).
   */
  const mitText = (t: { title: string; detail: string }): T => ({
    ...op,
    ...(t.title !== title ? { title: t.title } : {}),
    ...(t.detail !== detail ? { detail: t.detail, arbeitMin: voll.arbeitMin } : {}),
  });

  if (!("fehlt" in a) && dauerOhneText(a.geaendert)) {
    const r = nurDauerGeaendert({ ...zeile, durationMin: a.weg[0]?.durationMin }, zeile.durationMin!);
    if (r && "ablaufMin" in r) return { op, passtNicht: { title, ablaufMin: r.ablaufMin, gewuenscht: zeile.durationMin!, hart: a.weg[0]?.arbeitMin != null } };
    return { op: r ? mitText(r) : op };
  }
  const neu = mitStimmigerDauer(zeile);
  return neu === zeile ? { op } : { op: { ...mitText(neu), durationMin: neu.durationMin! }, korrigiert: { min: neu.durationMin!, statt: zeile.durationMin } };
}

/** Fuer das Modell, nach dem Schreiben oder Rechnen: welche Dauer gilt. */
export function dauerHinweis({ op, korrigiert }: MitDauer<PlanOperation>, nurRechnen: boolean): string | null {
  if (!korrigiert) return null;
  const { min, statt } = korrigiert;
  if (statt == null) return `${op.date}: der Ablauf in detail dauert ${min} Min, ${nurRechnen ? "damit ist gerechnet" : "so steht es im Plan"}.`;
  return `${op.date}: der Ablauf in detail dauert ${min} Min, nicht ${statt}. ${nurRechnen ? "Gerechnet ist mit" : "Im Plan stehen jetzt"} ${min} Min, nenn ihm diese Zahl. Sollen es ${statt} Min sein, pass den Ablauf an und schick ${nurRechnen ? "detail und durationMin zusammen" : "ihn mit 'edit' noch einmal, detail und durationMin zusammen"}.`;
}

/** Warum die neue Dauer allein nicht geht, und was stattdessen zu schicken ist. */
export function dauerAblehnung({ op, passtNicht }: MitDauer<PlanOperation>, nurRechnen: boolean): string | null {
  if (!passtNicht) return null;
  const { title, ablaufMin, gewuenscht, hart } = passtNicht;
  const warum = `"${title}" beschreibt einen Ablauf von ${ablaufMin} Min, gewünscht sind ${gewuenscht}.`;
  const dazu = hart ? " und bei dieser harten Einheit arbeitMin" : "";
  return nurRechnen
    ? `${op.date}: ${warum} Sagt er Ja, schick mit durationMin auch den angepassten Ablauf in detail${dazu}.`
    : `Nichts geändert für ${op.date}: ${warum} Schick 'edit' noch einmal mit durationMin, dem angepassten Ablauf in detail${dazu}.`;
}
