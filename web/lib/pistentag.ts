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
//
// Dasselbe gilt seit dem 30.12.2026 fuer eine Runde Golf (R-161, lib/lastfrei.ts), nur dass sie auch keine Last
// traegt: sie gilt wie ein Spaziergang.

import { istGolf } from "./lastfrei";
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

type Einheit = { type?: string | null; title?: string | null };

/** Zaehlt diese Einheit oder Planzeile zum Trainingsumfang? Ein Tag auf der Piste und eine Runde Golf nicht. */
export const zaehltZumUmfang = (e: Einheit): boolean => !istPistentag(e) && !istGolf(e);

/** Was eine Summe auslaesst. Den Satz dazu hat lib/erklaerungen.ts: wer nicht Golf spielt, soll nichts davon lesen. */
export type OhneUmfang = "piste" | "golf";
export const ohneUmfang = (einheiten: readonly Einheit[]): OhneUmfang[] => [
  ...(einheiten.some(istPistentag) ? (["piste"] as const) : []),
  ...(einheiten.some(istGolf) ? (["golf"] as const) : []),
];

/** Dasselbe im Kontext des Coachs, als Anhang hinter der Summe. Leer, wenn alles zaehlt. */
export function nichtGezaehlt(einheiten: readonly (Einheit & { durationMin?: number | null })[]): string {
  const minuten = (liste: typeof einheiten) => Math.round(liste.reduce((s, e) => s + (e.durationMin ?? 0), 0));
  const piste = einheiten.filter(istPistentag);
  const golf = einheiten.filter(istGolf);
  return (
    (piste.length > 0 ? `, dazu ${piste.length === 1 ? "ein Tag" : `${piste.length} Tage`} auf der Piste (${minuten(piste)} Min, zaehlt nicht zum Umfang)` : "") +
    (golf.length > 0 ? `, dazu ${golf.length}× Golf (${minuten(golf)} Min, zaehlt wie ein Spaziergang weder zum Umfang noch zur Last)` : "")
  );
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
