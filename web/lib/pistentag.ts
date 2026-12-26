// Ein Tag auf der Piste (26.12.2026): Abfahrt oder Snowboard, mit dem Lift hinauf.
//
// Der Anlass: Nach einem Skitag standen die Hoehenmeter des Lifts als Kerndaten im Auftrag fuer die Nachricht.
// Der Coach lobte sie wie einen Berglauf und nannte den Tag einen «langen Ausdauerreiz», der den Longrun
// ersetze. Den Aufstieg macht dort der Lift, und in der Dauer stecken Liftfahrten und Pausen.
//
// Zum Trainingsumfang zaehlt er nicht (Fynn, 26.12.2026, R-156): ein Skitag von fuenf Stunden hob den
// Vier-Wochen-Schnitt um 75 Minuten je Woche und damit den Umfang, den die Planung erlaubt. Was Einheiten,
// Minuten oder Stunden ueber mehrere Tage zusammenzaehlt, fragt deshalb zaehltZumUmfang. Listen und Tagesbalken
// zeigen ihn weiter, und seine Last rechnet lib/trainingLoad.ts wie bisher ueber den Puls.

import { sportFamilie } from "./sportFamilie";

const PISTE = /resort|downhill|alpin|abfahrt|piste|snowboard|(?<![a-zäöüß])ski[ -]?(?:fahr|tag)/i;
/** Aus eigener Kraft hinauf: Skitour, Langlauf, zu Fuss am Pistenrand. */
const EIGENE_KRAFT = /backcountry|tour|splitboard|alpinism|skimo|langlauf|cross.?country|wander|hik|walk|schneeschuh|snowshoe/i;

/** Nur, wo Typ oder Titel es sagen. Nennt eine Quelle bloss «Ski», bleibt es offen. */
export function istPistentag(e: { type?: string | null; title?: string | null }): boolean {
  const text = `${e.type ?? ""} ${e.title ?? ""}`;
  if (!PISTE.test(text) || EIGENE_KRAFT.test(text)) return false;
  const familie = sportFamilie(e.type) ?? sportFamilie(e.title);
  return familie === "ski" || (familie == null && /snowboard/i.test(text));
}

/** Zaehlt diese Einheit oder Planzeile zum Trainingsumfang? Ein Tag auf der Piste nicht. */
export const zaehltZumUmfang = (e: { type?: string | null; title?: string | null }): boolean => !istPistentag(e);

/** Was eine Summe im Kontext des Coachs auslaesst, als Anhang dahinter. Leer ohne Tag auf der Piste. */
export function pisteDazu(einheiten: readonly { type?: string | null; title?: string | null; durationMin?: number | null }[]): string {
  const piste = einheiten.filter(istPistentag);
  if (piste.length === 0) return "";
  const min = Math.round(piste.reduce((s, e) => s + (e.durationMin ?? 0), 0));
  return `, dazu ${piste.length === 1 ? "ein Tag" : `${piste.length} Tage`} auf der Piste (${min} Min, zaehlt nicht zum Umfang)`;
}

/** Was der Coach nach einem Pistentag wissen muss, bevor er ihn einordnet. */
export function pistentagFakt(durationMin: number, zonenMinuten: readonly { minuten: number }[] | null | undefined): string {
  const inZonen = Math.round((zonenMinuten ?? []).reduce((s, z) => s + z.minuten, 0));
  return (
    `Tag auf der Piste: Den Aufstieg macht der Lift, und in den ${durationMin} Minuten stecken Liftfahrten und Pausen.` +
    (inZonen > 0 && inZonen < durationMin ? ` In einer Pulszone lagen davon ${inZonen} Minuten, der Rest darunter.` : "") +
    ` Lob ihn nicht fuer Hoehenmeter, und sag nicht, der Tag ersetze eine geplante Ausdauereinheit.`
  );
}
