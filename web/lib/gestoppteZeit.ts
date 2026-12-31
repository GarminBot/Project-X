// Wie lange eine Einheit auf der Uhr gedauert hat, auf die Sekunde (31.12.2026).
//
// In der Spalte stehen ganze Minuten. Genauer weiss es die Aufzeichnung: die ganze Zeit, die Runden, der Verlauf.
// Das Bild nach der Einheit (lib/einheitBildDaten.ts) und die Nachricht nach einem Rennen (lib/rennzeit.ts) lesen
// dieselbe Zahl: sonst steht im Text eine Zeit und im Bild darunter eine um eine Sekunde andere.
//
// Rein.

import type { GarminActivityDetail } from "@/db/schema";

export type GestoppteZeit = {
  /** Was die Stoppuhr zaehlte. null: es gibt nur ganze Minuten. */
  sek: number | null;
  /** So lange stand sie dazwischen still. 0, wenn nie, oder wenn es niemand weiss. */
  pausenSek: number;
};

/** So weit darf eine Summe von der Dauer der Einheit weg sein. Sonst gehoert sie nicht zu ihr (abgebrochener Abruf, Teilaufzeichnung). */
const NEBEN_DER_DAUER_SEK = 60;

export type ZeitQuelle = Pick<GarminActivityDetail, "runden" | "pulsRunden" | "gesamtSek">;

export function gestoppteZeit(e: { durationMin: number; garminDetail?: ZeitQuelle | null }, verlaufSek?: number | null): GestoppteZeit {
  const passt = (sek: number | null | undefined): sek is number => sek != null && sek > 0 && Math.abs(sek - e.durationMin * 60) <= NEBEN_DER_DAUER_SEK;
  // Aeltere Einheiten kommen schlank aus der Datenbank, dort stehen die Sekunden je Runde in der kurzen Liste (lib/repo.ts).
  const runden = e.garminDetail?.runden?.map((r) => r.sekunden) ?? e.garminDetail?.pulsRunden?.map((r) => r[1]) ?? [];
  const summe = runden.reduce<number>((s, sek) => s + (sek ?? 0), 0);
  const ganz = e.garminDetail?.gesamtSek ?? null;
  if (passt(summe)) {
    if (ganz == null || ganz < summe - rundungVon(runden.length)) return { sek: summe, pausenSek: 0 };
    // Jede Runde ist fuer sich auf die Sekunde gerundet: passt die ganze Zeit dazu, ist sie die genauere.
    return Math.abs(ganz - summe) <= rundungVon(runden.length) ? { sek: ganz, pausenSek: 0 } : { sek: summe, pausenSek: ganz - summe };
  }
  if (passt(ganz)) return { sek: ganz, pausenSek: 0 };
  return { sek: passt(verlaufSek) ? verlaufSek : null, pausenSek: 0 };
}

/** So viel kann die Summe von n gerundeten Runden neben der ganzen Zeit liegen. */
const rundungVon = (runden: number): number => 1 + runden / 2;
