// Die taegliche Nachfrage bei einer offenen Krankheit, wenn die Morgennachricht sie nicht stellt.
//
// Solange er sich nicht gesund meldet, bleibt der Plan gesperrt, und dafuer fragt der Coach einmal
// am Tag nach (docs 11.2, R-122). Die Frage steckt in der Morgennachricht (lib/briefing.ts). Wer sie
// abgestellt hat, oder bei wem sie an diesem Tag ausfiel, wurde nie gefragt: der Plan blieb zu, und
// er wusste nicht, was ihn oeffnet. Dann kommt dieselbe Frage als kurzer fester Satz, ohne Modell.

import { darfProaktiv } from "./budget";
import { krankheitGesperrt } from "./engines/frageTor";
import { ladeFrageStand } from "./gespraechsStand";
import { krankheitsFrageText } from "./krankheit";
import { ladeKrankheitsLage } from "./krankheitLaden";
import { wurdeGesendet } from "./repo";
import { STARTWERTE } from "./startwerte";

export const KRANKHEIT_FRAGE_KIND = "krankheit-frage";
/** Ohne Morgennachricht am Vormittag, wenn er wach ist; am Abend nicht mehr. */
const { frageAbStunde: AB_STUNDE, frageBisStunde: BIS_STUNDE } = STARTWERTE.krankheit;

/** Kommt die Morgennachricht heute sicher nicht? `briefing` ist ihr Status aus dem proaktiven Lauf. */
export function frageAnStelleDerMorgennachricht(briefing: string, stunde: number): boolean {
  return (briefing === "aus" || briefing === "verpasst") && stunde >= AB_STUNDE && stunde < BIS_STUNDE;
}

/** Wirft nie. Eine Zeile fuers Log, null = nichts zu fragen. */
export async function pflegeKrankheitsFrage(userId: string, heute: string): Promise<string | null> {
  try {
    const text = krankheitsFrageText(await ladeKrankheitsLage(userId, heute), heute);
    if (!text || (await wurdeGesendet(userId, KRANKHEIT_FRAGE_KIND, heute))) return null;
    // Heute schon gefragt, oder er hat eben davon geschrieben (R-141, R-151)? Dann nicht noch einmal.
    const stand = await ladeFrageStand(userId).catch(() => null);
    if (stand && krankheitGesperrt(stand, new Date())) return null;
    const darf = await darfProaktiv(userId, KRANKHEIT_FRAGE_KIND);
    if (!darf.erlaubt) return `ausgesetzt (${darf.nachricht ?? "nicht erlaubt"})`;
    // Dynamisch: athletenMeldung zieht telegram und chatbot nach (Importkreis).
    const { meldeAthleten } = await import("./athletenMeldung");
    return (await meldeAthleten(userId, { kind: KRANKHEIT_FRAGE_KIND, dedupKey: heute, text })).status;
  } catch (err) {
    console.error(`Krankheits-Nachfrage ${userId}:`, err);
    return null;
  }
}
