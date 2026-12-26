// Ein Tag auf der Piste (26.12.2026): Abfahrt oder Snowboard, mit dem Lift hinauf.
//
// Der Anlass: Nach einem Skitag standen die Hoehenmeter des Lifts als Kerndaten im Auftrag fuer die Nachricht.
// Der Coach lobte sie wie einen Berglauf und nannte den Tag einen «langen Ausdauerreiz», der den Longrun
// ersetze. Den Aufstieg macht dort der Lift, und in der Dauer stecken Liftfahrten und Pausen.
//
// Hier steht nur, was sicher ist. Wie viel ein Skitag als Training zaehlt, sagen die Trainingsgrundlagen
// nicht; Umfang und Last rechnen deshalb unveraendert mit Dauer und Puls.

import { sportFamilie } from "./sportFamilie";

const PISTE = /resort|downhill|alpin|abfahrt|piste|snowboard/i;
/** Aus eigener Kraft hinauf: Skitour, Langlauf, zu Fuss am Pistenrand. */
const EIGENE_KRAFT = /backcountry|tour|splitboard|alpinism|skimo|langlauf|cross.?country|wander|hik|walk|schneeschuh|snowshoe/i;

/** Nur, wo Typ oder Titel es sagen. Nennt eine Quelle bloss «Ski», bleibt es offen. */
export function istPistentag(e: { type?: string | null; title?: string | null }): boolean {
  const text = `${e.type ?? ""} ${e.title ?? ""}`;
  if (!PISTE.test(text) || EIGENE_KRAFT.test(text)) return false;
  const familie = sportFamilie(e.type) ?? sportFamilie(e.title);
  return familie === "ski" || (familie == null && /snowboard/i.test(text));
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
