// Die Frage am letzten Tag einer Sperre «kein Rad» aus dem Planlauf (app/api/cron/plan-review), einmal je Sperre
// (lib/radFrage.ts). Fester Text, ohne Modell, wirft nie.
//
// Nur tagsueber (8-20 Uhr Zuerich) und nur, wenn er ungefragt schreiben darf. Auf morgen warten kann sie nicht: dann ist
// die Sperre vorbei. Der erste Lauf im Fenster ist der um 12 Uhr; am Sonntag kennt die Wochenplanung um 18 Uhr so die Antwort.
//
// Der Rueckgabewert heisst «es ging etwas hinaus»: danach richten sich die Meldungen, die in diesem Lauf folgen.

import { darfProaktiv } from "./budget";
import type { KrankheitsLage } from "./krankheit";
import { endendeRadSperre, RAD_FRAGE, radBesprochen, radFrageText } from "./radFrage";
import type { AthleteProfile } from "./repo";
import { getCoachMessages } from "./repo";
import { zonenTeile } from "./time";

type Angaben = {
  profil: Pick<AthleteProfile, "trainingSkeleton">;
  heute: string;
  /** Aus ladeKrankheitsLage; null = nicht geladen. */
  krankheit: Pick<KrankheitsLage, "zustand"> | null;
  jetztMs?: number;
};

export async function pflegeRadFrage(userId: string, a: Angaben): Promise<string | null> {
  try {
    const sperre = endendeRadSperre(a.profil.trainingSkeleton?.festeRegeln, a.heute);
    if (!sperre) return null;
    const minute = zonenTeile(a.jetztMs ?? Date.now(), "Europe/Zurich").minuten;
    if (minute < 8 * 60 || minute >= 20 * 60) return null;
    // Wer krank ist, faehrt morgen ohnehin nicht.
    if (a.krankheit && a.krankheit.zustand !== "frei") return null;
    if (radBesprochen(await getCoachMessages(userId, 2, 80), a.heute)) return null;
    if (!(await darfProaktiv(userId, RAD_FRAGE)).erlaubt) return null;
    // Dynamisch: athletenMeldung zieht telegram und chatbot nach (Importkreis).
    const { meldeAthleten } = await import("./athletenMeldung");
    // Die Kennung enthaelt das Ende: nach einer Verlaengerung fragt er am neuen letzten Tag wieder.
    const { status } = await meldeAthleten(userId, { kind: RAD_FRAGE, dedupKey: sperre.id, text: radFrageText(sperre) });
    return status === "gesendet" || status === "nur-chat" ? `Rad-Frage: «${sperre.id}» endet heute (${status})` : null;
  } catch (err) {
    console.error(`Rad-Frage ${userId}:`, err);
    return null;
  }
}
